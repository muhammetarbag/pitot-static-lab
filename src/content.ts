import { act, advance, createState, solve } from "./sim/engine.ts";
import type { Action, ProfileId, Readings, State } from "./sim/types.ts";

export interface KonuBolumu {
  id: string;
  baslik: string;
  paragraflar: string[];
  maddeler?: string[];
  formuller?: string[];
}

export const KONU_BOLUMLERI: KonuBolumu[] = [
  {
    id: "mimari",
    baslik: "Pitot-Statik Sistem Mimari",
    paragraflar: [
      "Eğitim uçağında tek pitot tüpü vardır: gövdenin burnunda öne bakan toplam basınç girişi ve alt yüzeyde drenaj deliği bulunur. İki statik port (sol ve sağ gövde) birleşik tek bir statik hatta bağlanır; hat, alternatif statik vanasıyla kabin içi kaynağa geçirilebilir.",
      "Pitot hattı toplam basıncı, statik hat ortam basıncını taşır. Hava hızı göstergesi yalnızca iki hattın farkını okur; altimetre ve VSI yalnızca statik hattı kullanır. ADC ise her iki hattan CAS, Mach, TAS, SAT, TAT ve basınç irtifasını üretir.",
      "Bu yüzden arızanın yeri, hangi göstergenin yanıldığını belirler: pitot hattı bozulursa hız, statik hat bozulursa hem irtifa/VSI hem de hız yanıltır.",
    ],
    maddeler: [
      "Pitot: toplam basınç (giriş + drenaj deliği)",
      "Statik: iki port, birleşik hat, alternatif statik vanası",
      "ASI: p_pitot − p_statik",
      "Altimetre ve VSI: yalnızca statik hat",
      "ADC: iki hattan CAS, Mach, TAS, SAT, TAT, basınç irtifası",
    ],
    formuller: ["pt = ps + qc", "qc_hat = p_pitot − p_statik"],
  },
  {
    id: "isa",
    baslik: "ISA ve Basınç İrtifası",
    paragraflar: [
      "Standart atmosfer troposferde sıcaklığın metre başına 0,0065 K düştüğünü, deniz seviyesinde 15 °C ve 1013,25 hPa olduğunu varsayar. ISA sapması sıcaklığa eklenir; basınç-irtifa ilişkisi standart kalır.",
      "Basınç irtifası, basıncın standart atmosferde karşılık geldiği irtifadır. Altimetre aynı formülü QNH (veya STD'de 1013,25 hPa) ile çözer; bu yüzden QNH ayarı doğrudan göstergeyi kaydırır. Kaba kural: 1 hPa ≈ 27 ft.",
    ],
    formuller: [
      "T = 288,15 − 0,0065·h (K)",
      "p = 101325·(T / 288,15)^5,25588",
      "h = (288,15/0,0065)·[1 − (p/101325)^(1/5,25588)]",
    ],
  },
  {
    id: "hiz",
    baslik: "Hız Türleri: IAS/CAS/Mach/TAS",
    paragraflar: [
      "IAS, ASI'nin gösterdiği değerdir: hatlardan okunan dinamik basınçtan, deniz seviyesi standardıyla çözülür. CAS, alet konum hatası giderilmiş IAS'tir; bu simülasyonda ikisi eşittir.",
      "Mach, dinamik basıncın statik basınca oranından bulunur; TAS ise Mach ile yerel ses hızının çarpımıdır. Yüksek irtifada hava inceldiği için aynı CAS daha büyük bir Mach ve TAS demektir.",
      "FL350'te 264 kt CAS, ISA'da yaklaşık M 0,78 ve 449 kt TAS verir: hız göstergesi ile gerçek hava hızı arasındaki fark buradan gelir.",
    ],
    formuller: [
      "qc = p0·[(1 + 0,2·(CAS/a0)²)^3,5 − 1], p0 = 101325 Pa, a0 = 661,47 kt",
      "IAS = a0·√(5·[(qc_hat/p0 + 1)^(2/7) − 1])",
      "M = √(5·[(qc/ps + 1)^(2/7) − 1])",
      "TAS = M·a, a = 38,967854·√T",
    ],
  },
  {
    id: "sicaklik",
    baslik: "Sıcaklıklar: SAT/TAT",
    paragraflar: [
      "SAT, uçağın içinde bulunduğu havanın gerçek (statik) sıcaklığıdır; ISA'da FL350'de yaklaşık −54 °C'dir. TAT ise gövde yüzeyindeki toplam sıcaklıktır: uçuş hızıyla gelen hava sıkışıp ısındığı için SAT'tan yüksektir.",
      "Fark, Mach sayısının karesiyle büyür. M 0,78'de TAT yaklaşık 1,12·SAT'tır; FL350'de ram rise yaklaşık 26,5 °C olur. TAT sensörü buzlanma değerlendirmesinde ve ADC sıcaklık düzeltmelerinde kullanılır.",
    ],
    formuller: [
      "SAT = T",
      "TAT = SAT·(1 + 0,2·M²)",
      "M 0,78 → FL350'de TAT ≈ SAT + 26,5 °C",
    ],
  },
  {
    id: "arizalar",
    baslik: "Arıza Modları ve Alternatif Statik Prosedürü",
    paragraflar: [
      "Pitot girişi tıkanıp drenaj açık kalırsa hat statik basınca boşalır ve IAS sıfıra iner; altimetre ve VSI doğru kalır. Giriş ve drenaj birlikte tıkanırsa hat basıncı donar ve ASI altimetre gibi davranır: tırmanışta artar, alçalmada azalır.",
      "Statik port tıkanırsa altimetre donar, VSI sıfıra iner; pitot hattı normal olduğu için IAS sahte bir dinamik basınçla okunur: tırmanışta düşük, alçalmada yüksek.",
      "Statik hatta kabin kaçağı olursa ya da alternatif statik seçilirse hat basıncı ps − 0,03·qc olur: altimetre ve IAS bir miktar yüksek okur, seçim anında VSI kısa bir tırmanış gösterir. Alternatif statik, tıkalı statik hattı canlandırdığı için doğru prosedürdür; ancak okumalar bu sapmayı taşır.",
      "Pitot ısıtma arızalıyken buzlanmada (OAT ≤ +5 °C) giriş 45 s sonra tıkanır, drenaj 90 s sonra donar. Isıtma devreye alınırsa buz 20 s içinde çözülür.",
    ],
    maddeler: [
      "Pitot girişi tıkalı + drenaj açık → IAS ≈ 0, irtifa/VSI doğru",
      "Pitot giriş + drenaj tıkalı → ASI altimetre gibi davranır",
      "Statik tıkalı → altimetre donar, VSI 0, IAS tırmanışta düşük",
      "Kabin kaçağı / alternatif statik → altimetre ve IAS yüksek",
      "Pitot ısıtma arızası + buzlanma → önce IAS sıfır, sonra donma davranışı",
    ],
  },
];

export interface SenaryoAdimi {
  metin: string;
  aksiyonlar?: Action[];
  /** Adımdan sonra ilerletilecek süre, saniye. */
  ilerletS?: number;
}

export interface Senaryo {
  id: string;
  baslik: string;
  profil: ProfileId;
  amac: string;
  adimlar: SenaryoAdimi[];
  beklenenBelirti: string;
  nedenAciklamasi: string;
  tamamlandiMi(state: State, readings: Readings): boolean;
}

export const SCENARIOS: Senaryo[] = [
  {
    id: "pitot-giris-tikanmasi",
    baslik: "Pitot girişi tıkanması (drenaj açık)",
    profil: "seyir",
    amac: "FL350 seyirde pitot girişi tıkanıp drenaj açık kaldığında IAS'ın sıfıra indiğini, altimetre ve VSI'nın doğru kaldığını gör.",
    adimlar: [
      { metin: "Seyirde VSI'nın oturmasını bekle.", ilerletS: 2 },
      {
        metin: "Pitot girişinin tıkandığını kabul et; drenaj deliği açık.",
        aksiyonlar: [{ type: "fault", id: "pitotInletBlocked", on: true }],
      },
      { metin: "20 s boyunca IAS'ı izle.", ilerletS: 20 },
      {
        metin: "Altimetre ve VSI'yı kontrol et: değişmediler.",
        ilerletS: 5,
      },
    ],
    beklenenBelirti:
      "IAS yaklaşık 10 s içinde sıfıra iner; altimetre 35 000 ft'te, VSI 0 ft/min'de kalır.",
    nedenAciklamasi:
      "Giriş kapalı ama drenaj açık olduğu için pitot hattındaki basınç statik basınca doğru boşalır (τ = 3 s). İki hat arasındaki fark sıfırlanınca ASI sıfır okur; statik hat etkilenmediği için altimetre ve VSI doğru kalır.",
    tamamlandiMi: (state, readings) =>
      state.faults.pitotInletBlocked &&
      !state.faults.pitotInletDrainBlocked &&
      readings.iasKt < 12 &&
      Math.abs(readings.altFt - 35000) < 50 &&
      Math.abs(readings.vsiFpm) < 5,
  },
  {
    id: "pitot-giris-drenaj-tikanmasi",
    baslik: "Pitot giriş + drenaj tıkanması",
    profil: "tirmanis",
    amac: "Giriş ve drenaj birlikte tıkandığında pitot hattının donduğunu ve ASI'nin altimetre gibi davrandığını gör.",
    adimlar: [
      { metin: "5 000 ft'te 250 kt CAS ile tırmanışa başla.", ilerletS: 1 },
      {
        metin:
          "Pitot girişi ve drenaj deliğinin birlikte tıkandığını kabul et.",
        aksiyonlar: [{ type: "fault", id: "pitotInletDrainBlocked", on: true }],
      },
      { metin: "60 s tırman ve IAS'ı izle.", ilerletS: 60 },
    ],
    beklenenBelirti:
      "Tırmanışta IAS artar (250 kt'ten 300 kt üzerine); uçak gerçekte 250 kt CAS ile tırmanmaya devam eder. Alçalmada aynı arıza IAS'ı düşürür.",
    nedenAciklamasi:
      "Her iki delik de kapalı olduğu için pitot hattındaki basınç arıza anındaki değerde donar; statik hat tırmanışta düşer. Fark (pt − ps) büyüdükçe ASI artar, yani gösterge irtifa değişimini hız gibi okur.",
    tamamlandiMi: (state, readings) =>
      state.faults.pitotInletDrainBlocked &&
      readings.trueVsFpm > 1000 &&
      readings.iasKt > readings.trueCasKt + 30,
  },
  {
    id: "statik-tikanmasi",
    baslik: "Statik port tıkanması ve alternatif statik kurtarma",
    profil: "tirmanis",
    amac: "Statik port tıkandığında altimetrenin donduğunu, VSI'nın sıfıra indiğini ve alternatif statik seçiminin hattı canlandırdığını gör.",
    adimlar: [
      { metin: "Tırmanışta 1 s bekle.", ilerletS: 1 },
      {
        metin: "Her iki statik portun tıkandığını kabul et.",
        aksiyonlar: [{ type: "fault", id: "staticBlocked", on: true }],
      },
      { metin: "30 s tırman: altimetre donar, VSI sıfıra iner.", ilerletS: 30 },
      {
        metin: "Alternatif statik kaynağını seç (doğru prosedür).",
        aksiyonlar: [{ type: "controls", patch: { altStatic: true } }],
      },
      {
        metin: "30 s daha tırman: altimetre yeniden çalışıyor.",
        ilerletS: 30,
      },
    ],
    beklenenBelirti:
      "Tıkanmadan sonra altimetre 5 000 ft'te donar ve VSI 0'a iner; bu sırada uçak gerçekte tırmanmaktadır ve IAS düşük okur. Alternatif statik seçilince altimetre gerçek irtifaya yaklaşır.",
    nedenAciklamasi:
      "Statik hat basıncı donduğu için altimetre sabit kalır ve türev sıfırlandığı için VSI 0 gösterir. Pitot hattı gerçek toplam basıncı taşıdığı için IAS sahte bir farkla okunur: tırmanışta düşük. Alternatif statik vanası hattı kabin basıncına bağlayarak irtifa bilgisini geri kazandırır.",
    tamamlandiMi: (state, readings) =>
      state.faults.staticBlocked &&
      state.controls.altStatic &&
      !readings.staticBlocked &&
      Math.abs(readings.altFt - readings.trueAltFt) < 200,
  },
  {
    id: "kabin-kacagi-alternatif-statik",
    baslik: "Kabin statik kaçağı ve alternatif statik etkisi",
    profil: "seyir",
    amac: "Statik hatta kabin kaçağı ile alternatif statik seçiminin aynı sapmayı verdiğini gör: altimetre ve IAS yüksek, seçim anında kısa tırmanış.",
    adimlar: [
      { metin: "Seyirde VSI'nın oturmasını bekle.", ilerletS: 2 },
      {
        metin: "Alternatif statik kaynağını seç ve VSI'yı izle.",
        aksiyonlar: [{ type: "controls", patch: { altStatic: true } }],
      },
      { metin: "Seçim anındaki VSI tepkisini gözle.", ilerletS: 0.5 },
      {
        metin: "Alternatif statiği kapat.",
        aksiyonlar: [{ type: "controls", patch: { altStatic: false } }],
      },
      {
        metin: "Statik hatta kabin kaçağı oluştuğunu kabul et.",
        aksiyonlar: [{ type: "fault", id: "staticLeakCabin", on: true }],
      },
      {
        metin: "30 s sonra okumaları karşılaştır: aynı sapma.",
        ilerletS: 30,
      },
    ],
    beklenenBelirti:
      "Altimetre 35 000 ft yerine yaklaşık 35 300 ft, IAS 264 kt yerine yaklaşık 268 kt okur; seçim anında VSI kısa süre tırmanış gösterip oturur.",
    nedenAciklamasi:
      "Her iki durumda statik hat basıncı ps − 0,03·qc olur. Düşen hat basıncı altimetreyi yukarı kaydırır ve pitot-statik farkını büyütüp IAS'ı yükseltir. Basınçtaki basamak VSI'da geçici bir tırmanış olarak görünür, kapiler gecikmeyle söner.",
    tamamlandiMi: (state, readings) =>
      (state.controls.altStatic || state.faults.staticLeakCabin) &&
      readings.iasKt > readings.trueCasKt + 2 &&
      readings.altFt > readings.trueAltFt + 200,
  },
  {
    id: "pitot-isitma-buzlanma",
    baslik: "Pitot ısıtma arızası ve buz çözme",
    profil: "seyir",
    amac: "Buzlanmada pitot ısıtma arızalıyken tıkanmayı, ardından ısıtmayı devreye alarak buzun çözülmesini gör.",
    adimlar: [
      {
        metin: "Buzlanma ortamını aç (OAT ≤ +5 °C).",
        aksiyonlar: [{ type: "controls", patch: { icing: true } }],
      },
      {
        metin: "Pitot ısıtmayı kapat.",
        aksiyonlar: [{ type: "controls", patch: { pitotHeat: false } }],
      },
      {
        metin: "Pitot ısıtma arızasını kabul et.",
        aksiyonlar: [{ type: "fault", id: "pitotHeatFail", on: true }],
      },
      { metin: "55 s bekle: giriş buzlandı, IAS düşüyor.", ilerletS: 55 },
      {
        metin: "Drenajın da donduğu 90 s'ye kadar bekle (toplam 95 s).",
        ilerletS: 40,
      },
      {
        metin: "Isıtma arızasını gider.",
        aksiyonlar: [{ type: "fault", id: "pitotHeatFail", on: false }],
      },
      {
        metin: "Pitot ısıtmayı aç.",
        aksiyonlar: [{ type: "controls", patch: { pitotHeat: true } }],
      },
      { metin: "25 s bekle: buz çözülür, IAS normale döner.", ilerletS: 25 },
    ],
    beklenenBelirti:
      "45 s'de giriş tıkanır ve IAS sıfıra iner; 90 s'de drenaj donunca IAS sabitlenir. Isıtma açılınca 20 s içinde buz çözülür ve IAS 264 kt'e döner.",
    nedenAciklamasi:
      "Isıtma çalışmadığı için buz girişte birikir: ilk aşamada drenaj açık kalır, hat statik basınca boşalır ve IAS düşer. Drenaj da donunca hat basıncı donar. Isıtma devreye girince birikim 20 s'de erir ve hatlar normale döner.",
    tamamlandiMi: (state, readings) =>
      state.controls.icing &&
      state.controls.pitotHeat &&
      !state.faults.pitotHeatFail &&
      readings.iceS === 0 &&
      !readings.icingActive &&
      Math.abs(readings.iasKt - readings.trueCasKt) < 1,
  },
  {
    id: "qnh-mach-tas-tat",
    baslik: "QNH/STD altimetre ayarı ve yüksek irtifa hızları",
    profil: "seyir",
    amac: "QNH ayarının altimetreyi nasıl kaydırdığını ve FL350'de Mach, TAS ve TAT ilişkisini gör.",
    adimlar: [
      { metin: "FL350 seyirde VSI otursun.", ilerletS: 2 },
      {
        metin: "STD'den çık, QNH 1030 hPa ayarla.",
        aksiyonlar: [{ type: "controls", patch: { std: false, qnhHpa: 1030 } }],
        ilerletS: 2,
      },
      {
        metin:
          "Altimetre gerçek irtifanın üzerinde; basınç irtifası hâlâ 35 000 ft.",
      },
      {
        metin: "STD'ye dön: altimetre 35 000 ft; Mach, TAS ve TAT oku.",
        aksiyonlar: [{ type: "controls", patch: { std: true } }],
        ilerletS: 2,
      },
      {
        metin:
          "QNH 1009 hPa'ya geç: altimetre düşer, basınç irtifası değişmez.",
        aksiyonlar: [{ type: "controls", patch: { std: false, qnhHpa: 1009 } }],
        ilerletS: 2,
      },
    ],
    beklenenBelirti:
      "QNH 1030'da altimetre 35 300 ft üzerini, QNH 1009'da 35 000 ft altını okur; STD'de tam 35 000 ft. Mach ≈ 0,78, TAS ≈ 449 kt, TAT SAT'tan yaklaşık 26,5 °C yüksek.",
    nedenAciklamasi:
      "Altimetre statik basınçtan QNH referansıyla irtifa hesaplar: QNH yükselirse gösterge yükselir, düşerse alçalır (≈ 27 ft/hPa). Basınç irtifası referans olarak 1013,25 hPa kullandığı için değişmez. Mach dinamik/statik orandan, TAS Mach × ses hızından, TAT ise SAT·(1 + 0,2·M²) bağıntısından gelir.",
    tamamlandiMi: (state, readings) =>
      !state.controls.std &&
      state.controls.qnhHpa === 1009 &&
      readings.altFt < readings.trueAltFt - 50 &&
      Math.abs(readings.adcPressAltFt - 35000) < 60 &&
      readings.adcMach > 0.75 &&
      readings.adcTasKt > 430 &&
      readings.tatC > readings.satC + 20,
  },
];

/**
 * Senaryoyu motor üzerinde baştan sona (veya ilk `adimSayisi` adımı) koşturur.
 * Deterministik ve saftır; arayüzdeki "Senaryoyu Başlat" ile aynı adımları uygular.
 */
export function runScenario(
  scenario: Senaryo,
  adimSayisi: number = scenario.adimlar.length,
): { state: State; readings: Readings } {
  let state = createState(scenario.profil);
  const sinir = Math.max(0, Math.min(adimSayisi, scenario.adimlar.length));
  for (const adim of scenario.adimlar.slice(0, sinir)) {
    for (const aksiyon of adim.aksiyonlar ?? []) state = act(state, aksiyon);
    if (adim.ilerletS) state = advance(state, adim.ilerletS);
  }
  return { state, readings: solve(state) };
}
