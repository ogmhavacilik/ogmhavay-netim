import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { AircraftActivity, PlannedMaintenancePeriod } from '../../types';
import { LOG_SCRIPT_URL, MAIL_LOG_SHEET_ID } from '../../constants';
import { proxyFetch } from '../../services/sheetService';

const TR_MONTHS: Record<string, number> = {
  OCAK: 0,
  SUBAT: 1,
  'ŞUBAT': 1,
  MART: 2,
  NISAN: 3,
  'NİSAN': 3,
  MAYIS: 4,
  HAZIRAN: 5,
  'HAZİRAN': 5,
  TEMMUZ: 6,
  AGUSTOS: 7,
  'AĞUSTOS': 7,
  EYLUL: 8,
  'EYLÜL': 8,
  EKIM: 9,
  'EKİM': 9,
  KASIM: 10,
  ARALIK: 11,
};

const TR_MONTH_NAMES = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
];

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDMY(ymd: string): string {
  if (!ymd) return '';
  const parts = ymd.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return ymd;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function excelDateToCalendarDate(d: Date): Date {
  // Adding 12 hours before reading UTC Y/M/D safely handles ExcelJS UTC midnight,
  // browser-local midnight in any timezone (-11..+11), and SheetJS LMT quirks.
  const shifted = new Date(d.getTime() + 12 * 3600000);
  return new Date(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
}

function unwrapFormulaValue(raw: any): any {
  if (raw && typeof raw === 'object' && !(raw instanceof Date) && raw.result !== undefined) {
    return unwrapFormulaValue(raw.result);
  }
  return raw;
}

function isTitleBannerText(str: string): boolean {
  const upper = str.toLocaleUpperCase('tr-TR');
  return (
    upper.includes('TARİHLERİ ARASI') ||
    upper.includes('TARIHLERI ARASI') ||
    upper.includes('BAKIM PLANLAMASI') ||
    upper.includes('ENVANTER HAVA ARAÇLARI')
  );
}

function parseMonthYearLabel(rawInput: any): { month: number; year: number } | null {
  const raw = unwrapFormulaValue(rawInput);
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const dt = excelDateToCalendarDate(raw);
    return { month: dt.getMonth(), year: dt.getFullYear() };
  }
  if (typeof raw === 'number' && raw > 40000 && raw < 60000) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const dt = new Date(excelEpoch.getTime() + raw * 86400000);
    return { month: dt.getUTCMonth(), year: dt.getUTCFullYear() };
  }

  const str = extractCellText(raw);
  if (!str || isTitleBannerText(str)) return null;
  const upper = str.toLocaleUpperCase('tr-TR').replace(/[.,\-_/]+/g, ' ').trim();

  let foundMonth: number | null = null;
  for (const [mName, mIdx] of Object.entries(TR_MONTHS)) {
    if (upper.includes(mName)) {
      foundMonth = mIdx;
      break;
    }
  }
  if (foundMonth === null) return null;

  const yearMatch = upper.match(/\b(20\d{2}|\d{2})\b/);
  let year = new Date().getFullYear();
  if (yearMatch) {
    const yNum = parseInt(yearMatch[1], 10);
    year = yNum < 100 ? 2000 + yNum : yNum;
  }

  return { month: foundMonth, year };
}

function normalizeTail(raw: any): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toUpperCase().replace(/\s+/g, '');
  const match = s.match(/OR[-.]?\d{3,4}/);
  if (match) {
    const digits = match[0].replace(/[^0-9]/g, '');
    return `OR-${digits}`;
  }
  return null;
}

function inferTipFromText(rawTip: string, kuyrukNo: string): string {
  const t = String(rawTip || '').toLocaleUpperCase('tr-TR').trim();
  if (t.includes('BELL') || t.includes('429')) return 'Bell-429';
  if (t.includes('T-70') || t.includes('T70')) return 'T-70';
  if (t.includes('AT-802') || t.includes('AT802') || t.includes('802')) return 'AT-802';
  if (t.includes('B-360') || t.includes('B360') || t.includes('360') || t.includes('KING')) return 'B-360';
  if (t.includes('C-650') || t.includes('C650') || t.includes('650') || t.includes('CITATION')) return 'C-650';

  const k = kuyrukNo.toUpperCase();
  if (['OR-3125', 'OR-3126', 'OR-3127', 'OR-3131', 'OR-3133', 'OR-3192'].includes(k)) return 'Bell-429';
  if (['OR-1018', 'OR-1019', 'OR-1020'].includes(k)) return 'T-70';
  if (k.startsWith('OR-20')) return 'AT-802';
  if (k === 'OR-1839') return 'B-360';
  if (k === 'OR-0177') return 'C-650';
  return rawTip || 'BELİRSİZ';
}

function extractCellText(val: any): string {
  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return clean(String(val));
  }
  if (val instanceof Date) {
    return String(val.getDate());
  }
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) {
      return clean(val.richText.map((r: any) => r.text || '').join(''));
    }
    if (val.text !== undefined) return clean(String(val.text));
    if (val.result !== undefined) return extractCellText(val.result);
  }
  return '';
}

interface WeekColumn {
  col: number; // 1-indexed
  weekStart: Date;
  weekEnd: Date;
  weekLabel: string;
}

function extractRgbFromColorObj(colorObj: any): { r: number; g: number; b: number } | null {
  if (!colorObj) return null;
  if (colorObj.argb || colorObj.rgb) {
    const raw = String(colorObj.argb || colorObj.rgb).replace(/^#/, '').toUpperCase();
    const rgbHex = raw.length === 8 ? raw.slice(2) : raw;
    if (rgbHex.length === 6) {
      const r = parseInt(rgbHex.slice(0, 2), 16);
      const g = parseInt(rgbHex.slice(2, 4), 16);
      const b = parseInt(rgbHex.slice(4, 6), 16);
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return { r, g, b };
    }
  }
  // Classic Excel BIFF indexed colors (10 = Red, 2 = Red)
  if (colorObj.indexed === 10 || colorObj.indexed === 2) {
    return { r: 255, g: 0, b: 0 };
  }
  return null;
}

function isBrightMaintenanceColor(argb?: string): boolean {
  if (!argb) return false;
  const rgb = extractRgbFromColorObj({ argb });
  if (!rgb) return false;
  const { r, g, b } = rgb;

  // Exclude white, light gray, transparent, and soft peach Kaza Kırım row fill (~#F4B084 / #FCE4D6 / #F8CBAD)
  if (r > 235 && g > 235 && b > 235) return false;
  // Bright red (e.g. #FF0000, #E00000, #C00000) -> R >= 170, G <= 85, B <= 85
  if (r >= 170 && g <= 85 && b <= 85) return true;
  // Strong yellow (#FFFF00) -> R >= 220, G >= 210, B <= 90
  if (r >= 220 && g >= 210 && b <= 90) return true;
  // Strong orange (#FF6600 / #F97316) -> R >= 210, G <= 150, B <= 70
  if (r >= 210 && g >= 60 && g <= 150 && b <= 70) return true;
  // Strong blue/cyan/green highlight bar
  if (b >= 170 && r <= 90) return true;

  return false;
}

function isRedTailColorObj(colorObj: any): boolean {
  const rgb = extractRgbFromColorObj(colorObj);
  if (!rgb) return false;
  const { r, g, b } = rgb;
  return r >= 165 && g <= 95 && b <= 95;
}

function isRedTailCell(cell: ExcelJS.Cell): boolean {
  const targets = [cell, cell.master].filter(Boolean) as ExcelJS.Cell[];
  for (const target of targets) {
    const fill = target.fill as any;
    if (!fill || fill.type !== 'pattern' || fill.pattern === 'none') continue;
    if (isRedTailColorObj(fill.fgColor) || isRedTailColorObj(fill.bgColor)) {
      return true;
    }
  }
  return false;
}

function isNotesSectionRow(texts: string[]): boolean {
  const joined = texts.join(' ').toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim();
  if (!joined) return false;
  return (
    joined.includes('BAKIM PLANLARINA İLİŞKİN NOTLAR') ||
    joined.includes('BAKIM PLANLARINA ILISKIN NOTLAR') ||
    joined.includes('BAKIM PLANINA İLİŞKİN NOTLAR') ||
    joined.includes('BAKIM DIŞINDA KALACAK') ||
    joined.includes('BAKIM PLANLAMASI İLE İLGİLİ')
  );
}

function resolveWeekStartDate(
  parsedDay: { date?: Date; dayNum?: number },
  monthYear: { month: number; year: number } | null,
  prevWeekStart: Date | null
): Date | null {
  if (parsedDay.date) return parsedDay.date;
  if (parsedDay.dayNum && prevWeekStart) {
    const expectedNext = addDays(prevWeekStart, 7);
    if (expectedNext.getDate() === parsedDay.dayNum) {
      return expectedNext;
    }
    if (monthYear) {
      const candidates = [
        new Date(monthYear.year, monthYear.month - 1, parsedDay.dayNum),
        new Date(monthYear.year, monthYear.month, parsedDay.dayNum),
        new Date(monthYear.year, monthYear.month + 1, parsedDay.dayNum)
      ].filter(d => d.getDate() === parsedDay.dayNum);
      let best: Date | null = null;
      let bestDiff = Infinity;
      for (const c of candidates) {
        const diff = Math.abs(c.getTime() - expectedNext.getTime());
        if (diff < bestDiff) {
          bestDiff = diff;
          best = c;
        }
      }
      if (best && bestDiff <= 4 * 86400000) return best;
    }
    return expectedNext;
  }
  if (parsedDay.dayNum && monthYear) {
    return new Date(monthYear.year, monthYear.month, parsedDay.dayNum);
  }
  if (prevWeekStart) {
    return addDays(prevWeekStart, 7);
  }
  return null;
}

function getFillArgb(cell: ExcelJS.Cell): string | undefined {
  const fill = cell.fill as any;
  if (!fill || fill.type !== 'pattern' || fill.pattern === 'none') return undefined;
  const fg = fill.fgColor;
  if (!fg) return undefined;
  if (fg.argb) return String(fg.argb);
  if (fg.indexed === 10 || fg.indexed === 2) return 'FFFF0000';
  return undefined;
}

function parseExcelDateOrDay(rawVal: any): { date?: Date; dayNum?: number } {
  const val = unwrapFormulaValue(rawVal);
  if (val instanceof Date && !isNaN(val.getTime())) {
    const cal = excelDateToCalendarDate(val);
    return { date: cal, dayNum: cal.getDate() };
  }
  if (typeof val === 'number') {
    if (val > 40000 && val < 60000) {
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(excelEpoch.getTime() + val * 86400000);
      return { date: new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()), dayNum: dt.getUTCDate() };
    }
    if (val >= 1 && val <= 31 && Number.isInteger(val)) {
      return { dayNum: val };
    }
  }
  const txt = extractCellText(val);
  if (/^\d{1,2}$/.test(txt)) {
    const n = parseInt(txt, 10);
    if (n >= 1 && n <= 31) return { dayNum: n };
  }
  const dmy = txt.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const dd = parseInt(dmy[1], 10);
    const mm = parseInt(dmy[2], 10) - 1;
    const yy = parseInt(dmy[3], 10) < 100 ? 2000 + parseInt(dmy[3], 10) : parseInt(dmy[3], 10);
    return { date: new Date(yy, mm, dd), dayNum: dd };
  }
  return {};
}

interface ParsedMerge {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

function parseMergeAddress(rangeStr: string): ParsedMerge | null {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) return null;
  const decodeCell = (ref: string) => {
    const m = ref.match(/^([A-Z]+)(\d+)$/i);
    if (!m) return null;
    const letters = m[1].toUpperCase();
    let col = 0;
    for (let i = 0; i < letters.length; i++) {
      col = col * 26 + (letters.charCodeAt(i) - 64);
    }
    return { col, row: parseInt(m[2], 10) };
  };
  const s = decodeCell(parts[0]);
  const e = decodeCell(parts[1]);
  if (!s || !e) return null;
  return {
    top: Math.min(s.row, e.row),
    left: Math.min(s.col, e.col),
    bottom: Math.max(s.row, e.row),
    right: Math.max(s.col, e.col)
  };
}

export async function parsePlannedMaintenanceExcel(fileBuffer: ArrayBuffer, fileName: string): Promise<PlannedMaintenancePeriod[]> {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
    return parseWithSheetJS(fileBuffer);
  }
  try {
    return await parseWithExcelJS(fileBuffer);
  } catch (err) {
    console.warn('ExcelJS parse fallback to SheetJS:', err);
    return parseWithSheetJS(fileBuffer);
  }
}

async function parseWithExcelJS(fileBuffer: ArrayBuffer): Promise<PlannedMaintenancePeriod[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer);
  const ws = workbook.worksheets[0];
  if (!ws) throw new Error('Excel çalışma sayfası bulunamadı.');

  const merges: ParsedMerge[] = ((ws as any).model?.merges || [])
    .map((m: string) => parseMergeAddress(m))
    .filter(Boolean) as ParsedMerge[];

  const getMasterCell = (r: number, c: number): ExcelJS.Cell => {
    const cell = ws.getCell(r, c);
    return cell.master || cell;
  };

  // 1. Locate Month Header Row and Week Day Row (pair-scored, ignoring full-width title banners)
  let monthRow = -1;
  let weekRow = -1;
  let bestPairScore = -1;
  const maxScanRow = Math.min(ws.rowCount, 15);
  const maxCol = Math.min(ws.columnCount || 60, 100);

  for (let r = 1; r <= maxScanRow; r++) {
    const distinctMonths = new Set<string>();
    let monthColHits = 0;
    for (let c = 1; c <= maxCol; c++) {
      const my = parseMonthYearLabel(getMasterCell(r, c).value);
      if (my) {
        monthColHits++;
        distinctMonths.add(`${my.year}-${my.month}`);
      }
    }
    if (distinctMonths.size < 2) continue;

    // Look for week-day row directly below this monthRow
    for (let cand = r + 1; cand <= Math.min(r + 2, ws.rowCount); cand++) {
      let dayCount = 0;
      const distinctDays = new Set<number>();
      for (let c = 1; c <= maxCol; c++) {
        const p = parseExcelDateOrDay(ws.getCell(cand, c).value);
        if (p.dayNum !== undefined || p.date !== undefined) {
          dayCount++;
          if (p.dayNum !== undefined) distinctDays.add(p.dayNum);
        }
      }
      if (dayCount >= 4 && distinctDays.size >= 3) {
        const score = distinctMonths.size * 100 + dayCount * 5 + monthColHits;
        if (score > bestPairScore) {
          bestPairScore = score;
          monthRow = r;
          weekRow = cand;
        }
        break;
      }
    }
  }

  if (monthRow === -1 || weekRow === -1) {
    throw new Error('Ay başlık satırı (örn. Ekim 26, Kasım 26, Aralık 26...) ve altındaki hafta numaraları bulunamadı.');
  }

  // 2. Build column -> WeekColumn map
  const weekCols: WeekColumn[] = [];
  let lastKnownMonthYear: { month: number; year: number } | null = null;
  let prevWeekStart: Date | null = null;

  for (let c = 1; c <= maxCol; c++) {
    const rawWeekVal = ws.getCell(weekRow, c).value;
    const parsedDay = parseExcelDateOrDay(rawWeekVal);
    if (!parsedDay.dayNum && !parsedDay.date) continue;

    // Resolve month label at (monthRow, c) via master cell (handles merged month headers!)
    const monthVal = getMasterCell(monthRow, c).value;
    const parsedMY = parseMonthYearLabel(monthVal);
    if (parsedMY) {
      lastKnownMonthYear = parsedMY;
    }

    const weekStart = resolveWeekStartDate(parsedDay, lastKnownMonthYear, prevWeekStart);

    if (weekStart && !isNaN(weekStart.getTime())) {
      // Pazartesi başlayan haftanın son iş günü Cuma (weekStart + 4 gün)
      const weekEnd = addDays(weekStart, 4);
      prevWeekStart = weekStart;
      weekCols.push({
        col: c,
        weekStart,
        weekEnd,
        weekLabel: `${weekStart.getDate()} ${TR_MONTH_NAMES[weekStart.getMonth()]} ${String(weekStart.getFullYear()).slice(-2)}`
      });
    }
  }

  if (weekCols.length === 0) {
    throw new Error('Hafta başlangıç günleri (Pazartesi tarihleri) okunamadı.');
  }

  const weekColMap = new Map<number, WeekColumn>();
  weekCols.forEach(w => weekColMap.set(w.col, w));
  const firstWeekCol = weekCols[0].col;
  const lastWeekCol = weekCols[weekCols.length - 1].col;

  // 3. Scan aircraft rows below weekRow (stop at "BAKIM PLANLARINA İLİŞKİN NOTLAR" footer)
  const results: PlannedMaintenancePeriod[] = [];
  let lastTip = '';

  for (let r = weekRow + 1; r <= ws.rowCount; r++) {
    const rowHeaderTexts: string[] = [];
    for (let hc = 1; hc <= Math.min(lastWeekCol, 20); hc++) {
      const t = extractCellText(getMasterCell(r, hc).value);
      if (t) rowHeaderTexts.push(t);
    }
    if (isNotesSectionRow(rowHeaderTexts)) {
      break;
    }

    // Check cols 1..4 for kuyrukNo & tip
    let kuyrukNo: string | null = null;
    let tailCell: ExcelJS.Cell | null = null;
    let rawTip = '';

    for (let c = 1; c <= Math.min(4, firstWeekCol - 1); c++) {
      const rawCell = ws.getCell(r, c);
      const txt = extractCellText(getMasterCell(r, c).value);
      const foundTail = normalizeTail(txt);
      if (foundTail) {
        kuyrukNo = foundTail;
        tailCell = rawCell;
      } else if (txt && !rawTip && !/^\d+$/.test(txt)) {
        rawTip = txt;
      }
    }

    if (!kuyrukNo) continue;
    // Kuyruk numarası kırmızı dolgu ise bu hava aracında planlı yıllık bakım yoktur -> atla
    if (tailCell && isRedTailCell(tailCell)) continue;

    if (rawTip) lastTip = rawTip;
    const tip = inferTipFromText(rawTip || lastTip, kuyrukNo);

    // Inspect week cells in this row
    // Track horizontal merges starting in this row
    const rowMerges = merges.filter(m => m.top <= r && m.bottom >= r && m.right >= firstWeekCol && m.left <= lastWeekCol);

    // Check if the entire row has uniform fill with zero text (Kaza Kırım shaded row guard)
    let nonEmptyTextInWeeks = 0;
    let filledWeeksCount = 0;
    const fillCounts: Record<string, number> = {};

    for (const wc of weekCols) {
      const cell = ws.getCell(r, wc.col);
      const master = cell.master || cell;
      const txt = extractCellText(master.value);
      if (txt) nonEmptyTextInWeeks++;
      const argb = getFillArgb(cell) || getFillArgb(master);
      if (argb) {
        filledWeeksCount++;
        fillCounts[argb] = (fillCounts[argb] || 0) + 1;
      }
    }

    // If >85% of weeks share a single non-bright fill color and there is zero text, skip (it's a Kaza Kırım shaded row)
    if (nonEmptyTextInWeeks === 0 && filledWeeksCount >= weekCols.length * 0.85) {
      const dominantArgb = Object.entries(fillCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (!isBrightMaintenanceColor(dominantArgb)) {
        continue;
      }
    }

    // Extract active spans: first from merges, then from unmerged active cells
    const coveredCols = new Set<number>();

    // Process merges on this row within week columns
    const sortedMerges = [...rowMerges].sort((a, b) => a.left - b.left);
    for (const m of sortedMerges) {
      const cStart = Math.max(m.left, firstWeekCol);
      const cEnd = Math.min(m.right, lastWeekCol);
      if (cStart > cEnd) continue;

      const master = getMasterCell(r, m.left);
      const txt = extractCellText(master.value);
      const argb = getFillArgb(ws.getCell(r, cStart)) || getFillArgb(master);

      if (txt || isBrightMaintenanceColor(argb)) {
        const startWC = weekCols.find(w => w.col >= cStart);
        const endWC = [...weekCols].reverse().find(w => w.col <= cEnd);
        if (startWC && endWC) {
          for (let cc = cStart; cc <= cEnd; cc++) coveredCols.add(cc);
          results.push({
            id: `${kuyrukNo}_${formatYMD(startWC.weekStart)}_${formatYMD(endWC.weekEnd)}`,
            kuyrukNo,
            tip,
            maintenanceType: txt || 'PLANLI BAKIM',
            startDate: formatYMD(startWC.weekStart),
            endDate: formatYMD(endWC.weekEnd),
            startWeekLabel: startWC.weekLabel,
            endWeekLabel: endWC.weekLabel,
            updatedAt: new Date().toISOString()
          });
        }
      }
    }

    // Now scan remaining unmerged week columns and group contiguous runs with same label
    let runStartWC: WeekColumn | null = null;
    let runEndWC: WeekColumn | null = null;
    let runLabel = '';

    const flushRun = () => {
      if (runStartWC && runEndWC) {
        results.push({
          id: `${kuyrukNo}_${formatYMD(runStartWC.weekStart)}_${formatYMD(runEndWC.weekEnd)}`,
          kuyrukNo,
          tip,
          maintenanceType: runLabel || 'PLANLI BAKIM',
          startDate: formatYMD(runStartWC.weekStart),
          endDate: formatYMD(runEndWC.weekEnd),
          startWeekLabel: runStartWC.weekLabel,
          endWeekLabel: runEndWC.weekLabel,
          updatedAt: new Date().toISOString()
        });
      }
      runStartWC = null;
      runEndWC = null;
      runLabel = '';
    };

    for (const wc of weekCols) {
      if (coveredCols.has(wc.col)) {
        flushRun();
        continue;
      }
      const cell = ws.getCell(r, wc.col);
      const txt = extractCellText(cell.value);
      const argb = getFillArgb(cell);
      const isActive = Boolean(txt) || isBrightMaintenanceColor(argb);

      if (isActive) {
        const label = txt || 'PLANLI BAKIM';
        if (!runStartWC) {
          runStartWC = wc;
          runEndWC = wc;
          runLabel = label;
        } else if (runLabel === label || (!txt && runLabel === 'PLANLI BAKIM')) {
          runEndWC = wc;
        } else {
          flushRun();
          runStartWC = wc;
          runEndWC = wc;
          runLabel = label;
        }
      } else {
        flushRun();
      }
    }
    flushRun();
  }

  return deduplicateAndSortPeriods(results);
}

function parseWithSheetJS(fileBuffer: ArrayBuffer): PlannedMaintenancePeriod[] {
  const wb = XLSX.read(fileBuffer, { type: 'array', cellDates: true, cellStyles: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('Excel çalışma sayfası bulunamadı.');

  const ref = ws['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const merges = ws['!merges'] || [];

  const getMasterVal = (r0: number, c0: number): any => {
    for (const m of merges) {
      if (r0 >= m.s.r && r0 <= m.e.r && c0 >= m.s.c && c0 <= m.e.c) {
        const masterAddr = XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c });
        return ws[masterAddr]?.v;
      }
    }
    const addr = XLSX.utils.encode_cell({ r: r0, c: c0 });
    return ws[addr]?.v;
  };

  let monthRow = -1;
  let weekRow = -1;
  let bestPairScore = -1;
  for (let r = range.s.r; r <= Math.min(range.e.r, 15); r++) {
    const distinctMonths = new Set<string>();
    let monthColHits = 0;
    for (let c = range.s.c; c <= Math.min(range.e.c, 100); c++) {
      const my = parseMonthYearLabel(getMasterVal(r, c));
      if (my) {
        monthColHits++;
        distinctMonths.add(`${my.year}-${my.month}`);
      }
    }
    if (distinctMonths.size < 2) continue;

    for (let cand = r + 1; cand <= Math.min(r + 2, range.e.r); cand++) {
      let dayCount = 0;
      const distinctDays = new Set<number>();
      for (let c = range.s.c; c <= Math.min(range.e.c, 100); c++) {
        const p = parseExcelDateOrDay(ws[XLSX.utils.encode_cell({ r: cand, c })]?.v);
        if (p.dayNum !== undefined || p.date !== undefined) {
          dayCount++;
          if (p.dayNum !== undefined) distinctDays.add(p.dayNum);
        }
      }
      if (dayCount >= 4 && distinctDays.size >= 3) {
        const score = distinctMonths.size * 100 + dayCount * 5 + monthColHits;
        if (score > bestPairScore) {
          bestPairScore = score;
          monthRow = r;
          weekRow = cand;
        }
        break;
      }
    }
  }

  if (monthRow === -1 || weekRow === -1) {
    throw new Error('Ay başlık satırı (örn. Ekim 26, Kasım 26...) ve hafta numaraları bulunamadı.');
  }
  const weekCols: WeekColumn[] = [];
  let lastMY: { month: number; year: number } | null = null;
  let prevStart: Date | null = null;

  for (let c = range.s.c; c <= Math.min(range.e.c, 100); c++) {
    const rawW = ws[XLSX.utils.encode_cell({ r: weekRow, c })]?.v;
    const pDay = parseExcelDateOrDay(rawW);
    if (!pDay.dayNum && !pDay.date) continue;

    const my = parseMonthYearLabel(getMasterVal(monthRow, c));
    if (my) lastMY = my;

    const weekStart = resolveWeekStartDate(pDay, lastMY, prevStart);

    if (weekStart && !isNaN(weekStart.getTime())) {
      prevStart = weekStart;
      weekCols.push({
        col: c,
        weekStart,
        weekEnd: addDays(weekStart, 4),
        weekLabel: `${weekStart.getDate()} ${TR_MONTH_NAMES[weekStart.getMonth()]} ${String(weekStart.getFullYear()).slice(-2)}`
      });
    }
  }

  if (weekCols.length === 0) {
    throw new Error('Hafta başlangıç günleri okunamadı.');
  }

  const firstWCol = weekCols[0].col;
  const lastWCol = weekCols[weekCols.length - 1].col;
  const results: PlannedMaintenancePeriod[] = [];
  let lastTip = '';

  for (let r = weekRow + 1; r <= range.e.r; r++) {
    const rowTexts: string[] = [];
    for (let hc = range.s.c; hc <= Math.min(lastWCol, range.s.c + 20); hc++) {
      const t = extractCellText(getMasterVal(r, hc));
      if (t) rowTexts.push(t);
    }
    if (isNotesSectionRow(rowTexts)) {
      break;
    }

    let kuyrukNo: string | null = null;
    let tailCol0 = -1;
    let rawTip = '';
    for (let c = range.s.c; c < firstWCol && c <= range.s.c + 3; c++) {
      const txt = extractCellText(getMasterVal(r, c));
      const foundTail = normalizeTail(txt);
      if (foundTail) {
        kuyrukNo = foundTail;
        tailCol0 = c;
      } else if (txt && !rawTip && !/^\d+$/.test(txt)) rawTip = txt;
    }
    if (!kuyrukNo) continue;

    if (tailCol0 >= 0) {
      const tailStyle = ws[XLSX.utils.encode_cell({ r, c: tailCol0 })]?.s;
      if (isRedTailColorObj(tailStyle?.fgColor) || isRedTailColorObj(tailStyle?.bgColor)) {
        continue;
      }
    }

    if (rawTip) lastTip = rawTip;
    const tip = inferTipFromText(rawTip || lastTip, kuyrukNo);

    const covered = new Set<number>();
    const rowMerges = merges.filter(m => m.s.r <= r && m.e.r >= r && m.e.c >= firstWCol && m.s.c <= lastWCol);

    for (const m of rowMerges) {
      const cStart = Math.max(m.s.c, firstWCol);
      const cEnd = Math.min(m.e.c, lastWCol);
      const txt = extractCellText(ws[XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c })]?.v);
      if (txt) {
        const sWC = weekCols.find(w => w.col >= cStart);
        const eWC = [...weekCols].reverse().find(w => w.col <= cEnd);
        if (sWC && eWC) {
          for (let cc = cStart; cc <= cEnd; cc++) covered.add(cc);
          results.push({
            id: `${kuyrukNo}_${formatYMD(sWC.weekStart)}_${formatYMD(eWC.weekEnd)}`,
            kuyrukNo,
            tip,
            maintenanceType: txt,
            startDate: formatYMD(sWC.weekStart),
            endDate: formatYMD(eWC.weekEnd),
            startWeekLabel: sWC.weekLabel,
            endWeekLabel: eWC.weekLabel,
            updatedAt: new Date().toISOString()
          });
        }
      }
    }

    let runStart: WeekColumn | null = null;
    let runEnd: WeekColumn | null = null;
    let runText = '';
    const flush = () => {
      if (runStart && runEnd) {
        results.push({
          id: `${kuyrukNo}_${formatYMD(runStart.weekStart)}_${formatYMD(runEnd.weekEnd)}`,
          kuyrukNo,
          tip,
          maintenanceType: runText || 'PLANLI BAKIM',
          startDate: formatYMD(runStart.weekStart),
          endDate: formatYMD(runEnd.weekEnd),
          startWeekLabel: runStart.weekLabel,
          endWeekLabel: runEnd.weekLabel,
          updatedAt: new Date().toISOString()
        });
      }
      runStart = null;
      runEnd = null;
      runText = '';
    };

    for (const wc of weekCols) {
      if (covered.has(wc.col)) {
        flush();
        continue;
      }
      const txt = extractCellText(ws[XLSX.utils.encode_cell({ r, c: wc.col })]?.v);
      if (txt) {
        if (!runStart) {
          runStart = wc;
          runEnd = wc;
          runText = txt;
        } else if (runText === txt) {
          runEnd = wc;
        } else {
          flush();
          runStart = wc;
          runEnd = wc;
          runText = txt;
        }
      } else {
        flush();
      }
    }
    flush();
  }

  return deduplicateAndSortPeriods(results);
}

function deduplicateAndSortPeriods(items: PlannedMaintenancePeriod[]): PlannedMaintenancePeriod[] {
  const map = new Map<string, PlannedMaintenancePeriod>();
  items.forEach(item => {
    const key = `${item.kuyrukNo}_${item.startDate}_${item.endDate}`;
    if (!map.has(key)) {
      map.set(key, item);
    }
  });
  return Array.from(map.values()).sort((a, b) => {
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    return a.kuyrukNo.localeCompare(b.kuyrukNo);
  });
}

function normalizeDateString(raw: any): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (iso) return iso[1];
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yy}-${mm}-${dd}`;
  }
  return s;
}

export function formatWeekLabelFromYMD(ymd: string): string {
  const m = String(ymd || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  if (isNaN(dt.getTime())) return '';
  return `${dt.getDate()} ${TR_MONTH_NAMES[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`;
}

const PLANNED_MAINT_SHEET_NAME = 'Planlı bakım tarihleri verisi';

function normalizePlannedMaintenanceList(rawItems: any[]): PlannedMaintenancePeriod[] {
  return rawItems
    .map((it: any, idx: number) => {
      const kuyrukNo = String(it?.kuyrukNo || '').trim().toUpperCase();
      const startDate = normalizeDateString(it?.startDate);
      const endDate = normalizeDateString(it?.endDate);
      return {
        ...it,
        tip: String(it?.tip || '').trim(),
        maintenanceType: String(it?.maintenanceType || '').trim() || 'PLANLI BAKIM',
        id: String(it?.id || `${kuyrukNo}_${startDate}_${endDate}_${idx}`),
        kuyrukNo,
        startDate,
        endDate,
        startWeekLabel: String(it?.startWeekLabel || '').trim() || formatWeekLabelFromYMD(startDate),
        endWeekLabel: String(it?.endWeekLabel || '').trim() || formatWeekLabelFromYMD(endDate),
        updatedAt: String(it?.updatedAt || '').trim()
      };
    })
    .filter((it: PlannedMaintenancePeriod) => Boolean(it.kuyrukNo && it.startDate && it.endDate));
}

export async function fetchPlannedMaintenanceFromServer(): Promise<PlannedMaintenancePeriod[] | null> {
  // 1. Try local Express backend (/api/planned-maintenance) when available (AI Studio / Node server)
  try {
    const res = await fetch(`/api/planned-maintenance?t=${Date.now()}`, { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.items) && (data.source === 'sheet' || data.items.length > 0)) {
        return normalizePlannedMaintenanceList(data.items);
      }
    }
  } catch {
    // Static host (Netlify / GitHub Pages): fall back to direct Google Apps Script call
  }

  // 2. Fallback: direct Google Apps Script read via proxyFetch (works on Netlify / GitHub Pages)
  try {
    const remoteRes = await proxyFetch(LOG_SCRIPT_URL, {
      action: 'getPlannedMaintenance',
      sheetId: MAIL_LOG_SHEET_ID,
      sheetName: PLANNED_MAINT_SHEET_NAME,
      bypassCache: true
    });

    if (remoteRes && remoteRes.success !== false) {
      const payload = remoteRes?.data !== undefined ? remoteRes.data : remoteRes;
      const rawItems = Array.isArray(payload)
        ? payload
        : (Array.isArray(payload?.items) ? payload.items : (Array.isArray(payload?.data) ? payload.data : null));

      if (rawItems !== null) {
        return normalizePlannedMaintenanceList(rawItems);
      }
    }
    return null;
  } catch (err) {
    console.warn('Planned maintenance fetch error:', err);
    return null;
  }
}

export async function savePlannedMaintenanceToServer(items: PlannedMaintenancePeriod[]): Promise<boolean> {
  // 1. Try local Express backend (/api/planned-maintenance) when available
  try {
    const res = await fetch('/api/planned-maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items })
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data && data.success && data.sheetSynced !== false) {
        return true;
      }
    }
  } catch {
    // Static host (Netlify / GitHub Pages): fall back to direct Google Apps Script call
  }

  // 2. Fallback: direct Google Apps Script write via proxyFetch (works on Netlify / GitHub Pages)
  try {
    const remoteRes = await proxyFetch(LOG_SCRIPT_URL, {
      action: 'savePlannedMaintenance',
      sheetId: MAIL_LOG_SHEET_ID,
      sheetName: PLANNED_MAINT_SHEET_NAME,
      items
    });

    return Boolean(
      remoteRes &&
      (remoteRes.success === true || remoteRes.status === 'success' || remoteRes?.data?.saved !== undefined)
    );
  } catch (err) {
    console.warn('Planned maintenance save error:', err);
    return false;
  }
}

export interface PlannedDeviationAnalysis {
  period: PlannedMaintenancePeriod;
  plannedStart: string;
  plannedEnd: string;
  plannedDays: number;
  actualStart: string | null;
  actualEnd: string | null;
  actualDays: number;
  isCompleted: boolean;
  isOngoing: boolean;
  /** Negatif: erken başlangıç (gün), Pozitif: geç başlangıç (gün), 0: tam zamanında */
  startShiftDays: number;
  /** Pozitif: planlı bitişten sonra sarkan gün sayısı */
  endBeyondPlannedDays: number;
  /** Negatif: planlı bitişten önce biten gün sayısı, Pozitif: planlı bitişi aşan gün sayısı */
  endShiftDays: number;
  /** Başlangıç kaymasına göre planlı süreye eşit olması gereken beklenen çıkış tarihi */
  expectedAdjustedEnd: string | null;
  /** Gerçek çıkış ile beklenen çıkış arasındaki fark (A_len - P_len). 0 ise eşit. */
  sapmaFarkDays: number;
  /** Planlı kutunun önünde veya arkasında kalan sapma yeşil flu aralıkları */
  preDeviationRange: { start: string; end: string; days: number; type: 'early_start' | 'late_start' } | null;
  postDeviationRange: { start: string; end: string; days: number } | null;
  summaryText: string;
}

const MAINT_CODES = new Set(['B', 'BB', 'TBU', 'KM']);
const FAAL_RETURN_CODES = new Set(['F', 'FY']);

function parseYMDLocal(ymd: string): Date | null {
  const m = String(ymd || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  return isNaN(d.getTime()) ? null : d;
}

export function diffDaysYMD(fromYMD: string, toYMD: string): number {
  const a = parseYMDLocal(fromYMD);
  const b = parseYMDLocal(toYMD);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function addDaysYMD(ymd: string, delta: number): string {
  const d = parseYMDLocal(ymd);
  if (!d) return ymd;
  return formatYMD(addDays(d, delta));
}

function isActivityMaintenanceDay(act: AircraftActivity, dateKey: string): { isMaint: boolean; returnedToFaalSameDay: boolean } {
  const daily = String(act.dailyStatuses?.[dateKey] || '').trim().toUpperCase();
  if (MAINT_CODES.has(daily)) {
    return { isMaint: true, returnedToFaalSameDay: false };
  }

  const startSt = String(act.intraDayStartStatuses?.[dateKey] || '').trim().toUpperCase();
  const hourlyVals = Object.values(act.hourlyStatuses?.[dateKey] || {}).map(s => String(s || '').trim().toUpperCase());
  const events = act.intraDayEvents?.[dateKey] || [];
  const eventVals = events.map(ev => String(ev.status || '').trim().toUpperCase());

  const hasMaintInDay =
    MAINT_CODES.has(startSt) ||
    hourlyVals.some(s => MAINT_CODES.has(s)) ||
    eventVals.some(s => MAINT_CODES.has(s));

  if (!hasMaintInDay) {
    return { isMaint: false, returnedToFaalSameDay: false };
  }

  // Karma günde sarıdan (bakımdan) tekrar yeşile (FAAL) dönüş var mı?
  const lastEvent = events.length > 0 ? String(events[events.length - 1].status || '').trim().toUpperCase() : '';
  const hasFaalEnd = FAAL_RETURN_CODES.has(lastEvent) || (!MAINT_CODES.has(startSt) ? false : hourlyVals.some(s => FAAL_RETURN_CODES.has(s)));
  return { isMaint: true, returnedToFaalSameDay: Boolean(hasFaalEnd) };
}

export function analyzePlannedMaintenanceDeviation(
  act: AircraftActivity,
  period: PlannedMaintenancePeriod,
  todayYMD: string
): PlannedDeviationAnalysis {
  const plannedStart = period.startDate;
  const plannedEnd = period.endDate;
  const plannedDays = Math.max(1, diffDaysYMD(plannedStart, plannedEnd) + 1);

  // Bakım bloklarını taramak için tarih aralığını belirle
  const allKeys = Object.keys(act.dailyStatuses || {}).sort();
  const earliestLog = allKeys[0] || plannedStart;
  const latestLog = allKeys[allKeys.length - 1] || plannedEnd;

  const scanStart = addDaysYMD(plannedStart, -45) < earliestLog ? addDaysYMD(plannedStart, -45) : earliestLog;
  const windowEnd = addDaysYMD(plannedEnd, 45);
  const scanEnd = windowEnd > latestLog ? (windowEnd > todayYMD ? windowEnd : todayYMD) : latestLog;

  const scanStartDate = parseYMDLocal(scanStart);
  const scanEndDate = parseYMDLocal(scanEnd);

  interface MaintBlock {
    start: string;
    end: string;
    days: number;
    returnedSameDayOnEnd: boolean;
  }

  const blocks: MaintBlock[] = [];
  if (scanStartDate && scanEndDate && scanStartDate <= scanEndDate) {
    let cur = new Date(scanStartDate);
    let currentBlock: MaintBlock | null = null;

    while (cur <= scanEndDate) {
      const k = formatYMD(cur);
      const { isMaint, returnedToFaalSameDay } = isActivityMaintenanceDay(act, k);
      if (isMaint) {
        if (!currentBlock) {
          currentBlock = { start: k, end: k, days: 1, returnedSameDayOnEnd: returnedToFaalSameDay };
        } else {
          currentBlock.end = k;
          currentBlock.days += 1;
          currentBlock.returnedSameDayOnEnd = returnedToFaalSameDay;
        }
      } else if (currentBlock) {
        blocks.push(currentBlock);
        currentBlock = null;
      }
      cur = addDays(cur, 1);
    }
    if (currentBlock) {
      blocks.push(currentBlock);
    }
  }

  // En uygun bakım bloğunu seç: önce çakışanlar, yoksa ±21 gün yakın olanlar
  let matchedBlock: MaintBlock | null = null;
  const overlapping = blocks.filter(b => b.start <= plannedEnd && b.end >= plannedStart);
  if (overlapping.length > 0) {
    overlapping.sort((a, b) => {
      const ovA = Math.min(diffDaysYMD(plannedStart, a.end), diffDaysYMD(a.start, plannedEnd)) + 1;
      const ovB = Math.min(diffDaysYMD(plannedStart, b.end), diffDaysYMD(b.start, plannedEnd)) + 1;
      if (ovB !== ovA) return ovB - ovA;
      return b.days - a.days;
    });
    matchedBlock = overlapping[0];
  } else {
    const nearWindowStart = addDaysYMD(plannedStart, -21);
    const nearWindowEnd = addDaysYMD(plannedEnd, 21);
    const nearby = blocks.filter(b => b.end >= nearWindowStart && b.start <= nearWindowEnd);
    if (nearby.length > 0) {
      nearby.sort((a, b) => {
        if (b.days !== a.days) return b.days - a.days;
        return Math.abs(diffDaysYMD(plannedStart, a.start)) - Math.abs(diffDaysYMD(plannedStart, b.start));
      });
      matchedBlock = nearby[0];
    }
  }

  if (!matchedBlock) {
    return {
      period,
      plannedStart,
      plannedEnd,
      plannedDays,
      actualStart: null,
      actualEnd: null,
      actualDays: 0,
      isCompleted: false,
      isOngoing: false,
      startShiftDays: 0,
      endBeyondPlannedDays: 0,
      endShiftDays: 0,
      expectedAdjustedEnd: null,
      sapmaFarkDays: 0,
      preDeviationRange: null,
      postDeviationRange: null,
      summaryText: 'Bu planlı bakım periyodu için henüz gerçekleşen bakım (B/BB/TBU/KM) kaydı oluşmadı.'
    };
  }

  const actualStart = matchedBlock.start;
  const actualEnd = matchedBlock.end;
  const actualDays = matchedBlock.days;

  const nextDayKey = addDaysYMD(actualEnd, 1);
  const nextDaily = String(act.dailyStatuses?.[nextDayKey] || '').trim().toUpperCase();
  const isOngoing =
    !matchedBlock.returnedSameDayOnEnd &&
    actualEnd >= todayYMD &&
    !FAAL_RETURN_CODES.has(nextDaily);
  const isCompleted = !isOngoing;

  const startShiftDays = diffDaysYMD(plannedStart, actualStart); // <0 erken, >0 geç
  const endShiftDays = diffDaysYMD(plannedEnd, actualEnd); // <0 erken bitiş, >0 geç bitiş
  const endBeyondPlannedDays = endShiftDays > 0 ? endShiftDays : 0;

  // Planlanan süre korunarak başlangıç kaymasına göre olması gereken beklenen bitiş tarihi
  const expectedAdjustedEnd = addDaysYMD(plannedEnd, startShiftDays);
  // Gerçekleşen süre planlanandan az ise ekip hızlı çıkarmıştır -> POZİTİF (+), fazla ise NEGATİF (-)
  const sapmaFarkDays = diffDaysYMD(actualEnd, expectedAdjustedEnd); // = plannedDays - actualDays

  let preDeviationRange: PlannedDeviationAnalysis['preDeviationRange'] = null;
  if (startShiftDays < 0) {
    const absEarly = Math.abs(startShiftDays);
    preDeviationRange = {
      start: actualStart,
      end: addDaysYMD(plannedStart, -1),
      days: absEarly,
      type: 'early_start'
    };
  } else if (startShiftDays > 0) {
    const gapEnd = addDaysYMD(actualStart, -1);
    const clampedEnd = gapEnd > plannedEnd ? plannedEnd : gapEnd;
    const gapDays = Math.max(1, diffDaysYMD(plannedStart, clampedEnd) + 1);
    preDeviationRange = {
      start: plannedStart,
      end: clampedEnd,
      days: gapDays,
      type: 'late_start'
    };
  }

  let postDeviationRange: PlannedDeviationAnalysis['postDeviationRange'] = null;
  if (endBeyondPlannedDays > 0) {
    postDeviationRange = {
      start: addDaysYMD(plannedEnd, 1),
      end: actualEnd,
      days: endBeyondPlannedDays
    };
  }

  const startLabel =
    startShiftDays === 0
      ? 'Tam zamanında başladı (0 gün sapma)'
      : startShiftDays < 0
        ? `Planlı başlangıçtan ${Math.abs(startShiftDays)} gün erken başladı`
        : `Planlı başlangıçtan ${startShiftDays} gün geç başladı`;

  let farkLabel = '';
  if (isOngoing) {
    if (sapmaFarkDays < 0) {
      farkLabel = `Planlı Bakım Fark Sapması: ${sapmaFarkDays} gün (Beklenen çıkış ${formatDMY(expectedAdjustedEnd)} tarihini ${Math.abs(sapmaFarkDays)} gün aştı, bakım sürüyor)`;
    } else {
      farkLabel = `Beklenen çıkış ${formatDMY(expectedAdjustedEnd)} (Bakım devam ediyor: ${actualDays}/${plannedDays} gün)`;
    }
  } else {
    if (sapmaFarkDays === 0) {
      farkLabel = `Sapma Fark: 0 gün (Eşit — planlı ${plannedDays} gün süresine tam uydu)`;
    } else if (sapmaFarkDays > 0) {
      farkLabel = `Planlı Bakım Fark Sapması: +${sapmaFarkDays} gün (Planlanandan ${sapmaFarkDays} gün erken/hızlı çıktı)`;
    } else {
      farkLabel = `Planlı Bakım Fark Sapması: ${sapmaFarkDays} gün (Planlanandan ${Math.abs(sapmaFarkDays)} gün geç çıktı)`;
    }
  }

  return {
    period,
    plannedStart,
    plannedEnd,
    plannedDays,
    actualStart,
    actualEnd,
    actualDays,
    isCompleted,
    isOngoing,
    startShiftDays,
    endBeyondPlannedDays,
    endShiftDays,
    expectedAdjustedEnd,
    sapmaFarkDays,
    preDeviationRange,
    postDeviationRange,
    summaryText: `${startLabel} • ${farkLabel}`
  };
}


