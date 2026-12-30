// ==============================================================================
// Swing Trade Terminali v3.0 — Otomatik İzleme Listesi (8/8 SWING'E HAZIR)
// Mevcut kullanıcı notlarını koruyarak yeni 8/8 hisseleri ekler.
// ==============================================================================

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
