# Pitot-Static Lab · ATA 34

Türkçe, tarayıcıda çalışan etkileşimli pitot-statik ve air data eğitim laboratuvarı. React + TypeScript + SVG; backend ve çalışma zamanında harici servis gerektirmez. Fontlar yerel paketlerden servis edilir.

Canlı sürüm: [Pitot-Static Lab](https://muhammetarbag.github.io/pitot-static-lab/)

## Çalıştırma

Node.js 22.18+ ve npm gerekir (testler TypeScript'i Node'un tip ayıklamasıyla çalıştırır). Node 26 ile doğrulanmıştır.

```sh
npm ci
npm run dev   # http://127.0.0.1:3034/
```

```sh
npm test               # model ve içerik testleri
npm run format:check
npm run build          # tsc --noEmit + vite build, çıktı dist/
```

Tarayıcı testi derlenmiş sürüm üzerinde gerçek Chromium ile koşar:

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements-test.txt
npm run build && npm run preview -- --strictPort &
LAB_URL=http://127.0.0.1:3034/ .venv/bin/python tests/browser_check.py
```

`CHROMIUM_PATH` verilirse o tarayıcı kullanılır; verilmezse Playwright'ın kendi Chromium'u (`.venv/bin/python -m playwright install chromium`).

## Ekranlar

- **Göstergeler:** ASI, altimetre (Kollsman penceresi, QNH/STD), VSI ve ADC çıkışı. ADC tablosu her değeri gerçek değerle yan yana gösterir.
- **Sistem şeması:** pitot tüpü (giriş, ısıtıcı, drenaj), sol/sağ statik portlar, dış alternatif statik portlar ve vanası, basınçlı kabin, TAT sondası ve bağlı göstergeler. Hat basınçları hPa olarak canlı okunur; tıkanan ya da donan hat işaretlenir.
- **Arıza enjeksiyonu:** pitot girişi tıkalı, pitot girişi ve drenajı tıkalı, statik port tıkalı, statik hatta kabin kaçağı, pitot ısıtma arızası. Arızalar birlikte açılabilir.
- **Kontroller:** tırmanış / seyir (FL350) / alçalma profilleri, hedef irtifa, CAS ve dikey hız, QNH ayarı, gerçek deniz seviyesi basıncı (P_msl), ISA sapması, pitot ısıtma, alternatif statik kaynak, buzlanma ortamı. Simülasyon duraklatılabilir, ×1 / ×4 hızda ya da +1 s / +10 s adımlarla ilerletilebilir.
- **Öğrenme:** beş konu bölümü (mimari, ISA ve altimetre hatası, IAS/CAS/Mach/TAS, SAT/TAT ve ADC, arıza modları) ve yedi rehberli senaryo. Senaryo adımlarındaki sayılar ve "beklenen belirti" metinleri modelin o anda ürettiği değerlerden yazılır.

Durum yalnızca açık sekmede tutulur; hesap, sunucu kaydı veya öğrenci verisi gönderimi yoktur.

## Model

Motor `src/sim/` altındadır: saf TypeScript, React'e bağımlı değil, rastgelelik içermez. Aynı girdi ve aynı adım dizisi her zaman aynı okumayı verir. Formüllerin tamamı [SPEC.md](SPEC.md), sabitler, test sonuçları ve kabuller [VALIDATION.md](VALIDATION.md) içindedir.

- **Atmosfer:** iki katmanlı ISA (troposfer + 11–20 km izotermal stratosfer). Gerçek deniz seviyesi basıncı ve ISA sapması, gerçek irtifa ile statik basınç arasındaki ilişkiyi değiştirir; bu yüzden soğuk havada ve alçak basınca doğru uçarken altimetre fazla gösterir.
- **Altimetre ve basınç irtifası:** ISA'nın iki katmanlı tersi. Altimetre ayarlanan QNH'yi, basınç irtifası 1013.25 hPa'yı referans alır; iki kol 11 km'de süreklidir.
- **Hızlar:** ses altı sıkıştırılabilir akışta `qc ↔ CAS`, ardından Mach ve TAS. ADC, TAT sondasından gelen toplam sıcaklıktan kendi Mach'ıyla SAT türetir; pitot arızasında Mach yanlışsa SAT ve TAS da kayar, TAT doğru kalır.
- **Arızalar:** tıkalı pitot girişinde hat basıncı drenajdan statik basınca üstel olarak boşalır (τ = 3 s). Giriş ve drenaj birlikte tıkalıysa ASI altimetre gibi davranır. Statik tıkanmada altimetre donar ve VSI sıfıra iner. Kabin kaçağında hat basıncı `ps + 0.02·(p_cabin − ps)` olur. Alternatif statik kaynak küçük bir sabit sapma (`0.01·qc`) getirir.
- **Buzlanma:** buzlanma ortamı açık, OAT ≤ +5 °C ve ısıtma çalışmıyorken buz önce girişi (45 s), sonra drenajı (90 s) tıkar. Buz kendiliğinden kaybolmaz: ısıtma 20 s'de, ısıtma yokken OAT > 0 °C 60 s'de çözer.
- **VSI:** statik basınç değişimini kapiler gecikmeyle (τ = 6 s) gösterir.

Kapsam bilinçli olarak sadedir: tek pitot tüpü, birleşik statik hat, tek ADC. Gerçek uçaklardaki üçlü yedekleme, standby göstergeler, konum hatası düzeltmesi ve ses üstü akış modellenmez.

Bu basitleştirilmiş bir eğitim modelidir. Belirli bir uçak tipini, üretici verisini veya bakım prosedürünü temsil etmez; gerçek uçuş planlaması, operasyon ya da bakım için kullanılamaz.

## Lisans

[MIT](LICENSE)
