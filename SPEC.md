# Pitot-Static Lab · ATA 34 — sözleşme (MVP)

Türkçe, tarayıcıda çalışan etkileşimli pitot-statik ve air data eğitim laboratuvarı. Kardeş lab'larla
aynı yığın ve yapı: React 19 + Vite 8 + TypeScript, saf TypeScript simülasyon motoru, `node --test`
model testleri, GitHub Pages. Referans uygulama (salt okunur, kopyalamak serbest):
`https://github.com/muhammetarbag/aircraft-electrical-power-lab` (yapı: `src/sim/{types,catalog,engine}.ts`,
`src/components/*`, `src/content.ts`, `tests/*.test.ts`, `window.read…State()`).

Kapsam: basınçlandırılmamış, tek pitot tüplü (drenaj delikli), iki statik portlu (sol/sağ, birleşik hat),
alternatif statik kaynaklı bir eğitim uçağı. Göstergeler: ASI, altimetre (Kollsman/QNH), VSI ve bir ADC
çıkış paneli. Arayüz metni Türkçe, kısaltmalar İngilizce (IAS, CAS, TAS, ADC, QNH, OAT, SAT, TAT).

## Fizik modeli

Birimler içeride SI; gösterimde kt, ft, ft/min, hPa, °C.

- ISA troposfer (h ≤ 11 000 m): `T = 288.15 − 0.0065·h` K, `p = 101325·(T/288.15)^5.25588` Pa.
  Referans: deniz seviyesi 1013.25 hPa / 15 °C; 10 000 ft (3048 m) ≈ 696.8 hPa / −4.8 °C.
  ISA sapması (°C) bir kontrol olarak T'ye eklenir; basınç-irtifa ilişkisi standart kalır.
- Basınç irtifası: `h = (288.15/0.0065)·(1 − (p/101325)^(1/5.25588))`.
- Gösterilen irtifa (altimetre): aynı formül, 101325 yerine QNH (Pa) ve p yerine statik hat basıncı.
  STD seçiliyken QNH = 1013.25 hPa.
- Dinamik (darbe) basınç, ses altı sıkıştırılabilir: `qc = p0·[(1 + 0.2·(CAS/a0)²)^3.5 − 1]`,
  `p0 = 101325 Pa`, `a0 = 661.47 kt`. Ters: `IAS = a0·√(5·[(qc_hat/p0 + 1)^(2/7) − 1])`,
  burada `qc_hat = p_pitot_hattı − p_statik_hattı` (negatifse 0).
- Mach: `M = √(5·[(qc/ps + 1)^(2/7) − 1])`; ses hızı `a = 38.967854·√T` kt; `TAS = M·a`;
  `SAT = T`; `TAT = SAT·(1 + 0.2·M²)` (geri kazanım katsayısı 1).
- VSI: statik hat basıncından türetilen irtifanın değişim hızı, birinci dereceden gecikmeli
  (kapiler, τ = 6 s). ADC dikey hızı gecikmesiz.

### Hatlar ve arızalar

Her adımda gerçek uçuş durumundan ortam statiği `ps` ve pitot toplam basıncı `pt = ps + qc(CAS)` hesaplanır.
Göstergeler hat basınçlarını okur:

| Durum | Pitot hattı `p_pl` | Statik hat `p_sl` | Beklenen belirti |
| --- | --- | --- | --- |
| Normal | `pt` | `ps` | IAS = CAS, altimetre = irtifa (doğru QNH), VSI ≈ gerçek |
| `pitotInletBlocked` (drenaj açık) | `ps`'ye doğru boşalır (τ = 3 s) | `ps` | IAS ~10 s içinde ≈ 0; altimetre ve VSI normal |
| `pitotInletDrainBlocked` | donar (arıza anındaki değer) | `ps` | ASI altimetre gibi davranır: tırmanışta IAS artar, alçalmada azalır |
| `staticBlocked` | `pt` | donar | Altimetre donar, VSI 0'a iner; tırmanışta IAS düşük, alçalmada yüksek okur |
| `staticLeakCabin` / alternatif statik seçili | `pt` | `ps − Δp`, `Δp = 0.03·qc` | Altimetre ve IAS bir miktar yüksek okur; seçim anında VSI kısa bir tırmanış gösterir |
| `pitotHeatFail` + buzlanma ortamı | 45 s sonra `pitotInletBlocked` gibi; 90 s sonra drenaj da tıkanır | `ps` | Önce IAS sıfıra gider, sonra donma davranışına geçer |
| Pitot ısıtma açık + buzlanma | normal | `ps` | Tıkanma yok; ısıtma geç açılırsa 20 s içinde buz çözülür |

`staticBlocked` + alternatif statik seçimi statik hattı yeniden canlandırır (doğru prosedür).
Buzlanma ortamı yalnızca OAT ≤ +5 °C iken etkilidir.

## Motor API'si (`src/sim/`)

Saf ve deterministik (rastgelelik yok), React'e bağımlılık yok:

- `types.ts`: `State`, `FlightState` (gerçek irtifa m, CAS kt, dikey hız, ISA sapması), `Controls`
  (QNH hPa, STD, pitot ısıtma, alternatif statik, buzlanma ortamı), `FaultId`, `Readings`
  (gösterilen IAS/irtifa/VSI, ADC: CAS, Mach, TAS, basınç irtifası, SAT, TAT; gerçek değerler;
  hat basınçları; her göstergenin Türkçe "neden" açıklaması).
- `catalog.ts`: arıza listesi (id, Türkçe ad, açıklama) ve hazır uçuş profilleri (tırmanış, seyir, alçalma).
- `engine.ts`: `createState(profile?)`, `act(state, action)` (arıza aç/kapa, kontrol değiştir, hedef
  irtifa/hız/dikey hız, sıfırla), `advance(state, dt)` (sabit adımlı entegrasyon, `dt` saniye),
  `solve(state): Readings`. Uçak hedef irtifa ve CAS'a sınırlı oranla yaklaşır.

## Arayüz (`src/components/`, `src/App.tsx`)

- `Synoptic.tsx`: SVG şema — pitot tüpü (giriş + drenaj deliği), sol/sağ statik port, alternatif statik
  vanası, ASI/ALT/VSI ve ADC'ye giden hatlar. Hatlar basınca göre renklenir, tıkanma ve kaçak işaretlenir.
- `Instruments.tsx`: ASI, altimetre (Kollsman penceresinde QNH), VSI kadranları ve ADC paneli. Her
  göstergenin altında "gerçek" değer ve hata farkı.
- `Controls.tsx`: uçuş profili ve hedefler, QNH/STD, pitot ısıtma, alternatif statik, buzlanma ortamı,
  arıza düğmeleri, simülasyon hızı (duraklat, ×1, ×4), sıfırla.
- `Learning.tsx` + `src/content.ts`: kısa konu anlatımı ve 6 rehberli senaryo (her biri: adımlar,
  beklenen belirti, "neden" açıklaması; tamamlanınca işaretlenir).
- `App.tsx`: yerleşim (masaüstü iki sütun, 390 px'te tek sütun), zamanlayıcı döngüsü ve
  `window.readPitotState()` (tarayıcı testleri için durum + okumalar).
- Görsel dil kardeş lab'larla aynı: `src/styles.css` referanstan geldi; kullanılmayan sınıflar temizlenebilir.

## Dosya sahipliği (paralel çalışma için)

1. Motor: `src/sim/*`, `tests/model.test.ts`. Önce bu biter; diğerleri onun API'sine bağlıdır.
2. Şema + göstergeler: `src/components/Synoptic.tsx`, `src/components/Instruments.tsx`.
3. Kontroller + yerleşim: `src/components/Controls.tsx`, `src/App.tsx`, `src/styles.css`.
4. Öğretim: `src/components/Learning.tsx`, `src/content.ts`, `tests/content.test.ts`.

## Bitti sayılır

- `npm test` geçer: ISA referans değerleri, CAS↔qc dönüşümü, Mach/TAS (FL350, M0.78, ISA'da TAS ≈ 449 kt)
  ve tablodaki her arızanın belirtisi için en az bir test; toplam en az 20 test. Rehberli senaryolar
  içerik testinde motorla adım adım koşturulup beklenen belirtiyi verir.
- `npm run format:check` ve `npm run build` geçer.
- `npm run dev` (http://127.0.0.1:3034/) açılır, konsol hatası yok; tüm kontroller arayüzden çalışır;
  390×844'te yatay taşma yok.
- Model sayıları uydurma değil: formüller bu belgedekiyle aynı, sapmalar `VALIDATION.md`'de yazılı.
