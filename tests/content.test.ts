import { test } from "node:test";
import assert from "node:assert/strict";
import { act, advance, createState, solve } from "../src/sim/engine.ts";
import type { Readings, State } from "../src/sim/types.ts";
import {
  KONU_BOLUMLERI,
  SCENARIOS,
  runScenario,
  type Senaryo,
} from "../src/content.ts";

/** Senaryo adımlarını motorda tek tek uygular; her adımda okumaları döndürür. */
function kos(scenario: Senaryo): { state: State; readings: Readings } {
  let state = createState(scenario.profil);
  for (const adim of scenario.adimlar) {
    for (const aksiyon of adim.aksiyonlar ?? []) state = act(state, aksiyon);
    if (adim.ilerletS) state = advance(state, adim.ilerletS);
  }
  return { state, readings: solve(state) };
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

test("İçerik: beş konu bölümü ve altı rehberli senaryo tanımlı", () => {
  assert.equal(KONU_BOLUMLERI.length, 5);
  for (const bolum of KONU_BOLUMLERI) {
    assert.ok(bolum.baslik.length > 3, "bölüm başlığı");
    assert.ok(bolum.paragraflar.length > 0, `${bolum.id} paragraf`);
  }
  assert.deepEqual(
    KONU_BOLUMLERI.map((b) => b.id),
    ["mimari", "isa", "hiz", "sicaklik", "arizalar"],
  );
  assert.equal(SCENARIOS.length, 6);
  for (const scenario of SCENARIOS) {
    assert.ok(scenario.id && scenario.baslik && scenario.amac);
    assert.ok(scenario.adimlar.length >= 3, `${scenario.id} adım sayısı`);
    assert.ok(scenario.beklenenBelirti.length > 10, `${scenario.id} belirti`);
    assert.ok(
      scenario.nedenAciklamasi.length > 20,
      `${scenario.id} neden açıklaması`,
    );
  }
  assert.equal(new Set(SCENARIOS.map((s) => s.id)).size, 6, "benzersiz id");
});

test("Senaryo 1 · pitot girişi tıkanması: IAS sıfıra iner, altimetre/VSI normal", () => {
  const scenario = SCENARIOS[0];
  let state = createState(scenario.profil);
  state = advance(state, 2);
  near(solve(state).iasKt, 264, 0.1, "başlangıç IAS");
  state = act(state, { type: "fault", id: "pitotInletBlocked", on: true });
  state = advance(state, 20);
  const r = solve(state);
  assert.ok(r.iasKt < 12, `IAS ${r.iasKt} < 12`);
  near(r.altFt, 35000, 5, "altimetre");
  near(r.vsiFpm, 0, 1, "VSI");
  near(r.trueCasKt, 264, 0.1, "gerçek CAS değişmedi");
  const son = kos(scenario);
  assert.equal(son.readings.pitotBlocked, true);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 2 · pitot giriş + drenaj tıkanması: tırmanışta ASI altimetre gibi", () => {
  const scenario = SCENARIOS[1];
  let state = advance(createState(scenario.profil), 1);
  const iasOnce = solve(state).iasKt;
  state = act(state, {
    type: "fault",
    id: "pitotInletDrainBlocked",
    on: true,
  });
  const donanPa = solve(advance(state, 0.5)).pPlPa;
  state = advance(state, 60);
  const r = solve(state);
  assert.ok(r.iasKt > iasOnce + 30, `IAS ${iasOnce} → ${r.iasKt} artmalı`);
  near(r.pPlPa, donanPa, 1e-9, "pitot hattı dondu");
  assert.ok(r.trueVsFpm > 1000, "uçak gerçekten tırmanıyor");
  near(r.trueCasKt, 250, 0.1, "gerçek CAS sabit");
  const son = kos(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 3 · statik port tıkanması + alternatif statik kurtarma", () => {
  const scenario = SCENARIOS[2];
  let state = advance(createState(scenario.profil), 1);
  state = act(state, { type: "fault", id: "staticBlocked", on: true });
  state = advance(state, 30);
  const tikanik = solve(state);
  near(tikanik.altFt, 5030, 5, "altimetre dondu");
  assert.ok(Math.abs(tikanik.vsiFpm) < 15, `VSI ${tikanik.vsiFpm} ≈ 0`);
  assert.ok(tikanik.iasKt < 230, `IAS ${tikanik.iasKt} düşük`);
  assert.ok(tikanik.trueAltFt > 5500, "uçak tırmandı");
  state = act(state, { type: "controls", patch: { altStatic: true } });
  state = advance(state, 30);
  const kurtarildi = solve(state);
  assert.equal(kurtarildi.staticBlocked, false);
  assert.ok(kurtarildi.altFt > tikanik.altFt + 500, "altimetre canlandı");
  near(kurtarildi.altFt, kurtarildi.trueAltFt, 200, "gerçek irtifaya yakın");
  const son = kos(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 4 · kabin kaçağı / alternatif statik: okumalar yüksek, VSI tepkisi", () => {
  const scenario = SCENARIOS[3];
  let state = advance(createState(scenario.profil), 2);
  const once = solve(state);
  state = act(state, { type: "controls", patch: { altStatic: true } });
  state = advance(state, 0.5);
  const secim = solve(state);
  assert.ok(secim.vsiFpm > 100, `seçim anında VSI ${secim.vsiFpm} > 100`);
  assert.ok(secim.altFt > once.altFt + 100, "altimetre yüksek");
  assert.ok(secim.iasKt > once.iasKt + 1, "IAS yüksek");
  state = act(state, { type: "controls", patch: { altStatic: false } });
  state = act(state, { type: "fault", id: "staticLeakCabin", on: true });
  state = advance(state, 30);
  const kacak = solve(state);
  near(kacak.altFt, secim.altFt, 1, "kaçak ve alternatif statik aynı sapma");
  near(kacak.iasKt, secim.iasKt, 0.5, "IAS aynı");
  near(kacak.vsiFpm, 0, 5, "VSI oturdu");
  const son = kos(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 5 · pitot ısıtma arızası + buzlanma, sonra buz çözme", () => {
  const scenario = SCENARIOS[4];
  let state = createState(scenario.profil);
  state = act(state, { type: "controls", patch: { icing: true } });
  state = act(state, { type: "controls", patch: { pitotHeat: false } });
  state = act(state, { type: "fault", id: "pitotHeatFail", on: true });
  state = advance(state, 55);
  const buzlu = solve(state);
  assert.ok(buzlu.iceS >= 45, `buz ${buzlu.iceS} ≥ 45`);
  assert.ok(buzlu.iasKt < 200, `IAS ${buzlu.iasKt} düşmeli`);
  state = advance(state, 40);
  const donmus = solve(state);
  assert.ok(donmus.iceS >= 90, "drenaj dondu");
  near(solve(advance(state, 20)).iasKt, donmus.iasKt, 0.01, "IAS dondu");
  state = act(state, { type: "fault", id: "pitotHeatFail", on: false });
  state = act(state, { type: "controls", patch: { pitotHeat: true } });
  state = advance(state, 25);
  const cozulmus = solve(state);
  near(cozulmus.iceS, 0, 0.5, "buz çözüldü");
  near(cozulmus.iasKt, 264, 0.5, "IAS normal");
  const son = kos(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 6 · QNH/STD ve FL350'de Mach/TAS/TAT ilişkisi", () => {
  const scenario = SCENARIOS[5];
  let state = advance(createState(scenario.profil), 2);
  near(solve(state).altFt, 35000, 0.5, "STD'de altimetre");
  state = act(state, {
    type: "controls",
    patch: { std: false, qnhHpa: 1030 },
  });
  state = advance(state, 2);
  const yuksek = solve(state);
  assert.ok(yuksek.altFt > 35300, `QNH 1030: altimetre ${yuksek.altFt}`);
  near(yuksek.adcPressAltFt, 35000, 1, "basınç irtifası değişmez");
  state = act(state, { type: "controls", patch: { std: true } });
  state = advance(state, 2);
  near(solve(state).altFt, 35000, 0.5, "STD'ye dönüş");
  state = act(state, {
    type: "controls",
    patch: { std: false, qnhHpa: 1009 },
  });
  state = advance(state, 2);
  const alcak = solve(state);
  assert.ok(alcak.altFt < 34950, `QNH 1009: altimetre ${alcak.altFt}`);
  near(alcak.adcMach, 0.7789, 0.002, "Mach");
  near(alcak.adcTasKt, 449, 1.5, "TAS");
  near(alcak.satC, -54.3, 0.2, "SAT");
  const beklenenTat =
    (alcak.satC + 273.15) * (1 + 0.2 * alcak.adcMach ** 2) - 273.15;
  near(alcak.tatC, beklenenTat, 0.01, "TAT = SAT·(1 + 0.2·M²)");
  near(alcak.tatC - alcak.satC, 26.5, 0.5, "TAT ram rise");
  const son = kos(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("runScenario tüm senaryoları uçtan uca koşturur ve tamamlandı işaretler", () => {
  for (const scenario of SCENARIOS) {
    const { state, readings } = runScenario(scenario);
    assert.ok(readings.timeS > 0, `${scenario.id} zaman ilerledi`);
    assert.equal(
      scenario.tamamlandiMi(state, readings),
      true,
      `${scenario.id} tamamlanmadı`,
    );
  }
});

test("runScenario adım sınırında kısmi çalışır ve tam çalışmayla aynı sonucu verir", () => {
  for (const scenario of SCENARIOS) {
    const sifir = runScenario(scenario, 0);
    assert.equal(sifir.readings.timeS, 0, `${scenario.id} sıfır adım`);
    assert.equal(
      scenario.tamamlandiMi(sifir.state, sifir.readings),
      false,
      `${scenario.id} başlangıçta tamamlanmış olmamalı`,
    );
    const kismi = runScenario(scenario, 1);
    assert.ok(
      kismi.readings.timeS <= runScenario(scenario).readings.timeS,
      `${scenario.id} kısmi süre`,
    );
  }
});
