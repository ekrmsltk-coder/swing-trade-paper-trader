// ==============================================================================
// Swing Trade Terminali v3.0 — GitHub Pages Statik Türkçe Web Paneli Üreticisi
// Sanal Portföy ($1,000) YOK — sadece Top 50 Tarama, 8/8 Kurallar,
// Otomatik İzleme Listesi, Top 50 Detaylı PDF, Detay Çekmecesi & Strateji/Pine
// Tüm bağlantılar göreceli (relative) -> GitHub Pages subpath uyumlu!
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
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

  // Eski portföy PDF'lerini temizle ve sadece Top 50 PDF raporlarını listele
  const reports = [];
  if (fs.existsSync(docsReportsDir)) {
    for (const f of fs.readdirSync(docsReportsDir)) {
      if (f.toLowerCase().startsWith('swing_portfolio_')) {
        try { fs.unlinkSync(path.join(docsReportsDir, f)); } catch {}
      }
    }
    const pdfs = fs.readdirSync(docsReportsDir)
      .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.toLowerCase().startsWith('swing_portfolio_'))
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

  const scanPath = path.join(dataDir, 'swing_scan_latest.json');
  const wlPath = path.join(dataDir, 'watchlist.json');
  const pinePath = path.join(docsDir, 'SwingTrade_CumaCevik_8_21_50.pine');

  const scan = fs.existsSync(scanPath)
    ? JSON.parse(fs.readFileSync(scanPath, 'utf8'))
    : { GeneratedAt: '', Source: '', TvTotalCount: 0, AnalyzedCount: 0, EligibleCount: 0, Results: [], MarketRegime: {}, AutoWatchlistAdded: [] };
  const wl = fs.existsSync(wlPath)
    ? JSON.parse(fs.readFileSync(wlPath, 'utf8'))
    : { items: [] };
  const pineCode = fs.existsSync(pinePath)
    ? fs.readFileSync(pinePath, 'utf8')
    : '// SwingTrade_CumaCevik_8_21_50.pine bulunamadı.';

  const qqq = scan.MarketRegime?.QQQ || null;
  const spy = scan.MarketRegime?.SPY || null;
  const allResults = Array.isArray(scan.Results) ? scan.Results : [];
  const top50 = allResults.slice(0, 50);
  const readyList = top50.filter((r) => Boolean(r.SwingReady));
  const wlItems = Array.isArray(wl.items) ? wl.items : [];

  const builtAtUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const builtAtTrt = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date());

  const regimeText = qqq ? `${qqq.LabelTr}` : 'TARAMA BEKLENİYOR';
  const regimeBanner = qqq
    ? `<b>QQQ:</b> $${fmtNum(qqq.Close, 2)} (EMA8 $${fmtNum(qqq.Ema8, 2)} / EMA21 $${fmtNum(qqq.Ema21, 2)} / EMA50 $${fmtNum(qqq.Ema50, 2)}) &nbsp;|&nbsp; <b>SPY:</b> $${fmtNum(spy?.Close, 2)} (${esc(spy?.LabelTr || '-')})`
    : 'İlk canlı tarama bekleniyor.';

  const readyChipsHtml = readyList.length > 0
    ? readyList.map((r) => `<button class="chip-ready" type="button" onclick="openDrawer('${esc(r.Symbol)}')">★ ${esc(r.Symbol)} <span>${r.TotalScore} ${esc(r.Grade)}</span></button>`).join('\n')
    : '<span class="muted">Bu taramada 8/8 kuralı geçen hisse bulunmadı.</span>';

  const top50Rows = top50.map((r, i) => {
    const ready = r.SwingReady ? '1' : '0';
    const setupKey = String(r.SetupTag || 'TREND SÜRÜŞÜ');
    const setupCls = setupKey.includes('ALARM') ? 'st-wait' : (setupKey.includes('KIRILIM') ? 'st-open' : 'st-trend');
    return `<tr class="t50-row" data-sym="${esc(String(r.Symbol).toLowerCase())}" data-ready="${ready}" data-setup="${esc(setupKey)}" onclick="openDrawer('${esc(r.Symbol)}')">
      <td>${i + 1}</td>
      <td><strong class="sym-click">${esc(r.Symbol)}</strong><div class="sub-sm">${esc(r.Exchange || 'NASDAQ')}</div></td>
      <td class="sec-cell">${esc(r.Sector || '—')}</td>
      <td><strong>${r.TotalScore}</strong> <span class="grade-pill">${esc(r.Grade)}</span></td>
      <td><span class="badge ${r.SwingReady ? 'st-open' : ''}">${r.ChecklistPassedCount ?? 0}/${r.ChecklistTotal ?? 8}</span></td>
      <td><span class="badge ${setupCls}">${esc(setupKey)}</span></td>
      <td>$${fmtNum(r.Close, 2)}</td>
      <td class="${clsSign(r.DailyChangePct)}">${fmtNum(r.DailyChangePct, 2, '%', true)}</td>
      <td class="pos">${fmtNum(r.PriorRallyPct, 1, '%', true)}</td>
      <td>${fmtNum(r.ContractionRatio, 2, 'x')}</td>
      <td>${fmtNum(r.Adr14Pct, 1, '%')}</td>
      <td>${fmtNum(r.RelVol20, 2, 'x')}</td>
      <td>$${fmtNum(r.EntryPrice, 2)}</td>
      <td class="neg">$${fmtNum(r.StdStop, 2)}</td>
      <td class="pos">$${fmtNum(r.Tp1Price, 2)}</td>
      <td><strong>${fmtNum(r.RrTp1, 2)}R</strong></td>
    </tr>`;
  }).join('\n');

  const reportRows = reports.length > 0
    ? reports.map((r) => {
      const isLatest = r.filename.includes('_latest.pdf');
      return `<tr>
        <td><strong>${esc(r.filename)}</strong></td>
        <td><span class="badge ${isLatest ? 'badge-blue' : 'badge-purple'}">${isLatest ? 'Güncel Top 50' : 'Arşiv Top 50'}</span></td>
        <td>${esc(r.updatedAt)}</td>
        <td>${fmtSize(r.sizeBytes)}</td>
        <td class="actions">
          <a class="btn btn-primary" href="reports/${esc(r.filename)}" target="_blank" rel="noopener">Tarayıcıda Aç</a>
          <a class="btn btn-ghost" href="reports/${esc(r.filename)}" download="${esc(r.filename)}">İndir</a>
        </td>
      </tr>`;
    }).join('\n')
    : `<tr><td colspan="5" class="empty">Henüz Top 50 PDF raporu üretilmedi.</td></tr>`;

  const embeddedData = safeJsonForScript({
    top50,
    watchlist: wlItems,
    generatedAt: scan.GeneratedAt || '',
    source: scan.Source || ''
  });

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Swing Trade Terminali v3.0 — EMA 8 / 21 / 50</title>
  <style>
    :root { --bg:#0b1120; --card:#111827; --card2:#0f172a; --border:#1f2937; --text:#e5e7eb; --muted:#9ca3af; --accent:#3b82f6; --green:#10b981; --red:#ef4444; --amber:#f59e0b; --purple:#8b5cf6; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
    .wrap { max-width:1380px; margin:0 auto; padding:18px 16px 52px; }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border); }
    .brand { display:flex; align-items:center; gap:10px; }
    .logo { width:36px; height:36px; border-radius:9px; background:linear-gradient(135deg,#2563eb,#1d4ed8); display:flex; align-items:center; justify-content:center; font-weight:900; font-size:0.95rem; color:#fff; }
    h1 { margin:0; font-size:1.3rem; }
    .sub { color:var(--muted); font-size:0.82rem; margin-top:1px; }
    .top-right { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
    .regime-pill { background:rgba(16,185,129,0.14); color:#6ee7b7; border:1px solid rgba(16,185,129,0.35); padding:5px 12px; border-radius:999px; font-weight:600; font-size:0.78rem; }
    .regime-pill.bear { background:rgba(239,68,68,0.14); color:#fca5a5; border-color:rgba(239,68,68,0.35); }
    .btn { display:inline-flex; align-items:center; gap:5px; padding:6px 11px; border-radius:7px; text-decoration:none; font-size:0.8rem; font-weight:600; cursor:pointer; border:none; }
    .btn-primary { background:var(--accent); color:#fff; } .btn-primary:hover { filter:brightness(1.1); }
    .btn-ghost { background:transparent; border:1px solid #374151; color:var(--text); } .btn-ghost:hover { background:#1f2937; }
    .btn-danger { background:rgba(239,68,68,0.18); color:#fca5a5; border:1px solid rgba(239,68,68,0.35); }
    .tabs { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:14px; }
    .tab-btn { background:var(--card); color:var(--muted); border:1px solid var(--border); padding:8px 14px; border-radius:8px; font-size:0.84rem; font-weight:600; cursor:pointer; }
    .tab-btn.active { background:var(--accent); color:#fff; border-color:var(--accent); }
    .tab-count { background:rgba(255,255,255,0.16); padding:1px 6px; border-radius:999px; font-size:0.73rem; margin-left:4px; }
    .tab-panel { display:none; } .tab-panel.active { display:block; }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-bottom:12px; }
    .kpi { background:var(--card); border:1px solid var(--border); border-radius:11px; padding:12px; }
    .kpi .label { color:var(--muted); font-size:0.72rem; text-transform:uppercase; letter-spacing:.04em; }
    .kpi .value { font-size:1.35rem; font-weight:800; margin-top:3px; }
    .kpi .hint { color:var(--muted); font-size:0.74rem; margin-top:2px; }
    .banner { background:rgba(59,130,246,0.08); border:1px solid rgba(59,130,246,0.28); border-radius:9px; padding:9px 13px; margin-bottom:11px; font-size:0.84rem; }
    .ready-strip { background:rgba(16,185,129,0.07); border:1px solid rgba(16,185,129,0.28); border-radius:9px; padding:9px 12px; margin-bottom:14px; display:flex; flex-wrap:wrap; align-items:center; gap:7px; font-size:0.82rem; }
    .chip-ready { background:#064e3b; color:#d1fae5; border:1px solid #10b981; border-radius:999px; padding:4px 10px; font-size:0.78rem; font-weight:700; cursor:pointer; }
    .chip-ready span { opacity:0.85; font-weight:500; margin-left:3px; }
    .chip-ready:hover { background:#047857; }
    section.card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:14px; margin-bottom:14px; overflow-x:auto; }
    h2 { margin:0 0 11px; font-size:1rem; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; }
    table { width:100%; border-collapse:collapse; font-size:0.81rem; }
    th, td { text-align:left; padding:7.5px 8px; border-bottom:1px solid var(--border); white-space:nowrap; vertical-align:middle; }
    th { color:var(--muted); font-weight:600; font-size:0.72rem; text-transform:uppercase; }
    tr.t50-row { cursor:pointer; transition:background .12s; }
    tr.t50-row:hover { background:rgba(59,130,246,0.1); }
    tr:last-child td { border-bottom:none; }
    .sym-click { color:#93c5fd; }
    .sub-sm { font-size:0.68rem; color:var(--muted); }
    .sec-cell { max-width:130px; overflow:hidden; text-overflow:ellipsis; color:#cbd5e1; }
    .grade-pill { font-size:0.68rem; color:#fde047; font-weight:700; margin-left:2px; }
    .badge { display:inline-block; padding:2px 7px; border-radius:6px; background:#1f2937; color:#d1d5db; font-size:0.71rem; font-weight:600; }
    .badge-blue { background:rgba(59,130,246,0.2); color:#93c5fd; }
    .badge-purple { background:rgba(139,92,246,0.2); color:#c4b5fd; }
    .st-open { background:rgba(16,185,129,0.2); color:#6ee7b7; }
    .st-wait { background:rgba(245,158,11,0.2); color:#fcd34d; }
    .st-trend { background:rgba(59,130,246,0.18); color:#93c5fd; }
    .pos { color:var(--green); } .neg { color:var(--red); } .neu { color:var(--text); } .muted { color:var(--muted); }
    .empty { text-align:center; color:var(--muted); padding:16px; }
    .filters { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    .fbtn { background:#1f2937; color:#d1d5db; border:1px solid #374151; padding:4px 9px; border-radius:6px; font-size:0.75rem; cursor:pointer; }
    .fbtn.active { background:var(--accent); color:#fff; border-color:var(--accent); }
    .sinput { background:var(--bg); color:var(--text); border:1px solid #374151; border-radius:6px; padding:5px 9px; font-size:0.8rem; }
    .actions { display:flex; gap:6px; }
    .wl-form { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
    .wl-note { white-space:normal; min-width:220px; max-width:420px; font-size:0.78rem; color:#cbd5e1; }
    .grid-2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:12px; margin-bottom:14px; }
    .rule-box { background:var(--card2); border:1px solid var(--border); border-radius:9px; padding:12px; font-size:0.83rem; }
    .rule-box h3 { margin:0 0 8px; font-size:0.92rem; color:#93c5fd; }
    .rule-box ul { margin:0; padding-left:18px; } .rule-box li { margin-bottom:4px; }
    pre.pine { background:#020617; border:1px solid var(--border); border-radius:9px; padding:12px; overflow:auto; max-height:420px; font-size:0.77rem; color:#e2e8f0; margin:0; }
    .schedule { color:var(--muted); font-size:0.79rem; margin-top:8px; }
    footer { text-align:center; color:var(--muted); font-size:0.77rem; margin-top:20px; }

    /* Slide-over Detail Drawer */
    .drawer-backdrop { position:fixed; inset:0; background:rgba(2,6,23,0.68); display:none; z-index:90; }
    .drawer-backdrop.open { display:block; }
    .drawer { position:fixed; top:0; right:0; width:min(540px, 100vw); height:100vh; background:#0f172a; border-left:1px solid #334155; transform:translateX(100%); transition:transform .2s ease; z-index:100; display:flex; flex-direction:column; }
    .drawer.open { transform:translateX(0); }
    .drawer-head { padding:14px 16px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:flex-start; gap:10px; }
    .drawer-body { padding:14px 16px 26px; overflow-y:auto; flex:1; }
    .d-title { font-size:1.25rem; font-weight:900; margin:0; }
    .d-sub { font-size:0.8rem; color:var(--muted); margin-top:2px; }
    .d-summary { background:rgba(37,99,235,0.1); border-left:3px solid #3b82f6; padding:9px 11px; border-radius:5px; font-size:0.82rem; margin-bottom:12px; }
    .d-strip { display:grid; grid-template-columns:repeat(3,1fr); gap:7px; margin-bottom:12px; }
    .d-box { background:#111827; border:1px solid var(--border); border-radius:7px; padding:7px; text-align:center; }
    .d-box span { display:block; font-size:0.68rem; color:var(--muted); }
    .d-box b { font-size:0.9rem; }
    .ck-list { display:grid; grid-template-columns:1fr; gap:5px; margin-bottom:12px; }
    .ck-row { display:flex; gap:8px; padding:6px 8px; border-radius:6px; font-size:0.79rem; border:1px solid var(--border); }
    .ck-row.pass { background:rgba(16,185,129,0.08); border-color:rgba(16,185,129,0.3); }
    .ck-row.fail { background:rgba(239,68,68,0.08); border-color:rgba(239,68,68,0.3); }
    .d-sec { font-size:0.76rem; font-weight:800; color:#93c5fd; text-transform:uppercase; margin:11px 0 6px; letter-spacing:.03em; }
    .kv-grid { display:grid; grid-template-columns:1fr 1fr; gap:4px 12px; background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px 10px; font-size:0.78rem; }
    .kv-item { display:flex; justify-content:space-between; gap:6px; padding:2.5px 0; border-bottom:1px dashed #1f2937; }
    .kv-item span { color:var(--muted); }
    .close-btn { background:#1f2937; color:#e5e7eb; border:1px solid #374151; border-radius:7px; width:32px; height:32px; font-size:1.1rem; cursor:pointer; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">
        <div class="logo">ST</div>
        <div>
          <h1>Swing Trade Terminali v3.0</h1>
          <div class="sub">Cuma Çevik EMA 8 / 21 / 50 &bull; 8 Maddelik Kural Kontrolü &bull; Top 50 Detaylı PDF &bull; 7/24 GitHub Pages</div>
        </div>
      </div>
      <div class="top-right">
        <span class="regime-pill ${qqq?.Status === 'BEARISH' ? 'bear' : ''}">${esc(regimeText)}</span>
        <a class="btn btn-primary" href="reports/swing_top50_latest.pdf" target="_blank" rel="noopener">📄 Top 50 PDF</a>
        <a class="btn btn-ghost" href="data/swing_scan_latest.csv" download="swing_scan_latest.csv">CSV</a>
        <a class="btn btn-ghost" href="data/swing_scan_latest.json" target="_blank" rel="noopener">JSON</a>
      </div>
    </header>

    <div class="tabs" role="tablist">
      <button class="tab-btn active" data-tab="scanner" onclick="switchTab('scanner')">Tarayıcı (Top 50)</button>
      <button class="tab-btn" data-tab="watchlist" onclick="switchTab('watchlist')">İzleme Listem <span id="wlCountBadge" class="tab-count">${wlItems.length}</span></button>
      <button class="tab-btn" data-tab="reports" onclick="switchTab('reports')">Top 50 PDF Raporları <span class="tab-count">${reports.length}</span></button>
      <button class="tab-btn" data-tab="strategy" onclick="switchTab('strategy')">Strateji &amp; Pine</button>
    </div>

    <!-- SEKME 1: TARAYICI -->
    <div id="tab-scanner" class="tab-panel active">
      <div class="kpis">
        <div class="kpi"><div class="label">TV Ön Filtre</div><div class="value">${scan.TvTotalCount || 0}</div><div class="hint">Likidite &amp; trend adayı</div></div>
        <div class="kpi"><div class="label">Derin Analiz</div><div class="value">${scan.AnalyzedCount || 0}</div><div class="hint">Yahoo 6A günlük veri</div></div>
        <div class="kpi"><div class="label">Uygun Hisse</div><div class="value">${scan.EligibleCount || allResults.length}</div><div class="hint">Zorunlu isterleri geçen</div></div>
        <div class="kpi"><div class="label">8/8 Swing'e Hazır</div><div class="value pos">${readyList.length}</div><div class="hint">Otomatik takip adayı</div></div>
        <div class="kpi"><div class="label">İzleme Listesi</div><div class="value" id="kpiWlCount">${wlItems.length}</div><div class="hint">Notları korunan liste</div></div>
      </div>

      <div class="banner">${regimeBanner}</div>

      <div class="ready-strip">
        <strong>★ 8/8 Swing'e Hazır Hisseler:</strong>
        ${readyChipsHtml}
      </div>

      <section class="card">
        <h2>
          <span>En İyi 50 Hisse Sıralaması (Detay için satıra tıklayın)</span>
          <span class="filters">
            <button class="fbtn active" onclick="filterT50('ALL', this)">Tümü (${top50.length})</button>
            <button class="fbtn" onclick="filterT50('READY', this)">8/8 Hazır (${readyList.length})</button>
            <button class="fbtn" onclick="filterT50('KIRILIM', this)">Kırılım</button>
            <button class="fbtn" onclick="filterT50('ALARM', this)">Alarm</button>
            <button class="fbtn" onclick="filterT50('TREND', this)">Trend Sürüşü</button>
            <input class="sinput" id="t50Search" placeholder="Sembol ara..." oninput="applyT50()" style="width:150px" />
          </span>
        </h2>
        <table>
          <thead>
            <tr>
              <th>#</th><th>Sembol</th><th>Sektör</th><th>Puan</th><th>Kural</th><th>Setup</th>
              <th>Fiyat</th><th>Gün%</th><th>Ralli%</th><th>Daralma</th><th>ADR%</th><th>RVOL</th>
              <th>Giriş</th><th>Std Stop</th><th>TP1</th><th>R:R</th>
            </tr>
          </thead>
          <tbody>${top50Rows || '<tr><td colspan="16" class="empty">Henüz tarama sonucu yok.</td></tr>'}</tbody>
        </table>
      </section>
    </div>

    <!-- SEKME 2: İZLEME LİSTEM -->
    <div id="tab-watchlist" class="tab-panel">
      <section class="card">
        <h2>
          <span>İzleme Listem (Otomatik 8/8 + Kişisel Notlar)</span>
          <span class="sub">Notlarınız korunur; tarayıcıdaki yeni 8/8 hisseler otomatik eklenir.</span>
        </h2>
        <form class="wl-form" onsubmit="addManualWatch(event)">
          <input id="wlSymInput" class="sinput" placeholder="Sembol (örn. NVDA)" style="width:160px;text-transform:uppercase" required />
          <input id="wlNoteInput" class="sinput" placeholder="Kişisel notunuz..." style="flex:1;min-width:220px" />
          <button class="btn btn-primary" type="submit">+ Listeye Ekle</button>
        </form>
        <table>
          <thead><tr><th>Sembol</th><th>Kaynak</th><th>Not</th><th>Son Tarama</th><th>İşlem</th></tr></thead>
          <tbody id="wlBody"></tbody>
        </table>
      </section>
    </div>

    <!-- SEKME 3: PDF RAPORLARI -->
    <div id="tab-reports" class="tab-panel">
      <section class="card">
        <h2>Top 50 Detaylı PDF Raporları</h2>
        <table>
          <thead><tr><th>Dosya</th><th>Tür</th><th>Güncellenme (UTC)</th><th>Boyut</th><th>İşlem</th></tr></thead>
          <tbody>${reportRows}</tbody>
        </table>
        <div class="schedule">Otomatik Takvim (Pzt–Cum, ABD yaz/kış saati uyumlu): Premarket 09:00 ET (16:00/17:00 TSİ) &bull; Piyasa Kapanışı +15 dk Top 50 Detaylı PDF &amp; Otomatik İzleme Listesi (16:15 ET → yazın 23:15, kışın 00:15 TSİ).</div>
      </section>
    </div>

    <!-- SEKME 4: STRATEJİ & PİNE -->
    <div id="tab-strategy" class="tab-panel">
      <div class="grid-2">
        <div class="rule-box">
          <h3>v3.0 — 5 Bileşenli Puanlama (100 Puan)</h3>
          <ul>
            <li><b>Trend &amp; Kısa MA Yakınlık (25):</b> EMA 8 &gt; 21 &gt; 50 hizalaması, eğimler ve EMA 8/21 mesafesi</li>
            <li><b>Kurulum / Pattern (30):</b> Güçlü ön ralli, dinlenme/daralma, EMA desteği ve düşen trend çizgisi kırılımı</li>
            <li><b>Hacim Profili &amp; Likidite (20):</b> 10G ort. hacim, geri çekilmede hacim kuruması, dün üstü &amp; RVOL</li>
            <li><b>Göreceli Güç (RS) &amp; Volatilite (15):</b> QQQ'ya göre 20G/60G RS ve ADR14% aralığı</li>
            <li><b>Risk / Ödül &amp; Stop Kalitesi (10):</b> Stop mesafesi (%1.5–%5.5 ideal) ve TP1 R:R oranı</li>
          </ul>
        </div>
        <div class="rule-box">
          <h3>8 Maddelik Kontrol Listesi (8/8 = Swing'e Hazır)</h3>
          <ul>
            <li>Yeterli işlem hacmine sahip mi? (10G Ort. ≥ 500K + hacim onayı)</li>
            <li>Volatilitesi yeterli mi? (ADR14 ≥ %2 ve ≤ %15)</li>
            <li>Öncesinde güçlü bir yükseliş gerçekleştirmiş mi? (≥ +%15 ralli)</li>
            <li>Dinlenmeye geçip fiyat aralığı daralmış mı? (3–35 bar, daralma ≤ 0.92x)</li>
            <li>Kısa vadeli hareketli ortalamalarına yakın mı? (EMA 8/21)</li>
            <li>Trend hizalaması uygun mu? (Fiyat &gt; EMA 21 &amp; 50, EMA 8 &gt; 21 &gt; 50)</li>
            <li>Göreceli gücü (RS vs QQQ) pozitif mi?</li>
            <li>Stop mesafesi (%0.8–%8.5) ve Risk/Ödül (TP1 R:R ≥ 1.0) uygun mu?</li>
          </ul>
        </div>
      </div>
      <section class="card">
        <h2>
          <span>TradingView Pine Script v5 (EMA 8 / 21 / 50 + Skor Tablosu)</span>
          <span class="actions">
            <button class="btn btn-primary" type="button" onclick="copyPine()">Kodu Kopyala</button>
            <a class="btn btn-ghost" href="SwingTrade_CumaCevik_8_21_50.pine" download="SwingTrade_CumaCevik_8_21_50.pine">İndir (.pine)</a>
          </span>
        </h2>
        <pre class="pine" id="pineCodeBox">${esc(pineCode)}</pre>
      </section>
    </div>

    <footer>Teknik analiz ve eğitim amaçlıdır; yatırım danışmanlığı kapsamında değildir. &bull; Son derleme: ${builtAtTrt} TSİ (${builtAtUtc} UTC)</footer>
  </div>

  <!-- DETAY ÇEKMECESİ (DRAWER) -->
  <div id="drawerBackdrop" class="drawer-backdrop" onclick="closeDrawer()"></div>
  <aside id="detailDrawer" class="drawer" aria-label="Hisse Detay Çekmecesi">
    <div class="drawer-head">
      <div>
        <h3 class="d-title" id="dTitle">—</h3>
        <div class="d-sub" id="dSub">—</div>
      </div>
      <button class="close-btn" type="button" onclick="closeDrawer()" aria-label="Kapat">×</button>
    </div>
    <div class="drawer-body" id="dBody"></div>
  </aside>

  <script>
    const APP_DATA = ${embeddedData};
    const STOCK_MAP = {};
    (APP_DATA.top50 || []).forEach(r => { STOCK_MAP[String(r.Symbol).toUpperCase()] = r; });

    function fNum(v, dec = 2, suf = '', signed = false) {
      if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—';
      const n = Number(v);
      return (signed && n > 0 ? '+' : '') + n.toFixed(dec) + suf;
    }
    function fCap(v) {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) return '—';
      if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
      if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
      if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
      return '$' + n.toFixed(0);
    }
    function fVol(v) {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) return '—';
      if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
      if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
      return n.toFixed(0);
    }
    function escHtml(s) {
      return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function switchTab(name) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
      if (name === 'watchlist') renderWatchlist();
    }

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
        else if (ok && t50Mode === 'TREND') ok = setup.includes('TREND');
        tr.style.display = ok ? '' : 'none';
      });
    }

    function openDrawer(sym) {
      const r = STOCK_MAP[String(sym).toUpperCase()];
      if (!r) return;
      document.getElementById('dTitle').innerHTML = escHtml(r.Symbol) + ' <span class="badge ' + (r.SwingReady ? 'st-open' : '') + '">' + r.TotalScore + ' ' + escHtml(r.Grade) + ' · ' + (r.ChecklistPassedCount ?? 0) + '/8</span>';
      document.getElementById('dSub').textContent = (r.Description || r.Symbol) + ' · ' + (r.Sector || '—') + ' / ' + (r.Industry || '—');
      const ckHtml = (r.Checklist || []).map(c =>
        '<div class="ck-row ' + (c.Passed ? 'pass' : 'fail') + '"><strong class="' + (c.Passed ? 'pos' : 'neg') + '">' + (c.Passed ? '✓' : '✗') + '</strong><div><b>' + escHtml(c.Label) + '</b><div class="sub-sm">' + escHtml(c.Detail) + '</div></div></div>'
      ).join('');
      document.getElementById('dBody').innerHTML =
        '<div class="d-summary"><b>Kurulum Özeti:</b> ' + escHtml(r.SetupSummary || '—') + '</div>' +
        '<div class="d-strip">' +
          '<div class="d-box"><span>Giriş / Alarm</span><b>$' + fNum(r.EntryPrice) + '</b></div>' +
          '<div class="d-box"><span>Std Stop</span><b class="neg">$' + fNum(r.StdStop) + ' (-' + fNum(r.RiskPct,1) + '%)</b></div>' +
          '<div class="d-box"><span>Sıkı Stop</span><b>$' + fNum(r.TightStop) + ' (-' + fNum(r.TightRiskPct,1) + '%)</b></div>' +
          '<div class="d-box"><span>TP1 (%25 Sat)</span><b class="pos">$' + fNum(r.Tp1Price) + ' (+' + fNum(r.Tp1GainPct,1) + '%)</b></div>' +
          '<div class="d-box"><span>TP2 (%25 Sat)</span><b class="pos">$' + fNum(r.Tp2Price) + '</b></div>' +
          '<div class="d-box"><span>R:R (TP1)</span><b>' + fNum(r.RrTp1) + 'R</b></div>' +
        '</div>' +
        '<div class="actions" style="margin-bottom:10px">' +
          '<a class="btn btn-primary" href="' + escHtml(r.TradingViewUrl) + '" target="_blank" rel="noopener">TradingView Grafiği ↗</a>' +
          '<button class="btn btn-ghost" type="button" onclick="quickWatch(\\'' + escHtml(r.Symbol) + '\\')">+ İzleme Listesine Ekle</button>' +
        '</div>' +
        '<div class="d-sec">8 Maddelik Kontrol Listesi</div>' +
        '<div class="ck-list">' + ckHtml + '</div>' +
        '<div class="d-sec">5 Bileşenli Puan Kırılımı &amp; Teknik Veriler</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-item"><span>Trend &amp; MA</span><b>' + r.ScoreTrend + '/25</b></div>' +
          '<div class="kv-item"><span>Kurulum</span><b>' + r.ScorePattern + '/30</b></div>' +
          '<div class="kv-item"><span>Hacim</span><b>' + r.ScoreVolume + '/20</b></div>' +
          '<div class="kv-item"><span>RS &amp; ADR</span><b>' + r.ScoreLiquidity + '/15</b></div>' +
          '<div class="kv-item"><span>Risk / Ödül</span><b>' + r.ScoreRisk + '/10</b></div>' +
          '<div class="kv-item"><span>EMA 8 / 21 / 50</span><b>' + fNum(r.Ema8,1) + '/' + fNum(r.Ema21,1) + '/' + fNum(r.Ema50,1) + '</b></div>' +
          '<div class="kv-item"><span>Önceki Ralli</span><b class="pos">' + fNum(r.PriorRallyPct,1,'%',true) + '</b></div>' +
          '<div class="kv-item"><span>Dinlenme / Daralma</span><b>' + r.PullbackBars + 'b · ' + fNum(r.ContractionRatio,2,'x') + '</b></div>' +
          '<div class="kv-item"><span>Hacim / 10G Ort.</span><b>' + fVol(r.Volume) + ' / ' + fVol(r.AvgVol10) + '</b></div>' +
          '<div class="kv-item"><span>RVOL / ADR14</span><b>' + fNum(r.RelVol20,2,'x') + ' / ' + fNum(r.Adr14Pct,2,'%') + '</b></div>' +
          '<div class="kv-item"><span>20G RS vs QQQ</span><b>' + fNum(r.RsVsQqqPct,1,'%',true) + '</b></div>' +
          '<div class="kv-item"><span>60G RS vs QQQ</span><b>' + fNum(r.Rs60VsQqqPct,1,'%',true) + '</b></div>' +
        '</div>' +
        '<div class="d-sec">Temel &amp; Performans Verileri</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-item"><span>Piyasa Değeri</span><b>' + fCap(r.MarketCap) + '</b></div>' +
          '<div class="kv-item"><span>10G Dolar Hacim</span><b>' + fCap(r.AvgDollarVol10) + '</b></div>' +
          '<div class="kv-item"><span>F/K (P/E TTM)</span><b>' + fNum(r.PeRatio) + '</b></div>' +
          '<div class="kv-item"><span>EPS TTM</span><b>' + fNum(r.EpsTtm) + '</b></div>' +
          '<div class="kv-item"><span>EPS Büyüme YoY</span><b>' + fNum(r.EpsGrowthYoY,1,'%',true) + '</b></div>' +
          '<div class="kv-item"><span>Gelir Büyüme YoY</span><b>' + fNum(r.RevenueGrowthYoY,1,'%',true) + '</b></div>' +
          '<div class="kv-item"><span>ROE</span><b>' + fNum(r.RoePct,1,'%') + '</b></div>' +
          '<div class="kv-item"><span>PD/DD · PD/S</span><b>' + fNum(r.PriceToBook) + ' · ' + fNum(r.PriceToSales) + '</b></div>' +
          '<div class="kv-item"><span>Borç / Özkaynak</span><b>' + fNum(r.DebtToEquity) + '</b></div>' +
          '<div class="kv-item"><span>1H / 1A / 3A</span><b>' + fNum(r.PerfWeek,1,'%',true) + ' / ' + fNum(r.PerfMonth,1,'%',true) + ' / ' + fNum(r.Perf3Month,1,'%',true) + '</b></div>' +
        '</div>';
      document.getElementById('drawerBackdrop').classList.add('open');
      document.getElementById('detailDrawer').classList.add('open');
    }
    function closeDrawer() {
      document.getElementById('drawerBackdrop').classList.remove('open');
      document.getElementById('detailDrawer').classList.remove('open');
    }

    const LS_KEY = 'swing_v3_custom_watchlist';
    function getLocalWl() {
      try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { return {}; }
    }
    function setLocalWl(obj) {
      try { localStorage.setItem(LS_KEY, JSON.stringify(obj)); } catch {}
    }
    function getMergedWatchlist() {
      const local = getLocalWl();
      const map = new Map();
      (APP_DATA.watchlist || []).forEach(it => {
        const s = String(it.symbol || '').toUpperCase();
        if (!s || local['__hide_' + s]) return;
        map.set(s, { symbol: s, note: local[s] != null ? local[s] : (it.note || ''), autoAdded: !!it.autoAdded, swingReady: !!it.swingReady });
      });
      Object.keys(local).forEach(k => {
        if (k.startsWith('__hide_') || map.has(k)) return;
        map.set(k, { symbol: k, note: local[k], autoAdded: false, swingReady: Boolean(STOCK_MAP[k]?.SwingReady) });
      });
      return Array.from(map.values());
    }
    function renderWatchlist() {
      const items = getMergedWatchlist();
      document.getElementById('wlCountBadge').textContent = items.length;
      document.getElementById('kpiWlCount').textContent = items.length;
      const body = document.getElementById('wlBody');
      if (items.length === 0) {
        body.innerHTML = '<tr><td colspan="5" class="empty">İzleme listeniz boş.</td></tr>';
        return;
      }
      body.innerHTML = items.map(it => {
        const st = STOCK_MAP[it.symbol];
        const scanInfo = st
          ? '<span class="badge ' + (st.SwingReady ? 'st-open' : '') + '">' + st.TotalScore + ' ' + escHtml(st.Grade) + ' · ' + (st.ChecklistPassedCount ?? 0) + '/8</span> $' + fNum(st.Close)
          : '<span class="muted">Top 50 dışında</span>';
        const srcBadge = it.autoAdded ? '<span class="badge st-open">Otomatik 8/8</span>' : '<span class="badge badge-blue">Manuel</span>';
        return '<tr>' +
          '<td><strong class="sym-click" style="cursor:pointer" onclick="openDrawer(\\'' + escHtml(it.symbol) + '\\')">' + escHtml(it.symbol) + '</strong></td>' +
          '<td>' + srcBadge + '</td>' +
          '<td class="wl-note">' + escHtml(it.note || '—') + '</td>' +
          '<td>' + scanInfo + '</td>' +
          '<td class="actions">' +
            '<a class="btn btn-ghost" href="https://www.tradingview.com/chart/?symbol=' + escHtml(it.symbol) + '" target="_blank" rel="noopener">Grafik ↗</a>' +
            '<button class="btn btn-danger" type="button" onclick="removeWatch(\\'' + escHtml(it.symbol) + '\\')">Gizle/Sil</button>' +
          '</td>' +
        '</tr>';
      }).join('');
    }
    function addManualWatch(ev) {
      ev.preventDefault();
      const sym = (document.getElementById('wlSymInput').value || '').trim().toUpperCase();
      const note = (document.getElementById('wlNoteInput').value || '').trim();
      if (!sym) return;
      const local = getLocalWl();
      delete local['__hide_' + sym];
      local[sym] = note || 'Manuel eklendi';
      setLocalWl(local);
      document.getElementById('wlSymInput').value = '';
      document.getElementById('wlNoteInput').value = '';
      renderWatchlist();
    }
    function quickWatch(sym) {
      const s = String(sym).toUpperCase();
      const local = getLocalWl();
      delete local['__hide_' + s];
      if (!local[s]) local[s] = 'Tarayıcıdan eklendi';
      setLocalWl(local);
      renderWatchlist();
    }
    function removeWatch(sym) {
      const s = String(sym).toUpperCase();
      const local = getLocalWl();
      delete local[s];
      local['__hide_' + s] = true;
      setLocalWl(local);
      renderWatchlist();
    }
    function copyPine() {
      const txt = document.getElementById('pineCodeBox').textContent || '';
      navigator.clipboard?.writeText(txt).then(() => alert('Pine Script kopyalandı!'));
    }
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
    renderWatchlist();
  </script>
</body>
</html>`;

  fs.writeFileSync(path.join(docsDir, 'index.html'), html, 'utf8');

  const statusObj = {
    version: '3.0',
    updatedAtUtc: builtAtUtc,
    updatedAtTrt: builtAtTrt,
    tvTotal: scan.TvTotalCount || 0,
    analyzed: scan.AnalyzedCount || 0,
    eligible: scan.EligibleCount || allResults.length,
    readyCount: readyList.length,
    watchlistCount: wlItems.length,
    regime: regimeText,
    reports: reports.map((r) => r.filename)
  };
  fs.writeFileSync(path.join(docsDir, 'status.json'), JSON.stringify(statusObj, null, 2), 'utf8');
  return statusObj;
}
