import { SheetConfig, Aircraft, Status, StatusType, DailyStatusCode, OPLItem } from '../types';
import { getCallSignByTail, MOCK_AIRCRAFT, YAKIT_SCRIPT_URL, YAKIT_SHEET_ID, LOG_SCRIPT_URL, MAIL_LOG_SHEET_ID, BELL_SCRIPT_URL, AT802_SCRIPT_URL, T70_SCRIPT_URL, B360_SCRIPT_URL, C650_SCRIPT_URL } from '../constants';

/**
 * Durum metinlerini analiz ederek faaliyet kodunu belirler.
 */
export const analyzeStatus = (item: any): { code: DailyStatusCode, interpretation: string } => {
  if (!item) return { code: 'F', interpretation: 'FAAL' };
  
  const getVal = (keys: string[]) => {
    for (const key of keys) {
      if (item[key] !== undefined && item[key] !== null && item[key] !== '') return String(item[key]);
    }
    return '';
  };

  const durumStr = (getVal(['durum', 'Durum', 'DURUM', 'N', 'n', 'B', 'b']) || '').toLocaleUpperCase('tr-TR').trim();
  const detail = (getVal(['durumAyrintisi', 'Durum Ayrıntısı', 'DURUM AYRINTISI', 'O', 'o', 'C', 'c', 'durum_ayrintisi']) || '').trim();
  const detailUpper = detail.toLocaleUpperCase('tr-TR');
  const desc = (getVal(['aciklama', 'Açıklama', 'AÇIKLAMA', 'P', 'p', 'D', 'd', 'aciklama']) || '').trim();
  const descUpper = desc.toLocaleUpperCase('tr-TR');
  const fullTextUpper = `${durumStr} ${detailUpper} ${descUpper}`;

  const tipUpper = (getVal(['tip', 'platformTipi', 'cagriKodu', 'kuyrukNo']) || '').toLocaleUpperCase('tr-TR');
  const cagriStr = String(item.cagriKodu || '');
  const kuyrukStr = String(item.kuyrukNo || '');
  const isAT802 = tipUpper.includes('802') || tipUpper.includes('AT-802') || tipUpper.includes('AT802') ||
                  kuyrukStr.startsWith('OR-20') ||
                  cagriStr.startsWith('ORMAN-2') || cagriStr.startsWith('ORMAN-3') || cagriStr.startsWith('ORMAN-4');

  // Direct code check
  if ((item.analizKodu === 'FY' || item.assignedCode === 'FY') && isAT802) {
    return { code: 'FY', interpretation: 'FAAL FIREBOSS GÖREVİ YAPAMAZ' };
  }

  // FIREBOSS / FY DURUM KONTROLÜ - SADECE AT-802 İÇİN GEÇERLİDİR
  const isFYKeyword = (t: string) => {
    if (!isAT802 || !t) return false;
    if (t.includes('FY') || t.includes('FIREBOSS') || t.includes('FIRE BOSS') || t.includes('SU ATMA')) {
      if (
        t.includes('YAPAMAZ') || t.includes('YAPAMIYOR') || 
        t.includes('GÖREVİ') || t.includes('GOREVI') || 
        t.includes('GÖREV') || t.includes('GOREV') || 
        t.includes('FY') || t.includes('SADECE DÜZ') || t.includes('DUZ UCUS')
      ) {
        return true;
      }
    }
    return false;
  };

  // Explicit FAAL Check: If main status is explicitly 'FAAL' or 'F' or starts with 'FAAL'
  const isFaal = (durumStr.includes('FAAL') && !durumStr.includes('GAYRİ') && !durumStr.includes('GAYRI')) || durumStr === 'F';
  
  if (isFaal) {
    // Sadece AT-802 ise FY kontrolü yap
    if (isAT802 && isFYKeyword(fullTextUpper)) {
      return { code: 'FY', interpretation: 'FAAL FIREBOSS GÖREVİ YAPAMAZ' };
    }
    if (detailUpper.includes('KARMA') || detailUpper.includes('HEM FAAL') || descUpper.includes('KARMA') || descUpper.includes('HEM FAAL')) {
      return { code: 'K', interpretation: 'KARMA GÜN' };
    }
    // Ana durum FAAL ise ve FY/Karma yoksa doğrudan FAAL ('F')
    return { code: 'F', interpretation: 'FAAL' };
  }

  const normalizeTurkish = (str: string): string => {
    return str
      .replace(/İ/g, "I")
      .replace(/ı/g, "I")
      .replace(/Ğ/g, "G")
      .replace(/ğ/g, "G")
      .replace(/Ü/g, "U")
      .replace(/ü/g, "U")
      .replace(/Ş/g, "S")
      .replace(/ş/g, "S")
      .replace(/Ö/g, "O")
      .replace(/ö/g, "O")
      .replace(/Ç/g, "C")
      .replace(/ç/g, "C");
  };

  const findCodeInText = (text: string): { code: DailyStatusCode, interpretation: string } | null => {
    const t = text.toLocaleUpperCase('tr-TR');
    if (!t) return null;
    
    const n = normalizeTurkish(t);

    const exactMap: Record<string, { code: DailyStatusCode, interpretation: string }> = {
      'B': { code: 'B', interpretation: 'BAKIM' },
      'BB': { code: 'BB', interpretation: 'BAKIM BEKLER' },
      'TBU': { code: 'TBU', interpretation: 'TEKNİK BÜLTEN UYGULAMASI' },
      'KM': { code: 'KM', interpretation: 'KABUL MUAYENESİ' },
      'A': { code: 'A', interpretation: 'ARIZA' },
      'PB': { code: 'PB', interpretation: 'PARÇA BEKLER' },
      'ÖB': { code: 'ÖB', interpretation: 'ÖZEL ALET BEKLER' },
      'OB': { code: 'ÖB', interpretation: 'ÖZEL ALET BEKLER' },
      'KK': { code: 'KK', interpretation: 'KAZA KIRIM' },
      'X': { code: 'X', interpretation: 'OLMADIĞI GÜNLER' },
      'TB': { code: 'TB', interpretation: 'TECRÜBE BEKLER' }
    };
    if (isAT802) {
      exactMap['FY'] = { code: 'FY', interpretation: 'FAAL FIREBOSS GÖREVİ YAPAMAZ' };
    }

    if (exactMap[t]) return exactMap[t];

    if (isAT802 && (n.includes('FIREBOSS') || n.includes('FIRE BOSS') || n.includes('FY'))) {
      if (n.includes('YAPAMAZ') || n.includes('GOREV') || n.includes('FY') || n.includes('SADECE DUZ')) {
        return { code: 'FY', interpretation: 'FAAL FIREBOSS GÖREVİ YAPAMAZ' };
      }
    }

    if (n.startsWith('BAKIM BEKLER')) return { code: 'BB', interpretation: 'BAKIM BEKLER' };
    if (n.startsWith('BAKIM')) return { code: 'B', interpretation: 'BAKIM' };
    if (n.includes('TEKNIK BULTEN') || n.includes('TBU')) return { code: 'TBU', interpretation: 'TEKNİK BÜLTEN UYGULAMASI' };
    if (n.includes('BAKIM BEKLER') || n === 'BB') return { code: 'BB', interpretation: 'BAKIM BEKLER' };
    if (n.includes('BAKIM')) return { code: 'B', interpretation: 'BAKIM' };
    if (n.includes('OZEL ALET') || n === 'OB') return { code: 'ÖB', interpretation: 'ÖZEL ALET BEKLER' };
    if (n.includes('PARCA BEKLER') || n === 'PB') return { code: 'PB', interpretation: 'PARÇA BEKLER' };
    if (n.includes('TECRUBE BEKLER') || n === 'TB' || n.includes('TECRUBE') || n.includes('TEST')) return { code: 'TB', interpretation: 'TECRÜBE BEKLER' };
    if (n.includes('KABUL MUAYENE') || n === 'KM') return { code: 'KM', interpretation: 'KABUL MUAYENESİ' };
    if (n.includes('KAZA KIRIM') || n === 'KK') return { code: 'KK', interpretation: 'KAZA KIRIM' };
    if (n.includes('OLMADIGI GUNLER') || n === 'X') return { code: 'X', interpretation: 'OLMADIĞI GÜNLER' };
    if (n.includes('ARIZA') || n.includes('ARZ') || n === 'A' || n.includes('OVERSPEED') || n.includes('NG')) return { code: 'A', interpretation: 'ARIZA' };
    
    return null;
  };

  // Adım 1: Durum Ayrıntısı
  const detailMatch = findCodeInText(detail);
  if (detailMatch) return detailMatch;

  // Adım 2: Durum
  const durumMatch = findCodeInText(durumStr);
  if (durumMatch) return durumMatch;

  const isGayriFaalStatus = durumStr.includes('GAYRİ') || durumStr.includes('GAYRI') || durumStr.includes('GF') || durumStr === 'G.FAAL' || durumStr.includes('ARIZA') || durumStr.includes('ARZ') || durumStr === 'A';
  if (isGayriFaalStatus) {
    return { code: 'A', interpretation: 'ARIZA' };
  }

  // Adım 3: Açıklama
  const descMatch = findCodeInText(desc);
  if (descMatch) return descMatch;

  // Adım 4: Karma Kontrolü
  if (detailUpper.includes('KARMA') || detailUpper.includes('HEM FAAL') || descUpper.includes('KARMA') || descUpper.includes('HEM FAAL')) {
    return { code: 'K', interpretation: 'KARMA GÜN' };
  }

  return { code: 'F', interpretation: 'FAAL' };
};

/**
 * Saat değerini HH:mm formatına çevirir
 */
export const formatToHHMM = (totalHours: number | null, aircraftType?: string): string => {
  if (totalHours === null) return '-';
  
  // Specific types should remain as decimal (with comma) for both Useful Hours and Airframe Hours
  const cleanTip = (aircraftType || '').toUpperCase().replace(/[\s-]/g, '');
  if (cleanTip.includes('B360') || cleanTip.includes('C650') || cleanTip.includes('BELL') || cleanTip.includes('B429')) {
    // Preserve at least 1, up to 2 decimal places to respect "ham veri" (raw data) as requested.
    let s = totalHours.toFixed(2);
    if (s.endsWith('.00')) {
      s = totalHours.toFixed(1);
    } else if (s.endsWith('0')) {
      s = totalHours.toFixed(1);
    }
    return s.replace('.', ',');
  }
  
  // Standard conversion for others: convert decimals (e.g. 1692.5) to HH:mm format (1692:30)
  const positiveHours = Math.abs(totalHours);
  const hours = Math.floor(positiveHours);
  // Using Math.round to avoid 5:59 due to floating point precision issues (e.g. 0.999999)
  const minutes = Math.round((positiveHours - hours) * 60);
  
  const finalHours = minutes === 60 ? hours + 1 : hours;
  const finalMinutes = minutes === 60 ? 0 : minutes;
  
  const sign = totalHours < 0 ? '-' : '';
  
  return `${sign}${finalHours}:${finalMinutes.toString().padStart(2, '0')}`;
};

/**
 * Hücre değerini sayısal saate çevirir
 */
export const parseSingleCellToHour = (val: any, aircraftType: string): number | null => {
  if (val === undefined || val === null || val === "" || val === "0" || val === "00:00") return null;

  // 1. Handle ISO string from Sheets duration (e.g. 1900-01-05T13:53:04.000Z)
  if (typeof val === 'string' && val.includes('T') && val.includes('Z')) {
    const s = val.trim();
    const match = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
    if (match) {
      const y = parseInt(match[1]);
      const m = parseInt(match[2]);
      const d = parseInt(match[3]);
      const hh = parseInt(match[4]);
      const mm = parseInt(match[5]);
      const ss = parseInt(match[6]);

      let totalDays = 0;
      const isLeap = (yr: number) => (yr % 4 === 0 && yr % 100 !== 0) || (yr % 400 === 0);
      const daysInMonth = (month: number, year: number) => {
        if (month === 2) return isLeap(year) ? 29 : 28;
        if ([4, 6, 9, 11].includes(month)) return 30;
        return 31;
      };

      if (y === 1899 && m === 12) {
        totalDays = d - 30;
      } else if (y >= 1900) {
        totalDays = 1; // Dec 31 1899
        for (let yr = 1900; yr < y; yr++) {
          totalDays += isLeap(yr) ? 366 : 365;
          if (yr === 1900) totalDays += 1;
        }
        for (let mon = 1; mon < m; mon++) {
          totalDays += daysInMonth(mon, y);
        }
        totalDays += d;
        if (y === 1900 && m > 2) totalDays += 1;
      }
      
      return totalDays * 24 + hh + mm / 60 + ss / 3600;
    }
  }

  // 2. Handle number (could be fraction of days or absolute hours)
  if (typeof val === 'number') {
    if (val <= 0) return null;
    let n = val;

    const cleanTip = (aircraftType || '').toUpperCase().replace(/[\s-]/g, '');
    const isDecimalType = cleanTip.includes('B360') || 
                          cleanTip.includes('C650') || 
                          cleanTip.includes('BELL') ||
                          cleanTip.includes('B429');

    // Heuristic: If it's a small decimal fraction (0 < n < 1), it's likely a day fraction (time of day)
    // If it's > 400 it's likely absolute hours. 
    // BUT some maintenance intervals are short (e.g. 40, 100).
    // Let's use a smarter check: if it comes from a sheet where duration is used, we usually get a fraction.
    if (n > 0 && n < 400 && n % 1 !== 0 && !isDecimalType) {
       // Only convert if it doesn't look like a manual decimal entry (e.g. 1.1 might be 1.1 hours or 1.1 days?)
       // Actually most absolute hours in these logs are either integers or specific decimals like .1, .2, .5
       // Day fractions from Sheets usually have many decimal places.
       const s = String(n);
       if (s.split('.')[1]?.length > 4) {
         n = n * 24;
       }
    }
    return n;
  }

  // 3. Handle string (HH:mm or decimal with comma/dot)
  if (typeof val === 'string') {
    let s = val.trim();
    const sUpper = s.toUpperCase();
    if (s === '' || s === '-' || s === '0' || s === '00:00' || sUpper === 'N/A' || sUpper === 'YOK') return null;

    // Reject date strings (e.g. 5/12/2027, 24.12.2026, 2026-11-26) so they are never parsed as hours
    if (s.includes('/') || /^\d{1,4}[\/\.\-]\d{1,2}[\/\.\-]\d{2,4}(\s|$)/.test(s)) {
      return null;
    }

    if (s.includes(':')) {
      const parts = s.split(':').map(Number);
      if (parts.length >= 2 && parts.every(p => !isNaN(p))) {
        return (parts[0] || 0) + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
      }
      return null;
    }

    // Replace Turkish separators: 1.728,5 -> 1728.5
    if (s.includes('.') && s.includes(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (s.includes(',')) {
      s = s.replace(',', '.');
    }

    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    const n = parseFloat(s);
    if (!isNaN(n)) return n;
  }

  return null;
};

export const formatGovdeHour = (val: any, aircraftType: string): string => {
  const deepFlatten = (v: any): any => {
    if (Array.isArray(v)) return v.length > 0 ? deepFlatten(v[0]) : null;
    return v;
  };
  
  const raw = deepFlatten(val);
  if (raw === undefined || raw === null || String(raw).trim() === "" || String(raw).trim() === "0") return "-";
  
  const s = String(raw).trim();

  // For AT-802, if it looks like a date or a shifted duration, we must parse and correct it
  if (aircraftType === 'AT-802') {
    const parsed = parseSingleCellToHour(raw, aircraftType);
    if (parsed !== null) {
      return formatToHHMM(parsed, aircraftType);
    }
    return s;
  }

  const parsed = parseSingleCellToHour(raw, aircraftType);
  if (parsed !== null) {
    return formatToHHMM(parsed, aircraftType);
  }
  return s;
};

const formatValueToString = (val: any): string => {
  if (val === undefined || val === null) return '-';
  if (Array.isArray(val)) return formatValueToString(val[0]);
  return String(val).trim() || '-';
};

const formatDateIfISO = (val: any): string => {
  if (!val) return '-';
  
  if (val instanceof Date) {
    const d = val;
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}.${month}.${year}`;
    }
  }

  const s = formatValueToString(val);
  if (s === '-' || s === '') return '-';
  
  // If it's already in DD.MM.YYYY format, return it
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(s)) return s;
  
  // Handle YYYY-MM-DD (optionally with time)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`;
  }

  // Handle DD.MM.YYYY HH:mm:ss
  const dotMatch = s.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (dotMatch) {
    return `${dotMatch[1]}.${dotMatch[2]}.${dotMatch[3]}`;
  }

  // Handle MM/DD/YYYY or DD/MM/YYYY
  if (s.includes('/')) {
    const parts = s.split(' ')[0].split('/');
    if (parts.length === 3) {
      let day, month, year;
      if (parts[2].length === 4) { // month/day/year
        month = parts[0].padStart(2, '0');
        day = parts[1].padStart(2, '0');
        year = parts[2];
      } else { // day/month/year?
        day = parts[0].padStart(2, '0');
        month = parts[1].padStart(2, '0');
        year = parts[2];
      }

      if (parseInt(month) > 12) { // swap if it looks like dd/mm
        const tmp = month;
        month = day;
        day = tmp;
      }
      return `${day}.${month}.${year}`;
    }
  }

  if (s.includes('T') && s.includes('Z')) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}.${month}.${year}`;
    }
  }

  return s;
};

export const proxyFetch = async (url: string, body: any, options?: { method?: 'GET' | 'POST' }) => {
  const method = options?.method || 'POST';
  // 1. Try local proxy first (AI Studio environment)
  // This is preferred in AI Studio to avoid CORS and handle redirects server-side
  try {
    const response = await fetch('/api/proxy', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url, body, method }),
    });

    if (response.ok) {
      const result = await response.json();
      return result.data;
    }
    // If it's a 404, we are likely on Netlify/Vercel without the backend
    if (response.status === 404) {
      console.log('Proxy endpoint not found (likely on Netlify), falling back to direct fetch.');
    } else {
      console.warn(`Proxy returned error ${response.status}, falling back to direct fetch.`);
    }
  } catch (error) {
    // console.log('Local proxy call failed, will try direct fetch.');
  }

  // 2. Fallback to direct fetch (Netlify/Production environment)
  try {
    let targetUrl = url.trim();
    let fetchOpts: RequestInit = { redirect: 'follow' };

    if (method === 'GET') {
      fetchOpts.method = 'GET';
      if (body && typeof body === 'object') {
        const params = new URLSearchParams();
        Object.keys(body).forEach(k => {
          if (body[k] !== undefined && body[k] !== null) params.append(k, String(body[k]));
        });
        targetUrl = targetUrl.includes('?') ? `${targetUrl}&${params.toString()}` : `${targetUrl}?${params.toString()}`;
      }
    } else {
      fetchOpts.method = 'POST';
      fetchOpts.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
      fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    const response = await fetch(targetUrl, fetchOpts);

    if (!response.ok) {
      console.warn(`Direct Fetch HTTP ${response.status} for ${url}`);
      return { success: false, status: response.status, data: [] };
    }

    const text = await response.text();
    try {
      const json = JSON.parse(text);
      return json;
    } catch (e) {
      return text;
    }
  } catch (error) {
    console.warn('Direct Fetch Error (Netlify Fallback):', error);
    return { success: false, data: [], error: String(error) };
  }
};

export const fetchAircraftDataFromAppsScript = async (url: string, config: SheetConfig, retries = 3): Promise<Partial<Aircraft>[]> => {
  const cleanUrl = url?.trim();
  if (!cleanUrl || !cleanUrl.startsWith('http')) {
    console.warn(`Geçersiz veya boş Apps Script URL'si (${config.aircraftType}). Lütfen konfigürasyonu kontrol edin.`);
    return [];
  }
  if (!cleanUrl.includes('script.google.com/macros/')) {
    console.error(`Hatalı URL Formatı (${config.aircraftType}): Lütfen Google Sheets URL'si yerine Google Apps Script Web App URL'sini girin. URL: ${cleanUrl}`);
    return [];
  }

  let data: any[] = [];
  let at802HeaderRaw: any[][] | null = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const mainReq = proxyFetch(cleanUrl, {
        sheetId: config.sheetId,
        sheetName: config.sheetName || '',
        mapping: config.mapping,
        action: 'getAircraftData',
        aircraftType: config.aircraftType,
        fetchTechnicalDetails: config.aircraftType === 'AT-802'
      });

      const rawReq = config.aircraftType === 'AT-802'
        ? proxyFetch(cleanUrl, {
            sheetId: config.sheetId,
            sheetName: config.sheetName || 'GÜNLÜK DURUM',
            range: 'A1:AZ30',
            action: 'getRawData'
          }).catch(() => null)
        : Promise.resolve(null);

      const [result, rawRes] = await Promise.all([mainReq, rawReq]);
      if (Array.isArray(rawRes) && rawRes.length >= 3) {
        at802HeaderRaw = rawRes;
      }
      
      const resList = (result && (result.success || result.status === 'success') && Array.isArray(result.data)) 
        ? result.data 
        : (Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []));
      
      if (resList && resList.length > 0) {
        data = resList;
        break;
      }
      
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1000));
      }
    } catch (err) {
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1000));
      }
    }
  }

  if (data.length === 0) {
    return [];
  }

  // AT-802 için GÜNLÜK DURUM sayfasının 2. satır başlıklarından sütunları dinamik çözümle
  const at802HeaderMap = new Map<string, any>();
  if (config.aircraftType === 'AT-802' && at802HeaderRaw && at802HeaderRaw.length >= 3) {
    const headerRow = (at802HeaderRaw[1] || []).map((h: any) =>
      String(h || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('tr-TR')
    );

    const findCol = (predicate: (h: string, idx: number) => boolean, fallback: number): number => {
      const idx = headerRow.findIndex((h, i) => predicate(h, i));
      return idx !== -1 ? idx : fallback;
    };

    const kNoCol = findCol(h => h.includes('KUYRUK'), 1);
    const durumCol = findCol(h => h.includes('DURUM') && !h.includes('SEBEB') && !h.includes('AYRINTI'), 2);
    const detailCol = findCol(h => h.includes('SEBEB') || h.includes('AYRINTI'), 3);
    const konumCol = findCol(h => h.includes('LOKASYON') || h.includes('KONUM'), 4);
    const govdeCol = findCol(h => h.includes('GÖVDE') || h.includes('GOVDE'), 5);
    const aciklamaCol = findCol(h => h.includes('AÇIKLAMA') || h.includes('ACIKLAMA'), 38);
    const yillikCol = findCol(h => h.includes('YILLIK BAKIM') && !h.includes('2 YILLIK'), 34);
    const aylikCol = findCol(h => h.includes('AYLIK') && !h.includes('3 AYLIK'), 12);

    const kalanSaatCols: number[] = [];
    headerRow.forEach((h, idx) => {
      if (h === 'KALAN SAAT' && idx > 0) {
        const prev = headerRow[idx - 1] || '';
        // 25 ve 50 saatlik hat bakımlar faydalı saate dahil edilmez
        if (!/\b(25|50)\s*SAATL[İI]K/.test(prev)) {
          kalanSaatCols.push(idx);
        }
      }
    });
    const effectiveFaydaliCols = kalanSaatCols.length > 0 ? kalanSaatCols : [21, 23, 25, 27, 29, 31, 33];

    for (let r = 2; r < at802HeaderRaw.length; r++) {
      const row = at802HeaderRaw[r];
      if (!Array.isArray(row)) continue;
      const tailRaw = String(row[kNoCol] || '').trim();
      const tailMatch = tailRaw.match(/OR-\d+/i);
      if (!tailMatch) continue;
      const tailKey = tailMatch[0].toUpperCase();
      if (at802HeaderMap.has(tailKey)) continue;

      at802HeaderMap.set(tailKey, {
        durum: row[durumCol],
        durumAyrintisi: row[detailCol],
        konum: row[konumCol],
        govdeUcusSaati: row[govdeCol],
        aciklama: row[aciklamaCol],
        bakimTakvimTarih: row[yillikCol],
        frdsTestDateMain: row[aylikCol],
        faydaliSaat: effectiveFaydaliCols.map(cIdx => row[cIdx])
      });
    }
  }

  const now = new Date();
  const timestamp = now.toLocaleDateString('tr-TR') + ' ' + now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  try {
    return data.map((rawItem: any): Partial<Aircraft> | null => {
      if (!rawItem || typeof rawItem !== 'object') return null;
      let kuyrukNo = String(rawItem.kuyrukNo || '').trim();
      
      // Clean tail number to remove model numbers and Spanish tescil (ignore parenthetical additions)
      const orMatch = kuyrukNo.match(/OR-\d+/i);
      if (orMatch && config.aircraftType === 'AT-802') {
        kuyrukNo = orMatch[0].toUpperCase();
      }
      
      const cleanKuyrukNo = kuyrukNo.toUpperCase();
      const headerOverride = config.aircraftType === 'AT-802' ? at802HeaderMap.get(cleanKuyrukNo) : null;
      const item = headerOverride ? { ...rawItem, ...headerOverride } : rawItem;
      const analysis = analyzeStatus(item);
      
      let finalMinHour: number | null = null;
      let maintenanceHours: { bakimTuru: string, kalanSaat: number }[] = [];

      if (config.aircraftType === 'T-70') {
        const h40 = parseSingleCellToHour(item.bakim40H, 'T-70');
        const h120 = parseSingleCellToHour(item.bakim120H, 'T-70');
        const h480 = parseSingleCellToHour(item.bakim480H, 'T-70');
        const k40 = parseSingleCellToHour(item.bakim40HKalan, 'T-70');
        const k120 = parseSingleCellToHour(item.bakim120HKalan, 'T-70');
        const k480 = parseSingleCellToHour(item.bakim480HKalan, 'T-70');
        
        // finalMinHour should only consider remaining hours (Kalan Saat)
        const validKalanHours = [k40, k120, k480].filter((h): h is number => h !== null);
        finalMinHour = validKalanHours.length > 0 ? Math.min(...validKalanHours) : null;
        
        maintenanceHours = [
          { bakimTuru: 'Bakıma Kalan Saat (40 Saat)', kalanSaat: k40 ?? 0 },
          { bakimTuru: 'Bakıma Kalan Saat (120 Saat)', kalanSaat: k120 ?? 0 },
          { bakimTuru: 'Bakıma Kalan Saat (480 Saat)', kalanSaat: k480 ?? 0 }
        ];
      } else {
        let faydaliRawCells = Array.isArray(item.faydaliSaat) ? item.faydaliSaat.flat(Infinity) : [item.faydaliSaat];
        // Fallback safety: if AT-802 receives full V..AH range (13 cells) without header override, only evaluate KALAN SAAT even columns
        if (config.aircraftType === 'AT-802' && !headerOverride && faydaliRawCells.length >= 13) {
          faydaliRawCells = faydaliRawCells.filter((_, idx) => idx % 2 === 0);
        }
        const validFaydaliHours = faydaliRawCells
          .map(cell => parseSingleCellToHour(cell, config.aircraftType))
          .filter((h): h is number => h !== null);
        finalMinHour = validFaydaliHours.length > 0 ? Math.min(...validFaydaliHours) : null;
        
        // Use decimal for specific types, floor for others (like T-70 if not specified otherwise)
        const isDecimalType = config.aircraftType === 'B-360' || config.aircraftType === 'C-650' || config.aircraftType === 'Bell-429';
        const displayHour = (isDecimalType && finalMinHour !== null) 
          ? finalMinHour 
          : (finalMinHour !== null ? Math.floor(finalMinHour) : null);
          
        maintenanceHours = [{ bakimTuru: 'KALAN', kalanSaat: displayHour || 0 }];
      }

      const parsedGovde = parseSingleCellToHour(item.govdeUcusSaati ?? item.E ?? item.e ?? item[4], config.aircraftType);
      const govdeStr = formatGovdeHour(item.govdeUcusSaati ?? item.E ?? item.e ?? item[4], config.aircraftType);

      const aircraft: Partial<Aircraft> = {
        kuyrukNo: kuyrukNo,
        cagriKodu: getCallSignByTail(kuyrukNo),
        durum: (analysis.code === 'FY') ? Status.FAAL_FIREBOSS_GOREVI_YAPAMAZ : ((analysis.code === 'F' || analysis.code === 'K') ? Status.FAAL : Status.GAYRI_FAAL),
        durumTipi: (analysis.code === 'B' || analysis.code === 'BB' || analysis.code === 'TBU' || analysis.code === 'KM') ? StatusType.BAKIM : 
                   (analysis.code === 'A' || analysis.code === 'PB' || analysis.code === 'ÖB' || analysis.code === 'KK') ? StatusType.ARIZA : StatusType.NONE,
        durumAyrintisi: String(item.durumAyrintisi || '-'),
        konum: String(item.konum || 'ANKARA'),
        faydaliSaat: finalMinHour, 
        govdeUcusSaati: govdeStr,
        govdeUcusSaatiRaw: parsedGovde,
        aciklama: String(item.aciklama || ''),
        guncellemeTarihi: timestamp,
        durumBaslangic: new Date().toISOString().split('T')[0],
        maintenanceHours: maintenanceHours,
        photos: (function() {
          // Bell-429
          if (cleanKuyrukNo === 'OR-3125') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSvt3kY_8IMmrxMHeZA6by8UcjfIBqYrHXMsA&s'];
          if (cleanKuyrukNo === 'OR-3126') return ['https://www.aeroboek.nl/429/57126_OR3126_2C.png'];
          if (cleanKuyrukNo === 'OR-3127') return ['https://www.aeroboek.nl/429/57127_OR3127_2C.png'];
          if (cleanKuyrukNo === 'OR-3131') return ['https://www.aeroboek.nl/429/57131_OR3131_2C.png'];
          if (cleanKuyrukNo === 'OR-3133') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS4Ix2Vg56aGbtiaEuyeIKn6vxmzUfKeenUdA&s'];
          if (cleanKuyrukNo === 'OR-3192') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTZDPlRVm2GNg92mR_vxy64-OnWbGpSuX4SAg&s'];
          
          // AT-802
          if (cleanKuyrukNo === 'OR-2021') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTL-8GZxuw44CRtssZbFPtEJnBnOpshon3jbQ&s'];
          if (cleanKuyrukNo === 'OR-2022') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRya0ta5-xDnrJFtDhAip3sscgA9EW-MxCRHA&s'];
          if (cleanKuyrukNo === 'OR-2023') return ['https://cdn.plnspttrs.net/25248/or-2023-turkey-ministry-of-forests-air-tractor-at-802a_PlanespottersNet_1463290_c1b1206c5b_o.jpg'];
          if (cleanKuyrukNo === 'OR-2024') return ['https://www.netairspace.cc/photos/OR-2024/Turkey_Ministry_of_Forest/Air_Tractor_AT-802AF_Fire_Boss/LTXE_Karain/photo_588028/medium.jpg?uq=0001'];
          if (cleanKuyrukNo === 'OR-2025') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSwcIOn-Pq1MeMvlD_-fteyqPXOPuijaQWICg&s'];
          if (cleanKuyrukNo === 'OR-2026') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT8rif05gm_jcUO_UEoJk7dK8gfBtHDERys0g&s'];
          if (cleanKuyrukNo === 'OR-2027') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTPGyBLfdgPD6t6vakU_zeOOeLsaTKlxuTffg&s'];
          if (cleanKuyrukNo === 'OR-2028') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSvPc4V_HPLcPw1TqgfhnB5EaSveJB7UzjRsg&s'];
          if (cleanKuyrukNo === 'OR-2029') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ7kN1pPOG7CIqz74KQ954o5Rdcs_IEKKehjA&s'];
          if (cleanKuyrukNo === 'OR-2036') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT_AAtp-RURmWZw2ErwXRPtQ9_mMFkoyZDVYQ&s'];
          if (cleanKuyrukNo === 'OR-2037') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR4UdGU4EmGc6clWyUgjrKbgV20gj1MhxhB2g&s'];
          if (cleanKuyrukNo === 'OR-2038') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSBa8tE1C4927j_K-P1iyvIS7H_39G3ZBI9RQ&s'];
          if (cleanKuyrukNo === 'OR-2030') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS7owB3R6Jnw61F9UDe7ww_vma77LjceWkpGA&s'];
          if (cleanKuyrukNo === 'OR-2031') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS7owB3R6Jnw61F9UDe7ww_vma77LjceWkpGA&s'];
          if (cleanKuyrukNo === 'OR-2039') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS7owB3R6Jnw61F9UDe7ww_vma77LjceWkpGA&s'];
          if (cleanKuyrukNo === 'OR-2040') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS7owB3R6Jnw61F9UDe7ww_vma77LjceWkpGA&s'];



          // T-70
          if (cleanKuyrukNo === 'OR-1018') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSi1OwUDKJ49qRHjiBDnrDS0XCGgYBLKUFaqw&s'];
          if (cleanKuyrukNo === 'OR-1019') return ['https://cdn.plnspttrs.net/37181/or-1019-turkey-ministry-of-forests-tai-t-70-gmh_PlanespottersNet_1793797_54766d7ce5_o.jpg'];
          if (cleanKuyrukNo === 'OR-1020') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTulq5ghRw_RiWWmf_12fo-QxLLQ8OFYi7pww&s'];

          // B-360 & C-650
          if (config.aircraftType === 'B-360') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQxrYd7ZIDto6tE5Th_geHmrHuBt_LpwW5KQA&s'];
          if (config.aircraftType === 'C-650') return ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT4BEPoTgUJXnE7relY8W3lmY7oqRW9_U1OSQ&s'];

          return [`https://picsum.photos/seed/${kuyrukNo}/800/600`];
        })(),
        platformTipi: (function() {
          if (config.aircraftType === 'Bell-429') return 'H';
          if (config.aircraftType === 'T-70') return 'H';
          if (config.aircraftType === 'B-360') return 'SL';
          if (config.aircraftType === 'C-650') return 'SL';
          if (config.aircraftType === 'AT-802') {
             const tail = cleanKuyrukNo;
             if (['OR-2021', 'OR-2022', 'OR-2023', 'OR-2037'].includes(tail)) return 'DA';
             if (['OR-2024', 'OR-2025', 'OR-2026', 'OR-2027', 'OR-2028', 'OR-2029', 'OR-2030', 'OR-2031', 'OR-2039', 'OR-2040'].includes(tail)) return 'SA';
             if (tail === 'OR-2036') return 'DL';
             if (tail === 'OR-2038') return 'SL';
             return 'SA';
          }
          return 'SA';
        })(),
        tip: config.aircraftType,
        assignedCode: analysis.code,
        aiInterpretation: analysis.interpretation,
        sheetId: config.sheetId,
        sheetName: config.sheetName,
        appsScriptUrl: config.appsScriptUrl,
        mapping: config.mapping,
        seriNo: formatValueToString(item.govdeSN ?? item.B ?? item.seriNo),
        motor: config.aircraftType === 'Bell-429' ? '2x Pratt & Whitney PW207D1' : 
               config.aircraftType === 'T-70' ? '2x General Electric T700-TEI-701D' :
               (config.aircraftType === 'B-360' || config.aircraftType === 'C-650') ? undefined :
               formatValueToString(item.motor1SN ?? item.motor),
        uretimYili: (function() {
          const val = String(item.uretimYili || '');
          const match = val.match(/\d{4}/);
          return match ? parseInt(match[0]) : (Number(item.uretimYili) || 0);
        })(),
        gelisTarihi: (function() {
          const mockAc = MOCK_AIRCRAFT.find(a => a.kuyrukNo === kuyrukNo);
          if (mockAc && mockAc.gelisTarihi && mockAc.gelisTarihi !== '-') {
            return mockAc.gelisTarihi;
          }
          return item.gelisTarihi ? formatDateIfISO(item.gelisTarihi) : '-';
        })()
      };

      if (config.aircraftType === 'Bell-429') {
        aircraft.govdeSN = formatValueToString(item.govdeSN);
        aircraft.motor1SN = formatValueToString(item.motor1SN);
        aircraft.motor2SN = formatValueToString(item.motor2SN);
        aircraft.motor1UcusSaati = formatGovdeHour(item.motor1UcusSaati, config.aircraftType);
        aircraft.motor2UcusSaati = formatGovdeHour(item.motor2UcusSaati, config.aircraftType);
        aircraft.bakim50H = formatValueToString(item.bakim50H);
        aircraft.bakimTakvim = formatDateIfISO(item.bakimTakvim);
      } else if (config.aircraftType === 'AT-802') {
        aircraft.acTT = formatValueToString(item.acTT);
        aircraft.landings = formatValueToString(item.landings);
        aircraft.engineStarts = formatValueToString(item.starts || item.engineStarts);
        aircraft.engineFlights = formatValueToString(item.flights || item.engineFlights);
        aircraft.propeller = formatValueToString(item.propeller);
        aircraft.bakimTakvimTarih = formatDateIfISO(item.bakimTakvimTarih);
        
        // Prioritize technical sheet data (item.frdsTestDate or item.frdsTest) over main sheet data
        const techDate = item.frdsTestDate || item.frdsTest;
        const mainDate = (aircraft.kuyrukNo === 'OR-2030' || aircraft.kuyrukNo === 'OR-2031' || aircraft.kuyrukNo === 'OR-2036') 
          ? (item.frdsTestDateAlt || item.frdsTestDateMain)
          : item.frdsTestDateMain;

        if (techDate && techDate !== '-' && techDate !== 'N/A' && techDate !== '') {
          aircraft.frdsTestDate = formatDateIfISO(techDate);
        } else {
          aircraft.frdsTestDate = formatDateIfISO(mainDate);
        }
        
        const techMotor = item.motorRunDate || item.motorCalisma;
        if (techMotor && techMotor !== '-' && techMotor !== 'N/A' && techMotor !== '') {
          aircraft.motorRunDate = formatDateIfISO(techMotor);
        }
      } else if (config.aircraftType === 'T-70') {
        aircraft.govdeSN = formatValueToString(item.govdeSN);
        aircraft.motor1SN = formatValueToString(item.motor1SN);
        aircraft.motor2SN = formatValueToString(item.motor2SN);
        // T-70 için veriyi dönüştürmeden aynen al
        aircraft.govdeUcusSaati = formatValueToString(item.govdeUcusSaati ?? item.E ?? item.e ?? item[4]);
        aircraft.bakim40H = formatValueToString(item.bakim40H);
        aircraft.bakim120H = formatValueToString(item.bakim120H);
        aircraft.bakim480H = formatValueToString(item.bakim480H);
        aircraft.bakimTakvimTarih = formatDateIfISO(item.bakimTakvimTarih);
        
        // T-70 bakıma kalan saatlerin en küçüğünü hesapla
        const k40 = formatGovdeHour(item.bakim40HKalan, 'T-70');
        const k120 = formatGovdeHour(item.bakim120HKalan, 'T-70');
        const k480 = formatGovdeHour(item.bakim480HKalan, 'T-70');
        
        const parseToMins = (val: string) => {
          if (!val || val === '-' || val === 'N/A') return null;
          const parts = val.split(':').map(Number);
          if (parts.length < 2) return null;
          return parts[0] * 60 + parts[1];
        };
        
        const m40 = parseToMins(k40);
        const m120 = parseToMins(k120);
        const m480 = parseToMins(k480);
        
        const validMins = [m40, m120, m480].filter((v): v is number => v !== null);
        
        if (validMins.some(m => m === 0)) {
          aircraft.bakimKalanSaat = "0:00";
          aircraft.faydaliSaat = 0;
        } else if (validMins.length > 0) {
          const minMins = Math.min(...validMins);
          const hh = Math.floor(minMins / 60);
          const mm = minMins % 60;
          aircraft.bakimKalanSaat = `${hh}:${mm.toString().padStart(2, '0')}`;
          aircraft.faydaliSaat = minMins / 60;
        } else {
          aircraft.bakimKalanSaat = formatValueToString(item.bakimKalanSaat);
          aircraft.faydaliSaat = aircraft.bakimKalanSaat && aircraft.bakimKalanSaat !== '-' ? (parseToMins(aircraft.bakimKalanSaat) || 0) / 60 : null;
        }
      } else if (config.aircraftType === 'B-360' || config.aircraftType === 'C-650') {
        aircraft.govdeSN = formatValueToString(item.govdeSN);
        aircraft.motor1SN = formatValueToString(item.motor1SN);
        aircraft.motor2SN = formatValueToString(item.motor2SN);
        aircraft.landings = formatValueToString(item.landings);
        aircraft.bakim200H = formatGovdeHour(item.bakim200H, config.aircraftType);
        aircraft.bakimTakvimTarih = formatDateIfISO(item.bakimTakvimTarih);
      }

      return aircraft;
    }).filter((a): a is Partial<Aircraft> => a !== null);
  } catch (error) {
    console.error(`fetchAircraftDataFromAppsScript Hatası (${config.aircraftType}):`, error);
    if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
      console.error(`Olası CORS hatası veya geçersiz URL. Lütfen Apps Script'in "Herkes" (Anyone) erişimiyle dağıtıldığından emin olun. URL: ${url}`);
    }
    return [];
  }
};

/**
 * ÖPL verilerini Apps Script üzerinden çeker.
 * Google Apps Script'e 'text/plain' olarak gönderim preflight CORS hatalarını önler.
 */
export const fetchOPLData = async (
  scriptUrl: string,
  sheetId: string,
  kuyrukNo: string
): Promise<OPLItem[]> => {
  const cleanUrl = scriptUrl?.trim();
  if (!cleanUrl || !cleanUrl.startsWith('http')) {
    console.warn("fetchOPLData: Geçersiz URL", scriptUrl);
    return [];
  }
  if (!cleanUrl.includes('script.google.com/macros/')) {
    console.error(`fetchOPLData: Hatalı URL Formatı. Lütfen Google Sheets URL'si yerine Google Apps Script Web App URL'sini girin. URL: ${cleanUrl}`);
    return [];
  }
  try {
    const result = await proxyFetch(cleanUrl, {
      action: "getOPLData",
      sheetId,
      kuyrukNo
    });

    const data = (result && (result.success || result.status === 'success') && Array.isArray(result.data)) 
      ? result.data 
      : (Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []));

    if (!data || data.length === 0) {
      return [];
    }

    return data;
  } catch (error) {
    console.error(`fetchOPLData Hatası (${kuyrukNo} - ${scriptUrl}):`, error);
    if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
      console.error(`fetchOPLData: Olası CORS hatası veya geçersiz URL. Lütfen Apps Script'in "Herkes" (Anyone) erişimiyle dağıtıldığından emin olun. URL: ${scriptUrl}`);
    }
    return [];
  }
};

export const fetchAircraftSpecificData = async (
  url: string,
  sheetId: string,
  kuyrukNo: string
): Promise<any> => {
  const cleanUrl = url?.trim();
  if (!cleanUrl || !cleanUrl.startsWith('http')) return { success: false };
  if (!cleanUrl.includes('script.google.com/macros/')) return { success: false };
  try {
    const match = String(kuyrukNo || '').trim().match(/OR-\d+/i);
    const cleanTail = match ? match[0].toUpperCase() : '';
    const isAT802Tail = cleanTail.startsWith('OR-20');

    const specificPromise = proxyFetch(cleanUrl, {
      action: 'getAircraftSpecificData',
      sheetId,
      kuyrukNo
    });

    const propellerRawPromise = isAT802Tail
      ? proxyFetch(cleanUrl, {
          action: 'getRawData',
          sheetId,
          sheetName: `${cleanTail} Genel`,
          range: 'B19'
        }).catch(() => null)
      : Promise.resolve(null);

    const [specificRes, propellerRawRes] = await Promise.all([specificPromise, propellerRawPromise]);

    if (specificRes && specificRes.success && specificRes.data) {
      if ((specificRes.data.propeller === undefined || specificRes.data.propeller === '') && Array.isArray(propellerRawRes) && Array.isArray(propellerRawRes[0])) {
        const b19Val = String(propellerRawRes[0][0] || '').trim();
        if (b19Val) {
          specificRes.data.propeller = b19Val;
        }
      }
    }

    return specificRes;
  } catch (error) {
    console.error("fetchAircraftSpecificData error:", error);
    return { success: false };
  }
};

export const updateAircraftData = async (
  url: string,
  sheetId: string,
  kuyrukNo: string,
  updates: Record<string, any>,
  mapping: any,
  sheetName?: string,
  aircraftType?: string
): Promise<{ success: boolean; message: string }> => {
  const cleanUrl = url?.trim();
  if (!cleanUrl || !cleanUrl.includes('script.google.com/macros/')) return { success: false, message: 'Geçersiz URL formatı.' };
  try {
    const result = await proxyFetch(cleanUrl, {
      action: 'updateAircraftData',
      sheetId,
      sheetName,
      kuyrukNo,
      updates,
      mapping,
      aircraftType
    });
    const message = typeof result.data === 'string' ? result.data : (result.data?.message || result.message || result.error);
    return {
      success: result.success || result.status === 'success' || false,
      message: message || (result.success ? 'Başarıyla güncellendi.' : 'Güncelleme başarısız.')
    };
  } catch (error) {
    console.error('updateAircraftData Hatası:', error);
    return { success: false, message: 'Sunucu bağlantı hatası.' };
  }
};

export const updatePastEnvanterLog = async (
  url: string,
  sheetId: string,
  kuyrukNo: string,
  date: string,
  newHours: string,
  tip?: string,
  konum?: string,
  durum?: string,
  durumAyrintisi?: string,
  aciklama?: string,
  bakimTuru?: string
): Promise<{ success: boolean; message: string }> => {
  const cleanUrl = url?.trim();
  if (!cleanUrl || !cleanUrl.includes('script.google.com/macros/')) return { success: false, message: 'Geçersiz URL formatı.' };
  try {
    const result = await proxyFetch(cleanUrl, {
      action: 'updatePastEnvanterLog',
      sheetId,
      kuyrukNo,
      date,
      newHours,
      tip,
      konum,
      durum,
      durumAyrintisi,
      aciklama,
      bakimTuru
    });
    const message = typeof result.data === 'string' ? result.data : (result.data?.message || result.message || result.error);
    return {
      success: result.success || result.status === 'success' || false,
      message: message || (result.success ? 'Geçmiş gün verisi güncellendi.' : 'Güncelleme başarısız.')
    };
  } catch (error) {
    console.error('updatePastEnvanterLog Hatası:', error);
    return { success: false, message: 'Sunucu bağlantı hatası.' };
  }
};

export interface YakitKaydi {
  tarih: string;
  kuyrukNo: string;
  miktar: number;
  ikmalYeri?: string;
  aciklama?: string;
  faturaNo?: string;
}

export const parseCSV = (csvText: string): string[][] => {
  if (!csvText || typeof csvText !== 'string') return [];
  const lines = csvText.split(/\r?\n/);
  const rows: string[][] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const row: string[] = [];
    let insideQuotes = false;
    let entry = '';
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        insideQuotes = !insideQuotes;
      } else if (char === ',' && !insideQuotes) {
        row.push(entry.trim().replace(/^"|"$/g, ''));
        entry = '';
      } else {
        entry += char;
      }
    }
    row.push(entry.trim().replace(/^"|"$/g, ''));
    rows.push(row);
  }
  return rows;
};

export const fetchYakitData = async (): Promise<YakitKaydi[]> => {
  try {
    const scriptUrls = [YAKIT_SCRIPT_URL, LOG_SCRIPT_URL];
    const actions = ["onGetAdminPanelData", "getYakitData", "getFaaliyetLog", "getLogs", "getFuelData", "getAircraftData", "getData", "read"];
    const sheetNames = ["yakıt kayıtları verisi", "yakit kayitlari verisi", "yakit", ""];

    let rawList: any[] = [];

    const extractList = (res: any): any[] => {
      if (!res) return [];
      if (typeof res === 'string') {
        try {
          const parsed = JSON.parse(res);
          const sub = extractList(parsed);
          if (sub.length > 0) return sub;
        } catch (e) {
          if (res.includes(',') || res.includes('\n')) {
            const parsed = parseCSV(res);
            if (parsed.length > 0) return parsed;
          }
        }
      }
      if (Array.isArray(res)) return res;
      if (res.data) {
        if (Array.isArray(res.data)) return res.data;
        if (typeof res.data === 'string') {
          try {
            const parsed = JSON.parse(res.data);
            const sub = extractList(parsed);
            if (sub.length > 0) return sub;
          } catch (e) {
            const parsed = parseCSV(res.data);
            if (parsed.length > 0) return parsed;
          }
        }
        if (typeof res.data === 'object') {
          if (Array.isArray(res.data.fuelRecords)) return res.data.fuelRecords;
          if (Array.isArray(res.data.yakitKayitlari)) return res.data.yakitKayitlari;
          if (Array.isArray(res.data.envanterLog)) return res.data.envanterLog;
          if (Array.isArray(res.data.data)) return res.data.data;
          if (Array.isArray(res.data.rows)) return res.data.rows;
          if (Array.isArray(res.data.records)) return res.data.records;
          if (Array.isArray(res.data.items)) return res.data.items;
          if (Array.isArray(res.data.logs)) return res.data.logs;
          const vals = Object.values(res.data);
          for (const v of vals) {
            if (Array.isArray(v) && v.length > 0) return v;
          }
        }
      }
      if (Array.isArray(res.fuelRecords)) return res.fuelRecords;
      if (Array.isArray(res.yakitKayitlari)) return res.yakitKayitlari;
      if (Array.isArray(res.envanterLog)) return res.envanterLog;
      if (Array.isArray(res.logs)) return res.logs;
      if (Array.isArray(res.rows)) return res.rows;
      if (Array.isArray(res.records)) return res.records;
      return [];
    };

    // 1. First priority: POST onGetAdminPanelData
    try {
      const pData = await proxyFetch(YAKIT_SCRIPT_URL, { action: "onGetAdminPanelData", payload: null }, { method: 'POST' });
      const list = extractList(pData);
      if (list && list.length > 0) {
        rawList = list;
      }
    } catch (e) {
      // fallback
    }

    // 2. Try POST requests across URLs and actions
    if (rawList.length === 0) {
      for (const url of scriptUrls) {
        if (rawList.length > 0) break;
        for (const action of actions) {
          if (rawList.length > 0) break;
          for (const sName of sheetNames) {
            try {
              const body: any = { action, sheetId: YAKIT_SHEET_ID };
              if (sName) body.sheetName = sName;
              const result = await proxyFetch(url, body, { method: 'POST' });
              const list = extractList(result);
              if (list && list.length > 0) {
                rawList = list;
                break;
              }
            } catch (e) {
              // continue
            }
          }
        }
      }
    }

    // 3. Try GET requests if POST yielded nothing
    if (rawList.length === 0) {
      for (const url of scriptUrls) {
        if (rawList.length > 0) break;
        for (const action of actions) {
          try {
            const result = await proxyFetch(url, { action, sheetId: YAKIT_SHEET_ID, sheetName: "yakıt kayıtları verisi" }, { method: 'GET' });
            const list = extractList(result);
            if (list && list.length > 0) {
              rawList = list;
              break;
            }
          } catch (e) {
            // continue
          }
        }
      }
    }

    // 4. Try direct Google Sheets CSV export URLs
    if (rawList.length === 0) {
      const sheetIdsToTry = [YAKIT_SHEET_ID, "1ifdtoxjdr1U0YmDeeByBEpHbLwEa7OTMoTLbm97WDq", MAIL_LOG_SHEET_ID];
      for (const sheetId of sheetIdsToTry) {
        if (!sheetId) continue;
        if (rawList.length > 0) break;
        const csvUrls = [
          `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`,
          `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`
        ];
        for (const csvUrl of csvUrls) {
          if (rawList.length > 0) break;
          try {
            const result = await proxyFetch(csvUrl, {}, { method: 'GET' });
            const list = extractList(result);
            if (list && list.length > 0) {
              rawList = list;
              break;
            }
          } catch (e) {
            // continue
          }
        }
      }
    }

    if (!Array.isArray(rawList) || rawList.length === 0) return [];

    const parseFuelAmount = (val: any): number => {
      if (typeof val === 'number') return val;
      if (!val) return 0;
      let s = String(val).trim();
      if (!s || s === '-') return 0;
      if (s.includes(',') && s.includes('.')) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else if (s.includes(',')) {
        s = s.replace(',', '.');
      }
      const num = parseFloat(s);
      return isNaN(num) ? 0 : num;
    };

    const items: YakitKaydi[] = rawList.map((row: any) => {
      if (!row) return null;

      if (Array.isArray(row)) {
        let rawTarih = '';
        let faturaNo = '';
        let rawMiktar: any = 0;
        let kNo = '';
        let ikmalYeri = '';
        let aciklama = '';

        if (row.length >= 6) {
          rawTarih = String(row[0] || '').trim();
          faturaNo = String(row[2] || '').trim();
          rawMiktar = row[4];
          kNo = String(row[5] || '').trim();
          ikmalYeri = String(row[10] || row[9] || '').trim();
          aciklama = String(row[6] || row[1] || '').trim();
        }

        if (!kNo || (!kNo.includes('OR-') && !kNo.includes('ORMAN') && !kNo.includes('TC-'))) {
          for (const cell of row) {
            const sCell = String(cell || '').trim();
            const match = sCell.match(/\b(OR-\d{4}|ORMAN-\d{2,4}|TC-[A-Z0-9]{3,5})\b/i);
            if (match) {
              kNo = match[0].toUpperCase();
              break;
            }
          }
        }

        if (!rawTarih || !/\d/.test(rawTarih)) {
          for (const cell of row) {
            const sCell = String(cell || '').trim();
            if ((sCell.includes('-') || sCell.includes('.') || sCell.includes('/')) && /\d{2,4}/.test(sCell) && !sCell.includes('ID-') && !sCell.includes('OGM')) {
              rawTarih = sCell;
              break;
            }
          }
        }

        // Shift fuel dates by +1 day as requested by user ("geriden +1 geliyor +1 ekle")
        let shiftedTarih = rawTarih;
        const iso = parseToIsoDate(rawTarih);
        if (iso) {
          const d = new Date(iso);
          d.setDate(d.getDate() + 1);
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          shiftedTarih = `${day}.${m}.${y}`;
        }

        return {
          tarih: shiftedTarih,
          kuyrukNo: kNo,
          miktar: parseFuelAmount(rawMiktar),
          ikmalYeri,
          aciklama,
          faturaNo
        };
      }

      const getVal = (keys: string[]) => {
        for (const k of keys) {
          if (row[k] !== undefined && row[k] !== null && row[k] !== '') return row[k];
        }
        const rowKeys = Object.keys(row || {});
        for (const k of keys) {
          const normK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
          const foundKey = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normK);
          if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && row[foundKey] !== '') {
            return row[foundKey];
          }
        }
        return '';
      };

      let kNo = String(getVal([
        'kuyrukNo', 'Kuyruk Numarası', 'KUYRUK NUMARASI', 'Kuyruk No', 'KUYRUK NO',
        'kuyruk_numarasi', 'kuyruk_no', 'tailNumber', 'Hava Aracı', 'HAVA ARACI',
        'Kuyruk', 'kuyruk', 'CagriKodu', 'Çağrı Kodu', 'ÇAGRİ KODU', 'TAIL', 'Tail',
        'F', 'f', '5'
      ]) || '').trim();

      if (!kNo || (!kNo.includes('OR-') && !kNo.includes('ORMAN') && !kNo.includes('TC-'))) {
        for (const val of Object.values(row)) {
          if (val && typeof val === 'string') {
            const match = val.match(/\b(OR-\d{4}|ORMAN-\d{2,4}|TC-[A-Z0-9]{3,5})\b/i);
            if (match) {
              kNo = match[0].toUpperCase();
              break;
            }
          }
        }
      }

      const rawTarih = String(getVal([
        'tarih', 'Tarih', 'TARİH', 'date', 'Date', 'İkmal Tarihi', 'İKMAL TARİHİ',
        'TARIH', 'Tarihi', 'A', 'a', '0'
      ]) || '').trim();

      const rawMiktar = getVal([
        'yakitMiktari', 'Yakıt Miktarı (lt)', 'Yakıt Miktarı(lt)', 'Yakıt Miktarı',
        'YAKIT MİKTARI (LT)', 'YAKIT MİKTARI', 'miktar', 'Miktar', 'MİKTAR',
        'litre', 'Litre', 'LT', 'Lt', 'yakit', 'Yakıt', 'Miktarı', 'YAKIT',
        'Alınan Yakıt', 'ALINAN YAKIT', 'E', 'e', '4'
      ]);

      const ikmalYeri = String(getVal([
        'ikmalYeri', 'İkmal Konumu', 'İKMAL KONUMU', 'İkmal Yeri', 'İKMAL YERİ',
        'İkmal Tipi', 'konum', 'Konum', 'İkmal Noktası', 'İstasyon', 'istasyon', 'Yeri',
        'K', 'k', '10', 'J', 'j', '9'
      ]) || '').trim();

      const aciklama = String(getVal([
        'aciklama', 'Açıklama', 'AÇIKLAMA', 'Personel Adı', 'Kayıt Tipi', 'not',
        'Not', 'NOT', 'detay', 'Detay', 'G', 'g', '6'
      ]) || '').trim();

      const faturaNo = String(getVal([
        'faturaNo', 'Makbuz Numarası', 'MAKBUZ NUMARASI', 'Makbuz No', 'Fatura No',
        'FATURA NO', 'fişNo', 'Fiş No', 'Belge No', 'Fiş/Fatura', 'C', 'c', '2'
      ]) || '').trim();

      // Shift fuel dates by +1 day as requested by user ("geriden +1 geliyor +1 ekle")
      let shiftedTarih = rawTarih;
      const iso = parseToIsoDate(rawTarih);
      if (iso) {
        const d = new Date(iso);
        d.setDate(d.getDate() + 1);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        shiftedTarih = `${day}.${m}.${y}`;
      }

      const res: YakitKaydi = {
        tarih: shiftedTarih,
        kuyrukNo: kNo,
        miktar: parseFuelAmount(rawMiktar),
        ikmalYeri,
        aciklama,
        faturaNo
      };
      return res;
    }).filter((item): item is YakitKaydi => item !== null && item.miktar > 0);

    return items;
  } catch (err) {
    console.error("fetchYakitData error:", err);
    return [];
  }
};

// ----------------------------------------------------
// AT-802 BAKIM TAKİP SERVİSİ
// ----------------------------------------------------

export interface AT802BakimTakipRow {
  rowIndex: number; // 4 to 36
  inspection: string; // Col A
  description: string; // Col B
  tsn: string; // Col C (TSN)
  t8n?: string; // Backward compatibility
  formulaC?: string; // Col C TSN formülü
  intervalo: string; // Col D
  ttg: string; // Col E
  currentVal: string; // Col F
  rowSpan?: number;
  isContinuation?: boolean;
  isDate?: boolean;
  isOtRow?: boolean;
  isReadOnly?: boolean;
}

export interface AT802BakimTakipData {
  sheetName: string;
  headerInfo: {
    registration: string;
    programRef: string;
    date: string;
    tsn: string;
    t8n?: string;
  };
  rows: AT802BakimTakipRow[];
  motorSicakRowIndex?: number;
  lastShowRowIndex?: number;
  error?: string;
}

/**
 * Format any date value or Excel serial into a clean Turkish Date display in Gün Ay Yıl (DD.MM.YYYY)
 */
export const formatTSNDateDisplay = (val: string | undefined | null): string => {
  if (!val || val === '-' || val === '') return val || '';
  const s = String(val).trim();

  // If it's a flight hour (contains ':' like 100:00 or 940:00), do not touch it
  if (s.includes(':')) {
    return s;
  }

  // Handle Excel serial date (e.g. 45892)
  if (/^\d{5}$/.test(s)) {
    const serial = parseInt(s, 10);
    if (serial > 30000 && serial < 70000) {
      const dt = new Date((serial - 25569) * 86400 * 1000);
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      const y = dt.getUTCFullYear();
      return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
    }
  }

  // Handle ISO date (e.g. 2026-10-21T00:00:00.000Z or 2026-10-21)
  if (s.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(s)) {
    const isoPart = s.split('T')[0];
    const [y, m, d] = isoPart.split('-').map(Number);
    if (y && m && d) {
      return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
    }
  }

  // Handle slash, dot, or dash dates (e.g. 10/21/2026, 9/16/2025, 21.10.2026, 21-10-2026)
  const dateMatch = s.match(/^(\d{1,4})([\/\.\-])(\d{1,4})\2(\d{2,4})$/);
  if (dateMatch) {
    const p1 = parseInt(dateMatch[1], 10);
    const sep = dateMatch[2];
    const p2 = parseInt(dateMatch[3], 10);
    let p3 = parseInt(dateMatch[4], 10);
    if (p3 < 100) p3 += 2000;

    let day = p1;
    let month = p2;
    let year = p3;

    if (p1 > 1000) {
      // YYYY-MM-DD or YYYY.MM.DD
      year = p1;
      month = p2;
      day = p3;
    } else {
      year = p3;
      if (sep === '.') {
        // Turkish dot standard: DD.MM.YYYY
        if (p2 > 12 && p1 <= 12) {
          month = p1;
          day = p2;
        } else {
          day = p1;
          month = p2;
        }
      } else if (sep === '/') {
        // Google Sheets US slash standard: M/D/YYYY
        if (p1 > 12) {
          day = p1;
          month = p2;
        } else if (p2 > 12) {
          month = p1;
          day = p2;
        } else {
          // If both <= 12, Google Sheets AT-802 sheet uses Month/Day/Year
          month = p1;
          day = p2;
        }
      } else {
        // Hyphen: DD-MM-YYYY or MM-DD-YYYY
        if (p1 > 12) {
          day = p1;
          month = p2;
        } else {
          month = p1;
          day = p2;
        }
      }
    }

    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900) {
      return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`;
    }
  }

  return s;
};

/**
 * Normalize various Bakım Takip date formats (DD.MM.YYYY, M/D/YYYY, YYYY-MM-DD, Excel serial) to YYYY-MM-DD.
 * Never treats flight hours (with ':') or O.T codes (2-part like '082/26') as dates.
 */
export const normalizeBakimDateToYMD = (val: string | undefined | null): string | null => {
  if (!val) return null;
  const s = String(val).trim();
  if (!s || s === '-' || s.includes(':')) return null;

  // Excel serial number (e.g. 45892)
  if (/^\d{5}$/.test(s)) {
    const serial = parseInt(s, 10);
    if (serial > 30000 && serial < 70000) {
      const dt = new Date((serial - 25569) * 86400 * 1000);
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // ISO format (2026-11-18 or 2026-11-18T...)
  if (s.includes('T') || /^\d{4}-\d{1,2}-\d{1,2}/.test(s)) {
    const isoPart = s.split('T')[0];
    const parts = isoPart.split('-').map(Number);
    if (parts.length === 3 && parts[0] >= 1900 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1 && parts[2] <= 31) {
      return `${parts[0]}-${String(parts[1]).padStart(2, '0')}-${String(parts[2]).padStart(2, '0')}`;
    }
  }

  // 3-part slash, dot, or dash date
  const dateMatch = s.match(/^(\d{1,4})([\/\.\-])(\d{1,4})\2(\d{2,4})$/);
  if (!dateMatch) return null;

  const p1 = parseInt(dateMatch[1], 10);
  const sep = dateMatch[2];
  const p2 = parseInt(dateMatch[3], 10);
  let p3 = parseInt(dateMatch[4], 10);
  if (p3 < 100) p3 += 2000;

  let day = p1;
  let month = p2;
  let year = p3;

  if (p1 > 1000) {
    year = p1;
    month = p2;
    day = p3;
  } else {
    year = p3;
    if (sep === '.') {
      if (p2 > 12 && p1 <= 12) {
        month = p1;
        day = p2;
      } else {
        day = p1;
        month = p2;
      }
    } else if (sep === '/') {
      if (p1 > 12) {
        day = p1;
        month = p2;
      } else if (p2 > 12) {
        month = p1;
        day = p2;
      } else {
        month = p1;
        day = p2;
      }
    } else {
      if (p1 > 12) {
        day = p1;
        month = p2;
      } else {
        month = p1;
        day = p2;
      }
    }
  }

  if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900) {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return null;
};

/**
 * Compare two Bakım Takip Column F values semantically (ignoring formatting differences like 17.09.2026 vs 9/17/2026 or 0:00 vs 00:00).
 */
export const areBakimTakipValuesEqual = (
  valA: string | undefined | null,
  valB: string | undefined | null,
  isDateHint?: boolean
): boolean => {
  const a = String(valA ?? '').trim();
  const b = String(valB ?? '').trim();

  if (a === b) return true;
  if (!a || !b) return false;

  // Date equivalence check
  const ymdA = normalizeBakimDateToYMD(a);
  const ymdB = normalizeBakimDateToYMD(b);
  if (ymdA && ymdB) {
    return ymdA === ymdB;
  }
  if (isDateHint && (ymdA || ymdB)) {
    const fmtA = formatTSNDateDisplay(a);
    const fmtB = formatTSNDateDisplay(b);
    if (fmtA && fmtB && fmtA === fmtB) return true;
  }

  // HH:MM duration equivalence (e.g. 0:00 vs 00:00)
  const durA = a.match(/^(\d+):(\d{1,2})$/);
  const durB = b.match(/^(\d+):(\d{1,2})$/);
  if (durA && durB) {
    return parseInt(durA[1], 10) === parseInt(durB[1], 10) &&
           parseInt(durA[2], 10) === parseInt(durB[2], 10);
  }

  // Pure numeric equivalence
  if (!a.includes('/') && !a.includes('-') && !a.includes(':') && !b.includes('/') && !b.includes('-') && !b.includes(':')) {
    const numPattern = /^-?\d+([.,]\d+)?$/;
    if (numPattern.test(a) && numPattern.test(b)) {
      return parseFloat(a.replace(',', '.')) === parseFloat(b.replace(',', '.'));
    }
  }

  return false;
};

export const calculateLiveTSNValue = (fValStr: string, dValStr: string): string => {
  if (!fValStr || !dValStr) return '';
  const cleanF = fValStr.trim();
  const cleanD = dValStr.trim().replace(/\s*d$/i, '');
  if (!cleanF || !cleanD) return '';

  // 1. ÖNCELİK: TARİH KONTROLÜ (Takvim / Gün Toplama: Tarih + Gün Sayısı)
  // Eğer cleanF bir tarih formatındaysa (örn: 10/21/2026, 9/16/2025, 21.10.2026, 2026-10-21),
  // ASLA saat/dakikaya veya ham rakama dönüştürülmez, daima Gün Ay Yıl (DD.MM.YYYY) olarak döner!
  const isDatePattern = !cleanF.includes(':') && (
    /^\d{4}[-\.\/]\d{1,2}[-\.\/]\d{1,2}$/.test(cleanF) ||
    /^\d{1,2}[-\.\/]\d{1,2}[-\.\/]\d{2,4}$/.test(cleanF)
  );

  if (isDatePattern) {
    const delimiter = cleanF.includes('/') ? '/' : cleanF.includes('.') ? '.' : cleanF.includes('-') ? '-' : null;
    if (delimiter) {
      let y: number | null = null;
      let m: number | null = null;
      let d: number | null = null;

      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanF)) {
        const parts = cleanF.split('-').map(Number);
        y = parts[0];
        m = parts[1];
        d = parts[2];
      } else {
        const parts = cleanF.split(delimiter).map(p => parseInt(p.trim(), 10));
        if (parts.length === 3 && !parts.some(isNaN)) {
          if (parts[0] > 1000) {
            y = parts[0];
            m = parts[1];
            d = parts[2];
          } else {
            let yr = parts[2];
            if (yr < 100) yr += 2000;
            y = yr;

            if (delimiter === '.') {
              d = parts[0];
              m = parts[1];
            } else {
              // Slash (/) formatı: E-Tabloda AT-802 için M/D/YYYY (örn: 9/16/2025, 10/21/2026) kullanılır
              if (parts[0] > 12) {
                d = parts[0];
                m = parts[1];
              } else if (parts[1] > 12) {
                m = parts[0];
                d = parts[1];
              } else {
                m = parts[0];
                d = parts[1];
              }
            }
          }
        }
      }

      if (y !== null && m !== null && d !== null) {
        const days = parseFloat(cleanD.replace(/[^\d\.\-]/g, ''));
        if (!isNaN(days)) {
          // Date sınıfı ile gün ekleme (ay ve yıl taşmalarını otomatik ve hatasız hesaplar)
          const resDate = new Date(y, m - 1, d + days);
          const resY = resDate.getFullYear();
          const resM = resDate.getMonth() + 1;
          const resD = resDate.getDate();

          // Daima gün ay yıl (DD.MM.YYYY) formatında dön
          return `${String(resD).padStart(2, '0')}.${String(resM).padStart(2, '0')}.${resY}`;
        }
      }
    }
  }

  // 2. SAAT TOPLAMA (HH:MM veya HHH:MM, örn: 940:00 + 100:00 = 1040:00)
  const parseToMinutes = (val: string): number | null => {
    if (val.includes(':')) {
      const parts = val.split(':');
      if (parts.length >= 2) {
        const h = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        if (!isNaN(h) && !isNaN(m)) {
          return h * 60 + m;
        }
      }
    }
    // Sadece / veya - içermeyen saf sayıları saat olarak kabul et (tarihleri asla parse etme!)
    if (!val.includes('/') && !val.includes('-')) {
      const num = parseFloat(val.replace(',', '.'));
      if (!isNaN(num) && /^\d+(\.\d+)?$/.test(val.replace(',', '.'))) {
        return Math.round(num * 60);
      }
    }
    return null;
  };

  const fMin = parseToMinutes(cleanF);
  const dMin = parseToMinutes(cleanD);

  if (fMin !== null && dMin !== null) {
    const sumMin = fMin + dMin;
    const hours = Math.floor(sumMin / 60);
    const mins = sumMin % 60;
    return `${hours}:${String(mins).padStart(2, '0')}`;
  }

  // 3. Genel Sayı Toplama (Saat veya Tarih formatı olmayan salt sayılar için)
  if (!cleanF.includes('/') && !cleanF.includes('-') && !cleanD.includes('/') && !cleanD.includes('-')) {
    const numF = parseFloat(cleanF.replace(',', '.'));
    const numD = parseFloat(cleanD.replace(',', '.'));
    if (!isNaN(numF) && !isNaN(numD)) {
      return String(numF + numD);
    }
  }

  return '';
};

export const fetchAT802BakimTakipData = async (
  url: string,
  sheetId: string,
  kuyrukNo: string,
  acTT?: string
): Promise<AT802BakimTakipData> => {
  const cleanTail = kuyrukNo ? kuyrukNo.toUpperCase() : "OR-2028";
  const numPart = cleanTail.replace(/\D/g, '') || "2028";
  const sheetName = `${numPart} Bakım Takip`;

  const cleanUrl = url?.trim();
  if (!cleanUrl || !cleanUrl.startsWith('http')) {
    console.error("fetchAT802BakimTakipData: Geçersiz veya boş Apps Script URL:", url);
    return {
      sheetName,
      headerInfo: {
        registration: cleanTail,
        programRef: "-",
        date: "-",
        tsn: acTT || "-",
        t8n: acTT || "-"
      },
      rows: [],
      error: "Google Apps Script URL'si bulunamadı veya geçersiz. Lütfen ayarları kontrol ediniz."
    };
  }

  try {
    const res = await proxyFetch(cleanUrl, {
      action: 'getAT802BakimTakipData',
      sheetId,
      kuyrukNo,
      bypassCache: true
    });

    if (res && res.success && res.data) {
      const serverData = res.data;
      const rawRows = Array.isArray(serverData.data) ? serverData.data : (Array.isArray(serverData) ? serverData : null);
      const rawFormulas = Array.isArray(serverData.formulas) ? serverData.formulas : null;

      if (rawRows && rawRows.length > 0) {
        // "MOTOR SICAK KISIM KONTROLÜ" satırını dinamik tara
        let motorSicakRowIndex = 30;
        let hasOtInRaw = false;

        for (let i = 0; i < rawRows.length; i++) {
          const rIndex = i + 4;
          const rData = rawRows[i] || [];
          const colA = String(rData[0] || '').trim();
          const colB = String(rData[1] || '').trim();
          const colE = String(rData[4] || '').trim().toUpperCase();
          const combined = (colA + ' ' + colB).toLocaleUpperCase('tr-TR');
          if (combined.includes('MOTOR SICAK KISIM')) {
            motorSicakRowIndex = rIndex;
          }
          if (colE === 'O.T' || colE === 'OT' || colE.includes('O.T')) {
            hasOtInRaw = true;
          }
        }

        // Eğer e-tablodan dönen veri O.T satırını henüz içermiyorsa, getRawData ile O.T satırını (A31:G31) ekle
        if (!hasOtInRaw && motorSicakRowIndex > 0) {
          try {
            const otRowIndex = motorSicakRowIndex + 1;
            const otRes = await proxyFetch(cleanUrl, {
              action: 'getRawData',
              sheetId,
              sheetName: serverData.sheetName || sheetName,
              range: `A${otRowIndex}:G${otRowIndex}`,
              bypassCache: true
            });
            const otRowData = Array.isArray(otRes) ? otRes[0] : (otRes?.data ? otRes.data[0] : null);
            if (otRowData && otRowData.length >= 6) {
              rawRows.push(otRowData);
              if (rawFormulas) rawFormulas.push([]);
            }
          } catch (otErr) {
            console.warn("O.T satırı ek okuma hatası:", otErr);
          }
        }

        let lastShowRowIndex = motorSicakRowIndex;
        // Son satır olarak O.T satırını da dahil et
        for (let i = 0; i < rawRows.length; i++) {
          const rIndex = i + 4;
          const rData = rawRows[i] || [];
          const colE = String(rData[4] || '').trim().toUpperCase();
          if (rIndex > motorSicakRowIndex && (colE.includes('O.T') || colE.includes('OT') || rIndex === motorSicakRowIndex + 1)) {
            lastShowRowIndex = rIndex;
            break;
          }
        }

        const mappedRows: AT802BakimTakipRow[] = [];
        let lastInspection = "";

        for (let i = 0; i < rawRows.length; i++) {
          const rIndex = i + 4;
          // O.T satırından sonraki satırları gösterme
          if (rIndex > lastShowRowIndex) {
            break;
          }

          const rData = rawRows[i] || [];
          const rFormulas = (rawFormulas && rawFormulas[i]) ? rawFormulas[i] : [];
          const colA = String(rData[0] || '').trim();
          const colB = String(rData[1] || '').trim();
          const colC = String(rData[2] || '').trim();
          const formulaC = rFormulas[2] ? String(rFormulas[2]).trim() : '';
          const colD = String(rData[3] || '').trim();
          let colE = String(rData[4] || '').trim();
          const colF = String(rData[5] || '').trim();

          const isOtRow = rIndex > motorSicakRowIndex;
          if (isOtRow) {
            colE = "O.T";
          }

          const isHeader = rIndex === 4;
          const isDate = rIndex === 5 ||
            colD.endsWith('d') ||
            (colD && /^\d+$/.test(colD.trim()) && (
              colA.toLocaleUpperCase('tr-TR').includes('AY') ||
              colA.toLocaleUpperCase('tr-TR').includes('YIL') ||
              colA.toLocaleUpperCase('tr-TR').includes('HAFTA') ||
              colB.toLocaleUpperCase('tr-TR').includes('FRDS') ||
              colB.toLocaleUpperCase('tr-TR').includes('BAT.') ||
              colF.includes('/') || colC.includes('/') ||
              colF.includes('.') || colC.includes('.')
            )) ||
            (/^\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4}$/.test(colF)) ||
            (/^\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4}$/.test(colC)) ||
            (/^\d{5}$/.test(colF) && parseInt(colF, 10) > 30000 && parseInt(colF, 10) < 70000) ||
            (/^\d{5}$/.test(colC) && parseInt(colC, 10) > 30000 && parseInt(colC, 10) < 70000);

          const formattedColC = isDate ? formatTSNDateDisplay(colC) : colC;
          const formattedColF = isDate ? formatTSNDateDisplay(colF) : colF;
          const isContinuation = !colA && !!lastInspection && rIndex > 5 && !isOtRow;
          if (colA && !isOtRow) lastInspection = colA;

          mappedRows.push({
            rowIndex: rIndex,
            inspection: colA || (isOtRow ? "" : ""),
            description: colB || (isOtRow ? "O.T" : ""),
            tsn: formattedColC,
            t8n: formattedColC,
            formulaC: isOtRow ? "" : formulaC,
            intervalo: isOtRow ? "" : colD,
            ttg: colE,
            currentVal: formattedColF,
            isContinuation,
            isDate,
            isOtRow,
            isReadOnly: false
          });
        }

        // Calculate rowspans (starting at row 6: 25 SAATLİK BAKIM)
        for (let i = 0; i < mappedRows.length; i++) {
          if (mappedRows[i].inspection && !mappedRows[i].isContinuation && mappedRows[i].rowIndex >= 6) {
            let span = 1;
            for (let j = i + 1; j < mappedRows.length; j++) {
              if (mappedRows[j].isContinuation) {
                span++;
              } else {
                break;
              }
            }
            mappedRows[i].rowSpan = span;
          }
        }

        const rawTsn = serverData.headerInfo?.t8n || serverData.headerInfo?.tsn || acTT || "";

        return {
          sheetName: serverData.sheetName || sheetName,
          headerInfo: {
            registration: serverData.headerInfo?.registration || cleanTail,
            programRef: serverData.headerInfo?.programRef || "-",
            date: formatTSNDateDisplay(serverData.headerInfo?.date) || "-",
            tsn: rawTsn,
            t8n: rawTsn
          },
          rows: mappedRows,
          motorSicakRowIndex,
          lastShowRowIndex
        };
      }
    }

    // Gerçek e-tablo verisi alınamadığında ASLA sahte/mock veri dönme!
    return {
      sheetName,
      headerInfo: {
        registration: cleanTail,
        programRef: "-",
        date: "-",
        tsn: acTT || "-",
        t8n: acTT || "-"
      },
      rows: [],
      error: res?.error || `Google E-Tablosu ('${sheetName}') verisi okunamadı veya boş döndü.`
    };
  } catch (err: any) {
    console.error("fetchAT802BakimTakipData fetch hatası:", err);
    return {
      sheetName,
      headerInfo: {
        registration: cleanTail,
        programRef: "-",
        date: "-",
        tsn: acTT || "-",
        t8n: acTT || "-"
      },
      rows: [],
      error: err?.message || `Google E-Tablosu ('${sheetName}') ile bağlantı kurulamadı.`
    };
  }
};

export const updateAT802BakimTakipData = async (
  url: string,
  sheetId: string,
  kuyrukNo: string,
  inputs: Record<number, string>,
  maxRowIndex: number = 40,
  changedRows?: number[],
  updatedFormulas?: Record<number, string>
): Promise<{ success: boolean; message?: string }> => {
  const cleanUrl = url?.trim();
  if (!cleanUrl || !cleanUrl.startsWith('http')) {
    return { success: true, message: "Yerel test modunda kaydedildi (URL tanımsız)." };
  }

  // Kullanıcı kuralı: F sütununda veri yazarken en az satır 6'dan (25 Saatlik Bakım) en son "O.T" satırına kadar yaz!
  const sanitizedInputs: Record<number, string> = {};
  Object.keys(inputs).forEach(k => {
    const rNum = parseInt(k, 10);
    if (rNum === 5 || (rNum >= 6 && rNum <= maxRowIndex)) {
      sanitizedInputs[rNum] = inputs[rNum];
    }
  });

  try {
    const res = await proxyFetch(cleanUrl, {
      action: 'insertAT802BakimTakipColumn',
      sheetId,
      kuyrukNo,
      inputs: sanitizedInputs,
      changedRows: changedRows || [],
      updatedFormulas: updatedFormulas || {},
      bypassCache: true
    });

    if (res && res.success) {
      return { success: true, message: res.data?.message || "Yeni bakım başarıyla eklendi." };
    }
    return { success: false, message: res?.error || "Kayıt sırasında hata oluştu." };
  } catch (err: any) {
    console.error("updateAT802BakimTakipData error:", err);
    return { success: false, message: err?.message || "Sunucu bağlantı hatası." };
  }
};

/**
 * Hava Aracı Tiplerinin Online Excel E-Tablo ve Script Yapılandırması
 */
export const AIRCRAFT_TYPE_SHEET_MAP: Record<string, { 
  sheetId: string; 
  scriptUrl: string; 
  sheetName?: string;
  headerCell?: string;
  kuyrukCell?: string;
}> = {
  'AT-802': {
    sheetId: '1vyGHaD5k1H11Fokl5wUKB0fadJGmOugjbd42zLdtDz4',
    scriptUrl: AT802_SCRIPT_URL,
    sheetName: 'GÜNLÜK DURUM',
    headerCell: 'AL1:AL3',
    kuyrukCell: 'B3:B5'
  },
  'Bell-429': {
    sheetId: '1D83TF8K1QG30kBv2sCqnPCMYsdSbaJfcsw-E3S5A9VQ',
    scriptUrl: BELL_SCRIPT_URL,
    headerCell: 'O1:O3',
    kuyrukCell: 'A1:A3'
  },
  'T-70': {
    sheetId: '10Zsl_8A-7zx0lI-qCj5YDvVxMJlJsWI0TY7vetnkpsw',
    scriptUrl: T70_SCRIPT_URL,
    headerCell: 'S1:S3',
    kuyrukCell: 'A1:A3'
  },
  'B-360': {
    sheetId: '1KB2pplUH4H9CYlkHjkkC2uQfSCHy1G5rXSFzraKTLk0',
    scriptUrl: B360_SCRIPT_URL,
    headerCell: 'P1:P3',
    kuyrukCell: 'A1:A3'
  },
  'C-650': {
    sheetId: '1hlNZdkyBzVsj_zf-ES_CNfear0Ju80qAx6S1R-GKSyE',
    scriptUrl: C650_SCRIPT_URL,
    headerCell: 'P1:P3',
    kuyrukCell: 'A1:A3'
  }
};

/**
 * Türkçe ay adları haritası
 */
const TR_MONTHS_MAP: Record<string, string> = {
  'ocak': '01', 'oca': '01',
  'şubat': '02', 'subat': '02', 'şub': '02', 'sub': '02',
  'mart': '03', 'mar': '03',
  'nisan': '04', 'nis': '04',
  'mayıs': '05', 'mayis': '05', 'may': '05',
  'haziran': '06', 'haz': '06',
  'temmuz': '07', 'tem': '07',
  'ağustos': '08', 'agustos': '08', 'ağu': '08', 'agu': '08',
  'eylül': '09', 'eylul': '09', 'eyl': '09',
  'ekim': '10', 'eki': '10',
  'kasım': '11', 'kasim': '11', 'kas': '11',
  'aralık': '12', 'aralik': '12', 'ara': '12'
};

/**
 * Tarih metinlerini ISO formatına (YYYY-MM-DD) dönüştürür.
 * Saat dilimi kaymalarını önlemek için doğrudan tarih parçasını işler.
 */
export const parseToIsoDate = (dStr: any): string | null => {
  if (!dStr && dStr !== 0) return null;
  
  if (dStr instanceof Date) {
    if (isNaN(dStr.getTime())) return null;
    const y = dStr.getFullYear();
    const m = dStr.getMonth() + 1;
    const d = dStr.getDate();
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  const s = String(dStr).trim();
  if (!s || s === '-') return null;
  
  // Handle Excel serial date (e.g. 45892)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = parseFloat(s);
    if (serial > 30000 && serial < 70000) {
      const dt = new Date((serial - 25569) * 86400 * 1000);
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }

  // Handle ISO date with T/Z
  if (s.includes('T') || s.includes('Z')) {
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      // If it has Z, it's UTC. If not, treat as local or use UTC based on heuristic.
      // For absolute dates, we usually want the UTC date part.
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Türkçe ay adı içeren tarihler (Örn: "3 Kasım, 14:44", "3 Kasım 2026", "30-Kas-26")
  const trMatch = s.match(/(\d{1,2})[\s\-]+([a-zA-ZçğıöşüÇĞİÖŞÜ]+)(?:[\s\-]+(\d{2,4}))?/i);
  if (trMatch) {
    const day = trMatch[1].padStart(2, '0');
    const mName = trMatch[2].toLocaleLowerCase('tr-TR');
    const mNum = TR_MONTHS_MAP[mName];
    if (mNum) {
      let yr = trMatch[3];
      if (!yr) {
        yr = String(new Date().getFullYear());
      } else if (yr.length === 2) {
        yr = '20' + yr;
      }
      return `${yr}-${mNum}-${day}`;
    }
  }

  const datePart = s.split(/[\sT]+/)[0];
  const parts = datePart.split(/[\.\/\-]/);
  if (parts.length === 3) {
    let yr = parts[2];
    if (yr.length === 2) yr = `20${yr}`;
    
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    
    const p0 = parseInt(parts[0], 10);
    const p1 = parseInt(parts[1], 10);
    
    // Default to DD.MM.YYYY for dots and dashes, but handle US slash format heuristic
    let dayNum = p0;
    let monthNum = p1;

    if (s.includes('/') && p0 <= 12 && p1 > 12) {
      // Likely MM/DD/YYYY
      monthNum = p0;
      dayNum = p1;
    }
    
    return `${yr}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
  }

  return null;
};

/**
 * Tarih metinlerini Gün.Ay.Yıl (DD.MM.YYYY veya DD.MM.YYYY HH:mm) formatına dönüştürür.
 * Tabloda ve dışa aktarmada her zaman bu format kullanılır.
 */
export const formatDayMonthYear = (val: any): string => {
  if (!val && val !== 0) return '-';
  const iso = parseToIsoDate(val);
  if (!iso) return String(val);
  
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};

/**
 * Hava aracı tipinin Online Excel dosyasının 'Son Sürüm Geçmişi' (Kullanıcı tarafından hücrelerde/satırlarda yapılan gerçek veri değişikliği zamanı) tarih ve saatini çeker.
 * Otomatik veri çekme/script çalıştırma revizyonlarını değil, kullanıcıların hücre verisini güncellediği gerçek sürüm geçmişini esas alır.
 * Tümü strictly "GG.AA.YYYY SS:dd" (DD.MM.YYYY HH:mm) formatında döndürülür.
 */
export const fetchAircraftTypeVersionHistory = async (
  aircraftType: string,
  fallbackDateStr?: string
): Promise<{ lastUpdatedStr: string; lastUpdatedIso: string | null; dateStr: string; isoDate: string | null }> => {
  // 1. ÖNCELİK: "Saatlik Faaliyet Günlüğü" (envanterLog/intraDayLog) sütun B'deki en son tarih verisi
  if (fallbackDateStr && fallbackDateStr !== '-') {
    const iso = parseToIsoDate(fallbackDateStr);
    let displayStr = formatDayMonthYear(fallbackDateStr);
    if (iso) {
      return {
        lastUpdatedStr: displayStr,
        lastUpdatedIso: iso,
        dateStr: displayStr,
        isoDate: iso
      };
    }
  }

  const config = AIRCRAFT_TYPE_SHEET_MAP[aircraftType];
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const defStr = `${day}.${month}.${now.getFullYear()}`;
  const defIso = `${now.getFullYear()}-${month}-${day}`;

  if (!config) {
    return {
      lastUpdatedStr: defStr,
      lastUpdatedIso: defIso,
      dateStr: defStr,
      isoDate: defIso
    };
  }

  // 2. Drive File Metadata (Backup)
  try {
    const metaRes = await proxyFetch(LOG_SCRIPT_URL, {
      action: 'getFileMetadata',
      sheetId: config.sheetId
    });

    const metaData = metaRes && metaRes.data ? (metaRes.data.data || metaRes.data) : metaRes;
    if (metaData && metaData.lastUpdated && metaData.lastUpdated !== '-') {
      let formatted = formatDayMonthYear(metaData.lastUpdated);
      const iso = parseToIsoDate(metaData.lastUpdated) || metaData.isoDate || null;

      if (formatted && formatted !== '-') {
        return {
          lastUpdatedStr: formatted,
          lastUpdatedIso: iso,
          dateStr: formatted,
          isoDate: iso
        };
      }
    }
  } catch (errMeta) {
    console.warn(`[VersionHistory] ${aircraftType} getFileMetadata hatası:`, errMeta);
  }

  return {
    lastUpdatedStr: defStr,
    lastUpdatedIso: defIso,
    dateStr: defStr,
    isoDate: defIso
  };
};
