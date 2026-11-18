import type { FaultMeta, FlightProfile, ProfileId } from "./types.ts";

export const FAULTS: FaultMeta[] = [
  {
    id: "pitotInletBlocked",
    ad: "Pitot girişi tıkalı",
    title: "Pitot inlet blocked",
    aciklama:
      "Pitot tüpünün girişi tıkanır, drenaj deliği açık kalır. Hat, statik basınca doğru boşalır (τ = 3 s).",
    description:
      "The pitot inlet is blocked while the drain hole stays open; the line bleeds toward static pressure (τ = 3 s).",
    belirti: "IAS sıfıra yaklaşır; altimetre ve VSI normal kalır.",
    symptom: "IAS decays toward zero; altimeter and VSI stay normal.",
  },
  {
    id: "pitotInletDrainBlocked",
    ad: "Pitot drenaj deliği tıkalı",
    title: "Pitot drain blocked",
    aciklama:
      "Giriş ve drenaj birlikte tıkanır; pitot hattındaki basınç arıza anındaki değerde donar.",
    description:
      "Inlet and drain are both blocked; the pitot line pressure freezes at the value it had when the fault occurred.",
    belirti:
      "ASI altimetre gibi davranır: tırmanışta IAS artar, alçalmada azalır.",
    symptom:
      "The ASI behaves like an altimeter: IAS rises in a climb and falls in a descent.",
  },
  {
    id: "staticBlocked",
    ad: "Statik port tıkalı",
    title: "Static port blocked",
    aciklama:
      "Her iki statik port da tıkanır; statik hat basıncı donar, pitot hattı normal çalışır.",
    description:
      "Both static ports are blocked; the static line pressure freezes while the pitot line keeps working.",
    belirti:
      "Altimetre donar, VSI sıfıra iner; tırmanışta IAS düşük, alçalmada yüksek okur.",
    symptom:
      "Altimeter freezes, VSI falls to zero; IAS reads low in a climb and high in a descent.",
  },
  {
    id: "staticLeakCabin",
    ad: "Statik hat kaçağı (kabin)",
    title: "Static leak to cabin",
    aciklama:
      "Statik hatta kabin basıncı sızar; hat basıncı ps − 0.03·qc olur. Alternatif statik seçimi de aynı davranışı verir.",
    description:
      "Cabin pressure leaks into the static line, making line pressure ps − 0.03·qc. Selecting alternate static gives the same behaviour.",
    belirti:
      "Altimetre ve IAS bir miktar yüksek okur; seçim anında VSI kısa bir tırmanış gösterir.",
    symptom:
      "Altimeter and IAS read somewhat high; VSI shows a brief climb at the moment of selection.",
  },
  {
    id: "pitotHeatFail",
    ad: "Pitot ısıtma arızası",
    title: "Pitot heat failure",
    aciklama:
      "Pitot ısıtma devre dışıdır. Buzlanma ortamında (OAT ≤ +5 °C) 45 s sonra giriş tıkanır, 90 s sonra drenaj da donar.",
    description:
      "Pitot heat is inoperative. In icing conditions (OAT ≤ +5 °C) the inlet blocks after 45 s and the drain freezes after 90 s.",
    belirti:
      "Önce IAS sıfıra gider, sonra drenaj donunca ASI altimetre gibi davranmaya başlar.",
    symptom:
      "IAS first decays toward zero, then the ASI starts behaving like an altimeter once the drain freezes.",
  },
];

export const FAULT_BY_ID: Record<FaultMeta["id"], FaultMeta> =
  Object.fromEntries(FAULTS.map((fault) => [fault.id, fault])) as Record<
    FaultMeta["id"],
    FaultMeta
  >;

export const PROFILES: FlightProfile[] = [
  {
    id: "tirmanis",
    ad: "Tırmanış",
    title: "Climb",
    aciklama: "5 000 ft'ten 25 000 ft'e tırmanış, 250 kt CAS.",
    description: "Climb from 5,000 ft to 25,000 ft at 250 kt CAS.",
    startAltFt: 5000,
    targetAltFt: 25000,
    targetVsFpm: 1800,
    startCasKt: 250,
    targetCasKt: 250,
    isaDevC: 0,
  },
  {
    id: "seyir",
    ad: "Seyir · FL350",
    title: "Cruise · FL350",
    aciklama: "FL350'te düz uçuş, 264 kt CAS (ISA'da M ≈ 0.78).",
    description: "Level flight at FL350, 264 kt CAS (M ≈ 0.78 in ISA).",
    startAltFt: 35000,
    targetAltFt: 35000,
    targetVsFpm: 0,
    startCasKt: 264,
    targetCasKt: 264,
    isaDevC: 0,
  },
  {
    id: "alcalma",
    ad: "Alçalma",
    title: "Descent",
    aciklama: "FL350'ten 5 000 ft'e alçalma, 264 kt'ten 250 kt CAS.",
    description:
      "Descent from FL350 to 5,000 ft, decelerating from 264 to 250 kt CAS.",
    startAltFt: 35000,
    targetAltFt: 5000,
    targetVsFpm: -1800,
    startCasKt: 264,
    targetCasKt: 250,
    isaDevC: 0,
  },
];

export const PROFILE_BY_ID: Record<ProfileId, FlightProfile> =
  Object.fromEntries(
    PROFILES.map((profile) => [profile.id, profile]),
  ) as Record<ProfileId, FlightProfile>;

export const DEFAULT_PROFILE_ID: ProfileId = "seyir";
