import { test } from "node:test";
import assert from "node:assert/strict";
import {
  act,
  advance,
  casKtFromQc,
  createState,
  isaPressurePa,
  isaTemperatureK,
  machFromQcPs,
  pressureAltitudeFt,
  qcFromCasKt,
  solve,
  speedOfSoundKt,
  tatFromMachK,
  FT_M,
  ICE_DRAIN_S,
  ICE_INLET_S,
} from "../src/sim/engine.ts";
import { FAULTS, PROFILES } from "../src/sim/catalog.ts";
import type {
  Action,
  FaultId,
  FlightProfile,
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

test("ISA deniz seviyesi: 1013.25 hPa ve 15 °C", () => {
  near(isaPressurePa(0) / 100, 1013.25, 1e-6, "p0");
  near(isaTemperatureK(0) - 273.15, 15, 1e-9, "T0");
});

test("ISA 10 000 ft (3048 m): ≈ 696.8 hPa ve −4.8 °C", () => {
  const h = 10000 * FT_M;
  near(isaPressurePa(h) / 100, 696.8, 0.1, "p");
  near(isaTemperatureK(h) - 273.15, -4.8, 0.05, "T");
});

test("ISA sıcaklık sapması T'yi değiştirir, basıncı değiştirmez", () => {
  const h = 3048;
  near(isaTemperatureK(h, 10) - isaTemperatureK(h), 10, 1e-9, "ΔT");
  near(isaPressurePa(h), isaPressurePa(h), 0, "p");
  const base = createState("seyir");
  const warm = act(base, { type: "target", isaDevC: 10 });
  const r0 = solve(base);
  const r1 = solve(warm);
  assert.equal(r1.psPa, r0.psPa);
  near(r1.satC - r0.satC, 10, 1e-9, "SAT");
});

test("Basınç irtifası formülü: 101325 Pa → 0 ft, 696.8 hPa → ≈ 10 000 ft", () => {
  near(pressureAltitudeFt(101325), 0, 1e-6, "deniz seviyesi");
  near(pressureAltitudeFt(69682), 9998.4, 2, "10 000 ft civarı");
  near(pressureAltitudeFt(isaPressurePa(3048)), 10000, 0.01, "gidiş-dönüş");
});

test("CAS → qc → CAS gidiş-dönüşü (0, 100, 250, 264, 350 kt)", () => {
  for (const cas of [0, 100, 250, 264, 350]) {
    near(casKtFromQc(qcFromCasKt(cas)), cas, 1e-9, `CAS ${cas}`);
  }
  near(casKtFromQc(-50), 0, 0, "negatif qc");
  near(qcFromCasKt(0), 0, 1e-9, "qc(0)");
});

test("Mach ve TAS: FL350, düşük hızda M0.78 ISA'da TAS ≈ 449 kt", () => {
  const ps = isaPressurePa(35000 * FT_M);
  const qc = qcFromCasKt(264);
  const mach = machFromQcPs(qc, ps);
  near(mach, 0.7789, 0.002, "Mach");
  const t = isaTemperatureK(35000 * FT_M);
  near(t - 273.15, -54.3, 0.2, "SAT");
  const tas = mach * speedOfSoundKt(t);
  near(tas, 449, 1.5, "TAS");
  near(speedOfSoundKt(288.15), 661.4, 1, "deniz seviyesi ses hızı");
});

test("TAT = SAT·(1 + 0.2·M²)", () => {
  const satK = 219;
  near(tatFromMachK(satK, 0) - satK, 0, 1e-9, "M0");
  near(tatFromMachK(satK, 0.8) / satK, 1.128, 1e-6, "M0.8");
});

test("Normal durumda IAS = CAS, altimetre doğru, VSI ≈ gerçek", () => {
  const s = run(createState("seyir"), 2);
  const r = solve(s);
  near(r.iasKt, 264, 0.01, "IAS");
  near(r.altFt, 35000, 0.5, "altimetre");
  near(r.vsiFpm, 0, 0.5, "VSI");
  near(r.adcCasKt, 264, 0.01, "ADC CAS");
  near(r.adcPressAltFt, 35000, 0.5, "basınç irtifası");
  near(r.satC, r.tatC - 0.2 * r.adcMach ** 2 * (r.satC + 273.15), 0.01, "TAT");
});

test("QNH ayarı altimetre okumasını kaydırır, STD 1013.25 hPa kullanır", () => {
  const base = createState(climbProfile({ startAltFt: 0, targetAltFt: 0 }));
  const std = solve(base);
  near(std.altFt, 0, 1e-6, "STD");
  const low = act(base, {
    type: "controls",
    patch: { std: false, qnhHpa: 1000 },
  });
  const high = act(base, {
    type: "controls",
    patch: { std: false, qnhHpa: 1030 },
  });
  // Kollsman penceresini düşürmek göstergeyi düşürür (~27 ft/hPa).
  near(solve(low).altFt, -13.25 * 27, 40, "QNH 1000");
  near(solve(high).altFt, 16.75 * 27, 40, "QNH 1030");
  const stitched = act(low, { type: "controls", patch: { std: true } });
  near(solve(stitched).altFt, 0, 1e-6, "STD'ye dönüş");
});

test("Tırmanış hedef irtifaya dikey hız sınırıyla yaklaşır", () => {
  const s0 = createState(climbProfile());
  const s1 = run(s0, 60);
  const r = solve(s1);
  near(r.trueAltFt, 6800, 1, "60 s'de irtifa");
  near(r.vsiFpm, 1800, 2, "VSI");
  near(r.iasKt, 250, 0.05, "IAS = CAS");
  near(r.adcVsFpm, 1800, 2, "ADC dikey hızı");
});

test("pitotInletBlocked: IAS sıfıra iner, altimetre ve VSI normal kalır", () => {
  let s = act(createState("seyir"), fault("pitotInletBlocked"));
  s = run(s, 20);
  const r = solve(s);
  assert.ok(r.iasKt < 12, `IAS ${r.iasKt} < 12 olmalı`);
  near(r.altFt, 35000, 0.5, "altimetre");
  near(r.vsiFpm, 0, 0.5, "VSI");
  near(r.pPlPa, r.psPa, 30, "pitot hattı statik basınca boşaldı");
  assert.equal(r.trueCasKt, 264);
});

test("pitotInletDrainBlocked: tırmanışta IAS artar", () => {
  let s = createState(climbProfile());
  s = advance(s, 1);
  const iasBefore = solve(s).iasKt;
  s = act(s, fault("pitotInletDrainBlocked"));
  s = advance(s, 0.5);
  const frozenPa = solve(s).pPlPa;
  s = run(s, 60);
  const r = solve(s);
  assert.ok(r.iasKt > iasBefore + 30, `IAS ${iasBefore} → ${r.iasKt} artmalı`);
  near(r.pPlPa, frozenPa, 1e-6, "pitot hattı arıza anında dondu");
});

test("pitotInletDrainBlocked: alçalışta IAS azalır", () => {
  let s = createState(
    climbProfile({ startAltFt: 25000, targetAltFt: 5000, targetVsFpm: -1800 }),
  );
  s = advance(s, 1);
  const iasBefore = solve(s).iasKt;
  s = act(s, fault("pitotInletDrainBlocked"));
  s = run(s, 60);
  const r = solve(s);
  assert.ok(r.iasKt < iasBefore - 20, `IAS ${iasBefore} → ${r.iasKt} azalmalı`);
});

test("staticBlocked: altimetre donar, VSI sıfıra iner, tırmanışta IAS düşük", () => {
  let s = createState(climbProfile());
  s = act(s, fault("staticBlocked"));
  s = advance(s, 0.5);
  const frozenFt = solve(s).altFt;
  s = run(s, 60);
  const r = solve(s);
  near(r.altFt, frozenFt, 1e-6, "altimetre dondu");
  assert.ok(Math.abs(r.vsiFpm) < 5, `VSI ${r.vsiFpm} ≈ 0 olmalı`);
  assert.ok(r.iasKt < 200, `IAS ${r.iasKt} düşük olmalı`);
  assert.ok(r.trueAltFt > 6000, "uçak gerçekten tırmandı");
  assert.equal(r.staticBlocked, true);
});

test("staticBlocked + alçalma: IAS yüksek okur", () => {
  let s = createState(
    climbProfile({ startAltFt: 25000, targetAltFt: 5000, targetVsFpm: -1800 }),
  );
  s = advance(s, 1);
  s = act(s, fault("staticBlocked"));
  s = run(s, 120);
  const r = solve(s);
  assert.ok(r.iasKt > 300, `IAS ${r.iasKt} yüksek olmalı`);
});

test("staticLeakCabin: altimetre ve IAS yüksek okur, VSI kısa tırmanış gösterir", () => {
  let s = createState("seyir");
  s = advance(s, 1);
  const before = solve(s);
  s = act(s, fault("staticLeakCabin"));
  const after = solve(advance(s, 0.5));
  assert.ok(after.vsiFpm > 100, `seçim anında VSI ${after.vsiFpm} > 100`);
  assert.ok(after.iasKt > before.iasKt + 1, "IAS yüksek");
  assert.ok(after.altFt > before.altFt + 100, "altimetre yüksek");
  const settled = solve(run(s, 90));
  near(settled.vsiFpm, 0, 5, "VSI oturur");
});

test("Alternatif statik seçimi staticBlocked hattını canlandırır", () => {
  let s = createState(climbProfile());
  s = advance(s, 1);
  s = act(s, fault("staticBlocked"));
  s = run(s, 30);
  const frozen = solve(s);
  s = act(s, { type: "controls", patch: { altStatic: true } });
  s = run(s, 30);
  const r = solve(s);
  assert.ok(r.altFt > frozen.altFt + 500, "altimetre yeniden tırmandı");
  near(r.altFt, r.trueAltFt, 120, "gerçek irtifaya yakın");
  assert.equal(r.staticBlocked, false);
  assert.equal(r.altStaticActive, true);
});

test("pitotHeatFail + buzlanma: 45 s giriş tıkanır, 90 s drenaj donar", () => {
  let s = createState("seyir");
  s = act(s, { type: "controls", patch: { icing: true } });
  s = act(s, fault("pitotHeatFail"));
  s = run(s, ICE_INLET_S + 5);
  const atInlet = solve(s);
  assert.ok(atInlet.iceS >= ICE_INLET_S, "giriş buzlandı");
  assert.ok(atInlet.iasKt < 200, `IAS ${atInlet.iasKt} düşmeli`);
  s = run(s, ICE_DRAIN_S - ICE_INLET_S);
  const atDrain = solve(s);
  assert.ok(atDrain.iceS >= ICE_DRAIN_S, "drenaj dondu");
  const frozenIas = atDrain.iasKt;
  s = run(s, 30);
  near(solve(s).iasKt, frozenIas, 0.01, "IAS dondu");
});

test("Pitot ısıtma açıkken buzlanma tıkamaz, geç açılırsa 20 s'de çözülür", () => {
  let s = createState("seyir");
  s = act(s, { type: "controls", patch: { icing: true } });
  s = run(s, 120);
  const r = solve(s);
  near(r.iasKt, 264, 0.1, "tıkanma yok");
  assert.equal(r.iceS, 0);

  let ice = act(s, fault("pitotHeatFail"));
  ice = run(ice, 100);
  assert.ok(solve(ice).iceS >= ICE_DRAIN_S, "buz birikti");
  ice = act(ice, { type: "fault", id: "pitotHeatFail", on: false });
  ice = run(ice, 20);
  near(solve(ice).iceS, 0, 0.5, "20 s'de çözüldü");
  near(solve(ice).iasKt, 264, 0.5, "IAS normal");
});

test("Buzlanma ortamı OAT > +5 °C iken etkisiz", () => {
  let s = createState(
    climbProfile({ startAltFt: 0, targetAltFt: 0, targetVsFpm: 0 }),
  );
  assert.ok(solve(s).oatC > 5, "sıcak ortam");
  s = act(s, { type: "controls", patch: { icing: true, pitotHeat: false } });
  s = act(s, fault("pitotHeatFail"));
  s = run(s, 120);
  const r = solve(s);
  assert.equal(r.iceS, 0);
  near(r.iasKt, r.adcCasKt, 1e-9, "IAS normal");
});

test("act: arıza kapa, hedef sınırla, profil yükle, sıfırla", () => {
  let s = createState("tirmanis");
  s = act(s, {
    type: "target",
    altFt: 999999,
    casKt: 900,
    vsFpm: 20000,
    isaDevC: -100,
  });
  assert.equal(s.flight.targetAltFt, 60000);
  assert.equal(s.flight.targetCasKt, 600);
  assert.equal(s.flight.targetVsFpm, 6000);
  assert.equal(s.flight.isaDevC, -40);
  const off = act(s, { type: "fault", id: "staticBlocked", on: false });
  assert.equal(off.faults.staticBlocked, false);
  const seyir = act(off, { type: "profile", id: "seyir" });
  assert.equal(seyir.profileId, "seyir");
  near(seyir.flight.altM, 35000 * FT_M, 1e-6, "profil başlangıcı");
  const reset = act(seyir, { type: "reset" });
  near(reset.flight.altM, 35000 * FT_M, 1e-6, "sıfırlama");
  assert.equal(reset.system.timeS, 0);
});

test("advance deterministik: büyük dt ile küçük dt aynı sonucu verir", () => {
  const a = run(createState("tirmanis"), 20, 0.5);
  const b = advance(createState("tirmanis"), 20);
  near(solve(b).trueAltFt, solve(a).trueAltFt, 1e-6, "irtifa");
  near(solve(b).vsiFpm, solve(a).vsiFpm, 1e-6, "VSI");
  const c = advance(createState("tirmanis"), 0);
  assert.equal(solve(c).timeS, 0);
});

test("Readings Türkçe 'neden' açıklamaları dolu ve arızaya duyarlı", () => {
  const r0 = solve(createState("seyir"));
  for (const key of ["asi", "alt", "vsi", "adc"] as const) {
    assert.ok(r0.why[key].length > 10, `${key} açıklaması dolu`);
  }
  const blocked = solve(act(createState("seyir"), fault("staticBlocked")));
  assert.ok(blocked.why.alt.includes("tıkalı"), "statik tıkanma açıklaması");
});

test("Katalog: her arıza ve profil Türkçe/İngilizce alanlarla tanımlı", () => {
  assert.equal(FAULTS.length, 5);
  for (const f of FAULTS) {
    assert.ok(
      f.ad && f.title && f.aciklama && f.description && f.belirti && f.symptom,
    );
  }
  assert.equal(PROFILES.length, 3);
  for (const p of PROFILES) {
    assert.ok(p.ad && p.title && p.aciklama && p.description);
    assert.ok(Number.isFinite(p.targetVsFpm));
  }
});
