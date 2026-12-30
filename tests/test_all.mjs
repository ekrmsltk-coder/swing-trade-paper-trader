// ==============================================================================
// Birim Testleri — Swing Trade Terminali v3.0 (Skorlama + Watchlist + Site)
// ==============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { getEMA, getADRPercent, getMarketRegime, getSwingScore } from '../src/indicators.mjs';
import { newSyntheticBars, getDemoDataset, getUSMarketSession } from '../src/dataProviders.mjs';
import { updateWatchlistFromScan } from '../src/watchlist.mjs';
import { buildStaticSite } from '../src/siteBuilder.mjs';

let passed = 0;
let failed = 0;
function check(cond, name, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.error(`  [FAIL] ${name} :: ${detail}`); }
}

console.log('\n=== 1) SKORLAMA MOTORU v3.0 & REJİM TESTLERİ ===');
const emaConst = getEMA(Array(10).fill(100), 8);
check(Number.isNaN(emaConst[6]), 'EMA8 warm-up index 6 NaN');
check(Math.abs(emaConst[7] - 100) < 1e-4 && Math.abs(emaConst[9] - 100) < 1e-4, 'EMA8 sabit seride 100.0');

const adrBars = Array.from({ length: 14 }, (_, i) => ({
  Date: `2026-01-${String(i + 1).padStart(2, '0')}`, Open: 100, High: 105, Low: 100, Close: 102, Volume: 1e6
}));
check(Math.abs(getADRPercent(adrBars, 14) - 5.0) < 1e-3, 'ADR14% el hesabı %5.0');

const demo = getDemoDataset();
const qqqReg = getMarketRegime('QQQ', demo.QqqBars);
check(qqqReg.Status === 'BULLISH_STRONG' || qqqReg.Status === 'BULLISH', 'QQQ yükseliş rejimi');

const bearCloses = [];
let bp = 500;
for (let i = 0; i < 80; i++) { bp *= 0.994; bearCloses.push(bp); }
check(getMarketRegime('BEAR', newSyntheticBars({ startPrice: 500, closes: bearCloses })).Status === 'BEARISH', 'Düşüş piyasası BEARISH');

const chopCloses = Array.from({ length: 80 }, (_, i) => 500 + Math.sin(i * 1.1) * 4);
check(getMarketRegime('CHOP', newSyntheticBars({ startPrice: 500, closes: chopCloses })).Status === 'CHOPPY', 'Yatay piyasa CHOPPY');

const muCand = demo.Candidates.find((c) => c.Symbol === 'MU_DEMO');
const muRes = getSwingScore({ candidate: muCand, bars: muCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct, qqqReturn60d: qqqReg.Return60dPct });
check(muRes.Eligible && muRes.SetupTag === 'KIRILIM' && muRes.TotalScore >= 75, 'MU_DEMO KIRILIM & skor >= 75', `${muRes.SetupTag} ${muRes.TotalScore}`);
check(muRes.Checklist.length === 8 && muRes.Checklist[7].Key === 'RiskReward', 'MU_DEMO 8 maddelik v3.0 kontrol listesi');
check(muRes.PriorRallyPct > 15 && muRes.PrevDayVolume > 0 && muRes.VolMa20 > 0, 'MU_DEMO ralli + hacim alanları');
check(muRes.PeRatio !== null && muRes.RoePct > 0, 'MU_DEMO temel veriler');
check(muRes.ScoreTrend + muRes.ScorePattern + muRes.ScoreVolume + muRes.ScoreLiquidity + muRes.ScoreRisk === muRes.TotalScore, 'MU_DEMO 5 bileşenli puan toplamı eşit');

const appCand = demo.Candidates.find((c) => c.Symbol === 'APP_DEMO');
const appRes = getSwingScore({ candidate: appCand, bars: appCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct });
check(appRes.Eligible && appRes.SetupTag === 'ALARM / KIRILIMA YAKIN' && appRes.TotalScore >= 65, 'APP_DEMO ALARM & skor >= 65', `${appRes.SetupTag} ${appRes.TotalScore}`);

const sofiCand = demo.Candidates.find((c) => c.Symbol === 'SOFI_DEMO');
const sofiRes = getSwingScore({ candidate: sofiCand, bars: sofiCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct });
check(sofiRes.Eligible && ['KIRILIM', 'ALARM / KIRILIMA YAKIN', 'TREND SÜRÜŞÜ'].includes(sofiRes.SetupTag), 'SOFI_DEMO geçerli v3.0 setup etiketi', `${sofiRes.Eligible} ${sofiRes.SetupTag}`);

const extCand = demo.Candidates.find((c) => c.Symbol === 'EXT_DEMO');
check(getSwingScore({ candidate: extCand, bars: extCand.Bars, marketRegime: qqqReg }).TotalScore < muRes.TotalScore, 'EXT_DEMO < MU_DEMO');
check(!getSwingScore({ candidate: demo.Candidates.find((c) => c.Symbol === 'SLOW_DEMO'), bars: demo.Candidates.find((c) => c.Symbol === 'SLOW_DEMO').Bars, marketRegime: qqqReg }).Eligible, 'SLOW_DEMO elendi');
check(!getSwingScore({ candidate: demo.Candidates.find((c) => c.Symbol === 'DOWN_DEMO'), bars: demo.Candidates.find((c) => c.Symbol === 'DOWN_DEMO').Bars, marketRegime: qqqReg }).Eligible, 'DOWN_DEMO elendi');

check(getUSMarketSession(new Date('2026-07-08T15:00:00Z')).Code === 'REGULAR', 'EDT yaz saati normal seans');
check(getUSMarketSession(new Date('2026-12-28T21:15:00Z')).Code === 'POST_MARKET', 'EST kış saati kapanış sonrası');

console.log('\n=== 2) OTOMATİK İZLEME LİSTESİ & v3.0 WEB PANELİ TESTLERİ ===');
const existingWl = { items: [{ symbol: 'MU_DEMO', note: 'Özel kullanıcı notu', autoAdded: false, swingReady: false }] };
const merged = updateWatchlistFromScan(existingWl, [
  { Symbol: 'MU_DEMO', SwingReady: true, TotalScore: 90, Grade: 'A+', SetupTag: 'KIRILIM' },
  { Symbol: 'APP_DEMO', SwingReady: true, TotalScore: 86, Grade: 'A+', SetupTag: 'ALARM / KIRILIMA YAKIN' },
  { Symbol: 'SKIP_DEMO', SwingReady: false, TotalScore: 70, Grade: 'B+', SetupTag: 'TREND SÜRÜŞÜ' }
], '30.12.2026');
check(merged.watchlist.items.length === 2, 'Watchlist yalnızca 8/8 ekledi (SKIP eklenmedi)');
check(merged.watchlist.items.find((i) => i.symbol === 'MU_DEMO')?.note === 'Özel kullanıcı notu', 'Mevcut kullanıcı notu korundu');
check(merged.autoAddedSymbols.length === 1 && merged.autoAddedSymbols[0] === 'APP_DEMO', 'autoAddedSymbols yalnızca yeni 8/8 içerir');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'swing-v3-site-'));
try {
  const dataD = path.join(tmpRoot, 'data');
  const docsD = path.join(tmpRoot, 'docs');
  const repD = path.join(docsD, 'reports');
  fs.mkdirSync(dataD, { recursive: true });
  fs.mkdirSync(repD, { recursive: true });
  fs.writeFileSync(path.join(repD, 'swing_portfolio_latest.pdf'), 'stale', 'utf8');
  fs.writeFileSync(path.join(dataD, 'swing_scan_latest.json'), JSON.stringify({
    Version: '3.0', GeneratedAt: '2026-12-30T07:00:00Z', Source: 'Test',
    TvTotalCount: 150, AnalyzedCount: 100, EligibleCount: 3,
    MarketRegime: { QQQ: qqqReg, SPY: qqqReg },
    Results: [muRes, appRes, sofiRes]
  }), 'utf8');
  fs.writeFileSync(path.join(dataD, 'watchlist.json'), JSON.stringify(merged.watchlist), 'utf8');
  const status = buildStaticSite({ dataDir: dataD, docsDir: docsD });
  const html = fs.readFileSync(path.join(docsD, 'index.html'), 'utf8');
  check(status.version === '3.0', 'status.json version 3.0');
  check(!fs.existsSync(path.join(repD, 'swing_portfolio_latest.pdf')), 'Eski swing_portfolio PDF temizlendi');
  check(html.includes('Top 50') && html.includes('İzleme Listem') && html.includes('Kurulum Özeti') && html.includes('8 Maddelik'), 'v3.0 arayüz bileşenleri mevcut');
  check(!html.includes('Sanal Portföy') && !html.includes('Sermaye Eğrisi'), 'Sanal Portföy ($1000) tamamen kaldırıldı');
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

assert.ok(passed >= 20, 'En az 20 test koşmalı');
console.log(`\nSONUÇ: ${passed} geçti, ${failed} başarısız.`);
if (failed > 0) process.exit(1);
