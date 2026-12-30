// ==============================================================================
// Cuma Çevik Swing Trade Otomasyonu — Teknik İndikatörler & 100 Puanlık Skorlama
// Node.js 22 ESM, saf matematik (sıfır dış bağımlılık)
// ==============================================================================

export function round(val, decimals = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** decimals;
  const r = Math.round((n + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function getEMA(values, period) {
  const n = values.length;
  const result = new Array(n).fill(Number.NaN);
  if (period <= 0 || n < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += Number(values[i]);
  }
  const sma = sum / period;
  result[period - 1] = sma;

  const k = 2 / (period + 1);
  let prev = sma;
  for (let i = period; i < n; i++) {
    const curr = (Number(values[i]) - prev) * k + prev;
    result[i] = curr;
    prev = curr;
  }
  return result;
}

export function getSMA(values, period) {
  const n = values.length;
  const result = new Array(n).fill(Number.NaN);
  if (period <= 0 || n < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += Number(values[i]);
  }
  result[period - 1] = sum / period;

  for (let i = period; i < n; i++) {
    sum += Number(values[i]) - Number(values[i - period]);
    result[i] = sum / period;
  }
  return result;
}

export function getADRPercent(bars, period = 14) {
  const n = bars.length;
  if (n < 1 || period <= 0) return 0;

  const count = Math.min(period, n);
  const startIdx = n - count;
  let sum = 0;
  let valid = 0;

  for (let i = startIdx; i < n; i++) {
    const high = Number(bars[i].High);
    const low = Number(bars[i].Low);
    if (low > 0 && high >= low) {
      sum += ((high - low) / low) * 100;
      valid++;
    }
  }
  if (valid === 0) return 0;
  return round(sum / valid, 4);
}

export function getMarketRegime(symbol, bars) {
  const n = bars.length;
  if (n < 55) {
    return {
      Symbol: symbol,
      Close: n > 0 ? round(bars[n - 1].Close, 2) : 0,
      Ema8: 0,
      Ema21: 0,
      Ema50: 0,
      Status: 'UNKNOWN',
      LabelTr: 'YETERSİZ VERİ',
      ActionTr: 'En az 55 günlük veri gerekiyor.',
      CrossCount20: 0,
      EmaSpreadPct: 0,
      Return20dPct: 0,
      Return60dPct: 0,
      Date: n > 0 ? String(bars[n - 1].Date) : ''
    };
  }

  const closes = bars.map((b) => Number(b.Close));
  const ema8Arr = getEMA(closes, 8);
  const ema21Arr = getEMA(closes, 21);
  const ema50Arr = getEMA(closes, 50);

  const last = n - 1;
  const close = closes[last];
  const ema8 = ema8Arr[last];
  const ema21 = ema21Arr[last];
  const ema50 = ema50Arr[last];

  const maxEma = Math.max(ema8, ema21, ema50);
  const minEma = Math.min(ema8, ema21, ema50);
  const emaSpreadPct = close > 0 ? ((maxEma - minEma) / close) * 100 : 0;

  let crossCount20 = 0;
  const lookStart = Math.max(21, n - 20);
  for (let i = lookStart; i < n; i++) {
    if (!Number.isNaN(ema21Arr[i - 1]) && !Number.isNaN(ema21Arr[i])) {
      const prevAbove = closes[i - 1] >= ema21Arr[i - 1];
      const currAbove = closes[i] >= ema21Arr[i];
      if (prevAbove !== currAbove) crossCount20++;
    }
  }

  const ret20 = n > 20 && closes[n - 21] > 0 ? ((close - closes[n - 21]) / closes[n - 21]) * 100 : 0;
  const ret60 = n > 60 && closes[n - 61] > 0 ? ((close - closes[n - 61]) / closes[n - 61]) * 100 : 0;

  let status = 'BULLISH';
  let labelTr = 'YÜKSELİŞ TRENDİ - ALIM UYGUN';
  let actionTr = 'Piyasa EMA 21 ve EMA 50 üzerinde; lider hisselerde long swing setup aranabilir.';

  if (crossCount20 >= 4 && emaSpreadPct < 2.2) {
    status = 'CHOPPY';
    labelTr = 'YATAY / TESTERE PİYASA - KÜÇÜK POZİSYON VEYA BEKLE';
    actionTr = 'EMAlar sıkışık ve fiyat sürekli EMA 21 etrafında kesiyor; ya işlem alma ya da pozisyon boyutunu %50 tut.';
  } else if (close < ema21 && close < ema50) {
    status = 'BEARISH';
    labelTr = 'DÜŞÜŞ TRENDİ - LONG İŞLEM ALMA';
    actionTr = 'Piyasa EMA 21 ve EMA 50 altında; yeni long swing açma, nakitte bekle.';
  } else if ((close < ema21 && close >= ema50) || (close >= ema21 && close < ema50)) {
    status = 'CHOPPY';
    labelTr = 'YATAY / TESTERE PİYASA - KÜÇÜK POZİSYON VEYA BEKLE';
    actionTr = 'EMAlar sıkışık veya fiyat kararsız; yeni pozisyon boyutu %50 ile sınırlı.';
  } else if (close > ema8 && ema8 > ema21 && ema21 > ema50) {
    status = 'BULLISH_STRONG';
    labelTr = 'GÜÇLÜ YÜKSELİŞ TRENDİ - ALIM UYGUN';
    actionTr = 'Fiyat > EMA8 > EMA21 > EMA50 tam hizalı; lider hisselerde tam boyutta long swing aranabilir.';
  }

  return {
    Symbol: symbol,
    Close: round(close, 2),
    Ema8: round(ema8, 2),
    Ema21: round(ema21, 2),
    Ema50: round(ema50, 2),
    Status: status,
    LabelTr: labelTr,
    ActionTr: actionTr,
    CrossCount20: crossCount20,
    EmaSpreadPct: round(emaSpreadPct, 2),
    Return20dPct: round(ret20, 2),
    Return60dPct: round(ret60, 2),
    Date: String(bars[last].Date)
  };
}

export function getPullbackAndBreakout(bars, ema8, ema21, ema50, volMa20) {
  const n = bars.length;
  const last = n - 1;
  const prev = n - 2;

  const searchStart = Math.max(0, n - 36);
  const searchEnd = Math.max(searchStart, n - 4);
  let peakIdx = searchStart;
  let peakHigh = Number(bars[searchStart].High);

  for (let i = searchStart + 1; i <= searchEnd; i++) {
    const h = Number(bars[i].High);
    if (h >= peakHigh) {
      peakHigh = h;
      peakIdx = i;
    }
  }

  let recentHigh = peakHigh;
  let recentHighIdx = peakIdx;
  for (let i = Math.max(searchEnd + 1, 0); i < last; i++) {
    const h = Number(bars[i].High);
    if (h > recentHigh) {
      recentHigh = h;
      recentHighIdx = i;
    }
  }
  if (recentHighIdx !== peakIdx && (last - recentHighIdx) >= 2) {
    peakIdx = recentHighIdx;
    peakHigh = recentHigh;
  }

  const pullbackBars = last - peakIdx;

  let troughIdx = Math.min(peakIdx + 1, last);
  let troughLow = Number(bars[troughIdx].Low);
  for (let i = troughIdx; i <= last; i++) {
    const l = Number(bars[i].Low);
    if (l < troughLow) {
      troughLow = l;
      troughIdx = i;
    }
  }

  let pullbackDepthPct = peakHigh > 0 ? ((peakHigh - troughLow) / peakHigh) * 100 : 0;
  if (pullbackDepthPct < 0) pullbackDepthPct = 0;

  let testedEma = 'NONE';
  const testStart = Math.min(peakIdx + 1, Math.max(0, n - 10));
  let tested8 = false;
  let tested21 = false;
  let tested50 = false;
  for (let i = testStart; i <= last; i++) {
    const l = Number(bars[i].Low);
    const c = Number(bars[i].Close);
    const e8 = ema8[i];
    const e21 = ema21[i];
    const e50 = ema50[i];
    if (Number.isNaN(e50) || c <= e50) continue;

    if (!Number.isNaN(e8) && e8 > 0) {
      const d8 = ((l - e8) / e8) * 100;
      if (d8 >= -2.0 && d8 <= 3.0) tested8 = true;
    }
    if (!Number.isNaN(e21) && e21 > 0) {
      const d21 = ((l - e21) / e21) * 100;
      if (d21 >= -2.0 && d21 <= 3.0) tested21 = true;
    }
    if (e50 > 0) {
      const d50 = ((l - e50) / e50) * 100;
      if (d50 >= -2.0 && d50 <= 3.0) tested50 = true;
    }
  }
  if (tested21) testedEma = 'EMA21';
  else if (tested8) testedEma = 'EMA8';
  else if (tested50) testedEma = 'EMA50';

  let recentSum = 0;
  let recentCnt = 0;
  for (let i = Math.max(0, n - 5); i < n; i++) {
    const l = Number(bars[i].Low);
    const h = Number(bars[i].High);
    if (l > 0) {
      recentSum += ((h - l) / l) * 100;
      recentCnt++;
    }
  }
  let priorSum = 0;
  let priorCnt = 0;
  const priorEnd = Math.max(0, n - 6);
  const priorStart = Math.max(0, n - 15);
  for (let i = priorStart; i <= priorEnd; i++) {
    const l = Number(bars[i].Low);
    const h = Number(bars[i].High);
    if (l > 0) {
      priorSum += ((h - l) / l) * 100;
      priorCnt++;
    }
  }
  const recentRange5 = recentCnt > 0 ? recentSum / recentCnt : 0;
  const priorRange10 = priorCnt > 0 ? priorSum / priorCnt : recentRange5;
  const contractionRatio = priorRange10 > 0 ? recentRange5 / priorRange10 : 1.0;

  const logPeak = Math.log(Math.max(0.01, peakHigh));
  let bestSlope = -Infinity;
  let foundSlope = false;
  const tolLog = Math.log(1.005);

  for (let j = peakIdx + 2; j <= prev; j++) {
    const hj = Number(bars[j].High);
    if (hj <= 0) continue;
    const logHj = Math.log(hj);
    const slope = (logHj - logPeak) / (j - peakIdx);
    if (slope >= 0) continue;

    let valid = true;
    for (let k = peakIdx + 1; k < prev; k++) {
      if (k === j) continue;
      const hk = Number(bars[k].High);
      if (hk <= 0) continue;
      const lineLogK = logPeak + slope * (k - peakIdx);
      if (Math.log(hk) > lineLogK + tolLog) {
        valid = false;
        break;
      }
    }
    if (valid && slope > bestSlope) {
      bestSlope = slope;
      foundSlope = true;
    }
  }

  let trendlinePriceToday = peakHigh;
  let trendlinePricePrev = peakHigh;
  let trendlinePricePrev2 = peakHigh;
  if (foundSlope) {
    trendlinePriceToday = Math.exp(logPeak + bestSlope * (last - peakIdx));
    trendlinePricePrev = Math.exp(logPeak + bestSlope * (prev - peakIdx));
    trendlinePricePrev2 = Math.exp(logPeak + bestSlope * (Math.max(0, last - 2) - peakIdx));
  }

  const minValidLine = troughLow * 1.005;
  if (trendlinePriceToday < minValidLine) {
    trendlinePriceToday = peakHigh;
    trendlinePricePrev = peakHigh;
    trendlinePricePrev2 = peakHigh;
    foundSlope = false;
  }

  // Sıkışma kutusu (bugün hariç son 3-6 dinlenme barının üst ve alt sınırı)
  const boxLen = Math.min(Math.max(pullbackBars, 3), 6);
  const boxStart = Math.min(prev, Math.max(peakIdx + 1, last - boxLen));
  const boxBarsCount = Math.max(0, prev - boxStart + 1);
  let consolidationHigh = Number(bars[boxStart].High);
  let consolidationLow = Number(bars[boxStart].Low);
  for (let i = boxStart; i <= prev; i++) {
    const bh = Number(bars[i].High);
    const bl = Number(bars[i].Low);
    if (bh > consolidationHigh) consolidationHigh = bh;
    if (bl > 0 && bl < consolidationLow) consolidationLow = bl;
  }

  const close0 = Number(bars[last].Close);
  const close1 = Number(bars[prev].Close);
  const close2 = n >= 3 ? Number(bars[n - 3].Close) : close1;
  const close3 = n >= 4 ? Number(bars[n - 4].Close) : close2;

  const hasValidBox = pullbackBars >= 3 && boxBarsCount >= 3;
  const isBoxBreakoutToday = hasValidBox && close0 > consolidationHigh && close1 <= consolidationHigh * 1.005;
  const isTrendBreakoutToday = hasValidBox && close0 > trendlinePriceToday && close1 <= trendlinePricePrev * 1.005 && close0 > consolidationHigh;
  const isBreakoutToday = isBoxBreakoutToday || isTrendBreakoutToday;
  const isRecentBreakout = hasValidBox && !isBreakoutToday && close0 > consolidationHigh && (
    (close1 > consolidationHigh && close2 <= consolidationHigh * 1.005) ||
    (close2 > consolidationHigh && close3 <= consolidationHigh * 1.005 && close1 > consolidationHigh)
  );

  const distToTrendlinePct = trendlinePriceToday > 0 ? ((close0 - trendlinePriceToday) / trendlinePriceToday) * 100 : 0;
  const distToBoxHighPct = consolidationHigh > 0 ? ((close0 - consolidationHigh) / consolidationHigh) * 100 : 0;
  const isNearBreakout = hasValidBox && !isBreakoutToday && !isRecentBreakout
    && distToBoxHighPct >= -3.5 && distToBoxHighPct <= 0.5
    && pullbackDepthPct >= 2.0 && pullbackDepthPct <= 22.0;

  let pbVolSum = 0;
  let pbVolCnt = 0;
  for (let i = peakIdx + 1; i <= prev; i++) {
    pbVolSum += Number(bars[i].Volume);
    pbVolCnt++;
  }
  const pullbackAvgVol = pbVolCnt > 0 ? pbVolSum / pbVolCnt : Number(bars[prev].Volume);
  const volMaPrev = (!Number.isNaN(volMa20[prev]) && volMa20[prev] > 0) ? volMa20[prev] : pullbackAvgVol;
  const pullbackVolRatio = volMaPrev > 0 ? pullbackAvgVol / volMaPrev : 1.0;

  const vol0 = Number(bars[last].Volume);
  const vol1 = Number(bars[prev].Volume);
  const volHigherThanPrev = vol0 > vol1;
  const volMa0 = (!Number.isNaN(volMa20[last]) && volMa20[last] > 0) ? volMa20[last] : vol0;
  const relVol20 = volMa0 > 0 ? vol0 / volMa0 : 1.0;

  const rallyStart = Math.max(0, peakIdx - 60);
  const rallyEnd = Math.max(rallyStart, peakIdx - 3);
  let preRallyLow = Number(bars[rallyStart].Low);
  for (let i = rallyStart; i <= rallyEnd; i++) {
    const rl = Number(bars[i].Low);
    if (rl > 0 && (preRallyLow <= 0 || rl < preRallyLow)) {
      preRallyLow = rl;
    }
  }
  if (peakIdx < 3 || preRallyLow <= 0) {
    preRallyLow = Number(bars[0].Low);
    for (let i = 0; i <= last; i++) {
      const rl = Number(bars[i].Low);
      if (rl > 0 && rl < preRallyLow) preRallyLow = rl;
    }
  }
  const priorRallyPct = (preRallyLow > 0 && peakHigh > preRallyLow)
    ? ((peakHigh - preRallyLow) / preRallyLow) * 100
    : 0;

  return {
    PeakIndex: peakIdx,
    PeakDate: String(bars[peakIdx].Date),
    PeakHigh: round(peakHigh, 4),
    PreRallyLow: round(preRallyLow, 4),
    PriorRallyPct: round(priorRallyPct, 2),
    TroughLow: round(troughLow, 4),
    PullbackBars: pullbackBars,
    PullbackDepthPct: round(pullbackDepthPct, 2),
    TestedEma: testedEma,
    RecentRange5Pct: round(recentRange5, 2),
    PriorRange10Pct: round(priorRange10, 2),
    ContractionRatio: round(contractionRatio, 2),
    HasDescendingLine: foundSlope,
    ConsolidationHigh: round(consolidationHigh, 4),
    ConsolidationLow: round(consolidationLow, 4),
    BreakoutLevel: round(consolidationHigh, 4),
    DistToBoxHighPct: round(distToBoxHighPct, 2),
    TrendlinePriceToday: round(trendlinePriceToday, 4),
    TrendlinePricePrev: round(trendlinePricePrev, 4),
    DistToTrendlinePct: round(distToTrendlinePct, 2),
    IsBreakoutToday: isBreakoutToday,
    IsRecentBreakout: isRecentBreakout,
    IsNearBreakout: isNearBreakout,
    PullbackVolRatio: round(pullbackVolRatio, 2),
    VolHigherThanPrev: volHigherThanPrev,
    RelVol20: round(relVol20, 2),
    VolMa20: Math.round(volMa0)
  };
}

export function getSwingScore({
  candidate,
  bars,
  marketRegime = null,
  qqqReturn20d = 0,
  qqqReturn60d = 0,
  includeRedDays = false
}) {
  const n = bars.length;
  if (n < 55) {
    return {
      Symbol: String(candidate.Symbol),
      Eligible: false,
      RejectReason: 'Yetersiz günlük veri (< 55 bar)',
      TotalScore: 0,
      Grade: 'C'
    };
  }

  const closes = bars.map((b) => Number(b.Close));
  const volumes = bars.map((b) => Number(b.Volume));

  const ema8Arr = getEMA(closes, 8);
  const ema21Arr = getEMA(closes, 21);
  const ema50Arr = getEMA(closes, 50);
  const volMa20Arr = getSMA(volumes, 20);

  const last = n - 1;
  const prev = n - 2;

  const close0 = closes[last];
  const close1 = closes[prev];
  const low0 = Number(bars[last].Low);
  const low1 = Number(bars[prev].Low);
  const vol0 = volumes[last];

  const ema8 = ema8Arr[last];
  const ema21 = ema21Arr[last];
  const ema50 = ema50Arr[last];

  const dailyChangePct = close1 > 0 ? ((close0 - close1) / close1) * 100 : 0;
  const adr14 = getADRPercent(bars, 14);

  let vol10Sum = 0;
  const vol10Start = Math.max(0, n - 10);
  let vol10Cnt = 0;
  for (let i = vol10Start; i < n; i++) {
    vol10Sum += volumes[i];
    vol10Cnt++;
  }
  const avgVol10 = vol10Cnt > 0 ? vol10Sum / vol10Cnt : 0;

  const marketCap = candidate.MarketCap !== null && candidate.MarketCap !== undefined
    ? Number(candidate.MarketCap)
    : null;

  const rejectReasons = [];
  if (close0 < 3.0) rejectReasons.push(`Fiyat < $3.00 (${round(close0, 2)})`);
  if (marketCap !== null && marketCap > 0 && marketCap < 300000000) rejectReasons.push('Piyasa değeri < $300M');
  if (adr14 < 2.0) rejectReasons.push(`ADR14 < %2.0 (${round(adr14, 2)}%)`);
  if (avgVol10 < 500000) rejectReasons.push(`Ort. Hacim 10G < 500K (${Math.round(avgVol10)})`);
  if (close0 <= ema21) rejectReasons.push('Fiyat <= EMA21');
  if (close0 <= ema50) rejectReasons.push('Fiyat <= EMA50');
  if (!includeRedDays && dailyChangePct <= 0.01) rejectReasons.push(`Günlük değişim <= %0.01 (${round(dailyChangePct, 2)}%)`);

  const eligible = rejectReasons.length === 0;
  const pb = getPullbackAndBreakout(bars, ema8Arr, ema21Arr, ema50Arr, volMa20Arr);

  const distEma8Pct = ema8 > 0 ? ((close0 - ema8) / ema8) * 100 : 0;
  const distEma21Pct = ema21 > 0 ? ((close0 - ema21) / ema21) * 100 : 0;

  const slopeIdx = Math.max(0, last - 15);
  const ema21Rising = !Number.isNaN(ema21Arr[slopeIdx]) && ema21 > ema21Arr[slopeIdx];
  const ema50Rising = !Number.isNaN(ema50Arr[slopeIdx]) && ema50 > ema50Arr[slopeIdx];

  const stockRet20d = n > 20 && closes[n - 21] > 0 ? ((close0 - closes[n - 21]) / closes[n - 21]) * 100 : 0;
  const stockRet60d = n > 60 && closes[n - 61] > 0 ? ((close0 - closes[n - 61]) / closes[n - 61]) * 100 : 0;
  const rsVsQqq = stockRet20d - Number(qqqReturn20d || 0);
  const rs60VsQqq = stockRet60d - Number(qqqReturn60d || 0);
  const avgDollarVol10 = avgVol10 * close0;

  // PILLAR 1: Trend & Kısa MA Yakınlık (25)
  let pTrend = 0;
  if (ema8 > ema21 && ema21 > ema50) pTrend += 8;
  else if (ema21 > ema50) pTrend += 4;
  else pTrend += 1;

  if (close0 > ema8) pTrend += 4;

  if (ema21Rising && ema50Rising) pTrend += 5;
  else if (ema21Rising || ema50Rising) pTrend += 2;

  const absDist8 = Math.abs(distEma8Pct);
  const absDist21 = Math.abs(distEma21Pct);
  if (absDist8 <= 5.0 && absDist21 <= 8.5) pTrend += 8;
  else if (absDist8 <= 8.0 && absDist21 <= 13.0) pTrend += 5;
  else if (absDist8 <= 12.0) pTrend += 2;

  // PILLAR 2: Kurulum — Ralli, Dinlenme/Daralma, EMA Destek & Kırılım (30)
  let pPattern = 0;
  if (pb.PriorRallyPct >= 30.0) pPattern += 7;
  else if (pb.PriorRallyPct >= 15.0) pPattern += 5;
  else if (pb.PriorRallyPct >= 8.0) pPattern += 2;

  if (pb.PullbackBars >= 3 && pb.PullbackBars <= 35 && pb.PullbackDepthPct >= 2.0 && pb.PullbackDepthPct <= 18.0) {
    pPattern += 6;
  } else if (pb.PullbackDepthPct > 18.0 && pb.PullbackDepthPct <= 24.0) {
    pPattern += 3;
  } else if (pb.PullbackDepthPct >= 1.5 && pb.PullbackDepthPct < 2.0) {
    pPattern += 3;
  }

  if (pb.ContractionRatio <= 0.72) pPattern += 6;
  else if (pb.ContractionRatio <= 0.88) pPattern += 4;
  else if (pb.ContractionRatio <= 0.98) pPattern += 2;

  if (pb.TestedEma === 'EMA8' || pb.TestedEma === 'EMA21') pPattern += 5;
  else if (pb.TestedEma === 'EMA50') pPattern += 4;

  if (pb.IsBreakoutToday) pPattern += 6;
  else if (pb.IsRecentBreakout) pPattern += 5;
  else if (pb.IsNearBreakout) pPattern += 5;
  else if (close0 > pb.ConsolidationHigh) pPattern += 2;

  // PILLAR 3: Hacim Profili & Likidite (20)
  let pVolume = 0;
  if (avgVol10 >= 5000000) pVolume += 5;
  else if (avgVol10 >= 1500000) pVolume += 4;
  else if (avgVol10 >= 500000) pVolume += 2;

  if (pb.PullbackVolRatio <= 0.85) pVolume += 5;
  else if (pb.PullbackVolRatio <= 1.00) pVolume += 3;
  else if (pb.PullbackVolRatio <= 1.15) pVolume += 1;

  if (pb.VolHigherThanPrev) pVolume += 4;
  else if (pb.IsNearBreakout && pb.RelVol20 <= 0.95) pVolume += 2;

  if (pb.RelVol20 >= 1.5) pVolume += 6;
  else if (pb.RelVol20 >= 1.2) pVolume += 4;
  else if (pb.RelVol20 >= 1.0) pVolume += 3;
  else if (pb.RelVol20 >= 0.8) pVolume += 1;

  // PILLAR 4: Göreceli Güç (RS) & Volatilite / ADR (15)
  let pLiquidity = 0;
  if (adr14 >= 3.0 && adr14 <= 9.0) pLiquidity += 7;
  else if ((adr14 >= 2.0 && adr14 < 3.0) || (adr14 > 9.0 && adr14 <= 12.0)) pLiquidity += 5;
  else if (adr14 > 12.0) pLiquidity += 2;

  if (rsVsQqq >= 10.0 || rs60VsQqq >= 20.0) pLiquidity += 8;
  else if (rsVsQqq >= 3.0 || rs60VsQqq >= 8.0) pLiquidity += 6;
  else if (rsVsQqq > 0.0 || rs60VsQqq > 0.0) pLiquidity += 3;

  // PILLAR 5: LOD Stop ≤ 1× ADR14 & Risk / Ödül (10)
  const boxHigh = Number(pb.ConsolidationHigh || close0);
  const entryPrice = pb.IsNearBreakout
    ? round(boxHigh, 2)
    : ((pb.IsBreakoutToday || pb.IsRecentBreakout) ? round(Math.max(close0, boxHigh), 2) : round(boxHigh, 2));
  const lodStop = round(low0, 2);
  const prevLowStop = round(Math.min(low0, low1), 2);
  const tightStop = lodStop;
  const stdStop = lodStop;

  const riskAmount = entryPrice - lodStop;
  const riskPct = entryPrice > 0 && riskAmount > 0 ? (riskAmount / entryPrice) * 100 : 0;
  const tightRiskPct = riskPct;
  const stopToAdrRatio = adr14 > 0 && riskPct > 0 ? riskPct / adr14 : 99;
  const stopWithinAdr = lodStop > 0 && lodStop < entryPrice && riskPct > 0.2 && riskPct <= adr14;

  const tp1 = Math.max(pb.PeakHigh, entryPrice * 1.055);
  const tp2 = tp1 * 1.065;
  const tp1GainPct = entryPrice > 0 ? ((tp1 - entryPrice) / entryPrice) * 100 : 0;
  const rrTp1 = riskAmount > 0 ? (tp1 - entryPrice) / riskAmount : 0;

  let pRisk = 0;
  if (stopWithinAdr) {
    if (stopToAdrRatio <= 0.65) pRisk += 5;
    else if (stopToAdrRatio <= 0.85) pRisk += 4;
    else if (stopToAdrRatio <= 1.00) pRisk += 2;
  }

  if (rrTp1 >= 1.6) pRisk += 5;
  else if (rrTp1 >= 1.1) pRisk += 3;
  else if (rrTp1 >= 0.8) pRisk += 2;

  const totalScore = pTrend + pPattern + pVolume + pLiquidity + pRisk;

  // 8 Maddelik Kontrol Listesi
  const chkVolume = (avgVol10 >= 500000) && (pb.VolHigherThanPrev || pb.RelVol20 >= 1.0 || (pb.IsNearBreakout && pb.PullbackVolRatio <= 0.95));
  const chkVolat = adr14 >= 2.0 && adr14 <= 15.0;
  const chkRally = pb.PriorRallyPct >= 15.0;
  const chkConsol = pb.PullbackBars >= 3 && pb.PullbackBars <= 35 && pb.PullbackDepthPct >= 2.0 && pb.PullbackDepthPct <= 22.0 && pb.ContractionRatio <= 0.92;
  const chkNearMa = close0 >= ema21 * 0.99 && (absDist8 <= 6.5 || absDist21 <= 8.5);
  const chkTrend = close0 > ema21 && close0 > ema50 && ema8 > ema21 && ema21 > ema50;
  const chkRs = rsVsQqq > 0.0 || rs60VsQqq >= 3.0;
  const chkStopAdr = Boolean(stopWithinAdr && rrTp1 >= 1.0);

  const checklist = [
    {
      Key: 'Volume',
      Label: 'Yeterli işlem hacmine sahip mi?',
      Passed: Boolean(chkVolume),
      Detail: `10G Ort: ${(avgVol10 / 1e6).toFixed(2)}M · RVOL: ${pb.RelVol20.toFixed(2)}x · Dün üstü: ${pb.VolHigherThanPrev ? 'Evet' : 'Hayır'}`
    },
    {
      Key: 'Volatility',
      Label: 'Volatilitesi yeterli mi? (ADR14 ≥ %2)',
      Passed: Boolean(chkVolat),
      Detail: `ADR14: %${adr14.toFixed(2)}`
    },
    {
      Key: 'PriorRally',
      Label: 'Öncesinde güçlü bir yükseliş gerçekleştirmiş mi?',
      Passed: Boolean(chkRally),
      Detail: `Zirve öncesi ralli: +%${pb.PriorRallyPct.toFixed(1)} (dip $${pb.PreRallyLow.toFixed(2)} → $${pb.PeakHigh.toFixed(2)})`
    },
    {
      Key: 'Consolidation',
      Label: 'Dinlenmeye geçip fiyat aralığı daralmış mı?',
      Passed: Boolean(chkConsol),
      Detail: `${pb.PullbackBars} bar · -%${pb.PullbackDepthPct.toFixed(1)} geri çekilme · daralma ${pb.ContractionRatio.toFixed(2)}x`
    },
    {
      Key: 'NearShortMAs',
      Label: 'Kısa vadeli hareketli ortalamalarına yakın mı? (EMA 8/21)',
      Passed: Boolean(chkNearMa),
      Detail: `EMA8 uzaklık: %${distEma8Pct.toFixed(1)} · EMA21 uzaklık: %${distEma21Pct.toFixed(1)}`
    },
    {
      Key: 'Trend',
      Label: 'Trend hizalaması uygun mu? (EMA 8 > 21 > 50)',
      Passed: Boolean(chkTrend),
      Detail: `EMA8 $${ema8.toFixed(2)} / 21 $${ema21.toFixed(2)} / 50 $${ema50.toFixed(2)}`
    },
    {
      Key: 'RelativeStrength',
      Label: 'Göreceli gücü (RS vs QQQ) pozitif mi?',
      Passed: Boolean(chkRs),
      Detail: `20G RS: ${rsVsQqq >= 0 ? '+' : ''}${rsVsQqq.toFixed(1)}% · 60G RS: ${rs60VsQqq >= 0 ? '+' : ''}${rs60VsQqq.toFixed(1)}%`
    },
    {
      Key: 'StopAdrRule',
      Label: 'Günün dibi (LOD) stop mesafesi ≤ 1× ADR ve R:R uygun mu?',
      Passed: chkStopAdr,
      Detail: `LOD $${lodStop.toFixed(2)} · Risk %${riskPct.toFixed(2)} / ADR14 %${adr14.toFixed(2)} (${stopToAdrRatio.toFixed(2)}× ADR) · R:R ${rrTp1.toFixed(2)}`
    }
  ];

  const passedCount = checklist.filter((c) => c.Passed).length;
  const swingReady = passedCount === 8;

  let grade = 'C';
  if (totalScore >= 85) grade = 'A+';
  else if (totalScore >= 75) grade = 'A';
  else if (totalScore >= 65) grade = 'B+';
  else if (totalScore >= 55) grade = 'B';

  let setupTag = 'KIRILIM YOK';
  if (pb.IsBreakoutToday || pb.IsRecentBreakout) setupTag = 'KIRILIM';
  else if (pb.IsNearBreakout) setupTag = 'ALARM / KIRILIMA YAKIN';

  const setupSummary =
    `${candidate.Symbol}, zirve öncesi +%${pb.PriorRallyPct.toFixed(1)} yükselişin ardından ${pb.PullbackBars} barlık ` +
    `-%${pb.PullbackDepthPct.toFixed(1)} dinlenmeye girdi (${pb.TestedEma} desteği, aralık daralması ${pb.ContractionRatio.toFixed(2)}x). ` +
    `Fiyat EMA8'e %${distEma8Pct.toFixed(1)}, EMA21'e %${distEma21Pct.toFixed(1)} mesafede · ` +
    `Sıkışma üstü $${pb.ConsolidationHigh.toFixed(2)} (uzaklık %${pb.DistToBoxHighPct.toFixed(2)}) · ` +
    `20G RS vs QQQ: ${rsVsQqq >= 0 ? '+' : ''}${rsVsQqq.toFixed(1)}%. ` +
    `Durum: ${setupTag} · Giriş $${entryPrice.toFixed(2)}, LOD Stop $${lodStop.toFixed(2)} (-%${riskPct.toFixed(2)}, ${stopToAdrRatio.toFixed(2)}× ADR14), TP1 $${tp1.toFixed(2)} (R:R ${rrTp1.toFixed(2)}).`;

  let stopWarning = '';
  if (!stopWithinAdr && riskPct > adr14) stopWarning = `LOD stop (%${riskPct.toFixed(2)}) > 1× ADR14 (%${adr14.toFixed(2)}) — işlem pas geçilir`;
  else if (riskPct > 8.0) stopWarning = 'Geniş gün içi risk (>%8)';

  const exchange = candidate.Exchange ? String(candidate.Exchange) : 'NASDAQ';
  const description = candidate.Description ? String(candidate.Description) : String(candidate.Symbol);
  const sector = candidate.Sector ? String(candidate.Sector) : '-';
  const industry = candidate.Industry ? String(candidate.Industry) : '-';
  const optNum = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? round(Number(v), 2) : null);

  let regimeNote = '';
  if (marketRegime) {
    if (marketRegime.Status === 'BEARISH') regimeNote = 'UYARI: Piyasa düşüşte — long işlem alma!';
    else if (marketRegime.Status === 'CHOPPY') regimeNote = 'DİKKAT: Piyasa yatay — küçük pozisyon (%50) veya bekle.';
  }

  return {
    Symbol: String(candidate.Symbol),
    Description: description,
    Exchange: exchange,
    Sector: sector,
    Industry: industry,
    Date: String(bars[last].Date),
    Eligible: eligible,
    RejectReason: rejectReasons.join('; '),
    TotalScore: totalScore,
    Grade: grade,
    SetupTag: setupTag,
    SwingReady: swingReady,
    ChecklistPassedCount: passedCount,
    ChecklistTotal: 8,
    Checklist: checklist,
    SetupSummary: setupSummary,
    Close: round(close0, 2),
    DailyChangePct: round(dailyChangePct, 2),
    Volume: Math.round(vol0),
    PrevDayVolume: Math.round(volumes[prev]),
    VolMa20: pb.VolMa20,
    AvgVol10: Math.round(avgVol10),
    AvgDollarVol10: Math.round(avgDollarVol10),
    RelVol20: pb.RelVol20,
    VolHigherThanPrev: pb.VolHigherThanPrev,
    MarketCap: marketCap !== null ? Math.round(marketCap) : 0,
    Adr14Pct: round(adr14, 2),
    Ema8: round(ema8, 2),
    Ema21: round(ema21, 2),
    Ema50: round(ema50, 2),
    DistEma8Pct: round(distEma8Pct, 2),
    DistEma21Pct: round(distEma21Pct, 2),
    Return20dPct: round(stockRet20d, 2),
    Return60dPct: round(stockRet60d, 2),
    RsVsQqqPct: round(rsVsQqq, 2),
    Rs60VsQqqPct: round(rs60VsQqq, 2),
    PreRallyLow: round(pb.PreRallyLow, 2),
    PriorRallyPct: pb.PriorRallyPct,
    PeakHigh: round(pb.PeakHigh, 2),
    PeakDate: pb.PeakDate,
    TroughLow: round(pb.TroughLow, 2),
    PullbackBars: pb.PullbackBars,
    PullbackDepthPct: pb.PullbackDepthPct,
    TestedEma: pb.TestedEma,
    ContractionRatio: pb.ContractionRatio,
    ConsolidationHigh: round(pb.ConsolidationHigh, 2),
    ConsolidationLow: round(pb.ConsolidationLow, 2),
    BreakoutLevel: round(pb.BreakoutLevel, 2),
    DistToBoxHighPct: pb.DistToBoxHighPct,
    TrendlinePrice: round(pb.TrendlinePriceToday, 2),
    DistToTrendlinePct: pb.DistToTrendlinePct,
    IsBreakoutToday: pb.IsBreakoutToday,
    IsRecentBreakout: pb.IsRecentBreakout,
    IsNearBreakout: pb.IsNearBreakout,
    PullbackVolRatio: pb.PullbackVolRatio,
    EntryPrice: round(entryPrice, 2),
    TightStop: round(tightStop, 2),
    TightRiskPct: round(tightRiskPct, 2),
    StdStop: round(stdStop, 2),
    LodStop: round(lodStop, 2),
    PrevDayLowStop: round(prevLowStop, 2),
    StopToAdrRatio: round(stopToAdrRatio, 2),
    StopWithinAdr: Boolean(stopWithinAdr),
    RiskPct: round(riskPct, 2),
    Tp1Price: round(tp1, 2),
    Tp1GainPct: round(tp1GainPct, 2),
    Tp2Price: round(tp2, 2),
    RrTp1: round(rrTp1, 2),
    StopWarning: stopWarning,
    RegimeNote: regimeNote,
    ScoreTrend: pTrend,
    ScorePattern: pPattern,
    ScoreVolume: pVolume,
    ScoreLiquidity: pLiquidity,
    ScoreRisk: pRisk,
    PeRatio: optNum(candidate.PeRatio),
    EpsTtm: optNum(candidate.EpsTtm),
    EpsGrowthYoY: optNum(candidate.EpsGrowthYoY),
    RevenueGrowthYoY: optNum(candidate.RevenueGrowthYoY),
    RoePct: optNum(candidate.RoePct),
    PriceToBook: optNum(candidate.PriceToBook),
    PriceToSales: optNum(candidate.PriceToSales),
    DebtToEquity: optNum(candidate.DebtToEquity),
    PerfWeek: optNum(candidate.PerfWeek),
    PerfMonth: optNum(candidate.PerfMonth),
    Perf3Month: optNum(candidate.Perf3Month),
    NextEarningsDate: candidate.NextEarningsDate ? String(candidate.NextEarningsDate) : '',
    DaysToEarnings: candidate.DaysToEarnings !== null && candidate.DaysToEarnings !== undefined ? Number(candidate.DaysToEarnings) : null,
    TradingViewUrl: `https://www.tradingview.com/chart/?symbol=${exchange}:${candidate.Symbol}`
  };
}

export function convertToChartPayload(symbol, bars, maxBars = 90) {
  const n = bars.length;
  if (n === 0) return null;

  const closes = bars.map((b) => Number(b.Close));
  const volumes = bars.map((b) => Number(b.Volume));
  const ema8Arr = getEMA(closes, 8);
  const ema21Arr = getEMA(closes, 21);
  const ema50Arr = getEMA(closes, 50);
  const volMa20Arr = getSMA(volumes, 20);

  const startIdx = Math.max(0, n - maxBars);
  const outBars = [];
  const outE8 = [];
  const outE21 = [];
  const outE50 = [];
  const outVma = [];

  for (let i = startIdx; i < n; i++) {
    const b = bars[i];
    outBars.push({ d: String(b.Date), o: round(b.Open, 2), h: round(b.High, 2), l: round(b.Low, 2), c: round(b.Close, 2), v: Math.round(Number(b.Volume)) });
    outE8.push(Number.isFinite(ema8Arr[i]) ? round(ema8Arr[i], 2) : null);
    outE21.push(Number.isFinite(ema21Arr[i]) ? round(ema21Arr[i], 2) : null);
    outE50.push(Number.isFinite(ema50Arr[i]) ? round(ema50Arr[i], 2) : null);
    outVma.push(Number.isFinite(volMa20Arr[i]) ? Math.round(volMa20Arr[i]) : null);
  }
  return { symbol: String(symbol).toUpperCase(), bars: outBars, ema8: outE8, ema21: outE21, ema50: outE50, volMa20: outVma };
}
