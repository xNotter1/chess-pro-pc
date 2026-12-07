# Chess Pro Overlay & Hub (PC — Chrome / Edge / Brave)

**Lichess.org** ve **Chess.com** üzerinde canlı gradyan/neon tahta okları, Eval Bar, Açılış + Devam Yolu + 7-Taş Syzygy HUD şeridi ve tam donanımlı yerel analiz merkezi sunan açık kaynak tarayıcı eklentisi. Tüm motor hesaplamaları tarayıcı içindeki yerel **Stockfish 19 WASM** ile tamamen cihazınızda çalışır.

## v2.2.0 Yenilikleri ve Özellikler
- **Gelişmiş Tahta Okları:** Neon Glow, Klasik, Minimal ve Cyber temaları; yumuşak kavisli Bezier at okları, başlangıç taşı halkası, ince/kalın ve saydamlık ayarı, **Sadece En İyi Ok (`Alt+B`)** odak modu.
- **Canlı Açılış, PV & 7-Taş Syzygy Şeridi (`Alt+H`):** Tahta altında açılış adı, motorun 4-5 hamlelik devam varyantı ve 7 taş kaldığında %100 kesin Syzygy oyun sonu bilgisi.
- **Boşta Taş Uyarısı:** Korumasız kalan veya kendinden zayıf bir taşın hedefindeki değerli taşları anında işaretler.
- **Klavye Kısayolları:** `Alt+A` (Aç/Kapat), `Alt+B` (Tek Ok), `Alt+E` (Eval Bar), `Alt+H` (Açılış & PV Şeridi), `Alt+R` (Yenile).
- **Oyun İnceleme & Hata Antrenörü:** Lichess/Chess.com linki, PGN veya kullanıcı adı ile analiz, otomatik **Kendi Hatalarım** bulmaca listesi ve paylaşılabilir **PNG Maç Özeti Kartı**.
- **Otomatik Sürüm Kontrolü:** Yeni sürüm çıktığında popup üstünde bildirim.

---

## Kurulum (3 Adım)

1. Sağ üstteki **Releases** bölümünden **`chess-pro-pc-v2.2.1.zip`** dosyasını (veya **Code → Download ZIP**) indirip bilgisayarınızda bir klasöre çıkarın.
2. Tarayıcınızda uzantılar sayfasını açıp sağ üstten **Geliştirici Modu (Developer Mode)** anahtarını açın:
   - **Chrome:** `chrome://extensions`
   - **Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`
3. **Paketsiz öğe yükle (Load unpacked)** butonuna basın ve çıkardığınız klasörün içindeki **`extension`** klasörünü seçin.

---

## Geliştirme ve Testler

Birim testlerini çalıştırmak için:

```bash
npm install
npm test
```
