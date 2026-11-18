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
export const A0_KT = 661.47;
export const FT_M = 0.3048;
export const STD_QNH_HPA = 1013.25;
/** Pitot hattı boşalma zaman sabiti, s. */
export const TAU_PITOT_S = 3;
/** VSI kapiler gecikme zaman sabiti, s. */
export const TAU_VSI_S = 6;
/** Buzlanma eşikleri, s. */
export const ICE_INLET_S = 45;
export const ICE_DRAIN_S = 90;
export const ICE_THAW_S = 20;
/** Buzlanma ortamı sıcaklık eşiği, °C. */
export const ICING_MAX_OAT_C = 5;
/** Statik kaçak / alternatif statik sapması: Δp = 0.03·qc. */
export const STATIC_ERR_FACTOR = 0.03;
/** Gösterim sınırları. */
export const VSI_LIMIT_FPM = 6000;
export const CAS_APPROACH_KT_S = 5;
export const DEFAULT_VS_FPM = 1800;
export const MAX_ALT_FT = 60000;

export function isaTemperatureK(altM: number, isaDevC = 0): number {
  return T0_K - LAPSE_K_PER_M * altM + isaDevC;
}

/** ISA basıncı: sıcaklık sapması basınç-irtifa ilişkisini değiştirmez. */
export function isaPressurePa(altM: number): number {
  const t = T0_K - LAPSE_K_PER_M * altM;
  return P0_PA * Math.pow(t / T0_K, ISA_EXP);
}

export function pressureAltitudeFt(pPa: number, qnhPa = P0_PA): number {
  const p = Math.max(pPa, 1);
  const hM = (T0_K / LAPSE_K_PER_M) * (1 - Math.pow(p / qnhPa, 1 / ISA_EXP));
  return hM / FT_M;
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

function clampFaults(): Record<FaultId, boolean> {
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
  const ps = isaPressurePa(flight.altM);
  const qc = qcFromCasKt(flight.casKt);
  const system: SystemState = {
    timeS: 0,
    pitotPa: ps + qc,
    staticPa: ps,
    vsiFpm: flight.vsFpm,
    adcVsFpm: flight.vsFpm,
    lastVsiAltFt: pressureAltitudeFt(ps),
    iceS: 0,
    pitotFrozenPa: null,
    staticFrozenPa: null,
  };
  return {
    profileId: p.id,
    flight,
    controls: defaultControls(),
    faults: clampFaults(),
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
}

function environment(flight: FlightState): Env {
  const ps = isaPressurePa(flight.altM);
  const qc = qcFromCasKt(flight.casKt);
  const satK = isaTemperatureK(flight.altM, flight.isaDevC);
  return {
    altFt: flight.altM / FT_M,
    ps,
    pt: ps + qc,
    qc,
    satK,
    oatC: satK - 273.15,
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

function inletBlocked(state: State): boolean {
  return (
    state.faults.pitotInletBlocked ||
    (state.system.iceS >= ICE_INLET_S && state.system.iceS < ICE_DRAIN_S)
  );
}

function drainBlocked(state: State): boolean {
  return (
    state.faults.pitotInletDrainBlocked || state.system.iceS >= ICE_DRAIN_S
  );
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
  const { flight, system } = next;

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

  const env = environment(flight);

  // Buzlanma birikimi / çözülmesi.
  if (icingEffective(next, env)) {
    if (!heatWorks(next)) {
      system.iceS = Math.min(ICE_DRAIN_S, system.iceS + step);
    } else if (system.iceS > 0) {
      system.iceS = Math.max(
        0,
        system.iceS - (ICE_DRAIN_S / ICE_THAW_S) * step,
      );
    }
  } else {
    system.iceS = 0;
  }

  // Pitot hattı.
  const drain = drainBlocked(next);
  const inlet = inletBlocked(next);
  if (drain) {
    if (system.pitotFrozenPa === null) {
      system.pitotFrozenPa = system.pitotPa;
    }
    system.pitotPa = system.pitotFrozenPa;
  } else {
    system.pitotFrozenPa = null;
    if (inlet) {
      system.pitotPa +=
        (env.ps - system.pitotPa) * Math.min(1, step / TAU_PITOT_S);
    } else {
      system.pitotPa = env.pt;
    }
  }

  // Statik hat.
  const altStatic = next.controls.altStatic;
  if (altStatic) {
    system.staticFrozenPa = null;
    system.staticPa = env.ps - STATIC_ERR_FACTOR * env.qc;
  } else if (next.faults.staticBlocked) {
    if (system.staticFrozenPa === null) {
      system.staticFrozenPa = system.staticPa;
    }
    system.staticPa = system.staticFrozenPa;
  } else {
    system.staticFrozenPa = null;
    system.staticPa = next.faults.staticLeakCabin
      ? env.ps - STATIC_ERR_FACTOR * env.qc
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
      next.controls = { ...next.controls, ...action.patch };
      return next;
    }
    case "target": {
      const next = cloneState(state);
      if (action.altFt !== undefined) {
        next.flight.targetAltFt = clamp(action.altFt, 0, MAX_ALT_FT);
      }
      if (action.casKt !== undefined) {
        next.flight.targetCasKt = clamp(action.casKt, 0, 600);
      }
      if (action.vsFpm !== undefined) {
        next.flight.targetVsFpm = clamp(action.vsFpm, -6000, 6000);
      }
      if (action.isaDevC !== undefined) {
        next.flight.isaDevC = clamp(action.isaDevC, -40, 40);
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

function buildWhy(state: State, readings: Readings): ReadingWhy {
  const { faults, controls, system } = state;
  const icing = system.iceS >= ICE_INLET_S;
  const asi: string[] = [];
  if (faults.pitotInletDrainBlocked || system.iceS >= ICE_DRAIN_S) {
    asi.push(
      "Pitot girişi ve drenaj tıkalı: hat basıncı dondu, IAS sabit kalır.",
    );
  } else if (faults.pitotInletBlocked || inletBlocked(state)) {
    asi.push(
      "Pitot girişi tıkalı, drenaj açık: hat statik basınca boşalıyor, IAS sıfıra yaklaşıyor.",
    );
  } else {
    asi.push("Pitot ve statik hatlar normal: IAS ≈ CAS.");
  }
  if (faults.staticBlocked && !controls.altStatic) {
    asi.push(
      "Statik hat donduğu için IAS sahte dinamik basınçla okunuyor (tırmanışta düşük, alçalmada yüksek).",
    );
  }

  const alt: string[] = [];
  if (faults.staticBlocked && !controls.altStatic) {
    alt.push("Statik port tıkalı: hat basıncı dondu, altimetre sabit.");
  } else if (controls.altStatic) {
    alt.push(
      "Alternatif statik seçili: hat basıncı ps − 0.03·qc, altimetre biraz yüksek okur.",
    );
  } else if (faults.staticLeakCabin) {
    alt.push(
      "Statik hatta kabin kaçağı: hat basıncı ps − 0.03·qc, altimetre biraz yüksek okur.",
    );
  } else {
    alt.push(
      `${controls.std ? "STD (1013.25 hPa)" : `QNH ${fmt(controls.qnhHpa, 2)} hPa`} ile statik hat basıncından hesaplanıyor.`,
    );
  }

  const vsi: string[] = [];
  if (faults.staticBlocked && !controls.altStatic) {
    vsi.push("Statik hat dondu: VSI sıfıra iner.");
  } else if (controls.altStatic || faults.staticLeakCabin) {
    vsi.push(
      "Statik hattaki basamak nedeniyle seçim anında kısa bir tırmanış görülür, sonra gerçek dikey hıza döner.",
    );
  } else {
    vsi.push(
      `Kapiler gecikmeli (τ = ${TAU_VSI_S} s) statik basınç değişimi; gerçek ${fmt(readings.trueVsFpm)} ft/min.`,
    );
  }

  const adc: string[] = [];
  if (icing) {
    adc.push("Buzlanma nedeniyle pitot hattı bozuk, ADC hızları yanıltıcı.");
  }
  if (faults.staticBlocked && !controls.altStatic) {
    adc.push("ADC statik hattı dondu: basınç irtifası ve dikey hız sabit.");
  } else {
    adc.push(
      `ADC hat basınçlarından: CAS, Mach, TAS, SAT ve TAT gecikmesiz hesaplanır.`,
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
  const env = environment(flight);
  const pPl = system.pitotPa;
  const pSl = system.staticPa;
  const qcHat = Math.max(0, pPl - pSl);
  const iasKt = casKtFromQc(qcHat);
  const adcCasKt = iasKt;
  const adcMach = machFromQcPs(qcHat, pSl);
  const satK = env.satK;
  const aKt = speedOfSoundKt(satK);
  const adcTasKt = adcMach * aKt;
  const tatK = tatFromMachK(satK, adcMach);
  const altFt = pressureAltitudeFt(pSl, qnhPa(controls));
  const adcPressAltFt = pressureAltitudeFt(pSl);

  const trueMach = machFromQcPs(env.qc, env.ps);
  const trueTasKt = trueMach * aKt;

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
    satC: satK - 273.15,
    tatC: tatK - 273.15,
    trueAltFt: env.altFt,
    trueCasKt: flight.casKt,
    trueVsFpm: flight.vsFpm,
    trueMach,
    trueTasKt,
    oatC: env.oatC,
    pPlPa: pPl,
    pSlPa: pSl,
    psPa: env.ps,
    ptPa: env.pt,
    qcPa: env.qc,
    qcHatPa: qcHat,
    pitotBlocked: inletBlocked(state) || drainBlocked(state),
    staticBlocked: faults.staticBlocked && !controls.altStatic,
    altStaticActive: controls.altStatic,
    icingActive: icingEffective(state, env) && system.iceS > 0,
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
