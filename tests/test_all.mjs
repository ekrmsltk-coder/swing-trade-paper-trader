// ==============================================================================
// Birim Testleri — Skorlama + DST + Sıkı Cuma Çevik $1,000 Paper Trader + Site
// ==============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { getEMA, getADRPercent, getMarketRegime, getSwingScore } from '../src/indicators.mjs';
import { newSyntheticBars, getDemoDataset, getUSMarketSession, getSessionElapsedFraction } from '../src/dataProviders.mjs';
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
check(muRes.Checklist.length === 8 && muRes.PriorRallyPct > 15 && muRes.PrevDayVolume > 0 && muRes.VolMa20 > 0, 'MU_DEMO 8 kural + ralli + hacim alanları');
check(muRes.ConsolidationHigh > 0 && muRes.LodStop > 0 && muRes.StopWithinAdr === true && muRes.StopToAdrRatio <= 1.0, 'MU_DEMO sıkışma üstü + LOD stop ≤ 1× ADR', `box=${muRes.ConsolidationHigh} lod=${muRes.LodStop} ratio=${muRes.StopToAdrRatio} risk=${muRes.RiskPct}% adr=${muRes.Adr14Pct}%`);
check(muRes.PeRatio !== null && muRes.RoePct > 0, 'MU_DEMO temel veriler');

const appCand = demo.Candidates.find((c) => c.Symbol === 'APP_DEMO');
const appRes = getSwingScore({ candidate: appCand, bars: appCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct });
check(appRes.Eligible && appRes.SetupTag === 'ALARM / KIRILIMA YAKIN' && appRes.TotalScore >= 65, 'APP_DEMO ALARM & skor >= 65', `${appRes.SetupTag} ${appRes.TotalScore} distBox=${appRes.DistToBoxHighPct}%`);

const sofiCand = demo.Candidates.find((c) => c.Symbol === 'SOFI_DEMO');
const sofiRes = getSwingScore({ candidate: sofiCand, bars: sofiCand.Bars, marketRegime: qqqReg, qqqReturn20d: qqqReg.Return20dPct });
check(sofiRes.SetupTag === 'KIRILIM YOK', 'SOFI_DEMO sıkışma kırılımı yok -> KIRILIM YOK', `${sofiRes.SetupTag} distBox=${sofiRes.DistToBoxHighPct}%`);

const extCand = demo.Candidates.find((c) => c.Symbol === 'EXT_DEMO');
check(getSwingScore({ candidate: extCand, bars: extCand.Bars, marketRegime: qqqReg }).TotalScore < muRes.TotalScore, 'EXT_DEMO < MU_DEMO');
check(!getSwingScore({ candidate: demo.Candidates.find((c) => c.Symbol === 'SLOW_DEMO'), bars: demo.Candidates.find((c) => c.Symbol === 'SLOW_DEMO').Bars, marketRegime: qqqReg }).Eligible, 'SLOW_DEMO elendi');
check(!getSwingScore({ candidate: demo.Candidates.find((c) => c.Symbol === 'DOWN_DEMO'), bars: demo.Candidates.find((c) => c.Symbol === 'DOWN_DEMO').Bars, marketRegime: qqqReg }).Eligible, 'DOWN_DEMO elendi');

check(getUSMarketSession(new Date('2026-07-08T15:00:00Z')).Code === 'REGULAR', 'EDT yaz saati normal seans');
check(getUSMarketSession(new Date('2026-12-28T21:15:00Z')).Code === 'POST_MARKET', 'EST kış saati kapanış sonrası');
const midFrac = getSessionElapsedFraction(new Date('2026-12-29T17:45:00Z')); // 12:45 ET (mid-day)
check(midFrac > 0.45 && midFrac < 0.55, 'Seans ortası elapsed fraction ~0.50', `frac=${midFrac}`);

console.log('\n=== 2) SIKI CUMA ÇEVİK $1,000 SANAL PORTFÖY TESTLERİ ===');
const mkScan = (results, qqqStatus = 'BULLISH_STRONG', spyStatus = 'BULLISH_STRONG') => ({
  MarketRegime: { QQQ: { Status: qqqStatus, LabelTr: qqqStatus }, SPY: { Status: spyStatus, LabelTr: spyStatus } },
  Results: results
});

const baseAlarm = {
  Symbol: 'ALRM', Description: 'Alarm Corp', Exchange: 'NASDAQ', Date: '2026-12-29',
  TotalScore: 88, Grade: 'A+', SetupTag: 'ALARM / KIRILIMA YAKIN', SwingReady: true,
  Close: 98.5, EntryPrice: 100.0, ConsolidationHigh: 100.0, StdStop: 97.0, LodStop: 97.0, Adr14Pct: 4.5,
  RiskPct: 3.0, Tp1Price: 108.0, Tp2Price: 115.0, RrTp1: 2.67,
  Volume: 1800000, PrevDayVolume: 1000000, VolMa20: 1200000, RelVol20: 1.5, VolHigherThanPrev: true,
  DistEma8Pct: 1.2, DaysToEarnings: 35, NextEarningsDate: '2027-02-02'
};

// T1: Fitil (dayHigh >= ConsolidationHigh) ama canlı fiyat sıkışma üstünde değil -> FAKEOUT, ALIM YOK!
let step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([baseAlarm]),
  liveQuotes: { ALRM: { LivePrice: 99.1, EffectiveHigh: 100.8, EffectiveLow: 97.5, Volume: 2000000 } },
  intraday15mMap: { ALRM: { close: 99.0, todayLod: 97.5 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === 'TETİK BEKLİYOR', 'Fitil (fakeout) alımı engellendi');

// T1b: Kırılım yok (KIRILIM YOK) -> kesinlikle İŞLEM YOK!
const noBrkStock = { ...baseAlarm, Symbol: 'NOBRK', SetupTag: 'KIRILIM YOK' };
step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([noBrkStock]),
  liveQuotes: { NOBRK: { LivePrice: 100.4, EffectiveHigh: 100.8, EffectiveLow: 98.5, Volume: 2000000 } },
  intraday15mMap: { NOBRK: { close: 100.3, todayLod: 98.5 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === 'KIRILIM YOK (İŞLEM YOK)', 'Kırılım olmayan hissede işlem açılmadı');

// T2: Canlı fiyat sıkışma üstünde ama kapanan 15dk mum altında -> 15DK MUM BEKLİYOR
step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([baseAlarm]),
  liveQuotes: { ALRM: { LivePrice: 100.6, EffectiveHigh: 100.8, EffectiveLow: 98.5, Volume: 2000000 } },
  intraday15mMap: { ALRM: { close: 99.8, todayLod: 98.5 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === '15DK MUM BEKLİYOR', '15dk mum kapanışı onayı bekleniyor');

// T3: Fiyat + 15dk mum onaylı AMA düşük hacim (RVOL < 1.0) -> HACİM ONAYI BEKLİYOR
step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([baseAlarm]),
  liveQuotes: { ALRM: { LivePrice: 100.5, EffectiveHigh: 100.8, EffectiveLow: 98.5, Volume: 600000 } },
  intraday15mMap: { ALRM: { close: 100.4, todayLod: 98.5 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === 'HACİM ONAYI BEKLİYOR', 'Zayıf hacimli kırılım reddedildi', JSON.stringify(step.Portfolio.PendingEntries[0]));

// T3b: Entry - todayLod > 1× ADR14 -> STOP > 1x ADR (PAS)
step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([{ ...baseAlarm, Symbol: 'WIDEADR', Adr14Pct: 3.5 }]),
  liveQuotes: { WIDEADR: { LivePrice: 100.4, EffectiveHigh: 100.8, EffectiveLow: 96.0, Volume: 2000000 } },
  intraday15mMap: { WIDEADR: { close: 100.3, todayLod: 95.8 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === 'STOP > 1x ADR (PAS)', 'LOD stop > 1× ADR işlem pas geçildi', JSON.stringify(step.Portfolio.PendingEntries[0]));

// T4: Bilanço <= 7 gün -> BİLANÇO RİSKİ
const earnStock = { ...baseAlarm, Symbol: 'EARN', DaysToEarnings: 3, NextEarningsDate: '2027-01-01' };
step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([earnStock]),
  liveQuotes: { EARN: { LivePrice: 100.5, EffectiveHigh: 100.8, EffectiveLow: 98.0, Volume: 2500000 } },
  intraday15mMap: { EARN: { close: 100.4, todayLod: 98.0 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
check(step.Portfolio.OpenPositions.length === 0 && step.Portfolio.PendingEntries[0].TriggerStatus === 'BİLANÇO RİSKİ', 'Yaklaşan bilanço engellendi');

// T5: Tam onaylı kırılım + LOD ≤ 1× ADR -> Sabit %1 ($10) riskle ve InitialStop = todayLod ile alım!
step = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([baseAlarm]),
  liveQuotes: { ALRM: { LivePrice: 100.4, EffectiveHigh: 100.8, EffectiveLow: 98.5, Volume: 2000000 } },
  intraday15mMap: { ALRM: { close: 100.3, todayLod: 98.2 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
const opened = step.Portfolio.OpenPositions[0];
check(opened && opened.InitialStop === 98.2 && opened.StopReason === 'Günün Dibi (LOD ≤ 1× ADR)' && opened.RiskUsd <= 10.05 && opened.InitialCost <= 250.05, 'Tam onayda LOD stop & sabit %1 riskle pozisyon açıldı', `stop=${opened?.InitialStop} cost=${opened?.InitialCost} risk=${opened?.RiskUsd}`);

// T6: Geçiş rejimi (QQQ BULLISH, tam 8>21>50 değil) -> %50 risk ($5) ve $125 tavan!
const transStep = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([baseAlarm], 'BULLISH', 'BULLISH'),
  liveQuotes: { ALRM: { LivePrice: 100.4, EffectiveHigh: 100.8, EffectiveLow: 98.5, Volume: 2000000 } },
  intraday15mMap: { ALRM: { close: 100.3, todayLod: 98.5 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
const tPos = transStep.Portfolio.OpenPositions[0];
check(tPos && tPos.RiskUsd <= 5.05 && tPos.InitialCost <= 125.05, 'Geçiş rejiminde %50 risk & $125 tavan uygulandı', `cost=${tPos?.InitialCost} risk=${tPos?.RiskUsd}`);

// T7: Sabit risk tutarlılığı (sıkı %2.5 vs geniş %5.0 LOD stop, ikisi de ≤ %6 ADR -> ikisi de <= $10 risk!)
const tightStock = { ...baseAlarm, Symbol: 'TIGHT', EntryPrice: 100, ConsolidationHigh: 100, StdStop: 97.5, LodStop: 97.5, Adr14Pct: 6.0, RiskPct: 2.5, Tp1Price: 107, Tp2Price: 114, RrTp1: 2.8 };
const wideStock = { ...baseAlarm, Symbol: 'WIDE', EntryPrice: 100, ConsolidationHigh: 100, StdStop: 95.5, LodStop: 95.5, Adr14Pct: 6.0, RiskPct: 4.5, Tp1Price: 107, Tp2Price: 114, RrTp1: 1.55 };
const riskStep = stepPaperPortfolio({
  portfolio: newPortfolio(1000, 5), scanData: mkScan([tightStock, wideStock]),
  liveQuotes: { TIGHT: { LivePrice: 100.4, EffectiveLow: 97.9, Volume: 2000000 }, WIDE: { LivePrice: 100.4, EffectiveLow: 95.9, Volume: 2000000 } },
  intraday15mMap: { TIGHT: { close: 100.3, todayLod: 97.9 }, WIDE: { close: 100.3, todayLod: 95.9 } }, sessionElapsedFraction: 1.0, runDate: '2026-12-29', mode: 'tick'
});
const pT = riskStep.Portfolio.OpenPositions.find((p) => p.Symbol === 'TIGHT');
const pW = riskStep.Portfolio.OpenPositions.find((p) => p.Symbol === 'WIDE');
check(pT && pW && pT.RiskUsd <= 10.05 && pW.RiskUsd <= 10.05 && pT.InitialCost >= pW.InitialCost, 'Sabit riskte sıkı LOD stop daha fazla dolar, eşit R risk', `tight=${pT?.InitialCost}(R:$${pT?.RiskUsd}) wide=${pW?.InitialCost}(R:$${pW?.RiskUsd})`);

// T8: TP1 (%25 sat + başa baş stop) -> TP2 (%25 sat + EMA 21) -> EMA 8 çıkışı
let pf = step.Portfolio;
pf = stepPaperPortfolio({ portfolio: pf, scanData: mkScan([baseAlarm]), priceMap: { ALRM: { Date: '2026-12-30', Open: 102, High: 108.5, Low: 101.5, Close: 107.8, LivePrice: 107.8, Ema8: 103, Ema21: 99 } }, runDate: '2026-12-30', mode: 'eod' }).Portfolio;
check(pf.OpenPositions[0]?.Tp1Hit === true && Math.abs(pf.OpenPositions[0]?.CurrentStop - 100.4) < 0.05, 'TP1 %25 satış + başa baş stop');

pf = stepPaperPortfolio({ portfolio: pf, scanData: mkScan([baseAlarm]), priceMap: { ALRM: { Date: '2026-12-31', Open: 109, High: 116.0, Low: 108, Close: 115.2, LivePrice: 115.2, Ema8: 110, Ema21: 106.5 } }, runDate: '2026-12-31', mode: 'eod' }).Portfolio;
check(pf.OpenPositions[0]?.Tp2Hit === true && Math.abs(pf.OpenPositions[0]?.CurrentStop - 106.5) < 0.05, 'TP2 %25 satış + EMA 21 iz süren stop');

const exitRes = stepPaperPortfolio({ portfolio: pf, scanData: mkScan([baseAlarm]), priceMap: { ALRM: { Date: '2027-01-02', Open: 113, High: 114, Low: 109.5, Close: 110.0, LivePrice: 110.0, Ema8: 112.0, Ema21: 106.0 } }, runDate: '2027-01-02', mode: 'eod' });
check(exitRes.Portfolio.OpenPositions.length === 0 && exitRes.TodayEvents.some((e) => e.Action === 'TRAIL_EMA8_EXIT') && exitRes.Portfolio.TotalEquity > 1000, 'TP2 sonrası EMA 8 çıkışı & net kâr');

// T9: QQQ BEARISH engeli
const bearStep = stepPaperPortfolio({ portfolio: newPortfolio(1000, 5), scanData: mkScan([baseAlarm], 'BEARISH', 'BEARISH'), liveQuotes: { ALRM: { LivePrice: 100.4, Volume: 2000000 } }, intraday15mMap: { ALRM: { close: 100.3 } }, runDate: '2026-12-29', mode: 'tick' });
check(bearStep.Portfolio.OpenPositions.length === 0 && bearStep.Portfolio.PendingEntries[0].TriggerStatus === 'REJİM ENGELİ', 'QQQ BEARISH alımı engelledi');

// T10: Site build smoke testi
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'swing-site-test-'));
try {
  const dataD = path.join(tmpRoot, 'data');
  const docsD = path.join(tmpRoot, 'docs');
  fs.mkdirSync(dataD, { recursive: true });
  fs.writeFileSync(path.join(dataD, 'portfolio.json'), JSON.stringify(exitRes.Portfolio), 'utf8');
  fs.writeFileSync(path.join(dataD, 'swing_scan_latest.json'), JSON.stringify(mkScan([baseAlarm])), 'utf8');
  const status = buildStaticSite({ dataDir: dataD, docsDir: docsD });
  const html = fs.readFileSync(path.join(docsD, 'index.html'), 'utf8');
  check(status.equity > 1000 && html.includes('Sermaye Eğrisi') && html.includes('Sıkışma Üstü') && html.includes('LOD Stop') && html.includes('15dk:'), 'buildStaticSite yeni alanlarla index.html üretti');
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

assert.ok(passed >= 25, 'En az 25 test koşmalı');
console.log(`\nSONUÇ: ${passed} geçti, ${failed} başarısız.`);
if (failed > 0) process.exit(1);
