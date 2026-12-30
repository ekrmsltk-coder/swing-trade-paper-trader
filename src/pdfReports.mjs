// ==============================================================================
// Swing Trade Paper Trader — PDF Rapor Üreticileri (Node.js + Headless Chrome)
// 1) Top 50 Detaylı Kurulum & 8 Kural Kontrol Raporu
// 2) Günlük $1,000 Sanal Portföy (Giriş / Stop / TP1 / TP2 / K/Z / R-Katı) PDF
// ==============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

function fmtNum(val, dec = 2, suffix = '', signed = false) {
  if (val === null || val === undefined) return '—';
  const d = Number(val);
  if (!Number.isFinite(d)) return '—';
  const prefix = signed && d > 0 ? '+' : '';
  return `${prefix}${d.toFixed(dec)}${suffix}`;
}

function fmtCap(val) {
  const d = Number(val);
  if (!Number.isFinite(d) || d <= 0) return '—';
  if (d >= 1e12) return `$${(d / 1e12).toFixed(2)}T`;
  if (d >= 1e9) return `$${(d / 1e9).toFixed(2)}B`;
  if (d >= 1e6) return `$${(d / 1e6).toFixed(1)}M`;
  return `$${d.toFixed(0)}`;
}

function fmtVol(val) {
  const d = Number(val);
  if (!Number.isFinite(d) || d <= 0) return '—';
  if (d >= 1e9) return `${(d / 1e9).toFixed(2)}B`;
  if (d >= 1e6) return `${(d / 1e6).toFixed(2)}M`;
  if (d >= 1e3) return `${(d / 1e3).toFixed(1)}K`;
  return d.toFixed(0);
}

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function findHeadlessBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch {}
  }
  return null;
}

function renderHtmlToPdf(html, pdfPath) {
  const browser = findHeadlessBrowser();
  if (!browser) return { success: false, error: 'Headless Chrome/Chromium/Edge bulunamadı.' };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swing-pt-pdf-'));
  const tmpHtml = path.join(tmpDir, 'report.html');
  const tmpProfile = path.join(tmpDir, 'profile');
  try {
    fs.mkdirSync(tmpProfile, { recursive: true });
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    fs.writeFileSync(tmpHtml, html, 'utf8');
    execFileSync(browser, [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-pdf-header-footer',
      '--disable-extensions',
      `--user-data-dir=${tmpProfile}`,
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(tmpHtml).href
    ], { stdio: 'pipe', timeout: 120000 });

    if (!fs.existsSync(pdfPath)) return { success: false, error: 'PDF üretilemedi.' };
    const buf = fs.readFileSync(pdfPath);
    if (buf.length < 2000 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return { success: false, error: `Geçersiz PDF (${buf.length} byte)` };
    }
    return { success: true, pdfPath, sizeBytes: buf.length };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

export function buildEquityCurveSvg(history, initialCash = 1000, darkTheme = true) {
  const pts = (Array.isArray(history) && history.length > 0)
    ? [{ Date: 'Başlangıç', TotalEquity: initialCash }, ...history.map((h) => ({ Date: String(h.Date), TotalEquity: Number(h.TotalEquity || initialCash) }))]
    : [{ Date: 'Başlangıç', TotalEquity: initialCash }, { Date: 'Bugün', TotalEquity: initialCash }];

  const W = 820;
  const H = 200;
  const padL = 62;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = pts.map((p) => p.TotalEquity);
  let minV = Math.min(...vals, initialCash);
  let maxV = Math.max(...vals, initialCash);
  const spread = Math.max(10, (maxV - minV) * 0.25);
  minV -= spread * 0.4;
  maxV += spread * 0.4;
  if (maxV <= minV) { minV -= 10; maxV += 10; }

  const xAt = (i) => padL + (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * plotW);
  const yAt = (v) => padT + plotH - ((v - minV) / (maxV - minV)) * plotH;

  const lineColor = vals[vals.length - 1] >= initialCash ? '#10b981' : '#ef4444';
  const gridColor = darkTheme ? 'rgba(148,163,184,0.16)' : '#e2e8f0';
  const txtColor = darkTheme ? '#94a3b8' : '#64748b';
  const baseColor = darkTheme ? 'rgba(148,163,184,0.45)' : '#94a3b8';

  const polyline = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.TotalEquity).toFixed(1)}`).join(' ');
  const area = `${padL},${(padT + plotH).toFixed(1)} ${polyline} ${xAt(pts.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)}`;
  const baseY = yAt(initialCash);

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const v = minV + (maxV - minV) * t;
    const y = yAt(v);
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${gridColor}" stroke-width="1"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${txtColor}" font-size="11">$${v.toFixed(0)}</text>`;
  }).join('');

  const dots = pts.map((p, i) => {
    const x = xAt(i);
    const y = yAt(p.TotalEquity);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === pts.length - 1 ? 4.5 : 3}" fill="${lineColor}" />`;
  }).join('');

  const firstLbl = pts[0].Date;
  const lastLbl = pts[pts.length - 1].Date;
  const midLbl = pts.length > 2 ? pts[Math.floor(pts.length / 2)].Date : '';

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="Sermaye Eğrisi">
    <defs>
      <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${lineColor}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="${lineColor}" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    ${gridLines}
    <line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${W - padR}" y2="${baseY.toFixed(1)}" stroke="${baseColor}" stroke-dasharray="4 4" stroke-width="1.2"/>
    <polygon points="${area}" fill="url(#eqGrad)"/>
    <polyline points="${polyline}" fill="none" stroke="${lineColor}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    <text x="${padL}" y="${H - 10}" fill="${txtColor}" font-size="11">${esc(firstLbl)}</text>
    ${midLbl ? `<text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="${txtColor}" font-size="11">${esc(midLbl)}</text>` : ''}
    <text x="${W - padR}" y="${H - 10}" text-anchor="end" fill="${txtColor}" font-size="11">${esc(lastLbl)}</text>
  </svg>`;
}

export function exportTop50PdfReport({
  pdfPath, qqqRegime, spyRegime, results, topCount = 50,
  sourceLabel = '', tvTotalCount = 0, analyzedCount = 0, autoAddedSymbols = [], isDemo = false
}) {
  const topList = (results || []).slice(0, topCount);
  const readyList = topList.filter((r) => Boolean(r.SwingReady));
  const trDate = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date());

  const summaryRows = topList.map((r, i) => {
    const readyBadge = r.SwingReady
      ? '<span class="pill-ready">8/8</span>'
      : `<span class="pill-part">${r.ChecklistPassedCount}/8</span>`;
    const stopAdrTxt = `${fmtNum(r.StopToAdrRatio, 2, '×')}`;
    const boxHi = r.ConsolidationHigh || r.EntryPrice;
    const lodPx = r.LodStop || r.StdStop;
    return `<tr class="${r.SwingReady ? 'row-ready' : ''}">
      <td><b>${i + 1}</b></td><td><b>${esc(r.Symbol)}</b></td><td class="sm-sec">${esc(r.Sector)}</td>
      <td class="num"><b>${r.TotalScore}</b> ${esc(r.Grade)}</td><td class="ctr">${readyBadge}</td>
      <td class="sm-tag">${esc(r.SetupTag)}</td><td class="num">$${fmtNum(r.Close, 2)}</td>
      <td class="num">${fmtNum(r.PriorRallyPct, 1, '%', true)}</td><td class="num">${fmtNum(r.ContractionRatio, 2, 'x')}</td>
      <td class="num">${fmtNum(r.Adr14Pct, 1, '%')}</td><td class="num">$${fmtNum(boxHi, 2)}</td>
      <td class="num">$${fmtNum(lodPx, 2)}</td><td class="num">${stopAdrTxt}</td>
      <td class="num"><b>${fmtNum(r.RrTp1, 2)}</b></td>
    </tr>`;
  }).join('\n');

  const cardsHtml = topList.map((r, i) => {
    const readyHtml = r.SwingReady
      ? '<span class="badge-ready">✓ SWING\'E HAZIR (8/8)</span>'
      : `<span class="badge-partial">KONTROL: ${r.ChecklistPassedCount}/8</span>`;
    const chkHtml = (r.Checklist || []).map((ck) => {
      const ok = Boolean(ck.Passed);
      return `<div class="ck-item ${ok ? 'pass' : 'fail'}"><span class="${ok ? 'ck-ok' : 'ck-no'}">${ok ? '✓' : '✗'}</span><div><b>${esc(ck.Label)}</b><div class="ck-det">${esc(ck.Detail)}</div></div></div>`;
    }).join('');

    return `<article class="stock-card">
      <div class="sc-head">
        <div class="sc-title">
          <span class="sc-rank">#${i + 1}</span><span class="sc-sym">${esc(r.Symbol)}</span>
          <span class="sc-exch">${esc(r.Exchange)}</span><span class="sc-desc">${esc(r.Description)}</span>
          <div class="sc-sub">Sektör: <b>${esc(r.Sector)}</b> &bull; Alt Sektör: <b>${esc(r.Industry)}</b></div>
        </div>
        <div class="sc-badges">
          <span class="sc-score">${r.TotalScore} <i>${esc(r.Grade)}</i></span>
          <span class="sc-setup">${esc(r.SetupTag)}</span>${readyHtml}
        </div>
      </div>
      <div class="sc-summary"><b>Kurulum Özeti:</b> ${esc(r.SetupSummary)}</div>
      <div class="trade-strip">
        <div class="ts-box"><span>Sıkışma Üstü</span><b>$${fmtNum(r.ConsolidationHigh || r.EntryPrice, 2)}</b></div>
        <div class="ts-box stop"><span>LOD Stop / Risk</span><b>$${fmtNum(r.LodStop || r.StdStop, 2)} (-${fmtNum(r.RiskPct, 2)}%)</b></div>
        <div class="ts-box ${Number(r.StopToAdrRatio) > 1 ? 'stop' : ''}"><span>Stop / ADR14</span><b>${fmtNum(r.StopToAdrRatio, 2, '×')} (${fmtNum(r.Adr14Pct, 2, '%')})</b></div>
        <div class="ts-box tp"><span>TP1 (%25 Sat + BE)</span><b>$${fmtNum(r.Tp1Price, 2)} (+${fmtNum(r.Tp1GainPct, 1)}%)</b></div>
        <div class="ts-box tp"><span>TP2 / R:R</span><b>$${fmtNum(r.Tp2Price, 2)} · ${fmtNum(r.RrTp1, 2)}R</b></div>
      </div>
      <div class="sec-lbl">8 Maddelik Swing Kural Kontrol Listesi</div>
      <div class="ck-grid">${chkHtml}</div>
      <div class="data-cols">
        <div class="data-box">
          <div class="db-title">Teknik Veriler &amp; Puan Kırılımı</div>
          <div class="kv"><span>5 Sütunlu Puan</span><b>T:${r.ScoreTrend}/25 · K:${r.ScorePattern}/30 · H:${r.ScoreVolume}/20 · RS:${r.ScoreLiquidity}/15 · RR:${r.ScoreRisk}/10</b></div>
          <div class="kv"><span>Fiyat / Günlük</span><b>$${fmtNum(r.Close, 2)} (${fmtNum(r.DailyChangePct, 2, '%', true)})</b></div>
          <div class="kv"><span>EMA 8 / 21 / 50</span><b>$${fmtNum(r.Ema8, 2)} / $${fmtNum(r.Ema21, 2)} / $${fmtNum(r.Ema50, 2)}</b></div>
          <div class="kv"><span>Önceki Ralli / Dinlenme</span><b>${fmtNum(r.PriorRallyPct, 1, '%', true)} / ${r.PullbackBars} bar (-${fmtNum(r.PullbackDepthPct, 1)}%)</b></div>
          <div class="kv"><span>Daralma / EMA Destek</span><b>${fmtNum(r.ContractionRatio, 2, 'x')} / ${esc(r.TestedEma)}</b></div>
          <div class="kv"><span>Sıkışma Kutusu (Alt–Üst)</span><b>$${fmtNum(r.ConsolidationLow, 2)} – $${fmtNum(r.ConsolidationHigh, 2)} (${fmtNum(r.DistToBoxHighPct, 2, '%', true)})</b></div>
          <div class="kv"><span>Hacim / 10G Ort. / RVOL</span><b>${fmtVol(r.Volume)} / ${fmtVol(r.AvgVol10)} / ${fmtNum(r.RelVol20, 2, 'x')}</b></div>
          <div class="kv"><span>ADR14 / 20G RS / 60G RS</span><b>${fmtNum(r.Adr14Pct, 2, '%')} / ${fmtNum(r.RsVsQqqPct, 1, '%', true)} / ${fmtNum(r.Rs60VsQqqPct, 1, '%', true)}</b></div>
        </div>
        <div class="data-box">
          <div class="db-title">Temel Veriler &amp; Performans</div>
          <div class="kv"><span>Piyasa Değeri</span><b>${fmtCap(r.MarketCap)}</b></div>
          <div class="kv"><span>10G Ort. Dolar Hacmi</span><b>${fmtCap(r.AvgDollarVol10)}</b></div>
          <div class="kv"><span>F/K (P/E TTM)</span><b>${fmtNum(r.PeRatio, 2)}</b></div>
          <div class="kv"><span>EPS (TTM) / Büyüme</span><b>${fmtNum(r.EpsTtm, 2)} / ${fmtNum(r.EpsGrowthYoY, 1, '%', true)}</b></div>
          <div class="kv"><span>Gelir Büyümesi (YoY)</span><b>${fmtNum(r.RevenueGrowthYoY, 1, '%', true)}</b></div>
          <div class="kv"><span>ROE / PD-DD / PD-S</span><b>${fmtNum(r.RoePct, 1, '%')} / ${fmtNum(r.PriceToBook, 2)} / ${fmtNum(r.PriceToSales, 2)}</b></div>
          <div class="kv"><span>Borç/Özk. · 1H/1A/3A</span><b>${fmtNum(r.DebtToEquity, 2)} · ${fmtNum(r.PerfWeek, 1, '%', true)}/${fmtNum(r.PerfMonth, 1, '%', true)}/${fmtNum(r.Perf3Month, 1, '%', true)}</b></div>
        </div>
      </div>
    </article>`;
  }).join('\n');

  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"/><style>
    @page { size: A4 portrait; margin: 10mm 9mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', 'DejaVu Sans', Arial, sans-serif; color: #1e293b; font-size: 9pt; line-height: 1.32; }
    .cover-banner { background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%); color: #fff; padding: 14px 18px; border-radius: 8px; margin-bottom: 10px; border-bottom: 3px solid #c59b27; }
    .cover-banner h1 { margin: 0 0 4px; font-size: 15pt; }
    .cover-banner .meta { font-size: 8.2pt; color: #cbd5e1; }
    .regime-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 9px; }
    .reg-box { border: 1px solid #cbd5e1; border-left: 4px solid #1b365d; background: #f8fafc; padding: 6px 9px; border-radius: 5px; font-size: 7.7pt; }
    .kpi-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 7px; margin-bottom: 9px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; text-align: center; background: #f8fafc; }
    .kpi span { display: block; font-size: 7pt; color: #64748b; } .kpi b { font-size: 13pt; } .kpi.ready b { color: #15803d; }
    .auto-box { background: #ecfdf5; border: 1px solid #86efac; border-left: 4px solid #16a34a; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; font-size: 8pt; color: #14532d; }
    h2.sec { margin: 8px 0 6px; font-size: 10.5pt; color: #1b365d; border-bottom: 1.5px solid #1b365d; padding-bottom: 2px; }
    table.sum { width: 100%; border-collapse: collapse; font-size: 6.7pt; }
    table.sum th { background: #1b365d; color: #fff; padding: 4px 3px; text-align: left; white-space: nowrap; }
    table.sum td { padding: 2.8px 3px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    table.sum tr:nth-child(even) { background: #f8fafc; } table.sum tr.row-ready { background: #ecfdf5 !important; }
    .num { text-align: right; } .ctr { text-align: center; }
    .sm-sec, .sm-tag { max-width: 76px; overflow: hidden; text-overflow: ellipsis; }
    .pill-ready { background: #16a34a; color: #fff; padding: 1px 4px; border-radius: 3px; font-weight: 700; font-size: 6.3pt; }
    .pill-part { background: #e2e8f0; color: #334155; padding: 1px 4px; border-radius: 3px; font-size: 6.3pt; }
    .page-break { page-break-before: always; }
    .stock-card { border: 1px solid #cbd5e1; border-radius: 7px; padding: 9px 11px; margin-bottom: 10px; break-inside: avoid; }
    .sc-head { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; margin-bottom: 5px; }
    .sc-rank { background: #1b365d; color: #fff; font-weight: 800; font-size: 8.5pt; padding: 1px 6px; border-radius: 4px; margin-right: 4px; }
    .sc-sym { font-size: 12pt; font-weight: 900; margin-right: 4px; }
    .sc-exch { font-size: 7pt; background: #e2e8f0; padding: 1px 4px; border-radius: 3px; margin-right: 4px; }
    .sc-desc { font-size: 8.2pt; color: #475569; } .sc-sub { font-size: 7.1pt; color: #64748b; margin-top: 2px; }
    .sc-badges { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; max-width: 260px; }
    .sc-score { background: #0f172a; color: #fff; font-weight: 800; font-size: 8.8pt; padding: 2px 7px; border-radius: 4px; }
    .sc-score i { color: #fde047; font-style: normal; }
    .sc-setup { background: #dbeafe; color: #1e40af; font-weight: 700; font-size: 7pt; padding: 2px 6px; border-radius: 4px; }
    .badge-ready { background: #dcfce7; color: #15803d; border: 1px solid #86efac; font-weight: 800; font-size: 6.7pt; padding: 2px 5px; border-radius: 4px; }
    .badge-partial { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; font-weight: 700; font-size: 6.7pt; padding: 2px 5px; border-radius: 4px; }
    .sc-summary { background: #f8fafc; border-left: 3px solid #2563eb; padding: 5px 8px; font-size: 7.5pt; margin-bottom: 5px; border-radius: 3px; }
    .trade-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-bottom: 5px; }
    .ts-box { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 3px 5px; text-align: center; }
    .ts-box.stop { background: #fef2f2; border-color: #fecaca; } .ts-box.tp { background: #f0fdf4; border-color: #bbf7d0; }
    .ts-box span { display: block; font-size: 6.1pt; color: #64748b; } .ts-box b { font-size: 7.3pt; }
    .sec-lbl { font-size: 7.2pt; font-weight: 800; color: #1b365d; text-transform: uppercase; margin: 4px 0 3px; }
    .ck-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 8px; margin-bottom: 5px; }
    .ck-item { display: flex; gap: 4px; font-size: 6.8pt; padding: 2.5px 5px; border-radius: 3px; border: 1px solid #e2e8f0; }
    .ck-item.pass { background: #f0fdf4; border-color: #bbf7d0; } .ck-item.fail { background: #fef2f2; border-color: #fecaca; }
    .ck-ok { color: #15803d; font-weight: 900; } .ck-no { color: #b91c1c; font-weight: 900; } .ck-det { color: #475569; font-size: 6.3pt; }
    .data-cols { display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 8px; }
    .data-box { border: 1px solid #e2e8f0; border-radius: 5px; padding: 4px 7px; background: #fcfdff; }
    .db-title { font-size: 6.9pt; font-weight: 800; color: #2b547e; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin-bottom: 3px; }
    .kv { display: flex; justify-content: space-between; font-size: 6.6pt; padding: 1.4px 0; border-bottom: 1px dashed #e2e8f0; }
    .kv:last-child { border-bottom: none; } .kv span { color: #64748b; }
    .foot-note { font-size: 6.8pt; color: #64748b; text-align: center; margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 5px; }
  </style></head><body>
    <div class="cover-banner">
      <h1>Swing Trade En İyi ${topList.length} Hisse — Detaylı Kurulum &amp; Kural Raporu${isDemo ? ' [DEMO]' : ''}</h1>
      <div class="meta">Oluşturulma: ${trDate} TRT &bull; Kaynak: ${esc(sourceLabel)} &bull; 100 Puan / 8 Kural</div>
    </div>
    <div class="regime-row">
      <div class="reg-box"><b>QQQ:</b> $${fmtNum(qqqRegime?.Close, 2)} · EMA8 $${fmtNum(qqqRegime?.Ema8, 2)} · EMA21 $${fmtNum(qqqRegime?.Ema21, 2)} · EMA50 $${fmtNum(qqqRegime?.Ema50, 2)} — <b>${esc(qqqRegime?.LabelTr || '-')}</b></div>
      <div class="reg-box"><b>SPY:</b> $${fmtNum(spyRegime?.Close, 2)} · EMA8 $${fmtNum(spyRegime?.Ema8, 2)} · EMA21 $${fmtNum(spyRegime?.Ema21, 2)} · EMA50 $${fmtNum(spyRegime?.Ema50, 2)} — <b>${esc(spyRegime?.LabelTr || '-')}</b></div>
    </div>
    <div class="kpi-row">
      <div class="kpi"><span>TV Ön Filtre</span><b>${tvTotalCount}</b></div>
      <div class="kpi"><span>Derin Analiz</span><b>${analyzedCount}</b></div>
      <div class="kpi"><span>Raporlanan</span><b>${topList.length}</b></div>
      <div class="kpi ready"><span>8/8 Hazır</span><b>${readyList.length}</b></div>
      <div class="kpi ready"><span>Yeni Takip</span><b>${autoAddedSymbols.length}</b></div>
    </div>
    <div class="auto-box"><b>★ 8/8 Swing'e Hazır Hisseler:</b> ${esc(readyList.map((r) => r.Symbol).join(', ') || 'Bu taramada 8/8 kuralı sağlayan hisse yok.')}</div>
    <h2 class="sec">Özet Sıralama Tablosu (En İyi ${topList.length} Hisse)</h2>
    <table class="sum"><thead><tr>
      <th>#</th><th>Sembol</th><th>Sektör</th><th class="num">Puan</th><th class="ctr">Kural</th><th>Setup</th>
      <th class="num">Fiyat</th><th class="num">Ralli%</th><th class="num">Daral.</th><th class="num">ADR%</th>
      <th class="num">Kutu Üst</th><th class="num">LOD Stop</th><th class="num">Stop/ADR</th><th class="num">R:R</th>
    </tr></thead><tbody>${summaryRows}</tbody></table>
    <div class="page-break"></div>
    <h2 class="sec">Detaylı Hisse Dosyaları</h2>${cardsHtml}
    <div class="foot-note">Yatırım danışmanlığı kapsamında değildir. Teknik analiz ve sanal eğitim amaçlı üretilmiştir.</div>
  </body></html>`;

  return renderHtmlToPdf(html, pdfPath);
}

export function exportPortfolioDailyPdfReport({ pdfPath, portfolio, qqqRegime, spyRegime, isDemo = false }) {
  const trDate = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date());

  const svg = buildEquityCurveSvg(portfolio.DailyHistory || [], portfolio.InitialCash || 1000, false);

  const openRows = (portfolio.OpenPositions || []).length > 0
    ? portfolio.OpenPositions.map((p) => {
      const cls = Number(p.UnrealizedPnlUsd) >= 0 ? 'pos' : 'neg';
      return `<tr>
        <td><b>${esc(p.Symbol)}</b></td><td>${esc(p.EntryScore)} ${esc(p.EntryGrade)} · ${esc(p.EntrySetup)}</td>
        <td class="num">${fmtNum(p.RemainingShares, 4)}</td>
        <td class="num">$${fmtNum(p.EntryPrice, 2)}</td>
        <td class="num">$${fmtNum(p.LastPrice, 2)}</td>
        <td class="num">$${fmtNum(p.CurrentStop, 2)}<div class="sub">${esc(p.StopReason)}${p.StopToAdrRatio ? ` (${fmtNum(p.StopToAdrRatio, 2, '×')} ADR)` : ''}</div></td>
        <td class="num">$${fmtNum(p.Tp1Price, 2)} ${p.Tp1Hit ? '✓' : ''}</td>
        <td class="num">$${fmtNum(p.Tp2Price, 2)} ${p.Tp2Hit ? '✓' : ''}</td>
        <td class="num ${cls}"><b>${fmtNum(p.UnrealizedPnlUsd, 2, '', true)}$</b> (${fmtNum(p.CurrentR, 2, 'R', true)})</td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="9" class="empty">Şu an açık pozisyon yok; giriş tetiği bekleyen 8/8 hisseler aşağıda listelenmiştir.</td></tr>';

  const pendingRows = (portfolio.PendingEntries || []).length > 0
    ? portfolio.PendingEntries.map((pe) => {
      const bCls = pe.TriggerStatus === 'POZİSYON AÇILDI' || pe.TriggerStatus === 'POZİSYON AÇIK'
        ? 'st-open' : (pe.TriggerStatus === 'TETİK BEKLİYOR' || pe.TriggerStatus === '15DK MUM BEKLİYOR' || pe.TriggerStatus === 'HACİM ONAYI BEKLİYOR' ? 'st-wait' : 'st-skip');
      return `<tr>
        <td><b>${esc(pe.Symbol)}</b></td><td>${pe.TotalScore} ${esc(pe.Grade)} · ${esc(pe.SetupTag)}</td>
        <td><span class="st ${bCls}">${esc(pe.TriggerStatus)}</span></td>
        <td class="num">$${fmtNum(pe.CurrentPrice, 2)}<div class="sub">15dk: ${pe.Closed15m ? '$' + fmtNum(pe.Closed15m, 2) : '—'}</div></td>
        <td class="num"><b>$${fmtNum(pe.ConsolidationHigh || pe.EntryPrice, 2)}</b> (${fmtNum(pe.DistToEntryPct, 1, '%', true)})<div class="sub">RVOL: ${fmtNum(pe.ProjRvol20, 2)}x</div></td>
        <td class="num">$${fmtNum(pe.LodStop || pe.StdStop, 2)} (-${fmtNum(pe.RiskPct, 2)}%)<div class="sub">${fmtNum(pe.StopToAdrRatio, 2, '×')} ADR (${fmtNum(pe.Adr14Pct, 1, '%')})</div></td>
        <td class="num">$${fmtNum(pe.Tp1Price, 2)} / $${fmtNum(pe.Tp2Price, 2)}</td>
        <td class="num"><b>${fmtNum(pe.RrTp1, 2)}R</b></td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="8" class="empty">Bu taramada 8/8 kuralı sağlayan hisse bulunamadı.</td></tr>';

  const recentTrades = [...(portfolio.ClosedTrades || [])].reverse().slice(0, 20);
  const tradeRows = recentTrades.length > 0
    ? recentTrades.map((t) => {
      const cls = Number(t.PnlUsd) > 0 ? 'pos' : (Number(t.PnlUsd) < 0 ? 'neg' : '');
      return `<tr>
        <td>${esc(t.Date)}</td><td><b>${esc(t.Symbol)}</b></td><td>${esc(t.Action)}</td>
        <td class="num">${fmtNum(t.Shares, 4)}</td><td class="num">$${fmtNum(t.Price, 2)}</td>
        <td class="num ${cls}"><b>${t.Action === 'BUY' ? '—' : `${fmtNum(t.PnlUsd, 2, '', true)}$ (${fmtNum(t.RMultiple, 2, 'R', true)})`}</b></td>
        <td>${esc(t.Reason)}</td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="7" class="empty">Henüz gerçekleşmiş işlem yok.</td></tr>';

  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"/><style>
    @page { size: A4 portrait; margin: 12mm 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', 'DejaVu Sans', Arial, sans-serif; color: #0f172a; font-size: 8.6pt; line-height: 1.38; }
    .banner { background: linear-gradient(135deg, #0b1120 0%, #1d4ed8 100%); color: #fff; padding: 14px 18px; border-radius: 8px; margin-bottom: 12px; }
    .banner h1 { margin: 0 0 3px; font-size: 15pt; } .banner .meta { color: #dbeafe; font-size: 8pt; }
    .kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 7px; margin-bottom: 11px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px; text-align: center; background: #f8fafc; }
    .kpi span { display: block; font-size: 6.8pt; color: #64748b; text-transform: uppercase; } .kpi b { font-size: 12pt; }
    .note { background: #eff6ff; border: 1px solid #bfdbfe; border-left: 4px solid #2563eb; border-radius: 6px; padding: 8px 10px; margin-bottom: 11px; font-size: 8pt; }
    h2 { font-size: 10.5pt; color: #1e3a8a; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 3px; margin: 12px 0 6px; }
    .chart-box { border: 1px solid #cbd5e1; border-radius: 7px; padding: 8px; background: #fff; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 7.2pt; margin-bottom: 10px; }
    th { background: #0f172a; color: #fff; padding: 5px 4px; text-align: left; }
    td { padding: 4.5px 4px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    tr:nth-child(even) { background: #f8fafc; }
    .num { text-align: right; white-space: nowrap; } .sub { font-size: 6.4pt; color: #64748b; }
    .empty { text-align: center; color: #64748b; padding: 10px; }
    .pos { color: #15803d; } .neg { color: #b91c1c; }
    .st { display: inline-block; padding: 1.5px 5px; border-radius: 4px; font-weight: 700; font-size: 6.4pt; }
    .st-open { background: #dcfce7; color: #166534; } .st-wait { background: #fef3c7; color: #92400e; } .st-skip { background: #fee2e2; color: #991b1b; }
    .rules { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; font-size: 7.4pt; }
    .foot { margin-top: 12px; font-size: 7pt; color: #64748b; text-align: center; border-top: 1px solid #cbd5e1; padding-top: 5px; }
  </style></head><body>
    <div class="banner">
      <h1>Swing Trade $1.000 Sanal Portföy — Günlük Değerlendirme Raporu${isDemo ? ' [DEMO]' : ''}</h1>
      <div class="meta">Tarih: ${esc(portfolio.LastRunDate)} (${trDate} TRT) &bull; Rejim QQQ: ${esc(qqqRegime?.LabelTr || portfolio.MarketRegime)} &bull; SPY: ${esc(spyRegime?.LabelTr || '-')}</div>
    </div>
    <div class="kpis">
      <div class="kpi"><span>Özsermaye</span><b>$${fmtNum(portfolio.TotalEquity, 2)}</b></div>
      <div class="kpi"><span>Toplam K/Z</span><b class="${portfolio.TotalPnlUsd >= 0 ? 'pos' : 'neg'}">${fmtNum(portfolio.TotalPnlPct, 2, '%', true)}</b></div>
      <div class="kpi"><span>Günlük K/Z</span><b class="${portfolio.DailyChangeUsd >= 0 ? 'pos' : 'neg'}">$${fmtNum(portfolio.DailyChangeUsd, 2, '', true)}</b></div>
      <div class="kpi"><span>Nakit</span><b>$${fmtNum(portfolio.Cash, 2)}</b></div>
      <div class="kpi"><span>Kazanma %</span><b>%${fmtNum(portfolio.WinRatePct, 1)}</b></div>
      <div class="kpi"><span>Ort. R-Katı</span><b>${fmtNum(portfolio.AvgR, 2, 'R', true)}</b></div>
    </div>
    <div class="note"><b>Strateji &amp; Rejim Notu:</b> ${esc(portfolio.MarketNote)}</div>
    <h2>Sermaye Eğrisi ($1.000 Başlangıç)</h2>
    <div class="chart-box">${svg}</div>
    <h2>Açık Pozisyonlar (${(portfolio.OpenPositions || []).length}/${portfolio.MaxPositions || 5})</h2>
    <table><thead><tr>
      <th>Hisse</th><th>Puan / Setup</th><th class="num">Adet</th><th class="num">Giriş</th><th class="num">Güncel</th>
      <th class="num">Aktif Stop</th><th class="num">TP1 (%25)</th><th class="num">TP2 (%25)</th><th class="num">Açık K/Z (R)</th>
    </tr></thead><tbody>${openRows}</tbody></table>
    <h2>8/8 Swing'e Hazır İzleme Listesi — Giriş, Stop &amp; Hedef Analizi</h2>
    <table><thead><tr>
      <th>Hisse</th><th>Puan / Setup</th><th>Durum</th><th class="num">Fiyat</th><th class="num">Sıkışma Üstü</th>
      <th class="num">LOD Stop / ADR</th><th class="num">TP1 / TP2</th><th class="num">R:R</th>
    </tr></thead><tbody>${pendingRows}</tbody></table>
    <h2>Son İşlemler &amp; Kapanan Pozisyonlar</h2>
    <table><thead><tr>
      <th>Tarih</th><th>Hisse</th><th>İşlem</th><th class="num">Adet</th><th class="num">Fiyat</th><th class="num">K/Z (R)</th><th>Açıklama</th>
    </tr></thead><tbody>${tradeRows}</tbody></table>
    <div class="rules"><b>Uygulanan Swing Trade Kuralları (Sıkışma Kırılımı + LOD Stop ≤ 1× ADR):</b> Hisseler 5 çekirdek kritere göre (<b>yeterli hacim, volatilite ADR14 ≥ %2, önceki güçlü ralli, dinlenme/fiyat aralığı daralması, kısa vadeli EMA 8/21 yakınlığı</b>) artı trend, göreceli güç ve Risk/Ödül ile en güçlüden en zayıfa puanlanır (8/8). <b>Kırılım gelmezse işlem yok:</b> yalnızca sıkışma bölgesinin üst sınırını (<code>ConsolidationHigh</code>) aşan, son kapanan 15dk mumu üstünde olan, +%3'ten fazla uzamamış ve tahmini RVOL ≥ 1.0x (&gt; dün hacim) veren hisseler alınır. <b>LOD Stop &amp; ADR Kapısı:</b> stop giriş anına kadar oluşan günün en düşük fiyatı (LOD) alınır; <code>(Giriş − LOD) / Giriş &gt; ADR14%</code> ise işlem pas geçilir (<code>STOP &gt; 1x ADR (PAS)</code>). Sabit risk boyutlandırma uygulanır (tam <code>EMA8&gt;21&gt;50</code> yükselişte %1.0 risk, geçiş/yatay rejimde %0.5 risk; <code>BEARISH</code>'te alım yok). TP1'de %25 satılıp stop başa başa, TP2'de %25 daha satılıp stop EMA 21'e çekilir; TP2 öncesi EMA 21, TP2 sonrası EMA 8 altında kapanışta çıkılır.</div>
    <div class="foot">Sanal işlem laboratuvarıdır; gerçek yatırım tavsiyesi değildir.</div>
  </body></html>`;

  return renderHtmlToPdf(html, pdfPath);
}
