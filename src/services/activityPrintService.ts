export interface PrintActivityOptions {
  title?: string;
}

/**
 * Faaliyet Çizelgesi (#activity-table + #activity-notes-section) çıktısını
 * Yatay A4 (A4 landscape) düzende, A4 kağıtlar tarih doğrusu boyunca uç uca yapıştırılacak şekilde hazırlar:
 * - Sayfa başına ~70-80 mantıksal sütun hedeflenir (örn. 7 aylık ~224 sütunluk çizelge 3 yatay sayfaya bölünür).
 * - Sol kimlik sütunları (SIRA NO, KUYRUK NO, HAVA ARACI TİPİ, ÇAĞRI KODU) yalnızca 1. sayfada yer alır,
 *   2. ve 3. sayfalarda tekrarlanmaz.
 * - Tüm sayfalarda başlık, satır yükseklikleri ve yatay sınır çizgileri ortak ölçekle birebir aynı hizada tutulur.
 * - Alttaki lejant/açıklamalar ve planlı bakım tablosu takvim şeridinin üzerine binmez; yer kalmadığında temiz alt sayfaya ayrılır.
 */
export function printActivityGrid(options: PrintActivityOptions = {}) {
  const table = document.getElementById('activity-table') as HTMLTableElement | null;
  if (!table) return;

  const notesEl = document.getElementById('activity-notes-section');
  const titleText =
    options.title ||
    (document.querySelector('.activity-grid-section h3')?.textContent?.trim() || 'FAALİYET ÇİZELGESİ');

  const thead = table.querySelector('thead');
  const tbody = table.querySelector('tbody');
  if (!thead || !tbody) return;

  const headerRows = Array.from(thead.querySelectorAll('tr'));
  const headerRow1 = headerRows[0];
  const headerRow2 = headerRows[1] || null;
  if (!headerRow1) return;

  const r1Cells = Array.from(headerRow1.children) as HTMLTableCellElement[];
  const hasSummary = Boolean(headerRow2);
  // Sol kimlik kolonları: SIRA NO, KUYRUK NO, HAVA ARACI TİPİ, ÇAĞRI KODU (4 adet)
  const fixedLeftCount = 4;
  // Özet başlıkları: hasSummary varsa son 5 TH hücresi (toplam 9 yaprak sütun)
  const summaryHeaderCount = hasSummary ? 5 : 0;
  const summaryLeafCount = hasSummary ? 9 : 0;
  const totalDynamicCols = Math.max(0, r1Cells.length - fixedLeftCount - summaryHeaderCount);

  // Sticky / ekran scroll CSS kalıntılarını temizleyen yardımcı
  const sanitizePrintCellStyle = (el: HTMLElement, isLeftCol: boolean) => {
    el.classList.remove('sticky');
    el.style.position = '';
    el.style.left = '';
    el.style.boxShadow = '';
    if (isLeftCol) {
      el.style.width = '';
      el.style.minWidth = '';
      el.style.maxWidth = '';
    }
  };

  // Yatayda sayfa bölme planı (sayfa başına ~70-80 mantıksal sütun dengesi):
  // Örn. 225 mantıksal sütun (4 kimlik + 212 gün + 9 özet):
  // Sayfa 1: 4 kimlik + ~71 gün = 75 sütun
  // Sayfa 2: ~72 gün = 72 sütun
  // Sayfa 3: ~69 gün + 9 özet = 78 sütun
  const totalLogicalCols = fixedLeftCount + totalDynamicCols + summaryLeafCount;
  let chunkCount = 1;
  if (totalLogicalCols > 78 && totalDynamicCols > 34) {
    chunkCount = Math.max(2, Math.ceil(totalLogicalCols / 76));
  }

  const chunkRanges: Array<{ start: number; end: number }> = [];
  if (chunkCount === 1) {
    chunkRanges.push({ start: 0, end: Math.max(0, totalDynamicCols - 1) });
  } else if (chunkCount === 2) {
    const firstChunkCols = Math.min(
      totalDynamicCols - 1,
      Math.max(1, Math.ceil((totalDynamicCols + (hasSummary ? 5 : 0) - fixedLeftCount) / 2))
    );
    chunkRanges.push({ start: 0, end: firstChunkCols - 1 });
    chunkRanges.push({ start: firstChunkCols, end: totalDynamicCols - 1 });
  } else {
    const idealLogical = totalLogicalCols / chunkCount;
    const firstChunkCols = Math.max(
      1,
      Math.min(totalDynamicCols - (chunkCount - 1), Math.round(idealLogical - fixedLeftCount))
    );
    const lastChunkCols = Math.max(
      1,
      Math.min(
        totalDynamicCols - firstChunkCols - (chunkCount - 2),
        Math.round(idealLogical - Math.round(summaryLeafCount * 0.7))
      )
    );
    const middleTotal = Math.max(0, totalDynamicCols - firstChunkCols - lastChunkCols);
    const middleCount = chunkCount - 2;
    const baseMiddle = Math.floor(middleTotal / middleCount);
    const extraMiddle = middleTotal % middleCount;

    let cursor = 0;
    chunkRanges.push({ start: cursor, end: cursor + firstChunkCols - 1 });
    cursor += firstChunkCols;

    for (let m = 0; m < middleCount; m++) {
      const mCols = baseMiddle + (m < extraMiddle ? 1 : 0);
      chunkRanges.push({ start: cursor, end: cursor + mCols - 1 });
      cursor += mCols;
    }

    chunkRanges.push({ start: cursor, end: totalDynamicCols - 1 });
  }

  // Sayfa başına 70-80 sütuna göre okunaklı ve eşit gün sütunu genişliği
  const maxColsInAnyChunk = Math.max(1, ...chunkRanges.map((r) => r.end - r.start + 1));
  const dateColPx = maxColsInAnyChunk >= 60 ? 13 : maxColsInAnyChunk >= 40 ? 16 : 22;
  const dateFontPx = maxColsInAnyChunk >= 60 ? 7.5 : 8;
  const cellFontPx = maxColsInAnyChunk >= 60 ? 8.5 : 9;

  const chunksHtml: string[] = [];
  const allBodyRows = Array.from(tbody.querySelectorAll('tr'));

  for (let chunkIdx = 0; chunkIdx < chunkCount; chunkIdx++) {
    const { start: cStart, end: cEnd } = chunkRanges[chunkIdx];
    const curCols = Math.max(0, cEnd - cStart + 1);
    const isFirstChunk = chunkIdx === 0;
    const isLastChunk = chunkIdx === chunkCount - 1;
    // Sol 4 kimlik sütunu (SIRA NO, KUYRUK NO, HAVA ARACI TİPİ, ÇAĞRI KODU) YALNIZCA 1. sayfada yer alır
    const includeLeftFixed = isFirstChunk;

    // 1. THEAD oluştur
    const chunkThead = document.createElement('thead');
    const newHr1 = document.createElement('tr');
    newHr1.className = headerRow1.className;

    if (includeLeftFixed) {
      const leftIdClasses = ['id-col-sira', 'id-col-kuyruk', 'id-col-tip', 'id-col-cagri'];
      for (let i = 0; i < fixedLeftCount; i++) {
        const thClone = r1Cells[i].cloneNode(true) as HTMLTableCellElement;
        sanitizePrintCellStyle(thClone, true);
        thClone.classList.add('id-header-th', leftIdClasses[i]);
        if (i === 0) {
          thClone.innerHTML = 'SIRA<br/>NO';
        }
        if (!isLastChunk || !hasSummary) {
          thClone.removeAttribute('rowspan');
        }
        newHr1.appendChild(thClone);
      }
    }

    // Sayfadaki tarih/saat başlıkları
    for (let d = cStart; d <= cEnd; d++) {
      const thClone = r1Cells[fixedLeftCount + d].cloneNode(true) as HTMLTableCellElement;
      sanitizePrintCellStyle(thClone, false);
      thClone.classList.add('date-header-th');
      if (!isLastChunk || !hasSummary) {
        thClone.removeAttribute('rowspan');
      }
      newHr1.appendChild(thClone);
    }

    // Son sayfadaysa özet başlıkları ekle
    if (isLastChunk && hasSummary) {
      for (let s = r1Cells.length - summaryHeaderCount; s < r1Cells.length; s++) {
        const sumTh = r1Cells[s].cloneNode(true) as HTMLTableCellElement;
        sanitizePrintCellStyle(sumTh, false);
        sumTh.classList.add('summary-header-th');
        newHr1.appendChild(sumTh);
      }
    }
    chunkThead.appendChild(newHr1);

    if (isLastChunk && headerRow2) {
      chunkThead.appendChild(headerRow2.cloneNode(true));
    }

    // 2. TBODY oluştur
    const chunkTbody = document.createElement('tbody');
    allBodyRows.forEach((origRow) => {
      const origCells = Array.from(origRow.children) as HTMLTableCellElement[];
      const newRow = document.createElement('tr');
      newRow.className = origRow.className;
      newRow.setAttribute('style', origRow.getAttribute('style') || '');

      const firstCellColSpan = origCells[0]?.colSpan || 1;
      const isSummaryTotalRow = firstCellColSpan > 4;

      if (isSummaryTotalRow) {
        const isGrandTotal =
          origRow.className.includes('bg-gray-900') ||
          (origCells[0]?.textContent || '').includes('GENEL TOPLAM');
        newRow.classList.add(isGrandTotal ? 'print-grand-total-row' : 'print-total-row');

        const labelTd = origCells[0].cloneNode(true) as HTMLTableCellElement;
        sanitizePrintCellStyle(labelTd, false);
        labelTd.colSpan = (includeLeftFixed ? fixedLeftCount : 0) + curCols;
        if (!isLastChunk) {
          labelTd.textContent = isFirstChunk ? (origCells[0].textContent || '') : '';
        }
        newRow.appendChild(labelTd);

        if (isLastChunk && hasSummary) {
          for (let ci = 1; ci < origCells.length; ci++) {
            const sumTd = origCells[ci].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(sumTd, false);
            sumTd.classList.add('summary-data-td');
            newRow.appendChild(sumTd);
          }
        }
      } else {
        newRow.classList.add('print-data-row');
        const trailingCount = hasSummary ? summaryLeafCount : 0;
        const idColCount = Math.max(0, origCells.length - totalDynamicCols - trailingCount);

        if (includeLeftFixed) {
          // showTypeTd true ise 4 hücre (SIRA, KUYRUK, TİP, ÇAĞRI), değilse 3 hücre (SIRA, KUYRUK, ÇAĞRI)
          for (let i = 0; i < idColCount; i++) {
            const idTd = origCells[i].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(idTd, true);
            idTd.classList.add('id-data-td');
            if (i === 0) idTd.classList.add('id-col-sira');
            else if (i === 1) idTd.classList.add('id-col-kuyruk');
            else if (idColCount === 4 && i === 2) idTd.classList.add('id-col-tip');
            else idTd.classList.add('id-col-cagri');
            newRow.appendChild(idTd);
          }
        }

        for (let d = cStart; d <= cEnd; d++) {
          const tdIdx = idColCount + d;
          const origTd = origCells[tdIdx];
          if (!origTd) continue;
          const tdClone = origTd.cloneNode(true) as HTMLTableCellElement;
          sanitizePrintCellStyle(tdClone, false);
          tdClone.classList.add('date-data-td');

          // Çoklu sütuna taşan planlı bakım / sapma etiketi sayfa sınırını aşıyorsa kırp
          const spanWrappers = tdClone.querySelectorAll('[data-span-cols]');
          spanWrappers.forEach((el) => {
            const rawSpan = parseInt(el.getAttribute('data-span-cols') || '1', 10);
            const remainingCols = cEnd - d + 1;
            if (rawSpan > remainingCols) {
              const clamped = Math.max(1, remainingCols);
              (el as HTMLElement).style.width = `calc(${clamped * 100}% + ${clamped - 1}px)`;
            }
          });

          newRow.appendChild(tdClone);
        }

        if (isLastChunk && hasSummary) {
          const startSummary = origCells.length - trailingCount;
          for (let s = startSummary; s < origCells.length; s++) {
            const sumTd = origCells[s].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(sumTd, false);
            sumTd.classList.add('summary-data-td');
            newRow.appendChild(sumTd);
          }
        }
      }

      chunkTbody.appendChild(newRow);
    });

    const chunkTable = document.createElement('table');
    chunkTable.className = `activity-print-table ${chunkCount === 1 ? 'single-page-table' : 'multi-page-table'} ${includeLeftFixed ? 'has-left-cols' : 'continuation-cols'}`;
    chunkTable.appendChild(chunkThead);
    chunkTable.appendChild(chunkTbody);

    const dateRangeNote =
      chunkCount > 1
        ? ` (Bölüm ${chunkIdx + 1} / ${chunkCount})`
        : '';

    chunksHtml.push(`
      <div class="print-chunk ${chunkIdx < chunkCount - 1 ? 'page-break' : ''}">
        <div class="chunk-header">
          <div class="chunk-org">T.C. TARIM VE ORMAN BAKANLIĞI • ORMAN GENEL MÜDÜRLÜĞÜ • HAVACILIK DAİRESİ BAŞKANLIĞI</div>
          <div class="chunk-title">${titleText}${dateRangeNote}</div>
        </div>
        ${chunkTable.outerHTML}
      </div>
    `);
  }

  let notesHtml = '';
  if (notesEl) {
    const notesClone = notesEl.cloneNode(true) as HTMLElement;
    notesHtml = `
      <div class="print-notes-block">
        ${notesClone.outerHTML}
      </div>
    `;
  }

  const fullHtml = `
    <!DOCTYPE html>
    <html lang="tr">
    <head>
      <meta charset="utf-8" />
      <title>${titleText}</title>
      <style>
        @page {
          size: A4 landscape;
          margin: 2mm !important;
        }
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          color: #000000;
          font-family: 'Segoe UI', Arial, sans-serif;
        }
        .print-container {
          width: 100%;
          padding: 0;
        }
        .print-chunk {
          width: max-content;
          min-width: 100%;
          margin-bottom: 4px;
        }
        .page-break {
          page-break-after: always;
          break-after: page;
        }
        .notes-page-break {
          page-break-before: always;
          break-before: page;
          margin-top: 0 !important;
        }
        .chunk-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 2px solid #064e3b;
          padding-bottom: 2px;
          margin-bottom: 3px;
          height: 20px;
        }
        .chunk-org {
          font-size: 8px;
          font-weight: 800;
          color: #065f46;
          text-transform: uppercase;
          letter-spacing: 0.4px;
          white-space: nowrap;
        }
        .chunk-title {
          font-size: 10px;
          font-weight: 900;
          color: #0f172a;
          text-transform: uppercase;
          white-space: nowrap;
        }
        table.activity-print-table {
          border-collapse: collapse;
          border: 1.5px solid #000000;
          font-size: ${cellFontPx}px;
          background: #ffffff;
        }
        table.activity-print-table.single-page-table {
          width: 100%;
        }
        table.activity-print-table.multi-page-table {
          width: auto;
        }
        table.activity-print-table th,
        table.activity-print-table td {
          border: 1px solid #000000;
          text-align: center;
          vertical-align: middle;
          padding: 1px;
          position: relative;
        }
        table.activity-print-table thead {
          display: table-header-group;
          height: 58px;
        }
        table.activity-print-table th.date-header-th,
        table.activity-print-table th.id-header-th {
          height: 58px;
        }
        /* Sol 4 kimlik sütunu yalnızca 1. sayfada kompakt ve okunaklı yerleşir */
        table.activity-print-table .id-col-sira,
        table.activity-print-table .id-col-kuyruk,
        table.activity-print-table .id-col-tip,
        table.activity-print-table .id-col-cagri {
          width: 1%;
          white-space: nowrap;
          padding: 1px 3px !important;
        }
        table.activity-print-table th.id-col-sira,
        table.activity-print-table td.id-col-sira {
          font-size: 7.5px !important;
          line-height: 1.05;
        }
        table.activity-print-table th.id-col-kuyruk,
        table.activity-print-table td.id-col-kuyruk {
          font-size: 8px !important;
        }
        table.activity-print-table th.id-col-tip,
        table.activity-print-table td.id-col-tip {
          font-size: 8px !important;
          background-color: #f8fafc !important;
        }
        table.activity-print-table th.id-col-cagri,
        table.activity-print-table td.id-col-cagri {
          font-size: 8px !important;
        }
        table.activity-print-table th.date-header-th,
        table.activity-print-table td.date-data-td {
          min-width: ${dateColPx}px;
          width: ${dateColPx}px;
          padding: 0.5px !important;
          font-size: ${cellFontPx}px;
        }
        table.activity-print-table td.summary-data-td,
        table.activity-print-table th.summary-header-th {
          white-space: nowrap;
          padding: 1px 3px !important;
          font-size: 7.5px;
        }
        table.activity-print-table tr.print-data-row {
          height: 20px;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table tr.print-data-row td > div.min-h-\\[24px\\] {
          min-height: 16px !important;
        }
        table.activity-print-table tr.print-total-row {
          height: 18px;
          font-weight: 900;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table tr.print-grand-total-row {
          height: 22px;
          font-weight: 900;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        /* Dikey tarih sütun başlıkları */
        .\\[writing-mode\\:vertical-lr\\] {
          writing-mode: vertical-lr;
          transform: rotate(180deg);
          white-space: nowrap;
          margin: 0 auto;
          font-size: ${dateFontPx}px;
          line-height: 1;
          padding: 1px 0;
        }
        /* Tailwind bağımsız konumlama ve renk yardımcıları (işaretçiler & bugünün çizgisi) */
        .relative { position: relative; }
        .absolute { position: absolute; }
        .inset-0 { top: 0; right: 0; bottom: 0; left: 0; }
        .inset-y-0 { top: 0; bottom: 0; }
        .top-0 { top: 0; }
        .left-0 { left: 0; }
        .right-\\[-2px\\] { right: -2px; }
        .w-0 { width: 0; }
        .h-full { height: 100%; }
        .w-full { width: 100%; }
        .z-\\[10\\] { z-index: 10; }
        .z-\\[24\\] { z-index: 24; }
        .z-\\[25\\] { z-index: 25; }
        .z-\\[35\\] { z-index: 35; }
        .z-\\[36\\] { z-index: 36; }
        .z-\\[37\\] { z-index: 37; }
        .z-\\[50\\] { z-index: 50; }
        .z-\\[100\\] { z-index: 100; }
        .border-r-\\[3\\.5px\\] { border-right-width: 3px; border-right-style: dashed; }
        .border-dashed { border-style: dashed; }
        .border-red-600 { border-color: #dc2626 !important; }
        .border-t-2 { border-top-width: 2px; border-top-style: solid; }
        .border-t-slate-800 { border-top-color: #1e293b !important; }
        .border-black { border-color: #000000 !important; }
        .pointer-events-none { pointer-events: none; }
        .overflow-hidden { overflow: hidden; }
        .flex { display: flex; }
        .inline-flex { display: inline-flex; }
        .items-center { align-items: center; }
        .justify-center { justify-content: center; }
        .gap-1\\.5 { gap: 2px; }
        .px-1 { padding-left: 3px; padding-right: 3px; }
        .px-1\\.5 { padding-left: 4px; padding-right: 4px; }
        .py-0\\.5 { padding-top: 1px; padding-bottom: 1px; }
        .px-4 { padding-left: 8px; padding-right: 8px; }
        .text-right { text-align: right !important; }
        .rounded { border-radius: 3px; }
        .whitespace-nowrap { white-space: nowrap; }
        .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .text-red-600 { color: #dc2626 !important; }
        .text-red-900 { color: #7f1d1d !important; }
        .text-white { color: #ffffff !important; }
        .text-black { color: #000000 !important; }
        .text-gray-900 { color: #111827 !important; }
        .bg-white { background-color: #ffffff !important; }
        .bg-slate-50 { background-color: #f8fafc !important; }
        .bg-gray-50 { background-color: #f9fafb !important; }
        .bg-gray-100 { background-color: #f3f4f6 !important; }
        .bg-gray-200 { background-color: #e5e7eb !important; }
        .bg-gray-900 { background-color: #111827 !important; }
        .bg-emerald-700 { background-color: #047857 !important; }
        .bg-\\[\\#ffff00\\], .bg-\\[\\#FFFF00\\] { background-color: #ffff00 !important; }
        .bg-\\[\\#ff0000\\], .bg-\\[\\#FF0000\\] { background-color: #ff0000 !important; }
        .bg-\\[\\#7030a0\\], .bg-\\[\\#7030A0\\] { background-color: #7030a0 !important; }
        .bg-\\[\\#40E0D0\\] { background-color: #40E0D0 !important; }
        .bg-\\[\\#DCFCE7\\], .bg-\\[\\#dcfce7\\] { background-color: #dcfce7 !important; }
        .bg-\\[\\#00b0f0\\] { background-color: #00b0f0 !important; }
        .bg-\\[\\#ffc000\\] { background-color: #ffc000 !important; }
        .bg-orange-600\\/80 { background-color: rgba(234, 88, 12, 0.85) !important; color: #ffffff !important; }
        .font-black { font-weight: 900; }
        .font-bold { font-weight: 700; }
        .uppercase { text-transform: uppercase; }
        table.activity-print-table svg {
          width: 9px;
          height: 9px;
          flex-shrink: 0;
        }
        /* Alt Notlar, Lejant ve Planlı Bakım Tablosu */
        .print-notes-block {
          margin-top: 8px;
          width: 100%;
          font-size: 8.5px;
        }
        .print-notes-block #activity-notes-section {
          margin-top: 0 !important;
          padding: 8px 10px !important;
          border-radius: 8px !important;
          border: 1.5px solid #cbd5e1 !important;
          background-color: #f8fafc !important;
        }
        .print-notes-block h4 {
          font-size: 10px !important;
          font-weight: 900 !important;
          margin: 0 0 6px 0 !important;
          padding-left: 8px !important;
          border-left: 4px solid #1e293b !important;
        }
        .print-notes-block .grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          margin-bottom: 6px !important;
        }
        .print-notes-block .grid.md\\:grid-cols-2 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          margin-top: 6px !important;
        }
        .print-notes-block .w-10.h-10 {
          width: 24px !important;
          height: 24px !important;
          font-size: 9px !important;
          border: 1.5px solid #000000 !important;
          flex-shrink: 0;
        }
        .print-notes-block .flex { display: flex; align-items: center; gap: 6px; }
        .print-notes-block .flex-col { display: flex; flex-direction: column; gap: 4px; align-items: stretch; }
        .print-notes-block .space-y-3 > * + * { margin-top: 4px !important; }
        .print-notes-block p { font-size: 8px !important; line-height: 1.25 !important; margin: 2px 0 !important; }
        .print-notes-block #planned-deviation-notes {
          margin-top: 8px !important;
          padding-top: 6px !important;
          border-top: 2px solid #fdba74 !important;
        }
        .print-notes-block #planned-deviation-notes h5 {
          font-size: 9px !important;
          font-weight: 900 !important;
          margin: 0 0 4px 0 !important;
          color: #7c2d12 !important;
          border-left: 4px solid #ea580c !important;
          padding-left: 6px !important;
        }
        .print-notes-block table {
          width: 100%;
          border-collapse: collapse;
          font-size: 8px;
          margin-top: 4px;
          background: #ffffff;
        }
        .print-notes-block table thead {
          display: table-header-group;
        }
        .print-notes-block table tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .print-notes-block th, .print-notes-block td {
          border: 1px solid #94a3b8;
          padding: 3px 5px;
          text-align: left;
        }
        .print-notes-block th {
          background-color: #ffedd5 !important;
          color: #7c2d12 !important;
          font-weight: 900;
        }
      </style>
    </head>
    <body>
      <div class="print-container">
        ${chunksHtml.join('\n')}
        ${notesHtml}
      </div>
    </body>
    </html>
  `;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '297mm';
  iframe.style.height = '210mm';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-1';
  document.body.appendChild(iframe);

  const cleanup = () => {
    try {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    } catch {
      // ignore
    }
  };

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    cleanup();
    return;
  }

  doc.open();
  doc.write(fullHtml);
  doc.close();

  const triggerPrint = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }

    try {
      // A4 Landscape @ 96dpi (2mm kenar payı düşülmüş alan ≈ 1107 x 778px)
      const availW = 1107;
      const availH = 778;
      const chunks = Array.from(doc.querySelectorAll('.print-chunk')) as HTMLElement[];
      const chunkTables = Array.from(doc.querySelectorAll('table.activity-print-table')) as HTMLTableElement[];

      // 1. Tüm sayfalarda başlık ve satır yüksekliklerini birebir eşitle (yapıştırmada satır kaymasını önle)
      if (chunkTables.length > 1) {
        const maxTheadH = Math.max(
          58,
          ...chunkTables.map((t) => Math.ceil(t.tHead?.getBoundingClientRect().height || 0))
        );
        chunkTables.forEach((t) => {
          if (t.tHead) {
            t.tHead.style.height = `${maxTheadH}px`;
            Array.from(t.tHead.querySelectorAll('th.date-header-th, th.id-header-th')).forEach((th) => {
              (th as HTMLElement).style.height = `${maxTheadH}px`;
            });
          }
        });

        const rowCount = chunkTables[0]?.tBodies[0]?.rows.length || 0;
        for (let r = 0; r < rowCount; r++) {
          const maxRH = Math.max(
            18,
            ...chunkTables.map((t) => Math.ceil(t.tBodies[0]?.rows[r]?.getBoundingClientRect().height || 0))
          );
          chunkTables.forEach((t) => {
            const rowEl = t.tBodies[0]?.rows[r];
            if (rowEl) {
              rowEl.style.height = `${maxRH}px`;
            }
          });
        }
      }

      // 2. Tüm yatay şerit sayfalarına en geniş ve en yüksek parçaya göre TEK bir ortak ölçek uygula
      let minWidthScale = 1;
      chunks.forEach((chunk) => {
        const cw = chunk.scrollWidth || availW;
        const s = Math.min(1, availW / cw);
        if (s < minWidthScale) minWidthScale = s;
      });

      let finalScale = minWidthScale;
      chunks.forEach((chunk) => {
        const ch = chunk.scrollHeight || availH;
        const hs = Math.min(1, (availH - 6) / ch);
        if (hs < finalScale) finalScale = hs;
      });

      chunks.forEach((chunk) => {
        if (finalScale < 1) {
          (chunk.style as any).zoom = finalScale.toFixed(4);
        }
      });

      // 3. Alttaki lejant & planlı bakım tablosu üstteki takvim şeridine binmesin;
      //    son sayfanın altında yeterli boşluk yoksa temiz şekilde bir sonraki sayfaya geçsin.
      const notes = doc.querySelector('.print-notes-block') as HTMLElement | null;
      const lastChunk = chunks[chunks.length - 1];
      if (notes) {
        const nw = notes.scrollWidth || availW;
        const nWidthScale = Math.min(1, availW / nw);
        if (nWidthScale < 1) {
          (notes.style as any).zoom = nWidthScale.toFixed(4);
        }

        if (lastChunk) {
          const lastChunkH = (lastChunk.scrollHeight || 0) * finalScale + 12;
          const remainingH = availH - lastChunkH;
          const notesH = (notes.scrollHeight || 0) * nWidthScale;
          if (notesH > remainingH - 8) {
            notes.classList.add('notes-page-break');
          }
        }
      }
    } catch {
      // ignore layout measurement errors
    }

    win.addEventListener('afterprint', () => {
      setTimeout(cleanup, 300);
    }, { once: true });

    setTimeout(cleanup, 60000);

    win.focus();
    win.print();
  };

  setTimeout(triggerPrint, 150);
}
