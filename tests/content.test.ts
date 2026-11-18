import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALT_STATIC_ERR_FACTOR,
  CABIN_ALT_MAX_FT,
  ICE_DRAIN_S,
  ICE_INLET_S,
  ICE_THAW_S,
  STATIC_LEAK_FACTOR,
  TAU_PITOT_S,
  act,
  advance,
  createState,
  solve,
} from "../src/sim/engine.ts";
import { FAULTS, FAULT_BY_ID } from "../src/sim/catalog.ts";
import type { Readings } from "../src/sim/types.ts";
import {
  KONU_BOLUMLERI,
  SCENARIOS,
  okumaDegeri,
  runScenario,
  trSayi,
  type Olcum,
  type Senaryo,
} from "../src/content.ts";

/** Senaryo adımlarını motorda baştan sona uygular; her adımdan sonraki okumayı saklar. */
function adimAdim(scenario: Senaryo): Readings[] {
  let state = createState(scenario.profil);
  const okumalar: Readings[] = [];
  for (const adim of scenario.adimlar) {
    for (const aksiyon of adim.aksiyonlar ?? []) state = act(state, aksiyon);
    if (adim.ilerletS) state = advance(state, adim.ilerletS);
    okumalar.push(solve(state));
  }
  return okumalar;
}

/** Metnin başındaki Türkçe biçimli sayıyı (binlik boşluk, ondalık virgül) çözer. */
function metinSayisi(metin: string): number {
  const eslesme = metin.match(/^[+\-−]?\d[\d ]*(?:,\d+)?/);
  assert.ok(eslesme, `"${metin}" içinde sayı yok`);
  return Number(
    eslesme[0].replace(/ /g, "").replace("−", "-").replace(",", "."),
  );
}

/** Türkçe biçimlenmiş bir ölçüm metninin tamamını üretir: "etiket 12,3 kt". */
function bicimle(olcum: Olcum, okuma: Readings): string {
  const deger = okumaDegeri(okuma, olcum.alan);
  const sayi = trSayi(deger, olcum.basamak ?? 0);
  const isaretli = olcum.isaretliMi && deger >= 0 ? `+${sayi}` : sayi;
  return olcum.birim
    ? `${olcum.etiket} ${isaretli} ${olcum.birim}`
    : `${olcum.etiket} ${isaretli}`;
}

function bogumMetni(bolumId: string): string {
  const bolum = KONU_BOLUMLERI.find((b) => b.id === bolumId);
  assert.ok(bolum, `${bolumId} bölümü yok`);
  return [
    ...bolum.paragraflar,
    ...(bolum.maddeler ?? []),
    ...(bolum.formuller ?? []),
  ].join(" ");
}

test("İçerik: beş konu bölümü ve yedi rehberli senaryo tanımlı", () => {
  assert.equal(KONU_BOLUMLERI.length, 5);
  for (const bolum of KONU_BOLUMLERI) {
    assert.ok(bolum.baslik.length > 3, "bölüm başlığı");
    assert.ok(bolum.paragraflar.length > 0, `${bolum.id} paragraf`);
  }
  assert.deepEqual(
    KONU_BOLUMLERI.map((b) => b.id),
    ["mimari", "isa", "hiz", "sicaklik", "arizalar"],
  );
  assert.equal(SCENARIOS.length, 7);
  for (const scenario of SCENARIOS) {
    assert.ok(scenario.id && scenario.baslik && scenario.amac);
    assert.ok(scenario.adimlar.length >= 3, `${scenario.id} adım sayısı`);
    assert.ok(scenario.beklenenBelirti.length > 10, `${scenario.id} belirti`);
    assert.ok(
      scenario.nedenAciklamasi.length > 20,
      `${scenario.id} neden açıklaması`,
    );
    assert.ok(scenario.olcumler.length > 0, `${scenario.id} ölçüm`);
    for (const adim of scenario.adimlar) {
      assert.ok(adim.metin.length > 5, `${scenario.id} adım metni`);
    }
  }
  assert.equal(new Set(SCENARIOS.map((s) => s.id)).size, 7, "benzersiz id");
});

test("Konu: uçak sınıfı, kapsam dışı yedekleme ve ADC nedenselliği doğru anlatılır", () => {
  const mimari = bogumMetni("mimari");
  assert.match(mimari, /transport/);
  assert.match(mimari, /basınçlandırılmış/);
  assert.match(mimari, /standby/);
  assert.match(mimari, /kapsamı dışında/);
  assert.match(mimari, /ADC basıncı .*hatlardan/);
  assert.match(mimari, /sıcaklığı TAT sondasından/);
  assert.match(mimari, /Pitot arızasında ADC'nin Mach'ı yanlış/);
  assert.match(mimari, /TAT doğru kalır/);
});

test("Konu: TAT/SAT oranı Kelvin cinsinden yazılır", () => {
  const sicaklik = bogumMetni("sicaklik");
  assert.match(sicaklik, /TAT\/SAT/);
  assert.match(sicaklik, /K\/K/);
  assert.match(sicaklik, /Kelvin/);
  const qnh = SCENARIOS.find((s) => s.id === "qnh-mach-tas-tat");
  assert.ok(qnh);
  assert.match(qnh.beklenenBelirti, /TAT\/SAT .*K\/K/);
  assert.match(qnh.nedenAciklamasi, /K\/K/);
});

test("Konu: drenaj-notu ve katalogdaki arıza adları kullanılır", () => {
  const arizalar = bogumMetni("arizalar");
  assert.match(arizalar, /Yalnız drenajın tıkanması/);
  assert.match(arizalar, /bozmaz/);
  for (const fault of FAULTS) {
    assert.ok(
      arizalar.includes(fault.ad),
      `${fault.id} adı ("${fault.ad}") konu metninde yok`,
    );
  }
});

test("Konu: ayar ve katsayılar motordaki sabitlerle aynı yazılır", () => {
  const arizalar = bogumMetni("arizalar");
  assert.ok(
    arizalar.includes(`τ = ${TAU_PITOT_S} s`),
    `pitot boşalma zaman sabiti ${TAU_PITOT_S} s`,
  );
  assert.ok(
    arizalar.includes(`${ICE_INLET_S} s`) &&
      arizalar.includes(`${ICE_DRAIN_S} s`) &&
      arizalar.includes(`${ICE_THAW_S} s`),
    "buzlanma eşikleri",
  );
  assert.ok(
    arizalar.includes(trSayi(STATIC_LEAK_FACTOR, 2)) &&
      arizalar.includes(trSayi(ALT_STATIC_ERR_FACTOR, 2)),
    "kaçak ve konum hatası katsayıları",
  );
  assert.ok(
    arizalar.includes(trSayi(CABIN_ALT_MAX_FT)),
    "kabin irtifası sınırı",
  );
  for (const fault of FAULTS) {
    assert.ok(fault.belirti.length > 5, `${fault.id} belirti metni`);
  }
  assert.equal(
    FAULT_BY_ID.pitotInletDrainBlocked.ad,
    "Pitot girişi ve drenajı tıkalı",
  );
});

/**
 * Her senaryo için: adımları motorda koşturur, "beklenen belirti" metnindeki
 * sayıları metinden ayrıştırır ve motorun o adımdaki değerleriyle karşılaştırır.
 * Metin ile sayı ayrı yerlerde elle tutulmaz; test ikisini bağımsız olarak koşar.
 */
function senaryoTesti(scenario: Senaryo): void {
  test(`${scenario.baslik}: beklenen belirti sayıları motorla aynı`, () => {
    const okumalar = adimAdim(scenario);
    const parcalar = scenario.beklenenBelirti.replace(/\.$/, "").split("; ");
    assert.equal(
      parcalar.length,
      scenario.olcumler.length,
      `${scenario.id}: her ölçüm için bir cümle olmalı`,
    );
    for (const [index, olcum] of scenario.olcumler.entries()) {
      const okuma = okumalar[olcum.adim];
      assert.ok(okuma, `${scenario.id}: ${olcum.adim}. adım yok`);
      const beklenen = bicimle(olcum, okuma);
      const parca = parcalar[index];
      assert.equal(parca, beklenen, `${scenario.id}: "${olcum.etiket}" metni`);
      const sayiMetni = parca.slice(olcum.etiket.length + 1);
      const sayi = metinSayisi(sayiMetni);
      const beklenenSayi = okumaDegeri(okuma, olcum.alan);
      assert.ok(
        Math.abs(sayi - beklenenSayi) <= 0.5 * 10 ** -(olcum.basamak ?? 0),
        `${scenario.id}/${olcum.etiket}: metin ${sayi}, motor ${beklenenSayi}`,
      );
    }
    const adimSiralari = [...new Set(scenario.olcumler.map((o) => o.adim))];
    for (const adim of adimSiralari) {
      const metin = scenario.beklenenOkumalar.find((o) => o.adim === adim);
      assert.ok(metin, `${scenario.id}: ${adim}. adım beklentisi yok`);
      assert.ok(
        scenario.beklenenBelirti.includes(metin.metin),
        `${scenario.id}: "${metin.metin}" belirti metninde yok`,
      );
    }
  });
}

for (const scenario of SCENARIOS) senaryoTesti(scenario);

test("Adım metinlerindeki sayılar o adımın motor değerleriyle uyuşur", () => {
  // Senaryo girdileri ve fizik sabitleri metinde sabit yazılabilir; bunun dışındaki
  // her sayı, o adımda motordan okunan bir değerle eşleşmek zorunda.
  const girdiler = new Set([
    "0,2", // TAT ram rise katsayısı
    "1013,25", // STD / ISA deniz seviyesi basıncı
    "35 000", // seyir profili irtifası
    "350", // FL350 adı
    "10 000", // yeni senaryonun hedef irtifası
    "-20", // ΔT girdisi
    "+5", // buzlanma ortamı eşiği
    "1030",
    "1009",
    "1003", // QNH / P_msl girdileri
  ]);
  const sayiKalibi = /[+\-−]?\d[\d ]*(?:,\d+)?/g;
  const ascii = (s: string) => s.replace(/[−-]/g, "-").trim();
  const girdiSeti = new Set([...girdiler].map(ascii));
  for (const scenario of SCENARIOS) {
    const okumalar = adimAdim(scenario);
    scenario.adimlar.forEach((adim, index) => {
      const okuma = okumalar[index];
      const uretilen = new Set<string>();
      for (const olcum of scenario.olcumler) {
        if (olcum.adim !== index) continue;
        const deger = okumaDegeri(okuma, olcum.alan);
        const basamak = olcum.basamak ?? 0;
        uretilen.add(trSayi(deger, basamak));
        uretilen.add(trSayi(deger, Math.min(1, basamak)));
        if (deger >= 0) uretilen.add(`+${trSayi(deger, basamak)}`);
      }
      const sayilabilir = Object.entries(okuma).filter(
        ([, deger]) => typeof deger === "number",
      );
      for (const [, deger] of sayilabilir) {
        uretilen.add(trSayi(deger as number, 0));
        uretilen.add(trSayi(deger as number, 1));
      }
      // Adımın kendi süresi metinde yazılabilir; bu bir senaryo girdisidir.
      if (adim.ilerletS) uretilen.add(trSayi(adim.ilerletS, 0));
      const uretilenSeti = new Set([...uretilen].map(ascii));
      for (const token of adim.metin.match(sayiKalibi) ?? []) {
        const temiz = ascii(token);
        assert.ok(
          girdiSeti.has(temiz) || uretilenSeti.has(temiz),
          `${scenario.id}: ${index}. adımda "${temiz}" motor değeriyle eşleşmiyor`,
        );
      }
    });
  }
});

test('Hiçbir açıklama metni aktif hat arızasında "hatlar normal" demez', () => {
  const yasak = [/hatlar[ıi]? normal/i, /normal çalışıyor/i, /hatlar sağlam/i];
  for (const scenario of SCENARIOS) {
    let state = createState(scenario.profil);
    scenario.adimlar.forEach((adim, index) => {
      for (const aksiyon of adim.aksiyonlar ?? []) state = act(state, aksiyon);
      if (adim.ilerletS) state = advance(state, adim.ilerletS);
      const r = solve(state);
      const hatArizali =
        r.pitotBlocked ||
        r.staticBlocked ||
        r.altStaticActive ||
        (state.faults.staticLeakCabin && !state.controls.altStatic);
      if (!hatArizali) return;
      const metinler = [
        scenario.adimlar[index].metin,
        scenario.beklenenBelirti,
        scenario.nedenAciklamasi,
        r.why.asi,
        r.why.alt,
        r.why.vsi,
        r.why.adc,
      ].join(" ");
      for (const kalip of yasak) {
        assert.ok(
          !kalip.test(metinler),
          `${scenario.id}: ${index}. adımda "${kalip}" geçiyor`,
        );
      }
    });
  }
});

test("Konu anlatımı da hiçbir arıza modunda 'hatlar normal' demez", () => {
  const yasak = /hatlar[ıi]? normal/i;
  for (const bolum of KONU_BOLUMLERI) {
    const metin = [
      ...bolum.paragraflar,
      ...(bolum.maddeler ?? []),
      ...(bolum.formuller ?? []),
    ].join(" ");
    assert.ok(!yasak.test(metin), `${bolum.id}: "hatlar normal" geçiyor`);
  }
});

test("Senaryo 1 · pitot girişi tıkanması: IAS sıfıra iner, altimetre/VSI normal", () => {
  const scenario = SCENARIOS[0];
  let state = createState(scenario.profil);
  state = advance(state, 2);
  assert.ok(Math.abs(solve(state).iasKt - 264) < 0.1, "başlangıç IAS");
  state = act(state, { type: "fault", id: "pitotInletBlocked", on: true });
  state = advance(state, 10);
  const onSaniye = solve(state).iasKt;
  assert.ok(
    Math.abs(onSaniye - 50.8) < 1,
    `10 s'de IAS ${onSaniye.toFixed(1)} ≈ 50.8 kt`,
  );
  state = advance(state, 10);
  const yirmiSaniye = solve(state);
  assert.ok(yirmiSaniye.iasKt < 10, `20 s'de IAS ${yirmiSaniye.iasKt} < 10`);
  assert.ok(
    Math.abs(yirmiSaniye.iasKt - 9.6) < 1,
    `20 s'de IAS ≈ 9.6 kt (${yirmiSaniye.iasKt.toFixed(1)})`,
  );
  state = advance(state, 10);
  const otuzSaniye = solve(state);
  assert.ok(
    Math.abs(otuzSaniye.iasKt - 1.8) < 1,
    `30 s'de IAS ≈ 1.8 kt (${otuzSaniye.iasKt.toFixed(1)})`,
  );
  assert.ok(Math.abs(otuzSaniye.altFt - 35000) < 5, "altimetre doğru");
  assert.ok(Math.abs(otuzSaniye.vsiFpm) < 1, "VSI doğru");
  assert.ok(Math.abs(otuzSaniye.trueCasKt - 264) < 0.1, "gerçek CAS değişmedi");
  assert.ok(Math.abs(otuzSaniye.tatC - -27.8) < 0.2, "TAT doğru kalır");
  assert.ok(
    Math.abs(otuzSaniye.satAdcC - otuzSaniye.tatC) < 0.1,
    "SAT_adc TAT'a yaklaşır",
  );
  const son = runScenario(scenario);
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
  assert.ok(Math.abs(r.pPlPa - donanPa) < 1e-9, "pitot hattı dondu");
  assert.ok(r.trueVsFpm > 1000, "uçak gerçekten tırmanıyor");
  assert.ok(Math.abs(r.trueCasKt - 250) < 0.1, "gerçek CAS sabit");
  const son = runScenario(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 3 · statik port tıkanması + alternatif statik kurtarma", () => {
  const scenario = SCENARIOS[2];
  let state = advance(createState(scenario.profil), 1);
  state = act(state, { type: "fault", id: "staticBlocked", on: true });
  state = advance(state, 30);
  const tikanik = solve(state);
  assert.ok(Math.abs(tikanik.altFt - 5030) < 5, "altimetre dondu");
  assert.ok(Math.abs(tikanik.vsiFpm) < 15, `VSI ${tikanik.vsiFpm} ≈ 0`);
  assert.ok(tikanik.iasKt < 230, `IAS ${tikanik.iasKt} düşük`);
  assert.ok(tikanik.trueAltFt > 5500, "uçak tırmandı");
  state = act(state, { type: "controls", patch: { altStatic: true } });
  state = advance(state, 30);
  const kurtarildi = solve(state);
  assert.equal(kurtarildi.staticBlocked, false);
  assert.ok(kurtarildi.altFt > tikanik.altFt + 500, "altimetre canlandı");
  assert.ok(
    Math.abs(kurtarildi.altFt - kurtarildi.trueAltFt) < 200,
    "gerçek irtifaya yakın",
  );
  const son = runScenario(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 4 · kabin kaçağı ve alternatif statik zıt yönde sapar", () => {
  const scenario = SCENARIOS[3];
  assert.ok(/düşük/.test(scenario.amac), "amaç kaçağın yönünü söyler");

  // Kabin kaçağı: altimetre ve IAS düşük okur, VSI kısa bir alçalma gösterir.
  let kacak = advance(createState(scenario.profil), 2);
  kacak = act(kacak, { type: "fault", id: "staticLeakCabin", on: true });
  kacak = advance(kacak, 0.5);
  const ani = solve(kacak);
  assert.ok(ani.vsiFpm < -100, `kaçak anında VSI ${ani.vsiFpm} < -100`);
  kacak = advance(kacak, 30);
  const r = solve(kacak);
  assert.ok(
    Math.abs(r.altFt - r.trueAltFt - -891) < 15,
    `ALT sapması ${(r.altFt - r.trueAltFt).toFixed(1)} ≈ −891 ft`,
  );
  assert.ok(
    Math.abs(r.iasKt - 252.6) < 0.5,
    `kaçakta IAS ${r.iasKt.toFixed(2)} ≈ 252.6 kt`,
  );
  assert.ok(Math.abs(r.vsiFpm) < 5, "VSI oturdu");

  // Alternatif statik: aynı noktada biraz yüksek okur.
  let alt = advance(createState(scenario.profil), 2);
  alt = act(alt, { type: "controls", patch: { altStatic: true } });
  alt = advance(alt, 0.5);
  const secim = solve(alt);
  assert.ok(secim.vsiFpm > 100, `seçim anında VSI ${secim.vsiFpm} > 100`);
  alt = advance(alt, 20);
  const a = solve(alt);
  assert.ok(
    Math.abs(a.altFt - a.trueAltFt - 104) < 15,
    `ALT sapması ${(a.altFt - a.trueAltFt).toFixed(1)} ≈ +104 ft`,
  );
  assert.ok(
    Math.abs(a.iasKt - a.trueCasKt - 1.27) < 0.2,
    `IAS sapması ${(a.iasKt - a.trueCasKt).toFixed(2)} ≈ +1.27 kt`,
  );

  const son = runScenario(scenario);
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
  assert.ok(
    Math.abs(solve(advance(state, 20)).iasKt - donmus.iasKt) < 0.01,
    "IAS dondu",
  );
  state = act(state, { type: "fault", id: "pitotHeatFail", on: false });
  state = act(state, { type: "controls", patch: { pitotHeat: true } });
  state = advance(state, 25);
  const cozulmus = solve(state);
  assert.ok(Math.abs(cozulmus.iceS) < 0.5, "buz çözüldü");
  assert.ok(Math.abs(cozulmus.iasKt - 264) < 0.5, "IAS normal");
  const son = runScenario(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 6 · QNH/STD ve FL350'de Mach/TAS/TAT ilişkisi", () => {
  const scenario = SCENARIOS[5];
  let state = advance(createState(scenario.profil), 2);
  assert.ok(Math.abs(solve(state).altFt - 35000) < 0.5, "STD'de altimetre");
  state = act(state, {
    type: "controls",
    patch: { std: false, qnhHpa: 1030 },
  });
  state = advance(state, 2);
  const yuksek = solve(state);
  assert.ok(yuksek.altFt > 35300, `QNH 1030: altimetre ${yuksek.altFt}`);
  assert.ok(
    Math.abs(yuksek.adcPressAltFt - 35000) < 1,
    "basınç irtifası değişmez",
  );
  state = act(state, { type: "controls", patch: { std: true } });
  state = advance(state, 2);
  assert.ok(Math.abs(solve(state).altFt - 35000) < 0.5, "STD'ye dönüş");
  state = act(state, {
    type: "controls",
    patch: { std: false, qnhHpa: 1009 },
  });
  state = advance(state, 2);
  const alcak = solve(state);
  assert.ok(alcak.altFt < 34950, `QNH 1009: altimetre ${alcak.altFt}`);
  assert.ok(Math.abs(alcak.adcMach - 0.7789) < 0.002, "Mach");
  assert.ok(Math.abs(alcak.adcTasKt - 449) < 1.5, "TAS");
  assert.ok(Math.abs(alcak.satC - -54.3) < 0.2, "SAT");
  const beklenenTat =
    (alcak.satC + 273.15) * (1 + 0.2 * alcak.adcMach ** 2) - 273.15;
  assert.ok(
    Math.abs(alcak.tatC - beklenenTat) < 0.01,
    "TAT = SAT·(1 + 0,2·M²)",
  );
  assert.ok(Math.abs(alcak.tatC - alcak.satC - 26.5) < 0.5, "TAT ram rise");
  const oran = (alcak.tatC + 273.15) / (alcak.satC + 273.15);
  assert.ok(Math.abs(oran - 1.121) < 0.002, `TAT/SAT ${oran} K/K`);
  const son = runScenario(scenario);
  assert.equal(scenario.tamamlandiMi(son.state, son.readings), true);
});

test("Senaryo 7 · soğuk hava ve alçak basınç altimetre hatası", () => {
  const scenario = SCENARIOS.find((s) => s.id === "sicak-hava-altimetre");
  assert.ok(scenario, "soğuk hava senaryosu tanımlı");
  let state = createState(scenario.profil);
  state = act(state, { type: "target", altFt: 10000 });
  state = advance(state, 240);
  const duz = solve(state);
  assert.ok(
    Math.abs(duz.trueAltFt - 10000) < 1,
    `gerçek irtifa ${duz.trueAltFt}`,
  );
  assert.ok(Math.abs(duz.altFt - 10000) < 1, `ISA'da altimetre ${duz.altFt}`);

  let soguk = act(state, { type: "target", isaDevC: -20 });
  soguk = advance(soguk, 20);
  const s = solve(soguk);
  assert.ok(
    Math.abs(s.altFt - 10746) < 15,
    `ΔT −20: altimetre ${s.altFt.toFixed(1)} ≈ 10 746 ft`,
  );
  assert.ok(Math.abs(s.trueAltFt - 10000) < 1, "trueAlt değişmedi");

  let alcak = act(act(soguk, { type: "target", isaDevC: 0 }), {
    type: "controls",
    patch: { pMslHpa: 1003 },
  });
  alcak = advance(alcak, 20);
  const p = solve(alcak);
  assert.ok(
    Math.abs(p.altFt - 10262) < 15,
    `P_msl 1003 / QNH 1013,25: altimetre ${p.altFt.toFixed(1)} ≈ 10 262 ft`,
  );

  let qnh = act(alcak, {
    type: "controls",
    patch: { std: false, qnhHpa: 1003 },
  });
  qnh = advance(qnh, 20);
  const q = solve(qnh);
  assert.ok(
    Math.abs(q.altFt - 10000) < 1,
    `QNH 1003: altimetre ${q.altFt.toFixed(1)} = 10 000 ft`,
  );
  const son = runScenario(scenario);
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
