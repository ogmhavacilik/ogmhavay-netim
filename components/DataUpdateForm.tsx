
import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { Aircraft, Status, DailyStatusCode } from '../types';
import { updateAircraftData, fetchAircraftSpecificData, analyzeStatus, updatePastEnvanterLog, formatGovdeHour, parseSingleCellToHour, proxyFetch, fetchAT802BakimTakipData, updateAT802BakimTakipData, calculateLiveTSNValue, formatTSNDateDisplay, areBakimTakipValuesEqual, AT802BakimTakipData } from '../services/sheetService';
import { LOG_SCRIPT_URL, MAIL_LOG_SHEET_ID, MOCK_AIRCRAFT, AT802_SCRIPT_URL, BELL_SCRIPT_URL, T70_SCRIPT_URL, B360_SCRIPT_URL, C650_SCRIPT_URL } from '../constants';
import { safeStorage } from '../services/safeStorage';
import { cleanDescription } from '../services/cleanUtils';

interface DataUpdateFormProps {
  fleet: Aircraft[];
  envanterLog?: any[];
  onBack: () => void;
  onSuccess: (type: string) => void;
  onSaveIntraDay?: (data: {
    kuyrukNo: string;
    tip: string;
    startTime: string;
    endTime: string;
    status: DailyStatusCode;
    description: string;
    date: string;
  }) => Promise<boolean>;
  onTriggerSync?: (targetType?: string) => Promise<void>;
  onUpdateLocalState?: (
    kuyrukNo: string,
    islemTarihi: string,
    updates: {
      govdeUcusSaati?: string;
      faydaliSaat?: string;
      konum?: string;
      durum?: string;
      durumAyrintisi?: string;
      bakimTuru?: string;
      aciklama?: string;
      assignedCode?: string;
      bakim50H?: string;
      bakimTakvim?: string;
      bakim40H?: string;
      bakim120H?: string;
      bakim480H?: string;
      bakimTakvimTarih?: string;
      bakim200H?: string;
      acTT?: string;
      landings?: string;
      engineStarts?: string;
      engineFlights?: string;
    },
    isPastDate: boolean
  ) => void;
}

const BAKIM_TURLERI_BY_TYPE: Record<string, string[]> = {
  'Bell-429': [
    'BFF: BEFORE FIRST FLIGHT OF THE DAY',
    'ALF: AFTER LAST FLIGHT OF THE DAY',
    'TA: TURNAROUND CHECK',
    '50 HOUR INSPECTION',
    '200 HOUR INSPECTION',
    '400 HOUR INSPECTION',
    '800 HOUR INSPECTION',
    '600 HOUR OR 12 MONTH INSPECTION',
    '800 HOUR OR 12 MONTH INSPECTION',
    '800 HOUR OR 24 MONTH INSPECTION',
    '1200 HOUR INSPECTION',
    '1600 HOUR OR 2 YEAR INSPECTION',
    '12 MONTH INSPECTION',
    '2 YEAR INSPECTION',
    '3 YEAR INSPECTION',
    '4 YEAR INSPECTION',
    '5 YEAR INSPECTION',
    '6 YEAR INSPECTION',
    '7 YEAR INSPECTION',
    '8 YEAR INSPECTION',
    '10 YEAR INSPECTION',
    '12 YEAR INSPECTION',
    '5000 HOUR INSPECTION',
    '6000 HOUR INSPECTION',
    '8000 HOUR INSPECTION',
    '10000 HOUR INSPECTION',
    '15000 HOUR OR 15 YEAR INSPECTION',
    '1600 FLIGHT CYCLE INSPECTION',
    '5000 RIN INSPECTION',
    '100 HOUR COMPONENTS INSPECTIONS',
    '5000 HOUR COMPONENTS INSPECTIONS',
    '100 HOUR ENGINE INSPECTIONS',
    '150 HOUR ENGINE INSPECTIONS',
    '200 HOUR ENGINE INSPECTIONS',
    '800 HOUR ENGINE INSPECTIONS',
    '900 HOUR ENGINE INSPECTIONS',
    '12 MONTH ENGINE INSPECTIONS',
    'DİĞER'
  ],
  'T-70': [
    '10 H – BIFILAR LUBRICATION (SANDY / DUSTY OPERATIONS)',
    '14 DAYS – ENGINE START-UP',
    '40 H – PMS INSPECTIONS',
    '40 H / 30 DAYS – LUBRICATION CHECKS',
    '40 H – ROTOR, CONTROL AND TRANSMISSION CHECKS',
    '40 H – TAIL ROTOR DE-ICE SYSTEM INSPECTION',
    '40 EH – T700 ENGINE INSPECTIONS (30 / 40 EH)',
    '50 EH – ENGINE COMPRESSOR / HOT SECTION CLEANING',
    '100 H – HELITAC, ELT AND RESCUE HOIST INSPECTIONS',
    '100 EH – T700 ENGINE INSPECTIONS',
    '120 H – MAINTENANCE CHECKS',
    '125 EH – ENGINE COMPRESSOR CLEANING',
    '125 AH – APU INSPECTION',
    '250 AH – APU INSPECTION',
    '500 AH – APU INSPECTION',
    '400 H – RESCUE HOIST INSPECTION',
    '480 H – PHASED MAINTENANCE INSPECTION (PMI 1)',
    '480 H – TAIL WHEEL BEARINGS LUBRICATION',
    '480 H – UNDERWATER BEACON CLEANING / TESTING',
    '960 H / 48 MONTHS – PHASED MAINTENANCE INSPECTION (PMI 2)',
    '960 H / 6 MONTHS – MAINTENANCE CHECKS',
    '960 H / 12 MONTHS – MAINTENANCE CHECKS',
    '1500 AH / 24 MONTHS / 3000 C – APU INSPECTIONS',
    'DİĞER'
  ],
  'AT-802': [
    'PREFLIGHT INSPECTIONS',
    '25 HOUR INSPECTION',
    '50 HOUR INSPECTION',
    '100 HOUR INSPECTION',
    '200 HOUR INSPECTION',
    '300 HOUR INSPECTION',
    '300 MOTOR BAKIMI',
    '400 HOUR INSPECTION',
    '800 HOUR INSPECTION',
    '1000 HOUR INSPECTION',
    '1500 HOUR H.S.I INSPECTION',
    '2000 HOUR INSPECTION',
    '3 MONTH INSPECTION',
    '3 MONTH / 50 HOUR INSPECTION',
    'ANNUAL INSPECTION',
    '2 YEAR INSPECTION',
    '10 YEAR / 2000 HOUR INSPECTION',
    'CONTINUED AIR-WORTHINESS INSPECTION',
    'DAILY INSPECTION',
    'WEEKLY INSPECTION',
    'MONTHLY INSPECTION',
    'DİĞER'
  ],
  'C-650': [
    '400 HOUR / 12 MONTH INSPECTION – DOCUMENT 1',
    '400 HOUR INSPECTION – DOCUMENT 2',
    '12 MONTH INSPECTION – DOCUMENT 3',
    '400 HOUR / 24 MONTH INSPECTION – DOCUMENT 4',
    '800 HOUR / 24 MONTH INSPECTION – DOCUMENT 5',
    '800 HOUR INSPECTION – DOCUMENT 6',
    '24 MONTH INSPECTION – DOCUMENT 7',
    '1200 HOUR / 36 MONTH INSPECTION – DOCUMENT 8',
    '36 MONTH INSPECTION – DOCUMENT 9',
    '72 MONTH INSPECTION – DOCUMENT 11',
    '2400 HOUR / 72 MONTH INSPECTION – DOCUMENT 19',
    '200 HOUR INSPECTION – DOCUMENT 20',
    'UYGULANABİLİRLİK – DOCUMENT 21',
    'UYGULANABİLİRLİK– DOCUMENT 25',
    '4800 HOUR INSPECTION – DOCUMENT 26',
    '6 MONTH INSPECTION – DOCUMENT 28',
    '24 MONTH INSPECTION – DOCUMENT 30',
    'APU HOUR INSPECTION – DOCUMENT 31',
    '5000 HOUR INSPECTION – DOCUMENT 38',
    'UYGULANABİLİRLİK – DOCUMENT 40',
    '2100 HOUR INSPECTION – DOCUMENT 41',
    '12 MONTH INSPECTION – DOCUMENT 42',
    '24 MONTH INSPECTION – DOCUMENT 43',
    'PERİYOT / BİRİM KONTROLÜ – DOCUMENT 45',
    '100 HOUR / 12 MONTH INSPECTION – DOCUMENT 46',
    '800 HOUR / 12 MONTH INSPECTION – DOCUMENT 47',
    '6 MONTH INSPECTION – DOCUMENT 50',
    '1200 HOUR INSPECTION – DOCUMENT 51',
    '100 HOUR INSPECTION – DOCUMENT MA',
    '600 HOUR INSPECTION – DOCUMENT MD',
    '900 HOUR INSPECTION – DOCUMENT ME',
    '1200 HOUR INSPECTION – DOCUMENT MG',
    '2400 HOUR / 72 MONTH INSPECTION – DOCUMENT MI',
    '12000 HOUR INITIAL INSPECTION – DOCUMENT ML',
    'DİĞER'
  ],
  'B-360': [
    '48M/800H INSPECTION DETAIL 1',
    '48M/800H INSPECTION DETAIL 2',
    '48M/800H INSPECTION DETAIL 3',
    '48M/800H INSPECTION DETAIL 4',
    '12M INSPECTION DETAIL 8',
    '1200H INSPECTION DETAIL 9',
    '1000AFL INSPECTION DETAIL 10',
    '30M/2400H INSPECTION DETAIL 11',
    '24M INSPECTION DETAIL 12',
    '2500AFL INSPECTION DETAIL 13',
    '36M/3000AFL INSPECTION DETAIL 14',
    '60M INSPECTION DETAIL 15',
    '5000AFL INSPECTION DETAIL 16',
    '72M/8000AFL INSPECTION DETAIL 20 (LG O/H Remove/install/rigging)',
    '48M INSPECTION DETAIL 25',
    '100H(NEW OR OVERHAUL) INSPECTION DETAIL 28',
    '1200H INSPECTION DETAIL 29',
    '5000H INSPECTION DETAIL 30',
    '18M INSPECTION DETAIL 31',
    '60M INSPECTION DETAIL 33',
    'FIRST 72M/EVERY 12M INSPECTION DETAIL 34',
    '120M INSPECTION DETAIL 35 (Can Yeleği Değişimi)',
    'A/R INSPECTION DETAIL 36',
    'A/R INSPECTION DETAIL 40 (Hot Section Inspection)',
    '12M INSPECTION DETAIL 41',
    '12M INSPECTION DETAIL 42',
    '24M/800H INSPECTION DETAIL 43',
    '48M/6500H INSPECTION DETAIL 45',
    '48M/2000H INSPECTION DETAIL 46',
    'A/R INSPECTION DETAIL 51',
    '60M INSPECTION DETAIL 52',
    '48M/800H PERFORM RAISBECK ENGINEERING DETAIL 2 INSPECTION',
    '48M/800H ACCOMPLISH RAISBECK ENGINEERING DETAIL 1 INSPECTION',
    '200H ACCOMPLISH REMOTE STAND BY CONTROLLER DETAIL INSPECTION',
    '200H EO/IR SENSOR LIFT MECHANISM DETAIL INSPECTION',
    '200H FUSELAGE UNDERSIDE RAIL MOUNTING DETAIL INSPECTION',
    'A/R REMOVABLE EXTERNAL BAGGAGE COMPARTMENT DETAIL INSPECTION',
    '200H UPPER SATCOM RADOME DETAIL INSPECTION',
    '200H NO. 1 ENGINE - MINOR',
    '200H NO. 2 ENGINE - MINOR',
    '12M/200H NO.1 PROPELLER - DE-ICE SYSTEM 200 HOUR / 12 MONTH INSPECTION',
    '12M/200H NO.2 PROPELLER - - DE-ICE SYSTEM 200 HOUR / 12 MONTH INSPECTION',
    'DİĞER'
  ]
};

const getBakimTuruOptions = (tip?: string | null): string[] => {
  if (tip && BAKIM_TURLERI_BY_TYPE[tip]) {
    return BAKIM_TURLERI_BY_TYPE[tip];
  }
  return ['DİĞER'];
};

const parseExistingBakimTuru = (
  rawDurumAyrintisi: string | undefined | null,
  rawBakimTuru: string | undefined | null,
  aircraftTip?: string | null
) => {
  const ayr = String(rawDurumAyrintisi || '').trim();
  const explicitBT = String(rawBakimTuru || '').trim();
  const match = ayr.match(/^BAKIM\s*\((.+)\)$/i);
  const isBakim = Boolean(match) || ayr.toLocaleUpperCase('tr-TR') === 'BAKIM';
  const combinedStr = match ? match[1].trim() : explicitBT;

  if (!isBakim) {
    return {
      durumAyrintisiValue: ayr,
      selected: [] as string[],
      digerText: ''
    };
  }

  const options = getBakimTuruOptions(aircraftTip).filter(opt => opt !== 'DİĞER');
  const tokens = combinedStr
    ? combinedStr.split(',').map(t => t.trim()).filter(Boolean)
    : [];

  const selected: string[] = [];
  const customTokens: string[] = [];

  tokens.forEach(tok => {
    const matchedOpt = options.find(opt => opt.toLocaleUpperCase('tr-TR') === tok.toLocaleUpperCase('tr-TR'));
    if (matchedOpt) {
      if (!selected.includes(matchedOpt)) selected.push(matchedOpt);
    } else {
      customTokens.push(tok);
    }
  });

  if (customTokens.length > 0 && !selected.includes('DİĞER')) {
    selected.push('DİĞER');
  }

  return {
    durumAyrintisiValue: 'BAKIM',
    selected,
    digerText: customTokens.join(', ')
  };
};

const formatForDateInput = (val: string | undefined | null) => {
  if (!val || val === '-') return '';
  const cleanVal = val.trim();
  
  // Handle Excel serial numbers
  if (/^\d{5}$/.test(cleanVal)) {
    const serial = parseInt(cleanVal, 10);
    if (serial > 40000 && serial < 60000) {
      const date = new Date((serial - 25569) * 86400 * 1000);
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      const day = String(date.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  }

  if (cleanVal.includes('T')) return cleanVal.split('T')[0];
  if (cleanVal.match(/^\d{4}-\d{2}-\d{2}$/)) return cleanVal;
  
  const parts = cleanVal.split(/[\.\/\-\s]+/).map(p => p.trim()).filter(Boolean);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      const year = parts[0];
      const month = parts[1].padStart(2, '0');
      const day = parts[2].padStart(2, '0');
      return `${year}-${month}-${day}`;
    } else {
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      let year = parts[2];
      if (year.length === 2) year = '20' + year;
      return `${year}-${month}-${day}`;
    }
  }
  return cleanVal;
};

const formatDateForSheet = (val: string | undefined | null) => {
  if (!val || !val.includes('-')) return val || '';
  const parts = val.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return val;
};

const formatT70DateForSheet = (val: string | undefined | null) => {
  if (!val) return '';
  const s = val.trim();
  // Convert any format (. or / or -) to -
  const clean = s.replace(/[\.\/]/g, '-');
  const parts = clean.split('-');
  
  if (parts.length === 3) {
    let day, month, year;
    
    if (parts[0].length === 4) { // YYYY-MM-DD
      year = parts[0];
      month = parts[1];
      day = parts[2];
    } else { // DD-MM-YY or DD-MM-YYYY
      day = parts[0];
      month = parts[1];
      year = parts[2];
    }
    
    const dayStr = day.padStart(2, '0');
    const monthStr = month.padStart(2, '0');
    const fullYear = year.length === 2 ? `20${year}` : year;
    return `${dayStr}.${monthStr}.${fullYear}`;
  }
  return clean;
};

const formatT70DateForDisplay = (val: string | undefined | null) => {
  if (!val || val === '-') return '';
  const s = val.trim();
  
  // If it's already in DD.MM.YYYY
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(s)) return s;

  // If it's DD-MM-YY or DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{2,4}$/.test(s)) {
    const parts = s.split('-');
    const year = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
    return `${parts[0]}.${parts[1]}.${year}`;
  }

  // If it's YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parts = s.split('-');
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }

  // If it's DD/MM/YYYY
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const parts = s.split('/');
    return `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2].slice(-2)}`;
  }
  
  return s;
};

const DataUpdateForm: React.FC<DataUpdateFormProps> = ({ fleet, envanterLog, onBack, onSuccess, onSaveIntraDay, onTriggerSync, onUpdateLocalState }) => {
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [isAuth, setIsAuth] = useState(false);
  const [authError, setAuthError] = useState('');
  const [selectedKuyruk, setSelectedKuyruk] = useState('');
  const [selectedAircraft, setSelectedAircraft] = useState<Aircraft | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isUpdateCompleted, setIsUpdateCompleted] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'warning', text: string } | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, boolean>>({});
  const [selectedBakimTurleri, setSelectedBakimTurleri] = useState<string[]>([]);
  const [digerBakimTuruText, setDigerBakimTuruText] = useState('');
  const [activeBakimIdx, setActiveBakimIdx] = useState<number>(0);
  const [typeAheadQuery, setTypeAheadQuery] = useState<string>('');
  const bakimListRef = React.useRef<HTMLDivElement | null>(null);
  const bakimOptionRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const digerInputRef = React.useRef<HTMLInputElement | null>(null);
  const typeAheadBufferRef = React.useRef<string>('');
  const typeAheadResetTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const typeAheadBadgeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const [at802Step, setAt802Step] = useState<1 | 2 | 3>(1);
  const [dailyDataSavedForAt802, setDailyDataSavedForAt802] = useState(false);
  const [showBakimTakipModal, setShowBakimTakipModal] = useState(false);
  const [showBakimTakipCompleteModal, setShowBakimTakipCompleteModal] = useState(false);
  const [bakimTakipLoading, setBakimTakipLoading] = useState(false);
  const [bakimTakipSaving, setBakimTakipSaving] = useState(false);
  const [bakimTakipData, setBakimTakipData] = useState<AT802BakimTakipData | null>(null);
  const [bakimTakipInputs, setBakimTakipInputs] = useState<Record<number, string>>({});
  const [bakimTakipMsg, setBakimTakipMsg] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [isLoadingSpecific, setIsLoadingSpecific] = useState(false);
  const [at802Data, setAt802Data] = useState({
    acTT: '',
    landings: '',
    starts: '',
    flights: '',
    frdsTest: '',
    motorCalisma: ''
  });

  const [formData, setFormData] = useState({
    govdeUcusSaati: '',
    bakim50H: '',
    bakimTakvim: '',
    bakim40H: '',
    bakim120H: '',
    bakim480H: '',
    bakimTakvimTarih: '',
    faydaliSaat: '',
    bakim200H: '',
    landings: '',
    konum: '',
    durum: '',
    durumAyrintisi: '',
    aciklama: '',
    intraDayStartTime: '',
    intraDayEndTime: '',
    islemTarihi: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
  });

  const handleTypeSelect = (type: string) => {
    setSelectedType(type);
    setPassword('');
    setAuthError('');
    setIsAuth(false);
    setSelectedKuyruk('');
    setSelectedAircraft(null);
    setValidationErrors({});
    setSelectedBakimTurleri([]);
    setDigerBakimTuruText('');
    setIsUpdateCompleted(false);
    initializationRef.current = '';
  };

  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault();
    const validPasswords: Record<string, string> = {
      'AT-802': '802',
      'Bell-429': '429',
      'T-70': '70',
      'C-650': '650',
      'B-360': '360'
    };
    if (validPasswords[selectedType!] === password) {
      setIsAuth(true);
      setAuthError('');
    } else {
      setAuthError('Hatalı Şifre');
    }
  };

  const baseFleet = (fleet && fleet.length > 0) ? fleet : MOCK_AIRCRAFT;
  let filteredFleet = baseFleet.filter(a => a.tip === selectedType);
  if (filteredFleet.length === 0 && selectedType) {
    filteredFleet = MOCK_AIRCRAFT.filter(a => a.tip === selectedType);
  }

  const getNextDate = (dateStr: string) => {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + 7);
    return d.toLocaleDateString('tr-TR');
  };

  const getRemainingDays = (dateStr: string) => {
    if (!dateStr) return null;
    const lastDate = new Date(dateStr);
    if (isNaN(lastDate.getTime())) return null;
    
    const nextDate = new Date(lastDate);
    nextDate.setDate(nextDate.getDate() + 7);
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const nextDateMidnight = new Date(nextDate);
    nextDateMidnight.setHours(0, 0, 0, 0);
    
    const diffTime = nextDateMidnight.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays;
  };

  const getAT802ColorClass = (days: number | null) => {
    if (days === null) return 'text-white/40';
    if (days >= 5) return 'text-emerald-400';
    if (days === 4) return 'text-yellow-400';
    return 'text-red-400';
  };

  useEffect(() => {
    const aircraft = (fleet || []).find(a => a.kuyrukNo === selectedKuyruk) || MOCK_AIRCRAFT.find(a => a.kuyrukNo === selectedKuyruk);
    setSelectedAircraft(aircraft || null);
  }, [selectedKuyruk, fleet]);

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => {
      const newState = { ...prev, [field]: value };
      // Local storage persistence
      if (selectedKuyruk) {
        const storageKey = `draft_${selectedKuyruk}_${newState.islemTarihi}`;
        safeStorage.setItem(storageKey, JSON.stringify({ formData: newState, at802Data }));
      }
      return newState;
    });
    if (validationErrors[field]) {
      setValidationErrors(prev => ({ ...prev, [field]: false }));
    }
    if (field === 'durumAyrintisi' || field === 'durum') {
      setValidationErrors(prev => ({ ...prev, bakimTuru: false, digerBakimTuruText: false }));
    }
  };

  const toggleBakimTuruOption = (option: string) => {
    const willBeChecked = !selectedBakimTurleri.includes(option);
    setSelectedBakimTurleri(prev => {
      const exists = prev.includes(option);
      const next = exists ? prev.filter(item => item !== option) : [...prev, option];
      return next;
    });
    if (validationErrors.bakimTuru || validationErrors.digerBakimTuruText) {
      setValidationErrors(prev => ({ ...prev, bakimTuru: false, digerBakimTuruText: false }));
    }
    if (option === 'DİĞER' && willBeChecked) {
      setTimeout(() => {
        digerInputRef.current?.focus();
      }, 40);
    }
  };

  const getFormattedBakimTuruString = (): string => {
    const items: string[] = [];
    selectedBakimTurleri.forEach(item => {
      if (item === 'DİĞER') {
        const custom = digerBakimTuruText.trim();
        if (custom && !items.includes(custom)) items.push(custom);
      } else if (!items.includes(item)) {
        items.push(item);
      }
    });
    return items.join(', ');
  };

  const toUpperTRForJump = (str: string) =>
    str.replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase().trim();

  const toAsciiFoldForJump = (str: string) =>
    toUpperTRForJump(str)
      .replace(/İ/g, 'I')
      .replace(/Ğ/g, 'G')
      .replace(/Ü/g, 'U')
      .replace(/Ş/g, 'S')
      .replace(/Ö/g, 'O')
      .replace(/Ç/g, 'C');

  const jumpToOptionByQuery = (rawQuery: string, options: string[], isRepeatedSingleChar: boolean) => {
    if (options.length === 0) return;
    const qTR = toUpperTRForJump(rawQuery);
    const qAscii = toAsciiFoldForJump(rawQuery);
    if (!qTR) return;

    const findFrom = (startIdx: number, prefixTR: string, prefixAscii: string): number => {
      for (let step = 0; step < options.length; step++) {
        const idx = (startIdx + step) % options.length;
        const opt = options[idx];
        if (toUpperTRForJump(opt).startsWith(prefixTR)) return idx;
      }
      for (let step = 0; step < options.length; step++) {
        const idx = (startIdx + step) % options.length;
        const opt = options[idx];
        if (toAsciiFoldForJump(opt).startsWith(prefixAscii)) return idx;
      }
      return -1;
    };

    let matchedIdx = -1;
    if (isRepeatedSingleChar) {
      const charTR = qTR.charAt(0);
      const charAscii = qAscii.charAt(0);
      matchedIdx = findFrom((activeBakimIdx + 1) % options.length, charTR, charAscii);
    } else {
      matchedIdx = findFrom(0, qTR, qAscii);
      if (matchedIdx === -1 && qTR.length > 1) {
        const lastChar = rawQuery.slice(-1);
        const lastTR = toUpperTRForJump(lastChar);
        const lastAscii = toAsciiFoldForJump(lastChar);
        typeAheadBufferRef.current = lastChar;
        matchedIdx = findFrom((activeBakimIdx + 1) % options.length, lastTR, lastAscii);
      }
    }

    if (matchedIdx !== -1) {
      setActiveBakimIdx(matchedIdx);
      const displayQ = isRepeatedSingleChar ? qTR.charAt(0) : toUpperTRForJump(typeAheadBufferRef.current);
      setTypeAheadQuery(displayQ);
      if (typeAheadBadgeTimerRef.current) clearTimeout(typeAheadBadgeTimerRef.current);
      typeAheadBadgeTimerRef.current = setTimeout(() => {
        setTypeAheadQuery('');
      }, 1200);

      const el = bakimOptionRefs.current[matchedIdx];
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        el.focus({ preventScroll: true });
      }
    }
  };

  const handleBakimListKeyDown = (e: React.KeyboardEvent, options: string[]) => {
    if (options.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = Math.min(options.length - 1, activeBakimIdx + 1);
      setActiveBakimIdx(nextIdx);
      const el = bakimOptionRefs.current[nextIdx];
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        el.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = Math.max(0, activeBakimIdx - 1);
      setActiveBakimIdx(nextIdx);
      const el = bakimOptionRefs.current[nextIdx];
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        el.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      setActiveBakimIdx(0);
      const el = bakimOptionRefs.current[0];
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        el.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      const lastIdx = options.length - 1;
      setActiveBakimIdx(lastIdx);
      const el = bakimOptionRefs.current[lastIdx];
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        el.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === 'Enter' || (e.key === ' ' && !typeAheadBufferRef.current)) {
      e.preventDefault();
      const opt = options[activeBakimIdx];
      if (opt) toggleBakimTuruOption(opt);
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const prevBuf = typeAheadBufferRef.current;
      const nextBuf = prevBuf + e.key;
      typeAheadBufferRef.current = nextBuf;
      if (typeAheadResetTimerRef.current) clearTimeout(typeAheadResetTimerRef.current);
      typeAheadResetTimerRef.current = setTimeout(() => {
        typeAheadBufferRef.current = '';
      }, 900);

      const upperBuf = toUpperTRForJump(nextBuf);
      const firstChar = upperBuf.charAt(0);
      const isRepeatedSingleChar =
        upperBuf.length > 1 && upperBuf.split('').every(ch => ch === firstChar);

      jumpToOptionByQuery(nextBuf, options, isRepeatedSingleChar);
    }
  };

  useEffect(() => {
    if (formData.durum === Status.GAYRI_FAAL && formData.durumAyrintisi === 'BAKIM') {
      setActiveBakimIdx(0);
      setTypeAheadQuery('');
      typeAheadBufferRef.current = '';
      const t = setTimeout(() => {
        bakimListRef.current?.focus({ preventScroll: true });
      }, 50);
      return () => clearTimeout(t);
    }
  }, [formData.durum, formData.durumAyrintisi]);

  const renderBakimTuruSelector = (aircraftTip?: string | null) => {
    const options = getBakimTuruOptions(aircraftTip);
    const hasDigerSelected = selectedBakimTurleri.includes('DİĞER');
    return (
      <div className={`space-y-3 md:col-span-2 p-4 rounded-2xl border-2 transition-all bg-black/40 ${
        validationErrors.bakimTuru || validationErrors.digerBakimTuruText
          ? 'border-red-500 shadow-[0_0_14px_rgba(239,68,68,0.45)]'
          : 'border-amber-500/40'
      }`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div>
            <label className="block text-amber-400 font-black text-[11px] uppercase tracking-[0.25em]">
              BAKIM TÜRÜNÜ SEÇİNİZ ({aircraftTip || 'GENEL'}) <span className="text-red-400">* EN AZ 1 SEÇİM ZORUNLU</span>
            </label>
            <p className="text-[10px] text-white/65 font-semibold mt-0.5">
              Listeden bir veya birden fazla bakım türü seçebilirsiniz. Listedeyken klavyeden harf yazdığınızda o harfle başlayan satıra hemen atlar; en altta &quot;DİĞER&quot; bulunur.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {typeAheadQuery && (
              <span className="px-2.5 py-1 rounded-md bg-amber-400 text-black font-black text-[10px] uppercase tracking-wider shadow">
                HARF: {typeAheadQuery}
              </span>
            )}
            {selectedBakimTurleri.length > 0 && (
              <span className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-300 font-black text-[10px] uppercase">
                {selectedBakimTurleri.length} SEÇİLDİ
              </span>
            )}
          </div>
        </div>

        {selectedBakimTurleri.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedBakimTurleri.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => toggleBakimTuruOption(item)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600/25 border border-emerald-400/50 text-emerald-200 hover:bg-red-500/25 hover:border-red-400/60 hover:text-white text-[10px] font-black transition-colors"
                title="Kaldırmak için tıklayın"
              >
                <span>{item}</span>
                <span className="text-xs leading-none">×</span>
              </button>
            ))}
          </div>
        )}

        <div
          ref={bakimListRef}
          role="listbox"
          aria-multiselectable="true"
          tabIndex={0}
          onKeyDown={(e) => handleBakimListKeyDown(e, options)}
          onClick={() => {
            if (document.activeElement !== bakimListRef.current && !bakimOptionRefs.current.includes(document.activeElement as HTMLButtonElement)) {
              bakimListRef.current?.focus({ preventScroll: true });
            }
          }}
          className="bg-white text-gray-900 rounded-xl border-2 border-white/80 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/40 outline-none max-h-60 overflow-y-auto divide-y divide-gray-200 shadow-inner custom-scrollbar"
        >
          {options.map((opt, idx) => {
            const checked = selectedBakimTurleri.includes(opt);
            const isDiger = opt === 'DİĞER';
            const isActive = idx === activeBakimIdx;
            return (
              <button
                key={opt}
                ref={(el) => {
                  bakimOptionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={checked}
                onClick={() => {
                  setActiveBakimIdx(idx);
                  toggleBakimTuruOption(opt);
                }}
                className={`w-full flex items-center justify-between gap-3 text-left px-3.5 py-2.5 text-xs font-bold transition-colors outline-none ${
                  isDiger ? 'border-t-2 border-gray-300 bg-amber-50/70' : ''
                } ${
                  isActive
                    ? 'bg-amber-200 text-black ring-2 ring-inset ring-amber-600'
                    : checked
                      ? 'bg-emerald-50 text-emerald-950'
                      : 'hover:bg-gray-100 text-gray-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 text-[10px] font-black transition-colors ${
                      checked
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-gray-400 text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span className={`truncate ${isDiger ? 'uppercase tracking-wider text-amber-800 font-black' : ''}`}>
                    {opt}
                  </span>
                </span>
                {checked && (
                  <span className="text-[10px] font-black uppercase text-emerald-700 shrink-0">
                    SEÇİLİ
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {hasDigerSelected && (
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <label className="block text-amber-300 font-black text-[10px] uppercase tracking-[0.25em]">
              DİĞER BAKIM TÜRÜ AÇIKLAMASI <span className="text-red-400">(ZORUNLU)</span>
            </label>
            <input
              type="text"
              value={digerBakimTuruText}
              onChange={(e) => {
                setDigerBakimTuruText(e.target.value);
                if (validationErrors.digerBakimTuruText) {
                  setValidationErrors(prev => ({ ...prev, digerBakimTuruText: false }));
                }
              }}
              placeholder="Bakım türünü yazınız..."
              className={`w-full bg-white text-black border-2 rounded-xl px-4 py-2.5 text-sm font-bold outline-none transition-all ${
                validationErrors.digerBakimTuruText
                  ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]'
                  : 'border-amber-400 focus:border-emerald-500'
              }`}
            />
          </div>
        )}

        {(validationErrors.bakimTuru || validationErrors.digerBakimTuruText) && (
          <p className="text-red-400 text-[11px] font-black uppercase tracking-wide">
            {validationErrors.digerBakimTuruText
              ? 'Lütfen "DİĞER" için bakım türü açıklaması yazınız.'
              : 'Lütfen listeden en az bir bakım türü seçiniz.'}
          </p>
        )}
      </div>
    );
  };

  const handleAt802InputChange = (field: string, value: string) => {
    setAt802Data(prev => {
      const newState = { ...prev, [field]: value };
      if (selectedKuyruk) {
        const storageKey = `draft_${selectedKuyruk}_${formData.islemTarihi}`;
        safeStorage.setItem(storageKey, JSON.stringify({ formData, at802Data: newState }));
      }
      return newState;
    });
  };

  // "MOTOR SICAK KISIM KONTROLÜ" satır numarası
  const motorSicakRowIndex = useMemo(() => {
    if (bakimTakipData?.motorSicakRowIndex) return bakimTakipData.motorSicakRowIndex;
    if (!bakimTakipData?.rows) return 33;
    const found = bakimTakipData.rows.find(r =>
      (r.inspection && r.inspection.toLocaleUpperCase('tr-TR').includes('MOTOR SICAK KISIM')) ||
      (r.description && r.description.toLocaleUpperCase('tr-TR').includes('MOTOR SICAK KISIM'))
    );
    return found ? found.rowIndex : (bakimTakipData.motorSicakRowIndex || 33);
  }, [bakimTakipData]);

  // Son gösterilecek ve düzenlenebilecek satır (MOTOR SICAK KISIM KONTROLÜ'nün altındaki "O.T" satırı dahil)
  const maxBakimRowIndex = useMemo(() => {
    if (bakimTakipData?.lastShowRowIndex) return bakimTakipData.lastShowRowIndex;
    if (bakimTakipData?.rows && bakimTakipData.rows.length > 0) {
      const lastRow = bakimTakipData.rows[bakimTakipData.rows.length - 1];
      if (lastRow && lastRow.rowIndex > motorSicakRowIndex) return lastRow.rowIndex;
    }
    return motorSicakRowIndex + 1;
  }, [bakimTakipData, motorSicakRowIndex]);

  const targetScriptUrl = useMemo(() => {
    if (!selectedAircraft) return '';
    if (selectedAircraft.tip === 'AT-802') return AT802_SCRIPT_URL;
    if (selectedAircraft.appsScriptUrl && selectedAircraft.appsScriptUrl.startsWith('http')) {
      return selectedAircraft.appsScriptUrl;
    }
    switch (selectedAircraft.tip) {
      case 'Bell-429': return BELL_SCRIPT_URL;
      case 'T-70': return T70_SCRIPT_URL;
      case 'B-360': return B360_SCRIPT_URL;
      case 'C-650': return C650_SCRIPT_URL;
      default: return selectedAircraft.appsScriptUrl || '';
    }
  }, [selectedAircraft]);

  const targetSheetId = useMemo(() => {
    if (!selectedAircraft) return '';
    if (selectedAircraft.sheetId && selectedAircraft.sheetId.trim() !== '') return selectedAircraft.sheetId;
    switch (selectedAircraft.tip) {
      case 'AT-802': return '1vyGHaD5k1H11Fokl5wUKB0fadJGmOugjbd42zLdtDz4';
      case 'T-70': return '10Zsl_8A-7zx0lI-qCj5YDvVxMJlJsWI0TY7vetnkpsw';
      case 'B-360': return '1KB2pplUH4H9CYlkHjkkC2uQfSCHy1G5rXSFzraKTLk0';
      case 'C-650': return '1hlNZdkyBzVsj_zf-ES_CNfear0Ju80qAx6S1R-GKSyE';
      default: return selectedAircraft.sheetId || '';
    }
  }, [selectedAircraft]);

  const loadBakimTakip = async (kuyrukNo: string) => {
    if (!selectedAircraft) return;
    setBakimTakipLoading(true);
    setBakimTakipMsg(null);
    try {
      const data = await fetchAT802BakimTakipData(
        targetScriptUrl,
        targetSheetId,
        kuyrukNo,
        at802Data.acTT || selectedAircraft.govdeUcusSaati || ''
      );
      setBakimTakipData(data);
      const initialInputs: Record<number, string> = {};
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      
      const maxCutoff = data.lastShowRowIndex || (data.motorSicakRowIndex ? data.motorSicakRowIndex + 1 : 34);
      data.rows.forEach(r => {
        if (r.rowIndex === 5) {
          initialInputs[5] = todayIso;
        } else if (r.rowIndex >= 6 && r.rowIndex <= maxCutoff) {
          // 6. satır (25 Saatlik Bakım) dahil "O.T" satırına kadar veri girişi yapılır
          const isDate = r.isDate ||
            r.intervalo?.endsWith('d') ||
            (r.intervalo && /^\d+$/.test(r.intervalo.trim()) && (
              r.inspection?.toUpperCase().includes('AY') ||
              r.inspection?.toUpperCase().includes('YIL') ||
              r.inspection?.toUpperCase().includes('HAFTA') ||
              r.description?.toUpperCase().includes('FRDS') ||
              r.description?.toUpperCase().includes('BAT.') ||
              String(r.currentVal || '').includes('/') ||
              String(r.tsn || '').includes('/') ||
              String(r.currentVal || '').includes('.') ||
              String(r.tsn || '').includes('.')
            )) ||
            /^\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4}$/.test(String(r.currentVal || '').trim()) ||
            /^\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4}$/.test(String(r.tsn || '').trim()) ||
            (/^\d{5}$/.test(String(r.currentVal || '').trim()) && parseInt(String(r.currentVal).trim(), 10) > 30000) ||
            (/^\d{5}$/.test(String(r.tsn || '').trim()) && parseInt(String(r.tsn).trim(), 10) > 30000);

          initialInputs[r.rowIndex] = (isDate && r.currentVal) ? formatTSNDateDisplay(r.currentVal) : (r.currentVal || "");
        }
      });
      setBakimTakipInputs(initialInputs);
    } catch (e) {
      console.error("Bakım takip verileri yüklenemedi:", e);
    } finally {
      setBakimTakipLoading(false);
    }
  };

  const handleBakimTakipInputChange = (rowIdx: number, val: string) => {
    // "O.T" satırından sonraki satırlara veri yazılması engellenir
    if (rowIdx > maxBakimRowIndex) return;
    setBakimTakipInputs(prev => ({ ...prev, [rowIdx]: val }));
  };

  // F sütununda hangi satırdaki veri değiştiyse o satırın TSN formülü (C sütunu) ilk bileşeni yeni F sütunu hücresi olur.
  // Örnek: 100 SAATLİK BAKIM (satır 8) değiştiğinde "=J8+D8" yerine "=F8+D8" olur.
  // Bu yalnızca verisi değişen satırda uygulanır.
  const bakimTakipRowFormulas = useMemo(() => {
    if (!bakimTakipData || !bakimTakipData.rows) {
      return { changedRows: [] as number[], updatedFormulas: {} as Record<number, string>, liveCValues: {} as Record<number, string> };
    }
    const changedRows: number[] = [];
    const updatedFormulas: Record<number, string> = {};
    const liveCValues: Record<number, string> = {};

    bakimTakipData.rows.forEach(r => {
      if (r.rowIndex < 6 || r.rowIndex > maxBakimRowIndex) return;
      const userVal = bakimTakipInputs[r.rowIndex];
      const origVal = r.currentVal || '';

      // Değer gerçekten değişti mi kontrolü (tarih formatı veya saat sıfırı farkları değişim sayılmaz)
      if (
        userVal !== undefined &&
        userVal.trim() !== '' &&
        !areBakimTakipValuesEqual(userVal, origVal, r.isDate)
      ) {
        changedRows.push(r.rowIndex);

        // O.T satırında TSN formülü (C sütunu) yoktur, bu nedenle sadece normal bakım satırlarında formül oluşturulur
        if (!r.isOtRow && r.rowIndex <= motorSicakRowIndex) {
          let secondPart = `D${r.rowIndex}`;
          if (r.formulaC && r.formulaC.includes('+')) {
            const parts = r.formulaC.replace(/^=/, '').split('+');
            if (parts.length >= 2) {
              secondPart = parts[1].trim();
            }
          }
          updatedFormulas[r.rowIndex] = `=F${r.rowIndex}+${secondPart}`;

          // Canlı C değeri hesaplama (F hücresindeki yeni değer + D hücresindeki Interval)
          const computedVal = calculateLiveTSNValue(userVal, r.intervalo);
          if (computedVal) {
            liveCValues[r.rowIndex] = computedVal;
          }
        }
      }
    });

    return { changedRows, updatedFormulas, liveCValues };
  }, [bakimTakipData, bakimTakipInputs, motorSicakRowIndex, maxBakimRowIndex]);

  const handleSaveBakimTakip = async () => {
    if (!selectedAircraft) return;
    setBakimTakipSaving(true);
    setBakimTakipMsg(null);
    try {
      const { changedRows, updatedFormulas } = bakimTakipRowFormulas;

      // Sadece F5 tarihini ve gerçekten değişen satırları (changedRows) gönder;
      // değişmeyen satırlar e-tablodaki orijinal F (Before -> G) değerini korur ve asla yeşil dolgu almaz.
      const inputsToSend: Record<number, string> = {};
      if (bakimTakipInputs[5]) inputsToSend[5] = bakimTakipInputs[5];
      changedRows.forEach(r => {
        if (r >= 6 && r <= maxBakimRowIndex && bakimTakipInputs[r] !== undefined && bakimTakipInputs[r] !== null) {
          inputsToSend[r] = bakimTakipInputs[r];
        }
      });

      const result = await updateAT802BakimTakipData(
        targetScriptUrl,
        targetSheetId,
        selectedAircraft.kuyrukNo,
        inputsToSend,
        maxBakimRowIndex,
        changedRows,
        updatedFormulas
      );
      if (result.success) {
        setBakimTakipMsg({
          type: 'success',
          text: result.message || 'Yeni bakım verileri başarıyla kaydedildi ve sola sütun eklendi!'
        });
        setDailyDataSavedForAt802(false);
        setBakimTakipSaving(false);
        setShowBakimTakipCompleteModal(true);
      } else {
        setBakimTakipMsg({
          type: 'error',
          text: result.message || 'Hata oluştu.'
        });
        setBakimTakipSaving(false);
      }
    } catch (err: any) {
      setBakimTakipMsg({
        type: 'error',
        text: err?.message || 'Bağlantı hatası oluştu.'
      });
      setBakimTakipSaving(false);
    }
  };

  const resetAT802ForNextAircraft = () => {
    setSelectedKuyruk('');
    setSelectedAircraft(null);
    setAt802Step(1);
    setDailyDataSavedForAt802(false);
    setMessage(null);
    setAt802Data({
      acTT: '',
      landings: '',
      starts: '',
      flights: '',
      frdsTest: '',
      motorCalisma: ''
    });
    setBakimTakipData(null);
    setBakimTakipInputs({});
    setBakimTakipMsg(null);
    setSelectedBakimTurleri([]);
    setDigerBakimTuruText('');
    setValidationErrors({});
    initializationRef.current = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAircraft) return;

    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const isPastDate = formData.islemTarihi < today;

    // validation for mandatory start times and Bakım Türü
    const newErrors: Record<string, boolean> = {};
    const isCurrentGayriFaal = selectedAircraft.durum === Status.GAYRI_FAAL;
    const isCurrentFaal = !isCurrentGayriFaal;
    const isNewGayriFaal = formData.durum === Status.GAYRI_FAAL;
    const isNewFaal = formData.durum === Status.FAAL || formData.durum === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ;

    if (isCurrentFaal && isNewGayriFaal && !formData.intraDayStartTime) {
      newErrors.intraDayStartTime = true;
    }
    if (isCurrentGayriFaal && isNewFaal && !formData.intraDayEndTime) {
      newErrors.intraDayEndTime = true;
    }
    if (!isPastDate && isNewGayriFaal && formData.durumAyrintisi === 'BAKIM') {
      if (selectedBakimTurleri.length === 0) {
        newErrors.bakimTuru = true;
      } else if (selectedBakimTurleri.includes('DİĞER') && !digerBakimTuruText.trim()) {
        newErrors.digerBakimTuruText = true;
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setValidationErrors(newErrors);
      let errText = 'Hata: Zorunlu alanları lütfen doldurunuz!';
      if (newErrors.intraDayStartTime) {
        errText = "HATA: Faal durumdan Gayri Faal duruma geçerken 'GAYRI FAAL BAŞLANGIÇ SAATİ' girilmesi zorunludur!";
      } else if (newErrors.intraDayEndTime) {
        errText = "HATA: Gayri Faal durumdan Faal duruma geçerken 'FAAL BAŞLANGIÇ SAATİ' girilmesi zorunludur!";
      } else if (newErrors.bakimTuru) {
        errText = "HATA: 'BAKIM' seçildiğinde en az bir 'BAKIM TÜRÜ' seçilmesi zorunludur!";
      } else if (newErrors.digerBakimTuruText) {
        errText = "HATA: 'DİĞER' bakım türü seçildiğinde açıklama metni girilmesi zorunludur!";
      }
      setMessage({ type: 'error', text: errText });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Validation checks for flight hours (previous and subsequent limits) have been removed per user request to allow retroactive updates and corrections of past day flight hours freely.

    setIsSubmitting(true);
    setMessage(null);

    // 0. TAIL AND DATE CHECK (Mükerrer Kayıt Engeli)
    const searchDateStr = formData.islemTarihi;
    const searchKNoClean = (selectedAircraft.kuyrukNo || "").trim().toUpperCase();
    
    // Check if entry already exists in logs (Envanter Log)
    const existingLog = envanterLog?.find(log => {
      const logK = String(log.kuyrukNo || "").trim().toUpperCase();
      let logT = String(log.tarih || "").trim();
      // Normalize logT if it's dd.MM.yyyy
      if (logT.match(/^\d{2}\.\d{2}\.\d{4}$/)) {
        const p = logT.split('.');
        logT = `${p[2]}-${p[1]}-${p[0]}`;
      }
      return logK === searchKNoClean && logT === searchDateStr;
    });

    if (existingLog && !isPastDate) {
      const confirmUpdate = window.confirm('Mevcut kaydı güncellemek istediğinize emin misiniz?');
      if (!confirmUpdate) {
        setIsSubmitting(false);
        return;
      }
    }

    // 1. CONFLICT PREVENTION (Durum Çakışması Engeli)
    // Bir hava aracı aynı gün hem Faal hem Bakım olamaz.
    const durum = (formData.durum || '').toLocaleUpperCase('tr-TR');
    const ayrinti = (formData.durumAyrintisi || '').toLocaleUpperCase('tr-TR');
    const desc = (formData.aciklama || '').toLocaleUpperCase('tr-TR');
    
    const isMaintenance = ayrinti.includes('BAKIM') || ayrinti.includes('KABUL MUAYENE') || ayrinti === 'B' || ayrinti === 'KM' || ayrinti === 'BB';
    const isActuallyFaal = durum === 'FAAL';

    if (isActuallyFaal && isMaintenance) {
      setMessage({ 
        type: 'error', 
        text: 'HATA: Bir hava aracı aynı gün hem "FAAL" hem de "BAKIM" durumunda olamaz! Lütfen durum veya durumu detaylandıran ayrıntı bilgisini kontrol edin.' 
      });
      setIsSubmitting(false);
      return;
    }

    const bakimTuruStr = (formData.durum === Status.GAYRI_FAAL && formData.durumAyrintisi === 'BAKIM')
      ? getFormattedBakimTuruString()
      : '';
    const effectiveDurumAyrintisi = (formData.durum === Status.GAYRI_FAAL && formData.durumAyrintisi === 'BAKIM' && bakimTuruStr)
      ? `BAKIM ( ${bakimTuruStr} )`
      : formData.durumAyrintisi;

    let finalData: Record<string, any>;
    
    if (selectedAircraft.tip === 'AT-802') {
      finalData = {
        acTT: at802Data.acTT,
        landings: at802Data.landings,
        starts: at802Data.starts,
        flights: at802Data.flights,
        frdsTest: at802Data.frdsTest,
        motorCalisma: at802Data.motorCalisma,
        konum: formData.konum,
        durum: formData.durum,
        durumAyrintisi: effectiveDurumAyrintisi,
        aciklama: cleanDescription(formData.aciklama),
        intraDayStartTime: formData.intraDayStartTime,
        intraDayEndTime: formData.intraDayEndTime,
        islemTarihi: formData.islemTarihi
      };

      if (isPastDate) {
        // Geçmiş tarihli seçildiğinde tüm hava araçlarında gövde saati sadece değiştirebilirler
        finalData = { acTT: at802Data.acTT, islemTarihi: formData.islemTarihi };
      } else {
        // Boş alanları temizle (Sadece güncel tarih için)
        Object.keys(finalData).forEach(key => {
          // Açıklama alanı boş olsa bile gönderilmelidir ki silinebilsin
          if (key !== 'aciklama' && (finalData[key] === '' || finalData[key] === null || finalData[key] === undefined)) {
            delete finalData[key];
          }
        });
      }
    } else {
      if (isPastDate) {
        // Geçmiş tarihli seçildiğinde tüm hava araçlarında gövde saati sadece değiştirebilirler
        finalData = { govdeUcusSaati: formData.govdeUcusSaati, islemTarihi: formData.islemTarihi };
        
        const decimalTypes = ['Bell-429', 'B-360', 'C-650'];
        if (decimalTypes.includes(selectedAircraft.tip) && finalData.govdeUcusSaati) {
          const parsedHours = parseSingleCellToHour(finalData.govdeUcusSaati, selectedAircraft.tip);
          if (parsedHours !== null) {
            finalData.govdeUcusSaati = parsedHours;
          }
        }
      } else {
        finalData = { ...formData, durumAyrintisi: effectiveDurumAyrintisi, aciklama: cleanDescription(formData.aciklama) };
        
        // Tarih Formatlama (DD.MM.YYYY veya T-70 için GG-AA-YY)
        if (finalData.bakimTakvimTarih) {
          if (selectedAircraft.tip === 'T-70') {
            finalData.bakimTakvimTarih = formatT70DateForSheet(finalData.bakimTakvimTarih);
          } else {
            finalData.bakimTakvimTarih = formatDateForSheet(finalData.bakimTakvimTarih);
          }
        }
        if (finalData.bakimTakvim) {
          if (selectedAircraft.tip === 'T-70') {
            finalData.bakimTakvim = formatT70DateForSheet(finalData.bakimTakvim);
          } else {
            finalData.bakimTakvim = formatDateForSheet(finalData.bakimTakvim);
          }
        }

        // B-360 ve C-650 için boş verilerin gönderilmesini engelle
        const decimalTypes = ['Bell-429', 'B-360', 'C-650'];
        if (decimalTypes.includes(selectedAircraft.tip)) {
          Object.keys(finalData).forEach(key => {
            // Açıklama alanı boş olsa bile gönderilmelidir ki silinebilsin
            if (key !== 'aciklama' && (finalData[key] === '' || finalData[key] === null || finalData[key] === undefined)) {
              delete finalData[key];
            }
          });
          
          if (finalData.govdeUcusSaati) {
            const parsedHours = parseSingleCellToHour(finalData.govdeUcusSaati, selectedAircraft.tip);
            if (parsedHours !== null) {
              // Send as number to prevent rounding issues during parsing on the server (Apps Script)
              finalData.govdeUcusSaati = parsedHours;
            }
          }
          
          if (finalData.faydaliSaat) {
            const parsedFaydali = parseSingleCellToHour(finalData.faydaliSaat, selectedAircraft.tip);
            if (parsedFaydali !== null) {
              finalData.faydaliSaat = parsedFaydali;
            }
          }
          
          // Bell-429 specific other decimal fields
          if (selectedAircraft.tip === 'Bell-429') {
            const maintenanceFields = ['bakim50H', 'bakim100H', 'bakim200H', 'bakim400H', 'bakim800H'];
            maintenanceFields.forEach(field => {
              if (finalData[field]) {
                const parsed = parseSingleCellToHour(finalData[field], selectedAircraft.tip);
                if (parsed !== null) {
                  finalData[field] = parsed;
                }
              }
            });
          }
        }
      }
    }

    try {
      // 1. GÜN İÇİ FAALİYET KAYDI (Hem güncel hem geçmiş tarih için geçerli)
      if (onSaveIntraDay && (formData.intraDayStartTime || formData.intraDayEndTime)) {
        const statusToAnalyze = { 
          durum: formData.durum, 
          durumAyrintisi: effectiveDurumAyrintisi, 
          aciklama: formData.aciklama 
        };
        
        const analysis = analyzeStatus(statusToAnalyze);
        
        const intraDaySaved = await onSaveIntraDay({
          kuyrukNo: selectedAircraft.kuyrukNo,
          tip: selectedAircraft.tip || '',
          startTime: formData.intraDayStartTime,
          endTime: formData.intraDayEndTime,
          status: analysis.code,
          description: cleanDescription(formData.aciklama),
          date: formData.islemTarihi
        });

        if (!intraDaySaved) {
          setMessage({ type: 'error', text: 'Gün içi faaliyet kaydı başarısız oldu.' });
          setIsSubmitting(false);
          return;
        }
      }

      // Date formatting for Google Sheets Apps Script (dd.MM.yyyy)
      const dateParts = formData.islemTarihi.split('-');
      const formattedDate = `${dateParts[2]}.${dateParts[1]}.${dateParts[0]}`;

      // 2. ANA DOSYA GÜNCELLEME (HER ZAMAN)
      // Kullanıcı isteği: İşlem tarihi ne olursa olsun ilgili hava aracının dosyasında güncelleme yapılır.
      const statusToAnalyze = {
        durum: formData.durum,
        durumAyrintisi: effectiveDurumAyrintisi,
        aciklama: formData.aciklama
      };
      const analysis = analyzeStatus(statusToAnalyze);

      let mainUpdateResult = { success: true, message: '' };
      const uRes = await updateAircraftData(
        targetScriptUrl,
        targetSheetId,
        selectedAircraft.kuyrukNo,
        { 
          ...finalData, 
          assignedCode: analysis.code // Send assignedCode to prevent auto-reanalysis on server
        },
        selectedAircraft.mapping,
        selectedAircraft.sheetName,
        selectedAircraft.tip
      );
      mainUpdateResult = { success: uRes.success, message: uRes.message };

      if (!mainUpdateResult.success) {
        setMessage({ type: 'error', text: mainUpdateResult.message || 'Hava aracı dosyası güncellenirken hata oluştu.' });
        setIsSubmitting(false);
        return;
      }

      // 3. LOG GÜNCELLEME (TARİHE GÖRE DEĞİŞİR)
      if (isPastDate) {
        // GEÇMİŞ TARİH: Envanter Log'da ilgili tarih bulunur ve veriler güncellenir.
        const pastHours = finalData.govdeUcusSaati || finalData.acTT || '';
        const pastLogResult = await updatePastEnvanterLog(
          LOG_SCRIPT_URL,
          MAIL_LOG_SHEET_ID,
          selectedAircraft.kuyrukNo,
          formattedDate,
          pastHours,
          selectedAircraft.tip,
          formData.konum,
          formData.durum,
          effectiveDurumAyrintisi,
          formData.aciklama,
          bakimTuruStr
        );

          if (pastLogResult.success) {
            setMessage({ type: 'success', text: 'Geçmiş gün verisi merkezi envanter logunda başarıyla düzeltildi.' });
            if (onUpdateLocalState) {
              onUpdateLocalState(
                selectedAircraft.kuyrukNo,
                formData.islemTarihi,
                {
                  govdeUcusSaati: pastHours,
                  faydaliSaat: formData.faydaliSaat,
                  konum: formData.konum,
                  durum: formData.durum,
                  durumAyrintisi: effectiveDurumAyrintisi,
                  bakimTuru: bakimTuruStr,
                  aciklama: formData.aciklama
                },
                true
              );
            }
          } else {
            setMessage({ type: 'warning', text: 'Geçmiş gün verisi güncellenemedi: ' + pastLogResult.message });
          }
      } else {
        // GÜNCEL TARİH (BUGÜN): Hızlı ve gecikmesiz merkezi loglama
        try {
          const updatedAcGovdeSaat = finalData.govdeUcusSaati || finalData.acTT || formData.govdeUcusSaati || selectedAircraft.govdeUcusSaati || 0;
          const updatedAcFaydaliSaat = finalData.faydaliSaat || formData.faydaliSaat || selectedAircraft.faydaliSaat || 0;

          // Log flight hours with decimal support for specific types
          const getFormattedHourForLog = (val: any) => {
            if (!val && val !== 0 && val !== '0') return null;
            const decimalTypes = ['Bell-429', 'B-360', 'C-650'];
            if (decimalTypes.includes(selectedAircraft.tip)) {
              const parsed = parseSingleCellToHour(val, selectedAircraft.tip);
              return parsed !== null ? parsed : val;
            }
            // For T-70 and AT-802, use HH:mm format in the log
            const parsed = parseSingleCellToHour(val, selectedAircraft.tip);
            if (parsed !== null) {
              const h = Math.floor(Math.abs(parsed));
              const m = Math.round((Math.abs(parsed) - h) * 60);
              return `${parsed < 0 ? '-' : ''}${h}:${m.toString().padStart(2, '0')}`;
            }
            return val;
          };

          const logGovdeSaat = getFormattedHourForLog(updatedAcGovdeSaat);
          const logFaydaliSaat = getFormattedHourForLog(updatedAcFaydaliSaat);

          // Merkezi loglama arka planda asenkron çalışır, Step 2 güncelleme butonunu 25 saniye dondurmaz
          const logTask = proxyFetch(LOG_SCRIPT_URL, {
            action: 'logSingleAircraftActivity',
            data: {
              date: formattedDate,
              kuyrukNo: selectedAircraft.kuyrukNo,
              tip: selectedAircraft.tip,
              govdeUcusSaati: logGovdeSaat,
              faydaliSaat: logFaydaliSaat,
              konum: formData.konum,
              durum: formData.durum,
              durumAyrintisi: effectiveDurumAyrintisi,
              bakimTuru: bakimTuruStr,
              aciklama: formData.aciklama,
              analizKodu: analysis.code
            }
          }).then(() => {
            console.log("Merkezi log başarıyla kaydedildi.");
          }).catch((logError) => {
            console.error("Merkezi log güncellenirken hata oluştu:", logError);
          });

          // AT-802 için beklemeden doğrudan Step 3'e geç; diğer tipler için en fazla 2 sn bekle
          if (selectedAircraft.tip !== 'AT-802') {
            await Promise.race([logTask, new Promise((res) => setTimeout(res, 2000))]);
          }

          setMessage({ type: 'success', text: 'Veriler ve merkezi log başarıyla güncellendi.' });
        } catch (logError) {
          console.error("Log işlem hatası:", logError);
          setMessage({ type: 'warning', text: 'Hava aracı güncellendi.' });
        }
        
        if (onUpdateLocalState) {
          onUpdateLocalState(
            selectedAircraft.kuyrukNo,
            formData.islemTarihi,
            {
              govdeUcusSaati: finalData.govdeUcusSaati || finalData.acTT || selectedAircraft.govdeUcusSaati || '',
              faydaliSaat: formData.faydaliSaat,
              konum: formData.konum,
              durum: formData.durum,
              durumAyrintisi: effectiveDurumAyrintisi,
              bakimTuru: bakimTuruStr,
              aciklama: formData.aciklama,
              assignedCode: analysis.code,
              bakim50H: formData.bakim50H,
              bakimTakvim: formData.bakimTakvim,
              bakim40H: formData.bakim40H,
              bakim120H: formData.bakim120H,
              bakim480H: formData.bakim480H,
              bakimTakvimTarih: formData.bakimTakvimTarih,
              bakim200H: formData.bakim200H,
              ...(selectedAircraft.tip === 'AT-802' ? {
                acTT: at802Data.acTT,
                landings: at802Data.landings,
                engineStarts: at802Data.starts,
                engineFlights: at802Data.flights
              } : {})
            },
            false
          );
        }
      }

      // Clear draft on success
      safeStorage.removeItem(`draft_${selectedAircraft.kuyrukNo}_${formData.islemTarihi}`);
      
      if (selectedAircraft.tip === 'AT-802') {
        setDailyDataSavedForAt802(true);
        setShowBakimTakipModal(true);
      } else {
        setIsUpdateCompleted(true);
      }

    } catch (error) {
      setMessage({ type: 'error', text: 'Bağlantı hatası oluştu.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBell429 = selectedAircraft?.tip === 'Bell-429';
  const isT70 = selectedAircraft?.tip === 'T-70';
  const isB360OrC650 = selectedAircraft?.tip === 'B-360' || selectedAircraft?.tip === 'C-650';

  const todayObj = new Date();
  const todayStr = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}-${String(todayObj.getDate()).padStart(2, '0')}`;
  const isPastDate = formData.islemTarihi !== todayStr && formData.islemTarihi < todayStr;
  const disabledClass = isPastDate ? " opacity-50 cursor-not-allowed" : "";

  const initializationRef = React.useRef<string>('');

  useEffect(() => {
    if (!selectedKuyruk) {
      initializationRef.current = '';
      return;
    }
    if (!selectedAircraft || selectedAircraft.kuyrukNo !== selectedKuyruk) return;
    
    // Create a unique key for the current selection: Kuyruk No + Selected Date
    const currentInitKey = `${selectedKuyruk}_${formData.islemTarihi}`;
    
    // If we already initialized for this specific aircraft and date, do NOT reset the form
    if (initializationRef.current === currentInitKey) return;
    
    if (isPastDate) {
        if (!envanterLog || envanterLog.length === 0) return;
        
        const normalizeDate = (dStr: string) => {
          if (!dStr) return '';
          const s = String(dStr).trim();
          if (/^\d{2}\.\d{2}\.\d{4}$/.test(s)) {
            const p = s.split('.');
            return `${p[2]}-${p[1]}-${p[0]}`;
          }
          return s;
        };
        
        // Use normalized date comparison (yyyy-MM-dd)
        const searchDate = formData.islemTarihi;
        const searchKuyruk = (selectedKuyruk || "").trim().toUpperCase();
        
        // Öncelikle seçili tarihteki kaydı bul
        let logEntry = envanterLog.find(log => {
          const logKuyruk = String(log.kuyrukNo || "").trim().toUpperCase();
          const logTarih = normalizeDate(String(log.tarih || ""));
          return logKuyruk === searchKuyruk && logTarih === searchDate;
        });

        // Eğer o tarihte kayıt yoksa, O TARİHTEN ÖNCEKİ en güncel kaydı bul
        if (!logEntry) {
          const pastLogs = envanterLog
            .filter(log => {
               const logKuyruk = String(log.kuyrukNo || "").trim().toUpperCase();
               const logTarih = normalizeDate(String(log.tarih || ""));
               return logKuyruk === searchKuyruk && logTarih < searchDate;
            })
            .sort((a, b) => {
               const tA = normalizeDate(String(a.tarih || ""));
               const tB = normalizeDate(String(b.tarih || ""));
               return tB.localeCompare(tA);
            });
          
          if (pastLogs.length > 0) {
            logEntry = pastLogs[0];
          }
        }
        
        // Populate form using logEntry if found, otherwise use selectedAircraft as fallback
        const hours = logEntry?.govdeUcusSaati 
          ? formatGovdeHour(logEntry.govdeUcusSaati, selectedAircraft.tip) 
          : (selectedAircraft.govdeUcusSaati ? formatGovdeHour(selectedAircraft.govdeUcusSaati, selectedAircraft.tip) : '');

        const parsedBakim = parseExistingBakimTuru(logEntry?.durumAyrintisi, logEntry?.bakimTuru, selectedAircraft.tip);
        setSelectedBakimTurleri(parsedBakim.selected);
        setDigerBakimTuruText(parsedBakim.digerText);

        setFormData(prev => ({
          ...prev,
          govdeUcusSaati: hours,
          faydaliSaat: logEntry?.faydaliSaat ? String(logEntry.faydaliSaat).replace('.', ',') : '',
          konum: logEntry?.konum || '',
          durum: logEntry?.durum || '',
          durumAyrintisi: parsedBakim.durumAyrintisiValue,
          aciklama: logEntry?.aciklama || ''
        }));
        
        initializationRef.current = currentInitKey;

        if (selectedAircraft.tip === 'AT-802') {
          setAt802Step(1);
          setAt802Data({
            acTT: hours,
            landings: logEntry?.landings || selectedAircraft.landings || '',
            starts: '',
            flights: '',
            frdsTest: formatForDateInput(selectedAircraft.frdsTestDate),
            motorCalisma: formatForDateInput(selectedAircraft.motorRunDate),
          });
        }
      } else {
        // Bugün veya gelecek tarih ise mevcut uçak verilerini getir
        const hours = selectedAircraft.govdeUcusSaati ? formatGovdeHour(selectedAircraft.govdeUcusSaati, selectedAircraft.tip) : '';
        const parsedBakim = parseExistingBakimTuru(selectedAircraft.durumAyrintisi, (selectedAircraft as any).bakimTuru, selectedAircraft.tip);
        setSelectedBakimTurleri(parsedBakim.selected);
        setDigerBakimTuruText(parsedBakim.digerText);

        setFormData(prev => ({
          ...prev,
          govdeUcusSaati: hours,
          bakim50H: selectedAircraft.bakim50H ? String(selectedAircraft.bakim50H).replace('.', ',') : '',
          bakimTakvim: formatForDateInput(selectedAircraft.bakimTakvim),
          bakim40H: selectedAircraft.bakim40H ? String(selectedAircraft.bakim40H).replace('.', ',') : '',
          bakim120H: selectedAircraft.bakim120H ? String(selectedAircraft.bakim120H).replace('.', ',') : '',
          bakim480H: selectedAircraft.bakim480H ? String(selectedAircraft.bakim480H).replace('.', ',') : '',
          bakimTakvimTarih: selectedAircraft.tip === 'T-70' ? formatT70DateForDisplay(selectedAircraft.bakimTakvimTarih) : formatForDateInput(selectedAircraft.bakimTakvimTarih),
          faydaliSaat: selectedAircraft.faydaliSaat ? String(selectedAircraft.faydaliSaat).replace('.', ',') : '',
          bakim200H: selectedAircraft.bakim200H ? String(selectedAircraft.bakim200H).replace('.', ',') : '',
          landings: selectedAircraft.landings || '',
          konum: selectedAircraft.konum || '',
          durum: selectedAircraft.durum || '',
          durumAyrintisi: parsedBakim.durumAyrintisiValue,
          aciklama: selectedAircraft.aciklama || '',
          intraDayStartTime: selectedAircraft.durumBaslangic && selectedAircraft.durumBaslangic !== '-' ? selectedAircraft.durumBaslangic : '',
          intraDayEndTime: selectedAircraft.durumBitis && selectedAircraft.durumBitis !== '-' ? selectedAircraft.durumBitis : '',
        }));

        initializationRef.current = currentInitKey;

        if (selectedAircraft.tip === 'AT-802') {
          setAt802Step(1);
          setAt802Data({
            acTT: hours,
            landings: selectedAircraft.landings || '',
            starts: selectedAircraft.engineStarts || '',
            flights: selectedAircraft.engineFlights || '',
            frdsTest: formatForDateInput(selectedAircraft.frdsTestDate),
            motorCalisma: formatForDateInput(selectedAircraft.motorRunDate),
          });

          // Fetch the real-time tech log details asynchronously
          setIsLoadingSpecific(true);
          fetchAircraftSpecificData(selectedAircraft.appsScriptUrl || '', selectedAircraft.sheetId || '', selectedAircraft.kuyrukNo)
            .then(res => {
              if (res.success && res.data) {
                setAt802Data(prev => ({
                  ...prev,
                  acTT: res.data.acTT || selectedAircraft.acTT || prev.acTT || '',
                  landings: res.data.landings || selectedAircraft.landings || prev.landings || '',
                  starts: res.data.starts || selectedAircraft.engineStarts || prev.starts || '',
                  flights: res.data.flights || selectedAircraft.engineFlights || prev.flights || '',
                  frdsTest: formatForDateInput(res.data.frdsTest || selectedAircraft.frdsTestDate),
                  motorCalisma: formatForDateInput(res.data.motorCalisma || selectedAircraft.motorRunDate)
                }));
              }
            })
            .catch(() => {})
            .finally(() => setIsLoadingSpecific(false));
        }
      }
  }, [formData.islemTarihi, selectedKuyruk, envanterLog, isPastDate, selectedType, selectedAircraft]);

  // Trigger a fast live fetch of flight hours and log data from Apps Script for the selected fleet
  useEffect(() => {
    if (selectedKuyruk && onTriggerSync) {
      setIsRefreshing(true);
      const targetType = selectedType || selectedAircraft?.tip;
      onTriggerSync(targetType).finally(() => {
        setIsRefreshing(false);
      });
    }
  }, [selectedKuyruk, onTriggerSync, selectedType, selectedAircraft?.tip]);

  return (
    <div className="min-h-screen bg-[#021a0c] p-4 md:p-12">
      <div className="max-w-4xl mx-auto">
        <button 
          onClick={onBack}
          className="flex items-center bg-white/5 border border-white/10 px-6 py-4 rounded-2xl text-emerald-500 font-black text-xs uppercase tracking-widest mb-8 hover:bg-white/10 transition-all"
        >
          <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Geri Dön
        </button>

        <div className="bg-white/5 border border-white/10 rounded-[2rem] md:rounded-[3rem] p-6 md:p-12 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-6 mb-8">
            <h2 className="text-3xl md:text-4xl font-black text-white uppercase tracking-tighter italic">HAVA ARACI GÜNLÜK DURUM GÜNCELLE</h2>
            <div className="flex items-center space-x-2 bg-black/40 border border-white/10 px-4 py-2 rounded-2xl shrink-0">
              {isRefreshing ? (
                <>
                  <div className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                  <span className="text-[10px] font-black uppercase text-amber-400 tracking-wider">CANLI BAĞLANTI...</span>
                </>
              ) : (
                <>
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-[10px] font-black uppercase text-emerald-400 tracking-wider">BAĞLANTI AKTİF</span>
                </>
              )}
            </div>
          </div>
          
          {!selectedType ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {['BELL-429', 'AT-802', 'T-70', 'B-360', 'C-650'].map(type => (
                <button
                  key={type}
                  onClick={() => handleTypeSelect(type === 'BELL-429' ? 'Bell-429' : type)}
                  className="bg-white/5 border-2 border-white/10 hover:border-emerald-500 p-8 rounded-3xl text-white font-black text-xl transition-all"
                >
                  {type}
                </button>
              ))}
            </div>
          ) : !isAuth ? (
            <div className="max-w-md mx-auto">
              <h3 className="text-emerald-500 font-black text-center mb-6 uppercase tracking-widest">{selectedType} GİRİŞ ŞİFRESİ</h3>
              <form onSubmit={handleAuth} className="space-y-6">
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Şifre Giriniz"
                  className="w-full bg-black/40 border-2 border-white/10 rounded-2xl px-6 py-4 text-white text-center font-bold focus:border-emerald-500 outline-none transition-all"
                  autoFocus
                />
                {authError && <p className="text-red-500 text-center font-bold text-xs uppercase">{authError}</p>}
                <div className="flex space-x-4">
                  <button type="button" onClick={() => setSelectedType(null)} className="flex-1 bg-white/5 text-white font-black py-4 rounded-2xl uppercase tracking-widest">GERİ</button>
                  <button type="submit" className="flex-1 bg-emerald-600 text-white font-black py-4 rounded-2xl uppercase tracking-widest">GİRİŞ</button>
                </div>
              </form>
            </div>
          ) : (
            <>
              <div className="mb-8 md:mb-12 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em] mb-4">İŞLEM TARİHİ</label>
                  <input 
                    type="date" 
                    value={formData.islemTarihi}
                    onChange={(e) => {
                      handleInputChange('islemTarihi', e.target.value);
                      initializationRef.current = '';
                    }}
                    className="w-full bg-black/40 border-2 border-white/10 rounded-2xl px-4 md:px-6 py-4 text-white font-bold focus:border-emerald-500 outline-none transition-all"
                  />
                </div>
                <div>
                  <div className="flex justify-between items-center mb-4">
                    <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">{selectedType} HAVA ARACI SEÇİMİ</label>
                    <button onClick={() => { setIsAuth(false); setSelectedType(null); setSelectedKuyruk(''); setSelectedBakimTurleri([]); setDigerBakimTuruText(''); }} className="text-xs font-black text-white/40 hover:text-white uppercase tracking-widest">TİP DEĞİŞTİR</button>
                  </div>
                    <select 
                      value={selectedKuyruk}
                      onChange={(e) => {
                        setSelectedKuyruk(e.target.value);
                        initializationRef.current = '';
                        setDailyDataSavedForAt802(false);
                        setBakimTakipData(null);
                        setBakimTakipInputs({});
                        setSelectedBakimTurleri([]);
                        setDigerBakimTuruText('');
                        setAt802Step(1);
                      }}
                      className="w-full bg-black/40 border-2 border-white/10 rounded-2xl px-4 md:px-6 py-4 text-white font-bold focus:border-emerald-500 outline-none transition-all appearance-none"
                    >
                    <option value="">Kuyruk Numarası Seçiniz...</option>
                    {filteredFleet.map(a => (
                      <option key={a.kuyrukNo} value={a.kuyrukNo}>{a.kuyrukNo} ({a.cagriKodu})</option>
                    ))}
                  </select>
                </div>
              </div>

              {isUpdateCompleted ? (
                <div className="bg-white/5 border border-emerald-500/30 p-8 rounded-3xl text-center flex flex-col items-center justify-center space-y-6 md:space-y-8 animate-in fade-in zoom-in-95 duration-500 my-10 shadow-[0_0_50px_rgba(16,185,129,0.1)]">
                  <div className="w-20 h-20 rounded-full bg-emerald-500/10 border border-emerald-500/35 flex items-center justify-center text-emerald-500 shadow-xl mb-2">
                    <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  
                  <div className="space-y-3">
                    <h3 className="text-3xl font-black text-emerald-400 uppercase tracking-tighter italic">GÜNCELLEME TAMAMLANDI</h3>
                    <p className="text-white/80 font-bold max-w-md mx-auto text-sm leading-relaxed">
                      {selectedAircraft?.kuyrukNo} kuyruk numaralı hava aracına ait veriler ve merkezi uçuş log kayıtları başarıyla güncellendi.
                    </p>
                  </div>

                  <div className="w-full max-w-md flex flex-col gap-4 pt-4">
                    <button
                      onClick={() => selectedAircraft && onSuccess(selectedAircraft.tip)}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black py-5 px-6 rounded-2xl uppercase tracking-[0.2em] shadow-lg transition-all text-xs"
                    >
                      Ana Sayfaya Dön
                    </button>
                    
                    <button
                      onClick={() => {
                        setIsUpdateCompleted(false);
                        setSelectedKuyruk('');
                        setSelectedAircraft(null);
                        setMessage(null);
                        setAt802Step(1);
                      }}
                      className="w-full bg-white/10 hover:bg-white/20 active:scale-[0.98] text-emerald-400 border border-emerald-500/20 font-black py-5 px-6 rounded-2xl uppercase tracking-[0.2em] transition-all text-xs"
                    >
                      Başka Hava Aracı Güncelle
                    </button>
                  </div>
                </div>
              ) : selectedAircraft ? (
                isBell429 ? (
                  <form onSubmit={handleSubmit} className="space-y-8 md:space-y-10">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">GÖVDE UÇUŞ SAATİ</label>
                        <input type="text" placeholder="YENİ (00:00)" value={formData.govdeUcusSaati} onChange={(e) => handleInputChange('govdeUcusSaati', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">SAAT ESASLI BAKIM (50H)</label>
                        <input disabled={isPastDate} type="text" placeholder="YENİ SAAT" value={formData.bakim50H} onChange={(e) => handleInputChange('bakim50H', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                      <div className={`space-y-2 md:col-span-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">TAKVİM ESASLI BAKIM (TARİH)</label>
                        <input disabled={isPastDate} type="date" value={formData.bakimTakvim} onChange={(e) => handleInputChange('bakimTakvim', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                    </div>
                    <div className="h-px bg-white/10 w-full"></div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">HELİKOPTER GÖREV YERİ</label>
                        <input type="text" placeholder="YENİ KONUM" value={formData.konum} onChange={(e) => handleInputChange('konum', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">HELİKOPTER DURUMU</label>
                        <select value={formData.durum} onChange={(e) => { 
                          const val = e.target.value;
                          handleInputChange('durum', val); 
                          const now = new Date();
                          const timeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
                          if (val === Status.FAAL || val === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) {
                            if (val === Status.FAAL) {
                              handleInputChange('durumAyrintisi', '-');
                            }
                            if (!formData.intraDayEndTime) {
                              handleInputChange('intraDayEndTime', timeStr);
                            }
                          } else if (val === Status.GAYRI_FAAL) {
                            if (!formData.intraDayStartTime) {
                              handleInputChange('intraDayStartTime', timeStr);
                            }
                          }
                        }} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all">
                          <option value={Status.FAAL}>{Status.FAAL}</option>
                          <option value={Status.GAYRI_FAAL}>{Status.GAYRI_FAAL}</option>
                          <option value={Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}>{Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}</option>
                        </select>
                      </div>
                      {formData.durum === Status.GAYRI_FAAL && (
                        <>
                          <div className="space-y-2 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">GAYRI FAAL BAŞLANGIÇ SAATİ</label>
                            <input type="time" value={formData.intraDayStartTime} onChange={(e) => handleInputChange('intraDayStartTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayStartTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">G.FAAL SEBEBİ / DURUM AYRINTISI</label>
                            <select value={formData.durumAyrintisi} onChange={(e) => handleInputChange('durumAyrintisi', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all">
                              <option value="-">- (Seçiniz)</option>
                              <option value="BAKIM">BAKIM</option>
                              <option value="BAKIM BEKLER">BAKIM BEKLER</option>
                              <option value="KABUL MUAYENESİ">KABUL MUAYENESİ</option>
                              <option value="ARIZA">ARIZA</option>
                              <option value="PARÇA BEKLER">PARÇA BEKLER</option>
                              <option value="ÖZEL ALET BEKLER">ÖZEL ALET BEKLER</option>
                              <option value="KAZA KIRIM">KAZA KIRIM</option>
                              <option value="OLMADIĞI GÜNLER">OLMADIĞI GÜNLER</option>
                              <option value="TECRÜBE BEKLER">TECRÜBE BEKLER</option>
                              <option value="TEKNİK BÜLTEN UYGULAMASI">TEKNİK BÜLTEN UYGULAMASI</option>
                              <option value="KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)">KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)</option>
                            </select>
                          </div>
                          {formData.durumAyrintisi === 'BAKIM' && renderBakimTuruSelector(selectedAircraft?.tip)}
                        </>
                      )}
                      {(formData.durum === Status.FAAL || formData.durum === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) && (
                        <div className="space-y-2 md:col-span-2">
                          <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">FAAL BAŞLANGIÇ SAATİ</label>
                          <input type="time" value={formData.intraDayEndTime} onChange={(e) => handleInputChange('intraDayEndTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayEndTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                        </div>
                      )}
                      <div className="space-y-2 md:col-span-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">AÇIKLAMA</label>
                        <textarea rows={4} value={formData.aciklama} onChange={(e) => handleInputChange('aciklama', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-2xl px-4 md:px-6 py-4 font-bold focus:border-emerald-500 outline-none transition-all resize-none"></textarea>
                      </div>
                    </div>
                    {message && (
                      <div className={`p-4 md:p-6 rounded-2xl font-bold text-sm ${message.type === 'success' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                        {message.text}
                      </div>
                    )}
                    <button type="submit" disabled={isSubmitting} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-white font-black py-5 md:py-6 rounded-2xl md:rounded-3xl uppercase tracking-[0.5em] shadow-2xl transition-all flex items-center justify-center">
                      {isSubmitting ? <div className="w-6 h-6 border-4 border-white border-t-transparent rounded-full animate-spin"></div> : "GÜNCELLE"}
                    </button>
                  </form>
                ) : isT70 ? (
                  <form onSubmit={handleSubmit} className="space-y-8 md:space-y-10">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">GÖVDE UÇUŞ SAATİ</label>
                        <input type="text" placeholder="YENİ (00:00)" value={formData.govdeUcusSaati} onChange={(e) => handleInputChange('govdeUcusSaati', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">SAAT ESASLI BAKIM (40 SAAT)</label>
                        <input disabled={isPastDate} type="text" placeholder="YENİ SAAT" value={formData.bakim40H} onChange={(e) => handleInputChange('bakim40H', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">SAAT ESASLI BAKIM (120 SAAT)</label>
                        <input disabled={isPastDate} type="text" placeholder="YENİ SAAT" value={formData.bakim120H} onChange={(e) => handleInputChange('bakim120H', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">SAAT ESASLI BAKIM (480 SAAT)</label>
                        <input disabled={isPastDate} type="text" placeholder="YENİ SAAT" value={formData.bakim480H} onChange={(e) => handleInputChange('bakim480H', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">TAKVİM ESASLI BAKIM ZAMANI (TARİH)</label>
                        <input disabled={isPastDate} type="text" placeholder="GG.AA.YYYY" value={formData.bakimTakvimTarih} onChange={(e) => handleInputChange('bakimTakvimTarih', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                    </div>
                    <div className="h-px bg-white/10 w-full"></div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">KONUM</label>
                        <input type="text" placeholder="YENİ KONUM" value={formData.konum} onChange={(e) => handleInputChange('konum', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">DURUMU</label>
                        <select value={formData.durum} onChange={(e) => { 
                          const val = e.target.value;
                          handleInputChange('durum', val); 
                          const now = new Date();
                          const timeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
                          if (val === Status.FAAL || val === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) {
                            if (val === Status.FAAL) {
                              handleInputChange('durumAyrintisi', '-');
                            }
                            if (!formData.intraDayEndTime) {
                              handleInputChange('intraDayEndTime', timeStr);
                            }
                          } else if (val === Status.GAYRI_FAAL) {
                            if (!formData.intraDayStartTime) {
                              handleInputChange('intraDayStartTime', timeStr);
                            }
                          }
                        }} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all">
                          <option value={Status.FAAL}>{Status.FAAL}</option>
                          <option value={Status.GAYRI_FAAL}>{Status.GAYRI_FAAL}</option>
                          <option value={Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}>{Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}</option>
                        </select>
                      </div>
                      {formData.durum === Status.GAYRI_FAAL && (
                        <>
                          <div className="space-y-2 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">GAYRI FAAL BAŞLANGIÇ SAATİ</label>
                            <input type="time" value={formData.intraDayStartTime} onChange={(e) => handleInputChange('intraDayStartTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayStartTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">G.FAAL SEBEBİ / DURUM AYRINTISI</label>
                            <select value={formData.durumAyrintisi} onChange={(e) => handleInputChange('durumAyrintisi', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all">
                              <option value="-">- (Seçiniz)</option>
                              <option value="BAKIM">BAKIM</option>
                              <option value="BAKIM BEKLER">BAKIM BEKLER</option>
                              <option value="KABUL MUAYENESİ">KABUL MUAYENESİ</option>
                              <option value="ARIZA">ARIZA</option>
                              <option value="PARÇA BEKLER">PARÇA BEKLER</option>
                              <option value="ÖZEL ALET BEKLER">ÖZEL ALET BEKLER</option>
                              <option value="KAZA KIRIM">KAZA KIRIM</option>
                              <option value="OLMADIĞI GÜNLER">OLMADIĞI GÜNLER</option>
                              <option value="TECRÜBE BEKLER">TECRÜBE BEKLER</option>
                              <option value="TEKNİK BÜLTEN UYGULAMASI">TEKNİK BÜLTEN UYGULAMASI</option>
                              <option value="KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)">KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)</option>
                            </select>
                          </div>
                          {formData.durumAyrintisi === 'BAKIM' && renderBakimTuruSelector(selectedAircraft?.tip)}
                        </>
                      )}
                      {(formData.durum === Status.FAAL || formData.durum === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) && (
                        <div className="space-y-2 md:col-span-2">
                          <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">FAAL BAŞLANGIÇ SAATİ</label>
                          <input type="time" value={formData.intraDayEndTime} onChange={(e) => handleInputChange('intraDayEndTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayEndTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                        </div>
                      )}
                      <div className="space-y-2 md:col-span-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">AÇIKLAMA</label>
                        <textarea rows={4} value={formData.aciklama} onChange={(e) => handleInputChange('aciklama', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-2xl px-4 md:px-6 py-4 font-bold focus:border-emerald-500 outline-none transition-all resize-none"></textarea>
                      </div>
                    </div>
                    {message && (
                      <div className={`p-4 md:p-6 rounded-2xl font-bold text-sm ${message.type === 'success' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                        {message.text}
                      </div>
                    )}
                    <button type="submit" disabled={isSubmitting} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-white font-black py-5 md:py-6 rounded-2xl md:rounded-3xl uppercase tracking-[0.5em] shadow-2xl transition-all flex items-center justify-center">
                      {isSubmitting ? <div className="w-6 h-6 border-4 border-white border-t-transparent rounded-full animate-spin"></div> : "GÜNCELLE"}
                    </button>
                  </form>
                ) : isB360OrC650 ? (
                  <form onSubmit={handleSubmit} className="space-y-8 md:space-y-10">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">GÖVDE UÇUŞ SAATİ</label>
                        <input type="text" placeholder="YENİ (00:00)" value={formData.govdeUcusSaati} onChange={(e) => handleInputChange('govdeUcusSaati', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">LANDING</label>
                        <input disabled={isPastDate} type="text" placeholder="YENİ DEĞER" value={formData.landings} onChange={(e) => handleInputChange('landings', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">SAAT ESASLI BAKIM ZAMANI (200 SAAT)</label>
                        <input disabled={isPastDate} type="text" placeholder="YENİ SAAT" value={formData.bakim200H} onChange={(e) => handleInputChange('bakim200H', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                      <div className={`space-y-2${disabledClass}`}>
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">TAKVİM ESASLI BAKIM TARİHİ</label>
                        <input disabled={isPastDate} type="date" value={formData.bakimTakvimTarih} onChange={(e) => handleInputChange('bakimTakvimTarih', e.target.value)} className={`w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all${disabledClass}`} />
                      </div>
                    </div>
                    <div className="h-px bg-white/10 w-full"></div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">KONUM</label>
                        <input type="text" placeholder="YENİ KONUM" value={formData.konum} onChange={(e) => handleInputChange('konum', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">DURUMU</label>
                        <select value={formData.durum} onChange={(e) => { 
                          const val = e.target.value;
                          handleInputChange('durum', val); 
                          const now = new Date();
                          const timeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
                          if (val === Status.FAAL || val === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) {
                            if (val === Status.FAAL) {
                              handleInputChange('durumAyrintisi', '-');
                            }
                            if (!formData.intraDayEndTime) {
                              handleInputChange('intraDayEndTime', timeStr);
                            }
                          } else if (val === Status.GAYRI_FAAL) {
                            if (!formData.intraDayStartTime) {
                              handleInputChange('intraDayStartTime', timeStr);
                            }
                          }
                        }} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all">
                          <option value={Status.FAAL}>{Status.FAAL}</option>
                          <option value={Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}>{Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}</option>
                          <option value={Status.GAYRI_FAAL}>{Status.GAYRI_FAAL}</option>
                        </select>
                      </div>
                      {formData.durum === Status.GAYRI_FAAL && (
                        <>
                          <div className="space-y-2 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">
                              GAYRI FAAL BAŞLANGIÇ SAATİ {selectedAircraft?.durum !== Status.GAYRI_FAAL && <span className="text-red-500 font-bold tracking-normal text-xs ml-1">(ZORUNLU)</span>}
                            </label>
                            <input type="time" value={formData.intraDayStartTime} onChange={(e) => handleInputChange('intraDayStartTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayStartTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">G.FAAL SEBEBİ / DURUM AYRINTISI</label>
                            <select
                              value={formData.durumAyrintisi}
                              onChange={(e) => handleInputChange('durumAyrintisi', e.target.value)}
                              className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all"
                            >
                              <option value="">LÜTFEN SEÇİNİZ...</option>
                              <option value="BAKIM">BAKIM</option>
                              <option value="BAKIM BEKLER">BAKIM BEKLER</option>
                              <option value="KABUL MUAYENESİ">KABUL MUAYENESİ</option>
                              <option value="ARIZA">ARIZA</option>
                              <option value="PARÇA BEKLER">PARÇA BEKLER</option>
                              <option value="ÖZEL ALET BEKLER">ÖZEL ALET BEKLER</option>
                              <option value="KAZA KIRIM">KAZA KIRIM</option>
                              <option value="OLMADIĞI GÜNLER">OLMADIĞI GÜNLER</option>
                              <option value="TECRÜBE BEKLER">TECRÜBE BEKLER</option>
                              <option value="TEKNİK BÜLTEN UYGULAMASI">TEKNİK BÜLTEN UYGULAMASI</option>
                              <option value="KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)">KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)</option>
                              {formData.durumAyrintisi && !["BAKIM","BAKIM BEKLER","KABUL MUAYENESİ","ARIZA","PARÇA BEKLER","ÖZEL ALET BEKLER","KAZA KIRIM","OLMADIĞI GÜNLER","TECRÜBE BEKLER","TEKNİK BÜLTEN UYGULAMASI","KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)","-",""].includes(formData.durumAyrintisi) && (
                                <option value={formData.durumAyrintisi}>{formData.durumAyrintisi}</option>
                              )}
                            </select>
                          </div>
                          {formData.durumAyrintisi === 'BAKIM' && renderBakimTuruSelector(selectedAircraft?.tip)}
                        </>
                      )}
                      {(formData.durum === Status.FAAL || formData.durum === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) && (
                        <div className="space-y-2 md:col-span-2">
                          <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">
                            FAAL BAŞLANGIÇ SAATİ {selectedAircraft?.durum === Status.GAYRI_FAAL && <span className="text-red-500 font-bold tracking-normal text-xs ml-1">(ZORUNLU)</span>}
                          </label>
                          <input type="time" value={formData.intraDayEndTime} onChange={(e) => handleInputChange('intraDayEndTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayEndTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                        </div>
                      )}
                      <div className="space-y-2 md:col-span-2">
                        <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">AÇIKLAMA</label>
                        <textarea rows={4} value={formData.aciklama} onChange={(e) => handleInputChange('aciklama', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-2xl px-4 md:px-6 py-4 font-bold focus:border-emerald-500 outline-none transition-all resize-none"></textarea>
                      </div>
                    </div>
                    {message && (
                      <div className={`p-4 md:p-6 rounded-2xl font-bold text-sm ${message.type === 'success' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                        {message.text}
                      </div>
                    )}
                    <button type="submit" disabled={isSubmitting} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-white font-black py-5 md:py-6 rounded-2xl md:rounded-3xl uppercase tracking-[0.5em] shadow-2xl transition-all flex items-center justify-center">
                      {isSubmitting ? <div className="w-6 h-6 border-4 border-white border-t-transparent rounded-full animate-spin"></div> : "GÜNCELLE"}
                    </button>
                  </form>
                ) : selectedAircraft.tip === 'AT-802' ? (
                  <form onSubmit={handleSubmit} className="space-y-8 md:space-y-10">
                    {/* ADIM NAVİGASYON BAŞLIĞI */}
                    <div className="flex items-center space-x-2 sm:space-x-3 mb-6 bg-black/40 p-2 rounded-2xl border border-white/10 overflow-x-auto custom-scrollbar">
                      <button
                        type="button"
                        onClick={() => setAt802Step(1)}
                        className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs font-black tracking-wider transition-all flex items-center justify-center space-x-2 ${at802Step === 1 ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40' : 'bg-white/5 text-gray-400 hover:text-white hover:bg-white/10'}`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">1</span>
                        <span>TEKNİK VERİLER</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAt802Step(2)}
                        className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs font-black tracking-wider transition-all flex items-center justify-center space-x-2 ${at802Step === 2 ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40' : 'bg-white/5 text-gray-400 hover:text-white hover:bg-white/10'}`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">2</span>
                        <span>GÜNLÜK DURUM</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!dailyDataSavedForAt802) {
                            setMessage({
                              type: 'warning',
                              text: 'Adım 3\'e geçebilmek için lütfen önce Adım 2\'deki "GÜNCELLE" butonuna basarak güncel verileri kaydediniz.'
                            });
                            return;
                          }
                          setAt802Step(3);
                          if (selectedAircraft && !bakimTakipData) {
                            loadBakimTakip(selectedAircraft.kuyrukNo);
                          }
                        }}
                        className={`flex-1 min-w-[160px] py-2.5 px-3 rounded-xl text-xs font-black tracking-wider transition-all flex items-center justify-center space-x-2 ${
                          at802Step === 3 
                            ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40' 
                            : dailyDataSavedForAt802 
                              ? 'bg-white/5 text-gray-400 hover:text-white hover:bg-white/10' 
                              : 'bg-white/5 text-gray-500 opacity-60 cursor-not-allowed'
                        }`}
                        title={dailyDataSavedForAt802 ? "Bakım Takip Verileri" : "Önce Adım 2'deki Güncelle butonuna basınız"}
                      >
                        <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">3</span>
                        <span>BAKIM TAKİP VERİLERİ</span>
                        {!dailyDataSavedForAt802 && (
                          <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded ml-1 font-bold">Kayıt Sonrası</span>
                        )}
                      </button>
                    </div>

                    {at802Step === 1 && (
                      <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                        <h3 className="text-xl font-black text-emerald-500 uppercase tracking-widest mb-6">ADIM 1: TEKNİK VERİLER ({selectedAircraft.kuyrukNo} GENEL)</h3>
                        {isLoadingSpecific ? (
                          <div className="flex justify-center py-12">
                            <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-6 md:gap-8">
                            <div className="space-y-6 bg-white/5 p-6 rounded-2xl border border-white/10">
                              <h4 className="text-white font-black tracking-widest border-b border-white/10 pb-2">TEKNİK VERİLER</h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">AC TT</label>
                                  <input type="text" placeholder="Gövde Saati" value={at802Data.acTT} onChange={e => setAt802Data({...at802Data, acTT: e.target.value})} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                                </div>
                                <div className={`space-y-2${disabledClass}`}>
                                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">ENGINE STARTS</label>
                                  <input disabled={isPastDate} type="text" value={at802Data.starts} onChange={e => setAt802Data({...at802Data, starts: e.target.value})} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                                </div>
                                <div className={`space-y-2${disabledClass}`}>
                                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">LANDINGS</label>
                                  <input disabled={isPastDate} type="text" value={at802Data.landings} onChange={e => setAt802Data({...at802Data, landings: e.target.value})} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                                </div>
                                <div className={`space-y-2${disabledClass}`}>
                                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">ENGINE FLIGHTS</label>
                                  <input disabled={isPastDate} type="text" value={at802Data.flights} onChange={e => setAt802Data({...at802Data, flights: e.target.value})} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                                </div>
                              </div>
                            </div>

                            <div className={`space-y-6 bg-white/5 p-6 rounded-2xl border border-white/10${disabledClass}`}>
                              <h4 className="text-white font-black tracking-widest border-b border-white/10 pb-2">TEST VE ÇALIŞMALAR</h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">FRDS TEST TARİHİ</label>
                                  <input disabled={isPastDate} type="date" value={at802Data.frdsTest} onChange={e => setAt802Data({...at802Data, frdsTest: e.target.value})} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                                </div>
                                <div className={`space-y-2${disabledClass}`}>
                                  <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">MOTOR ÇALIŞMASI YAPILDIĞI TARİH</label>
                                  <input disabled={isPastDate} type="date" value={at802Data.motorCalisma} onChange={e => setAt802Data({...at802Data, motorCalisma: e.target.value})} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                                  {at802Data.motorCalisma && (
                                    <div className="mt-1 space-y-0.5">
                                      <div className="text-[10px] font-black text-emerald-400 uppercase tracking-widest">BİR SONRAKİ ÇALIŞMA: {getNextDate(at802Data.motorCalisma)}</div>
                                      <div className={`text-[10px] font-black uppercase tracking-widest ${getAT802ColorClass(getRemainingDays(at802Data.motorCalisma))}`}>
                                        KALAN GÜN SAYISI: {getRemainingDays(at802Data.motorCalisma)! < 0 ? `${Math.abs(getRemainingDays(at802Data.motorCalisma)!)} GÜN GEÇTİ` : `${getRemainingDays(at802Data.motorCalisma)} GÜN`}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                        <div className="mt-8 flex justify-end">
                          <button type="button" onClick={() => setAt802Step(2)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-black py-4 px-8 rounded-2xl uppercase tracking-widest shadow-xl transition-all">İLERİ: GÜNLÜK DURUM</button>
                        </div>
                      </div>
                    )}
                    {at802Step === 2 && (
                      <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                        <h3 className="text-xl font-black text-emerald-500 uppercase tracking-widest mb-6">ADIM 2: GÜNLÜK DURUM</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                          <div className="space-y-4">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">HELİKOPTER GÖREV YERİ / KONUM</label>
                            <input type="text" value={formData.konum} onChange={(e) => handleInputChange('konum', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all" />
                          </div>
                          <div className="space-y-4">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">DURUMU</label>
                            <select value={formData.durum} onChange={(e) => { 
                              const val = e.target.value;
                              handleInputChange('durum', val); 
                              const now = new Date();
                              const timeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
                              if (val === Status.FAAL || val === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) {
                                if (val === Status.FAAL) {
                                  handleInputChange('durumAyrintisi', '-');
                                }
                                if (!formData.intraDayEndTime) {
                                  handleInputChange('intraDayEndTime', timeStr);
                                }
                              } else if (val === Status.GAYRI_FAAL) {
                                if (!formData.intraDayStartTime) {
                                  handleInputChange('intraDayStartTime', timeStr);
                                }
                              }
                            }} className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all">
                              <option value={Status.FAAL}>{Status.FAAL}</option>
                              <option value={Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}>{Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ}</option>
                              <option value={Status.GAYRI_FAAL}>{Status.GAYRI_FAAL}</option>
                            </select>
                          </div>
                          {formData.durum === Status.GAYRI_FAAL && (
                            <>
                              <div className="space-y-4 md:col-span-2">
                                <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">
                                  GAYRI FAAL BAŞLANGIÇ SAATİ {selectedAircraft?.durum !== Status.GAYRI_FAAL && <span className="text-red-500 font-bold tracking-normal text-xs ml-1">(ZORUNLU)</span>}
                                </label>
                                <input type="time" value={formData.intraDayStartTime} onChange={(e) => handleInputChange('intraDayStartTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayStartTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                              </div>
                              <div className="space-y-4 md:col-span-2">
                                <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">G.FAAL SEBEBİ / DURUM AYRINTISI</label>
                                <select
                                  value={formData.durumAyrintisi}
                                  onChange={(e) => handleInputChange('durumAyrintisi', e.target.value)}
                                  className="w-full bg-white text-black border-2 border-transparent rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all"
                                >
                                  <option value="">LÜTFEN SEÇİNİZ...</option>
                                  <option value="BAKIM">BAKIM</option>
                                  <option value="BAKIM BEKLER">BAKIM BEKLER</option>
                                  <option value="KABUL MUAYENESİ">KABUL MUAYENESİ</option>
                                  <option value="ARIZA">ARIZA</option>
                                  <option value="PARÇA BEKLER">PARÇA BEKLER</option>
                                  <option value="ÖZEL ALET BEKLER">ÖZEL ALET BEKLER</option>
                                  <option value="KAZA KIRIM">KAZA KIRIM</option>
                                  <option value="OLMADIĞI GÜNLER">OLMADIĞI GÜNLER</option>
                                  <option value="TECRÜBE BEKLER">TECRÜBE BEKLER</option>
                                  <option value="TEKNİK BÜLTEN UYGULAMASI">TEKNİK BÜLTEN UYGULAMASI</option>
                                  <option value="KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)">KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)</option>
                                  {formData.durumAyrintisi && !["BAKIM","BAKIM BEKLER","KABUL MUAYENESİ","ARIZA","PARÇA BEKLER","ÖZEL ALET BEKLER","KAZA KIRIM","OLMADIĞI GÜNLER","TECRÜBE BEKLER","TEKNİK BÜLTEN UYGULAMASI","KARMA GÜN (HEM FAAL HEM GAYRİ FAAL)","-",""].includes(formData.durumAyrintisi) && (
                                    <option value={formData.durumAyrintisi}>{formData.durumAyrintisi}</option>
                                  )}
                                </select>
                              </div>
                              {formData.durumAyrintisi === 'BAKIM' && renderBakimTuruSelector(selectedAircraft?.tip)}
                            </>
                          )}
                          {(formData.durum === Status.FAAL || formData.durum === Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ) && (
                            <div className="space-y-4 md:col-span-2">
                              <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">
                                FAAL BAŞLANGIÇ SAATİ {selectedAircraft?.durum === Status.GAYRI_FAAL && <span className="text-red-500 font-bold tracking-normal text-xs ml-1">(ZORUNLU)</span>}
                              </label>
                              <input type="time" value={formData.intraDayEndTime} onChange={(e) => handleInputChange('intraDayEndTime', e.target.value)} className={`w-full bg-white text-black border-2 ${validationErrors.intraDayEndTime ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'border-transparent'} rounded-xl px-4 py-3 font-bold focus:border-emerald-500 outline-none transition-all`} />
                            </div>
                          )}
                          <div className="space-y-4 md:col-span-2">
                            <label className="block text-emerald-500/60 font-black text-[10px] uppercase tracking-[0.4em]">AÇIKLAMA</label>
                            <textarea rows={4} value={formData.aciklama} onChange={(e) => handleInputChange('aciklama', e.target.value)} className="w-full bg-white text-black border-2 border-transparent rounded-2xl px-4 md:px-6 py-4 font-bold focus:border-emerald-500 outline-none transition-all resize-none"></textarea>
                          </div>
                        </div>
                        {message && (
                          <div className={`mt-8 p-4 md:p-6 rounded-2xl font-bold text-sm ${message.type === 'success' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                            {message.text}
                          </div>
                        )}
                        <div className="mt-8 flex space-x-4">
                          <button type="button" onClick={() => setAt802Step(1)} className="bg-white/10 hover:bg-white/20 text-white font-black py-4 px-8 rounded-2xl uppercase tracking-widest transition-all">GERİ</button>
                          <button type="submit" disabled={isSubmitting} className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-white font-black py-4 rounded-2xl uppercase tracking-[0.5em] shadow-2xl transition-all flex items-center justify-center">
                            {isSubmitting ? <div className="w-6 h-6 border-4 border-white border-t-transparent rounded-full animate-spin"></div> : "GÜNCELLE"}
                          </button>
                        </div>
                      </div>
                    )}

                    {at802Step === 3 && (
                      <div className="animate-in fade-in slide-in-from-right-4 duration-500 space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-black text-[11px] tracking-wider uppercase border border-emerald-500/30">
                                AT-802 ÖZEL MODÜLÜ
                              </span>
                              <span className="text-gray-400 text-xs">Sayfa: {bakimTakipData?.sheetName || `${selectedAircraft.kuyrukNo.replace(/\D/g, '')} Bakım Takip`}</span>
                            </div>
                            <h3 className="text-xl font-black text-emerald-500 uppercase tracking-widest mt-1">
                              ADIM 3: BAKIM TAKİP VERİLERİ ({selectedAircraft.kuyrukNo})
                            </h3>
                            <p className="text-xs text-gray-300 font-medium mt-1">
                              F sütunu seçili şekilde sola yeni bir sütun eklenir, mevcut veriler ve güncellenen değerler formatı korunarak aktarılır.
                            </p>
                          </div>
                          <div className="flex items-center space-x-3">
                            <button
                              type="button"
                              onClick={() => loadBakimTakip(selectedAircraft.kuyrukNo)}
                              disabled={bakimTakipLoading}
                              className="bg-white/10 hover:bg-white/20 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all flex items-center space-x-2 border border-white/10"
                            >
                              {bakimTakipLoading ? (
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                              ) : (
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                              )}
                              <span>Yeniden Oku</span>
                            </button>
                          </div>
                        </div>

                        {bakimTakipLoading ? (
                          <div className="flex flex-col items-center justify-center py-20 bg-white/5 rounded-2xl border border-white/10 space-y-4">
                            <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
                            <p className="text-white/70 text-sm font-bold uppercase tracking-wider">
                              Bakım Takip Sayfası Getiriliyor ({selectedAircraft.kuyrukNo.replace(/\D/g, '')} Bakım Takip)...
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-6">
                            {/* CANLI VERİ HATA / UYARI EKRANI (SAHTE VERİ ASLA GÖSTERİLMEZ) */}
                            {(!bakimTakipData?.rows?.length || bakimTakipData?.error) && (
                              <div className="p-4 bg-red-950/80 border-2 border-red-500 rounded-xl text-red-200 text-xs sm:text-sm font-bold flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
                                <div className="flex items-center space-x-3">
                                  <span className="text-2xl">⚠️</span>
                                  <div>
                                    <p className="font-extrabold text-white uppercase tracking-wider">
                                      Canlı E-Tablo Verisi Alınamadı ({selectedAircraft.kuyrukNo})
                                    </p>
                                    <p className="text-red-300 text-xs mt-0.5">
                                      {bakimTakipData?.error || "Google E-Tablosu ('" + (bakimTakipData?.sheetName || `${selectedAircraft.kuyrukNo.replace(/\D/g, '')} Bakım Takip`) + "') verisine ulaşılamadı. Havacılık bakım ve uçuş güvenliği nedeniyle kesinlikle sahte veya tahmini veri gösterilmemektedir."}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => loadBakimTakip(selectedAircraft.kuyrukNo)}
                                  disabled={bakimTakipLoading}
                                  className="bg-red-600 hover:bg-red-500 text-white font-black px-4 py-2 rounded-lg text-xs uppercase tracking-wider transition-all whitespace-nowrap shadow flex items-center space-x-1"
                                >
                                  <span>Yeniden Oku</span>
                                </button>
                              </div>
                            )}

                            {/* ÜST BAŞLIK ALANI (GÖRSELDEKİ BİREBİR TASARIM - TAM SIĞAN DÜZEN) */}
                            <div className="w-full border-2 border-black bg-white rounded-xl p-2.5 text-black shadow-lg">
                              <div className="grid grid-cols-12 gap-0 border border-gray-400 text-[11px] sm:text-xs w-full">
                                {/* Satır 1 Başlıklar */}
                                <div className="col-span-3 border-r border-b border-gray-400 p-2 font-black text-center bg-gray-100 text-gray-700 uppercase">
                                  Registration:
                                </div>
                                <div className="col-span-6 border-r border-b border-gray-400 p-2 font-black text-center bg-gray-100 text-gray-700 uppercase">
                                  Maintenance Program ref.:
                                </div>
                                <div className="col-span-1 border-r border-b border-gray-400 p-2 font-black text-center bg-gray-100 text-gray-700 uppercase">
                                  Date
                                </div>
                                <div className="col-span-2 border-b border-gray-400 p-2 font-black text-center bg-gray-100 text-gray-700 uppercase">
                                  TSN:
                                </div>

                                {/* Satır 2 Değerler */}
                                <div className="col-span-3 border-r border-gray-400 p-2 font-black text-lg sm:text-2xl text-blue-700 text-center flex items-center justify-center bg-white">
                                  {bakimTakipData?.headerInfo.registration || selectedAircraft.kuyrukNo}
                                </div>
                                <div className="col-span-6 border-r border-gray-400 p-2 text-center text-[10px] sm:text-xs space-y-0.5 bg-white">
                                  <div>
                                    <span className="font-bold text-gray-800">CAMO: </span>
                                    <span className="text-blue-700 font-extrabold">Titan Firefighting</span>
                                    <span className="text-gray-400 mx-1.5">|</span>
                                    <span className="text-blue-700 font-extrabold">CAMO.ES.011</span>
                                  </div>
                                  <div>
                                    <span className="font-bold text-gray-800">Ref: </span>
                                    <span className="text-blue-700 font-black">PMA-AT802-FB</span>
                                  </div>
                                  <div className="text-[10px] text-gray-500 font-medium">
                                    [Ed.03-Rev.00G / 20-03-23]
                                  </div>
                                </div>
                                <div className="col-span-1 border-r border-gray-400 p-1 text-center font-bold text-blue-700 flex items-center justify-center bg-white text-[11px] sm:text-xs">
                                  {bakimTakipData?.headerInfo.date ? formatTSNDateDisplay(bakimTakipData.headerInfo.date) : '-'}
                                </div>
                                <div className="col-span-2 p-1 text-center font-black text-blue-700 flex items-center justify-center bg-white text-base sm:text-lg">
                                  {bakimTakipData?.headerInfo.tsn || bakimTakipData?.headerInfo.t8n || at802Data.acTT || selectedAircraft.govdeUcusSaati || "-"}
                                </div>
                              </div>
                            </div>

                            {/* ANA TABLO (A4:F36 - SAĞA SOLA KAYDIRMASIZ TAM SIĞAN TABLO) */}
                            <div className="w-full border-2 border-black rounded-xl overflow-hidden bg-white shadow-2xl">
                              <table className="w-full table-fixed text-left border-collapse">
                                <colgroup>
                                  <col className="w-[18%]" />
                                  <col className="w-[34%]" />
                                  <col className="w-[11%]" />
                                  <col className="w-[11%]" />
                                  <col className="w-[11%]" />
                                  <col className="w-[15%]" />
                                </colgroup>
                                <thead>
                                  {/* Satır 4 Başlık */}
                                  <tr className="bg-[#e5e7eb] text-black font-black border-b border-black">
                                    <th className="border border-black p-2 text-center uppercase tracking-wider text-[11px] sm:text-xs">
                                      Inspection
                                    </th>
                                    <th className="border border-black p-2 text-center uppercase tracking-wider text-[11px] sm:text-xs">
                                      Description
                                    </th>
                                    <th colSpan={3} className="border border-black p-2 text-center uppercase tracking-wider text-[11px] sm:text-xs">
                                      Next Inspection
                                    </th>
                                    <th className="border border-black p-2 text-center uppercase tracking-wider text-[11px] sm:text-xs bg-emerald-800 text-white">
                                      <div className="flex flex-col items-center leading-tight">
                                        <span className="font-black text-[11px] sm:text-xs">F SÜTUNU: Last</span>
                                        <span className="text-[9px] text-emerald-200 font-normal">Sola Eklenecek (Eski F: Before)</span>
                                      </div>
                                    </th>
                                  </tr>
                                  {/* Satır 5 Alt Başlık */}
                                  <tr className="bg-[#e5e7eb] text-black font-black border-b-2 border-black text-center text-xs">
                                    <th className="border border-black p-1 bg-gray-200 text-gray-500 font-medium text-[9px] sm:text-[10px] italic">
                                      A4: Inspection
                                    </th>
                                    <th className="border border-black p-1 bg-gray-200 text-gray-500 font-medium text-[9px] sm:text-[10px] italic">
                                      B4: Description
                                    </th>
                                    <th className="border border-black p-1 text-[10px] sm:text-xs font-black">TSN</th>
                                    <th className="border border-black p-1 text-[10px] sm:text-xs font-black">Interval</th>
                                    <th className="border border-black p-1 text-blue-700 font-black text-[10px] sm:text-xs">TTG</th>
                                    <th className="border border-black p-1 bg-emerald-100 text-emerald-950">
                                      <div className="space-y-0.5">
                                        <div className="text-[9px] sm:text-[10px] uppercase tracking-wider font-black text-emerald-900">F5: TARİH SEÇİMİ</div>
                                        <input
                                          type="date"
                                          value={bakimTakipInputs[5] || ''}
                                          onChange={(e) => handleBakimTakipInputChange(5, e.target.value)}
                                          className="w-full bg-white text-black font-black text-[10px] sm:text-xs px-1.5 py-1 border-2 border-emerald-600 rounded shadow-sm outline-none focus:ring-2 focus:ring-emerald-400 text-center"
                                        />
                                      </div>
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="text-black text-[11px] sm:text-xs">
                                  {(bakimTakipData?.rows || []).filter(r => r.rowIndex >= 6 && r.rowIndex <= maxBakimRowIndex).map((row) => {
                                    const isRowChanged = bakimTakipRowFormulas.changedRows.includes(row.rowIndex);
                                    const newFormula = bakimTakipRowFormulas.updatedFormulas[row.rowIndex];
                                    const liveCVal = bakimTakipRowFormulas.liveCValues[row.rowIndex];
                                    let displayCVal = (isRowChanged && liveCVal) ? liveCVal : (row.tsn || row.t8n);

                                    // Tarih bazlı bakım satırlarında (örn: 1 AYLIK, 3 AYLIK, YILLIK BAKIM veya d içerenler)
                                    // görünümün daima gün ay yıl (DD.MM.YYYY) olarak kalmasını sağla, asla rakama veya saate dönmesin!
                                    const isDateRow = row.isDate ||
                                                      row.intervalo?.endsWith('d') ||
                                                      (row.intervalo && /^\d+$/.test(row.intervalo.trim()) && (
                                                        row.inspection?.toUpperCase().includes('AY') ||
                                                        row.inspection?.toUpperCase().includes('YIL') ||
                                                        row.inspection?.toUpperCase().includes('HAFTA') ||
                                                        row.description?.toUpperCase().includes('FRDS') ||
                                                        row.description?.toUpperCase().includes('BAT.') ||
                                                        String(row.currentVal || '').includes('/') ||
                                                        String(row.tsn || '').includes('/') ||
                                                        String(row.currentVal || '').includes('.') ||
                                                        String(row.tsn || '').includes('.')
                                                      )) ||
                                                      /^\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4}$/.test(String(row.currentVal || '').trim()) ||
                                                      /^\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4}$/.test(String(row.tsn || '').trim()) ||
                                                      (/^\d{5}$/.test(String(row.currentVal || '').trim()) && parseInt(String(row.currentVal).trim(), 10) > 30000) ||
                                                      (/^\d{5}$/.test(String(row.tsn || '').trim()) && parseInt(String(row.tsn).trim(), 10) > 30000);

                                    if (isDateRow) {
                                      displayCVal = formatTSNDateDisplay(displayCVal);
                                    }

                                    return (
                                      <tr key={row.rowIndex} className={`hover:bg-amber-50/20 border-b border-black ${isRowChanged ? 'bg-green-50/30' : row.isOtRow ? 'bg-blue-50/20' : ''}`}>
                                        {/* Kolon A: Inspection (Rowspan ile birleşmiş hücreler) */}
                                        {row.isOtRow ? (
                                          <td className="border border-black p-1 sm:p-1.5 font-bold text-center bg-gray-100 text-gray-400 text-[10px] sm:text-xs">
                                            -
                                          </td>
                                        ) : row.inspection ? (
                                          <td
                                            rowSpan={row.rowSpan || 1}
                                            className="border border-black p-1 sm:p-1.5 font-black text-center bg-[#e5e7eb] text-gray-900 align-middle uppercase text-[10px] sm:text-xs tracking-tight break-words"
                                          >
                                            {row.inspection}
                                          </td>
                                        ) : null}

                                        {/* Kolon B: Description */}
                                        <td className="border border-black p-1 sm:p-1.5 font-semibold text-gray-800 text-[10px] sm:text-xs leading-tight break-words">
                                          {row.isOtRow ? (
                                            <span className="font-black text-blue-900 bg-blue-100 px-2 py-0.5 rounded border border-blue-300">
                                              O.T
                                            </span>
                                          ) : row.description.includes('PCE-RZ0317') ? (
                                            <span>
                                              H.S.I. s/n <span className="text-blue-700 font-black underline">PCE-RZ0317</span>
                                            </span>
                                          ) : row.description.includes('FRDS') ? (
                                            <span className="whitespace-pre-line">
                                              FH-PE-D + FH-PE-S + FH-PE1m-<span className="text-blue-700 font-bold">FRDS (G-III)</span>
                                              {'\n'}GARMIN GPS BAT. INSP.
                                            </span>
                                          ) : (
                                            row.description
                                          )}
                                        </td>

                                        {/* Kolon C: T8N / TSN (Canlı veri, değişen satırda turuncu çerçeve, turuncu dolgu ve yanıp sönen animasyon) */}
                                        <td
                                          className={`p-1 text-center transition-all ${
                                            row.isOtRow
                                              ? 'border border-black font-bold text-gray-400 bg-gray-50'
                                              : isRowChanged
                                                ? 'border-2 border-orange-500 bg-orange-100 animate-pulse text-orange-950 shadow-inner'
                                                : 'border border-black font-bold text-gray-900 bg-white'
                                          }`}
                                        >
                                          {row.isOtRow ? (
                                            <span className="text-gray-400 font-bold">-</span>
                                          ) : (
                                            <>
                                              <div className={`truncate ${isRowChanged ? 'font-black text-xs sm:text-sm text-orange-900 drop-shadow-sm' : 'font-bold text-[10px] sm:text-xs'}`}>
                                                {displayCVal}
                                              </div>
                                              {isRowChanged && newFormula ? (
                                                <div className="text-[9px] text-white font-mono font-black bg-orange-600 border border-orange-700 px-1.5 py-0.5 rounded shadow mt-0.5 inline-block">
                                                  {newFormula}
                                                </div>
                                              ) : row.formulaC ? (
                                                <div className="text-[8px] text-gray-400 font-mono" title={`Mevcut formül: ${row.formulaC}`}>
                                                  {row.formulaC}
                                                </div>
                                              ) : null}
                                            </>
                                          )}
                                        </td>

                                        {/* Kolon D: Intervalo */}
                                        <td className="border border-black p-1 text-center font-bold text-[10px] sm:text-xs text-gray-900 truncate">
                                          {row.isOtRow ? (
                                            <span className="text-gray-400 font-bold">-</span>
                                          ) : row.intervalo.endsWith('d') ? (
                                            <span className="text-emerald-700 font-extrabold">{row.intervalo}</span>
                                          ) : (
                                            row.intervalo
                                          )}
                                        </td>

                                        {/* Kolon E: TTG / O.T */}
                                        <td className="border border-black p-1 text-center font-black text-[10px] sm:text-xs text-blue-700 truncate">
                                          {row.isOtRow ? (
                                            <span className="bg-blue-600 text-white px-2.5 py-0.5 rounded font-black text-xs shadow-sm">
                                              O.T
                                            </span>
                                          ) : (
                                            row.ttg
                                          )}
                                        </td>

                                        {/* Kolon F: Düzenlenebilir Veri Girişi (Değişen satırın dolgusu yeşil) */}
                                        <td className={`border border-black p-0.5 sm:p-1 text-center transition-all ${isRowChanged ? 'bg-green-100' : 'bg-amber-50/40'}`}>
                                          <input
                                            type="text"
                                            value={
                                              bakimTakipInputs[row.rowIndex] !== undefined
                                                ? bakimTakipInputs[row.rowIndex]
                                                : (isDateRow && row.currentVal ? formatTSNDateDisplay(row.currentVal) : (row.currentVal ?? ''))
                                            }
                                            onChange={(e) => handleBakimTakipInputChange(row.rowIndex, e.target.value)}
                                            placeholder={isDateRow && row.currentVal ? formatTSNDateDisplay(row.currentVal) : (row.currentVal || (row.isOtRow ? '093/25' : '-'))}
                                            className={`w-full text-center border text-[10px] sm:text-xs py-1 px-1 rounded shadow-sm outline-none transition-all ${
                                              isRowChanged
                                                ? 'bg-green-200 border-2 border-green-600 font-black text-green-950 ring-2 ring-green-400 ring-inset shadow-inner'
                                                : 'bg-white border-gray-400 font-bold text-black hover:border-green-500 focus:border-green-600 focus:bg-green-50/50'
                                            }`}
                                          />
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>

                            {bakimTakipMsg && (
                              <div className={`p-4 md:p-6 rounded-2xl font-bold text-sm ${bakimTakipMsg.type === 'success' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                                {bakimTakipMsg.text}
                              </div>
                            )}

                            {/* ADIM 3 BUTONLARI */}
                            <div className="flex flex-col sm:flex-row items-center gap-4 pt-4">
                              <button
                                type="button"
                                onClick={() => setAt802Step(2)}
                                className="w-full sm:w-auto bg-white/10 hover:bg-white/20 text-white font-black py-4 px-8 rounded-2xl uppercase tracking-widest transition-all text-xs"
                              >
                                GERİ: GÜNLÜK DURUM
                              </button>
                              
                              <button
                                type="button"
                                onClick={handleSaveBakimTakip}
                                disabled={bakimTakipSaving}
                                className="flex-1 w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-white font-black py-4 px-8 rounded-2xl uppercase tracking-[0.15em] shadow-2xl transition-all flex items-center justify-center space-x-3 text-sm"
                              >
                                {bakimTakipSaving ? (
                                  <>
                                    <div className="w-6 h-6 border-4 border-white border-t-transparent rounded-full animate-spin"></div>
                                    <span>YENİ BAKIM EKLENİYOR...</span>
                                  </>
                                ) : (
                                  <>
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                                    </svg>
                                    <span>YENİ BAKIMI EKLE</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </form>
                ) : (
                  <div className="text-center py-20 opacity-30">
                    <svg className="w-20 h-20 text-white mx-auto mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                    <p className="text-white font-bold uppercase tracking-widest">Lütfen bir hava aracı seçiniz</p>
                  </div>
                )
              ) : (
                <div className="text-center py-20 opacity-30">
                  <svg className="w-20 h-20 text-white mx-auto mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                  <p className="text-white font-bold uppercase tracking-widest">Lütfen bir hava aracı seçiniz</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* AT-802 BAKIM TAKİP GEÇİŞ DİYALOĞU (KOŞULLU PENCERE) */}
      {showBakimTakipModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-gradient-to-b from-gray-900 to-black border-2 border-emerald-500/60 rounded-3xl max-w-lg w-full p-8 shadow-[0_0_60px_rgba(16,185,129,0.3)] text-center space-y-6 animate-in zoom-in-95 duration-200">
            <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-500/40 mx-auto flex items-center justify-center text-emerald-400 shadow-xl">
              <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div className="space-y-2">
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 font-black text-xs tracking-wider uppercase border border-emerald-500/30">
                GÜNCELLEME TAMAMLANDI
              </span>
              <h3 className="text-2xl font-black text-white uppercase tracking-tight mt-2">
                {selectedAircraft?.kuyrukNo} VERİLERİ KAYDEDİLDİ
              </h3>
              <p className="text-gray-300 text-xs font-semibold leading-relaxed">
                Teknik ve günlük durum verileri başarıyla sisteme ve Excel tablosuna yazıldı.
              </p>
            </div>
            <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-2xl p-5 text-emerald-300 text-base font-black shadow-inner">
              "Bakım Takip Verileri" (Adım 3) kısmına geçilsin mi?
            </div>
            <div className="grid grid-cols-3 gap-4 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowBakimTakipModal(false);
                  if (onTriggerSync) onTriggerSync();
                  onSuccess('AT-802');
                }}
                className="bg-white/10 hover:bg-white/20 text-gray-200 font-black py-4 px-6 rounded-2xl uppercase tracking-wider transition-all border border-white/10 text-xs"
              >
                HAYIR (ANA SAYFA)
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBakimTakipModal(false);
                  setAt802Step(3);
                  if (selectedAircraft) {
                    loadBakimTakip(selectedAircraft.kuyrukNo);
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-black py-4 px-6 rounded-2xl uppercase tracking-wider shadow-xl shadow-emerald-950 transition-all flex items-center justify-center space-x-2 text-xs"
              >
                <span>EVET (ADIM 3)</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBakimTakipModal(false);
                  resetAT802ForNextAircraft();
                }}
                className="bg-sky-600 hover:bg-sky-500 text-white font-black py-4 px-6 rounded-2xl uppercase tracking-wider shadow-xl shadow-sky-950 transition-all flex items-center justify-center text-xs"
              >
                DİĞER HAVA ARACI GÜNCELLE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AT-802 ADIM 3 YENİ BAKIM KAYDI SONRASI SEÇİM PENCERESİ */}
      {showBakimTakipCompleteModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-gradient-to-b from-gray-900 to-black border-2 border-emerald-500/60 rounded-3xl max-w-lg w-full p-8 shadow-[0_0_60px_rgba(16,185,129,0.3)] text-center space-y-6 animate-in zoom-in-95 duration-200">
            <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-500/40 mx-auto flex items-center justify-center text-emerald-400 shadow-xl">
              <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div className="space-y-2">
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 font-black text-xs tracking-wider uppercase border border-emerald-500/30">
                YENİ BAKIM EKLENDİ
              </span>
              <h3 className="text-2xl font-black text-white uppercase tracking-tight mt-2">
                {selectedAircraft?.kuyrukNo} BAKIM VERİLERİ KAYDEDİLDİ
              </h3>
              <p className="text-gray-300 text-xs font-semibold leading-relaxed">
                Yeni bakım verileri ve sol sütun kaydı başarıyla Excel tablosuna yazıldı.
              </p>
            </div>
            <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-2xl p-5 text-emerald-300 text-base font-black shadow-inner">
              Başka bir AT-802 hava aracı güncellemek mi istersiniz, yoksa ana sayfaya mı dönülsün?
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowBakimTakipCompleteModal(false);
                  if (onTriggerSync) onTriggerSync('AT-802');
                  resetAT802ForNextAircraft();
                }}
                className="bg-sky-600 hover:bg-sky-500 text-white font-black py-4 px-6 rounded-2xl uppercase tracking-wider shadow-xl shadow-sky-950 transition-all flex items-center justify-center text-xs"
              >
                BAŞKA HAVA ARACI GÜNCELLE (AT-802)
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBakimTakipCompleteModal(false);
                  if (onTriggerSync) onTriggerSync();
                  onSuccess('AT-802');
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-black py-4 px-6 rounded-2xl uppercase tracking-wider shadow-xl shadow-emerald-950 transition-all flex items-center justify-center space-x-2 text-xs"
              >
                <span>ANA SAYFAYA DÖN</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataUpdateForm;