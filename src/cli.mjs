// ==============================================================================
// Swing Trade Terminali v3.0 — CLI & 7/24 GitHub Actions Orkestratörü
// Modlar: demo | premarket | auto-premarket | report | auto-report
//         scan_and_report | premarket_and_report | build-site
// (Sanal Portföy $1,000 kaldırıldı — sadece 8/8 Tarama, Top 50 PDF & İzleme Listesi)
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getEasternParts,
  getTradingViewCandidates,
  getYahooDailyCandles,
  getDemoDataset
} from './dataProviders.mjs';
import { getMarketRegime, getSwingScore } from './indicators.mjs';
import { updateWatchlistFromScan } from './watchlist.mjs';
import { exportTop50PdfReport } from './pdfReports.mjs';
import { buildStaticSite } from './siteBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const docsDir = path.join(rootDir, 'docs');
const docsDataDir = path.join(docsDir, 'data');
const docsReportsDir = path.join(docsDir, 'reports');
const configPath = path.join(rootDir, 'config.json');
const scanLatestPath = path.join(dataDir, 'swing_scan_latest.json');
const scanCsvPath = path.join(dataDir, 'swing_scan_latest.csv');
const watchlistPath = path.join(dataDir, 'watchlist.json');
const stalePortfolioPath = path.join(dataDir, 'portfolio.json');

function ensureDirs() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });
  fs.mkdirSync(docsDataDir, { recursive: true });
  fs.mkdirSync(docsReportsDir, { recursive: true });
}

function cleanupStalePortfolioFiles() {
  try { if (fs.existsSync(stalePortfolioPath)) fs.unlinkSync(stalePortfolioPath); } catch {}
  try {
    if (fs.existsSync(docsReportsDir)) {
      for (const f of fs.readdirSync(docsReportsDir)) {
        if (f.toLowerCase().startsWith('swing_portfolio_')) {
          try { fs.unlinkSync(path.join(docsReportsDir, f)); } catch {}
        }
      }
    }
  } catch {}
}

function readJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {}
  return fallback;
}

function writeJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2), 'utf8');
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function writeScanCsv(filePath, results) {
  const cols = [
    'Rank', 'Symbol', 'Description', 'Exchange', 'Sector', 'Industry', 'Date',
    'TotalScore', 'Grade', 'ChecklistPassedCount', 'ChecklistTotal', 'SwingReady', 'SetupTag',
    'Close', 'DailyChangePct', 'PriorRallyPct', 'PullbackBars', 'PullbackDepthPct', 'ContractionRatio',
    'TestedEma', 'Adr14Pct', 'AvgVol10', 'Volume', 'RelVol20', 'RsVsQqqPct', 'Rs60VsQqqPct',
    'EntryPrice', 'StdStop', 'TightStop', 'RiskPct', 'Tp1Price', 'Tp2Price', 'RrTp1',
    'ScoreTrend', 'ScorePattern', 'ScoreVolume', 'ScoreLiquidity', 'ScoreRisk',
    'MarketCap', 'PeRatio', 'EpsTtm', 'EpsGrowthYoY', 'RevenueGrowthYoY', 'RoePct',
    'PriceToBook', 'PriceToSales', 'DebtToEquity', 'PerfWeek', 'PerfMonth', 'Perf3Month',
    'TradingViewUrl'
  ];
  const lines = [cols.join(',')];
  (results || []).forEach((r, idx) => {
    const row = cols.map((c) => (c === 'Rank' ? idx + 1 : csvCell(r?.[c])));
    lines.push(row.join(','));
  });
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, '\uFEFF' + lines.join('\r\n'), 'utf8');
}

function syncPublicDataFiles() {
  ensureDirs();
  if (fs.existsSync(scanLatestPath)) fs.copyFileSync(scanLatestPath, path.join(docsDataDir, 'swing_scan_latest.json'));
  if (fs.existsSync(scanCsvPath)) fs.copyFileSync(scanCsvPath, path.join(docsDataDir, 'swing_scan_latest.csv'));
  if (fs.existsSync(watchlistPath)) fs.copyFileSync(watchlistPath, path.join(docsDataDir, 'watchlist.json'));
}

function isInNyWindow(startHm, endHm) {
  const et = getEasternParts(new Date());
  if (et.weekday === 'Sat' || et.weekday === 'Sun') {
    return { ok: false, et, reason: `Hafta sonu (${et.display})` };
  }
  const s = startHm[0] * 60 + startHm[1];
  const e = endHm[0] * 60 + endHm[1];
  return { ok: et.mins >= s && et.mins <= e, et, reason: et.display };
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= items.length) break;
        results[idx] = await fn(items[idx], idx);
      }
    })
  );
  return results;
}

async function runFullScan({ config, isDemo = false, checkHoliday = false }) {
  const et = getEasternParts(new Date());
  let qqqBars = [];
  let spyBars = [];
  let candidates = [];
  let tvTotalCount = 0;
  let sourceLabel = '';

  if (isDemo) {
    const demo = getDemoDataset();
    qqqBars = demo.QqqBars;
    spyBars = demo.SpyBars;
    candidates = demo.Candidates;
    tvTotalCount = candidates.length;
    sourceLabel = 'Demo Sentetik Veri';
  } else {
    [qqqBars, spyBars] = await Promise.all([
      getYahooDailyCandles(config.marketIndexPrimary, '6mo'),
      getYahooDailyCandles(config.marketIndexSecondary, '6mo')
    ]);
    if (checkHoliday && qqqBars.length > 0) {
      const lastDate = qqqBars[qqqBars.length - 1].Date;
      if (lastDate !== et.dateStr) {
        return { skippedHoliday: true, reason: `ABD piyasası bugün kapalı (son bar: ${lastDate}, bugün ET: ${et.dateStr})` };
      }
    }
    const topN = Number(config.screener?.topAnalyzeDefault || 100);
    const tvResp = await getTradingViewCandidates(config, topN, false);
    candidates = tvResp.Candidates;
    tvTotalCount = tvResp.TotalCount;
    sourceLabel = tvResp.Source;
    if (tvResp.Error) console.warn(`[UYARI] TradingView hatası: ${tvResp.Error}`);
  }

  const qqqRegime = qqqBars.length > 0 ? getMarketRegime(config.marketIndexPrimary, qqqBars) : null;
  const spyRegime = spyBars.length > 0 ? getMarketRegime(config.marketIndexSecondary, spyBars) : null;
  const qqqRet20 = qqqRegime ? Number(qqqRegime.Return20dPct) : 0;
  const qqqRet60 = qqqRegime ? Number(qqqRegime.Return60dPct) : 0;

  const outcomes = await runPool(candidates, 6, async (cand) => {
    const bars = isDemo && cand.Bars ? cand.Bars : await getYahooDailyCandles(cand.Symbol, '6mo');
    return { cand, bars };
  });

  const eligible = [];
  const rejected = [];
  let analyzedCount = 0;

  for (const { cand, bars } of outcomes) {
    if (!bars || bars.length < 55) {
      rejected.push({ Symbol: cand.Symbol, RejectReason: `Yetersiz veri (${bars ? bars.length : 0} bar)` });
      continue;
    }
    analyzedCount++;
    const sc = getSwingScore({
      candidate: cand, bars, marketRegime: qqqRegime,
      qqqReturn20d: qqqRet20, qqqReturn60d: qqqRet60, includeRedDays: false
    });
    if (sc.Eligible) eligible.push(sc);
    else rejected.push({ Symbol: sc.Symbol, RejectReason: sc.RejectReason });
  }

  eligible.sort((a, b) => (b.TotalScore - a.TotalScore) || (b.RelVol20 - a.RelVol20) || (b.Volume - a.Volume));

  const readyCount = eligible.filter((r) => r.SwingReady).length;
  const scanData = {
    Version: '3.0',
    GeneratedAt: new Date().toISOString(),
    IsDemo: isDemo,
    Source: sourceLabel,
    TvTotalCount: tvTotalCount,
    AnalyzedCount: analyzedCount,
    EligibleCount: eligible.length,
    SwingReadyCount: readyCount,
    MarketRegime: { QQQ: qqqRegime, SPY: spyRegime },
    Results: eligible,
    Rejected: rejected
  };

  let autoAddedSymbols = [];
  if (!isDemo) {
    const todayTr = new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(new Date());
    const wl = readJson(watchlistPath, { items: [] });
    const merged = updateWatchlistFromScan(wl, eligible, todayTr);
    autoAddedSymbols = merged.autoAddedSymbols;
    writeJson(watchlistPath, merged.watchlist);
  }
  scanData.AutoWatchlistAdded = autoAddedSymbols;
  writeJson(scanLatestPath, scanData);
  writeScanCsv(scanCsvPath, eligible);
  syncPublicDataFiles();
  return { skippedHoliday: false, scanData, autoAddedSymbols };
}

function generateTop50Pdf({ scanData, isDemo = false }) {
  const dateTag = getEasternParts(new Date()).dateStr;
  const top50Dated = path.join(docsReportsDir, `swing_top50_${dateTag}.pdf`);
  const top50Latest = path.join(docsReportsDir, 'swing_top50_latest.pdf');

  const r1 = exportTop50PdfReport({
    pdfPath: top50Dated,
    qqqRegime: scanData.MarketRegime?.QQQ,
    spyRegime: scanData.MarketRegime?.SPY,
    results: scanData.Results || [],
    topCount: 50,
    sourceLabel: scanData.Source || '',
    tvTotalCount: scanData.TvTotalCount || 0,
    analyzedCount: scanData.AnalyzedCount || 0,
    autoAddedSymbols: scanData.AutoWatchlistAdded || [],
    isDemo
  });
  if (r1.success) fs.copyFileSync(top50Dated, top50Latest);
  return r1;
}

async function main() {
  ensureDirs();
  cleanupStalePortfolioFiles();
  const cmd = String(process.argv[2] || 'scan_and_report').toLowerCase();
  const config = readJson(configPath, { marketIndexPrimary: 'QQQ', marketIndexSecondary: 'SPY', screener: { topAnalyzeDefault: 100 } });
  let output = {};

  if (cmd === 'build-site') {
    syncPublicDataFiles();
    output = buildStaticSite({ dataDir, docsDir });
  } else if (cmd === 'demo') {
    const { scanData } = await runFullScan({ config, isDemo: true });
    const top50Pdf = generateTop50Pdf({ scanData, isDemo: true });
    const site = buildStaticSite({ dataDir, docsDir });
    output = { status: 'demo_ok', readyCount: scanData.SwingReadyCount, pdf: top50Pdf.sizeBytes, site };
  } else if (cmd === 'auto-premarket' || cmd === 'premarket') {
    if (cmd === 'auto-premarket') {
      const win = isInNyWindow([8, 45], [9, 25]);
      if (!win.ok) {
        syncPublicDataFiles();
        buildStaticSite({ dataDir, docsDir });
        console.log(JSON.stringify({ status: 'skipped', reason: `Premarket penceresi dışında (${win.reason})` }, null, 2));
        return;
      }
    }
    const scanRes = await runFullScan({ config, isDemo: false });
    const site = buildStaticSite({ dataDir, docsDir });
    output = {
      status: 'premarket_ok',
      tvTotal: scanRes.scanData.TvTotalCount,
      analyzed: scanRes.scanData.AnalyzedCount,
      eligible: scanRes.scanData.EligibleCount,
      readyCount: scanRes.scanData.SwingReadyCount,
      autoAdded: scanRes.autoAddedSymbols,
      site
    };
  } else if (cmd === 'auto-report' || cmd === 'report' || cmd === 'scan_and_report' || cmd === 'premarket_and_report') {
    const checkHoliday = cmd === 'auto-report';
    if (cmd === 'auto-report') {
      const win = isInNyWindow([16, 5], [16, 45]);
      if (!win.ok) {
        console.log(JSON.stringify({ status: 'skipped', reason: `Rapor penceresi dışında (${win.reason})` }, null, 2));
        return;
      }
    }
    const scanRes = await runFullScan({ config, isDemo: false, checkHoliday });
    if (scanRes.skippedHoliday) {
      console.log(JSON.stringify({ status: 'skipped', reason: scanRes.reason }, null, 2));
      return;
    }
    const top50Pdf = generateTop50Pdf({ scanData: scanRes.scanData, isDemo: false });
    if (!top50Pdf.success) {
      console.error('[HATA] Top 50 PDF üretimi başarısız:', top50Pdf);
      process.exitCode = 1;
    }
    const site = buildStaticSite({ dataDir, docsDir });
    output = {
      status: `${cmd}_ok`,
      version: '3.0',
      tvTotal: scanRes.scanData.TvTotalCount,
      analyzed: scanRes.scanData.AnalyzedCount,
      eligible: scanRes.scanData.EligibleCount,
      readyCount: scanRes.scanData.SwingReadyCount,
      autoAdded: scanRes.autoAddedSymbols,
      qqq: scanRes.scanData.MarketRegime?.QQQ,
      spy: scanRes.scanData.MarketRegime?.SPY,
      pdfBytes: top50Pdf.sizeBytes,
      site
    };
  } else {
    console.error(`Bilinmeyen komut: ${cmd}`);
    process.exit(1);
  }

  console.log(JSON.stringify(output, null, 2));
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
