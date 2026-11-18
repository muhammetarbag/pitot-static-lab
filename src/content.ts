import {
  ALT_STATIC_ERR_FACTOR,
  CABIN_ALT_MAX_FT,
  FT_M,
  ICE_DRAIN_S,
  ICE_INLET_S,
  ICE_THAW_S,
  STATIC_LEAK_FACTOR,
  TAU_PITOT_S,
  act,
  advance,
  createState,
  isaPressurePa,
  isaTemperatureK,
  solve,
} from "./sim/engine.ts";
import { FAULT_BY_ID } from "./sim/catalog.ts";
import type { Action, ProfileId, Readings, State } from "./sim/types.ts";

/** Türkçe ondalık virgül ve binlik boşluk: 5030 → "5 030", 1013.25 → "1 013,25". */
export function trSayi(deger: number, basamak = 0): string {
  const metin = Math.abs(deger).toFixed(basamak);
  const [tam, kesir] = metin.split(".");
  let gruplu = "";
  for (let i = 0; i < tam.length; i += 1) {
    if (i > 0 && (tam.length - i) % 3 === 0) gruplu += " ";
    gruplu += tam[i];
  }
  return `${deger < 0 ? "−" : ""}${gruplu}${kesir ? `,${kesir}` : ""}`;
}

type SayisalOkuma = {
  [K in keyof Readings]-?: Readings[K] extends number ? K : never;
}[keyof Readings];

/** Motordan okunan sayısal alanlar ve senaryo metinleri için türetilmiş değerler. */
export type OkumaAlani =
  | SayisalOkuma
  | "tatOranK"
  | "ramRiseC"
  | "altHatasiFt"
  | "iasHatasiKt";

export function okumaDegeri(r: Readings, alan: OkumaAlani): number {
  switch (alan) {
    case "tatOranK":
      return (r.tatC + 273.15) / (r.satC + 273.15);
    case "ramRiseC":
      return r.tatC - r.satC;
    case "altHatasiFt":
      return r.altFt - r.trueAltFt;
    case "iasHatasiKt":
      return r.iasKt - r.trueCasKt;
    default:
      return r[alan];
  }
}

/** FL350 seyir referansı (ISA, 264 kt CAS); konu anlatımındaki sayılar buradan üretilir. */
export const SEYIR_REFERANSI: Readings = solve(createState("seyir"));

const isa10hPa = isaPressurePa(10000 * FT_M) / 100;
const isa10C = isaTemperatureK(10000 * FT_M) - 273.15;
const ref = SEYIR_REFERANSI;
const refOran = okumaDegeri(ref, "tatOranK");
const refRam = okumaDegeri(ref, "ramRiseC");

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
      "Bu laboratuvar basınçlandırılmış, transport kategorisinde bir jeti modeller: tek pitot tüpü (öne bakan toplam basınç girişi ve alt yüzeyde drenaj deliği), sol ve sağ statik portlar (birleşik tek statik hat), dış alternatif statik portlar (vana ile seçilir), tek ADC ve pitot hattından bağımsız ayrı bir TAT sondası.",
      "Gerçek uçaklardaki üçlü yedekleme ve standby göstergeler bu laboratuvarın kapsamı dışındadır; burada ASI, altimetre ve VSI tek ADC'ye bağlıdır.",
      "ADC basıncı pitot ve statik hatlardan, sıcaklığı TAT sondasından alır: SAT_adc = TAT/(1 + 0,2·M_adc²), TAS_adc = M_adc·a(SAT_adc). Pitot arızasında ADC'nin Mach'ı yanlış hesaplandığı için SAT_adc ve TAS_adc de yanlış olur; TAT sondası gerçek toplam sıcaklığı ölçmeye devam ettiği için TAT doğru kalır.",
      "Bu yüzden arızanın yeri, hangi göstergenin yanıldığını belirler: pitot hattı bozulursa hız ve ADC'nin hız/sıcaklık türevleri, statik hat bozulursa irtifa, VSI ve IAS birlikte yanıltır.",
    ],
    maddeler: [
      "Pitot: toplam basınç (giriş + drenaj deliği)",
      "Statik: sol/sağ port, birleşik hat, alternatif statik vanası",
      "ASI: p_pitot − p_statik",
      "Altimetre ve VSI: yalnızca statik hat",
      "ADC: basınç hatlardan, sıcaklık TAT sondasından",
    ],
    formuller: ["pt = ps + qc", "qc_hat = p_pitot − p_statik"],
  },
  {
    id: "isa",
    baslik: "ISA, Basınç İrtifası ve Altimetre Hatası",
    paragraflar: [
      `Standart atmosfer troposferde sıcaklığın metre başına 0,0065 K düştüğünü, deniz seviyesinde 15 °C ve 1013,25 hPa olduğunu varsayar. ISA'da 10 000 ft ≈ ${trSayi(isa10hPa, 1)} hPa / ${trSayi(isa10C, 1)} °C'dir.`,
      "Basınç irtifası, basıncın standart atmosferde karşılık geldiği irtifadır. Altimetre aynı formülü QNH (STD'de 1013,25 hPa) referansıyla çözer; bu yüzden QNH ayarı göstergeyi doğrudan kaydırır. Kaba kural: 1 hPa ≈ 27 ft.",
      "Gerçek basınç ISA'nın beklediğinden düşükse (ΔT negatif ya da gerçek deniz seviyesi basıncı 1013,25 hPa'nın altında) hat basıncı da düşük olur ve altimetre fazla gösterir. Soğuk havada ve alçak basınca doğru uçarken \"yüksekten alçağa, aşağıya bak\" kuralı buradan gelir.",
    ],
    formuller: [
      "T = 288,15 − 0,0065·h (K)",
      "p = P_msl·(T/T0')^5,25588",
      "h = (288,15/0,0065)·[1 − (p/QNH)^(1/5,25588)]",
    ],
  },
  {
    id: "hiz",
    baslik: "Hız Türleri: IAS/CAS/Mach/TAS",
    paragraflar: [
      "IAS, ASI'nin gösterdiği değerdir: hatlardan okunan dinamik basınçtan deniz seviyesi standardıyla çözülür. CAS, konum hatası giderilmiş IAS'tir; bu simülasyonda ikisi eşittir.",
      "Mach, dinamik basıncın statik basınca oranından bulunur; TAS ise Mach ile yerel ses hızının çarpımıdır. Yüksek irtifada hava inceldiği için aynı CAS daha büyük bir Mach ve TAS demektir.",
      `FL350'de 264 kt CAS, ISA'da M ${trSayi(ref.adcMach, 3)} ve ${trSayi(ref.adcTasKt)} kt TAS verir; SAT ${trSayi(ref.satC, 1)} °C, TAT ${trSayi(ref.tatC, 1)} °C'dir. Hız göstergesi ile gerçek hava hızı arasındaki fark buradan gelir.`,
    ],
    formuller: [
      "qc = p0·[(1 + 0,2·(CAS/a0)²)^3,5 − 1], p0 = 101325 Pa, a0 = 661,47 kt",
      "IAS = a0·√(5·[(qc_hat/p0 + 1)^(2/7) − 1])",
      "M = √(5·[(qc/ps + 1)^(2/7) − 1])",
      "TAS = M·a, a = 38,967854·√SAT (SAT Kelvin)",
    ],
  },
  {
    id: "sicaklik",
    baslik: "Sıcaklıklar: SAT/TAT ve ADC",
    paragraflar: [
      `SAT, uçağın içinde bulunduğu havanın statik sıcaklığıdır; ISA'da FL350'de ${trSayi(ref.satC, 1)} °C'dir. TAT, gövde yüzeyindeki toplam sıcaklıktır: uçuş hızıyla gelen hava sıkışıp ısındığı için SAT'tan yüksektir.`,
      `TAT = SAT·(1 + 0,2·M²) bağıntısındaki sıcaklıklar Kelvin cinsindendir; oran da Kelvin cinsinden yazılır: M ${trSayi(ref.adcMach, 3)} için TAT/SAT = ${trSayi(refOran, 3)} K/K ve ram rise ${trSayi(refRam, 1)} °C'dir.`,
      "TAT sondası pitot hattından bağımsızdır ve gerçek TAT'ı ölçer. ADC sıcaklığı bu sondadan ve kendi Mach'ından türetir; pitot arızasında Mach yanlış olduğu için SAT_adc ve TAS_adc yanlış olur, TAT doğru kalır.",
    ],
    formuller: [
      "SAT = T (statik sıcaklık)",
      "TAT = SAT·(1 + 0,2·M²) (Kelvin)",
      "TAT/SAT = 1 + 0,2·M² (Kelvin cinsinden oran)",
      "SAT_adc = TAT/(1 + 0,2·M_adc²)",
    ],
  },
  {
    id: "arizalar",
    baslik: "Arıza Modları ve Alternatif Statik Prosedürü",
    paragraflar: [
      `${FAULT_BY_ID.pitotInletBlocked.ad}: giriş tıkanır, drenaj açık kalır; hat statik basınca doğru boşalır (τ = ${TAU_PITOT_S} s) ve IAS sıfıra yaklaşır, altimetre ve VSI doğru kalır. ${FAULT_BY_ID.pitotInletDrainBlocked.ad}: hat basıncı arıza anındaki değerde donar ve ASI altimetre gibi davranır; tırmanışta artar, alçalmada azalır.`,
      `${FAULT_BY_ID.staticBlocked.ad}: altimetre donar, VSI sıfıra iner; pitot hattı normal olduğu için IAS sahte bir farkla okunur, tırmanışta düşük, alçalmada yüksek. Statik port tıkalıyken alternatif statik seçilirse hat canlanır; kalan hata yalnızca dış portların küçük konum hatasıdır.`,
      `${FAULT_BY_ID.staticLeakCabin.ad}: hat basıncı ps + ${trSayi(STATIC_LEAK_FACTOR, 2)}·(p_cabin − ps) olur. FL350'de kabin irtifası ${trSayi(CABIN_ALT_MAX_FT)} ft olduğu için hat basıncı yükselir ve altimetre ile IAS düşük okur; sızıntı anında VSI kısa bir alçalma gösterir. Alternatif statik portlar ise ps − ${trSayi(ALT_STATIC_ERR_FACTOR, 2)}·qc verir: altimetre ve IAS biraz yüksek okur, seçim anında VSI kısa bir tırmanış gösterir. İki durum aynı yönde sapmaz.`,
      `${FAULT_BY_ID.pitotHeatFail.ad}: buzlanmada (OAT ≤ +5 °C) ${ICE_INLET_S} s sonra giriş tıkanır, ${ICE_DRAIN_S} s sonra drenaj da donar; ısıtma çalışıyorsa buz ${ICE_THAW_S} s içinde çözülür. Yalnız drenajın tıkanması (giriş açık) ASI'yi bozmaz; bu bir arıza modu değil, dikkat edilmesi gereken bir durumdur.`,
    ],
    maddeler: [
      `${FAULT_BY_ID.pitotInletBlocked.ad} (drenaj açık) → ${FAULT_BY_ID.pitotInletBlocked.belirti}`,
      `${FAULT_BY_ID.pitotInletDrainBlocked.ad} → ${FAULT_BY_ID.pitotInletDrainBlocked.belirti}`,
      `${FAULT_BY_ID.staticBlocked.ad} → ${FAULT_BY_ID.staticBlocked.belirti}`,
      `${FAULT_BY_ID.staticLeakCabin.ad} → ${FAULT_BY_ID.staticLeakCabin.belirti}`,
      `${FAULT_BY_ID.pitotHeatFail.ad} → ${FAULT_BY_ID.pitotHeatFail.belirti}`,
    ],
  },
];

function trIsaretli(deger: number, basamak = 0): string {
  const metin = trSayi(deger, basamak);
  return deger >= 0 ? `+${metin}` : metin;
}

export interface SenaryoAdimi {
  metin: string;
  aksiyonlar?: Action[];
  /** Adımdan sonra ilerletilecek süre, saniye. */
  ilerletS?: number;
}

/** Senaryo tanımında adım metni, o adım sonundaki okumadan üretilebilir. */
interface SenaryoAdimiTanim {
  metin: string | ((okuma: Readings) => string);
  aksiyonlar?: Action[];
  ilerletS?: number;
}

/**
 * "Beklenen belirti" içindeki bir ölçüm: hangi adım sonunda, hangi okuma alanı,
 * hangi etiketle ve kaç ondalıkla yazılacağı. Metindeki sayı bu tanımdan üretilir,
 * böylece metin ile motor değeri ayrı yerlerde elle tutulmaz.
 */
export interface Olcum {
  adim: number;
  alan: OkumaAlani;
  etiket: string;
  basamak?: number;
  birim: string;
  isaretliMi?: boolean;
}

export interface Senaryo {
  id: string;
  baslik: string;
  profil: ProfileId;
  amac: string;
  adimlar: SenaryoAdimi[];
  olcumler: Olcum[];
  /** Adım sonundaki ölçümlerin metinleri; sayılar `olcumler`den üretilir. */
  beklenenOkumalar: { adim: number; metin: string }[];
  beklenenBelirti: string;
  nedenAciklamasi: string;
  tamamlandiMi(state: State, readings: Readings): boolean;
}

interface SenaryoTanim {
  id: string;
  baslik: string;
  profil: ProfileId;
  amac: string;
  adimlar: SenaryoAdimiTanim[];
  olcumler: Olcum[];
  neden: (okumalar: readonly Readings[]) => string;
  tamamlandiMi: (state: State, readings: Readings) => boolean;
}

function olcumMetni(olcum: Olcum, okuma: Readings): string {
  const deger = okumaDegeri(okuma, olcum.alan);
  const sayi = olcum.isaretliMi
    ? trIsaretli(deger, olcum.basamak ?? 0)
    : trSayi(deger, olcum.basamak ?? 0);
  return olcum.birim
    ? `${olcum.etiket} ${sayi} ${olcum.birim}`
    : `${olcum.etiket} ${sayi}`;
}

/** Tanımı, adımları motorda koşturarak metinleri üretilmiş senaryoya çevirir. */
function senaryoOlustur(tanim: SenaryoTanim): Senaryo {
  let state = createState(tanim.profil);
  const okumalar: Readings[] = [];
  const adimlar = tanim.adimlar.map((adim) => {
    for (const aksiyon of adim.aksiyonlar ?? []) state = act(state, aksiyon);
    if (adim.ilerletS) state = advance(state, adim.ilerletS);
    const okuma = solve(state);
    okumalar.push(okuma);
    return {
      metin: typeof adim.metin === "string" ? adim.metin : adim.metin(okuma),
      aksiyonlar: adim.aksiyonlar,
      ilerletS: adim.ilerletS,
    };
  });
  const adimSiralari = [...new Set(tanim.olcumler.map((o) => o.adim))];
  const beklenenOkumalar = adimSiralari.map((adim) => ({
    adim,
    metin: tanim.olcumler
      .filter((olcum) => olcum.adim === adim)
      .map((olcum) => olcumMetni(olcum, okumalar[adim]))
      .join("; "),
  }));
  return {
    id: tanim.id,
    baslik: tanim.baslik,
    profil: tanim.profil,
    amac: tanim.amac,
    adimlar,
    olcumler: tanim.olcumler,
    beklenenOkumalar,
    beklenenBelirti: `${beklenenOkumalar.map((o) => o.metin).join("; ")}.`,
    nedenAciklamasi: tanim.neden(okumalar),
    tamamlandiMi: tanim.tamamlandiMi,
  };
}

const SENARYO_TANIMLARI: SenaryoTanim[] = [
  {
    id: "pitot-giris-tikanmasi",
    baslik: "Pitot girişi tıkanması (drenaj açık)",
    profil: "seyir",
    amac: "FL350 seyirde pitot girişi tıkanıp drenaj açık kaldığında IAS'ın sıfıra indiğini, altimetre ve VSI'nın doğru kaldığını gör.",
    adimlar: [
      { metin: "Seyirde uçağın VSI'sı otursun.", ilerletS: 2 },
      {
        metin:
          "Pitot girişinin tıkandığını, drenaj deliğinin açık kaldığını kabul et.",
        aksiyonlar: [{ type: "fault", id: "pitotInletBlocked", on: true }],
      },
      {
        metin: (r) =>
          `IAS ${trSayi(r.iasKt, 1)} kt'e indi; altimetre ${trSayi(r.altFt)} ft, VSI ${trSayi(r.vsiFpm)} ft/min. ADC'nin SAT_adc değeri ${trSayi(r.satAdcC, 1)} °C'ye çıktı.`,
        ilerletS: 10,
      },
      {
        metin: (r) => `IAS ${trSayi(r.iasKt, 1)} kt; altimetre değişmedi.`,
        ilerletS: 10,
      },
      {
        metin: (r) =>
          `IAS ${trSayi(r.iasKt, 1)} kt'e oturdu; TAT ${trSayi(r.tatC, 1)} °C doğru, ADC'nin SAT_adc değeri ${trSayi(r.satAdcC, 1)} °C ile TAT'a eşitlendi.`,
        ilerletS: 10,
      },
    ],
    olcumler: [
      {
        adim: 2,
        alan: "iasKt",
        etiket: "giriş tıkandıktan 10 s sonra IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 3,
        alan: "iasKt",
        etiket: "20 s sonra IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 4,
        alan: "iasKt",
        etiket: "30 s sonra IAS",
        basamak: 1,
        birim: "kt",
      },
      { adim: 4, alan: "altFt", etiket: "altimetre", birim: "ft" },
      { adim: 4, alan: "vsiFpm", etiket: "VSI", birim: "ft/min" },
      { adim: 4, alan: "tatC", etiket: "TAT", basamak: 1, birim: "°C" },
    ],
    neden: (r) =>
      `Pitot girişi kapalı ama drenaj açık olduğu için hat basıncı statik basınca doğru boşalıyor (τ = ${TAU_PITOT_S} s); IAS ${trSayi(r[4].iasKt, 1)} kt'e iniyor. Statik hat etkilenmediği için altimetre ${trSayi(r[4].altFt)} ft'te ve VSI ${trSayi(r[4].vsiFpm)} ft/min'de kalıyor. ADC Mach'ı düştüğü için SAT_adc TAT'a yaklaşıyor; TAT sondası gerçek toplam sıcaklığı, ${trSayi(r[4].tatC, 1)} °C, ölçmeye devam ediyor.`,
    tamamlandiMi: (state, readings) =>
      state.faults.pitotInletBlocked &&
      !state.faults.pitotInletDrainBlocked &&
      readings.iasKt < 3 &&
      readings.altFt > 34900 &&
      Math.abs(readings.vsiFpm) < 5,
  },
  {
    id: "pitot-giris-drenaj-tikanmasi",
    baslik: "Pitot giriş ve drenaj tıkanması",
    profil: "tirmanis",
    amac: "Giriş ve drenaj birlikte tıkandığında pitot hattının donduğunu ve ASI'nin altimetre gibi davrandığını gör.",
    adimlar: [
      {
        metin: (r) =>
          `${trSayi(r.trueAltFt)} ft'te ${trSayi(r.trueCasKt)} kt CAS ile tırmanışa başla.`,
        ilerletS: 1,
      },
      {
        metin:
          "Pitot girişinin ve drenaj deliğinin birlikte tıkandığını kabul et.",
        aksiyonlar: [{ type: "fault", id: "pitotInletDrainBlocked", on: true }],
      },
      {
        metin: (r) =>
          `Tırmanmaya devam et: IAS ${trSayi(r.iasKt, 1)} kt okur, gerçek CAS ${trSayi(r.trueCasKt)} kt; altimetre ${trSayi(r.altFt)} ft.`,
        ilerletS: 60,
      },
    ],
    olcumler: [
      {
        adim: 2,
        alan: "iasKt",
        etiket: "tırmanışta IAS",
        basamak: 1,
        birim: "kt",
      },
      { adim: 2, alan: "trueCasKt", etiket: "gerçek CAS", birim: "kt" },
      { adim: 2, alan: "altFt", etiket: "altimetre", birim: "ft" },
    ],
    neden: (r) =>
      `Her iki delik de kapalı olduğu için pitot hattındaki basınç arıza anındaki değerde donar; statik hat tırmanışta düşer. Fark büyüdükçe IAS ${trSayi(r[2].iasKt, 1)} kt'e çıkar, oysa gerçek CAS ${trSayi(r[2].trueCasKt)} kt'tir: gösterge irtifa değişimini hız gibi okur. Alçalmada aynı arıza IAS'ı düşürür.`,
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
      {
        metin: (r) => `${trSayi(r.trueAltFt)} ft'te tırmanışta bekle.`,
        ilerletS: 1,
      },
      {
        metin: "Her iki statik portun tıkandığını kabul et.",
        aksiyonlar: [{ type: "fault", id: "staticBlocked", on: true }],
      },
      {
        metin: (r) =>
          `Tırmanmaya devam et: altimetre ${trSayi(r.altFt)} ft'te dondu, VSI ${trSayi(r.vsiFpm)} ft/min; IAS ${trSayi(r.iasKt, 1)} kt okur ama uçak gerçekte ${trSayi(r.trueAltFt)} ft'te.`,
        ilerletS: 30,
      },
      {
        metin: "Alternatif statik kaynağını seç (doğru prosedür).",
        aksiyonlar: [{ type: "controls", patch: { altStatic: true } }],
      },
      {
        metin: (r) =>
          `Tırmanmaya devam et: altimetre ${trSayi(r.altFt)} ft, gerçek irtifa ${trSayi(r.trueAltFt)} ft; IAS ${trSayi(r.iasKt, 1)} kt.`,
        ilerletS: 30,
      },
    ],
    olcumler: [
      { adim: 2, alan: "altFt", etiket: "tıkanmada altimetre", birim: "ft" },
      {
        adim: 2,
        alan: "vsiFpm",
        etiket: "tıkanmada VSI",
        basamak: 0,
        birim: "ft/min",
      },
      {
        adim: 2,
        alan: "iasKt",
        etiket: "tıkanmada IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 4,
        alan: "altFt",
        etiket: "alternatif statikle altimetre",
        birim: "ft",
      },
      { adim: 4, alan: "trueAltFt", etiket: "gerçek irtifa", birim: "ft" },
      {
        adim: 4,
        alan: "iasHatasiKt",
        etiket: "IAS sapması",
        basamak: 1,
        isaretliMi: true,
        birim: "kt",
      },
    ],
    neden: (r) =>
      `Statik hat basıncı donduğu için altimetre ${trSayi(r[2].altFt)} ft'te sabit kalır ve basınç değişmediğinden VSI sıfıra iner. Pitot hattı gerçek toplam basıncı taşıdığı için IAS sahte bir farkla tırmanışta düşük okur. Alternatif statik vanası dış portları devreye alır: hat canlanır, geriye yalnızca ps − ${trSayi(ALT_STATIC_ERR_FACTOR, 2)}·qc konum hatası kalır ve IAS ${trIsaretli(r[4].iasKt - r[4].trueCasKt, 1)} kt sapar.`,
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
    amac: "Kabin kaçağı ile alternatif statiğin zıt yönde saptığını gör: kaçak altimetre ve IAS'ı düşük, alternatif statik biraz yüksek gösterir.",
    adimlar: [
      {
        metin: (r) => `${trSayi(r.trueAltFt)} ft'te seyirde VSI otursun.`,
        ilerletS: 2,
      },
      {
        metin: "Alternatif statik kaynağını seç ve VSI'yı izle.",
        aksiyonlar: [{ type: "controls", patch: { altStatic: true } }],
      },
      {
        metin: (r) =>
          `Seçim anında altimetre ${trSayi(r.altFt, 1)} ft (${trIsaretli(r.altFt - r.trueAltFt, 1)} ft), IAS ${trSayi(r.iasKt, 1)} kt (${trIsaretli(r.iasKt - r.trueCasKt, 1)} kt), VSI ${trSayi(r.vsiFpm)} ft/min.`,
        ilerletS: 0.5,
      },
      {
        metin: (r) => `VSI ${trSayi(r.vsiFpm)} ft/min'e oturdu; sapma kalıcı.`,
        ilerletS: 20,
      },
      {
        metin: "Alternatif statiği kapat.",
        aksiyonlar: [{ type: "controls", patch: { altStatic: false } }],
      },
      {
        metin: "Statik hatta kabin kaçağı oluştuğunu kabul et.",
        aksiyonlar: [{ type: "fault", id: "staticLeakCabin", on: true }],
      },
      {
        metin: (r) =>
          `Kaçak anında altimetre ${trSayi(r.altFt, 1)} ft (${trIsaretli(r.altFt - r.trueAltFt, 1)} ft), IAS ${trSayi(r.iasKt, 1)} kt, VSI ${trSayi(r.vsiFpm)} ft/min.`,
        ilerletS: 0.5,
      },
      {
        metin: (r) =>
          `VSI ${trSayi(r.vsiFpm)} ft/min'e oturdu; altimetre ve IAS düşük kalmaya devam ediyor.`,
        ilerletS: 30,
      },
    ],
    olcumler: [
      {
        adim: 2,
        alan: "altHatasiFt",
        etiket: "alternatif statikte altimetre sapması",
        basamak: 1,
        isaretliMi: true,
        birim: "ft",
      },
      {
        adim: 2,
        alan: "iasHatasiKt",
        etiket: "IAS sapması",
        basamak: 1,
        isaretliMi: true,
        birim: "kt",
      },
      {
        adim: 2,
        alan: "vsiFpm",
        etiket: "seçim anında VSI",
        isaretliMi: true,
        birim: "ft/min",
      },
      {
        adim: 6,
        alan: "altHatasiFt",
        etiket: "kabin kaçağında altimetre sapması",
        basamak: 1,
        isaretliMi: true,
        birim: "ft",
      },
      {
        adim: 6,
        alan: "iasKt",
        etiket: "kaçakta IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 6,
        alan: "vsiFpm",
        etiket: "kaçak anında VSI",
        isaretliMi: true,
        birim: "ft/min",
      },
      { adim: 7, alan: "vsiFpm", etiket: "oturmuş VSI", birim: "ft/min" },
    ],
    neden: (r) =>
      `Kabin kaçağı statik hat basıncını ps + ${trSayi(STATIC_LEAK_FACTOR, 2)}·(p_cabin − ps) yapar; FL350'de kabin irtifası ${trSayi(CABIN_ALT_MAX_FT)} ft olduğu için hat basıncı yükselir, altimetre ${trSayi(Math.abs(r[6].altFt - r[6].trueAltFt), 1)} ft düşük ve IAS ${trSayi(r[6].iasKt, 1)} kt okur. Alternatif statik portlar ise ps − ${trSayi(ALT_STATIC_ERR_FACTOR, 2)}·qc verir: altimetre ${trSayi(Math.abs(r[2].altFt - r[2].trueAltFt), 1)} ft yüksek, IAS ${trIsaretli(r[2].iasKt - r[2].trueCasKt, 1)} kt, yani ters yönde küçük bir sapma. Kaçakta VSI kısa bir alçalma, alternatif statikte kısa bir tırmanış gösterir; ikisi de kapiler gecikmeyle söner.`,
    tamamlandiMi: (state, readings) =>
      state.faults.staticLeakCabin &&
      !state.controls.altStatic &&
      readings.iasKt < readings.trueCasKt - 5 &&
      readings.altFt < readings.trueAltFt - 500 &&
      Math.abs(readings.vsiFpm) < 10,
  },
  {
    id: "pitot-isitma-buzlanma",
    baslik: "Pitot ısıtma arızası ve buz çözme",
    profil: "seyir",
    amac: "Buzlanmada pitot ısıtma arızalıyken önce girişin tıkanmasını, sonra drenajın donmasını; ısıtma açılınca buzun çözülmesini gör.",
    adimlar: [
      {
        metin: (r) =>
          `Buzlanma ortamını aç: OAT ${trSayi(r.oatC, 1)} °C, buzlanma eşiği +5 °C.`,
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
      {
        metin: (r) =>
          `Buz ${trSayi(r.iceS)} s birikti: giriş tıkandı, drenaj açıkken hat boşalıyor; IAS ${trSayi(r.iasKt, 1)} kt.`,
        ilerletS: 50,
      },
      {
        metin: (r) => `IAS ${trSayi(r.iasKt, 1)} kt'e indi.`,
        ilerletS: 5,
      },
      {
        metin: (r) =>
          `Buz ${trSayi(r.iceS)} s'de drenajı da tıkadı: hat dondu, IAS ${trSayi(r.iasKt, 1)} kt'te sabit.`,
        ilerletS: 35,
      },
      {
        metin: "60 s daha bekle: IAS değişmiyor, buz kendiliğinden çözülmüyor.",
        ilerletS: 60,
      },
      {
        metin: "Isıtma arızasını gider ve pitot ısıtmayı aç.",
        aksiyonlar: [
          { type: "fault", id: "pitotHeatFail", on: false },
          { type: "controls", patch: { pitotHeat: true } },
        ],
      },
      {
        metin: (r) =>
          `Isıtma açık: buz eridi, IAS ${trSayi(r.iasKt, 1)} kt, gerçek CAS ${trSayi(r.trueCasKt)} kt.`,
        ilerletS: 20,
      },
    ],
    olcumler: [
      { adim: 3, alan: "iceS", etiket: "buz birikimi", birim: "s" },
      {
        adim: 3,
        alan: "iasKt",
        etiket: "giriş tıkandıktan sonra IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 4,
        alan: "iasKt",
        etiket: "5 s sonra IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 5,
        alan: "iceS",
        etiket: "drenaj donunca buz birikimi",
        birim: "s",
      },
      {
        adim: 5,
        alan: "iasKt",
        etiket: "donmuş hatta IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 6,
        alan: "iasKt",
        etiket: "60 s sonra IAS",
        basamak: 1,
        birim: "kt",
      },
      {
        adim: 8,
        alan: "iasKt",
        etiket: "ısıtılmış hatta IAS",
        basamak: 1,
        birim: "kt",
      },
    ],
    neden: (r) =>
      `Isıtma çalışmadığı için buz önce girişi tıkadı (${ICE_INLET_S} s); drenaj açık kaldığından hat statik basınca boşaldı ve IAS ${trSayi(r[3].iasKt, 1)} kt'e indi. Buz ${ICE_DRAIN_S} s'de drenajı da tıkayınca hat basıncı dondu ve IAS ${trSayi(r[5].iasKt, 1)} kt'te sabitlendi. Isıtma devreye girince birikim ${ICE_THAW_S} s içinde eridi ve IAS ${trSayi(r[8].iasKt, 1)} kt'e döndü.`,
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
        metin: (r) =>
          `Altimetre ${trSayi(r.altFt)} ft okur, basınç irtifası ${trSayi(r.adcPressAltFt)} ft'te kalır.`,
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
    olcumler: [
      { adim: 2, alan: "altFt", etiket: "QNH 1030'da altimetre", birim: "ft" },
      {
        adim: 2,
        alan: "adcPressAltFt",
        etiket: "basınç irtifası",
        birim: "ft",
      },
      { adim: 4, alan: "altFt", etiket: "QNH 1009'da altimetre", birim: "ft" },
      {
        adim: 4,
        alan: "adcPressAltFt",
        etiket: "basınç irtifası",
        birim: "ft",
      },
      { adim: 4, alan: "adcMach", etiket: "Mach", basamak: 3, birim: "" },
      { adim: 4, alan: "adcTasKt", etiket: "TAS", basamak: 0, birim: "kt" },
      { adim: 4, alan: "tatC", etiket: "TAT", basamak: 1, birim: "°C" },
      { adim: 4, alan: "satC", etiket: "SAT", basamak: 1, birim: "°C" },
      {
        adim: 4,
        alan: "tatOranK",
        etiket: "TAT/SAT",
        basamak: 3,
        birim: "K/K",
      },
    ],
    neden: (r) =>
      `Altimetre statik basınçtan QNH referansıyla irtifa hesaplar: QNH yükselirse gösterge yükselir, düşerse alçalır; QNH 1030 ile 1009 arasındaki 21 hPa fark göstergeyi ${trSayi(r[2].altFt - r[4].altFt)} ft kaydırdı. Basınç irtifası referansı 1013,25 hPa olduğu için ${trSayi(r[4].adcPressAltFt)} ft'te değişmeden kalır. Mach dinamik/statik orandan, TAS Mach × ses hızından gelir; TAT ise Kelvin cinsinden SAT·(1 + 0,2·M²) bağıntısından: TAT/SAT = ${trSayi(okumaDegeri(r[4], "tatOranK"), 3)} K/K.`,
    tamamlandiMi: (state, readings) =>
      !state.controls.std &&
      state.controls.qnhHpa === 1009 &&
      readings.altFt < readings.trueAltFt - 50 &&
      Math.abs(readings.adcPressAltFt - 35000) < 60 &&
      readings.adcMach > 0.75 &&
      readings.adcTasKt > 430 &&
      readings.tatC > readings.satC + 20,
  },
  {
    id: "sicak-hava-altimetre",
    baslik: "Soğuk hava ve alçak basınç: altimetre hatası",
    profil: "tirmanis",
    amac: "10 000 ft'te uçarken ISA sapmasının ve gerçek deniz seviyesi basıncının altimetreyi nasıl yanılttığını gör. QNH yalnızca deniz seviyesi basınç farkının hatasını kapatır; ISA'dan soğuk havanın yarattığı hatayı kapatmaz, soğuk havada altimetre fazla gösterir.",
    adimlar: [
      {
        metin: "Tırmanışı 10 000 ft'te durdur ve düz uçuşa geç.",
        aksiyonlar: [{ type: "target", altFt: 10000 }],
        ilerletS: 240,
      },
      {
        metin: (r) =>
          `Havayı soğut: ΔT = −20 °C. Altimetre ${trSayi(r.altFt, 1)} ft, gerçek irtifa ${trSayi(r.trueAltFt)} ft.`,
        aksiyonlar: [{ type: "target", isaDevC: -20 }],
        ilerletS: 20,
      },
      {
        metin: (r) =>
          `ISA'ya dön ve gerçek deniz seviyesi basıncını 1003 hPa yap. Altimetre ${trSayi(r.altFt, 1)} ft, gerçek irtifa ${trSayi(r.trueAltFt)} ft.`,
        aksiyonlar: [
          { type: "target", isaDevC: 0 },
          { type: "controls", patch: { pMslHpa: 1003 } },
        ],
        ilerletS: 20,
      },
      {
        metin: (r) =>
          `QNH'yı 1003 hPa'ya ayarla: altimetre ${trSayi(r.altFt, 1)} ft, gerçek irtifa ${trSayi(r.trueAltFt)} ft.`,
        aksiyonlar: [{ type: "controls", patch: { std: false, qnhHpa: 1003 } }],
        ilerletS: 20,
      },
    ],
    olcumler: [
      {
        adim: 0,
        alan: "altFt",
        etiket: "10 000 ft'te altimetre",
        basamak: 0,
        birim: "ft",
      },
      {
        adim: 1,
        alan: "altFt",
        etiket: "ΔT = −20 °C'de altimetre",
        basamak: 1,
        birim: "ft",
      },
      {
        adim: 2,
        alan: "altFt",
        etiket: "P_msl 1003 hPa ve QNH 1013,25 iken altimetre",
        basamak: 1,
        birim: "ft",
      },
      {
        adim: 3,
        alan: "altFt",
        etiket: "QNH 1003 hPa ayarlıyken altimetre",
        basamak: 1,
        birim: "ft",
      },
    ],
    neden: (r) =>
      `Altimetre statik basınçtan ISA referansıyla irtifa çözer; hava ISA'dan soğuk ya da gerçek deniz seviyesi basıncı 1013,25 hPa'nın altındaysa aynı irtifada basınç düşer ve altimetre fazla gösterir. İki hatanın kaynağı farklıdır: QNH yalnızca deniz seviyesi basınç farkının hatasını kapatır, ISA'dan soğuk havanın yarattığı hatayı kapatmaz. Soğuk havada gösterge ${trSayi(r[1].altFt, 1)} ft okur; ΔT sıfıra dönüp P_msl 1003 hPa olunca ${trSayi(r[2].altFt, 1)} ft'e iner ve QNH 1003 hPa bunu gerçek irtifaya, ${trSayi(r[3].altFt, 1)} ft'e getirir. Soğuk hava sürseydi QNH 1003 ayarı bile göstergeyi ${trSayi(r[1].altFt - r[3].altFt)} ft fazla bırakırdı: soğuk havada altimetre fazla gösterir ve tehlikeli olan yön budur, uçak gerçekte daha alçaktır.`,
    tamamlandiMi: (state, readings) =>
      !state.controls.std &&
      state.controls.qnhHpa === 1003 &&
      state.controls.pMslHpa === 1003 &&
      Math.abs(readings.altFt - 10000) < 5 &&
      Math.abs(readings.trueAltFt - 10000) < 5,
  },
];

export const SCENARIOS: Senaryo[] = SENARYO_TANIMLARI.map(senaryoOlustur);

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
