// ==============================================================================
// Swing Trade Terminali v3.0 — Top 50 Detaylı PDF Rapor Üreticisi
// Node.js + Headless Chrome/Chromium/Edge (PdfReportGenerator.ps1 karşılığı)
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

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swing-v3-pdf-'));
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
    return `<tr class="${r.SwingReady ? 'row-ready' : ''}">
      <td><b>${i + 1}</b></td><td><b>${esc(r.Symbol)}</b></td><td class="sm-sec">${esc(r.Sector)}</td>
      <td class="num"><b>${r.TotalScore}</b> ${esc(r.Grade)}</td><td class="ctr">${readyBadge}</td>
      <td class="sm-tag">${esc(r.SetupTag)}</td><td class="num">$${fmtNum(r.Close, 2)}</td>
      <td class="num">${fmtNum(r.PriorRallyPct, 1, '%', true)}</td><td class="num">${fmtNum(r.ContractionRatio, 2, 'x')}</td>
      <td class="num">${fmtNum(r.Adr14Pct, 1, '%')}</td><td class="num">${fmtNum(r.RelVol20, 2, 'x')}</td>
      <td class="num">$${fmtNum(r.StdStop, 2)}</td><td class="num">$${fmtNum(r.Tp1Price, 2)}</td>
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
        <div class="ts-box"><span>Giriş / Alarm</span><b>$${fmtNum(r.EntryPrice, 2)}</b></div>
        <div class="ts-box stop"><span>Std Stop / Risk</span><b>$${fmtNum(r.StdStop, 2)} (-${fmtNum(r.RiskPct, 1)}%)</b></div>
        <div class="ts-box"><span>Sıkı Stop</span><b>$${fmtNum(r.TightStop, 2)} (-${fmtNum(r.TightRiskPct, 1)}%)</b></div>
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
      <h1>Swing Trade v3.0 — En İyi ${topList.length} Hisse Detaylı Kurulum &amp; Kural Raporu${isDemo ? ' [DEMO]' : ''}</h1>
      <div class="meta">Oluşturulma: ${trDate} TRT &bull; Kaynak: ${esc(sourceLabel)} &bull; 100 Puan / 8 Kural &bull; Trend:25 · Kurulum:30 · Hacim:20 · RS/ADR:15 · R/R:10</div>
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
    <div class="auto-box"><b>★ 8/8 Swing'e Hazır (Otomatik İzleme Listesi):</b> ${esc(readyList.map((r) => r.Symbol).join(', ') || 'Bu taramada 8/8 kuralı sağlayan hisse yok.')}</div>
    <h2 class="sec">Özet Sıralama Tablosu (En İyi ${topList.length} Hisse)</h2>
    <table class="sum"><thead><tr>
      <th>#</th><th>Sembol</th><th>Sektör</th><th class="num">Puan</th><th class="ctr">Kural</th><th>Setup</th>
      <th class="num">Fiyat</th><th class="num">Ralli%</th><th class="num">Daral.</th><th class="num">ADR%</th>
      <th class="num">RVOL</th><th class="num">Stop</th><th class="num">TP1</th><th class="num">R:R</th>
    </tr></thead><tbody>${summaryRows}</tbody></table>
    <div class="page-break"></div>
    <h2 class="sec">Detaylı Hisse Dosyaları</h2>${cardsHtml}
    <div class="foot-note">Yatırım danışmanlığı kapsamında değildir. Teknik analiz ve eğitim amaçlı üretilmiştir.</div>
  </body></html>`;

  return renderHtmlToPdf(html, pdfPath);
}
