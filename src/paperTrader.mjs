// ==============================================================================
// Cuma Çevik Swing Trade — $1,000 Sanal Portföy (8/8 Swing'e Hazır Motoru)
// Disiplin: Sadece 8/8 kuralı geçen hisselerde GİRİŞ TETİĞİ + STOP + R:R onayı
// Çıkışlar: Stop Loss -> TP1 (%25 sat + Başa Baş Stop) -> TP2 (%25 sat + EMA 21)
//           -> Gün Sonu Kapanışta EMA 8 (TP2 sonrası) / EMA 21 iz süren çıkış
// ==============================================================================

import { round } from './indicators.mjs';

export function newPortfolio(initialCash = 1000.0, maxPositions = 5) {
  const nowIso = new Date().toISOString();
  return {
    Version: '2.0',
    CreatedAt: nowIso,
    LastUpdatedAt: nowIso,
    LastRunDate: '',
    InitialCash: round(initialCash, 2),
    MaxPositions: maxPositions,
    Cash: round(initialCash, 2),
    OpenMarketValue: 0,
    TotalEquity: round(initialCash, 2),
    TotalPnlUsd: 0,
    TotalPnlPct: 0,
    RealizedPnlUsd: 0,
    UnrealizedPnlUsd: 0,
    DailyChangeUsd: 0,
    DailyChangePct: 0,
    WinRatePct: 0,
    AvgR: 0,
    MarketRegime: 'UNKNOWN',
    MarketNote: 'İlk canlı tarama bekleniyor.',
    LiveSession: null,
    OpenPositions: [],
    PendingEntries: [],
    ClosedTrades: [],
    DailyHistory: [],
    LastEvents: []
  };
}

function calcR(entryPrice, exitPrice, initialStop) {
  const risk = Number(entryPrice) - Number(initialStop);
  if (risk <= 0.005) return 0;
  return round((Number(exitPrice) - Number(entryPrice)) / risk, 2);
}

export function stepPaperPortfolio({
  portfolio,
  scanData,
  priceMap = {},
  liveQuotes = {},
  intraday15mMap = {},
  sessionElapsedFraction = 1.0,
  liveSession = null,
  runDate = '',
  mode = 'report' // 'premarket' | 'tick' | 'eod' | 'report' | 'premarket_and_report' | 'reset_and_run' | 'demo'
}) {
  const today = runDate || new Date().toISOString().slice(0, 10);
  const initialCash = Number(portfolio.InitialCash || 1000);
  const maxPositions = Number(portfolio.MaxPositions || 5);
  let cash = Number(portfolio.Cash ?? initialCash);
  let realizedPnl = Number(portfolio.RealizedPnlUsd || 0);

  const closedTrades = Array.isArray(portfolio.ClosedTrades) ? [...portfolio.ClosedTrades] : [];
  const history = Array.isArray(portfolio.DailyHistory) ? [...portfolio.DailyHistory] : [];
  const surviving = [];
  const todayEvents = [];
  const stoppedToday = new Set();

  // ============================================================================
  // FAZ 1: Açık Pozisyonları Yönet (Stop / TP1 / TP2 / EOD EMA Çıkışı)
  // ============================================================================
  for (const orig of portfolio.OpenPositions || []) {
    if (!orig || !orig.Symbol) continue;
    const pos = {
      Symbol: String(orig.Symbol).toUpperCase(),
      Description: String(orig.Description || orig.Symbol),
      Exchange: String(orig.Exchange || 'NASDAQ'),
      EntryDate: String(orig.EntryDate || today),
      EntryBarDate: String(orig.EntryBarDate || orig.EntryDate || today),
      EntryScore: Number(orig.EntryScore || 0),
      EntryGrade: String(orig.EntryGrade || '-'),
      EntrySetup: String(orig.EntrySetup || '-'),
      EntryPrice: Number(orig.EntryPrice || 0),
      InitialShares: Number(orig.InitialShares || 0),
      RemainingShares: Number(orig.RemainingShares || 0),
      InitialCost: Number(orig.InitialCost || 0),
      RemainingCost: Number(orig.RemainingCost || 0),
      InitialStop: Number(orig.InitialStop || 0),
      CurrentStop: Number(orig.CurrentStop || 0),
      StopReason: String(orig.StopReason || 'Başlangıç Stop (Standart)'),
      Tp1Price: Number(orig.Tp1Price || 0),
      Tp2Price: Number(orig.Tp2Price || 0),
      Tp1Hit: Boolean(orig.Tp1Hit),
      Tp2Hit: Boolean(orig.Tp2Hit),
      LastPrice: Number(orig.LastPrice || orig.EntryPrice || 0),
      SessionTag: String(orig.SessionTag || 'KAPANIŞ'),
      LastBarDate: String(orig.LastBarDate || today),
      MarketValue: Number(orig.MarketValue || 0),
      UnrealizedPnlUsd: Number(orig.UnrealizedPnlUsd || 0),
      UnrealizedPnlPct: Number(orig.UnrealizedPnlPct || 0),
      CurrentR: Number(orig.CurrentR || 0),
      RiskUsd: Number(orig.RiskUsd || round(Math.max(0, (Number(orig.EntryPrice || 0) - Number(orig.InitialStop || 0)) * Number(orig.InitialShares || 0)), 2))
    };

    const bar = priceMap[pos.Symbol];
    const lq = liveQuotes[pos.Symbol];

    if (!bar && !lq) {
      pos.MarketValue = round(pos.RemainingShares * pos.LastPrice, 2);
      pos.UnrealizedPnlUsd = round(pos.MarketValue - pos.RemainingCost, 2);
      pos.UnrealizedPnlPct = pos.RemainingCost > 0 ? round((pos.UnrealizedPnlUsd / pos.RemainingCost) * 100, 2) : 0;
      pos.CurrentR = calcR(pos.EntryPrice, pos.LastPrice, pos.InitialStop);
      surviving.push(pos);
      continue;
    }

    const bDate = bar?.Date || today;
    const bOpen = Number(bar?.Open ?? lq?.RegularPrice ?? pos.LastPrice);
    const bClose = Number(bar?.Close ?? lq?.LivePrice ?? pos.LastPrice);
    const livePx = Number(lq?.LivePrice ?? bClose);
    const bHigh = Math.max(Number(bar?.High ?? livePx), Number(lq?.EffectiveHigh ?? livePx), livePx);
    const bLowRaw = Number(bar?.Low ?? livePx);
    const lqLow = Number(lq?.EffectiveLow ?? livePx);
    const bLow = lqLow > 0 ? Math.min(bLowRaw > 0 ? bLowRaw : lqLow, lqLow, livePx) : Math.min(bLowRaw, livePx);
    const bEma8 = Number(bar?.Ema8 || 0);
    const bEma21 = Number(bar?.Ema21 || 0);

    if (lq?.SessionTag) pos.SessionTag = String(lq.SessionTag);
    else if (bar?.SessionTag) pos.SessionTag = String(bar.SessionTag);

    // Aynı barda alınan pozisyonda (rapor/EOD geçmiş bar dibine bakıp) erken stop yapma;
    // sadece gün içi canlı fiyat stopu aşağı kırdıysa tick modunda çık.
    const isSameEntryBar = bDate === pos.EntryBarDate;
    if (isSameEntryBar && mode !== 'tick') {
      pos.LastPrice = round(livePx, 2);
      pos.LastBarDate = bDate;
      pos.MarketValue = round(pos.RemainingShares * livePx, 2);
      pos.UnrealizedPnlUsd = round(pos.MarketValue - pos.RemainingCost, 2);
      pos.UnrealizedPnlPct = pos.RemainingCost > 0 ? round((pos.UnrealizedPnlUsd / pos.RemainingCost) * 100, 2) : 0;
      pos.CurrentR = calcR(pos.EntryPrice, livePx, pos.InitialStop);
      surviving.push(pos);
      continue;
    }

    let closedFully = false;
    const checkStop = isSameEntryBar ? livePx <= pos.CurrentStop : (bLow <= pos.CurrentStop || livePx <= pos.CurrentStop);

    // 1) Stop Loss / Başa Baş Stop
    if (checkStop) {
      const rawExit = (!isSameEntryBar && bOpen > 0 && bOpen < pos.CurrentStop) ? bOpen : pos.CurrentStop;
      const exitPx = round(rawExit, 2);
      const proceeds = round(pos.RemainingShares * exitPx, 2);
      const pnl = round(proceeds - pos.RemainingCost, 2);
      const pnlPct = pos.RemainingCost > 0 ? round((pnl / pos.RemainingCost) * 100, 2) : 0;
      const rMult = calcR(pos.EntryPrice, exitPx, pos.InitialStop);

      const action = pos.Tp1Hit && Math.abs(pos.CurrentStop - pos.EntryPrice) < 0.02
        ? 'BREAKEVEN_STOP'
        : (pos.Tp2Hit ? 'TRAIL_STOP' : 'STOP_LOSS');
      const reason = action === 'BREAKEVEN_STOP'
        ? `Başa baş stop tetiklendi ($${exitPx.toFixed(2)})`
        : action === 'TRAIL_STOP'
          ? `EMA 21 iz süren stop tetiklendi ($${exitPx.toFixed(2)})`
          : `Stop loss tetiklendi ($${exitPx.toFixed(2)})`;

      cash += proceeds;
      realizedPnl += pnl;
      stoppedToday.add(pos.Symbol);

      const evt = {
        Date: today,
        Symbol: pos.Symbol,
        Action: action,
        Shares: round(pos.RemainingShares, 4),
        Price: exitPx,
        Value: proceeds,
        PnlUsd: pnl,
        PnlPct: pnlPct,
        RMultiple: rMult,
        Reason: reason
      };
      closedTrades.push(evt);
      todayEvents.push(evt);
      closedFully = true;
    }

    // 2) TP1 (%25 sat + stopu başa başa çek)
    const checkTp1 = isSameEntryBar ? livePx >= pos.Tp1Price : (bHigh >= pos.Tp1Price || livePx >= pos.Tp1Price);
    if (!closedFully && !pos.Tp1Hit && checkTp1) {
      const sellShares = round(Math.min(pos.RemainingShares, pos.InitialShares * 0.25), 4);
      if (sellShares > 0) {
        const tp1Exec = round((!isSameEntryBar && bOpen > pos.Tp1Price) ? bOpen : pos.Tp1Price, 2);
        const proceeds = round(sellShares * tp1Exec, 2);
        const costSlice = pos.RemainingShares > 0 ? round(pos.RemainingCost * (sellShares / pos.RemainingShares), 2) : 0;
        const pnl = round(proceeds - costSlice, 2);
        const pnlPct = costSlice > 0 ? round((pnl / costSlice) * 100, 2) : 0;
        const rMult = calcR(pos.EntryPrice, tp1Exec, pos.InitialStop);

        cash += proceeds;
        realizedPnl += pnl;
        pos.RemainingShares = round(pos.RemainingShares - sellShares, 4);
        pos.RemainingCost = round(Math.max(0, pos.RemainingCost - costSlice), 2);
        pos.Tp1Hit = true;
        pos.CurrentStop = pos.EntryPrice;
        pos.StopReason = 'Başa Baş (TP1 sonrası)';

        const evt = {
          Date: today,
          Symbol: pos.Symbol,
          Action: 'TP1_PARTIAL_25',
          Shares: sellShares,
          Price: tp1Exec,
          Value: proceeds,
          PnlUsd: pnl,
          PnlPct: pnlPct,
          RMultiple: rMult,
          Reason: `TP1 ulaşıldı: %25 satıldı, stop başa başa ($${pos.EntryPrice.toFixed(2)}) çekildi`
        };
        closedTrades.push(evt);
        todayEvents.push(evt);
        if (pos.RemainingShares <= 0.0001) closedFully = true;
      }
    }

    // 3) TP2 (%25 daha sat + stopu EMA 21'e yükselt)
    const checkTp2 = isSameEntryBar ? livePx >= pos.Tp2Price : (bHigh >= pos.Tp2Price || livePx >= pos.Tp2Price);
    if (!closedFully && pos.Tp1Hit && !pos.Tp2Hit && checkTp2) {
      const sellShares = round(Math.min(pos.RemainingShares, pos.InitialShares * 0.25), 4);
      if (sellShares > 0) {
        const tp2Exec = round((!isSameEntryBar && bOpen > pos.Tp2Price) ? bOpen : pos.Tp2Price, 2);
        const proceeds = round(sellShares * tp2Exec, 2);
        const costSlice = pos.RemainingShares > 0 ? round(pos.RemainingCost * (sellShares / pos.RemainingShares), 2) : 0;
        const pnl = round(proceeds - costSlice, 2);
        const pnlPct = costSlice > 0 ? round((pnl / costSlice) * 100, 2) : 0;
        const rMult = calcR(pos.EntryPrice, tp2Exec, pos.InitialStop);

        cash += proceeds;
        realizedPnl += pnl;
        pos.RemainingShares = round(pos.RemainingShares - sellShares, 4);
        pos.RemainingCost = round(Math.max(0, pos.RemainingCost - costSlice), 2);
        pos.Tp2Hit = true;

        let stopNote = '';
        if (bEma21 > pos.CurrentStop) {
          pos.CurrentStop = round(bEma21, 2);
          pos.StopReason = 'EMA 21 İz Süren Stop';
          stopNote = `, stop EMA 21 ($${pos.CurrentStop.toFixed(2)}) yükseltildi`;
        }

        const evt = {
          Date: today,
          Symbol: pos.Symbol,
          Action: 'TP2_PARTIAL_25',
          Shares: sellShares,
          Price: tp2Exec,
          Value: proceeds,
          PnlUsd: pnl,
          PnlPct: pnlPct,
          RMultiple: rMult,
          Reason: `TP2 ulaşıldı: %25 satıldı${stopNote}`
        };
        closedTrades.push(evt);
        todayEvents.push(evt);
        if (pos.RemainingShares <= 0.0001) closedFully = true;
      }
    }

    // 4) Gün Sonu (EOD / Report) EMA 8 / EMA 21 Kapanış Çıkışı
    if (!closedFully && !isSameEntryBar && (mode === 'eod' || mode === 'report' || mode === 'premarket_and_report' || mode === 'reset_and_run' || mode === 'demo')) {
      if (pos.Tp2Hit && bEma8 > 0 && bClose < bEma8) {
        const exitPx = round(bClose, 2);
        const proceeds = round(pos.RemainingShares * exitPx, 2);
        const pnl = round(proceeds - pos.RemainingCost, 2);
        const pnlPct = pos.RemainingCost > 0 ? round((pnl / pos.RemainingCost) * 100, 2) : 0;
        const rMult = calcR(pos.EntryPrice, exitPx, pos.InitialStop);
        cash += proceeds;
        realizedPnl += pnl;
        const evt = {
          Date: today,
          Symbol: pos.Symbol,
          Action: 'TRAIL_EMA8_EXIT',
          Shares: round(pos.RemainingShares, 4),
          Price: exitPx,
          Value: proceeds,
          PnlUsd: pnl,
          PnlPct: pnlPct,
          RMultiple: rMult,
          Reason: `TP2 sonrası fiyat EMA 8 ($${bEma8.toFixed(2)}) altında kapattı`
        };
        closedTrades.push(evt);
        todayEvents.push(evt);
        closedFully = true;
      } else if (!pos.Tp2Hit && bEma21 > 0 && bClose < bEma21) {
        const exitPx = round(bClose, 2);
        const proceeds = round(pos.RemainingShares * exitPx, 2);
        const pnl = round(proceeds - pos.RemainingCost, 2);
        const pnlPct = pos.RemainingCost > 0 ? round((pnl / pos.RemainingCost) * 100, 2) : 0;
        const rMult = calcR(pos.EntryPrice, exitPx, pos.InitialStop);
        cash += proceeds;
        realizedPnl += pnl;
        const evt = {
          Date: today,
          Symbol: pos.Symbol,
          Action: 'TRAIL_EMA21_EXIT',
          Shares: round(pos.RemainingShares, 4),
          Price: exitPx,
          Value: proceeds,
          PnlUsd: pnl,
          PnlPct: pnlPct,
          RMultiple: rMult,
          Reason: `Fiyat EMA 21 ($${bEma21.toFixed(2)}) altında kapattı`
        };
        closedTrades.push(evt);
        todayEvents.push(evt);
        closedFully = true;
      }
    }

    if (!closedFully) {
      pos.LastPrice = round(livePx, 2);
      pos.LastBarDate = bDate;
      pos.MarketValue = round(pos.RemainingShares * livePx, 2);
      pos.UnrealizedPnlUsd = round(pos.MarketValue - pos.RemainingCost, 2);
      pos.UnrealizedPnlPct = pos.RemainingCost > 0 ? round((pos.UnrealizedPnlUsd / pos.RemainingCost) * 100, 2) : 0;
      pos.CurrentR = calcR(pos.EntryPrice, livePx, pos.InitialStop);
      surviving.push(pos);
    }
  }

  // ============================================================================
  // FAZ 2: 8/8 SWING'E HAZIR Listesini Sıkışma Kırılımı + LOD Stop ≤ 1× ADR ile Değerlendir
  // 1) Kırılım Yoksa İşlem Yok (sadece sıkışma üstü kırılım)
  // 2) Stop = giriş anına kadar oluşan günün en düşük fiyatı (LOD)
  // 3) (Giriş - LOD) / Giriş > ADR14% ise işlemi PAS GEÇ
  // 4) QQQ + SPY kademeli piyasa rejimi + bilanço (<=7g) + 15dk mum + RVOL
  // 5) Sabit %1 risk bazlı pozisyon boyutu (maks %25 tavan × rejim katsayısı)
  // ============================================================================
  const qqqStatus = String(scanData?.MarketRegime?.QQQ?.Status || 'UNKNOWN');
  const spyStatus = String(scanData?.MarketRegime?.SPY?.Status || 'UNKNOWN');
  let allowNewBuys = true;
  let sizeFactor = 1.0;
  let effectiveMaxPositions = maxPositions;
  let marketNote = 'QQQ tam yükseliş hizasında (EMA8>21>50) — %1.0 sabit risk (maks %25 slot, 5 pozisyon).';

  if (qqqStatus === 'BEARISH') {
    allowNewBuys = false;
    sizeFactor = 0.0;
    effectiveMaxPositions = 0;
    marketNote = 'QQQ düşüş trendinde — nakit korunuyor, yeni long pozisyon açılmaz.';
  } else if (qqqStatus === 'CHOPPY') {
    allowNewBuys = true;
    sizeFactor = 0.5;
    effectiveMaxPositions = Math.min(maxPositions, 2);
    marketNote = 'QQQ yatay/testere piyasada — %50 risk boyutu (%0.5 risk, maks 2 pozisyon).';
  } else if (qqqStatus !== 'BULLISH_STRONG' || spyStatus === 'BEARISH') {
    allowNewBuys = true;
    sizeFactor = 0.5;
    effectiveMaxPositions = Math.min(maxPositions, 3);
    marketNote = 'Geçiş rejimi (QQQ tam EMA8>21>50 değil veya SPY zayıf) — %50 risk boyutu (%0.5 risk, maks 3 pozisyon, nakit tamponu korunur).';
  }

  const openSymSet = new Set(surviving.map((p) => p.Symbol));
  const currentOpenVal = surviving.reduce((acc, p) => acc + p.MarketValue, 0);
  const equityForSizing = cash + currentOpenVal;
  const riskBudgetUsd = round(equityForSizing * 0.01 * sizeFactor, 2);
  const maxSlotCapUsd = round(equityForSizing * 0.25 * sizeFactor, 2);
  const elapsedFrac = Math.max(0.08, Math.min(1.0, Number(sessionElapsedFraction || 1.0)));

  // Sadece 8/8 SWING'E HAZIR hisseler (puan -> RVOL sırası)
  const readyCandidates = (scanData?.Results || [])
    .filter((r) => r && r.SwingReady === true)
    .sort((a, b) => (Number(b.TotalScore) - Number(a.TotalScore)) || (Number(b.RelVol20) - Number(a.RelVol20)));

  const pendingEntries = [];

  for (const cand of readyCandidates) {
    const sym = String(cand.Symbol).toUpperCase();
    const lq = liveQuotes[sym];
    const bar15m = intraday15mMap[sym] || null;
    const livePx = Number(lq?.LivePrice || cand.Close || 0);
    const breakoutLevel = round(Number(cand.ConsolidationHigh || cand.EntryPrice || cand.Close || 0), 2);
    const entryTrigger = breakoutLevel;
    const adr14Pct = Number(cand.Adr14Pct || 0);
    const refPxForLod = livePx > 0 ? livePx : entryTrigger;
    const lodCandidates = [];
    if (Number(bar15m?.todayLod) > 0 && Number(bar15m.todayLod) < refPxForLod) lodCandidates.push(Number(bar15m.todayLod));
    if (Number(lq?.EffectiveLow) > 0 && Number(lq.EffectiveLow) < refPxForLod) lodCandidates.push(Number(lq.EffectiveLow));
    const liveLodStop = round(
      lodCandidates.length > 0 ? Math.min(...lodCandidates) : Number(cand.LodStop || cand.StdStop || 0),
      2
    );
    const liveRiskPct = refPxForLod > 0 && liveLodStop > 0 && liveLodStop < refPxForLod
      ? round(((refPxForLod - liveLodStop) / refPxForLod) * 100, 2)
      : Number(cand.RiskPct || 0);
    const liveStopToAdr = adr14Pct > 0 && liveRiskPct > 0 ? round(liveRiskPct / adr14Pct, 2) : 99;
    const tp1 = round(Math.max(Number(cand.Tp1Price || 0), entryTrigger * 1.055), 2);
    const tp2 = round(Math.max(Number(cand.Tp2Price || 0), tp1 * 1.065), 2);
    const rrTp1 = refPxForLod > liveLodStop && liveLodStop > 0
      ? round((tp1 - refPxForLod) / (refPxForLod - liveLodStop), 2)
      : Number(cand.RrTp1 || 0);
    const setupTag = String(cand.SetupTag || 'KIRILIM YOK');
    const distToEntryPct = entryTrigger > 0 ? round(((livePx - entryTrigger) / entryTrigger) * 100, 2) : 0;

    // Seans saatine göre zaman-düzeltmeli tahmini günlük hacim & RVOL
    const dayVol = Number(lq?.Volume) > 0 ? Number(lq.Volume) : Number(cand.Volume || 0);
    const projVol = dayVol / elapsedFrac;
    const volMa20 = Number(cand.VolMa20 || cand.AvgVol10 || 0);
    const projRvol = volMa20 > 0 ? round(projVol / volMa20, 2) : Number(cand.RelVol20 || 0);
    const prevDayVol = Number(cand.PrevDayVolume || 0);
    const volConfirmed = projRvol >= 1.0 && (prevDayVol <= 0 ? Boolean(cand.VolHigherThanPrev) : projVol > prevDayVol);
    const daysToEarn = cand.DaysToEarnings !== null && cand.DaysToEarnings !== undefined ? Number(cand.DaysToEarnings) : null;
    const earningsRisk = daysToEarn !== null && daysToEarn >= 0 && daysToEarn <= 7;
    const closed15mPx = bar15m && Number(bar15m.close) > 0 ? round(Number(bar15m.close), 2) : null;
    const confirmed15m = closed15mPx === null ? true : closed15mPx >= breakoutLevel;

    if (openSymSet.has(sym)) {
      pendingEntries.push({
        Symbol: sym,
        Description: String(cand.Description || sym),
        Exchange: String(cand.Exchange || 'NASDAQ'),
        TotalScore: Number(cand.TotalScore || 0),
        Grade: String(cand.Grade || '-'),
        SetupTag: setupTag,
        CurrentPrice: round(livePx, 2),
        Closed15m: closed15mPx,
        EntryPrice: entryTrigger,
        ConsolidationHigh: breakoutLevel,
        DistToEntryPct: distToEntryPct,
        StdStop: liveLodStop,
        LodStop: liveLodStop,
        Adr14Pct: round(adr14Pct, 2),
        StopToAdrRatio: liveStopToAdr,
        RiskPct: liveRiskPct,
        Tp1Price: tp1,
        Tp2Price: tp2,
        RrTp1: rrTp1,
        ProjRvol20: projRvol,
        NextEarningsDate: String(cand.NextEarningsDate || ''),
        DaysToEarnings: daysToEarn,
        PlannedBudgetUsd: 0,
        TriggerStatus: 'POZİSYON AÇIK',
        StatusNote: 'Portföyde aktif pozisyon olarak takip ediliyor.',
        TradingViewUrl: String(cand.TradingViewUrl || `https://www.tradingview.com/chart/?symbol=${sym}`)
      });
      continue;
    }

    let priceTriggered = false;
    let status = 'TETİK BEKLİYOR';
    let note = '';

    if (earningsRisk) {
      status = 'BİLANÇO RİSKİ';
      note = `Yaklaşan bilanço (${cand.NextEarningsDate || `${daysToEarn} gün`}): gap riskine karşı giriş engellendi.`;
    } else if (setupTag !== 'KIRILIM' && setupTag !== 'ALARM / KIRILIMA YAKIN') {
      status = 'KIRILIM YOK (İŞLEM YOK)';
      note = `Hisse sıkışma bölgesi kırılımı üretmedi (${setupTag}). Kırılım gelmeden işlem açılmaz.`;
    } else if (livePx <= breakoutLevel) {
      status = 'TETİK BEKLİYOR';
      note = `Fiyat sıkışma üst sınırı ($${breakoutLevel.toFixed(2)}) üzerinde değil (%${Math.abs(distToEntryPct).toFixed(2)} kaldı). Kırılım gelmezse işlem yok.`;
    } else if (livePx > breakoutLevel * 1.03) {
      status = 'UZAMIŞ (KOVALAMA)';
      note = `Fiyat sıkışma üstünün +%${distToEntryPct.toFixed(1)} üzerinde (>%3 kovalanmıyor).`;
    } else if (!confirmed15m) {
      status = '15DK MUM BEKLİYOR';
      note = `Canlı $${livePx.toFixed(2)} > $${breakoutLevel.toFixed(2)}, ancak son kapanan 15dk mum ($${closed15mPx.toFixed(2)}) sıkışma üstü altında.`;
    } else {
      priceTriggered = true;
    }

    if (priceTriggered && !volConfirmed) {
      status = 'HACİM ONAYI BEKLİYOR';
      const prevM = prevDayVol > 0 ? `${(prevDayVol / 1e6).toFixed(2)}M` : '-';
      note = `Sıkışma kırıldı fakat tahmini RVOL ${projRvol.toFixed(2)}x < 1.0x veya tahmini hacim (${(projVol / 1e6).toFixed(2)}M) <= dün (${prevM}).`;
      priceTriggered = false;
    }

    let plannedCost = 0;
    if (priceTriggered) {
      const execPx = round(livePx, 2);
      const execLodCands = [];
      if (Number(bar15m?.todayLod) > 0 && Number(bar15m.todayLod) < execPx) execLodCands.push(Number(bar15m.todayLod));
      if (Number(lq?.EffectiveLow) > 0 && Number(lq.EffectiveLow) < execPx) execLodCands.push(Number(lq.EffectiveLow));
      const execLodStop = round(
        execLodCands.length > 0 ? Math.min(...execLodCands) : Number(cand.LodStop || cand.StdStop || 0),
        2
      );
      const riskPerShare = execPx - execLodStop;
      const effRiskPct = execPx > 0 && riskPerShare > 0 ? round((riskPerShare / execPx) * 100, 2) : 0;
      const effStopToAdr = adr14Pct > 0 && effRiskPct > 0 ? round(effRiskPct / adr14Pct, 2) : 99;
      const rawCostByRisk = riskPerShare > 0.005 ? (riskBudgetUsd / riskPerShare) * execPx : 0;
      plannedCost = round(Math.min(cash, maxSlotCapUsd, rawCostByRisk), 2);

      if (execLodStop <= 0 || execLodStop >= execPx || adr14Pct <= 0 || effRiskPct > adr14Pct) {
        status = 'STOP > 1x ADR (PAS)';
        note = `Giriş $${execPx.toFixed(2)} – günün dibi (LOD) $${execLodStop.toFixed(2)} mesafesi %${effRiskPct.toFixed(2)} > ADR14 %${adr14Pct.toFixed(2)} (${effStopToAdr.toFixed(2)}× ADR). İşlem pas geçildi.`;
      } else if (rrTp1 < 1.0) {
        status = 'STOP/RR UYGUN DEĞİL';
        note = `LOD stop ile R:R (${rrTp1.toFixed(2)}) < 1.0.`;
      } else if (!allowNewBuys) {
        status = 'REJİM ENGELİ';
        note = 'QQQ düşüş trendinde olduğu için alım yapılmadı.';
      } else if (stoppedToday.has(sym)) {
        status = 'BUGÜN STOPLANDI';
        note = 'Aynı gün stop olan hissede yeniden giriş yapılmaz.';
      } else if (surviving.length >= effectiveMaxPositions) {
        status = 'SLOT DOLU';
        note = `Aktif rejim için maksimum ${effectiveMaxPositions} pozisyon limiti dolu.`;
      } else if (cash < 20 || plannedCost < 20) {
        status = 'NAKİT YETERSİZ';
        note = `Kalan nakit ($${cash.toFixed(2)}) sabit risk boyutu için yetersiz.`;
      } else {
        let shares = round(plannedCost / execPx, 4);
        let cost = round(shares * execPx, 2);
        if (cost > cash) {
          shares = Math.floor((cash / execPx) * 10000) / 10000;
          cost = round(shares * execPx, 2);
        }
        if (shares > 0 && cost > 0) {
          const actualRiskUsd = round(shares * riskPerShare, 2);
          cash = round(Math.max(0, cash - cost), 2);
          const effTp1 = round(Math.max(tp1, execPx * 1.055), 2);
          const effTp2 = round(Math.max(tp2, effTp1 * 1.065), 2);
          surviving.push({
            Symbol: sym,
            Description: String(cand.Description || sym),
            Exchange: String(cand.Exchange || 'NASDAQ'),
            EntryDate: today,
            EntryBarDate: String(cand.Date || today),
            EntryScore: Number(cand.TotalScore || 0),
            EntryGrade: String(cand.Grade || '-'),
            EntrySetup: setupTag,
            EntryPrice: execPx,
            ConsolidationHigh: breakoutLevel,
            InitialShares: shares,
            RemainingShares: shares,
            InitialCost: cost,
            RemainingCost: cost,
            InitialStop: execLodStop,
            CurrentStop: execLodStop,
            StopReason: 'Günün Dibi (LOD ≤ 1× ADR)',
            StopToAdrRatio: effStopToAdr,
            Adr14Pct: round(adr14Pct, 2),
            Tp1Price: effTp1,
            Tp2Price: effTp2,
            Tp1Hit: false,
            Tp2Hit: false,
            LastPrice: execPx,
            SessionTag: lq?.SessionTag || 'GİRİŞ',
            LastBarDate: String(cand.Date || today),
            MarketValue: cost,
            UnrealizedPnlUsd: 0,
            UnrealizedPnlPct: 0,
            CurrentR: 0,
            RiskUsd: actualRiskUsd
          });
          openSymSet.add(sym);

          const c15Txt = closed15mPx !== null ? `15dk $${closed15mPx.toFixed(2)}` : '15dk onaylı';
          const buyEvt = {
            Date: today,
            Symbol: sym,
            Action: 'BUY',
            Shares: shares,
            Price: execPx,
            Value: cost,
            PnlUsd: 0,
            PnlPct: 0,
            RMultiple: 0,
            Reason: `8/8 (${cand.TotalScore} ${cand.Grade} · ${setupTag}) · Kutu>$${breakoutLevel.toFixed(2)} · LOD $${execLodStop.toFixed(2)} (${effStopToAdr.toFixed(2)}× ADR) · ${c15Txt} · RVOL ${projRvol.toFixed(2)}x · Risk $${actualRiskUsd.toFixed(2)}`
          };
          closedTrades.push(buyEvt);
          todayEvents.push(buyEvt);
          status = 'POZİSYON AÇILDI';
          note = `${shares} adet @ $${execPx.toFixed(2)} ($${cost.toFixed(2)}, LOD Stop $${execLodStop.toFixed(2)} = ${effStopToAdr.toFixed(2)}× ADR, Risk $${actualRiskUsd.toFixed(2)}, RVOL ${projRvol.toFixed(2)}x).`;
        }
      }
    }

    pendingEntries.push({
      Symbol: sym,
      Description: String(cand.Description || sym),
      Exchange: String(cand.Exchange || 'NASDAQ'),
      TotalScore: Number(cand.TotalScore || 0),
      Grade: String(cand.Grade || '-'),
      SetupTag: setupTag,
      CurrentPrice: round(livePx, 2),
      Closed15m: closed15mPx,
      EntryPrice: entryTrigger,
      ConsolidationHigh: breakoutLevel,
      DistToEntryPct: distToEntryPct,
      StdStop: liveLodStop,
      LodStop: liveLodStop,
      Adr14Pct: round(adr14Pct, 2),
      StopToAdrRatio: liveStopToAdr,
      RiskPct: liveRiskPct,
      Tp1Price: tp1,
      Tp2Price: tp2,
      RrTp1: rrTp1,
      ProjRvol20: projRvol,
      NextEarningsDate: String(cand.NextEarningsDate || ''),
      DaysToEarnings: daysToEarn,
      PlannedBudgetUsd: plannedCost || maxSlotCapUsd,
      TriggerStatus: status,
      StatusNote: note,
      TradingViewUrl: String(cand.TradingViewUrl || `https://www.tradingview.com/chart/?symbol=${sym}`)
    });
  }

  // ============================================================================
  // FAZ 3: Portföy Metrikleri ve Günlük Tarihçe Güncellemesi (Idempotent)
  // ============================================================================
  const openMarketValue = round(surviving.reduce((acc, p) => acc + Number(p.MarketValue || 0), 0), 2);
  const unrealizedPnl = round(surviving.reduce((acc, p) => acc + Number(p.UnrealizedPnlUsd || 0), 0), 2);
  cash = round(cash, 2);
  realizedPnl = round(realizedPnl, 2);
  const totalEquity = round(cash + openMarketValue, 2);
  const totalPnlUsd = round(totalEquity - initialCash, 2);
  const totalPnlPct = initialCash > 0 ? round((totalPnlUsd / initialCash) * 100, 2) : 0;

  // Win Rate & Avg R (yalnızca kapanış / kâr alma olaylarından)
  const exits = closedTrades.filter((t) => t.Action !== 'BUY');
  const wins = exits.filter((t) => Number(t.PnlUsd) > 0).length;
  const winRatePct = exits.length > 0 ? round((wins / exits.length) * 100, 1) : 0;
  const avgR = exits.length > 0
    ? round(exits.reduce((acc, t) => acc + Number(t.RMultiple || 0), 0) / exits.length, 2)
    : 0;

  let prevEquity = initialCash;
  for (let i = history.length - 1; i >= 0; i--) {
    if (String(history[i].Date) !== today) {
      prevEquity = Number(history[i].TotalEquity || initialCash);
      break;
    }
  }
  const dailyChangeUsd = round(totalEquity - prevEquity, 2);
  const dailyChangePct = prevEquity > 0 ? round((dailyChangeUsd / prevEquity) * 100, 2) : 0;

  const snap = {
    Date: today,
    Cash: cash,
    Invested: openMarketValue,
    TotalEquity: totalEquity,
    DailyChangeUsd: dailyChangeUsd,
    DailyChangePct: dailyChangePct,
    TotalPnlUsd: totalPnlUsd,
    TotalPnlPct: totalPnlPct,
    OpenCount: surviving.length,
    ReadyCount: readyCandidates.length,
    QqqStatus: qqqStatus
  };

  const existingSnapIdx = history.findIndex((h) => String(h.Date) === today);
  if (existingSnapIdx >= 0) history[existingSnapIdx] = snap;
  else history.push(snap);

  const updatedPortfolio = {
    Version: '2.0',
    CreatedAt: portfolio.CreatedAt || new Date().toISOString(),
    LastUpdatedAt: new Date().toISOString(),
    LastRunDate: today,
    InitialCash: initialCash,
    MaxPositions: maxPositions,
    Cash: cash,
    OpenMarketValue: openMarketValue,
    TotalEquity: totalEquity,
    TotalPnlUsd: totalPnlUsd,
    TotalPnlPct: totalPnlPct,
    RealizedPnlUsd: realizedPnl,
    UnrealizedPnlUsd: unrealizedPnl,
    DailyChangeUsd: dailyChangeUsd,
    DailyChangePct: dailyChangePct,
    WinRatePct: winRatePct,
    AvgR: avgR,
    MarketRegime: qqqStatus,
    MarketNote: marketNote,
    LiveSession: liveSession || portfolio.LiveSession || null,
    OpenPositions: surviving,
    PendingEntries: pendingEntries,
    ClosedTrades: closedTrades,
    DailyHistory: history.slice(-180),
    LastEvents: todayEvents
  };

  return { Portfolio: updatedPortfolio, TodayEvents: todayEvents, MarketNote: marketNote };
}

export function updateWatchlistFromScan(existingWatchlist, scanResults, todayTrStr) {
  const items = [];
  const idxMap = new Map();
  for (const it of existingWatchlist?.items || []) {
    const sym = String(it?.symbol || it?.Symbol || '').trim().toUpperCase();
    if (!sym || idxMap.has(sym)) continue;
    idxMap.set(sym, items.length);
    items.push({
      symbol: sym,
      note: it.note != null ? String(it.note) : '',
      addedAt: it.addedAt || new Date().toISOString(),
      autoAdded: Boolean(it.autoAdded),
      swingReady: Boolean(it.swingReady)
    });
  }

  const autoAddedSymbols = [];
  for (const r of scanResults || []) {
    if (!r?.SwingReady) continue;
    const sym = String(r.Symbol).toUpperCase();
    if (idxMap.has(sym)) {
      items[idxMap.get(sym)].swingReady = true;
    } else {
      items.push({
        symbol: sym,
        note: `Otomatik eklendi (${todayTrStr}): 8/8 SWING'E HAZIR · Puan ${r.TotalScore} ${r.Grade} · ${r.SetupTag}`,
        addedAt: new Date().toISOString(),
        autoAdded: true,
        swingReady: true
      });
      autoAddedSymbols.push(sym);
    }
  }
  return { watchlist: { items }, autoAddedSymbols };
}
