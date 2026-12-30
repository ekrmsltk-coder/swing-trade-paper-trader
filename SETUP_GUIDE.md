# Swing Trade Otonom Sanal Portföy ($1.000) — %100 Ücretsiz 7/24 (GitHub Actions + Pages)

Bu proje, **Martin Luk Paper Trader** ile birebir aynı **sıfır maliyetli (\$0/ay) GitHub Actions + GitHub Pages** mimarisini kullanarak **Cuma Çevik EMA 8/21/50** stratejisini ve **8/8 `SWING'E HAZIR`** hisseleri sanal **\$1.000** portföyle 7/24 canlı takip eder.

## Otomatik Çalışma Takvimi (Pzt–Cum, ABD Yaz/Kış Saati Uyumlu)
| Görev | New York (ET) | Yaz (EDT → TSİ) | Kış (EST → TSİ) |
| :--- | :--- | :--- | :--- |
| Premarket Tarama & 8/8 Liste | `09:00` | `16:00` | `17:00` |
| Gün İçi 15 dk Giriş / Stop / TP Takibi | `09:30–15:50` | `16:30–22:50` | `17:30–23:50` |
| Gün Sonu EMA 8/21 İz Süren Stop | `15:50` | `22:50` | `23:50` |
| **Top 50 & Günlük \$1.000 Portföy PDF** | **`16:15`** | **`23:15`** | **`00:15`** |

## Uygulanan Giriş / Stop / Kâr Alma Kuralları
- **En Güçlüden En Zayıfa Puanlama (8/8 `SWING'E HAZIR`):** 5 çekirdek kriter (**yeterli işlem hacmi**, **volatilite ADR14 ≥ %2**, **öncesinde güçlü yükseliş**, **dinlenme ve fiyat aralığı daralması**, **kısa vadeli EMA 8/21 yakınlığı**) + trend hizalaması + RS vs QQQ + `LOD Stop ≤ 1× ADR & R:R`.
- **Sıkışma Bölgesi Kırılımı — Kırılım Yoksa İşlem Yok:** Fiyatın son 3–6 barlık sıkışma bölgesinin üst sınırını (`ConsolidationHigh`) aşması beklenir. Kırılım üretmeyen hisse (`KIRILIM YOK`) portföye alınmaz. Ayrıca son kapanan 15dk mum çizgi üstünde olmalı, +%3'ten fazla uzamamalı ve tahmini RVOL `≥ 1.0x` (`> dün hacim`) olmalıdır.
- **Günün Dibi (LOD) Stop & 1× ADR Kapısı:** Stop seviyesi olarak giriş anına kadar oluşan **günün en düşük fiyatı (LOD)** baz alınır. `(Giriş − LOD) / Giriş > ADR14%` ise işlem pas geçilir (`STOP > 1x ADR (PAS)`).
- **Piyasa Rejimi & Sabit Risk:** `QQQ` düşüşte (`BEARISH`) yeni alım yapılmaz; yatay/geçişte `%0.5` risk (maks 2–3 pozisyon), tam yükselişte (`BULLISH_STRONG`) `%1.0` risk (maks `%25` slot tavanı).
- **Kâr Alma & İz Süren Stop:** `TP1`'de `%25` satılıp stop **başa başa** çekilir; `TP2`'de `%25` daha satılıp stop **EMA 21**'e yükseltilir; gün sonunda `TP2` öncesi EMA 21, `TP2` sonrası EMA 8 altında kapanışta çıkılır.
