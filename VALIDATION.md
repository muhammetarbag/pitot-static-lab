# VALIDATION — Pitot-Static Lab · ATA 34

Bu belge `src/sim/` altındaki simülasyon motorunun hangi formülleri, sabitleri ve kabulleri
kullandığını, testlerin sonucunu ve SPEC'ten bilinçli sapmaları kaydeder. Motor saf TypeScript'tir,
React'e bağımlı değildir ve rastgelelik içermez; aynı girdi ve aynı `dt` dizisi her zaman aynı
okumayı verir. Aşağıdaki her sayı bu worktree'de yapılan gerçek koşuların çıktısıdır.

## 1. Doğrulama durumu

| Komut | Sonuç |
| --- | --- |
| `npm test` | 73 test, 73 geçti, 0 hata (`tests/model.test.ts` 49, `tests/content.test.ts` 24) |
| `npm run format:check` | Hatasız — "All matched files use Prettier code style!" |
| `npm run build` | Hatasız — `tsc --noEmit` temiz, `vite build` 436 ms'de tamamlandı (çıkış 0) |
| `tests/browser_check.py` | 36 denetim geçti, konsol/page hatası yok (çıkış 0) |

Tarayıcı testi `npm run build && npm run preview -- --strictPort` (port 3034) üzerinde gerçek
Chromium ile koşuldu; beş arıza düğmeden açıldı, `readPitotState()` ile belirtiler doğrulandı,
STD/QNH/P_msl/ISA ve alternatif statik kontrolleri arayüzden değiştirildi. 390×844 denetimleri
(M1 normal, M2 arıza açık) yatay taşma olmadığını doğruladı: `scrollWidth <= innerWidth`. Masaüstü
ve mobil ekran görüntüleri alınıp görsel olarak da incelendi.

## 2. Sabitler

| Sabit | Değer | Kaynak |
| --- | --- | --- |
| Deniz seviyesi sıcaklığı `T0` | 288.15 K (15 °C) | ISA |
| Sıcaklık gradyanı `L` | 0.0065 K/m | ISA troposfer |
| Deniz seviyesi basıncı `p0` | 101 325 Pa | ISA |
| ISA üssü | 5.25588 | SPEC |
| Stratosfer sıcaklığı | 216.65 K | ISA |
| Deniz seviyesi ses hızı `a0` | 661.47 kt | SPEC |
| 1 ft | 0.3048 m | — |
| STD QNH | 1013.25 hPa | SPEC |
| Pitot hat zaman sabiti `τ_pitot` | 3 s | SPEC (`pitotInletBlocked`) |
| VSI kapiler zaman sabiti `τ_vsi` | 6 s | SPEC |
| Buzlanma eşikleri | 45 s giriş, 90 s drenaj | SPEC |
| Buz çözülme süresi | 20 s | SPEC |
| Buzlanma ortamı eşiği | OAT ≤ +5 °C | SPEC |
| Kabin kaçak katsayısı | 0.02·(p_cabin − ps) | SPEC |
| Alternatif statik sapması | 0.01·qc | SPEC |
| Kabin irtifası sınırı | min(8000 ft, 0.23·irtifa) | SPEC |
| Yükseklik tavanı | 60 000 ft | motor sınırı |
| VSI gösterim sınırı | ±6 000 ft/min | motor sınırı |
| CAS yaklaşma oranı | 5 kt/s | motor kabulü |
| Varsayılan dikey hız | ±1 800 ft/min | profil değeri |

## 3. Formüller

ISA atmosfer (h ≤ 11 000 m):

```
T  = (288.15 + ΔT) − 0.0065·h                        K
p  = P_msl·((T0' − L·h)/T0')^5.25588                 Pa,  T0' = 288.15 + ΔT
```

Stratosfer alt katmanı (11 000 < h ≤ 20 000 m): `T = 216.65 + ΔT`,
`p = p11·exp(−g·(h − 11 000)/(R·T))`; `p11`, troposfer formülünün 11 000 m'deki değeridir.

Basınç irtifası ve altimetre, ISA'nın iki katmanlı tersi (`ref` basınç irtifasında 101 325 Pa,
altimetrede QNH):

```
h = (288.15/L)·(1 − (p/ref)^(1/5.25588))                       m   (p ≥ p11_ref, troposfer)
h = 11 000 − (R·216.65/g)·ln(p/p11_ref)                        m   (p < p11_ref, stratosfer)
p11_ref = ref·((288.15 − L·11 000)/288.15)^5.25588             Pa
```

`p11_ref`, referans basıncın 11 000 m'deki karşılığıdır; iki kol bu basınçta süreklidir. Basınç
irtifasında `ref = 101 325 Pa` ve `p11_ref = p11_ISA` olduğu için davranış eskisiyle birebir aynıdır.

Ses altı sıkıştırılabilir dinamik basınç ve tersi:

```
qc        = p0·[(1 + 0.2·(CAS/a0)²)^3.5 − 1]
IAS (CAS) = a0·√(5·[(qc_hat/p0 + 1)^(2/7) − 1]),  qc_hat = max(0, p_pl − p_sl)
```

Mach, ses hızı, TAS, SAT, TAT:

```
M   = √(5·[(qc/ps + 1)^(2/7) − 1])
a   = 38.967854·√T          kt   (T Kelvin)
TAS = M·a
TAT = SAT·(1 + 0.2·M²)      (K; ekranda °C)
```

`qc` ve `ps` Mach hesabında hat basınçlarından alınır (`qc_hat`, `p_sl`); arızalı hat ADC'yi de
yanıltır. Gerçek Mach/TAS ortam `ps` ve gerçek `qc` ile ayrıca verilir.

VSI, statik hat basıncından türetilen irtifanın türevi, birinci dereceden gecikmeli:

```
raw  = clamp((h_line(t) − h_line(t−dt))·60/dt, ±6000)   ft/min
vsi += (raw − vsi)·min(1, dt/τ_vsi)
```

ADC dikey hızı (`adcVsFpm`) gecikmesiz `raw` değeridir; `staticBlocked` durumunda hat donduğu için 0'dır.

## 4. Hat modeli

Her adımda gerçek uçuş durumundan ortam statiği `ps` ve pitot toplam basıncı `pt = ps + qc(CAS)`
hesaplanır.

| Durum | `p_pl` | `p_sl` |
| --- | --- | --- |
| Normal | `pt` | `ps` |
| `pitotInletBlocked` (giriş tıkalı, drenaj açık) | `p_pl += (ps − p_pl)·dt/3` | `ps` |
| `pitotInletDrainBlocked` (ikisi de tıkalı) | arıza anında donar | `ps` |
| `staticBlocked` | `pt` | arıza anında donar |
| `staticLeakCabin` | `pt` | `ps + 0.02·(p_cabin − ps)` |
| alternatif statik | `pt` | `ps − 0.01·qc` |
| buzlanma 45–90 s | `pitotInletBlocked` gibi | `ps` |
| buzlanma ≥ 90 s | 90 s anında donar | `ps` |

Statik önceliği: alternatif statik seçiliyse statik tıkanıklık ve kaçak yok sayılır; hat
`ps − 0.01·qc` olur. Bu, SPEC'teki "`staticBlocked` + alternatif statik seçimi statik hattı
canlandırır (doğru prosedür)" maddesini uygular.

Pitot önceliği: drenaj tıkalıysa (arıza veya buz ≥ 90 s) hat donar; aksi halde giriş tıkalıysa
statik basınca boşalır; ikisi de yoksa `pt` olur.

## 5. SPEC referansları ve motor değerleri

Tablolar SPEC'teki referans sayıları motorun gerçek çıktısıyla karşılaştırır. Yuvarlama dışında
sapma yoktur; her satır en az bir testte doğrulanır.

### 5.1 Atmosfer (ISA, ΔT = 0, P_msl = 1013.25)

| İrtifa | Basınç (motor) | SPEC | Sıcaklık (motor) | SPEC |
| --- | --- | --- | --- | --- |
| 0 ft | 1013.25 hPa | 1013.25 | 15.00 °C | 15 |
| 10 000 ft | 696.82 hPa | ≈ 696.8 | −4.81 °C | ≈ −4.8 |
| 36 089 ft | 226.32 hPa | ≈ 226.3 | −56.50 °C | ≈ −56.5 |
| 40 000 ft | 187.54 hPa | ≈ 187.5 | −56.50 °C | — |
| 45 000 ft | 147.48 hPa | ≈ 147.5 | −56.50 °C | ≈ −56.5 |

### 5.2 Altimetre hataları (gerçek irtifa 10 000 ft, test toleransı ±15 ft)

| Koşul | Motor | SPEC |
| --- | --- | --- |
| ΔT = −20 °C | 10 745.9 ft | ≈ 10 746 |
| ΔT = +20 °C | 9 351.0 ft | ≈ 9 351 |
| P_msl 1003 hPa, QNH 1013.25 | 10 261.8 ft | ≈ 10 262 |
| P_msl 1003 hPa, QNH 1003 | 10 000.0 ft | 10 000 |

### 5.3 FL350 ADC değerleri (ISA, 264 kt CAS)

| Büyüklük | Motor | SPEC |
| --- | --- | --- |
| Mach | 0.7789 | ≈ 0.779 |
| SAT | −54.34 °C | ≈ −54.3 |
| TAT | −27.79 °C | ≈ −27.8 |
| TAS | 449.0 kt | ≈ 449 |
| TAT/SAT | 1.1213 K/K | — |
| Pitot girişi tıkandıktan 30 s sonra SAT_adc ≈ TAT, TAS_adc < 10 kt | 1.81 kt IAS, SAT_adc = TAT | doğrulanır |

### 5.4 Kabin kaçağı ve alternatif statik (FL350, 264 kt)

| Durum | Motor | SPEC |
| --- | --- | --- |
| `staticLeakCabin` ALT sapması | −890.9 ft | ≈ −890 |
| `staticLeakCabin` IAS | 252.61 kt | ≈ 252.6 |
| Alternatif statik ALT sapması (FL350) | +103.8 ft | ≈ +104 |
| Alternatif statik IAS sapması (FL350) | +1.27 kt | ≈ +1.3 |
| Alternatif statik ALT sapması (5000 ft / 250 kt) | +33.9 ft | ≈ +33 |

## 6. Kabuller ve sapmalar

1. **`pitotInletBlocked` 10. saniyede IAS 50.8 kt — SPEC'e uygun.** Değer, hat dinamiğinin tam
   üstel çözümünden (`p_pl = ps + (p_pl0 − ps)·e^(−t/τ)`) gelir ve `advance` adım boyundan
   bağımsızdır. SPEC v2 bu satırı "10 s'de ≈ 51 kt (45–55)" olarak verir; model, testler ve
   tarayıcı denetimi aynı bandı kullanır. Sapma yoktur.
2. **Altimetre stratosferde QNH'yi kullanır (giderildi).** Önceden stratosfer kolu her zaman
   `p11_ISA` referansını kullanıyordu; QNH ≠ 1013.25 iken 36 089 ft dolayında sıçrama oluyordu
   (QNH 1003 ile troposfer kolu 35 877 ft, stratosfer kolu 36 090 ft). Artık `p11_ref`
   referanstan türetilir ve iki kol süreklidir. QNH 1003, ISA ortamında 35 800–36 400 ft taraması
   (100 ft adım): 35 587.7 → 35 687.9 → 35 788.1 → 35 888.3 → 35 988.4 → 36 088.5 → 36 188.5 ft;
   ardışık farklar 100.19, 100.19, 100.19, 100.14, 100.05, 100.00 ft (test bandı 70–130 ft).
   `ref = 101325` ve QNH 1013.25'te sonuç eski formülle 1e-6 ft içinde aynıdır; iki test bunu
   doğrular ve yeni test eski formülle 36 100 ft'te 311.92 ft'lik sıçramayla kırılır.
3. **Altimetre tek ibreli.** Kollsman penceresi QNH'yi gösterir; gerçek uçaktaki çok ibreli/ drum
   okuma modellenmez. SPEC bunu kabul edilen sadeleştirme olarak sayar.
4. **CAS = IAS.** Konum hatası modellenmez; ASI'nin okuduğu değer doğrudan CAS kabul edilir.
5. **TAT sondasında geri kazanım katsayısı 1.** `TAT = SAT·(1 + 0.2·M²)`; gerçek prob 0.95–1.0
   arasındadır.
6. **Sıkıştırılabilirlik modeli ses altı.** Formüller yalnız M < 1 için geçerlidir; CAS hedefi
   60–350 kt ile bu aralıkta tutulur, süpersonik şok modeli yoktur.
7. **ISA sapması yalnızca sıcaklıkta.** Basınç, basınç irtifası ve altimetre standart ISA
   ilişkisini kullanır; ΔT basınç formülüne girmez. TAS yalnızca `a = 38.967854·√T` üzerinden
   SAT'tan etkilenir. SPEC bu davranışı açıkça ister.
8. **Hat basınçları sıfır gecikmeli takip eder** (pitot boşalması ve VSI kapileri hariç); boru
   hacmi ve sıcaklık etkisi modellenmez.
9. **Buzlanma ayrık eşiklerle.** 45 s'de giriş, 90 s'de drenaj; arada kademeli birikim yoktur.
   Isıtma açıksa 20 s'de 90 s buz sıfırlanır. Buz yalnız OAT ≤ +5 °C'de birikir.
10. **`staticLeakCabin` ile alternatif statik farklı katsayı kullanır** (0.02 ve 0.01·qc) ve zıt
    yönde sapar; alternatif statik seçimi `staticBlocked` arızasını geçersiz kılar, kaçak arızası
    ise seçimden bağımsız etkindir.
11. **390 px'te şema kendi kutusunda yatay kayar ve bunu bir ipucu gösterir.** Şema SVG'si 760
    birim genişliğinde sabit ölçekle çizilir (`minWidth: 760`); `.synoptic-section` içindeki
    `overflowX: auto` kabı sayesinde sayfa yatay taşmaz ama şema kendi kutusunda kaydırılır.
    `Synoptic.tsx` kabı `ResizeObserver` ile izler; `scrollWidth > clientWidth` iken şemanın
    altında "← kaydır →" etiketi (`synoptic-scroll-hint`) görünür, taşma yoksa hiç basılmaz.
    Ölçüm: 390 px'te `scrollWidth 760 / clientWidth 364`, ipucu görünür ve SVG yazılarıyla
    çakışmıyor (ipucu SVG'nin 6 px altında); 1440 px'te `scrollWidth = clientWidth = 1006`,
    ipucu yok. Her iki genişlikte `document.scrollWidth ≤ innerWidth`.
12. **`advance` iç adımı 0.5 s.** Büyük `dt` değerleri bölünür; VSI kapileri ve pitot boşalması için
    yeterli çözünürlüktür, adım boyuna duyarlılık testte 1e-6 ft toleransıyla sınanır.

## 7. İçerik ve metin denetimi

`tests/content.test.ts` her rehberli senaryoyu motorda adım adım koşturur, "beklenen belirti"
metnindeki sayıları Türkçe biçimden ayrıştırır ve o adımın motor değerleriyle karşılaştırır. Adım
metinlerindeki her sayının ya senaryo girdisi ya da motordan okunan bir değer olması zorunludur.
Ayrıca hiçbir açıklama metni aktif hat arızasında "hatlar normal" diyemez.

"Soğuk hava ve alçak basınç" senaryosunun amacı ve nedeni, QNH ayarının yalnızca deniz seviyesi
basınç farkının hatasını kapattığını, ISA'dan soğuk havanın yarattığı hatayı kapatmadığını ve soğuk
havada altimetrenin fazla gösterdiğini açıkça yazar. Senaryo adımları ΔT'yi 0'a döndürdüğü için
sayılar (10 745.9 → 10 261.8 → 10 000.0 ft) motorun gerçek çıktısıdır.
