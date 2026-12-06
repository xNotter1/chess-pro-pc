(function (root) {
  "use strict";

  const BOT_PROFILES = [
    {
      id: "mert",
      name: "Mert",
      badge: "Yeni Başlayan",
      elo: 550,
      uciElo: 0,
      sampleTopN: 6,
      movetimeMs: 120,
      color: "#84cc16",
      avatar: "🌱",
      desc: "Satrancı yeni öğreniyor; arada taş uyur ve taktikleri gözden kaçırır.",
      greeting: "Selam! Yeni başladım sayılır, bakalım taşlarımı koruyabilecek miyim."
    },
    {
      id: "elif",
      name: "Elif",
      badge: "Hobi Oyuncusu",
      elo: 850,
      uciElo: 0,
      sampleTopN: 4,
      movetimeMs: 150,
      color: "#22c55e",
      avatar: "☕",
      desc: "Temel açılışları bilir ama çok hamleli çatallara ve açmazlara düşebilir.",
      greeting: "Keyifli bir maç olsun! Merkez karelerini kolay bırakmam."
    },
    {
      id: "baris",
      name: "Barış",
      badge: "Kulüp Adayı",
      elo: 1200,
      uciElo: 0,
      sampleTopN: 2,
      movetimeMs: 180,
      color: "#06b6d4",
      avatar: "⚡",
      desc: "Hızlı gelişir ve tek hamlelik taktikleri affetmez.",
      greeting: "Taktik hesapların sağlam mı? Hemen test edelim!"
    },
    {
      id: "zeynep",
      name: "Zeynep",
      badge: "Turnuva Oyuncusu",
      elo: 1650,
      uciElo: 1650,
      sampleTopN: 1,
      movetimeMs: 260,
      color: "#a855f7",
      avatar: "🏆",
      desc: "Sağlam pozisyonel oyun ve güçlü orta oyun kombinasyonları.",
      greeting: "Turnuva temposunda ciddi bir maça hazır mısın?"
    },
    {
      id: "kerem",
      name: "Usta Kerem",
      badge: "Ulusal Usta",
      elo: 2150,
      uciElo: 2150,
      sampleTopN: 1,
      movetimeMs: 380,
      color: "#f59e0b",
      avatar: "👑",
      desc: "Derin konumsal baskı kurar ve en ufak zayıflığı kazanca çevirir.",
      greeting: "Küçük hatalar oyunsonunda büyük fark yaratır. Başlayalım."
    },
    {
      id: "stockfish",
      name: "Stockfish 19",
      badge: "Maksimum Motor",
      elo: 3200,
      uciElo: 0,
      sampleTopN: 1,
      movetimeMs: 550,
      color: "#ef4444",
      avatar: "🤖",
      desc: "Kısıtlamasız tam güç Stockfish 19 motoru.",
      greeting: "Tam derinlik hesaplama aktif. En iyi hamleni göster."
    }
  ];

  const PUZZLES = [
    {
      id: "p1",
      title: "Arka Sıra Matı",
      theme: "Mat",
      rating: 650,
      fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
      solution: ["d1d8"],
      hint: "Rakip şah piyonlarının arkasında hapsolmuş; kaleyi 8. yataya indir."
    },
    {
      id: "p2",
      title: "Çoban Matı Bitirişi",
      theme: "Mat",
      rating: 700,
      fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3",
      solution: ["h5f7"],
      hint: "Filin desteklediği zayıf f7 karesinden vezirle şah-mat et."
    },
    {
      id: "p3",
      title: "Fil Destekli Vezir Matı (Siyah)",
      theme: "Mat",
      rating: 760,
      fen: "6k1/1b3ppp/8/8/8/5q2/5PPP/6K1 b - - 0 1",
      solution: ["f3g2"],
      hint: "b7'deki filin koruduğu g2 karesinden vezirle tek hamlede mat et!"
    },
    {
      id: "p4",
      title: "Korumasız Vezir Avı",
      theme: "Çatal",
      rating: 850,
      fen: "4k3/8/8/2q5/8/3N4/8/4K3 w - - 0 1",
      solution: ["d3c5"],
      hint: "c5 karesindeki rakip veziri atınla doğrudan alabilirsin."
    },
    {
      id: "p5",
      title: "Kraliyet At Çatalı",
      theme: "Çatal",
      rating: 1000,
      fen: "q3k3/8/8/3N4/8/8/8/4K3 w - - 0 1",
      solution: ["d5c7", "e8d8", "c7a8"],
      hint: "c7 karesinden hem şaha hem a8'deki vezire çatal at!"
    },
    {
      id: "p6",
      title: "Açmazdaki Kaleyi Kazan",
      theme: "Açmaz",
      rating: 1050,
      fen: "4k3/4r3/8/8/4Q3/8/8/4K3 w - - 0 1",
      solution: ["e4e7"],
      hint: "e7 karesindeki kale kendi şahının önünde mutlak açmazda."
    },
    {
      id: "p7",
      title: "Geçer Piyon Terfisi",
      theme: "Terfi",
      rating: 1100,
      fen: "8/3P4/8/8/8/4k3/8/4K3 w - - 0 1",
      solution: ["d7d8q"],
      hint: "Piyonu son yataya sürüp vezire terfi ettir."
    },
    {
      id: "p8",
      title: "Şiş (Skewer) ile Vezir Kazancı",
      theme: "Şiş",
      rating: 1200,
      fen: "4k3/8/8/8/8/8/2q5/R3K3 w - - 0 1",
      solution: ["a1a8", "e8d7", "a8c8"],
      hint: "Önce a8'den şah çek, ardından c-hattına geçerek veziri şişle."
    },
    {
      id: "p9",
      title: "Arka Sıra Değişim Matı",
      theme: "Mat",
      rating: 1280,
      fen: "4rrk1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1",
      solution: ["e2e8", "f8e8", "e1e8"],
      hint: "e8 karesinde değişimi başlatarak arka sıra matına git!"
    },
    {
      id: "p10",
      title: "Arap Matı Motifi",
      theme: "Mat",
      rating: 1350,
      fen: "7k/R7/5N2/8/8/8/8/6K1 w - - 0 1",
      solution: ["a7h7"],
      hint: "f6'daki at hem h7 karesini koruyor hem g8 kaçışını tutuyor!"
    },
    {
      id: "p11",
      title: "Boğmaca Matı (Smothered Mate)",
      theme: "Mat",
      rating: 1450,
      fen: "r5rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1",
      solution: ["h6f7"],
      hint: "Siyah şah kendi taşları arasında nefessiz kaldı; atla f7'den mat et."
    },
    {
      id: "p12",
      title: "Vezir Fedalı Anastasia Matı",
      theme: "Feda",
      rating: 1580,
      fen: "5rk1/5ppp/8/3N3Q/8/4R3/5PPP/6K1 w - - 0 1",
      solution: ["d5e7", "g8h8", "h5h7", "h8h7", "e3h3"],
      hint: "Önce e7'den atla şah çek, sonra h7'de veziri feda edip kaleyle h3'ten mat et!"
    },
    {
      id: "p13",
      title: "Klasik Vezir Fedalı Boğmaca",
      theme: "Feda",
      rating: 1680,
      fen: "5r1k/6pp/7N/3Q4/8/8/6PP/6K1 w - - 0 1",
      solution: ["d5g8", "f8g8", "h6f7"],
      hint: "Veziri g8'de feda edip kaleyi şahın yanına kilitle, ardından f7'den boğmaca matı yap!"
    },
    {
      id: "p14",
      title: "Yunan Hediyesi (Greek Gift)",
      theme: "Feda",
      rating: 1720,
      fen: "rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQK2R w KQ - 0 6",
      solution: ["d3h7", "g8h7", "f3g5"],
      hint: "h7 piyonunu fille feda edip şahı dışarı çek, ardından atla g5'ten şah çek!"
    },
    {
      id: "p15",
      title: "Siyahlarla Arka Sıra Yıkımı",
      theme: "Feda",
      rating: 1760,
      fen: "3r2k1/5ppp/8/8/8/2Q5/4qPPP/3R2K1 b - - 0 1",
      solution: ["d8d1", "c3e1", "d1e1"],
      hint: "Siyah olarak kaleyi d1'e indirip arka sırayı ele geçir!"
    },
    {
      id: "p16",
      title: "Morphy'nin Opera Matı",
      theme: "Feda",
      rating: 1820,
      fen: "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16",
      solution: ["b3b8", "d7b8", "d1d8"],
      hint: "Paul Morphy'nin ölümsüz hamlesi: b8'den vezir fedasıyla atı saptır, sonra d8'den mat et!"
    },
    {
      id: "p17",
      title: "Boden Matı Çaprazları",
      theme: "Feda",
      rating: 1880,
      fen: "2kr1b1r/pp1npppp/2n5/8/5B2/2Q5/PPP2PPP/R3KBNR w KQ - 0 1",
      solution: ["c3c6", "b7c6", "f1a6"],
      hint: "c6'daki atı vezirle feda ederek b-piyonunu saptır, sonra a6'dan iki fille Boden matı yap!"
    },
    {
      id: "p18",
      title: "Légal Matı Tuzağı",
      theme: "Feda",
      rating: 1940,
      fen: "r2qkb1r/pp2nppp/3p4/2pNN3/2B1P3/8/PPPP1PPP/R1BbK2R w KQkq - 0 1",
      solution: ["d5f6", "g7f6", "c4f7"],
      hint: "f6'dan şah çekerek piyonu aç, ardından Fc4xf7# ile şahı ortada mat et!"
    }
  ];

  const LESSONS = [
    {
      id: "l1",
      course: "1. Kurs: Açılış İlkeleri",
      title: "Merkez Kontrolü ve Hızlı Gelişim",
      description: "Merkez kareleri (e4, d4, e5, d5) ele geçirip hafif taşlarını hızla oyuna sokmak ve erken rok atmak açılışın altın kuralıdır.",
      steps: [
        {
          fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
          expectedUci: "e2e4",
          prompt: "Adım 1/4: Merkezi kontrol etmek ve filinle vezirinin önünü açmak için şah piyonunu iki kare sür (e4).",
          successMsg: "Harika! e4 hem d5 ve f5 karelerini denetler hem de taşlarına yol açar."
        },
        {
          fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
          expectedUci: "g1f3",
          prompt: "Adım 2/4: Atını merkeze doğru geliştirerek rakibin e5 piyonuna baskı kur (Af3).",
          successMsg: "Mükemmel! Gelişim hamlesiyle aynı zamanda tehdit ürettin."
        },
        {
          fen: "rnbqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
          expectedUci: "f1c4",
          prompt: "Adım 3/4: Filini en keskin çapraza, f7 karesine bakacak şekilde yerleştir (Fc4).",
          successMsg: "Süper! Şah kanadındaki her iki hafif taşını da aktif karelere çıktın."
        },
        {
          fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
          expectedUci: "e1g1",
          prompt: "Adım 4/4: Şimdi şahını güvene al ve kaleni oyuna sokmak için kısa rok at (O-O).",
          successMsg: "Tebrikler! Kusursuz bir İtalyan Açılışı kurulumu tamamladın."
        }
      ]
    },
    {
      id: "l2",
      course: "2. Kurs: Temel Taktikler",
      title: "Çatal, Açmaz ve Boştaki Taşlar",
      description: "Maçların büyük çoğunluğu tek veya iki hamlelik taktik motiflerle kazanılır.",
      steps: [
        {
          fen: "r2qkb1r/ppp2ppp/2n5/3np1B1/2B5/8/PPPP1PPP/RN1QK2R w KQkq - 0 1",
          expectedUci: "g5d8",
          prompt: "Adım 1/3: Siyah son hamlesinde vezirini korumasız bıraktı! Hemen kazan.",
          successMsg: "Doğru! Rakibin her hamlesinden sonra boştaki taşları kontrol et."
        },
        {
          fen: "q3k3/8/8/3N4/8/8/8/4K3 w - - 0 1",
          expectedUci: "d5c7",
          prompt: "Adım 2/3: Atınla hem şaha hem a8'deki vezire aynı anda saldır (çatal at)!",
          successMsg: "Muhteşem çatal! Şah kaçmak zorunda kaldığında vezir düşecek."
        },
        {
          fen: "4k3/4r3/8/8/4Q3/8/8/4K3 w - - 0 1",
          expectedUci: "e4e7",
          prompt: "Adım 3/3: Rakip kale kendi şahının önünde açmazda — onu al!",
          successMsg: "Harika! Açmazdaki taşlar gerçek bir savunma yapamaz."
        }
      ]
    },
    {
      id: "l3",
      course: "3. Kurs: Şah Kanadı Fedaları",
      title: "Klasik Feda ve Mat Ağı",
      description: "Rok atmış şahın önündeki piyon kalkanını parçalayan fedalar oyunu anında bitirebilir.",
      steps: [
        {
          fen: "rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQK2R w KQ - 0 6",
          expectedUci: "d3h7",
          prompt: "Adım 1/2: Klasik Yunan Hediyesi! h7 piyonunu fil ile feda ederek şahı açığa çıkar.",
          successMsg: "Cesur ve doğru feda! Şimdi ikinci darbe geliyor."
        },
        {
          fen: "rnbq1r2/ppp2ppk/4pn2/3p4/3P4/4PN2/PPP2PPP/RNBQK2R w KQ - 0 7",
          expectedUci: "f3g5",
          prompt: "Adım 2/2: Atını g5 karesine zıplatarak şah çek ve vezirinin h5 yolunu aç!",
          successMsg: "Mükemmel! Beyazın hücumu artık durdurulamaz."
        }
      ]
    },
    {
      id: "l4",
      course: "4. Kurs: Siyahlarla Karşı-Atak",
      title: "Sicilya Savunması Temelleri",
      description: "1.e4'e karşı simetrik oynamak zorunda değilsin; c5 ile asimetrik ve keskin bir mücadele başlat.",
      steps: [
        {
          fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
          expectedUci: "c7c5",
          prompt: "Adım 1/2: Beyazın d4 karesini kontrol etmek için c5 oyna (Sicilya Savunması).",
          successMsg: "Doğru! c5 ile merkez mücadelesine kanattan güçlü bir piyonla girdin."
        },
        {
          fen: "rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
          expectedUci: "d7d6",
          prompt: "Adım 2/2: Merkez karelerini sağlamlaştırmak ve Najdorf/Ejderha yapılarına hazırlanmak için d6 oyna.",
          successMsg: "Harika! Sağlam ve karşı şanslarla dolu bir Sicilya kurulumu elde ettin."
        }
      ]
    },
    {
      id: "l5",
      course: "5. Kurs: Oyunsonu Ustası",
      title: "Kale Finalleri ve Geçer Piyon",
      description: "Taşlar azaldığında piyon terfisi ve açık hat kontrolü oyunun kaderini belirler.",
      steps: [
        {
          fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
          expectedUci: "a1a8",
          prompt: "Adım 1/2: Açık a-hattını kullanarak kaleni son yataya indir ve mat et!",
          successMsg: "Kesin bitiriş! Açık hatlar kalelerin otobanıdır."
        },
        {
          fen: "8/3P4/8/8/8/4k3/8/4K3 w - - 0 1",
          expectedUci: "d7d8q",
          prompt: "Adım 2/2: Geçer piyonunu son kareye ulaştırarak vezire terfi ettir!",
          successMsg: "Tebrikler! Tüm temel kurs adımlarını başarıyla bitirdin."
        }
      ]
    }
  ];

  const api = { BOT_PROFILES, PUZZLES, LESSONS };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.ChessPuzzlesAndLessons = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
