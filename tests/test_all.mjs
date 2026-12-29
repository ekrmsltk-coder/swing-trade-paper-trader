// ==============================================================================
// Birim Testleri — Skorlama Motoru + DST Seans + $1,000 Paper Trader + Site Build
// ==============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { getEMA, getADRPercent, getMarketRegime, getSwingScore } from '../src/indicators.mjs';
import { newSyntheticBars, getDemoDataset, getUSMarketSession } from '../src/dataProviders.mjs';
import { newPortfolio, stepPaperPortfolio } from '../src/paperTrader.mjs';
import { buildStaticSite } from '../src/siteBuilder.mjs';

let passed = 0;
let failed = 0;
function check(cond, name, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.error(`  [FAIL] ${name} :: ${detail}`); }
}

console.log('\n=== 1) SKORLAMA MOTORU & REJİM TESTLERİ ===');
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
check(muRes.Checklist.length === 8 && muRes.PriorRallyPct > 15 && muRes.SetupSummary.length > 20, 'MU_DEMO 8 kural + ralli + özet');
check(muRes.PeRatio !== null && muRes.RoePct > 0, 'MU_DEMO temel veriler');

const appCand = demo.Candidates.find((c) => c.Symbol === 'APP_DEMO');
const appRes = getSwingScore({ candidate: appCand, bars: appCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct });
check(appRes.Eligible && appRes.SetupTag === 'ALARM / KIRILIMA YAKIN' && appRes.TotalScore >= 65, 'APP_DEMO ALARM & skor >= 65');

const extCand = demo.Candidates.find((c) => c.Symbol === 'EXT_DEMO');
const extRes = getSwingScore({ candidate: extCand, bars: extCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct });
check(extRes.TotalScore < muRes.TotalScore, 'EXT_DEMO < MU_DEMO');

const slowCand = demo.Candidates.find((c) => c.Symbol === 'SLOW_DEMO');
check(!getSwingScore({ candidate: slowCand, bars: slowCand.Bars, marketRegime: qqqReg }).Eligible, 'SLOW_DEMO elendi');

const downCand = demo.Candidates.find((c) => c.Symbol === 'DOWN_DEMO');
check(!getSwingScore({ candidate: downCand, bars: downCand.Bars, marketRegime: qqqReg }).Eligible, 'DOWN_DEMO elendi');

check(getUSMarketSession(new Date('2026-07-08T15:00:00Z')).Code === 'REGULAR', 'EDT yaz saati normal seans');
check(getUSMarketSession(new Date('2026-12-28T21:15:00Z')).Code === 'POST_MARKET', 'EST kış saati kapanış sonrası');

console.log('\n=== 2) $1,000 SANAL PORTFÖY (8/8 SWING\'E HAZIR) TESTLERİ ===');
const mkScan = (results, qqqStatus = 'BULLISH') => ({
  MarketRegime: { QQQ: { Status: qqqStatus, LabelTr: qqqStatus } },
  Results: results
});

// T1: Alarm tetiği altında alım YAPMAMALI
let pf = newPortfolio(1000, 5);
const alarmStock = {
  Symbol: 'ALRM', Description: 'Alarm Corp', Exchange: 'NASDAQ', Date: '2026-12-29',
  TotalScore: 88, Grade: 'A+', SetupTag: 'ALARM / KIRILIMA YAKIN', SwingReady: true,
  Close: 98.5, EntryPrice: 100.0, StdStop: 95.0, RiskPct: 5.0, Tp1Price: 108.0, Tp2Price: 115.0, RrTp1: 1.6, RelVol20: 1.1, DistEma8Pct: 1.2
};
let step = stepPaperPortfolio({ portfolio: pf, scanData: mkScan([alarmStock]), liveQuotes: { ALRM: { LivePrice: 98.5, EffectiveHigh: 99.0, EffectiveLow: 97.5 } }, runDate: '2026-12-29', mode: 'tick' });
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === 'TETİK BEKLİYOR', 'Alarm giriş altında bekleniyor (erken alım yok)');

// T2: Alarm giriş seviyesini kırınca $200 slotla ALIM yapmalı
step = stepPaperPortfolio({ portfolio: step.Portfolio, scanData: mkScan([alarmStock]), liveQuotes: { ALRM: { LivePrice: 100.4, EffectiveHigh: 100.8, EffectiveLow: 98.5 } }, runDate: '2026-12-29', mode: 'tick' });
check(step.Portfolio.OpenPositions.length === 1 && Math.abs(step.Portfolio.OpenPositions[0].InitialCost - 200) < 0.2, 'Alarm kırılımında $200 pozisyon açıldı', `cost=${step.Portfolio.OpenPositions[0]?.InitialCost}`);
pf = step.Portfolio;

// T3: TP1 vurunca %25 satıp stopu başa başa (EntryPrice) çekmeli
step = stepPaperPortfolio({
  portfolio: pf, scanData: mkScan([alarmStock]),
  priceMap: { ALRM: { Date: '2026-12-30', Open: 102, High: 108.5, Low: 101.5, Close: 107.8, LivePrice: 107.8, Ema8: 103, Ema21: 99 } },
  runDate: '2026-12-30', mode: 'eod'
});
const afterTp1 = step.Portfolio.OpenPositions[0];
check(afterTp1 && afterTp1.Tp1Hit === true && Math.abs(afterTp1.CurrentStop - 100.4) < 0.05 && afterTp1.RemainingShares < afterTp1.InitialShares, 'TP1 %25 satış + başa baş stop çekildi', `stop=${afterTp1?.CurrentStop}`);
pf = step.Portfolio;

// T4: TP2 vurunca %25 daha satıp stopu EMA 21'e yükseltmeli
step = stepPaperPortfolio({
  portfolio: pf, scanData: mkScan([alarmStock]),
  priceMap: { ALRM: { Date: '2026-12-31', Open: 109, High: 116.0, Low: 108, Close: 115.2, LivePrice: 115.2, Ema8: 110, Ema21: 106.5 } },
  runDate: '2026-12-31', mode: 'eod'
});
const afterTp2 = step.Portfolio.OpenPositions[0];
check(afterTp2 && afterTp2.Tp2Hit === true && Math.abs(afterTp2.CurrentStop - 106.5) < 0.05, 'TP2 %25 satış + EMA 21 iz süren stop', `stop=${afterTp2?.CurrentStop}`);
pf = step.Portfolio;

// T5: TP2 sonrası EMA 8 altında kapanışta tamamen çıkmalı
step = stepPaperPortfolio({
  portfolio: pf, scanData: mkScan([alarmStock]),
  priceMap: { ALRM: { Date: '2027-01-02', Open: 113, High: 114, Low: 109.5, Close: 110.0, LivePrice: 110.0, Ema8: 112.0, Ema21: 106.0 } },
  runDate: '2027-01-02', mode: 'eod'
});
check(step.Portfolio.OpenPositions.length === 0 && step.TodayEvents.some((e) => e.Action === 'TRAIL_EMA8_EXIT') && step.Portfolio.TotalEquity > 1000, 'TP2 sonrası EMA 8 kapanış çıkışı & net kâr', `eq=${step.Portfolio.TotalEquity}`);

// T6: Stop Loss testi & negatif R hesaplaması
let pfStop = newPortfolio(1000, 5);
const brkStock = {
  Symbol: 'BRK', Description: 'Breakout Co', Exchange: 'NASDAQ', Date: '2026-12-29',
  TotalScore: 86, Grade: 'A+', SetupTag: 'KIRILIM', SwingReady: true,
  Close: 50.0, EntryPrice: 50.0, StdStop: 48.0, RiskPct: 4.0, Tp1Price: 55.0, Tp2Price: 59.0, RrTp1: 2.5, RelVol20: 1.8, DistEma8Pct: 1.5
};
pfStop = stepPaperPortfolio({ portfolio: pfStop, scanData: mkScan([brkStock]), liveQuotes: { BRK: { LivePrice: 50.0, EffectiveHigh: 50.5, EffectiveLow: 49.0 } }, runDate: '2026-12-29', mode: 'report' }).Portfolio;
const stopRes = stepPaperPortfolio({
  portfolio: pfStop, scanData: mkScan([brkStock]),
  priceMap: { BRK: { Date: '2026-12-30', Open: 49.2, High: 49.5, Low: 47.5, Close: 47.9, LivePrice: 47.9, Ema8: 49, Ema21: 48 } },
  runDate: '2026-12-30', mode: 'eod'
});
check(stopRes.Portfolio.OpenPositions.length === 0 && stopRes.TodayEvents[0]?.Action === 'STOP_LOSS' && stopRes.TodayEvents[0]?.RMultiple < 0, 'Stop loss tetiklendi ve negatif R yazıldı', JSON.stringify(stopRes.TodayEvents[0]));

// T7: QQQ BEARISH iken yeni alım engellenmeli
const bearBuy = stepPaperPortfolio({ portfolio: newPortfolio(1000, 5), scanData: mkScan([brkStock], 'BEARISH'), liveQuotes: { BRK: { LivePrice: 50.0, EffectiveHigh: 50.5, EffectiveLow: 49.0 } }, runDate: '2026-12-29', mode: 'tick' });
check(bearBuy.Portfolio.OpenPositions.length === 0 && bearBuy.Portfolio.PendingEntries[0].TriggerStatus === 'REJİM ENGELİ', 'QQQ BEARISH alımı engelledi');

// T8: Statik site builder smoke testi
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'swing-site-test-'));
try {
  const dataD = path.join(tmpRoot, 'data');
  const docsD = path.join(tmpRoot, 'docs');
  fs.mkdirSync(dataD, { recursive: true });
  fs.writeFileSync(path.join(dataD, 'portfolio.json'), JSON.stringify(step.Portfolio), 'utf8');
  fs.writeFileSync(path.join(dataD, 'swing_scan_latest.json'), JSON.stringify(mkScan([alarmStock])), 'utf8');
  const status = buildStaticSite({ dataDir: dataD, docsDir: docsD });
  const html = fs.readFileSync(path.join(docsD, 'index.html'), 'utf8');
  check(status.equity > 1000 && html.includes('Sermaye Eğrisi') && html.includes('8/8 Swing'), 'buildStaticSite index.html & status.json üretti');
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

assert.ok(passed >= 20, 'En az 20 test koşmalı');
console.log(`\nSONUÇ: ${passed} geçti, ${failed} başarısız.`);
if (failed > 0) process.exit(1);
