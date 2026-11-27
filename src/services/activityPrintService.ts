export interface PrintActivityOptions {
  title?: string;
}

/**
 * Faaliyet Çizelgesi (#activity-table + #activity-notes-section) çıktısını
 * yatayda A4 kağıtlar yan yana yapıştırılacak şekilde (tarih doğrusu boyunca) hazırlar:
 * - Yazdırmada "ÇAĞRI KODU" sütunu yer almaz.
 * - "SIRA NO, KUYRUK NO, HAVA ARACI TİPİ" sütunları minimum genişlikte ve yalnızca ilk sayfada (Bölüm 1) yer alır,
 *   devam sayfalarında tekrarlanmaz.
 * - 1 aya kadar 1 sayfa, 7 aya kadar (<= 220 gün) toplam 2 sayfaya sığdırır ve tüm sayfaları aynı dikey ölçekle hizalar.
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
  // Ekrandaki sol kimlik kolonları: 0: SIRA NO, 1: KUYRUK NO, 2: HAVA ARACI TİPİ, 3: ÇAĞRI KODU
  const fixedLeftCount = 4;
  // Yazdırmada ÇAĞRI KODU (index 3) hariç tutulur -> 3 sol kolon kalır
  const printableLeftCount = 3;
  // Özet başlıkları: hasSummary varsa son 5 TH hücresi (toplam 9 yaprak sütun)
  const summaryHeaderCount = hasSummary ? 5 : 0;
  const summaryLeafCount = hasSummary ? 9 : 0;
  const totalDynamicCols = Math.max(0, r1Cells.length - fixedLeftCount - summaryHeaderCount);

  // Sticky / ekran CSS kalıntılarını temizleyen yardımcı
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

  // Yatayda sayfa bölme planı:
  // - 1 aya kadar (<= 34 gün): 1 sayfa
  // - 7 aya kadar (35 - 220 gün): 2 sayfa (Bölüm 1: SIRA/KUYRUK/TİP + ilk tarihler, Bölüm 2: Kalan tarihler + özet)
  // - 7 aydan uzun (> 220 gün): her sayfada ~108 gün
  let chunkRanges: Array<{ start: number; end: number }> = [];
  if (totalDynamicCols <= 34) {
    chunkRanges = [{ start: 0, end: totalDynamicCols - 1 }];
  } else if (totalDynamicCols <= 220) {
    // Sayfa 1'de 3 dar kimlik sütunu var, Sayfa 2'de 9 özet sütunu var -> görsel genişliği dengelemek için Pay 1 biraz daha fazla gün alır
    const firstChunkCols = Math.min(
      totalDynamicCols - 1,
      Math.max(1, Math.ceil((totalDynamicCols + (hasSummary ? 5 : 0)) / 2))
    );
    chunkRanges = [
      { start: 0, end: firstChunkCols - 1 },
      { start: firstChunkCols, end: totalDynamicCols - 1 },
    ];
  } else {
    const chunkCount = Math.ceil(totalDynamicCols / 108);
    const colsPerChunk = Math.ceil(totalDynamicCols / chunkCount);
    for (let i = 0; i < chunkCount; i++) {
      const start = i * colsPerChunk;
      const end = Math.min(totalDynamicCols - 1, (i + 1) * colsPerChunk - 1);
      if (start <= end) {
        chunkRanges.push({ start, end });
      }
    }
  }

  // Tarih hücrelerinin genişliğini gün yoğunluğuna göre ayarla (7 aya kadar 2 sayfaya yüksek okunaklılıkla sığsın)
  const maxColsInAnyChunk = Math.max(1, ...chunkRanges.map((r) => r.end - r.start + 1));
  const dateColPx = maxColsInAnyChunk > 75 ? 10 : maxColsInAnyChunk > 45 ? 14 : 20;
  const dateFontPx = maxColsInAnyChunk > 75 ? 6.5 : maxColsInAnyChunk > 45 ? 7 : 7.5;
  const cellFontPx = maxColsInAnyChunk > 75 ? 7 : 8.5;

  const chunkCount = chunkRanges.length;
  const chunksHtml: string[] = [];
  const allBodyRows = Array.from(tbody.querySelectorAll('tr'));

  for (let chunkIdx = 0; chunkIdx < chunkCount; chunkIdx++) {
    const { start: cStart, end: cEnd } = chunkRanges[chunkIdx];
    const curCols = Math.max(0, cEnd - cStart + 1);
    const isFirstChunk = chunkIdx === 0;
    const isLastChunk = chunkIdx === chunkCount - 1;
    // Sol kimlik kolonları (SIRA NO, KUYRUK NO, HAVA ARACI TİPİ) YALNIZCA ilk sayfada basılır
    const includeLeftFixed = isFirstChunk;

    // 1. THEAD oluştur
    const chunkThead = document.createElement('thead');
    const newHr1 = document.createElement('tr');
    newHr1.className = headerRow1.className;

    if (includeLeftFixed) {
      // Yalnızca 0: SIRA NO, 1: KUYRUK NO, 2: HAVA ARACI TİPİ (3: ÇAĞRI KODU atlanır)
      const leftIdClasses = ['id-col-sira', 'id-col-kuyruk', 'id-col-tip'];
      for (let i = 0; i < printableLeftCount; i++) {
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
        const isGrandTotal = origRow.className.includes('bg-gray-900') || (origCells[0]?.textContent || '').includes('GENEL TOPLAM');
        newRow.classList.add(isGrandTotal ? 'print-grand-total-row' : 'print-total-row');

        const labelTd = origCells[0].cloneNode(true) as HTMLTableCellElement;
        sanitizePrintCellStyle(labelTd, false);
        labelTd.colSpan = (includeLeftFixed ? printableLeftCount : 0) + curCols;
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
          // ÇAĞRI KODU daima idColCount'un son hücresidir (origCells[idColCount - 1]); onu atlayıp sadece ilk hücreleri al
          const printableCellCount = Math.max(0, idColCount - 1);
          for (let i = 0; i < printableCellCount; i++) {
            const idTd = origCells[i].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(idTd, true);
            idTd.classList.add('id-data-td');
            if (i === 0) idTd.classList.add('id-col-sira');
            else if (i === 1) idTd.classList.add('id-col-kuyruk');
            else if (i === 2) idTd.classList.add('id-col-tip');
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

          // Eğer çoklu sütuna taşan planlı bakım / sapma etiketi parça sınırını aşıyorsa kırp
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
    chunkTable.className = `activity-print-table ${includeLeftFixed ? 'has-left-cols' : 'continuation-cols'}`;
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
          margin: 0mm !important;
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
          padding: 1.5mm 2mm;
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
          width: 100%;
          border-collapse: collapse;
          border: 1.5px solid #000000;
          font-size: ${cellFontPx}px;
          background: #ffffff;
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
          height: 52px;
        }
        table.activity-print-table th.date-header-th,
        table.activity-print-table th.id-header-th {
          height: 52px;
        }
        /* Sol kimlik kolonları (SIRA NO, KUYRUK NO, HAVA ARACI TİPİ) minimum genişlik */
        table.activity-print-table .id-col-sira,
        table.activity-print-table .id-col-kuyruk,
        table.activity-print-table .id-col-tip {
          width: 1%;
          white-space: nowrap;
          padding: 1px 2px !important;
        }
        table.activity-print-table th.id-col-sira,
        table.activity-print-table td.id-col-sira {
          font-size: 7px !important;
          line-height: 1.05;
        }
        table.activity-print-table th.id-col-kuyruk,
        table.activity-print-table td.id-col-kuyruk {
          font-size: 7.5px !important;
        }
        table.activity-print-table th.id-col-tip,
        table.activity-print-table td.id-col-tip {
          font-size: 7.5px !important;
        }
        table.activity-print-table td.id-col-tip svg {
          width: 8px;
          height: 8px;
        }
        table.activity-print-table td.id-col-tip .gap-1\\.5 {
          gap: 2px;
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
          padding: 1px 2px !important;
          font-size: 7.5px;
        }
        table.activity-print-table tr.print-data-row {
          height: 18px;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table tr.print-data-row td > div.min-h-\\[24px\\] {
          min-height: 15px !important;
        }
        table.activity-print-table tr.print-total-row {
          height: 16px;
          font-weight: 900;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table tr.print-grand-total-row {
          height: 20px;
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
        .relative { position: relative; }
        .absolute { position: absolute; }
        .inset-0 { top: 0; right: 0; bottom: 0; left: 0; }
        .inset-y-0 { top: 0; bottom: 0; }
        .left-0 { left: 0; }
        .flex { display: flex; }
        .inline-flex { display: inline-flex; }
        .items-center { align-items: center; }
        .justify-center { justify-content: center; }
        .gap-1\\.5 { gap: 2px; }
        .whitespace-nowrap { white-space: nowrap; }
        .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .text-red-600 { color: #dc2626 !important; }
        .text-white { color: #ffffff !important; }
        .text-black { color: #000000 !important; }
        .font-black { font-weight: 900; }
        .font-bold { font-weight: 700; }
        .uppercase { text-transform: uppercase; }
        table.activity-print-table svg {
          width: 8px;
          height: 8px;
          flex-shrink: 0;
        }
        /* Alt Notlar & Açıklamalar Bölümü (2 sayfa hedefine sığacak kompakt düzen) */
        .print-notes-block {
          margin-top: 4px;
          width: 100%;
          page-break-inside: avoid;
          break-inside: avoid;
          font-size: 7.5px;
        }
        .print-notes-block #activity-notes-section {
          margin-top: 0 !important;
          padding: 5px 7px !important;
          border-radius: 6px !important;
        }
        .print-notes-block h4 {
          font-size: 8.5px !important;
          margin-bottom: 4px !important;
        }
        .print-notes-block .grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 5px;
          margin-bottom: 4px !important;
        }
        .print-notes-block .grid.md\\:grid-cols-2 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          margin-top: 3px !important;
        }
        .print-notes-block .w-10.h-10 {
          width: 18px !important;
          height: 18px !important;
          font-size: 7.5px !important;
        }
        .print-notes-block .flex { display: flex; align-items: center; gap: 4px; }
        .print-notes-block .flex-col { display: flex; flex-direction: column; gap: 2px; align-items: stretch; }
        .print-notes-block .space-y-3 > * + * { margin-top: 2px !important; }
        .print-notes-block p { font-size: 7px !important; line-height: 1.15 !important; }
        .print-notes-block table {
          width: 100%;
          border-collapse: collapse;
          font-size: 7px;
          margin-top: 3px;
        }
        .print-notes-block th, .print-notes-block td {
          border: 1px solid #cbd5e1;
          padding: 2px 3px;
          text-align: left;
        }
        .print-notes-block th {
          background-color: #f1f5f9 !important;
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
      // A4 Landscape @ 96dpi ≈ 1122x793px (kenar payı dahil 1106x776px)
      const availW = 1106;
      const availH = 776;
      const chunks = Array.from(doc.querySelectorAll('.print-chunk')) as HTMLElement[];

      // Tüm sayfalar yatayda yan yana yapıştırıldığında satırların birebir hizalanması için
      // en geniş chunk'a göre tek bir ortak ölçek (minWidthScale) hesaplanıp hepsine uygulanır.
      let minWidthScale = 1;
      chunks.forEach((chunk) => {
        const cw = chunk.scrollWidth || availW;
        const s = Math.min(1, availW / cw);
        if (s < minWidthScale) minWidthScale = s;
      });

      // Her chunk'ın dikeyde tek sayfaya sığmasını da garanti et
      let finalScale = minWidthScale;
      chunks.forEach((chunk) => {
        const ch = chunk.scrollHeight || availH;
        const hs = Math.min(1, (availH - 8) / ch);
        if (hs < finalScale) finalScale = hs;
      });

      chunks.forEach((chunk) => {
        if (finalScale < 1) {
          (chunk.style as any).zoom = finalScale.toFixed(4);
        }
      });

      const notes = doc.querySelector('.print-notes-block') as HTMLElement | null;
      const lastChunk = chunks[chunks.length - 1];
      if (notes) {
        const nw = notes.scrollWidth || availW;
        let nScale = Math.min(1, availW / nw);

        if (lastChunk) {
          const lastChunkBottom = (lastChunk.scrollHeight || 0) * finalScale + 10;
          const remainingH = Math.max(0, availH - lastChunkBottom);
          const nh = notes.scrollHeight || 1;
          if (remainingH > 50 && nh * nScale > remainingH) {
            const fitNotesH = remainingH / nh;
            if (fitNotesH >= 0.42) {
              nScale = Math.min(nScale, fitNotesH);
            }
          }
        }

        if (nScale < 1) {
          (notes.style as any).zoom = nScale.toFixed(4);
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
