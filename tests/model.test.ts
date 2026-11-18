import { test } from "node:test";
import assert from "node:assert/strict";
import {
  act,
  advance,
  casKtFromQc,
  createState,
  isaPressurePa,
  isaTemperatureK,
  pressureAltitudeFt,
  qcFromCasKt,
  solve,
  tatFromMachK,
  cabinAltitudeFt,
  FT_M,
  ICE_DRAIN_S,
  ICE_INLET_S,
  P0_PA,
} from "../src/sim/engine.ts";
import { FAULTS, PROFILES } from "../src/sim/catalog.ts";
import type {
  Action,
  FaultId,
  FlightProfile,
  Readings,
  State,
} from "../src/sim/types.ts";

function run(state: State, seconds: number, dt = 0.5): State {
  let s = state;
  for (let t = 0; t < seconds - 1e-9; t += dt) s = advance(s, dt);
  return s;
}

function fault(id: FaultId, on = true): Action {
  return { type: "fault", id, on };
}

function climbProfile(overrides: Partial<FlightProfile> = {}): FlightProfile {
  return {
    id: "tirmanis",
    ad: "Test tırmanış",
    title: "Test climb",
    aciklama: "Test",
    description: "Test",
    startAltFt: 5000,
    targetAltFt: 25000,
    targetVsFpm: 1800,
    startCasKt: 250,
    targetCasKt: 250,
    isaDevC: 0,
    ...overrides,
  };
}

function levelProfile(
  altFt: number,
  casKt: number,
  overrides: Partial<FlightProfile> = {},
): FlightProfile {
  return climbProfile({
    startAltFt: altFt,
    targetAltFt: altFt,
    targetVsFpm: 0,
    startCasKt: casKt,
    targetCasKt: casKt,
    ...overrides,
  });
}

function near(
  actual: number,
  expected: number,
  tol: number,
  msg?: string,
): void {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${msg ?? "değer"}: beklenen ${expected} ± ${tol}, gelen ${actual}`,
  );
}

function withoutHeat(state: State): State {
  return act(state, { type: "controls", patch: { pitotHeat: false } });
}

// ---------------------------------------------------------------- atmosfer

test("ISA deniz seviyesi: P_msl ve ΔT varsayılanları 1013.25 hPa / 15 °C", () => {
  near(isaPressurePa(0) / 100, 1013.25, 1e-6, "p0");
  near(isaTemperatureK(0) - 273.15, 15, 1e-9, "T0");
  const r = solve(createState(levelProfile(0, 250)));
  near(r.psPa / 100, 1013.25, 1e-6, "readings ps");
  near(r.oatC, 15, 1e-9, "readings OAT");
});

test("ISA 10 000 ft: ≈ 696.8 hPa ve −4.8 °C", () => {
  const h = 10000 * FT_M;
  near(isaPressurePa(h) / 100, 696.8, 0.1, "p");
  near(isaTemperatureK(h) - 273.15, -4.8, 0.05, "T");
});

test("ISA 36 089 ft (tropopoz): 226.3 hPa ve −56.5 °C", () => {
  const h = 36089 * FT_M;
  near(isaPressurePa(h) / 100, 226.3, 0.1, "p11");
  near(isaTemperatureK(h) - 273.15, -56.5, 0.1, "T11");
});

test("Stratosfer 40 000 ft: 187.5 hPa, izotermal", () => {
  near(isaPressurePa(40000 * FT_M) / 100, 187.5, 0.1, "p");
  near(isaTemperatureK(40000 * FT_M) - 273.15, -56.5, 1e-9, "T");
});

test("Stratosfer 45 000 ft: 147.5 hPa ve −56.5 °C", () => {
  near(isaPressurePa(45000 * FT_M) / 100, 147.5, 0.1, "p");
  near(isaTemperatureK(45000 * FT_M) - 273.15, -56.5, 1e-9, "T");
});

test("Basınç irtifası iki katmanlı ters: troposfer ve stratosfer gidiş-dönüşü", () => {
  near(pressureAltitudeFt(P0_PA), 0, 1e-6, "deniz seviyesi");
  near(pressureAltitudeFt(isaPressurePa(3048)), 10000, 0.01, "troposfer");
  near(
    pressureAltitudeFt(isaPressurePa(36089 * FT_M)),
    36089,
    1,
    "tropopoz (11 000 m)",
  );
  for (const ft of [40000, 45000]) {
    near(pressureAltitudeFt(isaPressurePa(ft * FT_M)), ft, 0.01, `${ft} ft`);
  }
});

test("Altimetre QNH 1003 ile stratosferde sürekli: 35 800–36 400 ft tekdüze artar", () => {
  const qnhPa = 1003 * 100;
  let prev = pressureAltitudeFt(isaPressurePa(35800 * FT_M), qnhPa);
  for (let ft = 35900; ft <= 36400; ft += 100) {
    const alt = pressureAltitudeFt(isaPressurePa(ft * FT_M), qnhPa);
    const step = alt - prev;
    assert.ok(step > 0, `${ft} ft: altimetre artmalı (${step} ft)`);
    assert.ok(
      step >= 70 && step <= 130,
      `${ft} ft: ardışık fark 70–130 ft olmalı, gelen ${step.toFixed(2)} ft`,
    );
    prev = alt;
  }
});

test("QNH 1013.25 ve STD'de stratosfer taraması eski formülle birebir aynı", () => {
  // Eski motor: stratosfer kolu her zaman ISA P11 referansını kullanıyordu.
  const oldAltitudeFt = (pPa: number, refPa = P0_PA): number => {
    const p = Math.max(pPa, 1);
    const p11 = 101325 * Math.pow(216.65 / 288.15, 5.25588);
    const hM =
      p >= p11
        ? (288.15 / 0.0065) * (1 - Math.pow(p / refPa, 1 / 5.25588))
        : 11000 - ((287.053 * 216.65) / 9.80665) * Math.log(p / p11);
    return hM / 0.3048;
  };
  for (let ft = 35800; ft <= 36400; ft += 100) {
    const p = isaPressurePa(ft * FT_M);
    near(
      pressureAltitudeFt(p, 1013.25 * 100),
      oldAltitudeFt(p, 1013.25 * 100),
      1e-6,
      `${ft} ft QNH 1013.25`,
    );
    near(pressureAltitudeFt(p), oldAltitudeFt(p), 1e-6, `${ft} ft STD`);
  }
});

test("ΔT irtifa-basınç ilişkisini SPEC formülüne göre değiştirir", () => {
  const h = 5000 * FT_M;
  near(isaTemperatureK(h, 10) - isaTemperatureK(h), 10, 1e-9, "ΔT");
  // ISA formülünde T0' büyüdükçe sabit irtifadaki basınç artar; soğuk havada azalır.
  assert.ok(isaPressurePa(h, 10) > isaPressurePa(h, 0), "T0' büyük → p büyük");
  assert.ok(isaPressurePa(h, -10) < isaPressurePa(h, 0), "T0' küçük → p küçük");
});

test("P_msl gerçek statik basıncı ölçekler", () => {
  const h = 3048;
  near(
    isaPressurePa(h, 0, 100000) / 100000,
    isaPressurePa(h) / P0_PA,
    1e-9,
    "oran",
  );
  const s = createState(levelProfile(10000, 250));
  const lower = act(s, { type: "controls", patch: { pMslHpa: 1003 } });
  const r = solve(lower);
  near(r.psPa / 100, isaPressurePa(3048, 0, 100300) / 100, 1e-9, "ps");
  assert.ok(r.psPa < solve(s).psPa, "1003 hPa daha düşük statik");
});

// --------------------------------------------------------- altimetre hataları

test("Altimetre hatası: gerçek 10 000 ft, ΔT −20 → ≈ 10 746 ft", () => {
  const s = act(createState(levelProfile(10000, 250)), {
    type: "target",
    isaDevC: -20,
  });
  near(solve(run(s, 1)).altFt, 10746, 15, "soğuk hava");
});

test("Altimetre hatası: gerçek 10 000 ft, ΔT +20 → ≈ 9 351 ft", () => {
  const s = act(createState(levelProfile(10000, 250)), {
    type: "target",
    isaDevC: 20,
  });
  near(solve(run(s, 1)).altFt, 9351, 15, "sıcak hava");
});

test("Altimetre hatası: P_msl 1003 hPa, QNH 1013.25 → ≈ 10 262 ft", () => {
  const s = act(createState(levelProfile(10000, 250)), {
    type: "controls",
    patch: { pMslHpa: 1003 },
  });
  near(solve(run(s, 1)).altFt, 10262, 15, "alçak basınç");
});

test("Altimetre hatası: P_msl 1003 hPa, QNH 1003 ayarlı → 10 000 ft", () => {
  let s = act(createState(levelProfile(10000, 250)), {
    type: "controls",
    patch: { pMslHpa: 1003 },
  });
  s = run(s, 1);
  const fixed = act(s, {
    type: "controls",
    patch: { std: false, qnhHpa: 1003 },
  });
  near(solve(fixed).altFt, 10000, 0.01, "doğru QNH");
});

test("QNH ayarı altimetre okumasını kaydırır, STD 1013.25 hPa kullanır", () => {
  const base = createState(levelProfile(0, 250));
  near(solve(base).altFt, 0, 1e-6, "STD");
  const low = act(base, {
    type: "controls",
    patch: { std: false, qnhHpa: 1000 },
  });
  const high = act(base, {
    type: "controls",
    patch: { std: false, qnhHpa: 1030 },
  });
  near(solve(low).altFt, -13.25 * 27, 40, "QNH 1000");
  near(solve(high).altFt, 16.75 * 27, 40, "QNH 1030");
  const back = act(low, { type: "controls", patch: { std: true } });
  near(solve(back).altFt, 0, 1e-6, "STD'ye dönüş");
  near(solve(base).adcPressAltFt, 0, 1e-6, "basınç irtifası referansı 1013.25");
});

// --------------------------------------------------------------- hız ve ADC

test("CAS → qc → CAS gidiş-dönüşü (0, 100, 250, 264, 350 kt)", () => {
  for (const cas of [0, 100, 250, 264, 350]) {
    near(casKtFromQc(qcFromCasKt(cas)), cas, 1e-9, `CAS ${cas}`);
  }
  near(casKtFromQc(-50), 0, 0, "negatif qc");
  near(qcFromCasKt(0), 0, 1e-9, "qc(0)");
});

test("FL350, 264 kt ISA: M 0.779, SAT −54.3 °C, TAT −27.8 °C, TAS 449 kt", () => {
  const r = solve(run(createState("seyir"), 2));
  near(r.adcMach, 0.779, 0.002, "Mach");
  near(r.satC, -54.3, 0.2, "SAT");
  near(r.tatC, -27.8, 0.2, "TAT");
  near(r.adcTasKt, 449.0, 1.5, "ADC TAS");
  near(r.trueTasKt, 449.0, 1.5, "gerçek TAS");
  near(r.satAdcC, r.satC, 1e-9, "normalde SAT_adc = gerçek SAT");
  near(r.adcCasKt, 264, 0.01, "ADC CAS");
});

test("TAT = SAT·(1 + 0.2·M²)", () => {
  near(tatFromMachK(219, 0) - 219, 0, 1e-9, "M0");
  near(tatFromMachK(219, 0.8) / 219, 1.128, 1e-6, "M0.8");
  const r = solve(createState("seyir"));
  near(
    r.tatC,
    r.satC + 0.2 * r.trueMach ** 2 * (r.satC + 273.15),
    0.01,
    "readings",
  );
});

test("Normal durumda IAS = CAS, altimetre doğru, VSI ≈ gerçek", () => {
  const r = solve(run(createState("seyir"), 2));
  near(r.iasKt, 264, 0.01, "IAS");
  near(r.altFt, 35000, 0.5, "altimetre");
  near(r.vsiFpm, 0, 0.5, "VSI");
  near(r.adcPressAltFt, 35000, 0.5, "basınç irtifası");
  near(r.trueSatC, r.satC, 1e-12, "gerçek SAT alanı");
  near(r.cabinAltFt, 8000, 1e-9, "FL350'de kabin irtifası üst sınırda");
});

test("Kabin irtifası min(8000 ft, 0.23·irtifa)", () => {
  near(cabinAltitudeFt(10000), 2300, 1e-9, "10 000 ft");
  near(cabinAltitudeFt(20000), 4600, 1e-9, "20 000 ft");
  near(cabinAltitudeFt(35000), 8000, 1e-9, "35 000 ft");
  near(cabinAltitudeFt(0), 0, 1e-9, "0 ft");
});

// ------------------------------------------------------------------ arızalar

test("pitotInletBlocked: tam üstel boşalma, IAS 10 s'de 45–55 kt, 20 s'de < 10, 30 s'de ≈ 0", () => {
  const base = act(createState("seyir"), fault("pitotInletBlocked"));
  const at10 = solve(run(base, 10));
  assert.ok(at10.iasKt > 45 && at10.iasKt < 55, `10 s IAS ${at10.iasKt}`);
  const at20 = solve(run(base, 20));
  assert.ok(at20.iasKt < 10, `20 s IAS ${at20.iasKt} < 10`);
  near(at20.iasKt, 9.6, 0.5, "20 s referans");
  const at30 = solve(run(base, 30));
  near(at30.iasKt, 1.8, 0.5, "30 s referans");
  assert.ok(at30.iasKt < 3, `30 s IAS ${at30.iasKt} ≈ 0`);
  near(at30.altFt, 35000, 0.5, "altimetre normal");
  near(at30.vsiFpm, 0, 0.5, "VSI normal");
  near(at30.trueCasKt, 264, 1e-9, "gerçek CAS değişmedi");
  assert.equal(at30.pitotInletBlocked, true);
  assert.equal(at30.pitotDrainBlocked, false);
});

test("pitotInletBlocked 30 s: SAT_adc = TAT, TAS_adc 3.5 kt, TAT doğru", () => {
  const base = act(createState("seyir"), fault("pitotInletBlocked"));
  const r = solve(run(base, 30));
  near(r.tatC, -27.8, 0.2, "TAT değişmedi");
  near(r.satAdcC, -27.8, 0.2, "SAT_adc TAT'a eşit");
  near(r.satAdcC, r.tatC, 0.05, "SAT_adc = TAT");
  near(r.adcTasKt, 3.5, 0.3, "TAS_adc");
  assert.ok(r.adcTasKt < 10, "TAS_adc < 10 kt");
  near(r.satC, -54.3, 0.2, "gerçek SAT bozulmadı");
});

test("pitotInletDrainBlocked: tırmanışta IAS artar, hat basıncı donar", () => {
  let s = advance(createState(climbProfile()), 1);
  const iasBefore = solve(s).iasKt;
  s = act(s, fault("pitotInletDrainBlocked"));
  s = advance(s, 0.5);
  const frozenPa = solve(s).pPlPa;
  s = run(s, 60);
  const r = solve(s);
  assert.ok(r.iasKt > iasBefore + 30, `IAS ${iasBefore} → ${r.iasKt} artmalı`);
  near(r.pPlPa, frozenPa, 1e-6, "pitot hattı arıza anında dondu");
  near(r.altFt, r.trueAltFt, 1e-6, "altimetre doğru kaldı");
  assert.equal(r.pitotDrainBlocked, true);
});

test("pitotInletDrainBlocked: alçalışta IAS azalır", () => {
  let s = advance(
    createState(
      climbProfile({
        startAltFt: 25000,
        targetAltFt: 5000,
        targetVsFpm: -1800,
      }),
    ),
    1,
  );
  const iasBefore = solve(s).iasKt;
  s = act(s, fault("pitotInletDrainBlocked"));
  s = run(s, 60);
  const r = solve(s);
  assert.ok(r.iasKt < iasBefore - 20, `IAS ${iasBefore} → ${r.iasKt} azalmalı`);
});

test("staticBlocked: altimetre donar, VSI sıfıra iner, tırmanışta IAS düşük", () => {
  let s = act(createState(climbProfile()), fault("staticBlocked"));
  s = advance(s, 0.5);
  const frozenFt = solve(s).altFt;
  s = run(s, 60);
  const r = solve(s);
  near(r.altFt, frozenFt, 1e-6, "altimetre dondu");
  assert.ok(Math.abs(r.vsiFpm) < 5, `VSI ${r.vsiFpm} ≈ 0 olmalı`);
  assert.ok(r.iasKt < 200, `IAS ${r.iasKt} düşük olmalı`);
  assert.ok(r.trueAltFt > 6000, "uçak gerçekten tırmandı");
  assert.equal(r.staticBlocked, true);
  assert.equal(r.pitotBlocked, false);
});

test("staticBlocked + alçalma: IAS yüksek okur", () => {
  let s = advance(
    createState(
      climbProfile({
        startAltFt: 25000,
        targetAltFt: 5000,
        targetVsFpm: -1800,
      }),
    ),
    1,
  );
  s = act(s, fault("staticBlocked"));
  s = run(s, 120);
  assert.ok(solve(s).iasKt > 300, `IAS ${solve(s).iasKt} yüksek olmalı`);
});

test("staticBlocked + alternatif statik statik hattı canlandırır", () => {
  let s = advance(createState(climbProfile()), 1);
  s = act(s, fault("staticBlocked"));
  s = run(s, 30);
  const frozen = solve(s);
  s = act(s, { type: "controls", patch: { altStatic: true } });
  s = run(s, 30);
  const r = solve(s);
  assert.ok(r.altFt > frozen.altFt + 500, "altimetre yeniden tırmandı");
  assert.ok(
    Math.abs(r.altFt - r.trueAltFt) < 150,
    `kalan hata küçük konum hatası (${r.altFt - r.trueAltFt} ft)`,
  );
  assert.equal(r.staticBlocked, false);
  assert.equal(r.altStaticActive, true);
});

test("staticLeakCabin FL350/264: ALT −891 ft, IAS 252.6 kt", () => {
  let s = advance(createState("seyir"), 1);
  s = act(s, fault("staticLeakCabin"));
  s = run(s, 30);
  const r = solve(s);
  near(r.altFt - r.trueAltFt, -891, 15, "ALT hatası");
  near(r.iasKt, 252.6, 0.5, "IAS");
  near(r.vsiFpm, 0, 5, "VSI oturdu");
});

test("staticLeakCabin: sızıntı anında VSI kısa bir alçalma gösterir", () => {
  let s = advance(createState("seyir"), 1);
  const before = solve(s);
  s = act(s, fault("staticLeakCabin"));
  const after = solve(advance(s, 0.5));
  assert.ok(after.vsiFpm < -100, `seçim anında VSI ${after.vsiFpm} < -100`);
  assert.ok(after.altFt < before.altFt - 100, "altimetre düştü");
  assert.ok(after.iasKt < before.iasKt - 1, "IAS düştü");
});

test("Alternatif statik FL350/264: ALT +104 ft, IAS +1.27 kt", () => {
  let s = act(createState("seyir"), {
    type: "controls",
    patch: { altStatic: true },
  });
  s = run(s, 30);
  const r = solve(s);
  near(r.altFt - r.trueAltFt, 104, 2, "ALT hatası");
  near(r.iasKt - r.trueCasKt, 1.27, 0.1, "IAS hatası");
});

test("Alternatif statik 5000 ft / 250 kt: ALT +33 ft", () => {
  let s = act(createState(levelProfile(5000, 250)), {
    type: "controls",
    patch: { altStatic: true },
  });
  s = run(s, 5);
  const r = solve(s);
  near(r.altFt - r.trueAltFt, 33, 2, "ALT hatası");
});

test("Alternatif statik seçimi VSI'da kısa bir tırmanış gösterir", () => {
  let s = advance(createState("seyir"), 1);
  const before = solve(s);
  s = act(s, { type: "controls", patch: { altStatic: true } });
  const after = solve(advance(s, 0.5));
  assert.ok(after.vsiFpm > 100, `seçim anında VSI ${after.vsiFpm} > 100`);
  assert.ok(after.altFt > before.altFt + 100, "altimetre yüksek");
  near(solve(run(s, 90)).vsiFpm, 0, 5, "VSI oturur");
});

// -------------------------------------------------------------------- buzlanma

function icingState(profile: FlightProfile = climbProfile()): State {
  let s = withoutHeat(createState(profile));
  s = act(s, { type: "controls", patch: { icing: true } });
  return act(s, fault("pitotHeatFail"));
}

test("pitotHeatFail + buzlanma: 45 s giriş tıkanır, 90 s drenaj donar", () => {
  let s = icingState(levelProfile(10000, 250));
  s = run(s, ICE_INLET_S + 5);
  const atInlet = solve(s);
  assert.ok(atInlet.iceS >= ICE_INLET_S, "giriş buzlandı");
  assert.ok(atInlet.iasKt < 240, `IAS ${atInlet.iasKt} düşmeli`);
  s = run(s, ICE_DRAIN_S - ICE_INLET_S);
  const atDrain = solve(s);
  assert.ok(atDrain.iceS >= ICE_DRAIN_S, "drenaj dondu");
  near(solve(run(s, 30)).iasKt, atDrain.iasKt, 0.01, "IAS dondu");
});

test("Pitot ısıtma açıkken buzlanma tıkamaz", () => {
  let s = createState("seyir");
  s = act(s, { type: "controls", patch: { icing: true } });
  s = run(s, 120);
  const r = solve(s);
  near(r.iasKt, 264, 0.1, "tıkanma yok");
  assert.equal(r.iceS, 0);
});

test("Isıtma geç açılırsa buz 20 s'de çözülür", () => {
  let s = icingState(levelProfile(10000, 250));
  s = run(s, 100);
  assert.ok(solve(s).iceS >= ICE_DRAIN_S, "buz birikti");
  s = act(s, { type: "fault", id: "pitotHeatFail", on: false });
  s = act(s, { type: "controls", patch: { pitotHeat: true } });
  s = run(s, 20);
  near(solve(s).iceS, 0, 0.5, "20 s'de çözüldü");
  near(solve(s).iasKt, 250, 0.5, "IAS normal");
});

test("Buz kalıcı: ortam kapanınca OAT ≤ 0 °C iken kaybolmaz", () => {
  let s = icingState(levelProfile(10000, 250));
  s = run(s, 60);
  const buz = solve(s).iceS;
  assert.ok(buz >= 45, `buz ${buz}`);
  s = act(s, { type: "controls", patch: { icing: false } });
  s = run(s, 60);
  const r = solve(s);
  assert.ok(r.oatC <= 0, `OAT ${r.oatC} ≤ 0`);
  assert.ok(r.iceS >= buz, `buz ortam kapalıyken kaldı: ${r.iceS}`);
  assert.equal(r.icingActive, true);
});

test("Buz kalıcı: ısıtma yokken OAT > 0 °C ise 60 s'de çözülür", () => {
  // OAT 0–5 °C aralığı ≈ 5 000–7 500 ft: hem birikim eşiğinde hem donma üstünde.
  let s = icingState(levelProfile(6000, 250));
  s = run(s, 60);
  const buz = solve(s).iceS;
  assert.ok(buz >= 45, `buz ${buz}`);
  assert.ok(solve(s).oatC > 0, "OAT > 0");
  s = act(s, { type: "controls", patch: { icing: false } });
  s = run(s, 60);
  near(solve(s).iceS, 0, 0.5, "60 s'de çözüldü");
  near(solve(s).iasKt, 250, 1, "IAS normale döndü");
});

test("Buzlanma ortamı OAT > +5 °C iken birikmez", () => {
  let s = createState(levelProfile(0, 250));
  assert.ok(solve(s).oatC > 5, "sıcak ortam");
  s = act(s, { type: "controls", patch: { icing: true } });
  s = withoutHeat(s);
  s = act(s, fault("pitotHeatFail"));
  s = run(s, 120);
  const r = solve(s);
  assert.equal(r.iceS, 0);
  near(r.iasKt, r.adcCasKt, 1e-9, "IAS normal");
});

// ----------------------------------------------------------------- action'lar

test("act: hedef sınırları — irtifa 0–45 000 ft, CAS 60–350 kt", () => {
  let s = createState("tirmanis");
  s = act(s, {
    type: "target",
    altFt: 999999,
    casKt: 900,
    vsFpm: 20000,
    isaDevC: -100,
  });
  assert.equal(s.flight.targetAltFt, 45000);
  assert.equal(s.flight.targetCasKt, 350);
  assert.equal(s.flight.targetVsFpm, 6000);
  assert.equal(s.flight.isaDevC, -40);
  const low = act(s, { type: "target", altFt: -500, casKt: 10 });
  assert.equal(low.flight.targetAltFt, 0);
  assert.equal(low.flight.targetCasKt, 60);
});

test("act: arıza kapa, profil yükle, sıfırla, P_msl sınırla", () => {
  let s = createState("tirmanis");
  const off = act(s, { type: "fault", id: "staticBlocked", on: false });
  assert.equal(off.faults.staticBlocked, false);
  const seyir = act(off, { type: "profile", id: "seyir" });
  assert.equal(seyir.profileId, "seyir");
  near(seyir.flight.altM, 35000 * FT_M, 1e-6, "profil başlangıcı");
  const reset = act(seyir, { type: "reset" });
  near(reset.flight.altM, 35000 * FT_M, 1e-6, "sıfırlama");
  assert.equal(reset.system.timeS, 0);
  const clamp = act(s, { type: "controls", patch: { pMslHpa: 5000 } });
  assert.equal(clamp.controls.pMslHpa, 1085);
});

test("advance deterministik: büyük dt ile küçük dt aynı sonucu verir", () => {
  const a = run(createState("tirmanis"), 20, 0.5);
  const b = advance(createState("tirmanis"), 20);
  near(solve(b).trueAltFt, solve(a).trueAltFt, 1e-6, "irtifa");
  near(solve(b).vsiFpm, solve(a).vsiFpm, 1e-6, "VSI");
  assert.equal(solve(advance(createState("tirmanis"), 0)).timeS, 0);
});

test("Tırmanış hedef irtifaya dikey hız sınırıyla yaklaşır", () => {
  const r = solve(run(createState(climbProfile()), 60));
  near(r.trueAltFt, 6800, 1, "60 s'de irtifa");
  near(r.vsiFpm, 1800, 2, "VSI");
  near(r.iasKt, 250, 0.05, "IAS = CAS");
  near(r.adcVsFpm, 1800, 2, "ADC dikey hızı");
});

// ---------------------------------------------------------------- why metinleri

const NORMAL_PHRASE = /\bnormal\b/i;

function assertWhyWellFormed(r: Readings, label: string): void {
  for (const key of ["asi", "alt", "vsi", "adc"] as const) {
    assert.ok(r.why[key].length > 10, `${label} ${key} açıklaması dolu`);
  }
}

test("Arızalıyken hiçbir 'why' açıklaması 'normal' demez", () => {
  const scenarios: Array<[string, State]> = [
    [
      "pitotInletBlocked",
      act(createState("seyir"), fault("pitotInletBlocked")),
    ],
    [
      "pitotInletDrainBlocked",
      act(createState("seyir"), fault("pitotInletDrainBlocked")),
    ],
    ["staticBlocked", act(createState("seyir"), fault("staticBlocked"))],
    ["staticLeakCabin", act(createState("seyir"), fault("staticLeakCabin"))],
    [
      "alternatif statik",
      act(createState("seyir"), {
        type: "controls",
        patch: { altStatic: true },
      }),
    ],
    [
      "pitotHeatFail",
      act(act(createState("seyir"), fault("pitotHeatFail")), {
        type: "controls",
        patch: { pitotHeat: false },
      }),
    ],
  ];
  for (const [label, state] of scenarios) {
    const r = solve(state);
    assertWhyWellFormed(r, label);
    for (const key of ["asi", "alt", "vsi", "adc"] as const) {
      assert.ok(
        !NORMAL_PHRASE.test(r.why[key]),
        `${label}: why.${key} "normal" içermemeli → "${r.why[key]}"`,
      );
    }
  }
});

test("Arızalıyken buzlanma: 'why' metinleri 'normal' demez", () => {
  const r = solve(run(icingState(levelProfile(10000, 250)), 60));
  assertWhyWellFormed(r, "buzlanma");
  for (const key of ["asi", "alt", "vsi", "adc"] as const) {
    assert.ok(
      !NORMAL_PHRASE.test(r.why[key]),
      `buzlanma: why.${key} "normal" içermemeli → "${r.why[key]}"`,
    );
  }
});

test("Normal durumda 'why' metinleri dolu ve hatların normal olduğunu söyler", () => {
  const r = solve(createState("seyir"));
  assertWhyWellFormed(r, "normal");
  assert.match(r.why.asi, /normal/i);
  assert.ok(r.why.adc.includes("TAT"));
});

test("staticBlocked + alternatif statik 'why' metni statik tıkanmayı 'aktif' saymaz", () => {
  let s = advance(createState(climbProfile()), 1);
  s = act(s, fault("staticBlocked"));
  s = act(s, { type: "controls", patch: { altStatic: true } });
  const r = solve(run(s, 5));
  assert.ok(!r.why.alt.includes("tıkalı"), r.why.alt);
  assert.match(r.why.alt, /Alternatif statik/);
  assert.equal(r.staticBlocked, false);
});

// ------------------------------------------------------------------- katalog

test("Katalog: pitotInletDrainBlocked adı davranışı tam söyler", () => {
  const meta = FAULTS.find((f) => f.id === "pitotInletDrainBlocked");
  assert.ok(meta);
  assert.equal(meta.ad, "Pitot girişi ve drenajı tıkalı");
});

test("Katalog: her arıza ve profil Türkçe/İngilizce alanlarla tanımlı", () => {
  assert.equal(FAULTS.length, 5);
  for (const f of FAULTS) {
    assert.ok(
      f.ad && f.title && f.aciklama && f.description && f.belirti && f.symptom,
    );
    assert.ok(
      !/0\.03·qc/.test(f.aciklama),
      `${f.id} eski katsayı metni taşımamalı`,
    );
  }
  assert.equal(PROFILES.length, 3);
  for (const p of PROFILES) {
    assert.ok(p.ad && p.title && p.aciklama && p.description);
    assert.ok(Number.isFinite(p.targetVsFpm));
  }
});

test("Katalog: staticLeakCabin metni modele uyar (düşük okur, VSI alçalma)", () => {
  const meta = FAULTS.find((f) => f.id === "staticLeakCabin");
  assert.ok(meta);
  assert.match(meta.aciklama, /0\.02/);
  assert.match(meta.belirti, /düşük/);
  assert.match(meta.belirti, /alçalma/);
});
