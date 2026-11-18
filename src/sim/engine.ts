import { DEFAULT_PROFILE_ID, PROFILE_BY_ID } from "./catalog.ts";
import type {
  Action,
  Controls,
  FaultId,
  FlightProfile,
  FlightState,
  ProfileId,
  ReadingWhy,
  Readings,
  State,
  SystemState,
} from "./types.ts";

/** ISA sabitleri. */
export const T0_K = 288.15;
export const LAPSE_K_PER_M = 0.0065;
export const P0_PA = 101325;
export const ISA_EXP = 5.25588;
export const G_ACCEL = 9.80665;
export const R_AIR = 287.053;
/** Tropopoz irtifası, m (36 089 ft). */
export const TROPOPAUSE_M = 11000;
/** Stratosfer alt katmanı sıcaklığı, K. */
export const STRAT_TEMP_K = 216.65;
/** 11 km'deki ISA basıncı, Pa. */
export const P11_PA = P0_PA * Math.pow(STRAT_TEMP_K / T0_K, ISA_EXP);
export const A0_KT = 661.47;
export const FT_M = 0.3048;
export const STD_QNH_HPA = 1013.25;
export const DEFAULT_P_MSL_HPA = 1013.25;
/** Pitot hattı boşalma zaman sabiti, s. */
export const TAU_PITOT_S = 3;
/** VSI kapiler gecikme zaman sabiti, s. */
export const TAU_VSI_S = 6;
/** Buzlanma eşikleri, s. */
export const ICE_INLET_S = 45;
export const ICE_DRAIN_S = 90;
export const ICE_THAW_S = 20;
/** Isıtma yokken OAT > 0 °C'de buzun tamamen çözülme süresi, s. */
export const ICE_MELT_NO_HEAT_S = 60;
/** Buzlanma ortamı sıcaklık eşiği, °C. */
export const ICING_MAX_OAT_C = 5;
/** Statik hatta kabin kaçağı: p_sl = ps + 0.02·(p_cabin − ps). */
export const STATIC_LEAK_FACTOR = 0.02;
/** Alternatif statik konum hatası: p_sl = ps − 0.01·qc. */
export const ALT_STATIC_ERR_FACTOR = 0.01;
/** Kabin irtifası: min(8000 ft, 0.23·irtifa). */
export const CABIN_ALT_MAX_FT = 8000;
export const CABIN_ALT_RATE = 0.23;
/** Hedef aralıkları. */
export const MAX_ALT_FT = 45000;
export const MIN_CAS_KT = 60;
export const MAX_CAS_KT = 350;
export const MAX_VS_FPM = 6000;
export const MAX_ISA_DEV_C = 40;
/** Gösterim sınırı. */
export const VSI_LIMIT_FPM = 6000;
export const CAS_APPROACH_KT_S = 5;
export const DEFAULT_VS_FPM = 1800;

/** Troposfer ve 11–20 km stratosferini kapsayan sıcaklık. */
export function isaTemperatureK(altM: number, isaDevC = 0): number {
  if (altM <= TROPOPAUSE_M) return T0_K + isaDevC - LAPSE_K_PER_M * altM;
  return STRAT_TEMP_K + isaDevC;
}

/**
 * Gerçek basınç: `pMslPa` deniz seviyesi basıncı, `isaDevC` sıcaklık sapması.
 * Sapma, deniz seviyesi sıcaklığını ve dolayısıyla troposferdeki basıncı değiştirir.
 */
export function isaPressurePa(
  altM: number,
  isaDevC = 0,
  pMslPa = P0_PA,
): number {
  const t0 = T0_K + isaDevC;
  if (altM <= TROPOPAUSE_M) {
    const t = t0 - LAPSE_K_PER_M * altM;
    return pMslPa * Math.pow(t / t0, ISA_EXP);
  }
  const t11 = t0 - LAPSE_K_PER_M * TROPOPAUSE_M;
  const p11 = pMslPa * Math.pow(t11 / t0, ISA_EXP);
  const t = STRAT_TEMP_K + isaDevC;
  return p11 * Math.exp((-G_ACCEL * (altM - TROPOPAUSE_M)) / (R_AIR * t));
}

/**
 * ISA'nın iki katmanlı tersi: basınç irtifası (STD) veya altimetre (QNH).
 * Tropopoz basıncı referansa göre ölçeklenir, böylece iki kol `p11_ref`'te süreklidir.
 */
export function pressureAltitudeFt(pPa: number, refPa = P0_PA): number {
  const p = Math.max(pPa, 1);
  const p11Ref =
    refPa * Math.pow((T0_K - LAPSE_K_PER_M * TROPOPAUSE_M) / T0_K, ISA_EXP);
  const hM =
    p >= p11Ref
      ? (T0_K / LAPSE_K_PER_M) * (1 - Math.pow(p / refPa, 1 / ISA_EXP))
      : TROPOPAUSE_M -
        ((R_AIR * STRAT_TEMP_K) / G_ACCEL) * Math.log(p / p11Ref);
  return hM / FT_M;
}

/** Kabin irtifası, ft: min(8000, 0.23·irtifa). */
export function cabinAltitudeFt(trueAltFt: number): number {
  return Math.min(CABIN_ALT_MAX_FT, CABIN_ALT_RATE * Math.max(trueAltFt, 0));
}

/** qc = p0·[(1 + 0.2·(CAS/a0)²)^3.5 − 1] */
export function qcFromCasKt(casKt: number): number {
  const ratio = Math.abs(casKt) / A0_KT;
  return P0_PA * (Math.pow(1 + 0.2 * ratio * ratio, 3.5) - 1);
}

/** IAS = a0·√(5·[(qc/p0 + 1)^(2/7) − 1]), qc negatifse 0. */
export function casKtFromQc(qcPa: number): number {
  const qc = Math.max(0, qcPa);
  return A0_KT * Math.sqrt(5 * (Math.pow(qc / P0_PA + 1, 2 / 7) - 1));
}

/** M = √(5·[(qc/ps + 1)^(2/7) − 1]) */
export function machFromQcPs(qcPa: number, psPa: number): number {
  const qc = Math.max(0, qcPa);
  const ps = Math.max(psPa, 1);
  return Math.sqrt(5 * (Math.pow(qc / ps + 1, 2 / 7) - 1));
}

/** a = 38.967854·√T, kt. */
export function speedOfSoundKt(tK: number): number {
  return 38.967854 * Math.sqrt(Math.max(tK, 1));
}

export function tatFromMachK(satK: number, mach: number): number {
  return satK * (1 + 0.2 * mach * mach);
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function emptyFaults(): Record<FaultId, boolean> {
  return {
    pitotInletBlocked: false,
    pitotInletDrainBlocked: false,
    staticBlocked: false,
    staticLeakCabin: false,
    pitotHeatFail: false,
  };
}

function defaultControls(): Controls {
  return {
    qnhHpa: STD_QNH_HPA,
    std: true,
    pMslHpa: DEFAULT_P_MSL_HPA,
    pitotHeat: true,
    altStatic: false,
    icing: false,
  };
}

function resolveProfile(profile?: ProfileId | FlightProfile): FlightProfile {
  if (!profile) return PROFILE_BY_ID[DEFAULT_PROFILE_ID];
  return typeof profile === "string" ? PROFILE_BY_ID[profile] : profile;
}

export function createState(profile?: ProfileId | FlightProfile): State {
  const p = resolveProfile(profile);
  const flight: FlightState = {
    altM: p.startAltFt * FT_M,
    casKt: p.startCasKt,
    vsFpm: p.targetVsFpm,
    isaDevC: p.isaDevC,
    targetAltFt: p.targetAltFt,
    targetCasKt: p.targetCasKt,
    targetVsFpm: p.targetVsFpm,
  };
  const controls = defaultControls();
  const env = environment(flight, controls);
  const system: SystemState = {
    timeS: 0,
    pitotPa: env.pt,
    staticPa: env.ps,
    vsiFpm: flight.vsFpm,
    adcVsFpm: flight.vsFpm,
    lastVsiAltFt: pressureAltitudeFt(env.ps),
    iceS: 0,
    pitotFrozenPa: null,
    staticFrozenPa: null,
  };
  return {
    profileId: p.id,
    flight,
    controls,
    faults: emptyFaults(),
    system,
  };
}

function cloneState(state: State): State {
  return {
    profileId: state.profileId,
    flight: { ...state.flight },
    controls: { ...state.controls },
    faults: { ...state.faults },
    system: { ...state.system },
  };
}

/** Ortam değerleri: aynı formüller solve ve advance arasında paylaşılır. */
interface Env {
  altFt: number;
  ps: number;
  pt: number;
  qc: number;
  satK: number;
  oatC: number;
  cabinAltFt: number;
  pCabin: number;
}

function environment(flight: FlightState, controls: Controls): Env {
  const altFt = flight.altM / FT_M;
  const pMslPa = controls.pMslHpa * 100;
  const ps = isaPressurePa(flight.altM, flight.isaDevC, pMslPa);
  const qc = qcFromCasKt(flight.casKt);
  const satK = isaTemperatureK(flight.altM, flight.isaDevC);
  const cabAlt = cabinAltitudeFt(altFt);
  return {
    altFt,
    ps,
    pt: ps + qc,
    qc,
    satK,
    oatC: satK - 273.15,
    cabinAltFt: cabAlt,
    pCabin: isaPressurePa(cabAlt * FT_M, flight.isaDevC, pMslPa),
  };
}

function qnhPa(controls: Controls): number {
  return controls.std ? STD_QNH_HPA * 100 : controls.qnhHpa * 100;
}

function heatWorks(state: State): boolean {
  return state.controls.pitotHeat && !state.faults.pitotHeatFail;
}

function icingEffective(state: State, env: Env): boolean {
  return state.controls.icing && env.oatC <= ICING_MAX_OAT_C;
}

type PitotMode = "frozen" | "bleeding" | "normal";

function pitotMode(state: State): PitotMode {
  if (state.faults.pitotInletDrainBlocked || state.system.iceS >= ICE_DRAIN_S) {
    return "frozen";
  }
  if (state.faults.pitotInletBlocked || state.system.iceS >= ICE_INLET_S) {
    return "bleeding";
  }
  return "normal";
}

type StaticMode = "alternate" | "blocked" | "leak" | "normal";

function staticMode(state: State): StaticMode {
  if (state.controls.altStatic) return "alternate";
  if (state.faults.staticBlocked) return "blocked";
  if (state.faults.staticLeakCabin) return "leak";
  return "normal";
}

/**
 * `dt` saniyelik süreyi, dt büyük olsa bile iç alt adımlarla ilerletir.
 * 0 veya negatif `dt` değişiklik yapmaz.
 */
export function advance(state: State, dt: number): State {
  if (!(dt > 0)) return cloneState(state);
  let next = state;
  let remaining = dt;
  const maxStep = 0.5;
  while (remaining > 0) {
    const step = Math.min(remaining, maxStep);
    next = stepState(next, step);
    remaining -= step;
  }
  return next;
}

function stepState(state: State, step: number): State {
  const next = cloneState(state);
  const { flight, controls, system } = next;

  system.timeS += step;

  // Uçak hedef irtifa ve CAS'a sınırlı oranla yaklaşır.
  const curAltFt = flight.altM / FT_M;
  const deltaAltFt = flight.targetAltFt - curAltFt;
  if (Math.abs(deltaAltFt) > 1e-6) {
    const dir = Math.sign(deltaAltFt);
    const mag =
      flight.targetVsFpm !== 0 ? Math.abs(flight.targetVsFpm) : DEFAULT_VS_FPM;
    const stepFt = Math.min(Math.abs(deltaAltFt), (mag * step) / 60);
    flight.altM = (curAltFt + dir * stepFt) * FT_M;
    flight.vsFpm = (dir * stepFt * 60) / step;
  } else {
    flight.vsFpm = 0;
  }

  const deltaCas = flight.targetCasKt - flight.casKt;
  if (Math.abs(deltaCas) > 1e-6) {
    const stepKt = Math.min(Math.abs(deltaCas), CAS_APPROACH_KT_S * step);
    flight.casKt += Math.sign(deltaCas) * stepKt;
  }

  const env = environment(flight, controls);

  // Buzlanma: birikim yalnızca buzlanma ortamı ve OAT ≤ +5 °C iken olur.
  // Buz kendiliğinden kaybolmaz; ısıtma 20 s'de, ısıtma yokken OAT > 0 °C 60 s'de çözer.
  if (heatWorks(next)) {
    if (system.iceS > 0) {
      system.iceS = Math.max(
        0,
        system.iceS - (ICE_DRAIN_S / ICE_THAW_S) * step,
      );
    }
  } else if (icingEffective(next, env)) {
    system.iceS = Math.min(ICE_DRAIN_S, system.iceS + step);
  } else if (env.oatC > 0 && system.iceS > 0) {
    system.iceS = Math.max(
      0,
      system.iceS - (ICE_DRAIN_S / ICE_MELT_NO_HEAT_S) * step,
    );
  }

  // Pitot hattı.
  const pMode = pitotMode(next);
  if (pMode === "frozen") {
    if (system.pitotFrozenPa === null) {
      system.pitotFrozenPa = system.pitotPa;
    }
    system.pitotPa = system.pitotFrozenPa;
  } else {
    system.pitotFrozenPa = null;
    system.pitotPa =
      pMode === "bleeding"
        ? env.ps + (system.pitotPa - env.ps) * Math.exp(-step / TAU_PITOT_S)
        : env.pt;
  }

  // Statik hat. Tıkalı portun basıncı, alternatif statik seçiliyken korunur.
  const sMode = staticMode(next);
  if (sMode === "alternate") {
    system.staticPa = env.ps - ALT_STATIC_ERR_FACTOR * env.qc;
  } else if (sMode === "blocked") {
    if (system.staticFrozenPa === null) {
      system.staticFrozenPa = system.staticPa;
    }
    system.staticPa = system.staticFrozenPa;
  } else {
    system.staticFrozenPa = null;
    system.staticPa =
      sMode === "leak"
        ? env.ps + STATIC_LEAK_FACTOR * (env.pCabin - env.ps)
        : env.ps;
  }
  system.staticPa = Math.max(system.staticPa, 1);
  system.pitotPa = Math.max(system.pitotPa, 1);

  // VSI ve ADC dikey hızı, statik hat basıncından türetilen irtifadan.
  const lineAltFt = pressureAltitudeFt(system.staticPa);
  const vsiRate = clamp(
    ((lineAltFt - system.lastVsiAltFt) * 60) / step,
    -VSI_LIMIT_FPM,
    VSI_LIMIT_FPM,
  );
  system.vsiFpm += (vsiRate - system.vsiFpm) * Math.min(1, step / TAU_VSI_S);
  system.adcVsFpm = vsiRate;
  system.lastVsiAltFt = lineAltFt;

  return next;
}

export function act(state: State, action: Action): State {
  switch (action.type) {
    case "fault": {
      const next = cloneState(state);
      next.faults[action.id] = action.on;
      if (!action.on) {
        if (action.id === "pitotInletDrainBlocked") {
          next.system.pitotFrozenPa = null;
        }
        if (action.id === "staticBlocked") {
          next.system.staticFrozenPa = null;
        }
      }
      return next;
    }
    case "controls": {
      const next = cloneState(state);
      const patch = { ...action.patch };
      if (patch.qnhHpa !== undefined) {
        patch.qnhHpa = clamp(patch.qnhHpa, 850, 1085);
      }
      if (patch.pMslHpa !== undefined) {
        patch.pMslHpa = clamp(patch.pMslHpa, 850, 1085);
      }
      next.controls = { ...next.controls, ...patch };
      return next;
    }
    case "target": {
      const next = cloneState(state);
      if (action.altFt !== undefined) {
        next.flight.targetAltFt = clamp(action.altFt, 0, MAX_ALT_FT);
      }
      if (action.casKt !== undefined) {
        next.flight.targetCasKt = clamp(action.casKt, MIN_CAS_KT, MAX_CAS_KT);
      }
      if (action.vsFpm !== undefined) {
        next.flight.targetVsFpm = clamp(action.vsFpm, -MAX_VS_FPM, MAX_VS_FPM);
      }
      if (action.isaDevC !== undefined) {
        next.flight.isaDevC = clamp(
          action.isaDevC,
          -MAX_ISA_DEV_C,
          MAX_ISA_DEV_C,
        );
      }
      return next;
    }
    case "profile":
      return createState(action.id);
    case "reset":
      return createState(state.profileId);
    default:
      return cloneState(state);
  }
}

function fmt(value: number, digits = 0): string {
  return value.toFixed(digits);
}

function signed(value: number, digits = 0): string {
  const text = value.toFixed(digits);
  return value >= 0 ? `+${text}` : text;
}

function buildWhy(state: State, readings: Readings): ReadingWhy {
  const { controls, faults, system } = state;
  const pMode = pitotMode(state);
  const sMode = staticMode(state);
  const heat = heatWorks(state);
  const asiErr = readings.iasKt - readings.trueCasKt;
  const altErr = readings.altFt - readings.trueAltFt;
  const qnhLabel = controls.std
    ? "STD (1013.25 hPa)"
    : `QNH ${fmt(controls.qnhHpa, 2)} hPa`;

  const asi: string[] = [];
  if (pMode === "frozen") {
    asi.push(
      "Pitot girişi ve drenajı tıkalı: hat basıncı arıza anındaki değerde dondu; IAS hız değişimine tepki vermez, tırmanışta artar, alçalmada azalır.",
    );
  } else if (pMode === "bleeding") {
    asi.push(
      `Pitot girişi tıkalı, drenaj açık: hat basıncı statik basınca boşalıyor (τ = ${TAU_PITOT_S} s), IAS sıfıra yaklaşıyor.`,
    );
  } else if (sMode === "blocked") {
    asi.push(
      `Statik hat dondu; IAS sahte bir dinamik basınçla okunuyor: tırmanışta düşük, alçalmada yüksek (gerçek CAS ${fmt(readings.trueCasKt)} kt).`,
    );
  } else if (sMode === "leak") {
    asi.push(
      `Kabin kaçağı statik hat basıncını yükselttiği için IAS ${fmt(-asiErr, 1)} kt düşük okunuyor.`,
    );
  } else if (sMode === "alternate") {
    asi.push(
      `Alternatif statik portlar ps − 0.01·qc verdiği için IAS ${signed(asiErr, 1)} kt sapıyor.`,
    );
  } else if (!heat) {
    asi.push(
      "Pitot ısıtma çalışmıyor; hatlar buzlanmaya karşı korumasız, hız okuması henüz etkilenmedi.",
    );
  } else {
    asi.push(
      `Pitot ve statik hatlar normal: IAS ≈ CAS (${fmt(readings.trueCasKt)} kt).`,
    );
  }

  const alt: string[] = [];
  if (sMode === "blocked") {
    alt.push(
      `Statik port tıkalı, hat basıncı dondu: altimetre ${fmt(readings.altFt)} ft'te sabit kalıyor.`,
    );
  } else if (sMode === "leak") {
    alt.push(
      `Statik hatta kabin kaçağı: hat basıncı ps + 0.02·(p_cabin − ps); altimetre ${signed(altErr)} ft (${fmt(readings.altFt)} ft) okuyor.`,
    );
  } else if (sMode === "alternate") {
    alt.push(
      `Alternatif statik seçili: dış portlar ps − 0.01·qc okur, altimetre ${signed(altErr)} ft sapıyor (küçük konum hatası).`,
    );
  } else if (!heat || pMode !== "normal") {
    alt.push(
      `${qnhLabel} ile statik hat basıncından hesaplanıyor; pitot tarafındaki arıza altimetreyi etkilemiyor (gerçek ${fmt(readings.trueAltFt)} ft).`,
    );
  } else {
    alt.push(
      `${qnhLabel} ile statik hat basıncından hesaplanıyor; gerçek irtifa ${fmt(readings.trueAltFt)} ft.`,
    );
  }

  const vsi: string[] = [];
  if (sMode === "blocked") {
    vsi.push("Statik hat dondu: basınç değişmediği için VSI sıfıra iner.");
  } else if (sMode === "leak") {
    vsi.push(
      "Kaçak anındaki basınç basamağı VSI'da kısa bir alçalma gösterir, sonra gerçek dikey hıza döner.",
    );
  } else if (sMode === "alternate") {
    vsi.push(
      "Alternatif statik seçimi basınç basamağı yaptığı için VSI kısa bir tırmanış gösterir, sonra gerçek değere döner.",
    );
  } else {
    vsi.push(
      `Kapiler gecikmeli (τ = ${TAU_VSI_S} s) statik basınç değişimi; gerçek ${fmt(readings.trueVsFpm)} ft/min.`,
    );
  }

  const adc: string[] = [];
  if (pMode === "frozen") {
    adc.push(
      "Pitot hattı dondu: ADC'nin CAS, Mach, TAS ve SAT değerleri yanlış; TAT sondası gerçek TAT'ı ölçmeye devam ediyor.",
    );
  } else if (pMode === "bleeding") {
    adc.push(
      "Pitot hattı statik basınca boşalıyor: ADC'nin CAS'ı sıfıra, SAT_adc TAT'a yaklaşıyor; TAT doğru kalıyor.",
    );
  } else if (sMode === "blocked") {
    adc.push(
      "ADC statik hattı dondu: basınç irtifası dondu, dikey hız sıfıra indi; Mach ve TAS da sahte statik basınçla hesaplanıyor.",
    );
  } else if (sMode === "leak") {
    adc.push(
      "Statik hattaki kabin basıncı ADC'nin basınç irtifasını ve Mach'ını kaydırıyor; sıcaklık TAT sondasından geliyor.",
    );
  } else if (sMode === "alternate") {
    adc.push(
      "Alternatif statik ADC'ye küçük bir konum hatası veriyor; sıcaklık TAT sondasından geliyor.",
    );
  } else if (!heat) {
    adc.push(
      "Pitot ısıtma arızalı; biriken buz ADC hızlarını henüz etkilemiyor.",
    );
  } else {
    adc.push(
      "ADC basıncı hatlardan, sıcaklığı TAT sondasından alıyor: SAT_adc = TAT/(1 + 0.2·M_adc²), TAS_adc = M_adc·a(SAT_adc).",
    );
  }
  if (system.iceS > 0 && !heat) {
    adc.push(`Buz birikimi ${fmt(system.iceS)} s.`);
  }
  if (faults.staticLeakCabin && sMode !== "leak") {
    adc.push(
      "Kabin kaçağı statik hattı şu an etkilemiyor (alternatif statik seçili).",
    );
  }

  return {
    asi: asi.join(" "),
    alt: alt.join(" "),
    vsi: vsi.join(" "),
    adc: adc.join(" "),
  };
}

export function solve(state: State): Readings {
  const { flight, controls, system, faults } = state;
  const env = environment(flight, controls);
  const pPl = system.pitotPa;
  const pSl = system.staticPa;
  const qcHat = Math.max(0, pPl - pSl);
  const iasKt = casKtFromQc(qcHat);
  const adcCasKt = iasKt;
  const adcMach = machFromQcPs(qcHat, pSl);

  // TAT sondası gerçek TAT'ı ölçer; ADC sıcaklığını buradan ve kendi Mach'ından türetir.
  const trueMach = machFromQcPs(env.qc, env.ps);
  const tatK = tatFromMachK(env.satK, trueMach);
  const satAdcK = tatK / (1 + 0.2 * adcMach * adcMach);
  const adcTasKt = adcMach * speedOfSoundKt(satAdcK);
  const trueTasKt = trueMach * speedOfSoundKt(env.satK);

  const altFt = pressureAltitudeFt(pSl, qnhPa(controls));
  const adcPressAltFt = pressureAltitudeFt(pSl);
  const pMode = pitotMode(state);

  const readings: Readings = {
    timeS: system.timeS,
    iasKt,
    altFt,
    vsiFpm: system.vsiFpm,
    adcCasKt,
    adcMach,
    adcTasKt,
    adcPressAltFt,
    adcVsFpm: system.adcVsFpm,
    /** Gerçek SAT (°C); v1 uyumu için adı korunmuştur. */
    satC: env.satK - 273.15,
    /** ADC'nin TAT sondasından türettiği SAT (°C). */
    satAdcC: satAdcK - 273.15,
    /** Sondanın ölçtüğü gerçek TAT (°C). */
    tatC: tatK - 273.15,
    trueSatC: env.satK - 273.15,
    trueAltFt: env.altFt,
    trueCasKt: flight.casKt,
    trueVsFpm: flight.vsFpm,
    trueMach,
    trueTasKt,
    /** Ortam sıcaklığı (SAT), °C. */
    oatC: env.oatC,
    cabinAltFt: env.cabinAltFt,
    pCabinPa: env.pCabin,
    pPlPa: pPl,
    pSlPa: pSl,
    psPa: env.ps,
    ptPa: env.pt,
    qcPa: env.qc,
    qcHatPa: qcHat,
    pitotBlocked: pMode !== "normal",
    pitotInletBlocked: pMode === "bleeding",
    pitotDrainBlocked: pMode === "frozen",
    staticBlocked: faults.staticBlocked && !controls.altStatic,
    altStaticActive: controls.altStatic,
    icingActive: system.iceS > 0,
    iceS: system.iceS,
    why: {
      asi: "",
      alt: "",
      vsi: "",
      adc: "",
    },
  };
  readings.why = buildWhy(state, readings);
  return readings;
}
