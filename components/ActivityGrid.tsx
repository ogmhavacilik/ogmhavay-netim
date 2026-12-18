
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { AircraftActivity, DailyStatusCode, Aircraft, PlannedMaintenancePeriod } from '../types';
import { formatDMY, analyzePlannedMaintenanceDeviation, PlannedDeviationAnalysis } from '../src/services/plannedMaintenanceService';
import { X, Clock, Calendar, Activity, Helicopter, Plane, Filter, CheckSquare, Square, EyeOff, Check, Wrench } from 'lucide-react';
import { motion } from 'motion/react';

const isHelicopterType = (tip?: string): boolean => {
  if (!tip) return false;
  const t = tip.toLocaleUpperCase('tr-TR');
  return t.includes('T-70') || t.includes('T70') || t.includes('BELL') || t.includes('429') || t.includes('HELİ') || t.includes('HELI');
};

interface ActivityGridProps {
  activities: AircraftActivity[];
  fleet?: Aircraft[];
  plannedMaintenance?: PlannedMaintenancePeriod[];
  onRefreshPlannedMaintenance?: () => Promise<void>;
  startDate: Date;
  endDate: Date;
  title: string;
  onExport?: () => void;
  onDayClick?: (date: Date) => void;
  sortByCagriKodu?: boolean;
  sortByFaydaliSaat?: boolean;
}

const ActivityGrid: React.FC<ActivityGridProps> = ({ activities, fleet = [], plannedMaintenance = [], onRefreshPlannedMaintenance, startDate, endDate, title, onExport, onDayClick, sortByCagriKodu = false, sortByFaydaliSaat = false }) => {
  const [selectedDayView, setSelectedDayView] = useState<{ activity: AircraftActivity, date: Date } | null>(null);
  const [selectedPlannedDeviation, setSelectedPlannedDeviation] = useState<{ activity: AircraftActivity; analyses: PlannedDeviationAnalysis[] } | null>(null);
  const karmaClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [excludedTypes, setExcludedTypes] = useState<string[]>([]);
  const [excludedTailNumbers, setExcludedTailNumbers] = useState<string[]>([]);
  const [activeTailFilterType, setActiveTailFilterType] = useState<string | null>(null);
  const [showPlannedMaintenance, setShowPlannedMaintenance] = useState<boolean>(false);
  const [isRefreshingPlanned, setIsRefreshingPlanned] = useState<boolean>(false);

  useEffect(() => {
    if (!showPlannedMaintenance || !onRefreshPlannedMaintenance) return;
    const handleFocus = () => {
      onRefreshPlannedMaintenance();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [showPlannedMaintenance, onRefreshPlannedMaintenance]);

  // Mevcut tüm hava aracı tipleri
  const availableTypes = useMemo(() => {
    const types = Array.from(new Set(activities.map(a => a.tip))).filter(Boolean) as string[];
    const standardOrder = ['C-650', 'B-360', 'Bell-429', 'AT-802', 'T-70'];
    return types.sort((a, b) => {
      const ia = standardOrder.indexOf(a);
      const ib = standardOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [activities]);

  // İlk yüklemede veya tipler değiştiğinde varsayılan filtre tipini ayarla (öncelik T-70)
  useEffect(() => {
    if (!activeTailFilterType && availableTypes.length > 0) {
      if (availableTypes.includes('T-70')) {
        setActiveTailFilterType('T-70');
      } else {
        setActiveTailFilterType(availableTypes[0]);
      }
    }
  }, [availableTypes, activeTailFilterType]);

  // Tip dışlama / dahil etme aç/kapat (tüm kuyrukları ile birlikte)
  const toggleExcludeType = (tip: string) => {
    const isNowExcluded = !excludedTypes.includes(tip);
    const tailsForType = activities.filter(a => a.tip === tip).map(a => a.kuyrukNo);

    if (isNowExcluded) {
      setExcludedTypes(prev => [...prev, tip]);
      setExcludedTailNumbers(prev => Array.from(new Set([...prev, ...tailsForType])));
    } else {
      setExcludedTypes(prev => prev.filter(t => t !== tip));
      setExcludedTailNumbers(prev => prev.filter(t => !tailsForType.includes(t)));
    }
  };

  // Münferit kuyruk no dışlama / dahil etme aç/kapat
  const toggleExcludeTail = (kuyrukNo: string, tip: string) => {
    const tailsForType = activities.filter(a => a.tip === tip).map(a => a.kuyrukNo);
    const isCurrentlyExcluded = excludedTailNumbers.includes(kuyrukNo) || excludedTypes.includes(tip);

    if (isCurrentlyExcluded) {
      // Bu kuyruğu dahil et
      setExcludedTailNumbers(prev => prev.filter(k => k !== kuyrukNo));
      // Eğer ana tip hariç bırakılmışsa, bu kuyruk dahil edildiğinde tipin üzerindeki hariçliği kaldır
      // fakat o tipin diğer kuyruklarını hariç tutulmuş olarak tut
      setExcludedTypes(prev => prev.filter(t => t !== tip));
      if (excludedTypes.includes(tip)) {
        const otherTails = tailsForType.filter(k => k !== kuyrukNo);
        setExcludedTailNumbers(prev => Array.from(new Set([...prev, ...otherTails])));
      }
    } else {
      // Bu kuyruğu hariç tut
      const nextExcludedTails = Array.from(new Set([...excludedTailNumbers, kuyrukNo]));
      setExcludedTailNumbers(nextExcludedTails);
      // Eğer o tipin tüm kuyrukları hariç olduysa tipi de hariç listesine ekle
      const allExcluded = tailsForType.every(k => nextExcludedTails.includes(k));
      if (allExcluded) {
        setExcludedTypes(prev => Array.from(new Set([...prev, tip])));
      }
    }
  };

  // Belirli bir tipin tüm kuyruklarını dahil et
  const includeAllTailsForType = (tip: string) => {
    const tailsForType = activities.filter(a => a.tip === tip).map(a => a.kuyrukNo);
    setExcludedTypes(prev => prev.filter(t => t !== tip));
    setExcludedTailNumbers(prev => prev.filter(k => !tailsForType.includes(k)));
  };

  // Belirli bir tipin tüm kuyruklarını hariç tut
  const excludeAllTailsForType = (tip: string) => {
    const tailsForType = activities.filter(a => a.tip === tip).map(a => a.kuyrukNo);
    setExcludedTypes(prev => Array.from(new Set([...prev, tip])));
    setExcludedTailNumbers(prev => Array.from(new Set([...prev, ...tailsForType])));
  };

  // Tüm filtreleri sıfırla (hepsini dahil et)
  const resetAllFilters = () => {
    setExcludedTypes([]);
    setExcludedTailNumbers([]);
  };

  // Filtrelenmiş faaliyetler (hem tipe hem tek tek kuyruk numarasına göre)
  const filteredActivities = useMemo(() => {
    return activities.filter(a => {
      if (excludedTypes.includes(a.tip)) return false;
      if (excludedTailNumbers.includes(a.kuyrukNo)) return false;
      return true;
    });
  }, [activities, excludedTypes, excludedTailNumbers]);

  // Seçili tipin kuyruk numaraları listesi
  const activeTypeActivities = useMemo(() => {
    if (!activeTailFilterType) return [];
    const list = activities.filter(a => a.tip === activeTailFilterType);
    if (activeTailFilterType === 'AT-802') {
      return [...list].sort((a, b) => a.kuyrukNo.localeCompare(b.kuyrukNo));
    }
    const getOrder = (cagriKodu: string) => {
      const match = String(cagriKodu).match(/ORMAN-(\d+)/i);
      return match ? parseInt(match[1]) : 999;
    };
    return [...list].sort((a, b) => getOrder(a.cagriKodu) - getOrder(b.cagriKodu));
  }, [activities, activeTailFilterType]);

  const plannedByTail = useMemo(() => {
    const map = new Map<string, PlannedMaintenancePeriod[]>();
    plannedMaintenance.forEach(p => {
      const k = String(p.kuyrukNo || '').trim().toUpperCase();
      if (!k) return;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(p);
    });
    return map;
  }, [plannedMaintenance]);

  const konumByTail = useMemo(() => {
    const map = new Map<string, string>();
    fleet.forEach(ac => {
      const k = String(ac.kuyrukNo || '').trim().toUpperCase();
      const loc = String(ac.konum || '').trim();
      if (k && loc && loc !== '-' && loc.toLocaleUpperCase('tr-TR') !== 'YOK') {
        map.set(k, loc.toLocaleUpperCase('tr-TR'));
      }
    });
    return map;
  }, [fleet]);

  const [tooltip, setTooltip] = useState<{
    kuyrukNo: string;
    tip: string;
    cagriKodu: string;
    dateFormatted: string;
    status: string;
    statusMeta: { label: string; bg: string; fg: string; border: string };
    bakimTuru?: string;
    descriptions: string[];
    events: { hour: number; exactMins: number; type: string; status: string; desc: string }[];
    isKarma: boolean;
    exemptionNote?: string;
    plannedPeriod?: PlannedMaintenancePeriod;
    deviationAnalysis?: PlannedDeviationAnalysis;
    x: number;
    y: number;
  } | null>(null);

  // Aralıksız gayri faallik gün sayısını hesaplayan yardımcı fonksiyon (3 gün kuralı kontrolü için)
  const getStreakLengthAt = (activity: AircraftActivity, dateStrKey: string, baseDate: Date) => {
    const s = activity.dailyStatuses[dateStrKey];
    if (!s || s === 'F' || s === 'FY' || s === 'X') return 0;

    let length = 1;
    
    // Geriye doğru aralıksız gayri faallik günlerini say
    let d = new Date(baseDate);
    d.setDate(d.getDate() - 1);
    for (let i = 0; i < 60; i++) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const prevS = activity.dailyStatuses[k];
      if (prevS && prevS !== 'F' && prevS !== 'FY' && prevS !== 'X') {
        length++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }

    // İleriye doğru aralıksız gayri faallik günlerini say
    d = new Date(baseDate);
    d.setDate(d.getDate() + 1);
    for (let i = 0; i < 60; i++) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const nextS = activity.dailyStatuses[k];
      if (nextS && nextS !== 'F' && nextS !== 'FY' && nextS !== 'X') {
        length++;
        d.setDate(d.getDate() + 1);
      } else {
        break;
      }
    }

    return length;
  };

  const getStatusMeta = (code: string) => {
    switch (code) {
      case 'F': return { label: 'FAAL', bg: '#DCFCE7', fg: '#166534', border: '#86EFAC' };
      case 'FY': return { label: 'FAAL (FIREBOSS GÖREVİ YAPAMAZ)', bg: '#DCFCE7', fg: '#991B1B', border: '#FCA5A5' };
      case 'KK': return { label: 'KAZA KIRIM', bg: '#7F0000', fg: '#FFFFFF', border: '#450A0A' };
      case 'A': return { label: 'ARIZA', bg: '#CC0000', fg: '#FFFFFF', border: '#991B1B' };
      case 'B': return { label: 'BAKIM', bg: '#FFFF00', fg: '#000000', border: '#EAB308' };
      case 'BB': return { label: 'BAKIM BEKLER', bg: '#FFFF00', fg: '#000000', border: '#EAB308' };
      case 'KM': return { label: 'KABUL MUAYENESİ', bg: '#FFFF00', fg: '#000000', border: '#EAB308' };
      case 'TBU': return { label: 'TEKNİK BÜLTEN UYGULAMASI', bg: '#FFFF00', fg: '#000000', border: '#EAB308' };
      case 'PB': return { label: 'PARÇA BEKLER', bg: '#EF4444', fg: '#FFFFFF', border: '#DC2626' };
      case 'ÖB': return { label: 'ÖZEL ALET BEKLER', bg: '#FCA5A5', fg: '#7F1D1D', border: '#F87171' };
      case 'X': return { label: 'OLMADIĞI GÜNLER', bg: '#7030A0', fg: '#FFFFFF', border: '#A855F7' };
      case 'TB': return { label: 'TECRÜBE BEKLER', bg: '#40E0D0', fg: '#000000', border: '#2DD4BF' };
      case 'K': return { label: 'KARMA GÜN (SAATLİK DEĞİŞİKLİK)', bg: '#F97316', fg: '#FFFFFF', border: '#FB923C' };
      default: return { label: code || 'VERİ YOK', bg: '#4B5563', fg: '#FFFFFF', border: '#9CA3AF' };
    }
  };

  const handleCellMouseEnter = (
    e: React.MouseEvent,
    act: AircraftActivity,
    date: Date,
    status: string,
    isKarma: boolean,
    hour?: string
  ) => {
    const dateStrKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const dateFormatted = hour 
      ? `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()} (${hour})`
      : `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`;

    const hourlyDescObj = act.hourlyDescriptions?.[dateStrKey] || {};
    let descs = Array.from(new Set(Object.values(hourlyDescObj).filter(d => Boolean(d && d.trim()))));
    
    const events = act.intraDayEvents?.[dateStrKey] || [];
    events.forEach(ev => {
      if (ev.desc && ev.desc.trim() && !descs.includes(ev.desc.trim())) {
        descs.push(ev.desc.trim());
      }
    });

    const meta = getStatusMeta(isKarma ? 'K' : status);

    let exemptionNote: string | undefined = undefined;
    if (['B', 'BB', 'TBU', 'KM', 'A', 'PB', 'ÖB', 'KK', 'TB'].includes(status)) {
      const streakLen = getStreakLengthAt(act, dateStrKey, date);
      if (streakLen <= 3) {
        exemptionNote = `3 Güne Kadar Muaf (${streakLen}. gün - Faaliyet Oranına Gayrı Faal Olarak Yazılmaz)`;
      } else {
        exemptionNote = `Aralıksız ${streakLen} Gün Gayrı Faal (Faaliyet Oranından Düşülür)`;
      }
    }

    const tailKey = String(act.kuyrukNo || '').trim().toUpperCase();
    const todayKey = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-${String(currentTime.getDate()).padStart(2, '0')}`;
    const fleetMatch = fleet.find(f => String(f.kuyrukNo || '').trim().toUpperCase() === tailKey);
    const rawDayBakimTuru =
      act.dailyBakimTurleri?.[dateStrKey] ||
      (dateStrKey === todayKey ? (fleetMatch?.bakimTuru || '') : '') ||
      '';
    const effectiveStatusCode = isKarma ? 'K' : status;
    const tooltipBakimTuru =
      rawDayBakimTuru && ['B', 'BB', 'KM', 'TBU', 'K'].includes(effectiveStatusCode)
        ? rawDayBakimTuru
        : undefined;

    const tailAnalyses = plannedAnalysisByTail.get(tailKey) || [];
    const matchedAnalysis = showPlannedMaintenance
      ? (
          tailAnalyses.find(a => dateStrKey >= a.plannedStart && dateStrKey <= a.plannedEnd) ||
          tailAnalyses.find(a => a.preDeviationRange && dateStrKey >= a.preDeviationRange.start && dateStrKey <= a.preDeviationRange.end) ||
          tailAnalyses.find(a => a.postDeviationRange && dateStrKey >= a.postDeviationRange.start && dateStrKey <= a.postDeviationRange.end)
        )
      : undefined;

    setTooltip({
      kuyrukNo: act.kuyrukNo,
      tip: act.tip,
      cagriKodu: act.cagriKodu,
      dateFormatted,
      status: effectiveStatusCode,
      statusMeta: meta,
      bakimTuru: tooltipBakimTuru,
      descriptions: descs,
      events,
      isKarma,
      exemptionNote,
      plannedPeriod: matchedAnalysis?.period,
      deviationAnalysis: matchedAnalysis,
      x: e.clientX,
      y: e.clientY
    });
  };

  const handleCellMouseMove = (e: React.MouseEvent) => {
    setTooltip(prev => prev ? { ...prev, x: e.clientX, y: e.clientY } : null);
  };

  const handleCellMouseLeave = () => {
    setTooltip(null);
  };

  const isHourlyView = useMemo(() => {
    const s = new Date(startDate);
    const e = new Date(endDate);
    s.setHours(0,0,0,0);
    e.setHours(0,0,0,0);
    return s.getTime() === e.getTime();
  }, [startDate, endDate]);

  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const plannedAnalysisByTail = useMemo(() => {
    const map = new Map<string, PlannedDeviationAnalysis[]>();
    if (plannedByTail.size === 0) return map;
    const todayYMD = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-${String(currentTime.getDate()).padStart(2, '0')}`;

    filteredActivities.forEach(act => {
      const k = String(act.kuyrukNo || '').trim().toUpperCase();
      const periods = plannedByTail.get(k);
      if (!periods || periods.length === 0) return;
      map.set(k, periods.map(p => analyzePlannedMaintenanceDeviation(act, p, todayYMD)));
    });
    return map;
  }, [filteredActivities, plannedByTail, currentTime]);

  const getDaysInRange = (start: Date, end: Date) => {
    const dates = [];
    let currentDate = new Date(start);
    currentDate.setHours(0, 0, 0, 0);
    const lastDate = new Date(end);
    lastDate.setHours(0, 0, 0, 0);

    while (currentDate <= lastDate) {
      dates.push(new Date(currentDate));
      currentDate.setDate(currentDate.getDate() + 1);
    }
    return dates;
  };

  const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);

  const visibleDates = getDaysInRange(startDate, endDate);
  const totalDaysInRange = visibleDates.length;

  const todayIndex = useMemo(() => {
    const todayStr = currentTime.toDateString();
    return visibleDates.findIndex(d => d.toDateString() === todayStr);
  }, [visibleDates, currentTime]);

  const daysElapsed = useMemo(() => {
    const today = new Date(currentTime);
    today.setHours(0, 0, 0, 0);
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(0, 0, 0, 0);

    if (today < start) return 0;
    const effectiveEnd = today < end ? today : end;
    
    const diffTime = Math.abs(effectiveEnd.getTime() - start.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays;
  }, [startDate, endDate, currentTime]);

  const getStatusClass = (code: DailyStatusCode | string, isCompletedToday?: boolean) => {
    if (code === 'K' || isCompletedToday || code === 'FY') return 'bg-white p-0 relative border-black';
    switch (code) {
      case 'B': case 'BB': case 'TBU': case 'KM': return 'bg-[#FFFF00] text-black font-black border-black'; // SARI
      case 'KK': return 'bg-[#7F0000] text-white font-black border-black'; // EN KOYU KIRMIZI
      case 'A': return 'bg-[#CC0000] text-white font-black border-black'; // KIRMIZI
      case 'PB': return 'bg-[#EF4444] text-white font-black border-black'; // ORTA-AÇIK KIRMIZI
      case 'ÖB': return 'bg-[#FCA5A5] text-[#7F1D1D] font-black border-black'; // EN AÇIK KIRMIZI
      case 'X': return 'bg-[#7030A0] text-white font-black border-black'; // MOR
      case 'TB': return 'bg-[#40E0D0] text-black font-black border-black'; // TURKUAZ
      case 'F': return 'bg-[#DCFCE7] text-black font-black border-black';
      case '': return 'bg-gray-200 text-transparent'; // Veri yok
      default: return 'bg-white text-black';
    }
  };

  const getStatusStyle = (code: DailyStatusCode | string, isCompletedToday?: boolean): React.CSSProperties => {
    if (code === 'K' || isCompletedToday) return { backgroundColor: '#FFFFFF', padding: 0 };
    if (code === 'FY') return { background: 'linear-gradient(135deg, #DCFCE7 50%, #FF0000 50%)', padding: 0 };
    switch (code) {
      case 'B': case 'BB': case 'TBU': case 'KM': return { backgroundColor: '#FFFF00', color: '#000000' };
      case 'KK': return { backgroundColor: '#7F0000', color: '#FFFFFF' };
      case 'A': return { backgroundColor: '#CC0000', color: '#FFFFFF' };
      case 'PB': return { backgroundColor: '#EF4444', color: '#FFFFFF' };
      case 'ÖB': return { backgroundColor: '#FCA5A5', color: '#7F1D1D' };
      case 'X': return { backgroundColor: '#7030A0', color: '#FFFFFF' };
      case 'TB': return { backgroundColor: '#40E0D0', color: '#000000' };
      case 'F': return { backgroundColor: '#DCFCE7', color: '#000000' };
      case '': return { backgroundColor: '#e5e7eb', color: 'transparent' }; // Veri yok
      default: return { backgroundColor: '#FFFFFF', color: '#000000' };
    }
  };

  const calculateRowStats = (activity: AircraftActivity) => {
    let bakim = 0, ariza = 0, olmadi = 0, faal = 0, faalYanginGoreviYapamaz = 0, missing = 0;

    const firstStatusDateKey = Object.keys(activity.dailyStatuses).sort()[0];
    const firstStatusDate = firstStatusDateKey ? new Date(firstStatusDateKey) : null;

    visibleDates.forEach((date, idx) => {
      const isPastOrToday = todayIndex === -1 ? (date <= currentTime) : (idx <= todayIndex);
      const dateStrKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      let s = activity.dailyStatuses[dateStrKey];
      
      if (isPastOrToday && (s === undefined || s === '') && firstStatusDate && date < firstStatusDate) {
        s = 'X';
      }

      if (isPastOrToday) {
        if (s === undefined || s === '') {
          missing++;
        } else if (s === 'X') {
          olmadi++;
        } else if (s === 'F') {
          faal++;
        } else if (s === 'FY') {
          faalYanginGoreviYapamaz++;
        } else {
          // Gayrı faal durumlar (B, BB, TBU, KM, A, PB, KK, TB, vb.)
          // Kullanıcı Kuralı: 3 güne kadar (1, 2 veya 3 gün) üst üste sürmeyen gayrı faal durumlar
          // faaliyet oranına ve gayrı faal sütunlarına adet olarak YAZILMAZ (muaf sayılır ve faal adedine eklenir).
          // Yalnızca aralıksız 4 gün ve üzeri süren gayrı faal durumlar Bakım/Arıza sütunlarına adet olarak yazılır.
          const streakLen = getStreakLengthAt(activity, dateStrKey, date);
          if (streakLen <= 3) {
            faal++;
          } else {
            if (['B', 'BB', 'TBU', 'KM', 'TB'].includes(s)) {
              bakim++;
            } else {
              ariza++;
            }
          }
        }
      }
    });

    const totalGFaal = bakim + ariza + olmadi;
    const totalFaal = faal + faalYanginGoreviYapamaz;
    const effectiveFaal = totalFaal;
    
    const baseDays = daysElapsed - olmadi - missing;
    const percentage = baseDays > 0 ? ((totalFaal / baseDays) * 100).toFixed(0) : "0";
    
    return { bakim, ariza, olmadi, faal, totalGFaal, totalFaal, faalYanginGoreviYapamaz, effectiveFaal, percentage, missing };
  };

  // TİP bazlı gruplandırma ve sıralama (Filtrelenmiş faaliyetler üzerinden)
  const groupedActivities = useMemo(() => {
    const getOrder = (cagriKodu: string) => {
      const match = String(cagriKodu).match(/ORMAN-(\d+)/i);
      if (match) return parseInt(match[1]);
      return 999;
    };

    if (sortByFaydaliSaat) {
      const getFaydaliVal = (item: AircraftActivity) => {
        const ac = fleet.find(f => f.kuyrukNo.trim().toUpperCase() === item.kuyrukNo.trim().toUpperCase());
        const val = ac?.faydaliSaat ?? (item as any).faydaliSaat;
        if (val === null || val === undefined || val === '') return 999999;
        const num = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.'));
        return isNaN(num) ? 999999 : num;
      };
      const sorted = [...filteredActivities].sort((a, b) => getFaydaliVal(a) - getFaydaliVal(b));
      return { 'TÜMÜ': sorted };
    }

    if (sortByCagriKodu) {
      const sorted = [...filteredActivities].sort((a, b) => getOrder(a.cagriKodu) - getOrder(b.cagriKodu));
      return { 'TÜMÜ': sorted };
    }

    const groups: { [key: string]: AircraftActivity[] } = {};
    filteredActivities.forEach(act => {
      if (!groups[act.tip]) groups[act.tip] = [];
      groups[act.tip].push(act);
    });
    
    // Sıralama: C-650, B-360, Bell-429, AT-802, T-70
    const order = ['C-650', 'B-360', 'Bell-429', 'AT-802', 'T-70'];
    const sortedGroups: { [key: string]: AircraftActivity[] } = {};

    order.forEach(tip => {
      if (groups[tip]) {
        if (tip === 'AT-802') {
          sortedGroups[tip] = groups[tip].sort((a, b) => a.kuyrukNo.localeCompare(b.kuyrukNo));
        } else {
          sortedGroups[tip] = groups[tip].sort((a, b) => getOrder(a.cagriKodu) - getOrder(b.cagriKodu));
        }
      }
    });
    
    // Diğer tipler varsa sona ekle
    Object.keys(groups).forEach(tip => {
      if (!order.includes(tip)) {
        if (tip === 'AT-802') {
          sortedGroups[tip] = groups[tip].sort((a, b) => a.kuyrukNo.localeCompare(b.kuyrukNo));
        } else {
          sortedGroups[tip] = groups[tip].sort((a, b) => getOrder(a.cagriKodu) - getOrder(b.cagriKodu));
        }
      }
    });
    
    return sortedGroups;
  }, [filteredActivities, fleet, sortByCagriKodu, sortByFaydaliSaat]);

  if (activities.length === 0) return null;

  return (
    <div className="activity-grid-section bg-white p-2">
      <div className="flex justify-between items-center mb-4 px-2">
         <h3 className="text-4xl font-black text-black tracking-tighter">{isHourlyView ? `${title} - SAATLİK GÖRÜNÜM` : title}</h3>
      </div>

      {/* HAVA ARACI TİPİ VE KUYRUK NUMARASI DAHİL ETME / HARİÇ TUT FİLTRESİ */}
      <div className="mb-4 mx-2 p-3.5 bg-slate-50 border-2 border-slate-300 rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-emerald-800" />
            <span className="text-[12px] font-black uppercase text-slate-800 tracking-wider">
              HAVA ARACI VE KUYRUK NO FİLTRESİ (DAHİL ET / ÇIKAR)
            </span>
            {(excludedTypes.length > 0 || excludedTailNumbers.length > 0) && (
              <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-black rounded-full border border-red-300 animate-pulse">
                {activities.length - filteredActivities.length} HAVA ARACI ÇİZELGEDEN ÇIKARILDI
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                const nextState = !showPlannedMaintenance;
                setShowPlannedMaintenance(nextState);
                if (nextState && onRefreshPlannedMaintenance) {
                  setIsRefreshingPlanned(true);
                  try {
                    await onRefreshPlannedMaintenance();
                  } finally {
                    setIsRefreshingPlanned(false);
                  }
                }
              }}
              className={`px-3.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border-2 flex items-center gap-2 transition-all cursor-pointer shadow-sm ${
                showPlannedMaintenance
                  ? 'bg-orange-500 text-white border-orange-600 shadow-orange-200'
                  : 'bg-white text-orange-800 border-orange-300 hover:bg-orange-50'
              }`}
              title="'Planlı bakım tarihleri verisi' sayfasından okuyup faaliyet çizelgesi üzerinde şeffaf turuncu alan olarak göster"
            >
              <div className={`w-4 h-4 rounded flex items-center justify-center border text-[10px] ${
                showPlannedMaintenance
                  ? 'bg-white border-white text-orange-600 font-black'
                  : 'bg-orange-100 border-orange-400 text-transparent'
              }`}>
                ✓
              </div>
              <Calendar className={`w-3.5 h-3.5 shrink-0 ${isRefreshingPlanned ? 'animate-spin' : ''}`} />
              <span>{isRefreshingPlanned ? 'VERİ OKUNUYOR...' : 'PLANLI BAKIMLARI GÖSTER'}</span>
              <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black ${
                showPlannedMaintenance ? 'bg-orange-700 text-white' : 'bg-orange-100 text-orange-800'
              }`}>
                {plannedMaintenance.length}
              </span>
            </button>
            <span className="text-[11px] font-bold text-slate-500">
              Çizelgede: <strong className="text-emerald-700 font-black">{filteredActivities.length}</strong> / {activities.length} Hava Aracı
            </span>
            {(excludedTypes.length > 0 || excludedTailNumbers.length > 0) && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors flex items-center gap-1 shadow-sm cursor-pointer"
              >
                Tümünü Dahil Et (Sıfırla)
              </button>
            )}
          </div>
        </div>

        {/* 1. SEVİYE: Hava Aracı Tipleri - Tiklemeli ve Seçmeli */}
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider mr-1">
            TİP SEÇİMİ:
          </span>
          {availableTypes.map((tip) => {
            const isTypeExcluded = excludedTypes.includes(tip);
            const typeActs = activities.filter(a => a.tip === tip);
            const totalCount = typeActs.length;
            const includedCount = typeActs.filter(a => !isTypeExcluded && !excludedTailNumbers.includes(a.kuyrukNo)).length;
            const isFullyExcluded = includedCount === 0;
            const isPartiallyIncluded = includedCount > 0 && includedCount < totalCount;
            const isHeli = isHelicopterType(tip);
            const isActiveFilter = activeTailFilterType === tip;

            return (
              <div
                key={tip}
                className={`inline-flex items-center rounded-xl text-[11px] font-black transition-all select-none border-2 ${
                  isActiveFilter
                    ? 'ring-2 ring-emerald-600 border-emerald-600 shadow-md'
                    : 'border-slate-300 shadow-sm hover:border-slate-400'
                } ${
                  isFullyExcluded
                    ? 'bg-red-50 text-red-700'
                    : isPartiallyIncluded
                    ? 'bg-amber-50 text-amber-900 border-amber-400'
                    : 'bg-white text-slate-800'
                }`}
              >
                {/* Sol Tik Kutusu - Tüm Tipi Dahil Et / Çıkar */}
                <button
                  type="button"
                  title={`${tip} tipindeki tüm hava araçlarını dahil et / hariç tut`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExcludeType(tip);
                  }}
                  className="pl-2.5 pr-1.5 py-1.5 flex items-center justify-center cursor-pointer"
                >
                  <div className={`w-4 h-4 rounded flex items-center justify-center border text-[10px] ${
                    isFullyExcluded
                      ? 'bg-red-600 border-red-700 text-white font-black'
                      : isPartiallyIncluded
                      ? 'bg-amber-500 border-amber-600 text-white font-black'
                      : 'bg-emerald-600 border-emerald-700 text-white font-black'
                  }`}>
                    {isFullyExcluded ? '✕' : isPartiallyIncluded ? '–' : '✓'}
                  </div>
                </button>

                {/* Sağ Alan - Tipi Aktif Yap ve Kuyruk Listesini Aç */}
                <button
                  type="button"
                  onClick={() => setActiveTailFilterType(tip)}
                  className="pr-3 pl-1 py-1.5 flex items-center gap-1.5 cursor-pointer"
                >
                  {isHeli ? (
                    <Helicopter className={`w-3.5 h-3.5 ${isFullyExcluded ? 'text-red-500' : 'text-emerald-700'}`} />
                  ) : (
                    <Plane className={`w-3.5 h-3.5 ${isFullyExcluded ? 'text-red-500' : 'text-blue-700'}`} />
                  )}
                  <span className={isFullyExcluded ? 'line-through decoration-red-600 decoration-2 font-black' : ''}>
                    {tip}
                  </span>
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ml-0.5 ${
                    isFullyExcluded
                      ? 'bg-red-200 text-red-800'
                      : isPartiallyIncluded
                      ? 'bg-amber-200 text-amber-900 font-black'
                      : 'bg-slate-100 text-slate-700'
                  }`}>
                    {includedCount}/{totalCount}
                  </span>
                  <span className={`text-[10px] ml-1 transition-transform ${isActiveFilter ? 'text-emerald-700 font-black rotate-180' : 'text-slate-400'}`}>
                    ▼
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* 2. SEVİYE: Seçilen Tipin Kuyruk Numaraları Alt Paneli (Tikli Seçim) */}
        {activeTailFilterType && (
          <div className="mt-3 pt-3 border-t border-slate-200 bg-white/80 p-3 rounded-xl border border-slate-200 shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                {isHelicopterType(activeTailFilterType) ? (
                  <Helicopter className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Plane className="w-4 h-4 text-blue-700" />
                )}
                <span className="text-[11px] font-black uppercase text-slate-900 tracking-wider">
                  [{activeTailFilterType}] KUYRUK NUMARALARI DAHİL ETME / SEÇİM LİSTESİ:
                </span>
                <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                  {activeTypeActivities.filter(a => !excludedTypes.includes(a.tip) && !excludedTailNumbers.includes(a.kuyrukNo)).length} / {activeTypeActivities.length} Kuyruk Dahil
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => includeAllTailsForType(activeTailFilterType)}
                  className="px-2.5 py-1 text-[10px] font-black bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-lg border border-emerald-300 transition-colors shadow-xs cursor-pointer"
                >
                  ✓ Bu Tipin Tümünü Dahil Et
                </button>
                <button
                  type="button"
                  onClick={() => excludeAllTailsForType(activeTailFilterType)}
                  className="px-2.5 py-1 text-[10px] font-black bg-red-100 hover:bg-red-200 text-red-800 rounded-lg border border-red-300 transition-colors shadow-xs cursor-pointer"
                >
                  ✕ Bu Tipin Tümünü Hariç Tut
                </button>
              </div>
            </div>

            {/* Kuyruk Numaraları Kartları */}
            <div className="flex flex-wrap gap-2">
              {activeTypeActivities.map(act => {
                const isExcluded = excludedTailNumbers.includes(act.kuyrukNo) || excludedTypes.includes(act.tip);
                const isIncluded = !isExcluded;

                return (
                  <button
                    key={act.kuyrukNo}
                    type="button"
                    onClick={() => toggleExcludeTail(act.kuyrukNo, act.tip)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-[11px] font-black select-none border-2 transition-all cursor-pointer ${
                      isIncluded
                        ? 'bg-white border-emerald-500 text-slate-900 hover:border-emerald-600 shadow-sm hover:bg-emerald-50/40'
                        : 'bg-red-50 border-red-400 text-red-700 opacity-80 shadow-inner'
                    }`}
                  >
                    <div className={`w-4 h-4 rounded flex items-center justify-center border text-[10px] ${
                      isIncluded
                        ? 'bg-emerald-600 border-emerald-700 text-white font-black'
                        : 'bg-red-600 border-red-700 text-white font-black'
                    }`}>
                      {isIncluded ? '✓' : '✕'}
                    </div>
                    <span className={`tracking-tight ${!isIncluded ? 'line-through text-red-700 font-bold' : 'text-slate-900 font-black'}`}>
                      {act.kuyrukNo}
                    </span>
                    {act.cagriKodu && (
                      <span className={`text-[9px] font-bold ${!isIncluded ? 'text-red-500' : 'text-slate-500'}`}>
                        {act.cagriKodu}
                      </span>
                    )}
                    {!isIncluded && (
                      <span className="text-[8px] font-black uppercase text-red-700 bg-red-200/80 px-1 py-0.5 rounded">
                        HARİÇ
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="overflow-x-auto relative">
        <table id="activity-table" className="w-full border-collapse border-[1.5px] border-black text-[10px] bg-white font-sans">
          <thead>
            <tr className="bg-white">
              <th
                rowSpan={2}
                className="border border-black px-1 py-1 uppercase font-black text-[9px] sticky z-[110] bg-white"
                style={{ left: '0px', width: '44px', minWidth: '44px', maxWidth: '44px', boxShadow: 'inset 1px 0 0 #000, inset -1px 0 0 #000, inset 0 -1px 0 #000' }}
              >
                SIRA NO
              </th>
              <th
                rowSpan={2}
                className="border border-black px-1 py-1 uppercase font-black text-[9px] sticky z-[110] bg-white"
                style={{ left: '44px', width: '110px', minWidth: '110px', maxWidth: '110px', boxShadow: 'inset -1px 0 0 #000, inset 0 -1px 0 #000' }}
              >
                KUYRUK NO
              </th>
              <th
                rowSpan={2}
                className="border border-black px-1 py-1 uppercase font-black text-[9px] sticky z-[110] bg-white"
                style={{ left: '154px', width: '120px', minWidth: '120px', maxWidth: '120px', boxShadow: 'inset -1px 0 0 #000, inset 0 -1px 0 #000' }}
              >
                HAVA ARACI TİPİ
              </th>
              <th
                rowSpan={2}
                className="border border-black px-1 py-1 uppercase font-black text-[9px] sticky z-[110] bg-white"
                style={{ left: '274px', width: '100px', minWidth: '100px', maxWidth: '100px', boxShadow: 'inset -2px 0 0 #334155, inset 0 -1px 0 #000' }}
              >
                ÇAĞRI KODU
              </th>
              {isHourlyView ? (
                hours.map((hour, idx) => (
                  <th key={idx} rowSpan={2} className="border border-black w-8 text-center font-bold min-w-[32px] text-[8px] bg-white h-16">
                    <div className="[writing-mode:vertical-lr] rotate-180 whitespace-nowrap mx-auto">
                      {hour}
                    </div>
                  </th>
                ))
              ) : (
                visibleDates.map((date, idx) => {
                  const isTodayColumn = idx === todayIndex;
                  return (
                    <th key={idx} rowSpan={2} className={`border border-black w-8 text-center font-bold min-w-[32px] text-[8px] bg-white h-16 relative ${isTodayColumn ? 'bg-red-50' : ''}`}>
                      <div className="[writing-mode:vertical-lr] rotate-180 whitespace-nowrap mx-auto">
                        {date.getDate()}.{String(date.getMonth() + 1).padStart(2, '0')}.{date.getFullYear()}
                      </div>
                      {isTodayColumn && (
                        <div className="absolute inset-y-0 right-[-2px] w-0 border-r-[3.5px] border-dashed border-red-600 z-[100] pointer-events-none" />
                      )}
                    </th>
                  );
                })
              )}
              {!isHourlyView && (
                <>
                  <th colSpan={3} className="border border-black bg-[#00b0f0] text-white py-0.5 text-[8px] font-black uppercase tracking-tighter" style={{ backgroundColor: '#00b0f0', color: '#ffffff' }}>TOPLAM G.FAAL</th>
                  <th rowSpan={2} className="border border-black bg-[#00b0f0] text-white px-0.5 w-12 text-[8px] font-black uppercase leading-tight" style={{ backgroundColor: '#00b0f0', color: '#ffffff' }}>TOPLAM<br/>G.FAAL</th>
                  <th colSpan={2} className="border border-black bg-[#ffc000] text-black py-0.5 text-[8px] font-black uppercase tracking-tighter" style={{ backgroundColor: '#ffc000', color: '#000000' }}>TOPLAM FAAL</th>
                  <th rowSpan={2} className="border border-black bg-gray-50 text-black px-0.5 w-12 text-[7px] font-black uppercase leading-tight" style={{ backgroundColor: '#f8fafc', color: '#000000' }}>TOPLAM GÜN SAYISI</th>
                  <th rowSpan={2} className="border border-black bg-gray-100 text-black px-0.5 w-16 text-[8px] font-black uppercase leading-tight" style={{ backgroundColor: '#f3f4f6', color: '#000000' }}>FAALİYET % **</th>
                </>
              )}
            </tr>
            {!isHourlyView && (
              <tr className="bg-white">
                <th className="border border-black bg-[#ffff00] text-black w-10 text-[7.5px] py-1 font-black" style={{ backgroundColor: '#ffff00', color: '#000000' }}>Bakım</th>
                <th className="border border-black bg-[#ff0000] text-white w-10 text-[7.5px] py-1 font-black" style={{ backgroundColor: '#ff0000', color: '#ffffff' }}>Arıza</th>
                <th className="border border-black bg-[#7030a0] text-white w-10 text-[7.5px] py-1 font-black" style={{ backgroundColor: '#7030a0', color: '#ffffff' }}>Olmadığı</th>
                <th className="border border-black bg-[#DCFCE7] text-black w-10 text-[7.5px] py-1 font-black" style={{ backgroundColor: '#DCFCE7', color: '#000000' }}>Faal</th>
                <th className="border border-black bg-[#DCFCE7] text-red-600 w-14 text-[6px] py-0.5 font-black leading-tight" style={{ backgroundColor: '#DCFCE7', color: '#dc2626' }}>Faal Yangın Görevi Yapamaz</th>
              </tr>
            )}
          </thead>
          <tbody>
            {(() => {
              let globalIndex = 0;
              let grandBakim = 0, grandAriza = 0, grandOlmadi = 0, grandTotalGF = 0, grandFaal = 0, grandFaalYanginGoreviYapamaz = 0, grandTotalF = 0, grandEffectiveFaal = 0, grandMissing = 0;
              let grandTotalActs = 0;

              const content = Object.keys(groupedActivities).map((groupName, gIdx) => {
                const groupActs = groupedActivities[groupName];
                let groupBakim = 0, groupAriza = 0, groupOlmadi = 0, groupTotalGF = 0, groupFaal = 0, groupFaalYanginGoreviYapamaz = 0, groupTotalF = 0, groupEffectiveFaal = 0, groupMissing = 0;
                grandTotalActs += groupActs.length;

                const groupRowSpans: number[] = [];
                let idxRow = 0;
                while (idxRow < groupActs.length) {
                  let span = 1;
                  while (idxRow + span < groupActs.length && groupActs[idxRow + span].tip === groupActs[idxRow].tip) {
                    span++;
                  }
                  groupRowSpans.push(span);
                  for (let s = 1; s < span; s++) {
                    groupRowSpans.push(0);
                  }
                  idxRow += span;
                }

                return (
                  <React.Fragment key={gIdx}>
                    {groupActs.map((act, idx) => {
                      globalIndex++;
                      const s = calculateRowStats(act);
                      groupBakim += s.bakim;
                      groupAriza += s.ariza;
                      groupOlmadi += s.olmadi;
                      groupTotalGF += s.totalGFaal;
                      groupFaal += s.faal;
                      groupFaalYanginGoreviYapamaz += s.faalYanginGoreviYapamaz;
                      groupTotalF += s.totalFaal;
                      groupEffectiveFaal += s.effectiveFaal;
                      groupMissing += s.missing;

                      // Accumulate for grand totals
                      grandBakim += s.bakim;
                      grandAriza += s.ariza;
                      grandOlmadi += s.olmadi;
                      grandTotalGF += s.totalGFaal;
                      grandFaal += s.faal;
                      grandFaalYanginGoreviYapamaz += s.faalYanginGoreviYapamaz;
                      grandTotalF += s.totalFaal;
                      grandEffectiveFaal += s.effectiveFaal;
                      grandMissing += s.missing;

                      const showTypeTd = groupRowSpans[idx] > 0;
                      const typeSpan = groupRowSpans[idx];
                      const tailKeyForRow = String(act.kuyrukNo || '').trim().toUpperCase();
                      const rowPlannedAnalyses = plannedAnalysisByTail.get(tailKeyForRow) || [];

                      const handleOpenRowDeviation = () => {
                        if (rowPlannedAnalyses.length > 0) {
                          setSelectedPlannedDeviation({ activity: act, analyses: rowPlannedAnalyses });
                        }
                      };

                      return (
                        <tr key={idx} className={`group h-7 hover:bg-gray-50 ${showTypeTd && idx > 0 ? 'border-t-2 border-t-slate-800' : ''}`}>
                          <td
                            className="border border-black text-center font-black px-1 text-gray-900 sticky z-[58] bg-white group-hover:bg-gray-50"
                            style={{ left: '0px', width: '44px', minWidth: '44px', maxWidth: '44px', boxShadow: 'inset 1px 0 0 #000, inset -1px 0 0 #000, inset 0 -1px 0 #000' }}
                            onDoubleClick={handleOpenRowDeviation}
                            title={rowPlannedAnalyses.length > 0 ? 'Planlı bakım sapma analizi için çift tıklayın' : undefined}
                          >
                            {globalIndex}
                          </td>
                          <td
                            className="border border-black text-center font-bold px-1 cursor-pointer sticky z-[58] bg-white group-hover:bg-gray-50 whitespace-nowrap"
                            style={{ left: '44px', width: '110px', minWidth: '110px', maxWidth: '110px', boxShadow: 'inset -1px 0 0 #000, inset 0 -1px 0 #000' }}
                            onDoubleClick={handleOpenRowDeviation}
                            data-konum={konumByTail.get(tailKeyForRow) || ''}
                            title={rowPlannedAnalyses.length > 0 ? 'Planlı bakım sapma analizi için çift tıklayın' : undefined}
                          >
                          {act.kuyrukNo}
                          <span className="text-red-600 ml-1">
                            {(() => {
                              const tail = String(act.kuyrukNo).trim().toUpperCase();
                              if (['OR-2021', 'OR-2022', 'OR-2023', 'OR-2037'].includes(tail)) return '(DA)';
                              if (['OR-2024', 'OR-2025', 'OR-2026', 'OR-2027', 'OR-2028', 'OR-2029', 'OR-2030', 'OR-2031', 'OR-2039', 'OR-2040'].includes(tail)) return '(SA)';
                              if (tail === 'OR-2036') return '(DL)';
                              if (tail === 'OR-2038') return '(SL)';
                              if (tail === 'OR-1020') return '(H)';
                              return '';
                            })()}
                          </span>
                        </td>
                        {showTypeTd && (
                          <td 
                            rowSpan={typeSpan} 
                            className="border border-black text-center px-1.5 py-1 font-bold bg-slate-50 uppercase sticky z-[58]"
                            style={{ left: '154px', width: '120px', minWidth: '120px', maxWidth: '120px', boxShadow: 'inset -1px 0 0 #000, inset 0 -1px 0 #000' }}
                          >
                            <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                              {isHelicopterType(act.tip) ? (
                                <Helicopter className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              ) : (
                                <Plane className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                              )}
                              <span className="tracking-tight">{act.tip}</span>
                            </div>
                          </td>
                        )}
                        <td
                          className="border border-black text-center font-bold px-1 sticky z-[58] bg-white group-hover:bg-gray-50 whitespace-nowrap"
                          style={{ left: '274px', width: '100px', minWidth: '100px', maxWidth: '100px', boxShadow: 'inset -2px 0 0 #334155, inset 0 -1px 0 #000' }}
                          onDoubleClick={handleOpenRowDeviation}
                          title={rowPlannedAnalyses.length > 0 ? 'Planlı bakım sapma analizi için çift tıklayın' : undefined}
                        >
                          {act.cagriKodu}
                        </td>
                        {isHourlyView ? (
                          hours.map((hour, hIdx) => {
                            const dateStrKey = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
                            
                            const now = new Date();
                            const isToday = startDate.toDateString() === now.toDateString();
                            const currentHour = now.getHours();
                            const hourInt = parseInt(hour.split(':')[0]);
                            const isFuture = isToday && hourInt > currentHour;

                            const hourlyStatus = act.hourlyStatuses?.[dateStrKey]?.[hour];
                            let status = hourlyStatus !== undefined ? hourlyStatus : (act.dailyStatuses[dateStrKey] || '');
                            if (isFuture) status = '';

                            return (
                              <td 
                                key={hIdx} 
                                className={`border border-black text-center text-[10px] ${getStatusClass(status)}`} 
                                style={getStatusStyle(status)}
                                onMouseEnter={(e) => handleCellMouseEnter(e, act, startDate, status, false, hour)}
                                onMouseMove={handleCellMouseMove}
                                onMouseLeave={handleCellMouseLeave}
                              >
                                {status === 'F' ? '' : status}
                              </td>
                            );
                          })
                        ) : (
                          visibleDates.map((date, dIdx) => {
                            const dateStrKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                            let status = act.dailyStatuses[dateStrKey] || '';
                            
                            // Auto-infer 'X' for display if date is before first ever entry
                            const firstKey = Object.keys(act.dailyStatuses).sort()[0];
                            if (status === '' && firstKey && dateStrKey < firstKey) {
                              status = 'X';
                            }

                            const isCompletedToday = act.intraDayCompletions?.[dateStrKey];
                            const hourlyData = act.hourlyStatuses?.[dateStrKey] || {};
                            const eventsForDay = act.intraDayEvents?.[dateStrKey] || [];
                            
                            const allStatusesInDay = Array.from(new Set([
                              ...Object.values(hourlyData),
                              ...eventsForDay.map(e => e.status)
                            ])).filter(st => st !== '' && st !== undefined);

                            const GAYRI_FAAL_CODES = ['B', 'BB', 'TBU', 'KM', 'A', 'PB', 'ÖB', 'KK', 'X', 'TB'];
                            const FAAL_CODES = ['F', 'FY'];

                            const hasGayriFaalCode = allStatusesInDay.some(st => GAYRI_FAAL_CODES.includes(st as string));
                            const hasFaalCode = allStatusesInDay.some(st => FAAL_CODES.includes(st as string));

                            // Bir günün "Karma" (Turuncu Yıldızlı) olması için ya durum kodu 'K' olmalı
                            // ya da gün içinde HEM Gayrı Faal kodu (Bakım, Arıza vb.) HEM DE Faal kodu bulunmalı.
                            // Sadece Faal başlangıç saati yazılmış ama Gayrı Faal durumu yoksa yıldız gösterilmez.
                            const isKarma = status === 'K' || (isCompletedToday && hasGayriFaalCode && hasFaalCode);

                            // Planlı Bakım & Sapma Eşleşmesi
                            const cellAnalyses = showPlannedMaintenance ? rowPlannedAnalyses : [];
                            const activeAnalysis = cellAnalyses.find(a => dateStrKey >= a.plannedStart && dateStrKey <= a.plannedEnd);
                            const activePlanned = activeAnalysis?.period;
                            const activePreSapma = cellAnalyses.find(
                              a => a.preDeviationRange && dateStrKey >= a.preDeviationRange.start && dateStrKey <= a.preDeviationRange.end
                            );
                            const activePostSapma = cellAnalyses.find(
                              a => a.postDeviationRange && dateStrKey >= a.postDeviationRange.start && dateStrKey <= a.postDeviationRange.end
                            );

                            const prevDate = dIdx > 0 ? visibleDates[dIdx - 1] : null;
                            const prevKey = prevDate
                              ? `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}-${String(prevDate.getDate()).padStart(2, '0')}`
                              : null;
                            const nextDate = dIdx < visibleDates.length - 1 ? visibleDates[dIdx + 1] : null;
                            const nextKey = nextDate
                              ? `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`
                              : null;

                            let isPlannedStart = false;
                            let isPlannedEnd = false;
                            let isPlannedContinuesPrev = false;
                            let isPlannedContinuesNext = false;
                            let isPlannedDotCell = false;
                            let plannedSpanCols = 0;

                            if (activePlanned) {
                              isPlannedStart = !prevKey || !(prevKey >= activePlanned.startDate && prevKey <= activePlanned.endDate);
                              isPlannedEnd = !nextKey || !(nextKey >= activePlanned.startDate && nextKey <= activePlanned.endDate);
                              isPlannedContinuesPrev = !prevKey && dateStrKey > activePlanned.startDate;
                              isPlannedContinuesNext = !nextKey && dateStrKey < activePlanned.endDate;

                              const firstVisibleKey = visibleDates.length > 0
                                ? `${visibleDates[0].getFullYear()}-${String(visibleDates[0].getMonth() + 1).padStart(2, '0')}-${String(visibleDates[0].getDate()).padStart(2, '0')}`
                                : '';
                              const lastVisibleKey = visibleDates.length > 0
                                ? `${visibleDates[visibleDates.length - 1].getFullYear()}-${String(visibleDates[visibleDates.length - 1].getMonth() + 1).padStart(2, '0')}-${String(visibleDates[visibleDates.length - 1].getDate()).padStart(2, '0')}`
                                : '';
                              const continuesBeforeVisible = Boolean(firstVisibleKey && activePlanned.startDate < firstVisibleKey);
                              const continuesAfterVisible = Boolean(lastVisibleKey && activePlanned.endDate > lastVisibleKey);
                              if (continuesBeforeVisible && dIdx <= 1) {
                                isPlannedDotCell = true;
                              }
                              if (continuesAfterVisible && dIdx >= visibleDates.length - 2) {
                                isPlannedDotCell = true;
                              }

                              if (isPlannedStart) {
                                let count = 1;
                                for (let kIdx = dIdx + 1; kIdx < visibleDates.length; kIdx++) {
                                  const dCheck = visibleDates[kIdx];
                                  const dCheckKey = `${dCheck.getFullYear()}-${String(dCheck.getMonth() + 1).padStart(2, '0')}-${String(dCheck.getDate()).padStart(2, '0')}`;
                                  if (dCheckKey >= activePlanned.startDate && dCheckKey <= activePlanned.endDate) {
                                    count++;
                                  } else {
                                    break;
                                  }
                                }
                                plannedSpanCols = count;
                              }
                            }

                            // Yeşil Flu Sapma Alanı (Planlı kutunun önünde veya arkasında)
                            const sapmaOverlayRange =
                              (activePreSapma?.preDeviationRange && !activePlanned ? activePreSapma.preDeviationRange : null) ||
                              (activePostSapma?.postDeviationRange ? activePostSapma.postDeviationRange : null);

                            let isSapmaStart = false;
                            let isSapmaEnd = false;
                            let sapmaSpanCols = 0;
                            if (sapmaOverlayRange) {
                              isSapmaStart = !prevKey || !(prevKey >= sapmaOverlayRange.start && prevKey <= sapmaOverlayRange.end);
                              isSapmaEnd = !nextKey || !(nextKey >= sapmaOverlayRange.start && nextKey <= sapmaOverlayRange.end);
                              if (isSapmaStart) {
                                let count = 1;
                                for (let kIdx = dIdx + 1; kIdx < visibleDates.length; kIdx++) {
                                  const dCheck = visibleDates[kIdx];
                                  const dCheckKey = `${dCheck.getFullYear()}-${String(dCheck.getMonth() + 1).padStart(2, '0')}-${String(dCheck.getDate()).padStart(2, '0')}`;
                                  if (dCheckKey >= sapmaOverlayRange.start && dCheckKey <= sapmaOverlayRange.end) {
                                    count++;
                                  } else {
                                    break;
                                  }
                                }
                                sapmaSpanCols = count;
                              }
                            }

                            // Planlı kutu içinde geç başlangıç sapması (late_start) yeşil rozet hesabı
                            const lateStartRange = activePreSapma?.preDeviationRange?.type === 'late_start' && activePlanned
                              ? activePreSapma.preDeviationRange
                              : null;
                            let isLateStartBadgeStart = false;
                            let lateStartSpanCols = 0;
                            if (lateStartRange) {
                              isLateStartBadgeStart = !prevKey || !(prevKey >= lateStartRange.start && prevKey <= lateStartRange.end);
                              if (isLateStartBadgeStart) {
                                let count = 1;
                                for (let kIdx = dIdx + 1; kIdx < visibleDates.length; kIdx++) {
                                  const dCheck = visibleDates[kIdx];
                                  const dCheckKey = `${dCheck.getFullYear()}-${String(dCheck.getMonth() + 1).padStart(2, '0')}-${String(dCheck.getDate()).padStart(2, '0')}`;
                                  if (dCheckKey >= lateStartRange.start && dCheckKey <= lateStartRange.end) {
                                    count++;
                                  } else {
                                    break;
                                  }
                                }
                                lateStartSpanCols = count;
                              }
                            }

                            const hasDeviationContext = Boolean(activeAnalysis || activePreSapma || activePostSapma);

                            const isPastOrTodayForStat = todayIndex === -1 ? (date <= currentTime) : (dIdx <= todayIndex);
                            let statBucket: 'future' | 'missing' | 'olmadi' | 'faal' | 'fy' | 'bakim' | 'ariza' = 'future';
                            if (isPastOrTodayForStat) {
                              if (status === undefined || status === '') {
                                statBucket = 'missing';
                              } else if (status === 'X') {
                                statBucket = 'olmadi';
                              } else if (status === 'F') {
                                statBucket = 'faal';
                              } else if (status === 'FY') {
                                statBucket = 'fy';
                              } else {
                                const streakLen = getStreakLengthAt(act, dateStrKey, date);
                                if (streakLen <= 3) {
                                  statBucket = 'faal';
                                } else if (['B', 'BB', 'TBU', 'KM', 'TB'].includes(status)) {
                                  statBucket = 'bakim';
                                } else {
                                  statBucket = 'ariza';
                                }
                              }
                            }

                            return (
                              <td 
                                key={dIdx} 
                                data-date-key={dateStrKey}
                                data-stat-bucket={statBucket}
                                className={`border border-black text-center text-[10px] relative ${getStatusClass(status, isKarma)} cursor-pointer hover:opacity-80 ${dIdx === todayIndex ? 'bg-red-50/10' : ''}`} 
                                style={getStatusStyle(status, isKarma)}
                                onClick={() => {
                                  if (!isKarma) return;
                                  if (hasDeviationContext) {
                                    if (karmaClickTimerRef.current) clearTimeout(karmaClickTimerRef.current);
                                    karmaClickTimerRef.current = setTimeout(() => {
                                      setSelectedDayView({ activity: act, date: date });
                                    }, 220);
                                  } else {
                                    setSelectedDayView({ activity: act, date: date });
                                  }
                                }}
                                onDoubleClick={(e) => {
                                  if (karmaClickTimerRef.current) {
                                    clearTimeout(karmaClickTimerRef.current);
                                    karmaClickTimerRef.current = null;
                                  }
                                  if (rowPlannedAnalyses.length > 0 && (showPlannedMaintenance || hasDeviationContext)) {
                                    e.stopPropagation();
                                    setSelectedPlannedDeviation({ activity: act, analyses: rowPlannedAnalyses });
                                  }
                                }}
                                onMouseEnter={(e) => handleCellMouseEnter(e, act, date, status, isKarma)}
                                onMouseMove={handleCellMouseMove}
                                onMouseLeave={handleCellMouseLeave}
                              >
                                {dIdx === todayIndex && (
                                   <div className="absolute inset-y-0 right-[-2px] w-0 border-r-[3.5px] border-dashed border-red-600 z-[50] pointer-events-none" />
                                )}
                                {isKarma ? (
                                  <div className="absolute inset-0 w-full h-full overflow-hidden">
                                     {/* Üst-Sol Başlangıç Durumu (Orange Star) */}
                                     {(() => {
                                       const startStatus = act.intraDayStartStatuses?.[dateStrKey] || 'F';
                                       let startBg = '#DCFCE7'; // F
                                       if (startStatus === 'X') startBg = '#7030A0';
                                       else if (['B','BB','KM','TBU'].includes(startStatus)) startBg = '#FFFF00';
                                       else if (startStatus === 'KK') startBg = '#7F0000';
                                       else if (startStatus === 'A') startBg = '#CC0000';
                                       else if (startStatus === 'PB') startBg = '#EF4444';
                                       else if (startStatus === 'ÖB') startBg = '#FCA5A5';
                                       else if (startStatus === 'TB') startBg = '#40E0D0';
                                       
                                       return (
                                         <div className="absolute inset-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)', backgroundColor: startBg }}>
                                            <span className="absolute top-[0px] left-[1px] font-black text-[15px] leading-tight drop-shadow-sm" style={{ color: '#FFA500' }}>★</span>
                                         </div>
                                       );
                                     })()}
                                     
                                     {/* Alt-Sağ Son Durum (Kırmızı/Sarı vb) */}
                                     {(() => {
                                       const hourlyData = act.hourlyStatuses?.[dateStrKey] || {};
                                       const hStatuses = Object.values(hourlyData) as string[];
                                       const startStatus = act.intraDayStartStatuses?.[dateStrKey] || 'F';
                                       
                                       // Find a status different from start status to represent the second half
                                       const otherStatus = hStatuses.find(sh => sh !== startStatus) || status;
                                       
                                       const isMaintenance = ['B','BB','KM','TBU'].includes(otherStatus);
                                       const isOlmadi = otherStatus === 'X';
                                       const isKM = otherStatus === 'KM';
                                       
                                       let bg = '#CC0000'; // Default Ariza
                                       let fg = '#FFFFFF';
                                       let label = 'A';

                                       if (otherStatus === 'KK') {
                                         bg = '#7F0000';
                                         fg = '#FFFFFF';
                                         label = 'KK';
                                       } else if (otherStatus === 'PB') {
                                         bg = '#EF4444';
                                         fg = '#FFFFFF';
                                         label = 'PB';
                                       } else if (otherStatus === 'ÖB') {
                                         bg = '#FCA5A5';
                                         fg = '#7F1D1D';
                                         label = 'ÖB';
                                       } else if (isMaintenance) {
                                         bg = '#FFFF00';
                                         fg = '#000000';
                                         label = isKM ? 'KM' : (otherStatus || 'B');
                                       } else if (isOlmadi) {
                                         bg = '#7030A0';
                                         fg = '#FFFFFF';
                                         label = 'X';
                                       } else if (otherStatus === 'F') {
                                         bg = '#DCFCE7';
                                         fg = '#000000';
                                         label = ''; // Faal ise boş kalsın veya F yazılsın
                                       } else if (otherStatus === 'FY') {
                                         bg = '#DCFCE7';
                                         fg = '#dc2626';
                                         label = 'FY';
                                       } else if (otherStatus === 'TB') {
                                         bg = '#40E0D0';
                                         fg = '#000000';
                                         label = 'TB';
                                       }
                                       
                                       return (
                                         <div className="absolute inset-0 flex items-center justify-center" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)', backgroundColor: bg, color: fg }}>
                                            <span className="absolute bottom-[1px] right-[2px] font-black text-[9px] leading-none">{label}</span>
                                         </div>
                                       );
                                     })()}
                                  </div>
                                ) : status === 'FY' ? (
                                  <div className="absolute inset-0 w-full h-full min-h-[24px] overflow-hidden flex items-center justify-center font-black text-[9px] text-red-900 drop-shadow-sm" style={{ background: 'linear-gradient(135deg, #DCFCE7 50%, #FF0000 50%)' }}>
                                    FY
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-center min-h-[24px] relative z-[10]">
                                    {status !== 'F' && status}
                                  </div>
                                )}

                                {/* YEŞİL FLU SAPMA ALANI OVERLAY (Planlı Kutunun Önünde/Arkasında Taşan Sarı Bakım Alanı) */}
                                {sapmaOverlayRange && (
                                  <div
                                    data-sapma-overlay="1"
                                    data-sapma-start={sapmaOverlayRange.start}
                                    data-sapma-end={sapmaOverlayRange.end}
                                    data-sapma-days={String(sapmaOverlayRange.days)}
                                    data-sapma-post={activePostSapma && !activePreSapma ? '1' : '0'}
                                    className="absolute inset-0 pointer-events-none z-[24]"
                                    style={{
                                      backgroundColor: 'rgba(34, 197, 94, 0.30)',
                                      borderTop: '2.5px solid #16a34a',
                                      borderBottom: '2.5px solid #16a34a',
                                      borderLeft: isSapmaStart ? '3px solid #15803d' : undefined,
                                      borderRight: isSapmaEnd ? '3px solid #15803d' : undefined,
                                    }}
                                  >
                                    {isSapmaStart && sapmaSpanCols > 0 && (
                                      <div
                                        data-span-cols={sapmaSpanCols}
                                        data-span-kind="sapma"
                                        className="absolute inset-y-0 left-0 flex items-center justify-center pointer-events-none z-[36] overflow-hidden px-0.5"
                                        style={{ width: `calc(${sapmaSpanCols * 100}% + ${(sapmaSpanCols - 1)}px)` }}
                                      >
                                        <span
                                          className="px-1.5 py-0.5 rounded font-black text-[8px] leading-tight tracking-tight uppercase truncate max-w-full shadow-sm border"
                                          style={{ backgroundColor: 'rgba(22, 163, 74, 0.90)', color: '#ffffff', borderColor: '#14532d' }}
                                        >
                                          {activePostSapma && !activePreSapma
                                            ? `SAPMA: +${sapmaOverlayRange.days} GÜN`
                                            : `SAPMA: ${sapmaOverlayRange.days} GÜN`}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* PLANLI BAKIM TAKİP CETVELİ ŞEFFAF TURUNCU ALAN OVERLAY */}
                                {activePlanned && (
                                  <div
                                    data-planned-overlay="1"
                                    data-late-start={lateStartRange ? '1' : '0'}
                                    data-planned-id={activePlanned.id || `${activePlanned.startDate}_${activePlanned.endDate}_${activePlanned.maintenanceType || ''}`}
                                    data-planned-label={activePlanned.maintenanceType || 'PLANLI BAKIM'}
                                    data-planned-start={activePlanned.startDate}
                                    data-planned-end={activePlanned.endDate}
                                    className="absolute inset-0 pointer-events-none z-[25]"
                                    style={{
                                      backgroundColor: lateStartRange ? 'rgba(59, 130, 246, 0.25)' : 'rgba(249, 115, 22, 0.28)',
                                      borderTop: lateStartRange
                                        ? `2.5px ${isPlannedDotCell ? 'dotted' : 'solid'} #2563eb`
                                        : `2.5px ${isPlannedDotCell ? 'dotted' : 'solid'} #ea580c`,
                                      borderBottom: lateStartRange
                                        ? `2.5px ${isPlannedDotCell ? 'dotted' : 'solid'} #2563eb`
                                        : `2.5px ${isPlannedDotCell ? 'dotted' : 'solid'} #ea580c`,
                                      borderLeft: isPlannedStart && !isPlannedContinuesPrev ? '3px solid #c2410c' : undefined,
                                      borderRight: isPlannedEnd && !isPlannedContinuesNext ? '3px solid #c2410c' : undefined,
                                    }}
                                  >
                                    {isLateStartBadgeStart && lateStartRange && lateStartSpanCols > 0 && (
                                      <div
                                        data-span-cols={lateStartSpanCols}
                                        data-span-kind="late"
                                        className="absolute top-0 left-0 flex items-center justify-center pointer-events-none z-[37] overflow-hidden px-0.5 pt-0.5"
                                        style={{ width: `calc(${lateStartSpanCols * 100}% + ${(lateStartSpanCols - 1)}px)` }}
                                      >
                                        <span
                                          className="px-1 py-0.2 rounded font-black text-[7.5px] leading-tight uppercase truncate max-w-full shadow-sm border"
                                          style={{ backgroundColor: 'rgba(37, 99, 235, 0.92)', color: '#ffffff', borderColor: '#1e40af' }}
                                        >
                                          {lateStartRange.days} GÜN
                                        </span>
                                      </div>
                                    )}
                                    {isPlannedStart && plannedSpanCols > 0 && (
                                      <div
                                        data-span-cols={plannedSpanCols}
                                        data-span-kind="planned"
                                        className="absolute inset-y-0 left-0 flex items-center justify-center pointer-events-none z-[35] overflow-hidden px-1"
                                        style={{ width: `calc(${plannedSpanCols * 100}% + ${(plannedSpanCols - 1)}px)` }}
                                      >
                                        <span className="px-1.5 py-0.5 rounded bg-orange-600/80 text-white font-black text-[8px] leading-tight tracking-tight uppercase truncate max-w-full shadow-sm border border-orange-800/60">
                                          {activePlanned.maintenanceType || 'PLANLI BAKIM'}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                            );
                          })
                        )}
                        {!isHourlyView && (
                          <>
                            <td className="border border-black text-center font-bold bg-[#ffffcc]" style={{ backgroundColor: '#ffffcc' }}>{s.bakim || '0'}</td>
                            <td className="border border-black text-center font-bold bg-[#ffcccc]" style={{ backgroundColor: '#ffcccc' }}>{s.ariza || '0'}</td>
                            <td className="border border-black text-center font-bold bg-[#e2efda]" style={{ backgroundColor: '#e2efda' }}>{s.olmadi || '0'}</td>
                            <td className="border border-black text-center font-bold bg-[#ddebf7]" style={{ backgroundColor: '#ddebf7' }}>{s.totalGFaal}</td>
                            <td className="border border-black text-center font-bold bg-[#dcfce7]" style={{ backgroundColor: '#dcfce7' }}>{s.faal || '0'}</td>
                            <td className="border border-black text-center font-bold bg-[#dcfce7] text-red-600" style={{ backgroundColor: '#dcfce7', color: '#dc2626' }}>{s.faalYanginGoreviYapamaz || '0'}</td>
                            <td className="border border-black text-center font-bold bg-[#fff2cc]" style={{ backgroundColor: '#fff2cc' }}>{s.totalFaal}</td>
                            <td className="border border-black text-center font-bold bg-white" style={{ backgroundColor: '#ffffff' }}>{daysElapsed}</td>
                            <td className="border border-black text-center font-bold bg-gray-50" style={{ backgroundColor: '#f9fafb' }}>{s.percentage}%</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                  {/* GRUP TOPLAMI SATIRI */}
                  {!isHourlyView && (
                    <tr className="h-6 bg-gray-100 font-black">
                      <td colSpan={4 + totalDaysInRange} className="border border-black text-right px-4 uppercase text-[8px]" style={{ backgroundColor: '#f3f4f6' }}>TOPLAM</td>
                      <td className="border border-black text-center bg-[#ffff00]" style={{ backgroundColor: '#ffff00', color: '#000000' }}>{groupBakim}</td>
                      <td className="border border-black text-center bg-[#ff0000] text-white" style={{ backgroundColor: '#ff0000', color: '#ffffff' }}>{groupAriza}</td>
                      <td className="border border-black text-center bg-[#7030a0] text-white" style={{ backgroundColor: '#7030a0', color: '#ffffff' }}>{groupOlmadi}</td>
                      <td className="border border-black text-center bg-[#00b0f0] text-white" style={{ backgroundColor: '#00b0f0', color: '#ffffff' }}>{groupTotalGF}</td>
                      <td className="border border-black text-center bg-[#dcfce7] text-black font-bold">{groupFaal}</td>
                      <td className="border border-black text-center bg-[#dcfce7] text-red-600 font-bold">{groupFaalYanginGoreviYapamaz}</td>
                      <td className="border border-black text-center bg-[#ffc000]" style={{ backgroundColor: '#ffc000', color: '#000000' }}>{groupTotalF}</td>
                      <td className="border border-black text-center font-black bg-gray-50">{groupActs.length * daysElapsed}</td>
                      <td className="border border-black text-center bg-gray-200" style={{ backgroundColor: '#e5e7eb' }}>
                        {((groupActs.length * daysElapsed - groupOlmadi - groupMissing) > 0 ? ((groupEffectiveFaal) / (groupActs.length * daysElapsed - groupOlmadi - groupMissing) * 100).toFixed(0) : "0")}%
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            });

            // GENEL TOPLAM SATIRI
            if (!isHourlyView && activities.length > 0) {
              const grandPercentage = (grandTotalActs * daysElapsed - grandOlmadi - grandMissing) > 0 
                ? ((grandEffectiveFaal) / (grandTotalActs * daysElapsed - grandOlmadi - grandMissing) * 100).toFixed(1) 
                : "0";

              content.push(
                <tr key="grand-total" className="h-8 bg-gray-900 font-black border-t-2 border-black">
                  <td colSpan={4 + totalDaysInRange} className="border border-black text-right px-4 uppercase text-[10px] bg-gray-900 text-white">GENEL TOPLAM (FİLO)</td>
                  <td className="border border-black text-center bg-[#ffff00] text-black">{grandBakim}</td>
                  <td className="border border-black text-center bg-[#ff0000] text-white">{grandAriza}</td>
                  <td className="border border-black text-center bg-[#7030a0] text-white">{grandOlmadi}</td>
                  <td className="border border-black text-center bg-[#00b0f0] text-white">{grandTotalGF}</td>
                  <td className="border border-black text-center bg-[#dcfce7] text-black font-bold">{grandFaal}</td>
                  <td className="border border-black text-center bg-[#dcfce7] text-red-600 font-bold">{grandFaalYanginGoreviYapamaz}</td>
                  <td className="border border-black text-center bg-[#ffc000] text-black">{grandTotalF}</td>
                  <td className="border border-black text-center font-black bg-white text-black">{grandTotalActs * daysElapsed}</td>
                  <td className="border border-black text-center bg-emerald-700 text-white text-[11px]">%{grandPercentage}</td>
                </tr>
              );
            }

            return content;
          })()}
        </tbody>
        </table>
      </div>

      <div id="activity-notes-section" className="mt-8 flex flex-col px-2 bg-slate-50 p-6 rounded-3xl border border-slate-200">
        <h4 className="text-sm font-black text-slate-800 mb-6 uppercase tracking-widest border-l-4 border-slate-800 pl-4">AÇIKLAMALAR VE KISALTMALAR</h4>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-8">
          {/* Column 1: Maintenance (SARI) */}
          <div className="flex flex-col space-y-3">
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#ffff00] border-2 border-black flex items-center justify-center text-[11px] font-black shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">B</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">B: BAKIM</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#ffff00] border-2 border-black flex items-center justify-center text-[10px] font-black shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">BB</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">BB: BAKIM BEKLER</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#ffff00] border-2 border-black flex items-center justify-center text-[8px] font-black leading-tight shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform text-center">TBU</div>
              <div className="text-[10px] font-black text-slate-700 uppercase leading-none">TBU: TEKNİK BÜLTEN<br/>UYGULAMASI</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#ffff00] border-2 border-black flex items-center justify-center text-[9px] font-black shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">KM</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">KM: KABUL MUAYENESİ</div>
            </div>
          </div>

          {/* Column 2: Fault/Accident (KIRMIZI - KOYUDAN AÇIĞA) */}
          <div className="flex flex-col space-y-3">
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#7F0000] border-2 border-black flex items-center justify-center text-[10px] font-black text-white shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">KK</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">KK: KAZA KIRIM</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#CC0000] border-2 border-black flex items-center justify-center text-[12px] font-black text-white shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">A</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">A: ARIZA</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#EF4444] border-2 border-black flex items-center justify-center text-[10px] font-black text-white shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">PB</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">PB: PARÇA BEKLER</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#FCA5A5] border-2 border-black flex items-center justify-center text-[10px] font-black text-[#7F1D1D] shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">ÖB</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">ÖB: ÖZEL ALET BEKLER</div>
            </div>
          </div>

          {/* Column 3: Absent/Experience (MOR/TURKUAZ/YEŞİL) */}
          <div className="flex flex-col space-y-3">
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#7030a0] border-2 border-black flex items-center justify-center text-[12px] font-black text-white shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">X</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">X: OLMADIĞI GÜNLER</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 bg-[#40E0D0] border-2 border-black flex items-center justify-center text-[10px] font-black shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">TB</div>
              <div className="text-[11px] font-black text-slate-700 uppercase">TB: TECRÜBE BEKLER</div>
            </div>
            <div className="flex items-center space-x-3 group">
              <div className="w-10 h-10 border-2 border-black shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform overflow-hidden relative" style={{ background: 'linear-gradient(135deg, #DCFCE7 50%, #FF0000 50%)' }} />
              <div className="text-[10px] font-black text-slate-700 uppercase leading-tight">
                <span className="text-[#15803d]">FAAL </span>
                <span className="text-[#dc2626]">(FIREBOSS GÖREVİ YAPAMAZ)</span>
              </div>
            </div>
          </div>

          {/* Column 4: Karma (STAR) & Planlı Bakım & Sapma */}
          <div className="flex flex-col space-y-3">
            <div className="flex flex-col space-y-3">
              <div className="flex items-center space-x-3 group">
                <div className="px-3 h-10 border-2 border-black flex items-center justify-center bg-white shadow-[2px_2px_0px_rgba(0,0,0,1)] group-hover:scale-105 transition-transform min-w-[32px]">
                   <span className="text-[#f97316] text-[24px] font-black leading-none">*</span>
                </div>
                <div className="text-[10px] font-black text-slate-700 uppercase leading-tight">KARMA GÜN<br/>(HEM FAAL HEM GAYRİ FAAL)</div>
              </div>
              <div className="flex items-center space-x-3 group">
                <div className="px-2 h-10 border-2 border-orange-600 flex items-center justify-center shadow-[2px_2px_0px_rgba(234,88,12,0.5)] group-hover:scale-105 transition-transform min-w-[40px]" style={{ backgroundColor: 'rgba(249, 115, 22, 0.28)' }}>
                   <span className="text-orange-950 text-[8px] font-black uppercase">PLANLI</span>
                </div>
                <div className="text-[10px] font-black text-orange-800 uppercase leading-tight">PLANLI BAKIM TAKİP ALANI<br/>(TAKVİM PLANLANAN DÖNEM)</div>
              </div>
              <div className="flex items-center space-x-3 group">
                <div className="px-2 h-10 border-2 border-emerald-600 flex items-center justify-center shadow-[2px_2px_0px_rgba(22,163,74,0.5)] group-hover:scale-105 transition-transform min-w-[40px]" style={{ backgroundColor: 'rgba(34, 197, 94, 0.30)' }}>
                   <span className="text-emerald-950 text-[8px] font-black uppercase">SAPMA</span>
                </div>
                <div className="text-[10px] font-black text-emerald-800 uppercase leading-tight">SAPMA GÜN ALANI<br/>(ERKEN / GEÇ BAŞLAMA &amp; UZAMA)</div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
          <div className="bg-emerald-100/50 border-l-4 border-emerald-500 p-4 rounded-r-xl">
             <p className="text-[11px] font-black text-emerald-900 leading-relaxed uppercase tracking-tight">
               NOT: AYNI GÜN İÇİNDE HEM FAAL HEM GAYRİ FAAL OLAN GÜNLER KÖŞEGENLİ VE TURUNCU YILDIZLI GÖSTERİLİR.
             </p>
          </div>
          <div className="bg-emerald-200/50 border-l-4 border-emerald-600 p-4 rounded-r-xl">
             <p className="text-[11px] font-black text-emerald-950 leading-relaxed uppercase tracking-tight">
               * FAALİYET % HESAPLAMA NOTU: Üst üste 3 gün (veya daha fazla) OLMADIĞI GÜNLER (X) durumunda olan hava araçları, bu süre zarfında hesaplamaya dahil edilmez.
             </p>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-slate-200">
           <p className="text-[12px] font-black text-red-600 text-center uppercase tracking-wider">
             ** PEŞ PEŞE 3 GÜNE KADAR (1, 2, 3 GÜN) OLAN GAYRİ FAAL DURUMLAR SÖZLEŞME GEREĞİ MUAFİYET KAPSAMINDA OLUP GAYRİ FAAL ADEDİNE VE FAALİYET ORANINA YANSITILMAZ (FAAL KABUL EDİLİR). YALNIZCA PEŞ PEŞE 4 GÜN VE ÜZERİ SÜREN GAYRİ FAAL DURUMLAR BAKIM/ARIZA ADEDİNE VE GAYRİ FAAL TOPLAMINA EKLENEREK FAALİYET ORANINDAN DÜŞÜLÜR.
           </p>
        </div>

        {/* PLANLI BAKIM VE SAPMA ANALİZİ NOTLARI */}
        {showPlannedMaintenance && (() => {
          const visibleStartKey = visibleDates.length > 0
            ? `${visibleDates[0].getFullYear()}-${String(visibleDates[0].getMonth() + 1).padStart(2, '0')}-${String(visibleDates[0].getDate()).padStart(2, '0')}`
            : '';
          const visibleEndKey = visibleDates.length > 0
            ? `${visibleDates[visibleDates.length - 1].getFullYear()}-${String(visibleDates[visibleDates.length - 1].getMonth() + 1).padStart(2, '0')}-${String(visibleDates[visibleDates.length - 1].getDate()).padStart(2, '0')}`
            : '';

          const rows: { act: AircraftActivity; analysis: PlannedDeviationAnalysis }[] = [];
          filteredActivities.forEach(act => {
            const k = String(act.kuyrukNo || '').trim().toUpperCase();
            const list = plannedAnalysisByTail.get(k) || [];
            list.forEach(a => {
              const overlapsPlanned = !visibleStartKey || (a.plannedStart <= visibleEndKey && a.plannedEnd >= visibleStartKey);
              const overlapsActual = a.actualStart && a.actualEnd && (!visibleStartKey || (a.actualStart <= visibleEndKey && a.actualEnd >= visibleStartKey));
              if (overlapsPlanned || overlapsActual) {
                rows.push({ act, analysis: a });
              }
            });
          });

          if (rows.length === 0) return null;

          // Her tip kendi arasında ve filtrelenen tarih aralığında en yakından en uzağa sıralansın
          const standardTypeOrder = ['C-650', 'B-360', 'Bell-429', 'AT-802', 'T-70'];
          rows.sort((a, b) => {
            const tipA = a.act.tip || '';
            const tipB = b.act.tip || '';
            const ia = standardTypeOrder.indexOf(tipA);
            const ib = standardTypeOrder.indexOf(tipB);
            if (ia !== ib) {
              if (ia !== -1 && ib !== -1) return ia - ib;
              if (ia !== -1) return -1;
              if (ib !== -1) return 1;
              const cmpTip = tipA.localeCompare(tipB, 'tr');
              if (cmpTip !== 0) return cmpTip;
            }
            const getEffectiveSortDate = (item: { analysis: PlannedDeviationAnalysis }) => {
              const pS = item.analysis.plannedStart || '';
              const aS = item.analysis.actualStart || '';
              const raw = aS && aS < pS ? aS : pS;
              if (visibleStartKey && raw < visibleStartKey) return visibleStartKey;
              return raw;
            };
            const effA = getEffectiveSortDate(a);
            const effB = getEffectiveSortDate(b);
            if (effA !== effB) return effA.localeCompare(effB);
            const startA = a.analysis.plannedStart || '';
            const startB = b.analysis.plannedStart || '';
            if (startA !== startB) return startA.localeCompare(startB);
            const endA = a.analysis.plannedEnd || '';
            const endB = b.analysis.plannedEnd || '';
            if (endA !== endB) return endA.localeCompare(endB);
            return String(a.act.kuyrukNo || '').localeCompare(String(b.act.kuyrukNo || ''), 'tr');
          });

          return (
            <div id="planned-deviation-notes" className="mt-6 pt-5 border-t-2 border-orange-300">
              <h5 className="text-xs font-black text-orange-900 uppercase tracking-widest mb-3 border-l-4 border-orange-600 pl-3">
                PLANLI BAKIM VE SAPMA ANALİZİ NOTLARI (ÇİFT TIKLAMA İLE AYRINTILI İNCELEYEBİLİRSİNİZ)
              </h5>
              <div className="overflow-x-auto bg-white rounded-xl border border-slate-300">
                <table className="w-full text-left border-collapse text-[10px]">
                  <thead>
                    <tr className="bg-orange-100 text-orange-950 font-black uppercase">
                      <th className="border border-slate-300 px-2.5 py-2">KUYRUK NO (TİP)</th>
                      <th className="border border-slate-300 px-2.5 py-2">PLANLI BAKIM</th>
                      <th className="border border-slate-300 px-2.5 py-2">PLANLANAN TARİH / SÜRE</th>
                      <th className="border border-slate-300 px-2.5 py-2">GERÇEKLEŞEN BAKIM / SÜRE</th>
                      <th className="border border-slate-300 px-2.5 py-2">SAPMA GÜN (BAŞLANGIÇ)</th>
                      <th className="border border-slate-300 px-2.5 py-2">SAPMA FARK (ÇIKIŞ / PLANLI BAKIM FARK SAPMASI)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ act, analysis }, rIdx) => {
                      const prevTip = rIdx > 0 ? rows[rIdx - 1].act.tip : act.tip;
                      const isNewTypeGroup = rIdx > 0 && act.tip !== prevTip;
                      const rowKonum = konumByTail.get(String(act.kuyrukNo || '').trim().toUpperCase()) || '';

                      const sapmaGunStr = !analysis.actualStart
                        ? 'Henüz Başlamadı'
                        : analysis.startShiftDays === 0
                          ? '0 Gün (Zamanında)'
                          : analysis.startShiftDays < 0
                            ? `${Math.abs(analysis.startShiftDays)} Gün (Erken Başladı)`
                            : `${analysis.startShiftDays} Gün (Geç Başladı)`;

                      const sapmaFarkStr = !analysis.actualStart
                        ? '—'
                        : analysis.isOngoing
                          ? (analysis.sapmaFarkDays < 0
                              ? `Planlı Bakım Fark Sapması: ${analysis.sapmaFarkDays} Gün (Beklenen Çıkış: ${formatDMY(analysis.expectedAdjustedEnd || '')} - Sürüyor)`
                              : `Beklenen Çıkış: ${formatDMY(analysis.expectedAdjustedEnd || '')} (Devam Ediyor)`)
                          : analysis.sapmaFarkDays === 0
                            ? `0 Gün (Eşit — Planlanan ${analysis.plannedDays} güne uygun çıktı)`
                            : analysis.sapmaFarkDays > 0
                              ? `Planlı Bakım Fark Sapması: +${analysis.sapmaFarkDays} Gün (Beklenen: ${formatDMY(analysis.expectedAdjustedEnd || '')})`
                              : `Planlı Bakım Fark Sapması: ${analysis.sapmaFarkDays} Gün (Beklenen: ${formatDMY(analysis.expectedAdjustedEnd || '')})`;

                      return (
                        <tr
                          key={`${act.kuyrukNo}-${analysis.period.id}-${rIdx}`}
                          data-tip={act.tip}
                          data-kuyruk={act.kuyrukNo}
                          data-konum={rowKonum}
                          data-planned-start={analysis.plannedStart}
                          data-planned-end={analysis.plannedEnd}
                          data-actual-start={analysis.actualStart || ''}
                          data-actual-end={analysis.actualEnd || ''}
                          className={`hover:bg-orange-50/60 cursor-pointer ${isNewTypeGroup ? 'border-t-2 border-t-orange-400' : ''}`}
                          onDoubleClick={() => setSelectedPlannedDeviation({ activity: act, analyses: plannedAnalysisByTail.get(String(act.kuyrukNo).trim().toUpperCase()) || [analysis] })}
                        >
                          <td className="border border-slate-300 px-2.5 py-1.5 font-black text-slate-900 whitespace-nowrap">
                            {act.kuyrukNo} <span className="text-slate-500 font-bold">({act.tip})</span>
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-orange-900">
                            {analysis.period.maintenanceType}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-slate-700 whitespace-nowrap">
                            {formatDMY(analysis.plannedStart)} – {formatDMY(analysis.plannedEnd)} ({analysis.plannedDays} Gün)
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-slate-700 whitespace-nowrap">
                            {analysis.actualStart && analysis.actualEnd
                              ? `${formatDMY(analysis.actualStart)} – ${formatDMY(analysis.actualEnd)} (${analysis.actualDays} Gün${analysis.isOngoing ? ' • Sürüyor' : ''})`
                              : 'Kayıt Yok'}
                          </td>
                          <td className={`border border-slate-300 px-2.5 py-1.5 font-black whitespace-nowrap ${
                            !analysis.actualStart || analysis.startShiftDays === 0
                              ? 'text-slate-600'
                              : analysis.startShiftDays > 0
                                ? 'text-blue-700 bg-blue-50/70'
                                : 'text-emerald-700 bg-emerald-50/70'
                          }`}>
                            {sapmaGunStr}
                          </td>
                          <td className={`border border-slate-300 px-2.5 py-1.5 font-black ${
                            !analysis.actualStart ? 'text-slate-500'
                              : analysis.sapmaFarkDays < 0 ? 'text-red-700 bg-red-50/70'
                              : 'text-emerald-700 bg-emerald-50/70'
                          }`}>
                            {sapmaFarkStr}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Hourly View Modal */}
      {selectedDayView && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-[9999] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[2rem] w-full max-w-4xl shadow-[0_0_50px_rgba(0,0,0,0.3)] border-4 border-emerald-900 flex flex-col animate-in zoom-in duration-300">
            <div className="p-6 border-b-4 border-emerald-900 flex justify-between items-center bg-emerald-900 rounded-t-[1.6rem]">
              <div className="flex items-center space-x-5">
                <div className="bg-white/20 p-3 rounded-2xl shadow-inner">
                  <Clock className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-white uppercase tracking-tighter leading-none">
                    SAATLİK FAALİYET GÖRÜNÜMÜ
                  </h3>
                  <p className="text-white/80 font-bold text-xs uppercase tracking-[0.2em] mt-1">
                    {selectedDayView.activity.kuyrukNo} — {selectedDayView.activity.cagriKodu}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedDayView(null)}
                className="p-3 hover:bg-white/20 rounded-full transition-all text-white active:scale-90"
              >
                <X className="w-10 h-10" />
              </button>
            </div>
            
            <div className="p-8 overflow-auto">
              <div className="flex justify-between items-center mb-8 bg-emerald-50 p-6 rounded-[2rem] border-2 border-emerald-100 shadow-inner">
                <div className="flex items-center space-x-4">
                  <div className="bg-emerald-100 p-4 rounded-2xl">
                    <Calendar className="w-8 h-8 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.2em]">Seçili Tarih</p>
                    <p className="text-2xl font-black text-emerald-900">
                      {selectedDayView.date.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </p>
                    {(() => {
                      const dKey = `${selectedDayView.date.getFullYear()}-${String(selectedDayView.date.getMonth() + 1).padStart(2, '0')}-${String(selectedDayView.date.getDate()).padStart(2, '0')}`;
                      const bt = selectedDayView.activity.dailyBakimTurleri?.[dKey];
                      if (!bt) return null;
                      return (
                        <p className="text-xs font-black text-amber-800 bg-amber-100 border border-amber-300 rounded-lg px-2.5 py-1 mt-1 inline-block">
                          BAKIM ({bt})
                        </p>
                      );
                    })()}
                  </div>
                </div>
                <div className="text-right flex flex-col items-end">
                  <p className="text-[10px] font-black text-red-400 uppercase tracking-[0.2em] mb-2">TOPLAM GAYRİ FAAL SÜRE</p>
                  <div className="bg-red-600 px-8 py-4 rounded-2xl shadow-xl shadow-red-200 border-b-4 border-red-800">
                    <span className="text-3xl font-black text-white tracking-tighter">
                      {(() => {
                        const dateStrKey = `${selectedDayView.date.getFullYear()}-${String(selectedDayView.date.getMonth() + 1).padStart(2, '0')}-${String(selectedDayView.date.getDate()).padStart(2, '0')}`;
                        const events = selectedDayView.activity.intraDayEvents?.[dateStrKey] || [];
                        const dailyStatus = selectedDayView.activity.dailyStatuses[dateStrKey] || 'F';
                        
                        const isToday = selectedDayView.date.toDateString() === currentTime.toDateString();
                        const currentMins = currentTime.getHours() * 60 + currentTime.getMinutes();
                        const endOfDayMins = isToday ? currentMins : 24 * 60;

                        let totalMins = 0;
                        let isDown = false;
                        let lastDownMins = 0;

                        if (events.length > 0 && events[0].type === 'up') {
                          isDown = true;
                          lastDownMins = 0;
                        } else if (events.length === 0 && dailyStatus !== 'F') {
                          totalMins = endOfDayMins;
                        }

                        for (const ev of events) {
                          if (ev.type === 'down' && !isDown) {
                            isDown = true;
                            lastDownMins = ev.exactMins;
                          } else if (ev.type === 'up' && isDown) {
                            isDown = false;
                            const upMins = isToday ? Math.min(ev.exactMins, currentMins) : ev.exactMins;
                            totalMins += Math.max(0, upMins - lastDownMins);
                          }
                        }

                        if (isDown) {
                          totalMins += Math.max(0, endOfDayMins - lastDownMins);
                        }

                        if (totalMins > 0 || dailyStatus !== 'F') {
                          const h = Math.floor(totalMins / 60);
                          const m = totalMins % 60;
                          return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} SAAT`;
                        }

                        return '00:00 SAAT';
                      })()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mb-8">
                <h4 className="text-lg font-black text-emerald-900 mb-4 uppercase tracking-tight flex items-center">
                  <Activity className="w-6 h-6 mr-2" />
                  GÜNLÜK FAALİYET AKIŞI
                </h4>
                <div className="bg-white border-2 border-emerald-100 rounded-2xl overflow-hidden">
                  <div className="grid grid-cols-12 bg-emerald-900 text-white text-[10px] font-black uppercase py-2">
                    <div className="col-span-2 text-center">SAAT</div>
                    <div className="col-span-3 text-center">DURUM</div>
                    <div className="col-span-7 px-4">AÇIKLAMA</div>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto">
                    {hours.map((hour, idx) => {
                      const dateStrKey = `${selectedDayView.date.getFullYear()}-${String(selectedDayView.date.getMonth() + 1).padStart(2, '0')}-${String(selectedDayView.date.getDate()).padStart(2, '0')}`;
                      
                      // Gelecek saat kontrolü
                      const now = new Date();
                      const isToday = selectedDayView.date.toDateString() === now.toDateString();
                      const currentHour = now.getHours();
                      const hourInt = parseInt(hour.split(':')[0]);
                      const isFuture = isToday && hourInt > currentHour;

                      const hourlyData = selectedDayView.activity.hourlyStatuses?.[dateStrKey] || {};
                      const hasHourlyData = Object.keys(hourlyData).length > 0;
                      const dailyStatus = selectedDayView.activity.dailyStatuses[dateStrKey] || 'F';

                      const status = isFuture ? '' : (hourlyData[hour] || (hasHourlyData ? 'F' : dailyStatus));
                      const isGayriFaal = status !== 'F' && status !== '';
                      
                      return (
                        <div key={idx} className={`grid grid-cols-12 border-b border-emerald-50 py-2 items-center ${isGayriFaal ? 'bg-red-50/30' : 'bg-white'}`}>
                          <div className="col-span-2 text-center font-bold text-gray-500">{hour}</div>
                          <div className="col-span-3 flex justify-center">
                            <span className={`px-3 py-1 rounded-full text-[10px] font-black ${getStatusClass(status)}`} style={getStatusStyle(status)}>
                              {status === '' ? '' : (status === 'F' ? 'FAAL' : status)}
                            </span>
                          </div>
                          <div className="col-span-7 px-4 text-[11px] font-medium text-gray-600 italic">
                            {selectedDayView.activity.hourlyDescriptions?.[dateStrKey]?.[hour] || (isGayriFaal ? 'Gayri Faal Durum Devam Ediyor' : 'Uçuşa Elverişli / Faal')}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-12 gap-3">
                {hours.map((hour, idx) => {
                  const dateStrKey = `${selectedDayView.date.getFullYear()}-${String(selectedDayView.date.getMonth() + 1).padStart(2, '0')}-${String(selectedDayView.date.getDate()).padStart(2, '0')}`;
                  
                  const now = new Date();
                  const isToday = selectedDayView.date.toDateString() === now.toDateString();
                  const currentHour = now.getHours();
                  const hourInt = parseInt(hour.split(':')[0]);
                  const isFuture = isToday && hourInt > currentHour;

                  const hourlyData = selectedDayView.activity.hourlyStatuses?.[dateStrKey] || {};
                  const hasHourlyData = Object.keys(hourlyData).length > 0;
                  const dailyStatus = selectedDayView.activity.dailyStatuses[dateStrKey] || 'F';

                  const status = isFuture ? '' : (hourlyData[hour] || (hasHourlyData ? 'F' : dailyStatus));
                  
                  return (
                    <div key={idx} className="flex flex-col items-center group">
                      <div className="text-[9px] font-black text-gray-400 mb-1 group-hover:text-emerald-600 transition-colors">{hour}</div>
                      <div 
                        className={`w-full h-14 flex items-center justify-center border-2 border-black/5 rounded-2xl font-black text-lg shadow-sm transition-all hover:scale-105 ${getStatusClass(status)}`}
                        style={{ 
                          ...getStatusStyle(status), 
                          color: status === 'F' ? '#000000' : getStatusStyle(status).color,
                          backgroundColor: status === 'F' ? '#ecfdf5' : getStatusStyle(status).backgroundColor
                        }}
                      >
                        {status}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-10 p-6 bg-slate-50 rounded-[2rem] border-2 border-slate-100 flex justify-between items-center">
                <div className="flex space-x-8">
                  <div className="flex items-center">
                    <div className="w-5 h-5 bg-[#ecfdf5] border-2 border-emerald-200 mr-2 rounded-lg"></div>
                    <span className="text-[11px] font-black text-slate-600 uppercase tracking-widest">FAAL</span>
                  </div>
                  <div className="flex items-center">
                    <div className="w-5 h-5 bg-[#FFFF00] border-2 border-yellow-400 mr-2 rounded-lg"></div>
                    <span className="text-[11px] font-black text-slate-600 uppercase tracking-widest">BAKIM</span>
                  </div>
                  <div className="flex items-center">
                    <div className="w-5 h-5 bg-[#CC0000] border-2 border-red-400 mr-2 rounded-lg"></div>
                    <span className="text-[11px] font-black text-slate-600 uppercase tracking-widest">ARIZA</span>
                  </div>
                </div>
                <button 
                  onClick={() => setSelectedDayView(null)}
                  className="px-16 py-5 bg-gray-900 text-white rounded-2xl font-black text-[14px] uppercase tracking-[0.2em] hover:bg-black transition-all shadow-2xl active:scale-95 border-b-4 border-gray-700"
                >
                  PENCEREYİ KAPAT
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Planlı Bakım & Sapma Analizi Çift Tık Modal */}
      {selectedPlannedDeviation && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-md z-[9999] flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelectedPlannedDeviation(null)}
        >
          <div
            className="bg-white rounded-[2rem] w-full max-w-3xl shadow-2xl border-4 border-orange-600 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 bg-gradient-to-r from-orange-700 to-orange-600 text-white flex justify-between items-center">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-white/20 rounded-2xl">
                  <Wrench className="w-7 h-7 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight">
                    PLANLI BAKIM VE SAPMA ANALİZİ
                  </h3>
                  <p className="text-orange-100 text-xs font-bold uppercase tracking-widest mt-0.5">
                    {selectedPlannedDeviation.activity.kuyrukNo} • {selectedPlannedDeviation.activity.tip} {selectedPlannedDeviation.activity.cagriKodu ? `(${selectedPlannedDeviation.activity.cagriKodu})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlannedDeviation(null)}
                className="p-2 hover:bg-white/20 rounded-full transition-colors"
              >
                <X className="w-7 h-7" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              {selectedPlannedDeviation.analyses.map((a, idx) => (
                <div key={`${a.period.id}-${idx}`} className="border-2 border-slate-200 rounded-2xl p-5 bg-slate-50 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <span className="px-3 py-1 rounded-xl bg-orange-600 text-white font-black text-xs uppercase">
                      {a.period.maintenanceType}
                    </span>
                    <span className={`px-3 py-1 rounded-full text-[11px] font-black uppercase ${
                      !a.actualStart ? 'bg-slate-200 text-slate-700'
                        : a.isOngoing ? 'bg-amber-100 text-amber-900 border border-amber-400'
                        : 'bg-emerald-100 text-emerald-900 border border-emerald-400'
                    }`}>
                      {!a.actualStart ? 'Gerçekleşen Kayıt Yok' : a.isOngoing ? 'Bakım Devam Ediyor' : 'Tamamlandı (Faale Döndü)'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="bg-orange-50 border border-orange-200 rounded-xl p-3.5">
                      <div className="text-[10px] font-black text-orange-700 uppercase tracking-wider">PLANLANAN DÖNEM</div>
                      <div className="font-black text-slate-900 text-sm mt-1">
                        {formatDMY(a.plannedStart)} – {formatDMY(a.plannedEnd)}
                      </div>
                      <div className="text-orange-800 font-bold mt-0.5">Planlanan Süre: {a.plannedDays} Gün</div>
                    </div>

                    <div className="bg-yellow-50 border border-yellow-300 rounded-xl p-3.5">
                      <div className="text-[10px] font-black text-amber-800 uppercase tracking-wider">GERÇEKLEŞEN BAKIM (SARI DOLGULU ALAN)</div>
                      <div className="font-black text-slate-900 text-sm mt-1">
                        {a.actualStart && a.actualEnd ? `${formatDMY(a.actualStart)} – ${formatDMY(a.actualEnd)}` : 'Henüz Başlamadı'}
                      </div>
                      <div className="text-amber-900 font-bold mt-0.5">
                        {a.actualStart ? `Gerçek Süre: ${a.actualDays} Gün` : 'Kayıt bekleniyor'}
                      </div>
                    </div>

                    <div className={`border rounded-xl p-3.5 ${
                      !a.actualStart || a.startShiftDays === 0
                        ? 'bg-slate-50 border-slate-200'
                        : a.startShiftDays > 0
                          ? 'bg-blue-50 border-blue-300'
                          : 'bg-emerald-50 border-emerald-300'
                    }`}>
                      <div className={`text-[10px] font-black uppercase tracking-wider ${
                        !a.actualStart || a.startShiftDays === 0
                          ? 'text-slate-700'
                          : a.startShiftDays > 0
                            ? 'text-blue-800'
                            : 'text-emerald-800'
                      }`}>SAPMA GÜN (BAŞLANGIÇ SAPMASI)</div>
                      <div className={`font-black text-base mt-1 ${
                        !a.actualStart || a.startShiftDays === 0
                          ? 'text-slate-900'
                          : a.startShiftDays > 0
                            ? 'text-blue-900'
                            : 'text-emerald-900'
                      }`}>
                        {!a.actualStart
                          ? '—'
                          : a.startShiftDays === 0
                            ? '0 Gün (Tam Zamanında)'
                            : `${Math.abs(a.startShiftDays)} Gün (${a.startShiftDays < 0 ? 'Erken Başladı' : 'Geç Başladı'})`}
                      </div>
                      {a.actualStart && (
                        <div className={`text-[11px] font-bold mt-0.5 ${
                          a.startShiftDays > 0 ? 'text-blue-700' : a.startShiftDays < 0 ? 'text-emerald-700' : 'text-slate-600'
                        }`}>
                          Planlı: {formatDMY(a.plannedStart)} → Gerçek: {formatDMY(a.actualStart)}
                        </div>
                      )}
                    </div>

                    <div className={`border rounded-xl p-3.5 ${
                      !a.actualStart ? 'bg-slate-100 border-slate-200'
                        : a.sapmaFarkDays < 0 ? 'bg-red-50 border-red-300'
                        : 'bg-emerald-50 border-emerald-300'
                    }`}>
                      <div className={`text-[10px] font-black uppercase tracking-wider ${
                        !a.actualStart ? 'text-slate-700'
                          : a.sapmaFarkDays < 0 ? 'text-red-800'
                          : 'text-emerald-800'
                      }`}>SAPMA FARK (ÇIKIŞ KARŞILAŞTIRMASI)</div>
                      <div className={`font-black text-base mt-1 ${
                        !a.actualStart ? 'text-slate-900'
                          : a.sapmaFarkDays < 0 ? 'text-red-900'
                          : 'text-emerald-900'
                      }`}>
                        {!a.actualStart
                          ? '—'
                          : a.sapmaFarkDays === 0
                            ? '0 Gün (Eşit)'
                            : `Planlı Bakım Fark Sapması: ${a.sapmaFarkDays > 0 ? '+' : ''}${a.sapmaFarkDays} Gün`}
                      </div>
                      {a.expectedAdjustedEnd && (
                        <div className={`text-[11px] font-bold mt-0.5 ${
                          !a.actualStart ? 'text-slate-700'
                            : a.sapmaFarkDays < 0 ? 'text-red-700'
                            : 'text-emerald-700'
                        }`}>
                          Beklenen Çıkış: {formatDMY(a.expectedAdjustedEnd)} • Gerçek Son: {formatDMY(a.actualEnd || '')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 bg-slate-100 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedPlannedDeviation(null)}
                className="px-6 py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl font-black text-xs uppercase tracking-wider transition-colors"
              >
                KAPAT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FAALİYET KUTUSU BİLGİ PENCERESİ (HOVER POPUP) */}
      {tooltip && (
        <div 
          className="fixed z-[9999] pointer-events-none transition-all duration-75 ease-out"
          style={{
            left: Math.min(Math.max(10, tooltip.x + 15), Math.max(10, window.innerWidth - 340)),
            top: Math.min(Math.max(10, tooltip.y + 15), Math.max(10, window.innerHeight - 320)),
            maxWidth: '335px',
            width: 'max-content'
          }}
        >
          <div className="bg-slate-950/95 backdrop-blur-md border-2 border-emerald-500/50 rounded-2xl shadow-2xl p-4 text-white text-xs space-y-3 ring-1 ring-black/50 min-w-[270px]">
            {/* Üst Başlık: Tarih ve Hava Aracı Bilgisi */}
            <div className="border-b border-white/10 pb-2">
              <div className="font-black text-emerald-400 text-sm tracking-wide flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                {tooltip.dateFormatted}
              </div>
              <div className="text-[11px] font-bold text-gray-300 mt-1">
                {tooltip.kuyrukNo} • {tooltip.tip} {tooltip.cagriKodu ? `(${tooltip.cagriKodu})` : ''}
              </div>
            </div>

            {/* Durum Etiketi */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider">DURUM:</span>
              <span 
                className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shadow-sm border shrink-0"
                style={{ 
                  backgroundColor: tooltip.statusMeta.bg, 
                  color: tooltip.statusMeta.fg,
                  borderColor: tooltip.statusMeta.border
                }}
              >
                {tooltip.statusMeta.label}
              </span>
              {tooltip.bakimTuru && (
                <span className="px-2 py-1 rounded-lg text-[10px] font-black uppercase bg-amber-400/20 text-amber-200 border border-amber-400/40 leading-tight">
                  ({tooltip.bakimTuru})
                </span>
              )}
            </div>

            {/* Planlı Bakım & Sapma Bilgisi */}
            {tooltip.plannedPeriod && (
              <div className="p-2.5 rounded-lg text-[10px] font-bold border bg-orange-950/75 text-orange-200 border-orange-500/50 leading-snug space-y-1.5">
                <div className="flex items-center gap-1.5 text-orange-400 font-black uppercase tracking-wider">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>PLANLI BAKIM TAKVİMİ</span>
                </div>
                <div className="text-white font-black">{tooltip.plannedPeriod.maintenanceType}</div>
                <div className="text-orange-300">
                  Planlı: {formatDMY(tooltip.plannedPeriod.startDate)} – {formatDMY(tooltip.plannedPeriod.endDate)} ({tooltip.deviationAnalysis?.plannedDays || ''} Gün)
                </div>
                {tooltip.deviationAnalysis?.actualStart && (
                  <>
                    <div className="text-yellow-300">
                      Gerçek: {formatDMY(tooltip.deviationAnalysis.actualStart)} – {formatDMY(tooltip.deviationAnalysis.actualEnd || '')} ({tooltip.deviationAnalysis.actualDays} Gün)
                    </div>
                    <div className="pt-1 border-t border-orange-500/30 flex flex-col gap-0.5">
                      <div className={`font-black ${
                        tooltip.deviationAnalysis.startShiftDays > 0
                          ? 'text-blue-300'
                          : 'text-emerald-300'
                      }`}>
                        SAPMA GÜN: {tooltip.deviationAnalysis.startShiftDays === 0
                          ? '0 Gün (Zamanında)'
                          : `${Math.abs(tooltip.deviationAnalysis.startShiftDays)} Gün (${tooltip.deviationAnalysis.startShiftDays < 0 ? 'Erken Başlangıç' : 'Geç Başlangıç'})`}
                      </div>
                      <div className={`font-black ${
                        tooltip.deviationAnalysis.sapmaFarkDays < 0
                          ? 'text-red-300'
                          : 'text-emerald-300'
                      }`}>
                        SAPMA FARK: {tooltip.deviationAnalysis.sapmaFarkDays === 0
                          ? '0 Gün (Eşit)'
                          : `${tooltip.deviationAnalysis.sapmaFarkDays > 0 ? '+' : ''}${tooltip.deviationAnalysis.sapmaFarkDays} Gün (Planlı Bakım Fark Sapması)`}
                      </div>
                      <div className="text-[9px] text-orange-200/80 italic">
                        Detay için çift tıklayın
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 3 Günlük Muafiyet Bilgisi (Gayrı faal durumlar için) */}
            {tooltip.exemptionNote && (
              <div className={`p-2 rounded-lg text-[10px] font-bold border leading-snug flex items-center gap-1.5 ${
                tooltip.exemptionNote.includes('Muaf') 
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-600/40' 
                  : 'bg-red-950/60 text-red-300 border-red-600/40'
              }`}>
                <span>{tooltip.exemptionNote.includes('Muaf') ? '🛡️' : '⚠️'}</span>
                <span>{tooltip.exemptionNote}</span>
              </div>
            )}

            {/* Gün İçi Faaliyet Olayları (Varsa) */}
            {tooltip.events && tooltip.events.length > 0 && (
              <div className="space-y-1.5 border-t border-white/10 pt-2">
                <div className="text-[10px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <Clock className="w-3 h-3" /> FAALİYET & LOG AKIŞI
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                  {tooltip.events.map((ev, idx) => {
                    const timeStr = `${String(ev.hour).padStart(2, '0')}:${String(ev.exactMins || 0).padStart(2, '0')}`;
                    const evMeta = getStatusMeta(ev.status);
                    return (
                      <div key={idx} className="bg-white/5 rounded-lg p-1.5 text-[11px] flex flex-col gap-0.5 border border-white/5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-mono font-bold text-amber-300 text-[11px]">{timeStr}</span>
                          <div className="flex flex-wrap items-center gap-1.5 justify-end">
                            <span 
                              className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase"
                              style={{ backgroundColor: evMeta.bg, color: evMeta.fg }}
                            >
                              {evMeta.label}
                            </span>
                            {tooltip.bakimTuru && ['B', 'BB', 'KM', 'TBU'].includes(ev.status) && (
                              <span className="text-[9px] font-black text-amber-200 uppercase">
                                ({tooltip.bakimTuru})
                              </span>
                            )}
                          </div>
                        </div>
                        {ev.desc && <div className="text-gray-300 text-[10px] italic mt-0.5">{ev.desc}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Açıklama / Not Metni */}
            {tooltip.descriptions && tooltip.descriptions.length > 0 ? (
              <div className="space-y-1 border-t border-white/10 pt-2">
                <div className="text-[10px] font-black text-gray-400 uppercase tracking-wider flex items-center gap-1">
                  <Activity className="w-3.5 h-3.5 text-amber-400" /> AÇIKLAMA / NOT
                </div>
                <div className="text-gray-200 text-[11px] font-medium leading-relaxed bg-black/60 p-2.5 rounded-xl border border-white/10 whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {tooltip.descriptions.join('\n\n')}
                </div>
              </div>
            ) : (!tooltip.events || tooltip.events.length === 0) ? (
              <div className="text-[10px] text-gray-400 italic border-t border-white/10 pt-2">
                Bu güne ait özel açıklama/not girilmemiş.
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};

export default ActivityGrid;
