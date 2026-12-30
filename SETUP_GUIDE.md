# Swing Trade Terminali v3.0 — 7/24 GitHub Actions + Pages

Bu sistem, **yerel `swing-trade-automation` v3.0** mimarisiyle birebir aynı özelliklere sahiptir ve **Sanal Portföy (\$1.000) olmadan** %100 ücretsiz (`\$0/ay`) olarak GitHub Actions + GitHub Pages üzerinde 7/24 çalışır.

## Otomatik Çalışma Takvimi (Pzt–Cum, ABD Yaz/Kış Saati Uyumlu)
| Görev | New York (ET) | Yaz (EDT → TSİ) | Kış (EST → TSİ) |
| :--- | :--- | :--- | :--- |
| Premarket Tarama & 8/8 Güncelleme | `09:00` | `16:00` | `17:00` |
| **Kapanış +15 dk Top 50 Detaylı PDF & İzleme Listesi** | **`16:15`** | **`23:15`** | **`00:15`** |

## v3.0 Özellikleri
- **8 Maddelik Kontrol Listesi & 100 Puanlama:** Trend & Kısa MA Yakınlık (`25`) + Kurulum: Ralli/Dinlenme/Daralma/EMA Destek/Kırılım (`30`) + Hacim Profili & Likidite (`20`) + Göreceli Güç RS & ADR (`15`) + Risk/Ödül & Stop (`10`).
- **Temel & Performans Verileri:** F/K, EPS TTM, EPS Büyüme YoY%, Gelir Büyüme YoY%, ROE%, PD/DD, PD/S, Borç/Özk., sektör/alt sektör ve 1H/1A/3A performans.
- **Top 50 Detaylı PDF Raporu:** Yönetici özeti, QQQ/SPY piyasa rejimi, otomatik `8/8` takip listesi kutusu, Top 50 özet tablosu ve her hisse için kurulum özeti + 8/8 kart + teknik/temel veri kutuları.
- **Otomatik İzleme Listesi (`data/watchlist.json`):** `8/8 SWING'E HAZIR` olan tüm hisseler mevcut kullanıcı notları korunarak otomatik eklenir.
- **Web Paneli (Sanal Portföy Sekmesi Kaldırıldı):** Tarayıcı (Top 50 + detay çekmecesi), İzleme Listem, Top 50 PDF Raporları, Strateji & Pine Script v5, CSV/JSON indirme.
