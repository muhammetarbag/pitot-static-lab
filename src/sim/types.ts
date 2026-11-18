export type FaultId =
  | "pitotInletBlocked"
  | "pitotInletDrainBlocked"
  | "staticBlocked"
  | "staticLeakCabin"
  | "pitotHeatFail";

export type ProfileId = "tirmanis" | "seyir" | "alcalma";

export interface FlightProfile {
  id: ProfileId;
  ad: string;
  title: string;
  aciklama: string;
  description: string;
  startAltFt: number;
  targetAltFt: number;
  /** Profil dikey hızı, ft/min (tırmanış +, alçalma −). */
  targetVsFpm: number;
  startCasKt: number;
  targetCasKt: number;
  isaDevC: number;
}

export interface FlightState {
  /** Gerçek (geometrik) irtifa, metre. */
  altM: number;
  /** Gerçek kalibre edilmiş hava hızı, kt. */
  casKt: number;
  /** Gerçek dikey hız, ft/min. */
  vsFpm: number;
  /** ISA sapması, °C. */
  isaDevC: number;
  /** Hedef irtifa, ft. */
  targetAltFt: number;
  /** Hedef CAS, kt. */
  targetCasKt: number;
  /** Tırmanış/alçalış için dikey hız üst sınırı, ft/min. */
  targetVsFpm: number;
}

export interface Controls {
  /** Altimetre ayarı, hPa. */
  qnhHpa: number;
  /** STD seçili (QNH = 1013.25 hPa). */
  std: boolean;
  /** Gerçek deniz seviyesi basıncı ("hava durumu"), hPa. Varsayılan 1013.25. */
  pMslHpa: number;
  pitotHeat: boolean;
  altStatic: boolean;
  icing: boolean;
}

export interface SystemState {
  timeS: number;
  /** Pitot hattındaki basınç, Pa. */
  pitotPa: number;
  /** Statik hattaki basınç, Pa. */
  staticPa: number;
  /** Gösterilen VSI (birinci dereceden gecikmeli), ft/min. */
  vsiFpm: number;
  /** ADC dikey hızı (gecikmesiz), ft/min. */
  adcVsFpm: number;
  /** Önceki adımdaki basınç irtifası, ft (VSI türevi için). */
  lastVsiAltFt: number;
  /** Buzlanma birikimi, s (0 → 45 giriş tıkanır, 90 drenaj donar). */
  iceS: number;
  /** Donmuş pitot hattı basıncı, Pa; donma yoksa null. */
  pitotFrozenPa: number | null;
  /** Donmuş statik hat basıncı, Pa; donma yoksa null. */
  staticFrozenPa: number | null;
}

export interface State {
  profileId: ProfileId;
  flight: FlightState;
  controls: Controls;
  faults: Record<FaultId, boolean>;
  system: SystemState;
}

export interface ReadingWhy {
  asi: string;
  alt: string;
  vsi: string;
  adc: string;
}

export interface Readings {
  timeS: number;
  /** Gösterilen IAS, kt. */
  iasKt: number;
  /** Gösterilen irtifa (altimetre), ft. */
  altFt: number;
  /** Gösterilen dikey hız, ft/min. */
  vsiFpm: number;
  /** ADC çıkışları. */
  adcCasKt: number;
  adcMach: number;
  adcTasKt: number;
  adcPressAltFt: number;
  adcVsFpm: number;
  /** Gerçek SAT, °C (v1 uyumu için `satC` adı korunmuştur). */
  satC: number;
  /** ADC'nin TAT sondası ve kendi Mach'ından türettiği SAT, °C. */
  satAdcC: number;
  /** Sondanın ölçtüğü gerçek TAT, °C. */
  tatC: number;
  /** Gerçek SAT, °C (satC ile aynı). */
  trueSatC: number;
  /** Gerçek uçuş değerleri. */
  trueAltFt: number;
  trueCasKt: number;
  trueVsFpm: number;
  trueMach: number;
  trueTasKt: number;
  /** Ortam sıcaklığı (SAT), °C. */
  oatC: number;
  /** Kabin irtifası, ft: min(8000, 0.23·irtifa). */
  cabinAltFt: number;
  /** Kabin basıncı (kabin irtifasındaki ortam basıncı), Pa. */
  pCabinPa: number;
  /** Hat basınçları, Pa. */
  pPlPa: number;
  pSlPa: number;
  psPa: number;
  ptPa: number;
  /** Gerçek dinamik basınç, Pa (ps + qc = pt). */
  qcPa: number;
  /** Hatlardan okunan dinamik basınç, Pa (p_pl − p_sl, negatifse 0). */
  qcHatPa: number;
  /** Pitot hattı normal değil (giriş ya da drenaj tıkalı). */
  pitotBlocked: boolean;
  /** Pitot girişi tıkalı, drenaj açık. */
  pitotInletBlocked: boolean;
  /** Pitot girişi ve drenajı birlikte tıkalı (hat dondu). */
  pitotDrainBlocked: boolean;
  staticBlocked: boolean;
  altStaticActive: boolean;
  icingActive: boolean;
  iceS: number;
  why: ReadingWhy;
}

export interface FaultMeta {
  id: FaultId;
  ad: string;
  title: string;
  aciklama: string;
  description: string;
  belirti: string;
  symptom: string;
}

export type Action =
  | { type: "fault"; id: FaultId; on: boolean }
  | { type: "controls"; patch: Partial<Controls> }
  | {
      type: "target";
      altFt?: number;
      casKt?: number;
      vsFpm?: number;
      isaDevC?: number;
    }
  | { type: "profile"; id: ProfileId }
  | { type: "reset" };
