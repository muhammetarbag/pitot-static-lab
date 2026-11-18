# Pitot-Static Lab · ATA 34 — sözleşme (v2)

Türkçe, tarayıcıda çalışan etkileşimli pitot-statik ve air data eğitim laboratuvarı. Kardeş lab'larla
aynı yığın ve yapı: React 19 + Vite 8 + TypeScript, saf TypeScript simülasyon motoru, `node --test`
model testleri, GitHub Pages. Referans uygulama (salt okunur, kopyalamak serbest):
`https://github.com/muhammetarbag/aircraft-electrical-power-lab`.

Kapsam: basınçlandırılmış, transport kategorisi bir jet. Sadeleştirme: tek pitot tüpü (drenaj delikli), iki
statik port (sol/sağ, birleşik hat), dış alternatif statik portlar (vana ile seçilir), tek ADC ve bağlı
göstergeler (ASI, altimetre, VSI), ayrı bir TAT sondası. Gerçek uçaklardaki üçlü yedekleme ve standby
göstergeler kapsam dışıdır ve içerikte böyle söylenir. Arayüz metni Türkçe, kısaltmalar İngilizce
(IAS, CAS, TAS, ADC, QNH, OAT, SAT, TAT).

v1'den farklar (v1 incelemesinin bulguları): ADC sıcaklık nedenselliği düzeltildi, stratosfer eklendi,
uçak sınıfı tutarlı hâle getirildi (kabin kaçağının yönü değişti), deniz seviyesi basıncı ve ISA sapması
gerçek irtifayla ilişkiyi etkiliyor, buz koşul kalkınca kaybolmuyor, açıklama ve "beklenen belirti"
metinleri modelin verdiği sayılarla aynı olmak zorunda.

## Fizik modeli

Birimler içeride SI; gösterimde kt, ft, ft/min, hPa, °C.

### Atmosfer

Ortam iki ayarla tanımlanır: gerçek deniz seviyesi basıncı `P_msl` (hPa, varsayılan 1013.25, "hava
durumu") ve ISA sapması `ΔT` (°C, varsayılan 0). `T0' = 288.15 + ΔT`, `L = 0.0065`, `n = 5.25588`,
`g = 9.80665`, `R = 287.053`.

- Troposfer (h ≤ 11 000 m, h gerçek irtifa): `T = T0' − L·h`, `p = P_msl·((T0' − L·h)/T0')^n`.
- Stratosfer alt katmanı (11 000 < h ≤ 20 000 m): `T = 216.65 + ΔT`,
  `p = p11·exp(−g·(h − 11 000)/(R·T))`; `p11`, troposfer formülünün 11 000 m'deki değeri.
- Basınç irtifası (ADC, STD) ve altimetre: ISA'nın iki katmanlı tersi. Referans basınç `ref` için
  `p11_ref = ref·((288.15 − L·11 000)/288.15)^n`; `p ≥ p11_ref` iken `h = (288.15/L)·(1 − (p/ref)^(1/n))`,
  `p < p11_ref` iken `h = 11 000 − (R·216.65/g)·ln(p/p11_ref)`. İki kol `p11_ref`'te süreklidir.
  `ref` basınç irtifasında 101325 Pa, altimetrede ayarlanan QNH'dir (STD seçiliyse 1013.25 hPa).
- Referanslar (ΔT = 0, P_msl = 1013.25): deniz seviyesi 1013.25 hPa / 15 °C; 10 000 ft ≈ 696.8 hPa /
  −4.8 °C; 36 089 ft ≈ 226.3 hPa / −56.5 °C; 40 000 ft ≈ 187.5 hPa; 45 000 ft ≈ 147.5 hPa / −56.5 °C.
- Altimetre hataları (gerçek irtifa 10 000 ft, testte ±15 ft): ΔT = −20 → altimetre ≈ 10 746 ft;
  ΔT = +20 → ≈ 9 351 ft; P_msl = 1003 hPa ve QNH 1013.25 ayarlı → ≈ 10 262 ft; QNH 1003 ayarlanınca
  10 000 ft. ("Soğuk havada ve alçak basınca doğru uçarken altimetre fazla gösterir" dersi.)
- Uçuş durumu gerçek irtifada tutulur; profiller ISA ve 1013.25 için tanımlıdır. İrtifa hedefi 0–45 000 ft.

### Hız ve ADC

- `qc = p0·[(1 + 0.2·(CAS/a0)²)^3.5 − 1]`, `p0 = 101325 Pa`, `a0 = 661.47 kt`. Ters:
  `IAS = a0·√(5·[(qc_hat/p0 + 1)^(2/7) − 1])`, `qc_hat = p_pitot_hattı − p_statik_hattı` (negatifse 0).
  CAS = IAS (konum hatası yok). CAS hedefi 60–350 kt, böylece ses altı formül geçerli kalır.
- `M_adc = √(5·[(qc_hat/p_sl + 1)^(2/7) − 1])`.
- TAT sondası pitot hattından bağımsızdır ve gerçek TAT'ı ölçer: `TAT = SAT_gerçek·(1 + 0.2·M_gerçek²)`
  (geri kazanım 1; sonda buzlanması kapsam dışı).
- ADC sıcaklığı sondadan alır: `SAT_adc = TAT/(1 + 0.2·M_adc²)`, `TAS_adc = M_adc·38.967854·√SAT_adc`
  (Kelvin). Pitot arızasında Mach yanlış olduğu için SAT_adc ve TAS_adc yanlış, TAT doğru kalır.
  Referans: FL350, 264 kt, ISA → M 0.779, SAT −54.3 °C, TAT −27.8 °C, TAS ≈ 449 kt. Pitot girişi tıkandıktan
  30 s sonra SAT_adc ≈ −27.8 °C (TAT'a eşit), TAS_adc < 10 kt, TAT yine −27.8 °C.
- VSI: statik hattan türetilen basınç irtifasının değişim hızı, birinci dereceden gecikmeli (τ = 6 s).
  ADC dikey hızı gecikmesizdir.

### Hatlar ve arızalar

Her adımda gerçek uçuş durumundan ortam statiği `ps` ve pitot toplam basıncı `pt = ps + qc(CAS)` hesaplanır.
Kabin basıncı `p_cabin`, kabin irtifasındaki ortam basıncıdır; kabin irtifası `min(8000 ft, 0.23·irtifa)`.

| Durum | Pitot hattı `p_pl` | Statik hat `p_sl` | Beklenen belirti (testlenen sayılar) |
| --- | --- | --- | --- |
| Normal | `pt` | `ps` | IAS = CAS, altimetre = irtifa (doğru QNH), VSI ≈ gerçek |
| `pitotInletBlocked` (giriş tıkalı, drenaj açık) | `ps`'ye doğru boşalır (τ = 3 s) | `ps` | FL350'de IAS 10 s'de ≈ 51 kt (45–55), 20 s'de < 10 kt, 30 s'de ≈ 0; altimetre ve VSI normal |
| `pitotInletDrainBlocked` (giriş VE drenaj tıkalı) | donar (arıza anındaki değer) | `ps` | ASI altimetre gibi: tırmanışta IAS artar, alçalmada azalır |
| `staticBlocked` | `pt` | donar | Altimetre donar, VSI 0'a iner; tırmanışta IAS düşük, alçalmada yüksek |
| `staticLeakCabin` (basınçlı kabine sızıntı) | `pt` | `ps + 0.02·(p_cabin − ps)` | Altimetre ve IAS düşük okur: FL350/264 kt'ta ALT ≈ −890 ft, IAS ≈ 252.6 kt; sızıntı anında VSI kısa bir alçalma gösterir |
| Alternatif statik seçili (dış portlar) | `pt` | `ps − 0.01·qc` | Küçük konum hatası: FL350/264 kt'ta ALT ≈ +104 ft, IAS ≈ +1.3 kt; 5000 ft/250 kt'ta ALT ≈ +33 ft |
| `pitotHeatFail` + buzlanma ortamı | 45 s sonra giriş tıkanır, 90 s sonra drenaj da tıkanır | `ps` | Önce IAS sıfıra gider, sonra donma davranışına geçer |
| Pitot ısıtma açık + buzlanma | normal | `ps` | Tıkanma yok; ısıtma geç açılırsa buz 20 s içinde çözülür |

- Arıza adları davranışı tam söyler: `pitotInletDrainBlocked` arayüzde "Pitot girişi ve drenajı tıkalı".
  Yalnız drenajın tıkanması (giriş açık) ASI'yi bozmaz; bu içerikte bir not olarak anlatılır, ayrı arıza değildir.
- `staticBlocked` + alternatif statik seçimi statik hattı canlandırır (doğru prosedür); kalan hata yalnızca
  alternatif portların küçük konum hatasıdır.
- Buzlanma birikimi yalnızca buzlanma ortamı açık ve OAT ≤ +5 °C iken olur. Biriken buz kendiliğinden
  kaybolmaz: ortam kapansa da OAT ≤ 0 °C iken kalır. Isıtma çalışıyorsa 20 s'de, ısıtma yokken OAT > 0 °C ise
  60 s'de çözülür.

## Motor API'si (`src/sim/`)

Saf ve deterministik, React'e bağımlılık yok. v1 API'si korunur; eklenenler: `pMslHpa` (gerçek deniz
seviyesi basıncı; `act` ile değiştirilir), `Readings` içinde sondanın ölçtüğü `tatC`, `satAdcC`,
`adcTasKt`, ayrı alanlarda gerçek SAT ve TAS, kabin irtifası. `solve(state).why` açıklamaları birbirine ve
duruma uyar: bir hat arızalıyken hiçbir açıklama "hatlar normal" demez.

## Arayüz (`src/components/`, `src/App.tsx`)

- `Synoptic.tsx`: pitot tüpü (giriş + drenaj), sol/sağ statik port, dış alternatif statik portlar ve
  vanası, basınçlı kabin (sızıntı yolu), TAT sondası, ASI/ALT/VSI ve ADC hatları. Hatlar basınca göre
  renklenir; tıkanma, kaçak ve buz işaretlenir. Hiçbir çizgi bir etiketin üstünden geçmez, yazılar
  kutularından taşmaz.
- `Instruments.tsx`: ASI, altimetre (Kollsman penceresinde QNH), VSI ve ADC paneli. ADC tablosunda SAT,
  TAT ve TAS için hem ADC hem gerçek değer. Altimetrenin tek ibreli ölçeği kabul edilen sadeleştirmedir.
- `Controls.tsx`: uçuş profili ve hedefler (irtifa 0–45 000 ft, CAS 60–350 kt), QNH/STD, ortam (P_msl,
  ISA sapması), pitot ısıtma, alternatif statik, buzlanma ortamı, arıza düğmeleri, simülasyon hızı, sıfırla.
- `Learning.tsx` + `src/content.ts`: konu anlatımı ve 7 rehberli senaryo (v1'in 6'sı, kabin senaryosu yeni
  yönüyle, + "Soğuk hava ve alçak basınç: altimetre hatası"). Her senaryonun "beklenen belirti" ve
  "neden" metinlerindeki sayılar motorun verdiği sayılarla aynıdır. TAT/SAT oranı Kelvin cinsinden yazılır.
  ADC'nin basıncı hatlardan, sıcaklığı TAT sondasından aldığı açıkça anlatılır.
- 390×844'te sıra: göstergeler → kontroller → şema → öğretim (arıza düğmeleri göstergelerin hemen altında).
  Şemadaki yazılar bu genişlikte en az 10 px görünür; gerekirse şema kendi kutusunda yatay kaydırılır,
  sayfa yatay taşmaz.
- `window.readPitotState()` tarayıcı testleri için durum ve okumaları döndürür.

## Dosya sahipliği (paralel çalışma için)

1. Motor: `src/sim/*`, `tests/model.test.ts`. Önce bu biter; diğerleri onun API'sine bağlıdır.
2. Şema + göstergeler: `src/components/Synoptic.tsx`, `src/components/Instruments.tsx`.
3. Kontroller + yerleşim: `src/components/Controls.tsx`, `src/App.tsx`, `src/styles.css`.
4. Öğretim: `src/components/Learning.tsx`, `src/content.ts`, `tests/content.test.ts`.
5. Tarayıcı testi ve belge: `tests/browser_check.py`, `VALIDATION.md` (en son, gerçek çıktılarla).

## Bitti sayılır

- `npm test` geçer. Bu belgedeki her referans sayı (atmosfer, stratosfer, altimetre hataları, ADC
  sıcaklıkları, her arıza satırı, buz kalıcılığı) için en az bir test var; `why` metinlerinin arızayla
  çelişmediğini denetleyen bir test var; her rehberli senaryo içerik testinde motorla adım adım koşturulur
  ve "beklenen belirti" metnindeki sayılarla karşılaştırılır.
- `npm run format:check` ve `npm run build` geçer.
- `tests/browser_check.py` (Playwright, `requirements-test.txt`) gerçek arayüzle çalışır: her arızayı
  düğmeden açar, `readPitotState()` ile belirtiyi doğrular, konsol hatası olmadığını ve 390×844'te yatay
  taşma olmadığını denetler. `CHROMIUM_PATH` verilirse o tarayıcıyı kullanır (yerelde indirme yapmadan).
  `.github/workflows/pages.yml` bu dosyayla geçer.
- Arayüz masaüstünde ve 390×844'te ekran görüntüsüyle kontrol edilir: görüntülere bakılır, yalnızca JS
  durumu okunmaz.
- `VALIDATION.md` son durumla yazılır: test sayıları, tarayıcı kontrolü sonucu, kabuller ve sapmalar.
