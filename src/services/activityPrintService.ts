export interface PrintActivityOptions {
  title?: string;
}

/**
 * Faaliyet Çizelgesi (#activity-table + #activity-notes-section) çıktısını
 * arka planda web sayfası olarak hazırlayıp yatay A4 (üst/alt/yan kenar boşluğu 0)
 * genişliğe sığacak şekilde 1 veya daha fazla yatay sayfaya bölerek doğrudan yazdırır.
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

  // Yatayda her sayfaya okunaklı sığacak maksimum gün/saat sütun sayısı
  const MAX_COLS_PER_PAGE = 32;
  const chunkCount = totalDynamicCols > 34 ? Math.ceil(totalDynamicCols / 30) : 1;
  const colsPerChunk = chunkCount === 1 ? totalDynamicCols : Math.ceil(totalDynamicCols / chunkCount);

  const chunksHtml: string[] = [];
  const allBodyRows = Array.from(tbody.querySelectorAll('tr'));

  for (let chunkIdx = 0; chunkIdx < chunkCount; chunkIdx++) {
    const cStart = chunkIdx * colsPerChunk;
    const cEnd = Math.min(totalDynamicCols - 1, (chunkIdx + 1) * colsPerChunk - 1);
    const curCols = Math.max(0, cEnd - cStart + 1);
    const isLastChunk = chunkIdx === chunkCount - 1;

    // 1. THEAD oluştur
    const chunkThead = document.createElement('thead');
    const newHr1 = document.createElement('tr');
    newHr1.className = headerRow1.className;

    // Sol sabit 4 başlık
    for (let i = 0; i < fixedLeftCount; i++) {
      const thClone = r1Cells[i].cloneNode(true) as HTMLTableCellElement;
      if (!isLastChunk || !hasSummary) {
        thClone.removeAttribute('rowspan');
      }
      newHr1.appendChild(thClone);
    }

    // Sayfadaki tarih/saat başlıkları
    for (let d = cStart; d <= cEnd; d++) {
      const thClone = r1Cells[fixedLeftCount + d].cloneNode(true) as HTMLTableCellElement;
      if (!isLastChunk || !hasSummary) {
        thClone.removeAttribute('rowspan');
      }
      newHr1.appendChild(thClone);
    }

    // Son sayfadaysa özet başlıkları ekle
    if (isLastChunk && hasSummary) {
      for (let s = r1Cells.length - summaryHeaderCount; s < r1Cells.length; s++) {
        newHr1.appendChild(r1Cells[s].cloneNode(true));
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
        const labelTd = origCells[0].cloneNode(true) as HTMLTableCellElement;
        labelTd.colSpan = fixedLeftCount + curCols;
        newRow.appendChild(labelTd);

        if (isLastChunk && hasSummary) {
          for (let ci = 1; ci < origCells.length; ci++) {
            newRow.appendChild(origCells[ci].cloneNode(true));
          }
        }
      } else {
        const trailingCount = hasSummary ? summaryLeafCount : 0;
        const idColCount = Math.max(0, origCells.length - totalDynamicCols - trailingCount);

        for (let i = 0; i < idColCount; i++) {
          newRow.appendChild(origCells[i].cloneNode(true));
        }

        for (let d = cStart; d <= cEnd; d++) {
          const tdIdx = idColCount + d;
          const origTd = origCells[tdIdx];
          if (!origTd) continue;
          const tdClone = origTd.cloneNode(true) as HTMLTableCellElement;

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
            newRow.appendChild(origCells[s].cloneNode(true));
          }
        }
      }

      chunkTbody.appendChild(newRow);
    });

    const chunkTable = document.createElement('table');
    chunkTable.className = 'activity-print-table';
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

  // Geçerli stil kuralları (Tailwind bağımsız, yazdırmada tüm renkler & dikey tarihler eksiksiz çıkar)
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
          margin-bottom: 6px;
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
          padding-bottom: 3px;
          margin-bottom: 4px;
        }
        .chunk-org {
          font-size: 8.5px;
          font-weight: 800;
          color: #065f46;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        .chunk-title {
          font-size: 11px;
          font-weight: 900;
          color: #0f172a;
          text-transform: uppercase;
        }
        table.activity-print-table {
          width: 100%;
          border-collapse: collapse;
          border: 1.5px solid #000000;
          font-size: 9px;
          background: #ffffff;
        }
        table.activity-print-table th,
        table.activity-print-table td {
          border: 1px solid #000000;
          text-align: center;
          vertical-align: middle;
          padding: 1px 2px;
          position: relative;
        }
        table.activity-print-table tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table thead {
          display: table-header-group;
        }
        /* Dikey tarih sütun başlıkları */
        .\\[writing-mode\\:vertical-lr\\] {
          writing-mode: vertical-lr;
          transform: rotate(180deg);
          white-space: nowrap;
          margin: 0 auto;
          font-size: 8px;
          line-height: 1.1;
          padding: 2px 0;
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
        .gap-1\\.5 { gap: 4px; }
        .whitespace-nowrap { white-space: nowrap; }
        .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .text-red-600 { color: #dc2626 !important; }
        .text-white { color: #ffffff !important; }
        .text-black { color: #000000 !important; }
        .font-black { font-weight: 900; }
        .font-bold { font-weight: 700; }
        .uppercase { text-transform: uppercase; }
        .hidden, svg { /* ikon boyutlarını kontrol altında tut */ }
        table.activity-print-table svg {
          width: 10px;
          height: 10px;
          flex-shrink: 0;
        }
        /* Alt Notlar & Açıklamalar Bölümü */
        .print-notes-block {
          margin-top: 8px;
          width: 100%;
          page-break-inside: avoid;
          break-inside: avoid;
          font-size: 9.5px;
        }
        .print-notes-block .grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          margin-bottom: 8px;
        }
        .print-notes-block .grid.md\\:grid-cols-2 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .print-notes-block .flex { display: flex; align-items: center; gap: 6px; }
        .print-notes-block .flex-col { display: flex; flex-direction: column; gap: 4px; align-items: stretch; }
        .print-notes-block table {
          width: 100%;
          border-collapse: collapse;
          font-size: 8.5px;
          margin-top: 6px;
        }
        .print-notes-block th, .print-notes-block td {
          border: 1px solid #cbd5e1;
          padding: 3px 5px;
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
      // A4 Landscape @ 96dpi ≈ 1122px genişlik (kenar payı dahil 1106px)
      const availW = 1106;
      const chunks = Array.from(doc.querySelectorAll('.print-chunk')) as HTMLElement[];
      chunks.forEach((chunk) => {
        const cw = chunk.scrollWidth || availW;
        const scale = Math.min(1, availW / cw);
        if (scale < 1) {
          (chunk.style as any).zoom = scale.toFixed(4);
        }
      });

      const notes = doc.querySelector('.print-notes-block') as HTMLElement | null;
      if (notes) {
        const nw = notes.scrollWidth || availW;
        const nScale = Math.min(1, availW / nw);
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
