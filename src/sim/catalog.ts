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
    ad: "Pitot girişi ve drenajı tıkalı",
    title: "Pitot inlet and drain blocked",
    aciklama:
      "Pitot girişi ve drenaj deliği birlikte tıkanır; pitot hattındaki basınç arıza anındaki değerde donar. Yalnız drenajın tıkanması (giriş açık) ASI'yi bozmaz.",
    description:
      "The pitot inlet and drain are both blocked; the pitot line pressure freezes at the value it had when the fault occurred. A blocked drain alone (inlet open) does not affect the ASI.",
    belirti:
      "ASI altimetre gibi davranır: tırmanışta IAS artar, alçalmada azalır; altimetre ve VSI doğru kalır.",
    symptom:
      "The ASI behaves like an altimeter: IAS rises in a climb and falls in a descent; altimeter and VSI stay correct.",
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
      "Statik hatta kabin basıncı sızar; hat basıncı ps + 0.02·(p_cabin − ps) olur. FL350'de kabin irtifası 8000 ft olduğu için hat basıncı yükselir ve göstergeler düşük okur.",
    description:
      "Cabin pressure leaks into the static line, making line pressure ps + 0.02·(p_cabin − ps). At FL350 the 8,000 ft cabin raises line pressure, so the instruments read low.",
    belirti:
      "Altimetre ve IAS düşük okur (FL350/264 kt'ta ALT ≈ −890 ft, IAS ≈ 252.6 kt); sızıntı anında VSI kısa bir alçalma gösterir.",
    symptom:
      "Altimeter and IAS read low (about −890 ft and 252.6 kt at FL350/264 kt); VSI shows a brief descent at the moment of the leak.",
  },
  {
    id: "pitotHeatFail",
    ad: "Pitot ısıtma arızası",
    title: "Pitot heat failure",
    aciklama:
      "Pitot ısıtma devre dışıdır. Buzlanma ortamında (OAT ≤ +5 °C) 45 s sonra giriş tıkanır, 90 s sonra drenaj da donar. Buz kendiliğinden kaybolmaz; ısıtma çalışınca 20 s'de, ısıtma yokken OAT > 0 °C ise 60 s'de çözülür.",
    description:
      "Pitot heat is inoperative. In icing conditions (OAT ≤ +5 °C) the inlet blocks after 45 s and the drain freezes at 90 s. Ice does not disappear on its own; heating clears it in 20 s, and with OAT > 0 °C it melts in 60 s without heat.",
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
    aciklama: "FL350'de düz uçuş, 264 kt CAS (ISA'da M ≈ 0.78).",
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
    aciklama: "FL350'den 5 000 ft'e alçalma, 264 kt'tan 250 kt CAS.",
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
