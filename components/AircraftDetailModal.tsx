
import React, { useState, useEffect } from 'react';
import { Aircraft, Status, OPLItem, AircraftActivity } from '../types';
import LogRecordsModal from './LogRecordsModal';
import MaintenanceHistoryModal from './MaintenanceHistoryModal';
import { fetchOPLData, fetchAircraftSpecificData, formatToHHMM } from '../services/sheetService';
import { cleanDescription } from '../services/cleanUtils';
import { getAircraftCrew, addYoklamaListener, syncYoklamaData, isYoklamaSyncInProgress, hasLiveYoklamaSynced } from '../services/yoklamaService';
import { isBakimStatusValue, parseBakimTuruItems, resolveLatestBakimTuruFromEnvanterLog, stripBakimParenthetical } from '../services/bakimTuruUtils';
import { Users, Wrench, MapPin, RefreshCw, Sparkles, ShieldCheck, ChevronDown, ChevronUp } from 'lucide-react';

interface AircraftDetailModalProps {
  aircraft: Aircraft;
  activities: AircraftActivity[];
  envanterLog?: any[];
  onClose: () => void;
  onEdit: () => void;
  onViewLogs: (openLogs: () => void) => void;
  onViewHistory?: (openHistory: () => void) => void;
}

const AircraftDetailModal: React.FC<AircraftDetailModalProps> = ({ aircraft, activities, envanterLog = [], onClose, onEdit, onViewLogs, onViewHistory }) => {
  const [activePhoto, setActivePhoto] = useState(0);
  const [isLogRecordsOpen, setIsLogRecordsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [oplAlerts, setOplAlerts] = useState<string[]>([]);
  const [isLoadingOPL, setIsLoadingOPL] = useState(false);
  const [crew, setCrew] = useState(() => getAircraftCrew(aircraft));
  const [isCrewSyncing, setIsCrewSyncing] = useState(() => isYoklamaSyncInProgress() || !hasLiveYoklamaSynced());
  const [isCrewExpanded, setIsCrewExpanded] = useState(false);
  const [isBakimDetailExpanded, setIsBakimDetailExpanded] = useState(false);

  useEffect(() => {
    setCrew(getAircraftCrew(aircraft));
    if (!hasLiveYoklamaSynced()) {
      setIsCrewSyncing(true);
      syncYoklamaData().finally(() => setIsCrewSyncing(false));
    }
    const unsub = addYoklamaListener(() => {
      setCrew(getAircraftCrew(aircraft));
      setIsCrewSyncing(isYoklamaSyncInProgress());
    });
    return unsub;
  }, [aircraft]);

  const isBell429 = aircraft.tip === 'Bell-429';
  const isT70 = aircraft.tip === 'T-70';
  const isB360OrC650 = aircraft.tip === 'B-360' || aircraft.tip === 'C-650';
  const isAT802 = aircraft.tip === 'AT-802';

  const [liveAT802Tech, setLiveAT802Tech] = useState<{
    acTT?: string;
    engineStarts?: string;
    landings?: string;
    engineFlights?: string;
    propeller?: string;
  } | null>(null);

  useEffect(() => {
    if (!isAT802 || !aircraft.appsScriptUrl || !aircraft.sheetId) {
      setLiveAT802Tech(null);
      return;
    }
    let cancelled = false;
    fetchAircraftSpecificData(aircraft.appsScriptUrl, aircraft.sheetId, aircraft.kuyrukNo)
      .then((res) => {
        if (cancelled || !res?.success || !res.data) return;
        setLiveAT802Tech({
          acTT: res.data.acTT || undefined,
          engineStarts: res.data.starts || res.data.engineStarts || undefined,
          landings: res.data.landings || undefined,
          engineFlights: res.data.flights || res.data.engineFlights || undefined,
          propeller: res.data.propeller || undefined,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAT802, aircraft.appsScriptUrl, aircraft.sheetId, aircraft.kuyrukNo]);

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr || dateStr === '-') return '-';
    const trimmed = dateStr.trim();
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(trimmed)) return trimmed;
    
    const date = new Date(trimmed);
    if (isNaN(date.getTime())) return trimmed;
    
    const d = date.getDate().toString().padStart(2, '0');
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const y = date.getFullYear();
    return `${d}.${m}.${y}`;
  };

  const getDaysRemaining = (dateStr: string | undefined) => {
    if (!dateStr || dateStr === '-') return null;
    // Try to parse DD.MM.YYYY or YYYY-MM-DD
    let parts = dateStr.split('.');
    let targetDate: Date;
    if (parts.length === 3) {
      targetDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
    } else {
      targetDate = new Date(dateStr);
    }
    
    if (isNaN(targetDate.getTime())) return null;
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    targetDate.setHours(0, 0, 0, 0);
    
    const diffTime = targetDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const getAT802NextTestInfo = (lastDateStr: string | undefined) => {
    if (!lastDateStr || lastDateStr === '-' || lastDateStr.trim() === '') return { nextDateStr: '-', daysRemaining: null };
    
    let parts = lastDateStr.split('.');
    let lastDate: Date;
    if (parts.length === 3) {
      lastDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
    } else {
      lastDate = new Date(lastDateStr);
    }
    
    if (isNaN(lastDate.getTime())) return { nextDateStr: lastDateStr, daysRemaining: null };
    
    const nextDate = new Date(lastDate);
    nextDate.setDate(nextDate.getDate() + 7);
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    nextDate.setHours(0, 0, 0, 0);
    
    const diffTime = nextDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    const d = nextDate.getDate().toString().padStart(2, '0');
    const m = (nextDate.getMonth() + 1).toString().padStart(2, '0');
    const y = nextDate.getFullYear();
    
    return {
      nextDateStr: `${d}.${m}.${y}`,
      daysRemaining: diffDays
    };
  };

  const getAT802ColorClass = (days: number | null) => {
    if (days === null) return 'text-gray-400';
    if (days >= 5) return 'text-emerald-600';
    if (days === 4) return 'text-yellow-600';
    return 'text-red-600';
  };

  const getNonFunctionalStartDate = () => {
    const activity = activities.find(a => a.kuyrukNo === aircraft.kuyrukNo);
    if (!activity) return null;
    
    const statuses = activity.dailyStatuses;
    const dates = Object.keys(statuses).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    
    if (dates.length === 0) return null;
    
    let startDate = null;
    // En son tarihten geriye doğru bakıyoruz
    for (const date of dates) {
      const status = statuses[date];
      if (status && status !== 'F') {
        startDate = date;
      } else {
        // Eğer Faal (F) bulursak duruyoruz, çünkü kesintisiz seriyi arıyoruz
        break;
      }
    }
    
    return startDate ? startDate.split('-').reverse().join('.') : null;
  };

  const nonFunctionalStartDate = getNonFunctionalStartDate();

  useEffect(() => {
    const loadOPL = async () => {
      // Eğer zaten alertler yüklüyse tekrar çekme
      if (aircraft.oplAlerts && aircraft.oplAlerts.length > 0) {
        setOplAlerts(aircraft.oplAlerts);
        return;
      }

      if (!aircraft.appsScriptUrl || !aircraft.sheetId) return;
      setIsLoadingOPL(true);
      try {
        const data = await fetchOPLData(aircraft.appsScriptUrl, aircraft.sheetId, aircraft.kuyrukNo);
        const alerts: string[] = [];
        
        const findValue = (item: any, possibleKeys: string[]) => {
          const keys = Object.keys(item);
          const normalize = (s: string) => s.replace(/[\s_]/g, '').toUpperCase();
          for (const pk of possibleKeys) {
            const normalizedPk = normalize(pk);
            const foundKey = keys.find(k => normalize(k) === normalizedPk);
            if (foundKey) return item[foundKey];
          }
          return null;
        };

        const parseHour = (val: any): number | null => {
          if (val === null || val === undefined || String(val).trim() === "" || String(val).toUpperCase() === "N/A") return null;
          const s = String(val).trim().replace(',', '.');
          if (s.includes(':')) {
            const parts = s.split(':').map(Number);
            if (parts.length >= 2) return (parts[0] || 0) + (parts[1] || 0) / 60;
          }
          const n = parseFloat(s);
          return isNaN(n) ? null : n;
        };

        const parseDay = (val: any): number | null => {
          if (val === null || val === undefined || String(val).trim() === "" || String(val).toUpperCase() === "N/A") return null;
          const n = parseInt(String(val).trim());
          return isNaN(n) ? null : n;
        };

        data.forEach(item => {
          const parcaAdi = findValue(item, ["PARÇA ADI", "PARCA ADI", "Parça Adı"]) || "Bilinmeyen Parça";
          const kalanSaatRaw = findValue(item, ["DEĞİŞİME KALAN SAAT", "DEGISIME KALAN SAAT", "Değişime Kalan Saat"]);
          const kalanGunRaw = findValue(item, ["DEĞİŞİME KALAN GÜN", "DEGISIME KALAN GUN", "Değişime Kalan Gün"]);

          const kalanSaat = parseHour(kalanSaatRaw);
          const kalanGun = parseDay(kalanGunRaw);

          if (kalanSaat !== null && kalanSaat <= 100) {
            const h = Math.floor(kalanSaat);
            const m = Math.round((kalanSaat - h) * 60);
            const timeStr = m > 0 ? `${h}:${m.toString().padStart(2, '0')}` : `${h}`;
            alerts.push(`${parcaAdi}: Değişime ${timeStr} saat kaldı!`);
          }
          if (kalanGun !== null && kalanGun <= 180) {
            alerts.push(`${parcaAdi}: Değişime ${kalanGun} gün kaldı!`);
          }
        });
        setOplAlerts(alerts);
      } catch (error) {
        console.error("OPL yükleme hatası:", error);
      } finally {
        setIsLoadingOPL(false);
      }
    };

    loadOPL();
  }, [aircraft]);

  return (
    <>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
        <div className="bg-white w-full max-w-5xl rounded-xl overflow-hidden shadow-[0_35px_60px_-15px_rgba(0,0,0,0.5)] animate-in fade-in zoom-in duration-200">
          
          {/* Header - Dark Green Matching Screenshot */}
          <div className="bg-[#1b5e20] text-white p-5 flex justify-between items-center">
            <div>
              <h2 className="text-xl font-black tracking-tight">{aircraft.kuyrukNo} - {aircraft.cagriKodu}</h2>
              <p className="text-[10px] font-bold opacity-80 uppercase tracking-widest">{aircraft.platformTipi} Platform | {aircraft.konum} Base</p>
            </div>
            <button 
              onClick={onClose}
              className="p-1.5 hover:bg-white/10 rounded-full transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-0 overflow-y-auto max-h-[85vh]">
            {/* Left Side: Photo & Technical Info */}
            <div className="p-8 bg-gray-50/50 border-r border-gray-100 flex flex-col">
               <div className="relative aspect-[16/10] rounded-xl overflow-hidden mb-8 shadow-lg bg-gray-200">
                 <img 
                   src={aircraft.photos[activePhoto]} 
                   alt={aircraft.kuyrukNo} 
                   className="w-full h-full object-cover"
                 />
                 <div className="absolute top-4 left-4 bg-black/30 backdrop-blur-sm px-3 py-1 rounded text-[9px] text-white font-bold uppercase tracking-widest">
                    {aircraft.kuyrukNo}
                 </div>
               </div>
               
               <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex flex-col flex-grow">
                 <h3 className="text-[10px] font-black text-gray-400 uppercase mb-6 flex items-center tracking-widest">
                    <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" strokeWidth={2.5}/></svg>
                    TEKNİK BİLGİLER
                 </h3>
                 
                 <div className="space-y-3">
                    {isAT802 ? (
                      <div className="space-y-3">
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">SERİ NO:</span>
                          <span className="font-black text-gray-800">{aircraft.seriNo || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">MOTOR:</span>
                          <span className="font-black text-gray-800">{aircraft.motor || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">ÜRETİM YILI:</span>
                          <span className="font-black text-gray-800">{aircraft.uretimYili || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">GELİŞ TARİHİ:</span>
                          <span className="font-black text-gray-800">{aircraft.gelisTarihi || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">GÖVDE UÇUŞ SAATİ:</span>
                          <span className="font-black text-emerald-700">{aircraft.govdeUcusSaati || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">KONUM:</span>
                          <span className="font-black text-gray-900 uppercase">{aircraft.konum}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">AC TT:</span>
                          <span className="font-black text-gray-800">{liveAT802Tech?.acTT || aircraft.acTT || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">ENGINE STARTS:</span>
                          <span className="font-black text-gray-800">{liveAT802Tech?.engineStarts || aircraft.engineStarts || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">LANDINGS:</span>
                          <span className="font-black text-gray-800">{liveAT802Tech?.landings || aircraft.landings || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">ENGINE FLIGHTS:</span>
                          <span className="font-black text-gray-800">{liveAT802Tech?.engineFlights || aircraft.engineFlights || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-black uppercase tracking-widest">PROPELLER:</span>
                          <span className="font-black text-gray-800">{liveAT802Tech?.propeller || aircraft.propeller || '-'}</span>
                        </div>

                        <div className="border border-red-50 rounded-xl overflow-hidden mt-4">
                          <div className="bg-red-50 px-3 py-1.5 text-[9px] font-black text-red-700 uppercase tracking-widest">BAKIM VE TEST ZAMANLARI</div>
                          <div className="p-3 space-y-3 bg-white">
                            {aircraft.bakimTakvimTarih && aircraft.bakimTakvimTarih !== '-' && (
                              <div className="flex justify-between items-center">
                                <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">TAKVİM ESASLI BAKIM:</span>
                                <div className="flex flex-col items-end">
                                  <span className="text-sm font-black text-gray-800 tracking-tighter">{aircraft.bakimTakvimTarih}</span>
                                  {getDaysRemaining(aircraft.bakimTakvimTarih) !== null && (
                                    <span className={`text-[10px] font-black uppercase ${getDaysRemaining(aircraft.bakimTakvimTarih)! <= 30 ? 'text-red-600' : 'text-emerald-600'}`}>
                                      {getDaysRemaining(aircraft.bakimTakvimTarih)} GÜN KALDI
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SONRAKİ FRDS TEST:</span>
                              <div className="flex flex-col items-end">
                                <span className="text-sm font-black text-gray-800 tracking-tighter">
                                  {aircraft.frdsTestDate && aircraft.frdsTestDate !== '-' ? aircraft.frdsTestDate : '-'}
                                </span>
                              </div>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SONRAKİ MOTOR ÇALIŞTIRMA:</span>
                              <div className="flex flex-col items-end">
                                <span className="text-sm font-black text-gray-800 tracking-tighter">{getAT802NextTestInfo(aircraft.motorRunDate).nextDateStr}</span>
                                {getAT802NextTestInfo(aircraft.motorRunDate).daysRemaining !== null && (
                                  <span className={`text-[10px] font-black uppercase ${getAT802ColorClass(getAT802NextTestInfo(aircraft.motorRunDate).daysRemaining)}`}>
                                    {getAT802NextTestInfo(aircraft.motorRunDate).daysRemaining} GÜN KALDI
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : !isBell429 && !isT70 && !isB360OrC650 ? (
                      <>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-bold uppercase tracking-tighter"><span className="bg-gray-100 px-1 rounded">Seri</span> No:</span>
                          <span className="font-bold text-gray-800">{aircraft.seriNo || '-'}</span>
                        </div>
                        <div className="flex justify-between items-center text-[13px]">
                          <span className="text-gray-400 font-bold uppercase tracking-tighter">Motor:</span>
                          <span className="font-bold text-gray-800">{aircraft.motor || '-'}</span>
                        </div>
                      </>
                    ) : isBell429 ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                            <div className="text-[9px] font-black text-gray-400 uppercase mb-1">GÖVDE S/N</div>
                            <div className="text-sm font-black text-emerald-800 uppercase tracking-tighter">{aircraft.govdeSN || '-'}</div>
                          </div>
                          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                            <div className="text-[9px] font-black text-gray-400 uppercase mb-1">GÖVDE UÇUŞ</div>
                            <div className="text-sm font-black text-emerald-800 uppercase tracking-tighter">{aircraft.govdeUcusSaati || '-'}</div>
                          </div>
                        </div>

                        <div className="border border-emerald-50 rounded-xl overflow-hidden">
                          <div className="bg-emerald-50 px-3 py-1.5 text-[9px] font-black text-emerald-700 uppercase tracking-widest">MOTOR SİSTEMLERİ</div>
                          <div className="divide-y divide-emerald-50 bg-white">
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #1 S/N:</span>
                              <span className="text-[11px] font-black text-gray-800">{aircraft.motor1SN || '-'}</span>
                            </div>
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #2 S/N:</span>
                              <span className="text-[11px] font-black text-gray-800">{aircraft.motor2SN || '-'}</span>
                            </div>
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #1 UÇUŞ:</span>
                              <span className="text-[11px] font-black text-emerald-700">{aircraft.motor1UcusSaati || '-'}</span>
                            </div>
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #2 UÇUŞ:</span>
                              <span className="text-[11px] font-black text-emerald-700">{aircraft.motor2UcusSaati || '-'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="border border-red-50 rounded-xl overflow-hidden">
                          <div className="bg-red-50 px-3 py-1.5 text-[9px] font-black text-red-700 uppercase tracking-widest">BAKIM ZAMANLARI</div>
                          <div className="p-3 space-y-3 bg-white">
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SAAT ESASLI (50S):</span>
                              <span className="text-sm font-black text-red-600 tracking-tighter">{aircraft.bakim50H || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">TAKVİM ESASLI (TARİH):</span>
                              <div className="flex flex-col items-end">
                                <span className="text-sm font-black text-gray-800 tracking-tighter">{aircraft.bakimTakvim || '-'}</span>
                                {getDaysRemaining(aircraft.bakimTakvim) !== null && (
                                  <span className={`text-[10px] font-black uppercase ${getDaysRemaining(aircraft.bakimTakvim)! <= 30 ? 'text-red-600' : 'text-emerald-600'}`}>
                                    {getDaysRemaining(aircraft.bakimTakvim)} GÜN KALDI
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : isT70 ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                            <div className="text-[9px] font-black text-gray-400 uppercase mb-1">GÖVDE S/N</div>
                            <div className="text-sm font-black text-emerald-800 uppercase tracking-tighter">{aircraft.govdeSN || '-'}</div>
                          </div>
                          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                            <div className="text-[9px] font-black text-gray-400 uppercase mb-1">GÖVDE UÇUŞ</div>
                            <div className="text-sm font-black text-emerald-800 uppercase tracking-tighter">{aircraft.govdeUcusSaati || '-'}</div>
                          </div>
                        </div>

                        <div className="border border-emerald-50 rounded-xl overflow-hidden">
                          <div className="bg-emerald-50 px-3 py-1.5 text-[9px] font-black text-emerald-700 uppercase tracking-widest">MOTOR SİSTEMLERİ</div>
                          <div className="divide-y divide-emerald-50 bg-white">
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #1 S/N:</span>
                              <span className="text-[11px] font-black text-gray-800">{aircraft.motor1SN || '-'}</span>
                            </div>
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #2 S/N:</span>
                              <span className="text-[11px] font-black text-gray-800">{aircraft.motor2SN || '-'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="border border-red-50 rounded-xl overflow-hidden">
                          <div className="bg-red-50 px-3 py-1.5 text-[9px] font-black text-red-700 uppercase tracking-widest">BAKIM ZAMANLARI</div>
                          <div className="p-3 space-y-3 bg-white">
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SAAT ESASLI (40S):</span>
                              <span className="text-sm font-black text-red-600 tracking-tighter">{aircraft.bakim40H || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SAAT ESASLI (120S):</span>
                              <span className="text-sm font-black text-red-600 tracking-tighter">{aircraft.bakim120H || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SAAT ESASLI (480S):</span>
                              <span className="text-sm font-black text-red-600 tracking-tighter">{aircraft.bakim480H || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">TAKVİM ESASLI (TARİH):</span>
                              <div className="flex flex-col items-end">
                                <span className="text-sm font-black text-gray-800 tracking-tighter">{aircraft.bakimTakvimTarih || '-'}</span>
                                {getDaysRemaining(aircraft.bakimTakvimTarih) !== null && (
                                  <span className={`text-[10px] font-black uppercase ${getDaysRemaining(aircraft.bakimTakvimTarih)! <= 30 ? 'text-red-600' : 'text-emerald-600'}`}>
                                    {getDaysRemaining(aircraft.bakimTakvimTarih)} GÜN KALDI
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {isB360OrC650 && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                            <div className="text-[9px] font-black text-gray-400 uppercase mb-1">GÖVDE S/N</div>
                            <div className="text-sm font-black text-emerald-800 uppercase tracking-tighter">{aircraft.govdeSN || '-'}</div>
                          </div>
                          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                            <div className="text-[9px] font-black text-gray-400 uppercase mb-1">GÖVDE UÇUŞ</div>
                            <div className="text-sm font-black text-emerald-800 uppercase tracking-tighter">{aircraft.govdeUcusSaati || '-'}</div>
                          </div>
                        </div>

                        <div className="border border-emerald-50 rounded-xl overflow-hidden">
                          <div className="bg-emerald-50 px-3 py-1.5 text-[9px] font-black text-emerald-700 uppercase tracking-widest">MOTOR SİSTEMLERİ</div>
                          <div className="divide-y divide-emerald-50 bg-white">
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #1 S/N:</span>
                              <span className="text-[11px] font-black text-gray-800">{aircraft.motor1SN || '-'}</span>
                            </div>
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tighter">MOTOR #2 S/N:</span>
                              <span className="text-[11px] font-black text-gray-800">{aircraft.motor2SN || '-'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="border border-red-50 rounded-xl overflow-hidden">
                          <div className="bg-red-50 px-3 py-1.5 text-[9px] font-black text-red-700 uppercase tracking-widest">BAKIM ZAMANLARI</div>
                          <div className="p-3 space-y-3 bg-white">
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">LANDING:</span>
                              <span className="text-sm font-black text-red-600 tracking-tighter">{aircraft.landings || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">SAAT ESASLI (200S):</span>
                              <span className="text-sm font-black text-red-600 tracking-tighter">{aircraft.bakim200H || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-gray-500 uppercase leading-none">TAKVİM ESASLI (TARİH):</span>
                              <div className="flex flex-col items-end">
                                <span className="text-sm font-black text-gray-800 tracking-tighter">{aircraft.bakimTakvimTarih || '-'}</span>
                                {getDaysRemaining(aircraft.bakimTakvimTarih) !== null && (
                                  <span className={`text-[10px] font-black uppercase ${getDaysRemaining(aircraft.bakimTakvimTarih)! <= 30 ? 'text-red-600' : 'text-emerald-600'}`}>
                                    {getDaysRemaining(aircraft.bakimTakvimTarih)} GÜN KALDI
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {!isBell429 && !isT70 && !isB360OrC650 && !isAT802 && (
                      <div className="flex justify-between items-center text-[13px] pt-2">
                        <span className="text-gray-400 font-bold uppercase tracking-tighter">Üretim Yılı:</span>
                        <span className="font-bold text-gray-800">{aircraft.uretimYili || '-'}</span>
                      </div>
                    )}
                    {aircraft.gelisTarihi && aircraft.gelisTarihi !== '-' && !isAT802 && (
                      <div className="flex justify-between items-center text-[13px]">
                        <span className="text-gray-400 font-bold uppercase tracking-tighter">Geliş Tarihi:</span>
                        <span className="font-bold text-gray-800">{aircraft.gelisTarihi}</span>
                      </div>
                    )}
                    {!isAT802 && (
                      <div className="flex justify-between items-center text-[13px]">
                        <span className="text-gray-400 font-bold uppercase tracking-tighter">Konum:</span>
                        <span className="font-black text-gray-900 uppercase">{aircraft.konum}</span>
                      </div>
                    )}

                    <div className="mt-6 p-3 bg-emerald-50 rounded-lg border border-emerald-100">
                       <div className="text-[10px] font-black text-emerald-800 uppercase tracking-widest mb-1">HAVA ARACI MODELİ</div>
                       <div className="text-sm font-black text-emerald-900">
                         {isAT802 ? (
                           aircraft.platformTipi === 'DA' ? 'DA : DUAL AMFİBİ' : 
                           aircraft.platformTipi === 'SA' ? 'SA : SINGLE AMFİBİ' :
                           aircraft.platformTipi === 'DL' ? 'DL : DUAL LAND' :
                           aircraft.platformTipi === 'SL' ? 'SL : SINGLE LAND' :
                           aircraft.platformTipi
                         ) : isBell429 ? (
                           'BELL 429 GLOBALRANGER'
                         ) : isT70 ? (
                           'T-70 GENEL MAKSAT HELİKOPTERİ'
                         ) : aircraft.tip === 'B-360' ? (
                           'BEECHCRAFT KING AIR 360'
                         ) : aircraft.tip === 'C-650' ? (
                           'CESSNA CITATION VII'
                         ) : aircraft.tip}
                       </div>
                    </div>
                    
                    {!isBell429 && !isT70 && !isB360OrC650 && !isAT802 && (
                      <div className="mt-8 pt-6 border-t-2 border-emerald-50">
                        <div className="flex justify-between items-end">
                          <div className="flex flex-col">
                            <span className="text-emerald-700 font-black text-[12px] uppercase tracking-tighter">GÖVDE UÇUŞ SAATİ</span>
                            <span className="text-[9px] text-gray-300 font-black uppercase tracking-widest mt-1">GÜNCEL SİSTEM KAYDI</span>
                          </div>
                          <span className="font-black text-emerald-900 text-4xl tracking-tighter leading-none">
                            {aircraft.govdeUcusSaati && aircraft.govdeUcusSaati !== '-' ? aircraft.govdeUcusSaati : '-'}
                          </span>
                        </div>
                      </div>
                    )}
                 </div>
                 
                 <div className="mt-auto pt-6 border-t border-gray-100 text-[10px] text-gray-300 font-black uppercase tracking-widest flex justify-between items-center">
                    <span>SON SENKRONİZASYON</span>
                    <span className="text-gray-400 font-bold">{aircraft.guncellemeTarihi}</span>
                 </div>
               </div>
            </div>

            {/* Right Side: Maintenance & Status */}
            <div className="p-8 flex flex-col bg-white">
              <div className="mb-8">
                 <div className="flex items-center justify-between mb-4">
                   <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center">
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" strokeWidth={2.5}/></svg>
                      BAKIM SAATLERİ
                   </h3>
                   <div className="flex items-center gap-2">
                     <span className="text-[9px] font-black px-2 py-1 bg-blue-50 text-blue-600 rounded uppercase tracking-widest">
                        EN YAKIN: {formatToHHMM(aircraft.faydaliSaat, aircraft.tip)} SAAT
                     </span>
                   </div>
                 </div>
                 <div className="border border-gray-100 rounded-xl overflow-hidden shadow-sm">
                   <table className="w-full text-[13px]">
                     <thead className="bg-gray-50 border-b border-gray-100">
                       <tr>
                          <th className="px-5 py-3 text-left text-gray-400 font-black uppercase tracking-widest">Bakıma kalan Saat</th>
                          <th className="px-5 py-3 text-right text-gray-400 font-black uppercase tracking-widest">Kalan Saat</th>
                        </tr>
                      </thead>
                      <tbody>
                        {isT70 ? (
                          <>
                            {aircraft.maintenanceHours.map((mh, i) => (
                              <tr key={i} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                                <td className="px-5 py-4 font-bold text-gray-600 uppercase tracking-tighter">
                                  {mh.bakimTuru}
                                </td>
                                <td className={`px-5 py-4 text-right font-black text-2xl tracking-tighter ${Number(mh.kalanSaat) < 50 ? 'text-red-500' : 'text-emerald-600'}`}>
                                  {formatToHHMM(Number(mh.kalanSaat), aircraft.tip)}
                                </td>
                              </tr>
                            ))}
                            <tr className="border-b last:border-0 border-gray-50 hover:bg-gray-50 transition-colors">
                              <td className="px-5 py-4 font-bold text-gray-600 uppercase tracking-tighter">TAKVİM ESASLI (TARİH): bakıma kalan</td>
                              <td className="px-5 py-4 text-right font-black text-2xl tracking-tighter text-gray-800">
                                <div className="flex flex-col items-end">
                                  <span>{formatDate(aircraft.bakimTakvimTarih || (aircraft.bakimKalanSaat && aircraft.bakimKalanSaat.split(/\n|\s*\/\s*/).length > 1 ? aircraft.bakimKalanSaat.split(/\n|\s*\/\s*/)[1].trim() : '-'))}</span>
                                  {getDaysRemaining(aircraft.bakimTakvimTarih || (aircraft.bakimKalanSaat && aircraft.bakimKalanSaat.split(/\n|\s*\/\s*/).length > 1 ? aircraft.bakimKalanSaat.split(/\n|\s*\/\s*/)[1].trim() : undefined)) !== null && (
                                    <span className={`text-[10px] font-black uppercase ${getDaysRemaining(aircraft.bakimTakvimTarih || (aircraft.bakimKalanSaat?.split(/\n|\s*\/\s*/)[1]))! <= 30 ? 'text-red-600' : 'text-emerald-600'}`}>
                                      {getDaysRemaining(aircraft.bakimTakvimTarih || (aircraft.bakimKalanSaat?.split(/\n|\s*\/\s*/)[1]))} GÜN KALDI
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          </>
                        ) : (
                          <>
                            {aircraft.maintenanceHours.map((mh, i) => (
                              <tr key={i} className="border-b last:border-0 border-gray-50 hover:bg-gray-50 transition-colors">
                                <td className="px-5 py-4 font-bold text-gray-600 uppercase tracking-tighter">{mh.bakimTuru}</td>
                                <td className={`px-5 py-4 text-right font-black text-2xl tracking-tighter ${mh.kalanSaat < 50 ? 'text-red-500' : 'text-emerald-600'}`}>
                                  {formatToHHMM(Number(mh.kalanSaat), aircraft.tip)}
                                </td>
                              </tr>
                            ))}
                            {(isB360OrC650 || isBell429) && (
                              <tr className="border-t border-gray-50 hover:bg-gray-50 transition-colors">
                                <td className="px-5 py-4 font-bold text-gray-600 uppercase tracking-tighter">TAKVİM ESASLI (TARİH)</td>
                                <td className="px-5 py-4 text-right font-black text-2xl tracking-tighter text-gray-800">
                                <div className="flex flex-col items-end">
                                    <span>{formatDate(aircraft.bakimTakvim || aircraft.bakimTakvimTarih)}</span>
                                    {getDaysRemaining(aircraft.bakimTakvim || aircraft.bakimTakvimTarih) !== null && (
                                      <span className={`text-[10px] font-black uppercase ${getDaysRemaining(aircraft.bakimTakvim || aircraft.bakimTakvimTarih)! <= 30 ? 'text-red-600' : 'text-emerald-600'}`}>
                                        {getDaysRemaining(aircraft.bakimTakvim || aircraft.bakimTakvimTarih)} GÜN KALDI
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </>
                        )}
                     </tbody>
                   </table>
                 </div>
                 {isAT802 && (
                   <div className="mt-2 text-[10px] font-bold text-red-500 italic">
                     ** Hat bakımda yapılabilecek olan 25 ve 50 saatlik bakımlar dahil edilmemiştir.
                   </div>
                 )}
              </div>

              <div className="p-6 rounded-3xl border border-gray-100 bg-gray-50/50 flex-grow shadow-inner">
  <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-4">MEVCUT DURUM</h3>
  <div className="flex items-center mb-6">
    <div className={`w-3.5 h-3.5 rounded-full mr-3 ${aircraft.durum === Status.GAYRI_FAAL ? 'bg-red-500 shadow-red-500/30' : 'bg-green-500 shadow-green-500/30'}`}></div>
    
    <span className="text-3xl font-black tracking-tighter">
      {(() => {
        const dStr = String(aircraft.durum || '').toUpperCase();
        const dAyr = String(aircraft.durumAyrintisi || '').toUpperCase();
        const combined = `${dStr} ${dAyr}`.trim();

        if (combined.includes('FIREBOSS GÖREVİ YAPAMAZ') || combined.includes('FIREBOSS GOREVI YAPAMAZ') || combined.includes('YANGIN GÖREVİ YAPAMAZ') || combined.includes('YANGIN GOREVI YAPAMAZ')) {
          return (
            <>
              <span className="text-green-600 font-black">FAAL </span>
              <span className="text-red-600 font-black">(FIREBOSS GÖREVİ YAPAMAZ)</span>
            </>
          );
        }
        if (aircraft.durum === Status.GAYRI_FAAL || dStr.includes('GAYRI FAAL') || dStr.includes('GAYRİ FAAL')) {
          const cleanAyr = stripBakimParenthetical(aircraft.durumAyrintisi);
          return <span className="text-red-600 font-black">GAYRI FAAL {cleanAyr ? `(${cleanAyr})` : ''}</span>;
        }
        if (aircraft.durum === Status.FAAL || dStr === 'FAAL') {
          return <span className="text-green-600 font-black">FAAL</span>;
        }
        return <span className="text-red-600 font-black">{aircraft.durum}</span>;
      })()}
    </span>
  </div>
                 <div className="space-y-4">
                    <div className="flex items-center text-[11px] font-bold text-gray-400 uppercase tracking-widest">
                       <span className="mr-2 opacity-50">BAŞLANGIÇ:</span>
                       <span className="text-gray-700">{aircraft.durumBaslangic ? aircraft.durumBaslangic.split('-').reverse().join('.') : '-'}</span>
                    </div>

                    {(() => {
                      if (!isBakimStatusValue(aircraft.durumAyrintisi)) return null;
                      const resolvedRaw = resolveLatestBakimTuruFromEnvanterLog(
                        envanterLog,
                        aircraft.kuyrukNo,
                        undefined,
                        aircraft.bakimTuru,
                        aircraft.durumAyrintisi
                      );
                      const bakimItems = parseBakimTuruItems(resolvedRaw, aircraft.tip);
                      if (bakimItems.length === 0) return null;

                      return (
                        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 shadow-sm">
                          <button
                            type="button"
                            onClick={() => setIsBakimDetailExpanded(prev => !prev)}
                            className="w-full flex items-center justify-between gap-3 text-left"
                          >
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[10px] font-black uppercase tracking-wider">
                                BAKIM DETAYI GÖR
                              </span>
                              <span className="text-[11px] font-black text-amber-900 uppercase tracking-wider">
                                {bakimItems.length} KALEM
                              </span>
                            </div>
                            {isBakimDetailExpanded ? (
                              <ChevronUp className="w-4 h-4 text-amber-800 shrink-0" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-amber-800 shrink-0" />
                            )}
                          </button>

                          {isBakimDetailExpanded && (
                            <ul className="mt-3 pt-3 border-t border-amber-200/80 space-y-1.5">
                              {bakimItems.map((item, idx) => (
                                <li key={`${item}-${idx}`} className="flex items-start gap-2 text-[11px] font-bold text-amber-950 bg-white/80 border border-amber-200/60 rounded-xl px-3 py-2">
                                  <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-900 font-black text-[10px] flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <span className="leading-snug">{item}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })()}

                    {isLoadingOPL ? (
                      <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4 animate-pulse">
                        <div className="h-3 w-32 bg-gray-200 rounded mb-2"></div>
                        <div className="h-4 w-full bg-gray-100 rounded"></div>
                      </div>
                    ) : oplAlerts.length > 0 && (
                      <div className="bg-red-50/50 border border-red-100 rounded-2xl p-4 shadow-sm">
                        <h4 className="text-[10px] font-black text-red-800 uppercase tracking-widest mb-2 flex items-center">
                          <svg className="w-4 h-4 mr-1.5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" strokeWidth={2.5}/></svg>
                          BİLDİRİMLER
                        </h4>
                        <ul className="space-y-1">
                          {oplAlerts.map((alert, idx) => (
                            <li key={idx} className="text-[12px] font-bold text-red-900 flex items-start">
                              <span className="mr-1.5 mt-1.5 w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0"></span>
                              {alert}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* GÖREVLİ UÇUŞ EKİBİ (PİLOTLAR VE TEKNİSYENLER) */}
                    <div className="bg-gradient-to-br from-emerald-50/80 via-teal-50/40 to-slate-50 border-2 border-emerald-200/90 rounded-2xl p-4 shadow-sm transition-all">
                      <div className={`flex flex-wrap items-center justify-between gap-2 ${isCrewExpanded ? 'mb-3 pb-2.5 border-b border-emerald-200/80' : ''}`}>
                        <div 
                          onClick={() => setIsCrewExpanded(prev => !prev)}
                          className="flex items-center gap-2 cursor-pointer select-none group flex-1 min-w-[200px]"
                        >
                          <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-sm group-hover:bg-emerald-800 transition-colors">
                            <Users className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                              <span>GÖREVLİ UÇUŞ EKİBİ</span>
                              <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-full border border-emerald-300/80">
                                YOKLAMA SİSTEMİ
                              </span>
                            </h4>
                            <div className="text-[10px] font-bold text-emerald-850 flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-emerald-650" />
                              <span>Görev Yeri / Konum: {crew.dutyLocationLabel || aircraft.konum || 'ANKARA'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {(isCrewSyncing || !hasLiveYoklamaSynced()) && (
                            <span className="text-[10px] font-black bg-amber-500/90 text-white px-2.5 py-1 rounded-lg shadow-2xs flex items-center gap-1.5 animate-pulse">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              Canlı Yoklama Yükleniyor...
                            </span>
                          )}
                          {crew.pilots.length > 0 && (
                            <span className="text-[10px] font-black bg-emerald-700 text-white px-2.5 py-1 rounded-lg shadow-2xs">
                              {crew.pilots.length} Pilot
                            </span>
                          )}
                          {crew.technicians.length > 0 && (
                            <span className="text-[10px] font-black bg-amber-600 text-white px-2.5 py-1 rounded-lg shadow-2xs">
                              {crew.technicians.length} Teknisyen
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              setIsCrewSyncing(true);
                              await syncYoklamaData();
                              setCrew(getAircraftCrew(aircraft));
                              setIsCrewSyncing(false);
                            }}
                            disabled={isCrewSyncing}
                            title="Yoklama sistemini anlık yenile"
                            className="p-1.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-850 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isCrewSyncing ? 'animate-spin' : ''}`} />
                          </button>
                          
                          {/* Açılır / Kapanır Aşağı Ok Butonu */}
                          <button
                            type="button"
                            onClick={() => setIsCrewExpanded(prev => !prev)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-black transition-all shadow-xs cursor-pointer ml-0.5"
                            title={isCrewExpanded ? "Ekip Listesini Gizle" : "Ekip Listesini Göster"}
                          >
                            <span>{isCrewExpanded ? "Kapat" : "Ekibi Gör"}</span>
                            {isCrewExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isCrewExpanded && (
                        <>
                          {crew.allPersonnel.length === 0 ? (
                            <div className="bg-white/80 border border-dashed border-emerald-300/80 rounded-xl p-3 text-center">
                              <p className="text-xs font-bold text-emerald-950">Bu hava aracına bağlı aktif görev kaydı bulunmuyor.</p>
                              <p className="text-[10px] text-emerald-700 mt-0.5">Yoklama sisteminde bu birim ve konuma henüz aktif görev atanmamış veya mesai durumunda olabilir.</p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {/* Pilotlar Kolonu */}
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 px-1">
                                  <span>👨‍✈️ PİLOTLAR ({crew.pilots.length})</span>
                                </div>
                                {crew.pilots.length === 0 ? (
                                  <div className="text-[11px] font-semibold text-gray-400 italic bg-white/60 p-2.5 rounded-xl border border-gray-100">
                                    Görevli pilot atanmadı
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {crew.pilots.map((pilot, idx) => (
                                      <div key={idx} className="bg-white rounded-xl p-2.5 border border-emerald-200/80 shadow-2xs flex items-center gap-2.5">
                                        <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-800 font-black text-xs flex items-center justify-center shrink-0 border border-emerald-300 overflow-hidden">
                                          {pilot.photoUrl ? (
                                            <img
                                              src={pilot.photoUrl}
                                              alt={pilot.fullName}
                                              referrerPolicy="no-referrer"
                                              className="w-full h-full object-cover"
                                              onError={(e) => {
                                                (e.currentTarget as HTMLElement).style.display = 'none';
                                              }}
                                            />
                                          ) : (
                                            pilot.fullName.charAt(0)
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="font-black text-xs text-gray-900 leading-snug break-words">{pilot.fullName}</div>
                                          {pilot.rank && isNaN(Number(pilot.rank)) && (
                                            <div className="text-[10px] font-semibold text-emerald-700 truncate">{pilot.rank}</div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Teknisyenler Kolonu */}
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-950 px-1">
                                  <span>🔧 TEKNİSYENLER ({crew.technicians.length})</span>
                                </div>
                                {crew.technicians.length === 0 ? (
                                  <div className="text-[11px] font-semibold text-gray-400 italic bg-white/60 p-2.5 rounded-xl border border-gray-100">
                                    Görevli teknisyen atanmadı
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {crew.technicians.map((tech, idx) => (
                                      <div key={idx} className="bg-white rounded-xl p-2.5 border border-amber-200/80 shadow-2xs flex items-center gap-2.5">
                                        <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-900 font-black text-xs flex items-center justify-center shrink-0 border border-amber-300 overflow-hidden">
                                          {tech.photoUrl ? (
                                            <img
                                              src={tech.photoUrl}
                                              alt={tech.fullName}
                                              referrerPolicy="no-referrer"
                                              className="w-full h-full object-cover"
                                              onError={(e) => {
                                                (e.currentTarget as HTMLElement).style.display = 'none';
                                              }}
                                            />
                                          ) : (
                                            tech.fullName.charAt(0)
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="font-black text-xs text-gray-900 leading-snug break-words">{tech.fullName}</div>
                                          {tech.rank && isNaN(Number(tech.rank)) && (
                                            <div className="text-[10px] font-semibold text-amber-700 truncate">{tech.rank}</div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="min-h-[140px] bg-white p-5 rounded-2xl border border-gray-200 text-gray-500 text-[13px] font-medium leading-relaxed shadow-sm italic whitespace-pre-wrap">
                      {cleanDescription(aircraft.aciklama) ? aircraft.aciklama : "--"}
                    </div>
                 </div>
              </div>
              
              <div className="mt-8 flex flex-wrap justify-end gap-3">
                 <button 
                   onClick={() => {
                     if (onViewHistory) {
                       onViewHistory(() => setIsHistoryOpen(true));
                     } else {
                       setIsHistoryOpen(true);
                     }
                   }}
                   className="px-6 py-3 text-[11px] font-black text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg transition-all uppercase tracking-widest border border-emerald-300/60 shadow-sm flex items-center space-x-1.5"
                 >
                   <svg className="w-4 h-4 text-emerald-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                   </svg>
                   <span>ARIZA / BAKIM GEÇMİŞİ</span>
                 </button>
                 <button 
                   onClick={() => onViewLogs(() => setIsLogRecordsOpen(true))}
                   className="px-8 py-3 text-[11px] font-black text-gray-500 bg-gray-100 hover:bg-gray-200 rounded-lg transition-all uppercase tracking-widest"
                 >
                   GÜNCELLE
                 </button>
                 <button onClick={onEdit} className="px-10 py-3 text-[11px] font-black text-white bg-[#1b5e20] hover:bg-[#154d1a] rounded-lg transition-all shadow-xl uppercase tracking-widest border border-emerald-900/30">DÜZENLE</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isLogRecordsOpen && (
        <LogRecordsModal 
          aircraft={aircraft} 
          onClose={() => setIsLogRecordsOpen(false)} 
        />
      )}

      {isHistoryOpen && (
        <MaintenanceHistoryModal
          aircraft={aircraft}
          activities={activities}
          envanterLog={envanterLog}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}
    </>
  );
};

export default AircraftDetailModal;
