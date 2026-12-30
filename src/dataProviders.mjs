// ==============================================================================
// Cuma Çevik Swing Trade Otomasyonu — Veri Sağlayıcılar (Node.js 22 ESM)
// TradingView America Screener + Yahoo Finance Daily/Intraday + Sentetik Demo
// ==============================================================================

import { round } from './indicators.mjs';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function getEasternParts(date = new Date()) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });
  const parts = {};
  for (const p of dtf.formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    hour,
    minute,
    mins: hour * 60 + minute,
    display: `${parts.year}-${parts.month}-${parts.day} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ET`
  };
}

export function getUSMarketSession(date = new Date()) {
  const et = getEasternParts(date);
  if (et.weekday === 'Sat' || et.weekday === 'Sun') {
    return { Code: 'CLOSED', ShortTag: 'KAPALI', LabelTr: 'Piyasa Kapalı (Hafta Sonu)', EasternTime: et.display };
  }
  if (et.mins >= 240 && et.mins < 570) {
    return { Code: 'PRE_MARKET', ShortTag: 'PRE', LabelTr: 'Piyasa Öncesi (Pre-Market)', EasternTime: et.display };
  }
  if (et.mins >= 570 && et.mins < 960) {
    return { Code: 'REGULAR', ShortTag: 'CANLI', LabelTr: 'Piyasa Açık (Normal Seans)', EasternTime: et.display };
  }
  if (et.mins >= 960 && et.mins < 1200) {
    return { Code: 'POST_MARKET', ShortTag: 'POST', LabelTr: 'Piyasa Sonrası (After-Hours)', EasternTime: et.display };
  }
  return { Code: 'CLOSED', ShortTag: 'KAPALI', LabelTr: 'Piyasa Kapalı (Gece)', EasternTime: et.display };
}

export function getSessionElapsedFraction(date = new Date()) {
  const et = getEasternParts(date);
  if (et.weekday === 'Sat' || et.weekday === 'Sun' || et.mins < 570 || et.mins >= 960) {
    return 1.0;
  }
  return Math.max(0.08, Math.min(1.0, (et.mins - 570) / 390));
}

export async function getYahoo15mConfirmedClose(symbol) {
  const normSym = String(symbol).trim().toUpperCase().replace(/\./g, '-');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(normSym)}?range=2d&interval=15m&includePrePost=false`;
  try {
    const resp = await fetchWithTimeout(
      url,
      { method: 'GET', headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
      10000
    );
    if (!resp.ok) return null;
    const json = await resp.json();
    const res = json?.chart?.result?.[0];
    const ts = res?.timestamp;
    const q = res?.indicators?.quote?.[0];
    if (!Array.isArray(ts) || !q || ts.length === 0) return null;

    // 2 günlük 15dk verideki en güncel NY işlem gününü bul
    let sessionDate = null;
    for (let i = ts.length - 1; i >= 0; i--) {
      const barTs = Number(ts[i]);
      const c = q.close?.[i];
      const l = q.low?.[i];
      if ((c == null || Number(c) <= 0) && (l == null || Number(l) <= 0)) continue;
      sessionDate = getEasternParts(new Date(barTs * 1000)).dateStr;
      break;
    }

    // O güne ait tüm 15dk barlarından gerçek gün içi LOD (günün dibi) ve tepeyi hesapla
    let todayLod = Infinity;
    let todayHigh = -Infinity;
    if (sessionDate) {
      for (let i = 0; i < ts.length; i++) {
        const barTs = Number(ts[i]);
        const dStr = getEasternParts(new Date(barTs * 1000)).dateStr;
        if (dStr !== sessionDate) continue;
        const l = Number(q.low?.[i]);
        const h = Number(q.high?.[i]);
        if (Number.isFinite(l) && l > 0 && l < todayLod) todayLod = l;
        if (Number.isFinite(h) && h > 0 && h > todayHigh) todayHigh = h;
      }
    }
    const cleanLod = Number.isFinite(todayLod) && todayLod > 0 ? round(todayLod, 4) : null;
    const cleanHigh = Number.isFinite(todayHigh) && todayHigh > 0 ? round(todayHigh, 4) : null;

    const nowSec = Math.floor(Date.now() / 1000);
    for (let i = ts.length - 1; i >= 0; i--) {
      const barTs = Number(ts[i]);
      const c = q.close?.[i];
      if (c == null || Number(c) <= 0) continue;
      // Sadece tamamen kapanmış 15dk mum (bar başlangıcı + 900sn <= şimdi)
      if (barTs + 900 <= nowSec) {
        return {
          close: round(Number(c), 4),
          high: round(Number(q.high?.[i] ?? c), 4),
          low: round(Number(q.low?.[i] ?? c), 4),
          volume: Math.round(Number(q.volume?.[i] ?? 0)),
          barTimeUtc: new Date(barTs * 1000).toISOString(),
          todayLod: cleanLod,
          todayHigh: cleanHigh,
          sessionDate
        };
      }
    }
    if (cleanLod !== null) {
      return {
        close: null,
        high: null,
        low: null,
        volume: 0,
        barTimeUtc: null,
        todayLod: cleanLod,
        todayHigh: cleanHigh,
        sessionDate
      };
    }
    return null;
  } catch {
    return null;
  }
}

export const getYahooIntraday15m = getYahoo15mConfirmedClose;

export async function getTradingViewCandidates(config, topN = 100, includeRedDays = false) {
  const minPrice = Number(config.screener.minPrice);
  const minChange = Number(config.screener.minDailyChangePct);
  const minCap = Number(config.screener.minMarketCapUsd);
  const minVol10 = Number(config.screener.minAvgVol10d);
  const minAdr = Number(config.screener.minAdrPct);

  const filters = [
    { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
    { left: 'subtype', operation: 'in_range', right: ['common', 'foreign-issuer', ''] },
    { left: 'exchange', operation: 'in_range', right: ['NASDAQ', 'NYSE', 'AMEX'] },
    { left: 'close', operation: 'egreater', right: minPrice },
    { left: 'market_cap_basic', operation: 'egreater', right: minCap },
    { left: 'average_volume_10d_calc', operation: 'egreater', right: minVol10 },
    { left: 'close', operation: 'greater', right: 'EMA20' },
    { left: 'close', operation: 'greater', right: 'EMA50' },
    { left: 'Volatility.D', operation: 'egreater', right: minAdr }
  ];
  if (!includeRedDays) {
    filters.push({ left: 'change', operation: 'greater', right: minChange });
  }

  const payload = {
    filter: filters,
    options: { lang: 'en' },
    markets: ['america'],
    symbols: { query: { types: [] }, tickers: [] },
    columns: [
      'name', 'description', 'exchange', 'sector', 'close', 'change', 'volume',
      'average_volume_10d_calc', 'relative_volume_10d_calc', 'market_cap_basic',
      'ADR', 'Volatility.D', 'EMA20', 'EMA50',
      'premarket_close', 'premarket_change', 'postmarket_close', 'postmarket_change',
      'industry', 'price_earnings_ttm', 'earnings_per_share_diluted_ttm',
      'earnings_per_share_diluted_yoy_growth_ttm', 'total_revenue_yoy_growth_ttm',
      'return_on_equity', 'price_book_fq', 'debt_to_equity', 'price_sales_ratio',
      'Perf.W', 'Perf.1M', 'Perf.3M', 'earnings_release_next_date'
    ],
    sort: { sortBy: 'volume', sortOrder: 'desc' },
    range: [0, topN]
  };

  try {
    const resp = await fetchWithTimeout(
      'https://scanner.tradingview.com/america/scan',
      {
        method: 'POST',
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/json',
          Origin: 'https://www.tradingview.com',
          Referer: 'https://www.tradingview.com/'
        },
        body: JSON.stringify(payload)
      },
      20000
    );
    if (!resp.ok) throw new Error(`TradingView HTTP ${resp.status}`);
    const data = await resp.json();
    const totalCount = Number(data?.totalCount || 0);
    const numOrNull = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
    const items = [];

    for (const row of data?.data || []) {
      const d = row?.d;
      if (!Array.isArray(d) || d.length < 14) continue;
      const sym = String(d[0] || '').trim();
      if (!sym) continue;
      items.push({
        Symbol: sym,
        Description: String(d[1] || sym),
        Exchange: String(d[2] || 'NASDAQ'),
        Sector: d[3] ? String(d[3]) : '-',
        Close: numOrNull(d[4]) ?? 0,
        ChangePct: numOrNull(d[5]) ?? 0,
        Volume: numOrNull(d[6]) ?? 0,
        AvgVol10: numOrNull(d[7]) ?? 0,
        RelVol10: numOrNull(d[8]) ?? 0,
        MarketCap: numOrNull(d[9]) ?? 0,
        TvAdrRaw: numOrNull(d[10]) ?? 0,
        TvVolD: numOrNull(d[11]) ?? 0,
        TvEma20: numOrNull(d[12]) ?? 0,
        TvEma50: numOrNull(d[13]) ?? 0,
        PreClose: numOrNull(d[14]),
        PreChange: numOrNull(d[15]),
        PostClose: numOrNull(d[16]),
        PostChange: numOrNull(d[17]),
        Industry: d[18] ? String(d[18]) : '-',
        PeRatio: numOrNull(d[19]),
        EpsTtm: numOrNull(d[20]),
        EpsGrowthYoY: numOrNull(d[21]),
        RevenueGrowthYoY: numOrNull(d[22]),
        RoePct: numOrNull(d[23]),
        PriceToBook: numOrNull(d[24]),
        DebtToEquity: numOrNull(d[25]),
        PriceToSales: numOrNull(d[26]),
        PerfWeek: numOrNull(d[27]),
        PerfMonth: numOrNull(d[28]),
        Perf3Month: numOrNull(d[29]),
        NextEarningsTs: numOrNull(d[30]),
        NextEarningsDate: numOrNull(d[30]) ? new Date(Number(d[30]) * 1000).toISOString().slice(0, 10) : '',
        DaysToEarnings: numOrNull(d[30]) ? Math.round((Number(d[30]) * 1000 - Date.now()) / 86400000) : null
      });
    }
    return { Source: 'TradingView Live Screener', TotalCount: totalCount, Candidates: items, Error: null };
  } catch (err) {
    const fallback = (config.fallbackTickers || []).map((tk) => ({
      Symbol: String(tk), Description: String(tk), Exchange: 'NASDAQ', Sector: '-', Industry: '-',
      Close: 0, ChangePct: 0, Volume: 0, AvgVol10: 0, RelVol10: 0, MarketCap: 0
    }));
    return {
      Source: 'Fallback Watchlist (config.json)',
      TotalCount: fallback.length,
      Candidates: fallback,
      Error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function getYahooDailyCandles(symbol, range = '6mo', retries = 2) {
  const normSym = String(symbol).trim().toUpperCase().replace(/\./g, '-');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(normSym)}?range=${encodeURIComponent(range)}&interval=1d&includePrePost=false`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetchWithTimeout(
        url,
        { method: 'GET', headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
        15000
      );
      if (resp.status === 429 || resp.status >= 500) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        return [];
      }
      if (!resp.ok) return [];

      const json = await resp.json();
      const res = json?.chart?.result?.[0];
      const timestamps = res?.timestamp;
      if (!Array.isArray(timestamps) || timestamps.length === 0) return [];

      const quote = res.indicators?.quote?.[0] || {};
      const { open = [], high = [], low = [], close = [], volume = [] } = quote;
      const bars = [];
      for (let i = 0; i < timestamps.length; i++) {
        if (open[i] == null || high[i] == null || low[i] == null || close[i] == null) continue;
        const o = Number(open[i]);
        const h = Number(high[i]);
        const l = Number(low[i]);
        const c = Number(close[i]);
        const v = volume[i] != null ? Number(volume[i]) : 0;
        if (c <= 0 || l <= 0 || h < l) continue;
        const dt = new Date(Number(timestamps[i]) * 1000).toISOString().slice(0, 10);
        bars.push({ Date: dt, Open: o, High: h, Low: l, Close: c, Volume: v });
      }
      return bars;
    } catch {
      if (attempt < retries) await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  return [];
}

export async function getYahooLiveQuote(symbol, session = null) {
  const sess = session || getUSMarketSession();
  const normSym = String(symbol).trim().toUpperCase().replace(/\./g, '-');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(normSym)}?range=1d&interval=5m&includePrePost=true`;

  try {
    const resp = await fetchWithTimeout(
      url,
      { method: 'GET', headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
      10000
    );
    if (!resp.ok) return null;
    const json = await resp.json();
    const res = json?.chart?.result?.[0];
    if (!res) return null;

    const meta = res.meta || {};
    const regPx = meta.regularMarketPrice != null ? Number(meta.regularMarketPrice) : 0;
    const prevClose = meta.chartPreviousClose != null ? Number(meta.chartPreviousClose) : regPx;
    const regChgPct = prevClose > 0 ? ((regPx - prevClose) / prevClose) * 100 : 0;

    let lastBarPx = 0;
    let maxHigh = meta.regularMarketDayHigh != null ? Number(meta.regularMarketDayHigh) : regPx;
    let minLow = meta.regularMarketDayLow != null ? Number(meta.regularMarketDayLow) : regPx;
    const vol = meta.regularMarketVolume != null ? Number(meta.regularMarketVolume) : 0;

    const quote = res.indicators?.quote?.[0] || {};
    const closes = quote.close || [];
    const highs = quote.high || [];
    const lows = quote.low || [];
    for (let i = closes.length - 1; i >= 0; i--) {
      if (closes[i] != null && Number(closes[i]) > 0) {
        lastBarPx = Number(closes[i]);
        break;
      }
    }
    for (let i = 0; i < highs.length; i++) {
      if (highs[i] != null && Number(highs[i]) > maxHigh) maxHigh = Number(highs[i]);
      if (lows[i] != null && Number(lows[i]) > 0 && (minLow <= 0 || Number(lows[i]) < minLow)) minLow = Number(lows[i]);
    }

    const livePx = lastBarPx > 0 ? lastBarPx : regPx;
    let extChgPct = null;
    let tag = sess.Code === 'REGULAR' ? 'CANLI' : 'KAPANIŞ';
    if (sess.Code === 'PRE_MARKET' && lastBarPx > 0) {
      tag = 'PRE';
      if (regPx > 0) extChgPct = ((lastBarPx - regPx) / regPx) * 100;
    } else if (sess.Code === 'POST_MARKET' && lastBarPx > 0) {
      tag = 'POST';
      if (regPx > 0) extChgPct = ((lastBarPx - regPx) / regPx) * 100;
    }

    return {
      Symbol: String(symbol).trim().toUpperCase(),
      Exchange: meta.exchangeName ? String(meta.exchangeName) : 'US',
      LivePrice: round(livePx, 4),
      RegularPrice: round(regPx, 4),
      ChangePct: round(regChgPct, 2),
      ExtPrice: lastBarPx > 0 && (tag === 'PRE' || tag === 'POST') ? round(lastBarPx, 4) : null,
      ExtChangePct: extChgPct !== null ? round(extChgPct, 2) : null,
      SessionTag: tag,
      EffectiveHigh: round(maxHigh, 4),
      EffectiveLow: round(minLow, 4),
      Volume: Math.round(vol),
      Source: 'YahooIntraday'
    };
  } catch {
    return null;
  }
}

export function convertFromTvQuoteRow(dataRow, session) {
  if (!Array.isArray(dataRow) || dataRow.length < 15) return null;
  const sym = String(dataRow[0] || '').trim().toUpperCase();
  if (!sym) return null;

  const exch = dataRow[1] ? String(dataRow[1]) : 'US';
  const regClose = dataRow[2] != null ? Number(dataRow[2]) : 0;
  const regChg = dataRow[3] != null ? Number(dataRow[3]) : 0;
  const regHigh = dataRow[4] != null ? Number(dataRow[4]) : regClose;
  const regLow = dataRow[5] != null ? Number(dataRow[5]) : regClose;
  const vol = dataRow[6] != null ? Number(dataRow[6]) : 0;

  const posOrNull = (v) => (v != null && Number(v) > 0 ? Number(v) : null);
  const numOrNull = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

  const preClose = posOrNull(dataRow[7]);
  const preChg = numOrNull(dataRow[8]);
  const preHigh = posOrNull(dataRow[9]);
  const preLow = posOrNull(dataRow[10]);

  const postClose = posOrNull(dataRow[11]);
  const postChg = numOrNull(dataRow[12]);
  const postHigh = posOrNull(dataRow[13]);
  const postLow = posOrNull(dataRow[14]);

  let livePx = regClose;
  let extPx = null;
  let extChg = null;
  let tag = session.Code === 'REGULAR' ? 'CANLI' : 'KAPANIŞ';
  let effHigh = regHigh;
  let effLow = regLow;

  if (session.Code === 'PRE_MARKET' && preClose !== null) {
    livePx = preClose; extPx = preClose; extChg = preChg; tag = 'PRE';
    if (preHigh !== null && preHigh > effHigh) effHigh = preHigh;
    if (preLow !== null && (effLow <= 0 || preLow < effLow)) effLow = preLow;
  } else if ((session.Code === 'POST_MARKET' || session.Code === 'CLOSED') && postClose !== null) {
    livePx = postClose; extPx = postClose; extChg = postChg; tag = 'POST';
    if (postHigh !== null && postHigh > effHigh) effHigh = postHigh;
    if (postLow !== null && (effLow <= 0 || postLow < effLow)) effLow = postLow;
  } else if (session.Code === 'CLOSED' && preClose !== null) {
    livePx = preClose; extPx = preClose; extChg = preChg; tag = 'PRE';
    if (preHigh !== null && preHigh > effHigh) effHigh = preHigh;
    if (preLow !== null && (effLow <= 0 || preLow < effLow)) effLow = preLow;
  }

  if (livePx <= 0) return null;

  return {
    Symbol: sym,
    Exchange: exch,
    LivePrice: round(livePx, 4),
    RegularPrice: round(regClose, 4),
    ChangePct: round(regChg, 2),
    ExtPrice: extPx !== null ? round(extPx, 4) : null,
    ExtChangePct: extChg !== null ? round(extChg, 2) : null,
    SessionTag: tag,
    EffectiveHigh: round(effHigh, 4),
    EffectiveLow: round(effLow, 4),
    Volume: Math.round(vol),
    Source: 'TradingViewLive'
  };
}

export async function getLiveQuotesBatch(symbols, exchangeMap = {}) {
  const session = getUSMarketSession();
  const quotes = {};
  const cleanSyms = [...new Set(
    (symbols || []).map((s) => String(s || '').trim().toUpperCase()).filter((s) => /^[A-Z0-9._-]{1,15}$/.test(s))
  )].slice(0, 60);

  if (cleanSyms.length === 0) return { Session: session, UpdatedAt: new Date().toISOString(), Quotes: quotes };

  const knownDefaults = { QQQ: 'NASDAQ', SPY: 'AMEX', IWM: 'AMEX', DIA: 'AMEX' };
  const knownTickers = [];
  const unknownSyms = [];

  for (const s of cleanSyms) {
    const ex = String(exchangeMap[s] || knownDefaults[s] || '').trim().toUpperCase();
    if (['NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'BATS'].includes(ex)) knownTickers.push(`${ex}:${s}`);
    else unknownSyms.push(s);
  }

  const tvCols = [
    'name', 'exchange', 'close', 'change', 'high', 'low', 'volume',
    'premarket_close', 'premarket_change', 'premarket_high', 'premarket_low',
    'postmarket_close', 'postmarket_change', 'postmarket_high', 'postmarket_low'
  ];
  const tvHeaders = {
    'User-Agent': USER_AGENT,
    'Content-Type': 'application/json',
    Origin: 'https://www.tradingview.com',
    Referer: 'https://www.tradingview.com/'
  };

  if (knownTickers.length > 0) {
    try {
      const r1 = await fetchWithTimeout(
        'https://scanner.tradingview.com/america/scan',
        { method: 'POST', headers: tvHeaders, body: JSON.stringify({ symbols: { tickers: knownTickers }, columns: tvCols }) },
        12000
      );
      if (r1.ok) {
        const d1 = await r1.json();
        for (const row of d1?.data || []) {
          const q = convertFromTvQuoteRow(row?.d, session);
          if (q) quotes[q.Symbol] = q;
        }
      }
    } catch {}
  }

  if (unknownSyms.length > 0) {
    try {
      const r2 = await fetchWithTimeout(
        'https://scanner.tradingview.com/america/scan',
        {
          method: 'POST',
          headers: tvHeaders,
          body: JSON.stringify({
            filter: [
              { left: 'name', operation: 'in_range', right: unknownSyms },
              { left: 'exchange', operation: 'in_range', right: ['NASDAQ', 'NYSE', 'AMEX'] }
            ],
            markets: ['america'],
            columns: tvCols,
            range: [0, Math.max(50, unknownSyms.length * 2)]
          })
        },
        12000
      );
      if (r2.ok) {
        const d2 = await r2.json();
        for (const row of d2?.data || []) {
          const q = convertFromTvQuoteRow(row?.d, session);
          if (q && !quotes[q.Symbol]) quotes[q.Symbol] = q;
        }
      }
    } catch {}
  }

  const missing = cleanSyms.filter((s) => !quotes[s]).slice(0, 12);
  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (s) => {
        const yq = await getYahooLiveQuote(s, session);
        if (yq) quotes[s] = yq;
      })
    );
  }
  return { Session: session, UpdatedAt: new Date().toISOString(), Quotes: quotes };
}

export function newSyntheticBars({ startPrice, closes, highPctAboveClose = null, lowPctBelowClose = null, volumes = null, startDate = '2026-06-01' }) {
  const n = closes.length;
  const bars = [];
  const d = new Date(`${startDate}T00:00:00Z`);
  let prevClose = startPrice;
  for (let i = 0; i < n; i++) {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    const c = round(closes[i], 2);
    const o = round(prevClose, 2);
    const hPct = highPctAboveClose && i < highPctAboveClose.length ? highPctAboveClose[i] : 0.015;
    const lPct = lowPctBelowClose && i < lowPctBelowClose.length ? lowPctBelowClose[i] : 0.015;
    const h = round(Math.max(o, c) * (1 + hPct), 2);
    let l = round(Math.min(o, c) * (1 - lPct), 2);
    if (l <= 0.01) l = 0.01;
    const v = volumes && i < volumes.length ? volumes[i] : 5000000;
    bars.push({ Date: d.toISOString().slice(0, 10), Open: o, High: h, Low: l, Close: c, Volume: v });
    prevClose = c;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return bars;
}

export function getDemoDataset() {
  const buildSeries = (base, dailyGain, baseBars, tailCloses, tailHighExt, tailLowExt, tailVols, baseVol, baseRangePct = 0.018) => {
    const total = baseBars + tailCloses.length;
    const closes = new Array(total);
    const highExt = new Array(total);
    const lowExt = new Array(total);
    const vols = new Array(total);
    let p = base;
    for (let i = 0; i < baseBars; i++) {
      p = p * (1 + dailyGain + Math.sin(i * 0.45) * (dailyGain * 0.4));
      closes[i] = p;
      highExt[i] = baseRangePct;
      lowExt[i] = baseRangePct;
      vols[i] = baseVol * (0.9 + (i % 5) * 0.05);
    }
    for (let j = 0; j < tailCloses.length; j++) {
      const idx = baseBars + j;
      closes[idx] = tailCloses[j];
      highExt[idx] = tailHighExt[j];
      lowExt[idx] = tailLowExt[j];
      vols[idx] = tailVols[j];
    }
    return newSyntheticBars({ startPrice: base, closes, highPctAboveClose: highExt, lowPctBelowClose: lowExt, volumes: vols });
  };

  const qqqBars = buildSeries(500, 0.0022, 80, [596, 598, 597, 599, 601, 600, 602, 604, 605, 607], Array(10).fill(0.006), Array(10).fill(0.006), [45e6, 44e6, 43e6, 46e6, 42e6, 41e6, 44e6, 47e6, 45e6, 48e6], 44e6, 0.007);
  const spyBars = buildSeries(540, 0.0018, 80, [623, 624, 625, 624, 626, 627, 628, 629, 630, 631], Array(10).fill(0.005), Array(10).fill(0.005), [60e6, 59e6, 58e6, 61e6, 57e6, 56e6, 59e6, 62e6, 60e6, 63e6], 59e6, 0.006);

  const muPre = buildSeries(78, 0.0055, 75, [128.0], [0.015], [0.012], [14e6], 12e6, 0.028);
  const muPeak = muPre[muPre.length - 1].Close;
  const muTail = [0.98, 0.96, 0.945, 0.93, 0.922, 0.926, 0.924, 0.928, 0.926, 0.930, 0.928, 0.948].map((m) => muPeak * m);
  const muBars = newSyntheticBars({
    startPrice: 78,
    closes: [...muPre.map((b) => b.Close), ...muTail],
    highPctAboveClose: [...muPre.map(() => 0.028), 0.018, 0.016, 0.015, 0.014, 0.012, 0.010, 0.010, 0.009, 0.008, 0.008, 0.009, 0.006],
    lowPctBelowClose: [...muPre.map(() => 0.028), 0.018, 0.016, 0.015, 0.014, 0.013, 0.010, 0.009, 0.008, 0.008, 0.008, 0.009, 0.004],
    volumes: [...muPre.map((b) => b.Volume), 9.5e6, 8.8e6, 8.2e6, 7.6e6, 7.1e6, 6.8e6, 6.5e6, 6.2e6, 6.0e6, 5.8e6, 6.1e6, 21.5e6]
  });

  const appPre = buildSeries(260, 0.006, 75, [445.0], [0.018], [0.012], [6.2e6], 5.2e6, 0.025);
  const appPeak = appPre[appPre.length - 1].Close;
  const appTail = [0.985, 0.970, 0.955, 0.946, 0.944, 0.946, 0.942, 0.944, 0.943, 0.941, 0.944].map((m) => appPeak * m);
  const appBars = newSyntheticBars({
    startPrice: 260,
    closes: [...appPre.map((b) => b.Close), ...appTail],
    highPctAboveClose: [...appPre.map(() => 0.024), 0.015, 0.014, 0.013, 0.012, 0.010, 0.010, 0.009, 0.009, 0.008, 0.008, 0.008],
    lowPctBelowClose: [...appPre.map(() => 0.024), 0.015, 0.014, 0.013, 0.012, 0.010, 0.009, 0.009, 0.008, 0.008, 0.008, 0.007],
    volumes: [...appPre.map((b) => b.Volume), 4.2e6, 3.9e6, 3.6e6, 3.3e6, 3.1e6, 2.9e6, 2.8e6, 2.7e6, 2.6e6, 2.5e6, 3.0e6]
  });

  const sofiBars = buildSeries(14, 0.007, 78, [26.2, 26.6, 26.4, 26.8, 27.1, 26.9, 27.2, 27.5, 27.6, 27.8], [0.018, 0.018, 0.016, 0.016, 0.018, 0.016, 0.016, 0.018, 0.018, 0.018], [0.016, 0.016, 0.015, 0.015, 0.016, 0.015, 0.015, 0.016, 0.016, 0.016], [38e6, 39e6, 35e6, 40e6, 42e6, 36e6, 41e6, 45e6, 43e6, 48e6], 38e6, 0.024);
  const extBars = buildSeries(50, 0.005, 75, [79, 81, 84, 88, 92, 97, 102, 107, 112, 118], [0.02, 0.02, 0.02, 0.02, 0.025, 0.025, 0.025, 0.025, 0.025, 0.03], Array(10).fill(0.015), [4e6, 4.2e6, 4.4e6, 4.5e6, 4.3e6, 4.2e6, 4.1e6, 4e6, 3.9e6, 3.8e6], 4e6, 0.022);
  const slowBars = buildSeries(100, 0.001, 78, [108.0, 108.1, 108.2, 108.3, 108.2, 108.4, 108.5, 108.6, 108.7, 108.8], Array(10).fill(0.003), Array(10).fill(0.003), [3e6, 3.1e6, 2.9e6, 3e6, 3.05e6, 3e6, 3.1e6, 2.95e6, 3e6, 3.2e6], 3e6, 0.004);
  const downBars = buildSeries(120, -0.0045, 78, [84, 83, 82, 81, 80, 79, 78, 77, 76, 75.5], Array(10).fill(0.02), Array(10).fill(0.02), [7e6, 7.2e6, 7.4e6, 7.1e6, 7.3e6, 7.5e6, 7.6e6, 7.4e6, 7.7e6, 7.9e6], 7e6, 0.022);

  return {
    QqqBars: qqqBars,
    SpyBars: spyBars,
    Candidates: [
      { Symbol: 'MU_DEMO', Description: 'Micron Demo (İdeal Boğa Bayrağı Kırılımı)', Exchange: 'NASDAQ', Sector: 'Electronic Technology', Industry: 'Semiconductors', MarketCap: 140e9, PeRatio: 12.4, EpsTtm: 8.45, EpsGrowthYoY: 142.0, RevenueGrowthYoY: 68.5, RoePct: 28.4, PriceToBook: 3.2, DebtToEquity: 0.25, PriceToSales: 4.1, PerfWeek: 4.2, PerfMonth: 14.5, Perf3Month: 32.0, Bars: muBars },
      { Symbol: 'APP_DEMO', Description: 'AppLovin Demo (Kırılıma Yakın Alarm)', Exchange: 'NASDAQ', Sector: 'Technology Services', Industry: 'Software', MarketCap: 180e9, PeRatio: 34.2, EpsTtm: 12.1, EpsGrowthYoY: 95.0, RevenueGrowthYoY: 44.0, RoePct: 42.1, PriceToBook: 14.5, DebtToEquity: 0.90, PriceToSales: 11.2, PerfWeek: 1.1, PerfMonth: 9.8, Perf3Month: 41.2, Bars: appBars },
      { Symbol: 'SOFI_DEMO', Description: 'SoFi Demo (Güçlü Trend Sürüşü)', Exchange: 'NASDAQ', Sector: 'Finance', Industry: 'Fintech', MarketCap: 32e9, PeRatio: 29.8, EpsTtm: 0.93, EpsGrowthYoY: 58.0, RevenueGrowthYoY: 31.2, RoePct: 11.8, PriceToBook: 3.4, DebtToEquity: 0.65, PriceToSales: 5.8, PerfWeek: 3.8, PerfMonth: 19.2, Perf3Month: 52.4, Bars: sofiBars },
      { Symbol: 'EXT_DEMO', Description: 'Aşırı Uzamış Demo (EMAlardan Çok Uzak)', Exchange: 'NASDAQ', Sector: 'Technology', Industry: 'AI Systems', MarketCap: 25e9, PeRatio: 62.0, EpsTtm: 1.90, EpsGrowthYoY: 41.0, RevenueGrowthYoY: 27.0, RoePct: 18.0, PriceToBook: 9.1, DebtToEquity: 0.40, PriceToSales: 14.0, PerfWeek: 19.5, PerfMonth: 64.0, Perf3Month: 110.0, Bars: extBars },
      { Symbol: 'SLOW_DEMO', Description: 'Düşük ADR Demo (Elenecek - < %2)', Exchange: 'NYSE', Sector: 'Utilities', Industry: 'Electric', MarketCap: 50e9, PeRatio: 16.5, EpsTtm: 6.50, EpsGrowthYoY: 4.1, RevenueGrowthYoY: 3.2, RoePct: 9.4, PriceToBook: 1.8, DebtToEquity: 1.35, PriceToSales: 2.6, PerfWeek: 0.4, PerfMonth: 1.2, Perf3Month: 2.5, Bars: slowBars },
      { Symbol: 'DOWN_DEMO', Description: 'Düşüş Trendi Demo (Elenecek - EMA50 altı)', Exchange: 'NASDAQ', Sector: 'Retail', Industry: 'Specialty', MarketCap: 12e9, PeRatio: 19.1, EpsTtm: 3.90, EpsGrowthYoY: -12.0, RevenueGrowthYoY: -4.5, RoePct: 7.2, PriceToBook: 2.1, DebtToEquity: 1.80, PriceToSales: 1.1, PerfWeek: -4.5, PerfMonth: -11.0, Perf3Month: -24.0, Bars: downBars }
    ]
  };
}
