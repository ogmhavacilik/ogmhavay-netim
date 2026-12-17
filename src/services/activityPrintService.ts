export interface PrintActivityOptions {
  title?: string;
}

/**
 * Faaliyet Çizelgesi (#activity-table + #activity-notes-section) çıktısını
 * Yatay A4 (A4 landscape) düzende, HER SAYFA 1 AY olacak şekilde hazırlar:
 * - Seçili tarih aralığındaki her takvim ayı kendi ayrı sayfasına yerleştirilir.
 * - Sol kimlik sütunları (SIRA NO, KUYRUK NO, HAVA ARACI TİPİ, ÇAĞRI KODU) HER ay sayfasının başında yer alır.
 * - Sağ özet sütunları (9 rakamsal sütun) HER ay sayfasının sonunda yalnızca o aya göre hesaplanıp gösterilir.
 * - Sabit `colgroup` + `table-layout: fixed` sayesinde sütun oranları bozulmaz, A4 yatay genişliğine tam oturur.
 * - Sonraki aya sarkan planlı bakım dikdörtgenleri ay sınırında açık bırakılır ve sağ uçta "DEVAM EDİYOR →" yazar.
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
  // Özet başlıkları: hasSummary varsa son 5 TH hücresi (toplam 9 veri sütununa karşılık gelir)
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

  // Her sayfa 1 takvim ayı olacak şekilde tarih sütunlarını aylara göre grupla
  const TURKISH_MONTHS = [
    'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN',
    'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'
  ];

  const chunkRanges: Array<{
    start: number;
    end: number;
    label: string;
    firstDateKey: string;
    lastDateKey: string;
  }> = [];
  if (totalDynamicCols > 0) {
    let curKey: string | null = null;
    let curLabel = '';
    let curStart = 0;
    let curFirstDateKey = '';
    let curLastDateKey = '';

    for (let d = 0; d < totalDynamicCols; d++) {
      const thText = (r1Cells[fixedLeftCount + d]?.textContent || '').trim();
      const dateMatch = thText.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
      const dateKey = dateMatch
        ? `${dateMatch[3]}-${String(parseInt(dateMatch[2], 10)).padStart(2, '0')}-${String(parseInt(dateMatch[1], 10)).padStart(2, '0')}`
        : '';
      const monthKey = dateMatch
        ? `${dateMatch[3]}-${String(parseInt(dateMatch[2], 10)).padStart(2, '0')}`
        : 'SINGLE';
      const monthIdx = dateMatch ? parseInt(dateMatch[2], 10) - 1 : -1;
      const monthLabel =
        dateMatch && monthIdx >= 0 && monthIdx < 12
          ? `${TURKISH_MONTHS[monthIdx]} ${dateMatch[3]}`
          : '';

      if (curKey === null) {
        curKey = monthKey;
        curLabel = monthLabel;
        curStart = d;
        curFirstDateKey = dateKey;
        curLastDateKey = dateKey;
      } else if (monthKey !== curKey) {
        chunkRanges.push({
          start: curStart,
          end: d - 1,
          label: curLabel,
          firstDateKey: curFirstDateKey,
          lastDateKey: curLastDateKey,
        });
        curKey = monthKey;
        curLabel = monthLabel;
        curStart = d;
        curFirstDateKey = dateKey;
        curLastDateKey = dateKey;
      } else if (dateKey) {
        curLastDateKey = dateKey;
      }
    }

    if (curKey !== null) {
      chunkRanges.push({
        start: curStart,
        end: totalDynamicCols - 1,
        label: curLabel,
        firstDateKey: curFirstDateKey,
        lastDateKey: curLastDateKey,
      });
    }
  } else {
    chunkRanges.push({ start: 0, end: -1, label: '', firstDateKey: '', lastDateKey: '' });
  }

  const chunkCount = chunkRanges.length;

  // Yatay A4 (289mm ≈ 1092px @96dpi): 4 kimlik (246px) + 31 gün (18px = 558px) + 9 özet (283px) = 1087px
  const LEFT_COL_WIDTHS = [22, 108, 62, 54]; // SIRA NO, KUYRUK NO (KONUM), HAVA ARACI TİPİ, ÇAĞRI KODU
  const SUMMARY_COL_WIDTHS = [26, 24, 31, 33, 24, 40, 33, 35, 37]; // 9 özet sütunu (toplam 283px)

  const maxColsInAnyChunk = Math.max(1, ...chunkRanges.map((r) => Math.max(1, r.end - r.start + 1)));
  const dateColPx = maxColsInAnyChunk >= 40 ? 15 : (hasSummary ? 18 : 28);
  const dateFontPx = maxColsInAnyChunk >= 40 ? 6.5 : 7.5;
  const cellFontPx = maxColsInAnyChunk >= 40 ? 7.5 : 8;

  const plannedNotesEl = document.getElementById('planned-deviation-notes');
  const plannedNoteThead = plannedNotesEl?.querySelector('table thead') as HTMLTableSectionElement | null;
  const plannedNoteSourceRows = plannedNotesEl
    ? (Array.from(plannedNotesEl.querySelectorAll('tbody tr')) as HTMLTableRowElement[])
    : [];

  const createHorizontalArrowSvg = (compact: boolean): SVGSVGElement => {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'planned-cont-arrow');
    const w = compact ? 13 : 22;
    const h = 10;
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('viewBox', '0 0 24 10');
    svg.style.width = `${w}px`;
    svg.style.height = `${h}px`;
    svg.style.flexShrink = '0';
    svg.style.display = 'block';
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M 1 4 H 15.5 V 1.2 L 23 5 L 15.5 8.8 V 6 H 1 Z');
    path.setAttribute('fill', '#c2410c');
    path.setAttribute('stroke', '#ffffff');
    path.setAttribute('stroke-width', '0.8');
    svg.appendChild(path);
    return svg;
  };

  const chunksHtml: string[] = [];
  const allBodyRows = Array.from(tbody.querySelectorAll('tr'));

  for (let chunkIdx = 0; chunkIdx < chunkCount; chunkIdx++) {
    const {
      start: cStart,
      end: cEnd,
      label: chunkMonthLabel,
      firstDateKey: chunkFirstDateKey,
      lastDateKey: chunkLastDateKey,
    } = chunkRanges[chunkIdx];
    const curCols = Math.max(0, cEnd - cStart + 1);
    const includeLeftFixed = true;
    const includeSummary = hasSummary;

    // 0. Sabit colgroup (sütun genişliklerinin kaymasını ve sağ özet sütunlarının şişmesini önler)
    const colgroup = document.createElement('colgroup');
    if (includeLeftFixed) {
      LEFT_COL_WIDTHS.forEach((w) => {
        const col = document.createElement('col');
        col.style.width = `${w}px`;
        colgroup.appendChild(col);
      });
    }
    for (let d = cStart; d <= cEnd; d++) {
      const col = document.createElement('col');
      col.style.width = `${dateColPx}px`;
      colgroup.appendChild(col);
    }
    if (includeSummary) {
      SUMMARY_COL_WIDTHS.forEach((w) => {
        const col = document.createElement('col');
        col.style.width = `${w}px`;
        colgroup.appendChild(col);
      });
    }

    // 1. THEAD oluştur
    const chunkThead = document.createElement('thead');
    const newHr1 = document.createElement('tr');
    newHr1.className = headerRow1.className;

    if (includeLeftFixed) {
      const leftIdClasses = ['id-col-sira', 'id-col-kuyruk', 'id-col-tip', 'id-col-cagri'];
      const leftLabels = ['SIRA<br/>NO', 'KUYRUK NO', 'HAVA ARACI<br/>TİPİ', 'ÇAĞRI<br/>KODU'];
      for (let i = 0; i < fixedLeftCount; i++) {
        const thClone = r1Cells[i].cloneNode(true) as HTMLTableCellElement;
        sanitizePrintCellStyle(thClone, true);
        thClone.classList.add('id-header-th', leftIdClasses[i]);
        thClone.innerHTML = leftLabels[i];
        if (!includeSummary) {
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
      if (!includeSummary) {
        thClone.removeAttribute('rowspan');
      }
      newHr1.appendChild(thClone);
    }

    // Her ay sayfasının sonuna 9 sütunla 1-1 hizalı özet başlıkları ekle
    if (includeSummary) {
      const origSumThs = r1Cells.slice(r1Cells.length - summaryHeaderCount);
      const leafSpanInHead = origSumThs.reduce((acc, el) => acc + (el.colSpan || 1), 0);

      origSumThs.forEach((origTh, idx) => {
        const sumTh = origTh.cloneNode(true) as HTMLTableCellElement;
        sanitizePrintCellStyle(sumTh, false);
        sumTh.classList.add('summary-header-th');

        const textUpper = (sumTh.textContent || '').toUpperCase();
        if (textUpper.includes('GÜN')) {
          sumTh.innerHTML = 'TOPLAM<br/>GÜN<br/>SAYISI';
        } else if (textUpper.includes('FAALİYET')) {
          sumTh.innerHTML = 'FAALİYET<br/>% **';
        } else if (textUpper.includes('G.FAAL') && (sumTh.rowSpan || 1) > 1) {
          sumTh.innerHTML = 'TOPLAM<br/>G.FAAL';
        }

        newHr1.appendChild(sumTh);

        // ActivityGrid headerRow1'de "TOPLAM FAAL (colSpan=2)" sonrasında 7. sütun (TOPLAM FAAL değeri) için başlık ekle
        if (leafSpanInHead === 8 && summaryLeafCount === 9 && idx === 2) {
          const totalFaalTh = document.createElement('th');
          totalFaalTh.rowSpan = 2;
          totalFaalTh.className = 'border border-black summary-header-th';
          totalFaalTh.style.backgroundColor = '#ffc000';
          totalFaalTh.style.color = '#000000';
          totalFaalTh.style.fontWeight = '900';
          totalFaalTh.innerHTML = 'TOPLAM<br/>FAAL';
          newHr1.appendChild(totalFaalTh);
        }
      });
    }
    chunkThead.appendChild(newHr1);

    if (includeSummary && headerRow2) {
      const hr2Clone = headerRow2.cloneNode(true) as HTMLTableRowElement;
      Array.from(hr2Clone.children).forEach((child) => {
        const th = child as HTMLTableCellElement;
        sanitizePrintCellStyle(th, false);
        th.classList.add('summary-header-th', 'summary-sub-th');
        const txt = (th.textContent || '').trim();
        if (txt.toUpperCase().includes('YANGIN')) {
          th.innerHTML = 'Faal Yangın<br/>Görevi<br/>Yapamaz';
        }
      });
      chunkThead.appendChild(hr2Clone);
    }

    // Aylık grup ve genel toplam sayaçları
    const createEmptyAccum = () => ({
      actsCount: 0,
      daysElapsed: 0,
      bakim: 0,
      ariza: 0,
      olmadi: 0,
      faal: 0,
      fy: 0,
      missing: 0,
    });
    let groupAccum = createEmptyAccum();
    const grandAccum = createEmptyAccum();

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
        labelTd.textContent = origCells[0].textContent || '';
        newRow.appendChild(labelTd);

        if (includeSummary) {
          const srcAccum = isGrandTotal ? grandAccum : groupAccum;
          const totalGF = srcAccum.bakim + srcAccum.ariza + srcAccum.olmadi;
          const totalFaal = srcAccum.faal + srcAccum.fy;
          const totalElapsedSlots = srcAccum.actsCount * srcAccum.daysElapsed;
          const baseDenominator = totalElapsedSlots - srcAccum.olmadi - srcAccum.missing;
          const pctStr = isGrandTotal
            ? `%${baseDenominator > 0 ? ((totalFaal / baseDenominator) * 100).toFixed(1) : '0'}`
            : `${baseDenominator > 0 ? ((totalFaal / baseDenominator) * 100).toFixed(0) : '0'}%`;

          const monthlyValues = [
            String(srcAccum.bakim),
            String(srcAccum.ariza),
            String(srcAccum.olmadi),
            String(totalGF),
            String(srcAccum.faal),
            String(srcAccum.fy),
            String(totalFaal),
            String(totalElapsedSlots),
            pctStr,
          ];

          for (let ci = 1; ci < origCells.length; ci++) {
            const sumTd = origCells[ci].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(sumTd, false);
            sumTd.classList.add('summary-data-td');
            if (ci - 1 < monthlyValues.length) {
              sumTd.textContent = monthlyValues[ci - 1];
            }
            newRow.appendChild(sumTd);
          }
        }

        if (!isGrandTotal) {
          groupAccum = createEmptyAccum();
        }
      } else {
        newRow.classList.add('print-data-row');
        const trailingCount = hasSummary ? summaryLeafCount : 0;
        const idColCount = Math.max(0, origCells.length - totalDynamicCols - trailingCount);

        if (includeLeftFixed) {
          for (let i = 0; i < idColCount; i++) {
            const idTd = origCells[i].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(idTd, true);
            idTd.classList.add('id-data-td');
            if (i === 0) idTd.classList.add('id-col-sira');
            else if (i === 1) {
              idTd.classList.add('id-col-kuyruk');
              const konumAttr = (idTd.getAttribute('data-konum') || '').trim();
              if (konumAttr) {
                const locSpan = document.createElement('span');
                locSpan.className = 'print-loc-tag';
                locSpan.textContent = ` ( ${konumAttr} )`;
                idTd.appendChild(locSpan);
              }
            } else if (idColCount === 4 && i === 2) idTd.classList.add('id-col-tip');
            else idTd.classList.add('id-col-cagri');
            newRow.appendChild(idTd);
          }
        }

        let rowDaysElapsed = 0;
        let rowBakim = 0;
        let rowAriza = 0;
        let rowOlmadi = 0;
        let rowFaal = 0;
        let rowFY = 0;
        let rowMissing = 0;

        const clonedDateTds: HTMLTableCellElement[] = [];

        for (let d = cStart; d <= cEnd; d++) {
          const tdIdx = idColCount + d;
          const origTd = origCells[tdIdx];
          if (!origTd) continue;

          const bucket = origTd.getAttribute('data-stat-bucket') || 'future';
          if (bucket !== 'future') {
            rowDaysElapsed++;
            if (bucket === 'bakim') rowBakim++;
            else if (bucket === 'ariza') rowAriza++;
            else if (bucket === 'olmadi') rowOlmadi++;
            else if (bucket === 'faal') rowFaal++;
            else if (bucket === 'fy') rowFY++;
            else if (bucket === 'missing') rowMissing++;
          }

          const tdClone = origTd.cloneNode(true) as HTMLTableCellElement;
          sanitizePrintCellStyle(tdClone, false);
          tdClone.classList.add('date-data-td');

          // Sapma / geç başlangıç çoklu sütun etiketlerini mevcut ay sayfası sınırına göre kırp
          const nonPlannedSpans = tdClone.querySelectorAll('[data-span-cols]:not([data-span-kind="planned"])');
          nonPlannedSpans.forEach((el) => {
            const rawSpan = parseInt(el.getAttribute('data-span-cols') || '1', 10);
            const remainingCols = cEnd - d + 1;
            if (rawSpan > remainingCols) {
              const clamped = Math.max(1, remainingCols);
              (el as HTMLElement).style.width = `calc(${clamped * 100}% + ${clamped - 1}px)`;
            }
          });

          clonedDateTds.push(tdClone);
          newRow.appendChild(tdClone);
        }

        // Planlı bakım turuncu dikdörtgenlerini ay sınırlarına göre açık bırak ve devam ediyorsa "DEVAM EDİYOR →" yaz
        let localIdx = 0;
        while (localIdx < clonedDateTds.length) {
          const firstOverlay = clonedDateTds[localIdx].querySelector('[data-planned-overlay="1"]') as HTMLElement | null;
          if (!firstOverlay) {
            localIdx++;
            continue;
          }

          const plannedId = firstOverlay.getAttribute('data-planned-id') || '';
          let runEnd = localIdx;
          while (runEnd + 1 < clonedDateTds.length) {
            const nextOverlay = clonedDateTds[runEnd + 1].querySelector('[data-planned-overlay="1"]') as HTMLElement | null;
            if (nextOverlay && (nextOverlay.getAttribute('data-planned-id') || '') === plannedId) {
              runEnd++;
            } else {
              break;
            }
          }

          const runStart = localIdx;
          const spanCols = runEnd - runStart + 1;
          const lastOverlay = clonedDateTds[runEnd].querySelector('[data-planned-overlay="1"]') as HTMLElement;
          const plannedStartDate = firstOverlay.getAttribute('data-planned-start') || '';
          const plannedEndDate = lastOverlay.getAttribute('data-planned-end') || '';
          const plannedLabel = firstOverlay.getAttribute('data-planned-label') || 'PLANLI BAKIM';
          const firstCellDate = clonedDateTds[runStart].getAttribute('data-date-key') || '';
          const lastCellDate = clonedDateTds[runEnd].getAttribute('data-date-key') || '';

          const continuesFromPrevMonth = Boolean(plannedStartDate && firstCellDate && firstCellDate > plannedStartDate);
          const continuesToNextMonth = Boolean(plannedEndDate && lastCellDate && lastCellDate < plannedEndDate);

          // Önceki aydan devam ediyorsa sol kenarı, sonraki aya devam ediyorsa sağ kenarı açık bırak
          firstOverlay.style.borderLeft = continuesFromPrevMonth ? 'none' : '3px solid #c2410c';
          lastOverlay.style.borderRight = continuesToNextMonth ? 'none' : '3px solid #c2410c';
          if (continuesFromPrevMonth) {
            clonedDateTds[runStart].style.borderLeft = '1px dashed #ea580c';
          }
          if (continuesToNextMonth) {
            clonedDateTds[runEnd].style.borderRight = '1px dashed #ea580c';
          }

          // Diğer aya devam eden kenarlarda üst ve alt turuncu çizgi "..." (noktalı) görünsün
          const edgeDotCount = spanCols >= 5 ? 3 : Math.min(spanCols, 2);
          if (continuesFromPrevMonth) {
            for (let k = runStart; k < Math.min(runEnd + 1, runStart + edgeDotCount); k++) {
              const ov = clonedDateTds[k].querySelector('[data-planned-overlay="1"]') as HTMLElement | null;
              if (ov) {
                const lineColor = ov.getAttribute('data-late-start') === '1' ? '#2563eb' : '#ea580c';
                ov.style.borderTop = `3px dotted ${lineColor}`;
                ov.style.borderBottom = `3px dotted ${lineColor}`;
              }
            }
          }
          if (continuesToNextMonth) {
            for (let k = Math.max(runStart, runEnd - edgeDotCount + 1); k <= runEnd; k++) {
              const ov = clonedDateTds[k].querySelector('[data-planned-overlay="1"]') as HTMLElement | null;
              if (ov) {
                const lineColor = ov.getAttribute('data-late-start') === '1' ? '#2563eb' : '#ea580c';
                ov.style.borderTop = `3px dotted ${lineColor}`;
                ov.style.borderBottom = `3px dotted ${lineColor}`;
              }
            }
          }

          // Mevcut planlı bakım rozetlerini temizle ve bu ayın şeridine göre yeniden yerleştir
          for (let k = runStart; k <= runEnd; k++) {
            const ov = clonedDateTds[k].querySelector('[data-planned-overlay="1"]');
            if (ov) {
              ov.querySelectorAll('[data-span-kind="planned"]').forEach((el) => el.remove());
            }
          }

          const labelBar = document.createElement('div');
          labelBar.setAttribute('data-span-kind', 'planned');
          labelBar.setAttribute('data-span-cols', String(spanCols));
          labelBar.style.position = 'absolute';
          labelBar.style.top = '0';
          labelBar.style.bottom = '0';
          labelBar.style.left = '0';
          labelBar.style.width = `calc(${spanCols * 100}% + ${spanCols - 1}px)`;
          labelBar.style.display = 'flex';
          labelBar.style.alignItems = 'center';
          labelBar.style.pointerEvents = 'none';
          labelBar.style.zIndex = '35';
          labelBar.style.overflow = 'hidden';
          labelBar.style.padding = '0 2px';
          labelBar.style.gap = '2px';

          const createTypeBadge = () => {
            const typeBadge = document.createElement('span');
            typeBadge.textContent = plannedLabel;
            typeBadge.style.backgroundColor = 'rgba(234, 88, 12, 0.88)';
            typeBadge.style.color = '#ffffff';
            typeBadge.style.fontWeight = '900';
            typeBadge.style.fontSize = '6.5px';
            typeBadge.style.lineHeight = '1.1';
            typeBadge.style.padding = '1px 3px';
            typeBadge.style.borderRadius = '2px';
            typeBadge.style.textTransform = 'uppercase';
            typeBadge.style.overflow = 'hidden';
            typeBadge.style.textOverflow = 'ellipsis';
            typeBadge.style.whiteSpace = 'nowrap';
            typeBadge.style.maxWidth = '100%';
            typeBadge.style.border = '1px solid rgba(154, 52, 18, 0.6)';
            return typeBadge;
          };

          if (continuesFromPrevMonth && continuesToNextMonth) {
            labelBar.style.justifyContent = 'space-between';
            labelBar.appendChild(createHorizontalArrowSvg(spanCols < 4));
            if (spanCols >= 4) {
              labelBar.appendChild(createTypeBadge());
            }
            labelBar.appendChild(createHorizontalArrowSvg(spanCols < 4));
          } else if (continuesToNextMonth) {
            if (spanCols >= 4) {
              labelBar.style.justifyContent = 'space-between';
              labelBar.appendChild(createTypeBadge());
              const rightArrow = createHorizontalArrowSvg(false);
              rightArrow.style.marginLeft = 'auto';
              labelBar.appendChild(rightArrow);
            } else {
              labelBar.style.justifyContent = 'flex-end';
              const rightArrow = createHorizontalArrowSvg(spanCols < 2);
              rightArrow.style.marginLeft = 'auto';
              labelBar.appendChild(rightArrow);
            }
          } else if (continuesFromPrevMonth) {
            if (spanCols >= 4) {
              labelBar.style.justifyContent = 'flex-start';
              labelBar.appendChild(createHorizontalArrowSvg(false));
              labelBar.appendChild(createTypeBadge());
            } else {
              labelBar.style.justifyContent = 'flex-start';
              labelBar.appendChild(createHorizontalArrowSvg(spanCols < 2));
            }
          } else {
            labelBar.style.justifyContent = 'center';
            labelBar.appendChild(createTypeBadge());
          }

          firstOverlay.appendChild(labelBar);
          localIdx = runEnd + 1;
        }

        // Grup ve genel toplam biriktiricilerini güncelle
        groupAccum.actsCount++;
        groupAccum.daysElapsed = Math.max(groupAccum.daysElapsed, rowDaysElapsed);
        groupAccum.bakim += rowBakim;
        groupAccum.ariza += rowAriza;
        groupAccum.olmadi += rowOlmadi;
        groupAccum.faal += rowFaal;
        groupAccum.fy += rowFY;
        groupAccum.missing += rowMissing;

        grandAccum.actsCount++;
        grandAccum.daysElapsed = Math.max(grandAccum.daysElapsed, rowDaysElapsed);
        grandAccum.bakim += rowBakim;
        grandAccum.ariza += rowAriza;
        grandAccum.olmadi += rowOlmadi;
        grandAccum.faal += rowFaal;
        grandAccum.fy += rowFY;
        grandAccum.missing += rowMissing;

        if (includeSummary) {
          const rowTotalGF = rowBakim + rowAriza + rowOlmadi;
          const rowTotalFaal = rowFaal + rowFY;
          const rowBaseDays = rowDaysElapsed - rowOlmadi - rowMissing;
          const rowPct = rowBaseDays > 0 ? ((rowTotalFaal / rowBaseDays) * 100).toFixed(0) : '0';

          const rowSummaryValues = [
            String(rowBakim),
            String(rowAriza),
            String(rowOlmadi),
            String(rowTotalGF),
            String(rowFaal),
            String(rowFY),
            String(rowTotalFaal),
            String(rowDaysElapsed),
            `${rowPct}%`,
          ];

          const startSummary = origCells.length - trailingCount;
          for (let s = startSummary; s < origCells.length; s++) {
            const sumTd = origCells[s].cloneNode(true) as HTMLTableCellElement;
            sanitizePrintCellStyle(sumTd, false);
            sumTd.classList.add('summary-data-td');
            const valIdx = s - startSummary;
            if (valIdx < rowSummaryValues.length) {
              sumTd.textContent = rowSummaryValues[valIdx];
            }
            newRow.appendChild(sumTd);
          }
        }
      }

      chunkTbody.appendChild(newRow);
    });

    const chunkTable = document.createElement('table');
    chunkTable.className = `activity-print-table ${chunkCount === 1 ? 'single-page-table' : 'multi-page-table'} has-left-cols`;
    chunkTable.appendChild(colgroup);
    chunkTable.appendChild(chunkThead);
    chunkTable.appendChild(chunkTbody);

    const chunkTitleText = chunkMonthLabel
      ? `${chunkMonthLabel} PLANLI BAKIM ÇİZELGESİ`
      : `${titleText}${chunkCount > 1 ? ` (Bölüm ${chunkIdx + 1} / ${chunkCount})` : ''}`;

    // O ay içerisinde başlayan / biten / devam eden planlı bakım notlarını ayın en altına ekle
    let monthPlannedNotesHtml = '';
    if (plannedNoteSourceRows.length > 0 && chunkFirstDateKey && chunkLastDateKey) {
      const matchingRows = plannedNoteSourceRows.filter((row) => {
        const pStart = row.getAttribute('data-planned-start') || '';
        const pEnd = row.getAttribute('data-planned-end') || '';
        const aStart = row.getAttribute('data-actual-start') || '';
        const aEnd = row.getAttribute('data-actual-end') || '';
        const overlapsPlanned = Boolean(pStart && pEnd && pStart <= chunkLastDateKey && pEnd >= chunkFirstDateKey);
        const overlapsActual = Boolean(aStart && aEnd && aStart <= chunkLastDateKey && aEnd >= chunkFirstDateKey);
        return overlapsPlanned || overlapsActual;
      });

      if (matchingRows.length > 0) {
        const notesTable = document.createElement('table');
        notesTable.className = 'chunk-planned-notes-table';
        if (plannedNoteThead) {
          notesTable.appendChild(plannedNoteThead.cloneNode(true));
        }
        const notesTbody = document.createElement('tbody');
        matchingRows.forEach((r) => {
          notesTbody.appendChild(r.cloneNode(true));
        });
        notesTable.appendChild(notesTbody);

        monthPlannedNotesHtml = `
          <div class="chunk-planned-notes">
            <div class="chunk-planned-notes-title">PLANLI BAKIM NOTLARI${chunkMonthLabel ? ` (${chunkMonthLabel})` : ''}</div>
            ${notesTable.outerHTML}
          </div>
        `;
      }
    }

    chunksHtml.push(`
      <div class="print-chunk ${chunkIdx < chunkCount - 1 ? 'page-break' : ''}">
        <div class="chunk-header">
          <div class="chunk-org">T.C. TARIM VE ORMAN BAKANLIĞI • ORMAN GENEL MÜDÜRLÜĞÜ • HAVACILIK DAİRESİ BAŞKANLIĞI</div>
          <div class="chunk-title">${chunkTitleText}</div>
        </div>
        ${chunkTable.outerHTML}
        ${monthPlannedNotesHtml}
      </div>
    `);
  }

  let notesHtml = '';
  if (notesEl) {
    const notesClone = notesEl.cloneNode(true) as HTMLElement;
    // Her ayın altında kendi PLANLI BAKIM NOTLARI gösterildiği için sondaki genel tabloyu tekrarlama
    notesClone.querySelector('#planned-deviation-notes')?.remove();
    notesHtml = `
      <div class="print-notes-block">
        ${notesClone.outerHTML}
      </div>
    `;
  }

  const docTitleText =
    chunkCount === 1 && chunkRanges[0]?.label
      ? `${chunkRanges[0].label} PLANLI BAKIM ÇİZELGESİ`
      : titleText;

  const fullHtml = `
    <!DOCTYPE html>
    <html lang="tr">
    <head>
      <meta charset="utf-8" />
      <title>${docTitleText}</title>
      <style>
        @page {
          size: A4 landscape;
          margin: 4mm !important;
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
          width: fit-content;
          margin: 0 auto 4px auto;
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
          height: 18px;
          width: 100%;
        }
        .chunk-org {
          font-size: 7.5px;
          font-weight: 800;
          color: #065f46;
          text-transform: uppercase;
          letter-spacing: 0.35px;
          white-space: nowrap;
        }
        .chunk-title {
          font-size: 9.5px;
          font-weight: 900;
          color: #0f172a;
          text-transform: uppercase;
          white-space: nowrap;
        }
        table.activity-print-table {
          table-layout: fixed;
          width: auto;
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
          padding: 0.5px 1px;
          position: relative;
        }
        table.activity-print-table thead {
          display: table-header-group;
        }
        table.activity-print-table th.date-header-th,
        table.activity-print-table th.id-header-th {
          height: 52px;
        }
        /* Sol 4 kimlik sütunu */
        table.activity-print-table .id-col-sira,
        table.activity-print-table .id-col-tip,
        table.activity-print-table .id-col-cagri {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          padding: 1px 2px !important;
        }
        table.activity-print-table .id-col-kuyruk {
          padding: 1px 2px !important;
        }
        table.activity-print-table th.id-col-kuyruk {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        table.activity-print-table td.id-col-kuyruk {
          white-space: normal !important;
          word-break: break-word;
          line-height: 1.05;
          font-size: 6.8px !important;
        }
        .print-loc-tag {
          font-size: 6px;
          font-weight: 800;
          color: #065f46;
        }
        table.activity-print-table th.id-col-sira,
        table.activity-print-table td.id-col-sira {
          font-size: 7px !important;
          line-height: 1.05;
        }
        table.activity-print-table th.id-col-kuyruk {
          font-size: 7.5px !important;
        }
        table.activity-print-table th.id-col-tip,
        table.activity-print-table td.id-col-tip {
          font-size: 7px !important;
          background-color: #f8fafc !important;
        }
        table.activity-print-table th.id-col-cagri,
        table.activity-print-table td.id-col-cagri {
          font-size: 7.5px !important;
        }
        table.activity-print-table th.date-header-th,
        table.activity-print-table td.date-data-td {
          padding: 0.5px !important;
          font-size: ${cellFontPx}px;
        }
        /* Sağ 9 özet sütunu - sıkı, okunaklı ve eşit hizalı */
        table.activity-print-table th.summary-header-th {
          white-space: normal;
          word-break: keep-all;
          padding: 1px 2px !important;
          font-size: 6.5px !important;
          line-height: 1.1;
          font-weight: 900;
        }
        table.activity-print-table th.summary-sub-th {
          font-size: 6px !important;
          line-height: 1.05;
          padding: 1px !important;
        }
        table.activity-print-table td.summary-data-td {
          white-space: nowrap;
          padding: 1px 2px !important;
          font-size: 7.5px !important;
        }
        table.activity-print-table tr.print-data-row {
          height: 19px;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table tr.print-data-row td {
          height: 19px;
        }
        table.activity-print-table tr.print-data-row td > div.min-h-\\[24px\\] {
          min-height: 15px !important;
        }
        table.activity-print-table tr.print-total-row {
          height: 18px;
          font-weight: 900;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.activity-print-table tr.print-grand-total-row {
          height: 21px;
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
        .border-r-\\[3\\.5px\\] { border-right-width: 2.5px; border-right-style: dashed; }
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
        .px-1 { padding-left: 2px; padding-right: 2px; }
        .px-1\\.5 { padding-left: 3px; padding-right: 3px; }
        .py-0\\.5 { padding-top: 1px; padding-bottom: 1px; }
        .px-4 { padding-left: 6px; padding-right: 6px; }
        .text-right { text-align: right !important; }
        .rounded { border-radius: 3px; }
        .whitespace-nowrap { white-space: nowrap; }
        .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .text-red-600 { color: #dc2626 !important; }
        .text-red-900 { color: #7f1d1d !important; }
        .text-\\[\\#7f1d1d\\], .text-\\[\\#7F1D1D\\] { color: #7f1d1d !important; }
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
        .bg-\\[\\#7f0000\\], .bg-\\[\\#7F0000\\] { background-color: #7f0000 !important; }
        .bg-\\[\\#cc0000\\], .bg-\\[\\#CC0000\\] { background-color: #cc0000 !important; }
        .bg-\\[\\#ef4444\\], .bg-\\[\\#EF4444\\] { background-color: #ef4444 !important; }
        .bg-\\[\\#fca5a5\\], .bg-\\[\\#FCA5A5\\] { background-color: #fca5a5 !important; }
        .bg-\\[\\#7030a0\\], .bg-\\[\\#7030A0\\] { background-color: #7030a0 !important; }
        .bg-\\[\\#40E0D0\\] { background-color: #40E0D0 !important; }
        .bg-\\[\\#DCFCE7\\], .bg-\\[\\#dcfce7\\] { background-color: #dcfce7 !important; }
        .bg-\\[\\#00b0f0\\] { background-color: #00b0f0 !important; }
        .bg-\\[\\#ffc000\\] { background-color: #ffc000 !important; }
        .bg-orange-600\\/80 { background-color: rgba(234, 88, 12, 0.85) !important; color: #ffffff !important; }
        .font-black { font-weight: 900; }
        .font-bold { font-weight: 700; }
        .uppercase { text-transform: uppercase; }
        table.activity-print-table svg:not(.planned-cont-arrow) {
          width: 8px;
          height: 8px;
          flex-shrink: 0;
        }
        .planned-cont-arrow {
          flex-shrink: 0;
          display: block;
        }
        /* Ay Altı Planlı Bakım Notları */
        .chunk-planned-notes {
          margin-top: 4px;
          width: 100%;
          border: 1px solid #fdba74;
          border-radius: 4px;
          padding: 3px 5px;
          background: #fff7ed;
        }
        .chunk-planned-notes-title {
          font-size: 7.5px;
          font-weight: 900;
          color: #7c2d12;
          text-transform: uppercase;
          letter-spacing: 0.3px;
          border-left: 3px solid #ea580c;
          padding-left: 5px;
          margin-bottom: 2px;
        }
        table.chunk-planned-notes-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 6.8px;
          background: #ffffff;
        }
        table.chunk-planned-notes-table th,
        table.chunk-planned-notes-table td {
          border: 1px solid #cbd5e1;
          padding: 1.5px 4px;
          text-align: left;
          vertical-align: middle;
        }
        table.chunk-planned-notes-table th {
          background-color: #ffedd5 !important;
          color: #7c2d12 !important;
          font-weight: 900;
          text-transform: uppercase;
        }
        table.chunk-planned-notes-table tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        table.chunk-planned-notes-table tr.border-t-orange-400 td {
          border-top: 2px solid #fb923c !important;
        }
        table.chunk-planned-notes-table .text-slate-900 { color: #0f172a !important; }
        table.chunk-planned-notes-table .text-slate-700 { color: #334155 !important; }
        table.chunk-planned-notes-table .text-slate-600 { color: #475569 !important; }
        table.chunk-planned-notes-table .text-slate-500 { color: #64748b !important; }
        table.chunk-planned-notes-table .text-orange-900 { color: #7c2d12 !important; }
        table.chunk-planned-notes-table .text-emerald-700 { color: #047857 !important; }
        table.chunk-planned-notes-table .text-blue-700 { color: #1d4ed8 !important; }
        table.chunk-planned-notes-table .text-red-700 { color: #b91c1c !important; }
        table.chunk-planned-notes-table .bg-emerald-50\\/70 { background-color: #ecfdf5 !important; }
        table.chunk-planned-notes-table .bg-blue-50\\/70 { background-color: #eff6ff !important; }
        table.chunk-planned-notes-table .bg-red-50\\/70 { background-color: #fef2f2 !important; }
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
      // A4 Landscape @ 96dpi (4mm kenar payı düşülmüş alan ≈ 1092 x 763px)
      const availW = 1092;
      const availH = 763;
      const chunks = Array.from(doc.querySelectorAll('.print-chunk')) as HTMLElement[];
      const chunkTables = Array.from(doc.querySelectorAll('table.activity-print-table')) as HTMLTableElement[];

      // 1. Başlık yüksekliğini sayfalarda eşitle (rowSpan>1 hücreler satır yüksekliği ölçümünü şişirmesin diye satır yüksekliği sadece tekil hücrelerden ölçülür)
      if (chunkTables.length > 1) {
        const maxTheadH = Math.max(
          52,
          ...chunkTables.map((t) => Math.ceil(t.tHead?.getBoundingClientRect().height || 0))
        );
        chunkTables.forEach((t) => {
          if (t.tHead) {
            t.tHead.style.height = `${maxTheadH}px`;
          }
        });
      }

      // 2. Her sayfa yalnızca gerçekten A4 yatay sınırını aşıyorsa orantılı küçült (gereksiz küçültme yok)
      let finalScale = 1;
      chunks.forEach((chunk, idx) => {
        const tableEl = chunkTables[idx];
        const cw = Math.max(tableEl?.offsetWidth || 0, chunk.offsetWidth || 0) || availW;
        const ch = chunk.offsetHeight || availH;
        const ws = Math.min(1, availW / cw);
        const hs = Math.min(1, (availH - 4) / ch);
        const s = Math.min(ws, hs);
        if (s < finalScale) finalScale = s;
      });

      if (finalScale < 0.995) {
        chunks.forEach((chunk) => {
          (chunk.style as any).zoom = finalScale.toFixed(4);
        });
      }

      // 3. Alttaki lejant & planlı bakım tablosu takvime sıkışmasın; son sayfada yer yoksa temiz alt sayfaya geçsin
      const notes = doc.querySelector('.print-notes-block') as HTMLElement | null;
      const lastChunk = chunks[chunks.length - 1];
      if (notes) {
        const nw = notes.scrollWidth || availW;
        const nWidthScale = Math.min(1, availW / nw);
        if (nWidthScale < 0.995) {
          (notes.style as any).zoom = nWidthScale.toFixed(4);
        }

        if (lastChunk) {
          const lastChunkH = (lastChunk.offsetHeight || 0) * finalScale + 10;
          const remainingH = availH - lastChunkH;
          const notesH = (notes.offsetHeight || 0) * nWidthScale;
          if (notesH > remainingH - 6) {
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
