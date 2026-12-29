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
- **Yalnızca 8/8 `SWING'E HAZIR`** hisseler portföy adayı olur (hacim, volatilite, önceki güçlü ralli, dinlenme/daralma, kısa MA yakınlığı, trend, RS, Risk/Ödül).
- **Giriş Disiplini:** Alarm seviyesini kırmamış hisseye erken girilmez (`TETİK BEKLİYOR`); girişten `%3.5+` uzaklaşan hisse kovalanmaz (`UZAMIŞ`). Risk `≤ %10` ve `R:R ≥ 1.0` zorunludur.
- **Piyasa Rejimi:** `QQQ` düşüşte (`BEARISH`) yeni alım yapılmaz; yatay/testerede (`CHOPPY`) pozisyon boyutu `%50`'ye düşürülür.
- **Kâr Alma & Stop:** `TP1`'de `%25` satılıp stop **başa başa** çekilir; `TP2`'de `%25` daha satılıp stop **EMA 21**'e yükseltilir; gün sonunda `TP2` öncesi EMA 21, `TP2` sonrası EMA 8 altında kapanışta çıkılır.
