// ==============================================================================
// Swing Trade Paper Trader — CLI & 7/24 GitHub Actions Orkestratörü
// Modlar: demo | premarket | auto-premarket | tick | auto-tick | eod | auto-eod
//         report | auto-report | premarket_and_report | build-site
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getEasternParts,
  getSessionElapsedFraction,
  getTradingViewCandidates,
  getYahooDailyCandles,
  getYahoo15mConfirmedClose,
  getLiveQuotesBatch,
  getDemoDataset
} from './dataProviders.mjs';
import { getEMA, getMarketRegime, getSwingScore } from './indicators.mjs';
import { newPortfolio, stepPaperPortfolio, updateWatchlistFromScan } from './paperTrader.mjs';
import { exportTop50PdfReport, exportPortfolioDailyPdfReport } from './pdfReports.mjs';
import { buildStaticSite } from './siteBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const docsDir = path.join(rootDir, 'docs');
const docsReportsDir = path.join(docsDir, 'reports');
const configPath = path.join(rootDir, 'config.json');
const portfolioPath = path.join(dataDir, 'portfolio.json');
const scanLatestPath = path.join(dataDir, 'swing_scan_latest.json');
const watchlistPath = path.join(dataDir, 'watchlist.json');

function ensureDirs() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });
  fs.mkdirSync(docsReportsDir, { recursive: true });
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
  return { skippedHoliday: false, scanData, autoAddedSymbols };
}

async function buildPriceMapForOpen(openPositions, liveQuotes, isDemo = false) {
  const priceMap = {};
  const openSyms = [...new Set((openPositions || []).map((p) => String(p.Symbol).toUpperCase()).filter(Boolean))];
  if (openSyms.length === 0) return priceMap;
  const demoData = isDemo ? getDemoDataset() : null;

  await runPool(openSyms, 4, async (sym) => {
    const bars = isDemo
      ? (demoData?.Candidates.find((c) => c.Symbol === sym)?.Bars || [])
      : await getYahooDailyCandles(sym, '6mo');
    if (!bars || bars.length < 25) return;

    const closes = bars.map((b) => Number(b.Close));
    const e8 = getEMA(closes, 8);
    const e21 = getEMA(closes, 21);
    const last = bars[bars.length - 1];
    const lq = liveQuotes[sym];
    const livePx = Number(lq?.LivePrice || last.Close);
    priceMap[sym] = {
      Date: String(last.Date),
      Open: Number(last.Open),
      High: Math.max(Number(last.High), Number(lq?.EffectiveHigh || livePx), livePx),
      Low: Math.min(Number(last.Low), Number(lq?.EffectiveLow || livePx), livePx),
      Close: Number(last.Close),
      LivePrice: livePx,
      SessionTag: lq?.SessionTag || 'KAPANIŞ',
      Ema8: Number.isFinite(e8[bars.length - 1]) ? e8[bars.length - 1] : 0,
      Ema21: Number.isFinite(e21[bars.length - 1]) ? e21[bars.length - 1] : 0
    };
  });
  return priceMap;
}

async function evaluatePortfolioStep({ portfolio, scanData, mode, isDemo = false }) {
  const openSyms = (portfolio.OpenPositions || []).map((p) => String(p.Symbol).toUpperCase());
  const readySyms = (scanData?.Results || []).filter((r) => r.SwingReady).map((r) => String(r.Symbol).toUpperCase());
  const querySyms = [...new Set([...openSyms, ...readySyms, 'QQQ', 'SPY'])];

  const exchangeMap = {};
  for (const r of scanData?.Results || []) {
    if (r?.Symbol && r?.Exchange) exchangeMap[String(r.Symbol).toUpperCase()] = String(r.Exchange);
  }
  for (const p of portfolio.OpenPositions || []) {
    if (p?.Symbol && p?.Exchange) exchangeMap[String(p.Symbol).toUpperCase()] = String(p.Exchange);
  }

  let liveQuotes = {};
  let liveSession = null;
  let intraday15mMap = {};
  let sessionElapsedFraction = 1.0;
  if (!isDemo && querySyms.length > 0) {
    sessionElapsedFraction = getSessionElapsedFraction(new Date());
    const batch = await getLiveQuotesBatch(querySyms, exchangeMap);
    liveQuotes = batch.Quotes || {};
    liveSession = batch.Session || null;
    if (readySyms.length > 0) {
      await runPool(readySyms.slice(0, 20), 4, async (sym) => {
        const b15 = await getYahoo15mConfirmedClose(sym);
        if (b15) intraday15mMap[sym] = b15;
      });
    }
  }

  const priceMap = await buildPriceMapForOpen(portfolio.OpenPositions || [], liveQuotes, isDemo);
  const runDate = getEasternParts(new Date()).dateStr;

  const stepRes = stepPaperPortfolio({
    portfolio, scanData, priceMap, liveQuotes, intraday15mMap, sessionElapsedFraction, liveSession, runDate, mode
  });
  writeJson(portfolioPath, stepRes.Portfolio);
  return stepRes;
}

function generateBothPdfs({ scanData, portfolio, isDemo = false }) {
  const dateTag = getEasternParts(new Date()).dateStr;
  const top50Dated = path.join(docsReportsDir, `swing_top50_${dateTag}.pdf`);
  const top50Latest = path.join(docsReportsDir, 'swing_top50_latest.pdf');
  const pfDated = path.join(docsReportsDir, `swing_portfolio_daily_${dateTag}.pdf`);
  const pfLatest = path.join(docsReportsDir, 'swing_portfolio_latest.pdf');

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

  const r2 = exportPortfolioDailyPdfReport({
    pdfPath: pfDated,
    portfolio,
    qqqRegime: scanData.MarketRegime?.QQQ,
    spyRegime: scanData.MarketRegime?.SPY,
    isDemo
  });
  if (r2.success) fs.copyFileSync(pfDated, pfLatest);

  return { top50Pdf: r1, portfolioPdf: r2 };
}

async function main() {
  ensureDirs();
  const cmd = String(process.argv[2] || 'demo').toLowerCase();
  const config = readJson(configPath, { marketIndexPrimary: 'QQQ', marketIndexSecondary: 'SPY', screener: { topAnalyzeDefault: 100 } });
  let portfolio = readJson(portfolioPath, null) || newPortfolio(1000.0, 5);
  let output = {};

  if (cmd === 'build-site') {
    output = buildStaticSite({ dataDir, docsDir });
  } else if (cmd === 'demo') {
    portfolio = newPortfolio(1000.0, 5);
    const { scanData } = await runFullScan({ config, isDemo: true });
    const stepRes = await evaluatePortfolioStep({ portfolio, scanData, mode: 'demo', isDemo: true });
    const pdfs = generateBothPdfs({ scanData, portfolio: stepRes.Portfolio, isDemo: true });
    const site = buildStaticSite({ dataDir, docsDir });
    output = { status: 'demo_ok', equity: stepRes.Portfolio.TotalEquity, open: stepRes.Portfolio.OpenPositions.length, pdfs, site };
  } else if (cmd === 'auto-premarket' || cmd === 'premarket') {
    if (cmd === 'auto-premarket') {
      const win = isInNyWindow([8, 45], [9, 25]);
      if (!win.ok) {
        buildStaticSite({ dataDir, docsDir });
        console.log(JSON.stringify({ status: 'skipped', reason: `Premarket penceresi dışında (${win.reason})` }, null, 2));
        return;
      }
    }
    const scanRes = await runFullScan({ config, isDemo: false });
    const stepRes = await evaluatePortfolioStep({ portfolio, scanData: scanRes.scanData, mode: 'premarket' });
    const site = buildStaticSite({ dataDir, docsDir });
    output = { status: 'premarket_ok', ready: stepRes.Portfolio.PendingEntries.length, equity: stepRes.Portfolio.TotalEquity, site };
  } else if (cmd === 'auto-tick' || cmd === 'tick') {
    if (cmd === 'auto-tick') {
      const win = isInNyWindow([9, 30], [15, 50]);
      if (!win.ok) {
        console.log(JSON.stringify({ status: 'skipped', reason: `ABD seans saatleri dışında (${win.reason})` }, null, 2));
        return;
      }
    }
    let scanData = readJson(scanLatestPath, null);
    if (!scanData) {
      const scanRes = await runFullScan({ config, isDemo: false });
      scanData = scanRes.scanData;
    }
    const stepRes = await evaluatePortfolioStep({ portfolio, scanData, mode: 'tick' });
    const site = buildStaticSite({ dataDir, docsDir });
    output = { status: 'tick_ok', equity: stepRes.Portfolio.TotalEquity, open: stepRes.Portfolio.OpenPositions.length, events: stepRes.TodayEvents, site };
  } else if (cmd === 'auto-eod' || cmd === 'eod') {
    if (cmd === 'auto-eod') {
      const win = isInNyWindow([15, 35], [16, 15]);
      if (!win.ok) {
        console.log(JSON.stringify({ status: 'skipped', reason: `EOD penceresi dışında (${win.reason})` }, null, 2));
        return;
      }
    }
    let scanData = readJson(scanLatestPath, null);
    if (!scanData) {
      const scanRes = await runFullScan({ config, isDemo: false });
      scanData = scanRes.scanData;
    }
    const stepRes = await evaluatePortfolioStep({ portfolio, scanData, mode: 'eod' });
    const site = buildStaticSite({ dataDir, docsDir });
    output = { status: 'eod_ok', equity: stepRes.Portfolio.TotalEquity, events: stepRes.TodayEvents, site };
  } else if (cmd === 'auto-report' || cmd === 'report') {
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
    const stepRes = await evaluatePortfolioStep({ portfolio, scanData: scanRes.scanData, mode: 'report' });
    const pdfs = generateBothPdfs({ scanData: scanRes.scanData, portfolio: stepRes.Portfolio });
    if (!pdfs.top50Pdf.success || !pdfs.portfolioPdf.success) {
      console.error('[HATA] PDF üretimi başarısız:', pdfs);
      process.exitCode = 1;
    }
    const site = buildStaticSite({ dataDir, docsDir });
    output = {
      status: 'report_ok',
      tvTotal: scanRes.scanData.TvTotalCount,
      analyzed: scanRes.scanData.AnalyzedCount,
      readyCount: scanRes.scanData.SwingReadyCount,
      autoAdded: scanRes.autoAddedSymbols,
      equity: stepRes.Portfolio.TotalEquity,
      openCount: stepRes.Portfolio.OpenPositions.length,
      events: stepRes.TodayEvents,
      pdfs: { top50: pdfs.top50Pdf.sizeBytes, portfolio: pdfs.portfolioPdf.sizeBytes },
      site
    };
  } else if (cmd === 'premarket_and_report' || cmd === 'reset_and_run') {
    if (cmd === 'reset_and_run') {
      portfolio = newPortfolio(1000.0, 5);
    }
    const scanRes = await runFullScan({ config, isDemo: false, checkHoliday: false });
    const stepRes = await evaluatePortfolioStep({ portfolio, scanData: scanRes.scanData, mode: cmd });
    const pdfs = generateBothPdfs({ scanData: scanRes.scanData, portfolio: stepRes.Portfolio });
    if (!pdfs.top50Pdf.success || !pdfs.portfolioPdf.success) {
      console.error('[HATA] PDF üretimi başarısız:', pdfs);
      process.exitCode = 1;
    }
    const site = buildStaticSite({ dataDir, docsDir });
    output = {
      status: `${cmd}_ok`,
      tvTotal: scanRes.scanData.TvTotalCount,
      analyzed: scanRes.scanData.AnalyzedCount,
      eligible: scanRes.scanData.EligibleCount,
      readyCount: scanRes.scanData.SwingReadyCount,
      autoAdded: scanRes.autoAddedSymbols,
      qqq: scanRes.scanData.MarketRegime?.QQQ,
      spy: scanRes.scanData.MarketRegime?.SPY,
      equity: stepRes.Portfolio.TotalEquity,
      cash: stepRes.Portfolio.Cash,
      openCount: stepRes.Portfolio.OpenPositions.length,
      pendingCount: stepRes.Portfolio.PendingEntries.length,
      events: stepRes.TodayEvents,
      pdfs: { top50Bytes: pdfs.top50Pdf.sizeBytes, portfolioBytes: pdfs.portfolioPdf.sizeBytes },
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
