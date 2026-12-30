// ==============================================================================
// GitHub Pages Statik Türkçe Web Paneli Üreticisi (Martin Luk Tarzı)
// Tüm bağlantılar göreceli (relative) yoldur -> GitHub Pages subpath uyumlu!
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { buildEquityCurveSvg } from './pdfReports.mjs';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(val, dec = 2, suffix = '', signed = false) {
  if (val === null || val === undefined) return '—';
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const prefix = signed && n > 0 ? '+' : '';
  return `${prefix}${n.toFixed(dec)}${suffix}`;
}

function fmtSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function clsSign(val) {
  const n = Number(val);
  if (n > 0) return 'pos';
  if (n < 0) return 'neg';
  return 'neu';
}

export function buildStaticSite({ dataDir, docsDir }) {
  fs.mkdirSync(docsDir, { recursive: true });
  const docsReportsDir = path.join(docsDir, 'reports');
  fs.mkdirSync(docsReportsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, '.nojekyll'), '', 'utf8');

  // Rapor dosyalarını tara ve en yeni 30 tanesini tut
  const reports = [];
  if (fs.existsSync(docsReportsDir)) {
    const pdfs = fs.readdirSync(docsReportsDir)
      .filter((f) => f.toLowerCase().endsWith('.pdf'))
      .map((f) => {
        const full = path.join(docsReportsDir, f);
        const st = fs.statSync(full);
        return {
          filename: f,
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs,
          updatedAt: st.mtime.toISOString().slice(0, 19).replace('T', ' ')
        };
      })
      .sort((a, b) => {
        const aLatest = a.filename.includes('_latest.pdf') ? 1 : 0;
        const bLatest = b.filename.includes('_latest.pdf') ? 1 : 0;
        if (aLatest !== bLatest) return bLatest - aLatest;
        return b.mtimeMs - a.mtimeMs;
      });

    for (const old of pdfs.slice(30)) {
      if (!old.filename.includes('_latest.pdf')) {
        try { fs.unlinkSync(path.join(docsReportsDir, old.filename)); } catch {}
      }
    }
    reports.push(...pdfs.slice(0, 30));
  }

  const pfPath = path.join(dataDir, 'portfolio.json');
  const scanPath = path.join(dataDir, 'swing_scan_latest.json');
  const pf = fs.existsSync(pfPath)
    ? JSON.parse(fs.readFileSync(pfPath, 'utf8'))
    : { InitialCash: 1000, Cash: 1000, OpenMarketValue: 0, TotalEquity: 1000, TotalPnlUsd: 0, TotalPnlPct: 0, DailyChangeUsd: 0, DailyChangePct: 0, WinRatePct: 0, AvgR: 0, MaxPositions: 5, MarketRegime: 'BEKLEMEDE', MarketNote: 'İlk canlı tarama bekleniyor.', OpenPositions: [], PendingEntries: [], ClosedTrades: [], DailyHistory: [] };
  const scan = fs.existsSync(scanPath)
    ? JSON.parse(fs.readFileSync(scanPath, 'utf8'))
    : { GeneratedAt: '', TvTotalCount: 0, AnalyzedCount: 0, Results: [], MarketRegime: {} };

  const qqq = scan.MarketRegime?.QQQ || null;
  const spy = scan.MarketRegime?.SPY || null;
  const top50 = (scan.Results || []).slice(0, 50);
  const readyCount = (scan.Results || []).filter((r) => Boolean(r.SwingReady)).length;

  const builtAtUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const builtAtTrt = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date());

  const eqSvg = buildEquityCurveSvg(pf.DailyHistory || [], pf.InitialCash || 1000, true);

  // Rapor tablosu
  const reportRows = reports.length > 0
    ? reports.map((r) => {
      const kind = r.filename.includes('portfolio') ? 'Günlük $1.000 Portföy' : 'Top 50 Detaylı';
      const badgeCls = r.filename.includes('portfolio') ? 'badge-blue' : 'badge-purple';
      return `<tr>
        <td><strong>${esc(r.filename)}</strong></td>
        <td><span class="badge ${badgeCls}">${kind}</span></td>
        <td>${esc(r.updatedAt)}</td>
        <td>${fmtSize(r.sizeBytes)}</td>
        <td class="actions">
          <a class="btn btn-primary" href="reports/${esc(r.filename)}" target="_blank" rel="noopener">Tarayıcıda Aç</a>
          <a class="btn btn-ghost" href="reports/${esc(r.filename)}" download="${esc(r.filename)}">İndir</a>
        </td>
      </tr>`;
    }).join('\n')
    : `<tr><td colspan="5" class="empty">Henüz canlı PDF raporu yok.</td></tr>`;

  // Açık pozisyonlar
  const openRows = (pf.OpenPositions || []).length > 0
    ? pf.OpenPositions.map((p) => {
      const upnl = Number(p.UnrealizedPnlUsd || 0);
      return `<tr>
        <td><strong>${esc(p.Symbol)}</strong></td>
        <td>${esc(p.EntryScore)} ${esc(p.EntryGrade)} &bull; <span class="badge">${esc(p.EntrySetup)}</span></td>
        <td>${fmtNum(p.RemainingShares, 4)}</td>
        <td>$${fmtNum(p.EntryPrice, 2)}</td>
        <td>$${fmtNum(p.LastPrice, 2)} <span class="mini">${esc(p.SessionTag || '')}</span></td>
        <td>$${fmtNum(p.CurrentStop, 2)}<div class="sub">${esc(p.StopReason)}${p.StopToAdrRatio ? ` (${fmtNum(p.StopToAdrRatio, 2, '×')} ADR)` : ''}</div></td>
        <td>$${fmtNum(p.Tp1Price, 2)} ${p.Tp1Hit ? '<span class="pos">✓</span>' : ''}</td>
        <td>$${fmtNum(p.Tp2Price, 2)} ${p.Tp2Hit ? '<span class="pos">✓</span>' : ''}</td>
        <td class="${clsSign(upnl)}"><strong>${fmtNum(upnl, 2, '$', true)} (${fmtNum(p.CurrentR, 2, 'R', true)})</strong></td>
      </tr>`;
    }).join('\n')
    : `<tr><td colspan="9" class="empty">Şu an açık pozisyon yok. Giriş tetiği bekleyen 8/8 hisseler aşağıda izleniyor.</td></tr>`;

  // 8/8 Swing'e Hazır (PendingEntries)
  const pendingRows = (pf.PendingEntries || []).length > 0
    ? pf.PendingEntries.map((pe) => {
      const s = String(pe.TriggerStatus || '');
      const stCls = (s === 'POZİSYON AÇILDI' || s === 'POZİSYON AÇIK') ? 'st-open' : (s === 'TETİK BEKLİYOR' || s === '15DK MUM BEKLİYOR' || s === 'HACİM ONAYI BEKLİYOR' ? 'st-wait' : 'st-skip');
      return `<tr>
        <td><a class="sym-link" href="${esc(pe.TradingViewUrl)}" target="_blank" rel="noopener"><strong>${esc(pe.Symbol)}</strong> ↗</a><div class="sub">${esc(pe.Description)}${pe.NextEarningsDate ? ` · Bilanço: ${esc(pe.NextEarningsDate)}` : ''}</div></td>
        <td><strong>${pe.TotalScore}</strong> ${esc(pe.Grade)} &bull; ${esc(pe.SetupTag)}<div class="sub">Tahm. RVOL: ${fmtNum(pe.ProjRvol20, 2)}x</div></td>
        <td><span class="badge ${stCls}">${esc(s)}</span></td>
        <td>$${fmtNum(pe.CurrentPrice, 2)}<div class="sub">15dk: ${pe.Closed15m ? '$' + fmtNum(pe.Closed15m, 2) : '—'}</div></td>
        <td><strong>$${fmtNum(pe.ConsolidationHigh || pe.EntryPrice, 2)}</strong><div class="sub">${fmtNum(pe.DistToEntryPct, 2, '%', true)}</div></td>
        <td>$${fmtNum(pe.LodStop || pe.StdStop, 2)}<div class="sub">-${fmtNum(pe.RiskPct, 2)}% · ${fmtNum(pe.StopToAdrRatio, 2, '×')} ADR</div></td>
        <td>$${fmtNum(pe.Tp1Price, 2)} / $${fmtNum(pe.Tp2Price, 2)}</td>
        <td><strong>${fmtNum(pe.RrTp1, 2)}R</strong></td>
        <td class="note-cell">${esc(pe.StatusNote)}</td>
      </tr>`;
    }).join('\n')
    : `<tr><td colspan="9" class="empty">Bu taramada tüm 8/8 kuralı sağlayan hisse bulunamadı.</td></tr>`;

  // Son işlemler
  const recentClosed = [...(pf.ClosedTrades || [])].reverse().slice(0, 20);
  const closedRows = recentClosed.length > 0
    ? recentClosed.map((t) => {
      const pnl = Number(t.PnlUsd || 0);
      return `<tr>
        <td>${esc(t.Date)}</td>
        <td><strong>${esc(t.Symbol)}</strong></td>
        <td><span class="badge">${esc(t.Action)}</span></td>
        <td>${fmtNum(t.Shares, 4)}</td>
        <td>$${fmtNum(t.Price, 2)}</td>
        <td class="${t.Action === 'BUY' ? 'neu' : clsSign(pnl)}"><strong>${t.Action === 'BUY' ? '—' : `${fmtNum(pnl, 2, '$', true)} (${fmtNum(t.RMultiple, 2, 'R', true)})`}</strong></td>
        <td class="note-cell">${esc(t.Reason)}</td>
      </tr>`;
    }).join('\n')
    : `<tr><td colspan="7" class="empty">Henüz gerçekleşmiş işlem yok.</td></tr>`;

  // Top 50 tablo verisi (istemci tarafı filtre & arama)
  const top50Rows = top50.map((r, i) => {
    const ready = r.SwingReady ? '1' : '0';
    const setupKey = String(r.SetupTag || '');
    return `<tr class="t50-row" data-sym="${esc(String(r.Symbol).toLowerCase())}" data-ready="${ready}" data-setup="${esc(setupKey)}">
      <td>${i + 1}</td>
      <td><a class="sym-link" href="${esc(r.TradingViewUrl)}" target="_blank" rel="noopener"><strong>${esc(r.Symbol)}</strong> ↗</a></td>
      <td><strong>${r.TotalScore}</strong> ${esc(r.Grade)}</td>
      <td><span class="badge ${r.SwingReady ? 'st-open' : ''}">${r.ChecklistPassedCount}/8</span></td>
      <td>${esc(setupKey)}</td>
      <td>$${fmtNum(r.Close, 2)}</td>
      <td class="${clsSign(r.DailyChangePct)}">${fmtNum(r.DailyChangePct, 2, '%', true)}</td>
      <td>${fmtNum(r.PriorRallyPct, 1, '%', true)}</td>
      <td>$${fmtNum(r.ConsolidationHigh || r.EntryPrice, 2)}</td>
      <td>$${fmtNum(r.LodStop || r.StdStop, 2)}</td>
      <td class="${Number(r.StopToAdrRatio) > 1 ? 'neg' : ''}">${fmtNum(r.StopToAdrRatio, 2, '×')}</td>
      <td><strong>${fmtNum(r.RrTp1, 2)}R</strong></td>
    </tr>`;
  }).join('\n');

  const regimeText = qqq ? `${qqq.LabelTr}` : String(pf.MarketRegime || 'BEKLEMEDE');
  const regimeBanner = qqq
    ? `<b>QQQ:</b> $${fmtNum(qqq.Close, 2)} (EMA8 $${fmtNum(qqq.Ema8, 2)} / EMA21 $${fmtNum(qqq.Ema21, 2)} / EMA50 $${fmtNum(qqq.Ema50, 2)}) &nbsp;|&nbsp; <b>SPY:</b> $${fmtNum(spy?.Close, 2)} (${esc(spy?.LabelTr || '-')})`
    : 'İlk canlı tarama bekleniyor.';

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Swing Trade $1.000 Sanal Portföy Paneli — EMA 8/21/50</title>
  <style>
    :root { --bg:#0b1120; --card:#111827; --border:#1f2937; --text:#e5e7eb; --muted:#9ca3af; --accent:#3b82f6; --green:#10b981; --red:#ef4444; --amber:#f59e0b; --purple:#8b5cf6; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); line-height:1.48; }
    .wrap { max-width:1240px; margin:0 auto; padding:22px 16px 48px; }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:18px; padding-bottom:14px; border-bottom:1px solid var(--border); }
    h1 { margin:0; font-size:1.42rem; } .sub { color:var(--muted); font-size:0.86rem; margin-top:2px; }
    .regime-pill { background:rgba(16,185,129,0.14); color:#6ee7b7; border:1px solid rgba(16,185,129,0.35); padding:6px 13px; border-radius:999px; font-weight:600; font-size:0.82rem; }
    .regime-pill.bear { background:rgba(239,68,68,0.14); color:#fca5a5; border-color:rgba(239,68,68,0.35); }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:11px; margin-bottom:16px; }
    .kpi { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:13px; }
    .kpi .label { color:var(--muted); font-size:0.74rem; text-transform:uppercase; letter-spacing:.04em; }
    .kpi .value { font-size:1.25rem; font-weight:700; margin-top:4px; }
    .kpi .hint { color:var(--muted); font-size:0.76rem; margin-top:2px; }
    .banner { background:rgba(59,130,246,0.08); border:1px solid rgba(59,130,246,0.28); border-radius:10px; padding:11px 14px; margin-bottom:12px; font-size:0.88rem; }
    .coach { background:rgba(16,185,129,0.07); border-left:3px solid var(--green); border-radius:8px; padding:10px 14px; margin-bottom:16px; font-size:0.88rem; }
    section { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:15px; margin-bottom:16px; overflow-x:auto; }
    h2 { margin:0 0 11px; font-size:1.02rem; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; }
    table { width:100%; border-collapse:collapse; font-size:0.84rem; }
    th, td { text-align:left; padding:8px 9px; border-bottom:1px solid var(--border); white-space:nowrap; vertical-align:middle; }
    th { color:var(--muted); font-weight:600; font-size:0.75rem; text-transform:uppercase; }
    tr:last-child td { border-bottom:none; }
    .note-cell { white-space:normal; min-width:190px; max-width:300px; font-size:0.78rem; color:#cbd5e1; }
    .empty { text-align:center; color:var(--muted); padding:16px; }
    .pos { color:var(--green); } .neg { color:var(--red); } .neu { color:var(--text); }
    .mini { font-size:0.68rem; background:#1e293b; color:#93c5fd; padding:1px 5px; border-radius:4px; margin-left:3px; }
    .badge { display:inline-block; padding:2px 8px; border-radius:6px; background:#1f2937; color:#d1d5db; font-size:0.73rem; font-weight:600; }
    .badge-blue { background:rgba(59,130,246,0.2); color:#93c5fd; }
    .badge-purple { background:rgba(139,92,246,0.2); color:#c4b5fd; }
    .st-open { background:rgba(16,185,129,0.2); color:#6ee7b7; }
    .st-wait { background:rgba(245,158,11,0.2); color:#fcd34d; }
    .st-skip { background:rgba(239,68,68,0.18); color:#fca5a5; }
    .btn { display:inline-block; padding:5px 10px; border-radius:7px; text-decoration:none; font-size:0.78rem; font-weight:600; }
    .btn-primary { background:var(--accent); color:#fff; } .btn-ghost { border:1px solid var(--border); color:var(--text); }
    .actions { display:flex; gap:6px; }
    .sym-link { color:#93c5fd; text-decoration:none; } .sym-link:hover { text-decoration:underline; }
    .filters { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    .fbtn { background:#1f2937; color:#d1d5db; border:1px solid #374151; padding:4px 9px; border-radius:6px; font-size:0.76rem; cursor:pointer; }
    .fbtn.active { background:var(--accent); color:#fff; border-color:var(--accent); }
    .sinput { background:#0b1120; color:var(--text); border:1px solid #374151; border-radius:6px; padding:4px 9px; font-size:0.8rem; width:160px; }
    .schedule { color:var(--muted); font-size:0.8rem; margin-top:8px; }
    footer { text-align:center; color:var(--muted); font-size:0.78rem; margin-top:20px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Swing Trade $1.000 Sanal Portföy Paneli</h1>
        <div class="sub">Sıkışma Kırılımı (Kırılım Yoksa İşlem Yok) &bull; Günün Dibi (LOD) Stop ≤ 1× ADR14 &bull; EMA 8/21/50 &bull; 7/24 GitHub Actions</div>
      </div>
      <div class="regime-pill ${qqq?.Status === 'BEARISH' ? 'bear' : ''}">${esc(regimeText)}</div>
    </header>

    <div class="kpis">
      <div class="kpi"><div class="label">Özsermaye</div><div class="value">$${fmtNum(pf.TotalEquity, 2)}</div><div class="hint">Başlangıç: $${fmtNum(pf.InitialCash, 0)}</div></div>
      <div class="kpi"><div class="label">Toplam Getiri</div><div class="value ${clsSign(pf.TotalPnlUsd)}">${fmtNum(pf.TotalPnlPct, 2, '%', true)}</div><div class="hint">${fmtNum(pf.TotalPnlUsd, 2, '$', true)}</div></div>
      <div class="kpi"><div class="label">Günlük K/Z</div><div class="value ${clsSign(pf.DailyChangeUsd)}">${fmtNum(pf.DailyChangeUsd, 2, '$', true)}</div><div class="hint">${fmtNum(pf.DailyChangePct, 2, '%', true)}</div></div>
      <div class="kpi"><div class="label">Nakit / Açık</div><div class="value">$${fmtNum(pf.Cash, 2)}</div><div class="hint">${(pf.OpenPositions || []).length}/${pf.MaxPositions || 5} pozisyon ($${fmtNum(pf.OpenMarketValue, 0)})</div></div>
      <div class="kpi"><div class="label">Kazanma / Ort. R</div><div class="value">%${fmtNum(pf.WinRatePct, 1)}</div><div class="hint">${fmtNum(pf.AvgR, 2, 'R', true)}</div></div>
      <div class="kpi"><div class="label">8/8 Swing'e Hazır</div><div class="value pos">${readyCount}</div><div class="hint">${scan.AnalyzedCount || 0} hisseden</div></div>
    </div>

    <div class="banner">${regimeBanner}</div>
    <div class="coach"><strong>Portföy &amp; Giriş Kural Notu:</strong> ${esc(pf.MarketNote || '')}</div>

    <section>
      <h2>PDF Raporları (Top 50 &amp; Günlük $1.000 Portföy)</h2>
      <table>
        <thead><tr><th>Dosya</th><th>Tür</th><th>Güncellenme (UTC)</th><th>Boyut</th><th>İşlem</th></tr></thead>
        <tbody>${reportRows}</tbody>
      </table>
      <div class="schedule">Otomatik Takvim (Pzt–Cum, yaz/kış saati uyumlu): Premarket 09:00 ET (16:00/17:00 TSİ) &bull; Her 15 dk canlı giriş/stop/TP kontrolü (09:30–15:50 ET) &bull; Gün sonu EMA 8/21 iz süren stop (15:50 ET) &bull; Kapanış +15 dk Top 50 &amp; Portföy PDF (16:15 ET → yazın 23:15, kışın 00:15 TSİ).</div>
    </section>

    <section>
      <h2>Sermaye Eğrisi ($1.000 Sanal Portföy)</h2>
      ${eqSvg}
    </section>

    <section>
      <h2>Açık Pozisyonlar (${(pf.OpenPositions || []).length}/${pf.MaxPositions || 5})</h2>
      <table>
        <thead><tr><th>Hisse</th><th>Puan / Setup</th><th>Adet</th><th>Giriş</th><th>Güncel</th><th>Aktif Stop</th><th>TP1 (%25)</th><th>TP2 (%25)</th><th>Açık K/Z (R)</th></tr></thead>
        <tbody>${openRows}</tbody>
      </table>
    </section>

    <section>
      <h2>8/8 Swing'e Hazır Listesi — Giriş Noktası, Stop &amp; Hedef Analizi (${(pf.PendingEntries || []).length})</h2>
      <table>
        <thead><tr><th>Hisse</th><th>Puan / Setup</th><th>Tetik Durumu</th><th>Güncel</th><th>Sıkışma Üstü</th><th>LOD Stop / ADR</th><th>TP1 / TP2</th><th>R:R</th><th>Değerlendirme</th></tr></thead>
        <tbody>${pendingRows}</tbody>
      </table>
    </section>

    <section>
      <h2>Son İşlemler &amp; Kapanan Pozisyonlar</h2>
      <table>
        <thead><tr><th>Tarih</th><th>Hisse</th><th>İşlem</th><th>Adet</th><th>Fiyat</th><th>K/Z (R)</th><th>Neden</th></tr></thead>
        <tbody>${closedRows}</tbody>
      </table>
    </section>

    <section>
      <h2>
        <span>En İyi 50 Hisse Tarama Tablosu</span>
        <span class="filters">
          <button class="fbtn active" onclick="filterT50('ALL', this)">Tümü (${top50.length})</button>
          <button class="fbtn" onclick="filterT50('READY', this)">8/8 Hazır (${readyCount})</button>
          <button class="fbtn" onclick="filterT50('KIRILIM', this)">Kırılım</button>
          <button class="fbtn" onclick="filterT50('ALARM', this)">Alarm</button>
          <input class="sinput" id="t50Search" placeholder="Sembol ara..." oninput="applyT50()" />
        </span>
      </h2>
      <table>
        <thead><tr><th>#</th><th>Sembol</th><th>Puan</th><th>Kural</th><th>Setup</th><th>Fiyat</th><th>Gün%</th><th>Ralli%</th><th>Sıkışma Üstü</th><th>LOD Stop</th><th>Stop/ADR</th><th>R:R</th></tr></thead>
        <tbody>${top50Rows || '<tr><td colspan="12" class="empty">Henüz tarama sonucu yok.</td></tr>'}</tbody>
      </table>
    </section>

    <footer>Sanal işlem laboratuvarıdır; yatırım tavsiyesi değildir. &bull; Son derleme: ${builtAtTrt} TSİ (${builtAtUtc} UTC)</footer>
  </div>
  <script>
    let t50Mode = 'ALL';
    function filterT50(mode, btn) {
      t50Mode = mode;
      document.querySelectorAll('.fbtn').forEach(b => b.classList.remove('active'));
      if (btn) btn.classList.add('active');
      applyT50();
    }
    function applyT50() {
      const q = (document.getElementById('t50Search').value || '').trim().toLowerCase();
      document.querySelectorAll('.t50-row').forEach(tr => {
        const sym = tr.getAttribute('data-sym') || '';
        const ready = tr.getAttribute('data-ready') === '1';
        const setup = tr.getAttribute('data-setup') || '';
        let ok = !q || sym.includes(q);
        if (ok && t50Mode === 'READY') ok = ready;
        else if (ok && t50Mode === 'KIRILIM') ok = setup.includes('KIRILIM') && !setup.includes('ALARM');
        else if (ok && t50Mode === 'ALARM') ok = setup.includes('ALARM');
        tr.style.display = ok ? '' : 'none';
      });
    }
  </script>
</body>
</html>`;

  fs.writeFileSync(path.join(docsDir, 'index.html'), html, 'utf8');

  const statusObj = {
    updatedAtUtc: builtAtUtc,
    updatedAtTrt: builtAtTrt,
    equity: pf.TotalEquity,
    cash: pf.Cash,
    totalPnlUsd: pf.TotalPnlUsd,
    totalPnlPct: pf.TotalPnlPct,
    openCount: (pf.OpenPositions || []).length,
    readyCount,
    regime: regimeText,
    reports: reports.map((r) => r.filename)
  };
  fs.writeFileSync(path.join(docsDir, 'status.json'), JSON.stringify(statusObj, null, 2), 'utf8');
  return statusObj;
}
