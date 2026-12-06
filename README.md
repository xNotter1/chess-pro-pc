# Chess Pro Overlay & Hub (PC — Chrome / Edge / Brave)

**Lichess.org** ve **Chess.com** üzerinde canlı tahta okları, Eval Bar ve tam donanımlı yerel analiz merkezi sunan açık kaynak tarayıcı eklentisi. Tüm motor hesaplamaları tarayıcı içindeki yerel **Stockfish 19 WASM** ile tamamen cihazınızda çalışır.

## Özellikler
- **Canlı Tahta Okları ve Eval Bar:** `lichess.org` ve `chess.com` üzerinde en iyi, orta ve hatalı hamleleri gerçek zamanlı oklarla gösterir.
- **Yerel Stockfish 19 WASM Motoru:** Harici sunucu gerekmeden tarayıcı içinde hızlı MultiPV analiz.
- **Oyun İnceleme (Game Review):** Lichess/Chess.com linki, PGN veya kullanıcı adı ile tam maç analizi ve Türkçe hamle açıklamaları.
- **Botlar, Bulmacalar ve İstatistikler:** Farklı seviyelerde botlara karşı pratik, bulmacalar ve oyuncu istatistik merkezi.

---

## Kurulum (3 Adım)

1. Sağ üstteki **Releases** bölümünden **`chess-pro-pc-v2.1.0.zip`** dosyasını (veya **Code → Download ZIP**) indirip bilgisayarınızda bir klasöre çıkarın.
2. Tarayıcınızda uzantılar sayfasını açıp sağ üstten **Geliştirici Modu (Developer Mode)** anahtarını açın:
   - **Chrome:** `chrome://extensions`
   - **Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`
3. **Paketsiz öğe yükle (Load unpacked)** butonuna basın ve çıkardığınız klasörün içindeki **`extension`** klasörünü seçin.

---

## Geliştirme ve Testler

Birim testlerini çalıştırmak için:

```bash
npm test
```
