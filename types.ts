
export enum PlatformType {
  H = 'H',
  SA = 'SA',
  DA = 'DA',
  SL = 'SL',
  DL = 'DL'
}

export enum Status {
  FAAL = 'FAAL',
  GAYRI_FAAL = 'GAYRI FAAL',
  FAAL_FIREBOSS_GOREVI_YAPAMAZ = 'FAAL FIREBOSS GÖREVİ YAPAMAZ'
}

export enum StatusType {
  BAKIM = 'BAKIM',
  ARIZA = 'ARIZA',
  DIGER = 'DIGER',
  NONE = '-'
}

export interface MaintenanceHour {
  bakimTuru: string;
  kalanSaat: number;
}

export interface Aircraft {
  cagriKodu: string;
  kuyrukNo: string;
  platformTipi: string;
  durum: Status;
  durumTipi: StatusType;
  durumAyrintisi: string;
  bakimTuru?: string;
  konum: string;
  faydaliSaat: number | null;
  govdeUcusSaati?: string;
  govdeUcusSaatiRaw?: number | null;
  durumBaslangic: string;
  durumBitis?: string;
  aciklama: string;
  guncellemeTarihi: string;
  seriNo: string;
  motor: string;
  uretimYili: number;
  gelisTarihi?: string;
  base: string;
  maintenanceHours: MaintenanceHour[];
  photos: string[];
  tip?: string;
  assignedCode?: DailyStatusCode;
  aiInterpretation?: string;
  sheetId?: string;
  sheetName?: string;
  appsScriptUrl?: string;
  mapping?: SheetMapping;
  oplAlerts?: string[];
  
  // Bell-429 Special Fields
  govdeSN?: string;
  motor1SN?: string;
  motor2SN?: string;
  motor1UcusSaati?: string;
  motor2UcusSaati?: string;
  bakim50H?: string;
  bakimTakvim?: string;

  // AT-802 Special Fields
  acTT?: string;
  landings?: string;
  engineStarts?: string;
  engineFlights?: string;
  propeller?: string;
  frdsTestDate?: string;
  motorRunDate?: string;

  // T-70 Special Fields
  bakim40H?: string;
  bakim120H?: string;
  bakim480H?: string;
  bakim40HKalan?: string;
  bakim120HKalan?: string;
  bakim480HKalan?: string;
  bakimTakvimTarih?: string;
  bakimKalanSaat?: string;

  // B-360 & C-650 Special Fields
  bakim200H?: string;
}

export type DailyStatusCode = 'B' | 'BB' | 'TBU' | 'KM' | 'A' | 'PB' | 'ÖB' | 'KK' | 'X' | 'F' | 'FY' | 'TB' | 'K' | '?' | '';

export interface LogEvent {
  hour: number;
  exactMins: number;
  type: 'down' | 'up';
  status: string;
  desc: string;
}

export interface AircraftActivity {
  kuyrukNo: string;
  cagriKodu: string;
  tip: string;
  dailyStatuses: { [dateStr: string]: DailyStatusCode };
  hourlyStatuses?: { [dateStr: string]: { [hour: string]: DailyStatusCode } };
  hourlyDescriptions?: { [dateStr: string]: { [hour: string]: string } };
  intraDayCompletions?: { [dateStr: string]: boolean };
  intraDayDurations?: { [dateStr: string]: number };
  intraDayEvents?: { [dateStr: string]: LogEvent[] };
  intraDayStartStatuses?: { [dateStrKey: string]: string };
  dailyBakimTurleri?: { [dateStr: string]: string };
}

export interface SheetMapping {
  kuyrukNo: string;
  durum: string;
  durumAyrintisi: string;
  konum: string;
  faydaliSaat?: string;
  aciklama: string;
  govdeUcusSaati?: string;
  gelisTarihi?: string;
  gelisKuyrukNo?: string;
  
  // Extended mappings
  govdeSN?: string;
  motor1SN?: string;
  motor2SN?: string;
  motor1UcusSaati?: string;
  motor2UcusSaati?: string;
  bakim50H?: string;
  bakimTakvim?: string;

  // AT-802 mappings
  acTT?: string;
  landings?: string;
  engineStarts?: string;
  engineFlights?: string;
  starts?: string;
  flights?: string;
  propeller?: string;
  frdsTestDate?: string;
  frdsTestDateMain?: string;
  frdsTestDateAlt?: string;
  motorRunDate?: string;
  bakimTakvimTarih?: string;

  // T-70 mappings
  bakim40H?: string;
  bakim120H?: string;
  bakim480H?: string;
  bakim40HKalan?: string;
  bakim120HKalan?: string;
  bakim480HKalan?: string;
  bakimKalanSaat?: string;

  // B-360 & C-650 mappings
  bakim200H?: string;
}

export interface SheetConfig {
  aircraftType: string;
  sheetId: string;
  sheetName?: string;
  appsScriptUrl: string;
  mapping: SheetMapping;
}

export interface AppNotification {
  id: string;
  platform: string;
  kuyrukNo: string;
  mesaj: string;
  tarih: string;
  oncekiDeger: string;
  yeniDeger: string;
  kolon: string;
  isRead?: boolean;
  durum?: 'OKUNDU' | 'OKUNMADI' | string;
  readAt?: string;
}

export interface SnapshotPreview {
  kuyrukNo: string;
  tarih: string;
  kod: DailyStatusCode;
  aciklamaOzeti: string;
  gerekce: string;
  originalData: Partial<Aircraft>;
}

export interface OPLItem {
  [key: string]: any;
}

export interface YoklamaPerson {
  id: string;
  rank?: string;
  fullName: string;
  role: string; // 'Pilot' | 'Teknisyen' | 'Memur' | etc.
  title: string; // e.g. 'BELL-429 PİLOT', 'T-70 TEKNİSYEN', 'C-650 PİLOT'
  unit: string; // 'AT-802' | 'BELL-429' | 'T-70' | 'B-360' | 'C-650' | 'YÖNETİM' | 'DİĞER'
  city?: string;
  activeFrom?: string;
  activeUntil?: string;
  tcNo?: string;
  photoUrl?: string;
  sourceType: 'pilot' | 'teknisyen';
  
  // Daily resolved attendance status
  status?: string; // 'Mevcut' | 'Görev' | 'İzin' | 'Rapor' | 'Hastane' | etc.
  dutyLocation?: string; // 'Muğla', 'Antalya', 'İzmir', 'Çanakkale', etc.
  dutyLocationDetail?: string; // 'YANIKLAR', 'GÜVERCİNLİK', 'MİLAS', etc.
  dutyType?: string; // 'Planlı' | 'Plansız'
  leaveType?: string; // 'G.İ', 'F.M.İ', 'Y.İ' etc.
  note?: string;
}

export interface AttendanceRecord {
  id: string;
  personId: string;
  date: string; // YYYY-MM-DD
  status: string; // 'Mevcut' | 'Görev' | 'İzin' | etc.
  dutyLocation?: string;
  dutyLocationDetail?: string;
  dutyType?: string;
  leaveType?: string;
  note?: string;
  month?: string;
  year?: string;
}

export interface AircraftCrewInfo {
  pilots: YoklamaPerson[];
  technicians: YoklamaPerson[];
  allPersonnel: YoklamaPerson[];
  dutyLocationLabel?: string;
  dutyLocationDetail?: string;
  isAnkaraBaseCrew?: boolean;
}

export interface PlannedMaintenancePeriod {
  id: string;
  kuyrukNo: string;
  tip: string;
  maintenanceType: string;
  startDate: string; // YYYY-MM-DD (Inclusive, Monday of start week)
  endDate: string;   // YYYY-MM-DD (Inclusive, Sunday of end week)
  startWeekLabel?: string;
  endWeekLabel?: string;
  notes?: string;
  updatedAt?: string;
}

