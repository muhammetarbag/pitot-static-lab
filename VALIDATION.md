# VALIDATION — Pitot-Static Lab · ATA 34

Bu belge `src/sim/` altındaki simülasyon motorunun hangi formülleri, sabitleri ve kabulleri
kullandığını, `tests/model.test.ts` içindeki sayısal doğrulamayı ve SPEC'ten bilinçli sapmaları
kaydeder. Motor saf TypeScript'tir, React'e bağımlı değildir ve rastgelelik içermez; aynı girdi ve
aynı `dt` dizisi her zaman aynı okumayı verir.

## 1. Sabitler

| Sabit | Değer | Kaynak |
| --- | --- | --- |
| Deniz seviyesi sıcaklığı `T0` | 288.15 K (15 °C) | ISA |
| Sıcaklık gradyanı `L` | 0.0065 K/m | ISA troposfer |
| Deniz seviyesi basıncı `p0` | 101 325 Pa | ISA |
| ISA üssü | 5.25588 | SPEC |
| Deniz seviyesi ses hızı `a0` | 661.47 kt | SPEC |
| 1 ft | 0.3048 m | — |
| STD QNH | 1013.25 hPa | SPEC |
| Pitot hat zaman sabiti `τ_pitot` | 3 s | SPEC (`pitotInletBlocked`) |
| VSI kapiler zaman sabiti `τ_vsi` | 6 s | SPEC |
| Buzlanma eşikleri | 45 s giriş, 90 s drenaj | SPEC |
| Buz çözülme süresi | 20 s | SPEC |
| Buzlanma ortamı eşiği | OAT ≤ +5 °C | SPEC |
| Statik kaçak/alternatif statik sapması | Δp = 0.03·qc | SPEC |
| Yükseklik tavanı | 60 000 ft | motor sınırı |
| VSI gösterim sınırı | ±6 000 ft/min | motor sınırı |
| CAS yaklaşma oranı | 5 kt/s | motor kabulü |
| Varsayılan dikey hız | ±1 800 ft/min | profil değeri |

## 2. Formüller

ISA troposfer (h ≤ 11 000 m):

```
T  = 288.15 − 0.0065·h            K
p  = 101325·(T/288.15)^5.25588    Pa
```

ISA sapması (ΔISA, °C) yalnızca sıcaklığa eklenir: `T = T_ISA(h) + ΔISA`. Basınç-irtifa ilişkisi
standart kalır, yani `p` hesabında sapma kullanılmaz. Bu, SPEC'teki "ISA sapması bir kontrol olarak
T'ye eklenir; basınç-irtifa ilişkisi standart kalır" ifadesinin doğrudan uygulamasıdır.

Basınç irtifası:

```
h = (288.15/0.0065)·(1 − (p/101325)^(1/5.25588))   m,  ft = m/0.3048
```

Altimetre aynı formülü QNH ile kullanır: `h = (288.15/0.0065)·(1 − (p_sl/QNH)^(1/5.25588))`.
STD seçiliyken QNH = 101 325 Pa.

Ses altı sıkıştırılabilir dinamik basınç ve tersi:

```
qc        = p0·[(1 + 0.2·(CAS/a0)²)^3.5 − 1]
IAS (CAS) = a0·√(5·[(qc_hat/p0 + 1)^(2/7) − 1]),  qc_hat = max(0, p_pl − p_sl)
```

Mach, ses hızı, TAS, SAT, TAT:

```
M   = √(5·[(qc/ps + 1)^(2/7) − 1])
a   = 38.967854·√T          kt
TAS = M·a
SAT = T
TAT = SAT·(1 + 0.2·M²)      (K; ekranda °C)
```

`qc` ve `ps` Mach hesabında hat basınçlarından alınır: `qc_hat`, `p_sl`. Böylece arızalı hat ADC'yi de
yanıltır, tıpkı gerçek uçakta olduğu gibi. Gerçek Mach/TAS ise ortam `ps` ve gerçek `qc` ile hesaplanıp
`trueMach` / `trueTasKt` olarak ayrıca verilir.

VSI, statik hat basıncından türetilen irtifanın türevi, birinci dereceden gecikmeli:

```
raw  = clamp((h_line(t) − h_line(t−dt))·60/dt, ±6000)   ft/min
vsi += (raw − vsi)·min(1, dt/τ_vsi)
```

ADC dikey hızı (`adcVsFpm`) gecikmesiz `raw` değeridir.

## 3. Hat modeli

Her adımda gerçek uçuş durumundan ortam statiği `ps = ISA(alt)` ve pitot toplam basıncı
`pt = ps + qc(CAS)` hesaplanır.

| Durum | `p_pl` | `p_sl` |
| --- | --- | --- |
| Normal | `pt` | `ps` |
| `pitotInletBlocked` | `p_pl += (ps − p_pl)·dt/3` | `ps` |
| `pitotInletDrainBlocked` | arıza anında donar | `ps` |
| `staticBlocked` | `pt` | arıza anında donar |
| `staticLeakCabin` | `pt` | `ps − 0.03·qc` |
| alternatif statik | `pt` | `ps − 0.03·qc` |
| buzlanma 45–90 s | `pitotInletBlocked` gibi | `ps` |
| buzlanma ≥ 90 s | 90 s anında donar | `ps` |

Statik hattın önceliği: alternatif statik seçiliyse statik tıkanıklık ve kaçak yok sayılır; hat
`ps − 0.03·qc` olur. Bu, SPEC'teki "`staticBlocked` + alternatif statik seçimi statik hattı yeniden
canlandırır (doğru prosedür)" maddesini uygular. `staticBlocked` kapatıldığında donmuş basınç temizlenir.

Pitot hattı önceliği: drenaj tıkalıysa (arıza veya buz ≥ 90 s) hat donar; aksi halde giriş tıkalıysa
statik basınca boşalır; ikisi de yoksa `pt` olur.

## 4. Uçuş dinamiği

Uçak hedef irtifaya ve hedef CAS'a sabit oranla yaklaşır:

- İrtifa: `|Δalt| ≤ |targetVsFpm|·dt/60`; hedefe varınca `vsFpm = 0`.
- CAS: `|ΔCAS| ≤ 5 kt/s`.
- Hedef dikey hız 0 ise ve irtifa farkı varsa varsayılan 1 800 ft/min kullanılır.

`advance(state, dt)` büyük `dt` değerlerini 0.5 s'lik iç adımlara böler; böylece `advance(s, 20)` ile
yirmi kez `advance(s, 1)` benzer sonucu verir (test 22). Bu, doğrusal olmayan hat dinamiğinde
adım boyutuna duyarlılığı azaltır. Kalan küçük fark kabul edilebilir; testte 1e-6 ft toleransıyla
doğrulanır.

## 5. Referans değer karşılaştırmaları

`tests/model.test.ts` şu değerleri doğrular (tümü gerçek çalıştırma çıktısıdır):

| Büyüklük | Beklenen | Tolerans | Test |
| --- | --- | --- | --- |
| Deniz seviyesi basıncı | 1013.25 hPa | 1e-6 | 1 |
| Deniz seviyesi sıcaklığı | 15 °C | 1e-9 | 1 |
| 3048 m (10 000 ft) basıncı | 696.82 hPa | 0.1 | 2 |
| 3048 m sıcaklığı | −4.812 °C | 0.05 | 2 |
| Basınç irtifası gidiş-dönüş | 10 000 ft | 0.01 | 4 |
| CAS↔qc gidiş-dönüş (0…350 kt) | aynı CAS | 1e-9 | 5 |
| FL350, 264 kt CAS → Mach | 0.7789 | 0.002 | 6 |
| FL350 ISA TAS | 449 kt | 1.5 | 6 |
| Deniz seviyesi ses hızı | 661.4 kt | 1 | 6 |
| TAT/SAT oranı, M0.8 | 1.128 | 1e-6 | 7 |
| Normal IAS = CAS | 264 kt | 0.01 | 8 |
| QNH kaydırması | ≈ 27 ft/hPa | 40 ft | 9 |
| Tırmanış 60 s | 6 800 ft | 1 | 10 |
| VSI (tırmanış) | 1 800 ft/min | 2 | 10 |

### 5.1 SPEC ile sayısal fark

SPEC "10 000 ft (3048 m) ≈ 696.8 hPa" der; tam ISA hesabı 696.816 hPa verir (≈ −4.81 °C). Bu bir
yuvarlama farkıdır, formül farkı değildir. Test 696.8 ± 0.1 hPa aralığını kullanır.

SPEC "FL350, M0.78, ISA'da TAS ≈ 449 kt" der. ISA'da FL350 (10 668 m) sıcaklığı −54.34 °C olup
M0.78 için TAS = 0.78 × 576.6 ≈ 449.8 kt olur. Motorda 264 kt CAS, FL350 ISA'da M0.7789 → TAS
448.96 kt verir; test ±1.5 kt toleransla 449 kt'ı doğrular.

## 6. Kabuller ve sapmalar

1. **ISA sapması yalnızca sıcaklıkta.** Basınç, basınç irtifası ve altimetre standart ISA ilişkisini
   kullanır. Gerçek bir uçakta sıcaklık sapması yoğunluğu, dolayısıyla TAS'ı etkiler; bu motorda TAS
   yalnızca `a = 38.967854·√T` üzerinden SAT'tan etkilenir, basınç-irtifa ilişkisi değişmez. SPEC bu
   davranışı açıkça ister.
2. **Geri kazanım katsayısı 1.** TAT = SAT·(1 + 0.2·M²), SPEC'teki gibi; gerçek uçakta prob
   geri kazanım katsayısı 0.95–1.0 arasındadır.
3. **Sıkıştırılabilirlik modeli ses altı.** Formüller yalnızca ses altı (M < 1) için geçerlidir;
   süpersonik şok modeli yoktur. Bu eğitim uçağı için kapsam dışıdır.
4. **Hat basınçları sıfır gecikmeli takip eder** (pitot boşalması ve VSI kapileri hariç). Gerçek
   boru hacmi ve sıcaklık etkisi modellenmez.
5. **Buzlanma zamanlaması ayrık eşiklerle.** 45 s'de giriş, 90 s'de drenaj; arada kademeli buz
   birikimi yoktur. Isıtma açıksa buz 90/20 = 4.5 s'de bir saniye buz süresi azaltacak hızda çözülür
   (20 s'de 90 s buz sıfırlanır).
6. **Buzlanma yalnızca OAT ≤ +5 °C'de birikir.** Sıcak ortamda `iceS` sıfırlanır ve arıza
   `pitotHeatFail` açık olsa bile tıkanma oluşmaz. Test 20 bunu doğrular.
7. **Buzlanma ısıtma arızasına bağlı değildir.** `icing` açıkken `pitotHeat` da açıksa tıkanma
   olmaz; `pitotHeatFail` arızası ısıtmayı devre dışı bırakır. `pitotHeatFail` tek başına buzlanma
   olmadan etkisizdir.
8. **Yükseklik tavanı 60 000 ft, VSI sınırı ±6 000 ft/min, CAS hedefi 0–600 kt.** Bunlar motor
   güvenlik sınırlarıdır, fiziksel modelin parçası değildir.
9. **`advance` iç adımı 0.5 s.** Büyük `dt` değerleri bölünür; `advance` bir karede 0.5 s'lik
   adımlarla ilerler, bu da VSI kapileri ve pitot boşalması için yeterli çözünürlüktür.
10. **`staticLeakCabin` ile alternatif statik aynı basınç formülünü kullanır** (`ps − 0.03·qc`), ancak
    alternatif statik seçimi `staticBlocked` arızasını geçersiz kılar; kaçak arızası ise seçimden
    bağımsız olarak etkindir.

## 7. Doğrulama durumu

- `npm test`: 24 test, 0 hata (Node 22.23.3, `node --test`).
- `npm run typecheck`: hatasız (`tsc --noEmit`, `strict`).
- `npm run format:check`: hatasız (Prettier 3.8.1).
- Motorun sayısal çıktıları testlerde sabit referanslara karşı doğrulanmıştır; arayüz bu değerleri
  ayrıca görselleştirir.
