/**
 * Application controller: data loading, filter state, KPI rendering,
 * chart orchestration, sortable/searchable/paginated detail table, and CSV export.
 */
(function () {
  'use strict';

  const E = window.AnalyticsEngine;
  const C = window.DashboardCharts;

  const state = {
    sourceName: 'ecommerce_sales_analytics_5000.csv',
    dataset: null, // { orders, quality, dimensions }
    filteredOrders: [],
    filters: {
      dateStart: '',
      dateEnd: '',
      region: 'ALL',
      category: 'ALL',
      segment: 'ALL',
      channel: 'ALL'
    },
    chartViews: {
      tsGran: 'month',
      prodLevel: 'category',
      prodSort: 'sales',
      geoLevel: 'region',
      geoSort: 'sales',
      discView: 'scatter',
      delivMode: 'status',
      engine: 'interactive'
    },
    table: {
      search: '',
      sortKey: 'order_date',
      sortDir: 'desc',
      page: 1,
      pageSize: 25
    }
  };

  const els = {};

  function cacheElements() {
    els.qualityBadge = document.getElementById('quality-badge');
    els.warningBanner = document.getElementById('data-warning-banner');
    els.csvInput = document.getElementById('csv-file-input');
    els.filteredCountPill = document.getElementById('filtered-count-pill');
    els.activeFilterBadge = document.getElementById('active-filter-badge');
    els.activeFilterChips = document.getElementById('active-filter-chips');
    els.filterGrid = document.getElementById('filter-controls-grid');
    els.toggleFiltersMobile = document.getElementById('toggle-filters-mobile');
    els.resetFiltersBtn = document.getElementById('reset-filters-btn');
    els.emptyResetBtn = document.getElementById('empty-reset-btn');
    els.globalEmptyBanner = document.getElementById('global-empty-banner');

    els.dateStart = document.getElementById('filter-date-start');
    els.dateEnd = document.getElementById('filter-date-end');
    els.region = document.getElementById('filter-region');
    els.category = document.getElementById('filter-category');
    els.segment = document.getElementById('filter-segment');
    els.channel = document.getElementById('filter-channel');

    els.kpiSales = document.getElementById('kpi-total-sales');
    els.kpiSalesSub = document.getElementById('kpi-total-sales-sub');
    els.kpiProfit = document.getElementById('kpi-total-profit');
    els.kpiProfitSub = document.getElementById('kpi-total-profit-sub');
    els.kpiOrders = document.getElementById('kpi-order-count');
    els.kpiOrdersSub = document.getElementById('kpi-order-count-sub');
    els.kpiAov = document.getElementById('kpi-aov');
    els.kpiAovSub = document.getElementById('kpi-aov-sub');
    els.kpiRating = document.getElementById('kpi-avg-rating');
    els.kpiRatingSub = document.getElementById('kpi-avg-rating-sub');

    els.chartTimeSeries = document.getElementById('chart-time-series');
    els.chartProduct = document.getElementById('chart-product');
    els.chartGeo = document.getElementById('chart-geo');
    els.chartChannel = document.getElementById('chart-channel');
    els.chartSegment = document.getElementById('chart-segment');
    els.chartDiscountProfit = document.getElementById('chart-discount-profit');
    els.chartDeliveryRating = document.getElementById('chart-delivery-rating');
    els.discountStrip = document.getElementById('discount-summary-strip');
    els.deliveryStrip = document.getElementById('delivery-summary-strip');
    els.deliveryLegend = document.getElementById('delivery-legend');
    els.interactiveChartsSection = document.querySelector('.charts-grid[aria-label="Performance Visualizations"]');
    els.mplGallery = document.getElementById('matplotlib-gallery');
    els.mplGrid = document.getElementById('mpl-grid');
    els.mplRefreshBtn = document.getElementById('mpl-refresh-btn');

    els.tableSearch = document.getElementById('table-search');
    els.tablePageSize = document.getElementById('table-page-size');
    els.exportCsvBtn = document.getElementById('export-csv-btn');
    els.ordersTable = document.getElementById('orders-table');
    els.ordersTbody = document.getElementById('orders-tbody');
    els.tableStatus = document.getElementById('table-status');
    els.pagePrev = document.getElementById('page-prev');
    els.pageNext = document.getElementById('page-next');
    els.pageIndicator = document.getElementById('page-indicator');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function populateSelect(selectEl, allLabel, items) {
    selectEl.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'ALL';
    allOpt.textContent = allLabel;
    selectEl.appendChild(allOpt);
    items.forEach(function (item) {
      const opt = document.createElement('option');
      opt.value = item;
      opt.textContent = item;
      selectEl.appendChild(opt);
    });
  }

  function loadCsvText(csvText, sourceName) {
    state.sourceName = sourceName || 'dataset.csv';
    const ds = E.parseDataset(csvText);
    state.dataset = ds;

    const q = ds.quality;
    if (q.missingColumns.length > 0) {
      els.qualityBadge.className = 'quality-badge warn';
      els.qualityBadge.textContent = 'Missing columns: ' + q.missingColumns.join(', ');
      els.warningBanner.hidden = false;
      els.warningBanner.textContent =
        'Warning: CSV is missing expected columns (' +
        q.missingColumns.join(', ') +
        '). Available fields were parsed where possible.';
    } else if (q.skippedRows > 0 || q.totalInvalidFields > 0) {
      els.qualityBadge.className = 'quality-badge warn';
      els.qualityBadge.textContent =
        E.formatInteger(q.validRowCount) +
        ' valid orders (' +
        q.skippedRows +
        ' skipped, ' +
        q.totalInvalidFields +
        ' invalid fields)';
      els.warningBanner.hidden = false;
      els.warningBanner.textContent =
        'Data hygiene notice: ' +
        q.skippedRows +
        ' row(s) skipped due to missing order_id or invalid order_date; ' +
        q.totalInvalidFields +
        ' invalid/missing field value(s) handled gracefully.';
    } else {
      els.qualityBadge.className = 'quality-badge ok';
      els.qualityBadge.textContent =
        state.sourceName +
        ' • ' +
        E.formatInteger(q.validRowCount) +
        ' / ' +
        E.formatInteger(q.rawRowCount) +
        ' orders parsed';
      els.warningBanner.hidden = true;
    }

    populateSelect(els.region, 'All Regions', ds.dimensions.regions);
    populateSelect(els.category, 'All Categories', ds.dimensions.categories);
    populateSelect(els.segment, 'All Segments', ds.dimensions.segments);
    populateSelect(els.channel, 'All Channels', ds.dimensions.channels);

    els.dateStart.min = q.minDate || '';
    els.dateStart.max = q.maxDate || '';
    els.dateEnd.min = q.minDate || '';
    els.dateEnd.max = q.maxDate || '';

    resetFilters();
  }

  function resetFilters() {
    const q = state.dataset ? state.dataset.quality : null;
    state.filters = {
      dateStart: q && q.minDate ? q.minDate : '',
      dateEnd: q && q.maxDate ? q.maxDate : '',
      region: 'ALL',
      category: 'ALL',
      segment: 'ALL',
      channel: 'ALL'
    };
    els.dateStart.value = state.filters.dateStart;
    els.dateEnd.value = state.filters.dateEnd;
    els.region.value = 'ALL';
    els.category.value = 'ALL';
    els.segment.value = 'ALL';
    els.channel.value = 'ALL';
    setActivePresetButton('all');
    state.table.page = 1;
    applyFiltersAndRender();
  }

  function setActivePresetButton(preset) {
    document.querySelectorAll('.preset-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === preset);
    });
  }

  function applyDatePreset(preset) {
    if (!state.dataset) return;
    const minD = state.dataset.quality.minDate;
    const maxD = state.dataset.quality.maxDate;
    if (!minD || !maxD) return;

    if (preset === 'all') {
      state.filters.dateStart = minD;
      state.filters.dateEnd = maxD;
    } else if (preset === '2024') {
      state.filters.dateStart = '2024-01-01' < minD ? minD : '2024-01-01';
      state.filters.dateEnd = '2024-12-31' > maxD ? maxD : '2024-12-31';
    } else if (preset === '2025') {
      state.filters.dateStart = '2025-01-01' < minD ? minD : '2025-01-01';
      state.filters.dateEnd = '2025-12-31' > maxD ? maxD : '2025-12-31';
    } else if (preset === 'last90') {
      const parts = maxD.split('-').map(Number);
      const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
      dt.setUTCDate(dt.getUTCDate() - 89);
      const startIso = dt.toISOString().slice(0, 10);
      state.filters.dateStart = startIso < minD ? minD : startIso;
      state.filters.dateEnd = maxD;
    }

    els.dateStart.value = state.filters.dateStart;
    els.dateEnd.value = state.filters.dateEnd;
    setActivePresetButton(preset);
    state.table.page = 1;
    applyFiltersAndRender();
  }

  function applyFiltersAndRender() {
    if (!state.dataset) return;
    state.filteredOrders = E.filterOrders(state.dataset.orders, state.filters);
    renderFilterStatus();
    renderKPIs();
    renderAllCharts();
    renderTable();
  }

  function renderFilterStatus() {
    const q = state.dataset.quality;
    const total = q.validRowCount;
    const shown = state.filteredOrders.length;

    els.filteredCountPill.textContent =
      E.formatInteger(shown) + ' of ' + E.formatInteger(total) + ' orders';
    els.globalEmptyBanner.hidden = shown > 0;

    const chips = [];
    if (state.filters.dateStart && state.filters.dateStart !== q.minDate) {
      chips.push({ key: 'dateStart', label: 'From: ' + state.filters.dateStart });
    }
    if (state.filters.dateEnd && state.filters.dateEnd !== q.maxDate) {
      chips.push({ key: 'dateEnd', label: 'To: ' + state.filters.dateEnd });
    }
    if (state.filters.region !== 'ALL') {
      chips.push({ key: 'region', label: 'Region: ' + state.filters.region });
    }
    if (state.filters.category !== 'ALL') {
      chips.push({ key: 'category', label: 'Category: ' + state.filters.category });
    }
    if (state.filters.segment !== 'ALL') {
      chips.push({ key: 'segment', label: 'Segment: ' + state.filters.segment });
    }
    if (state.filters.channel !== 'ALL') {
      chips.push({ key: 'channel', label: 'Channel: ' + state.filters.channel });
    }

    if (chips.length > 0) {
      els.activeFilterBadge.hidden = false;
      els.activeFilterBadge.textContent = String(chips.length);
      els.activeFilterChips.hidden = false;
      els.activeFilterChips.innerHTML = chips
        .map(function (ch) {
          return (
            '<span class="filter-chip">' +
            escapeHtml(ch.label) +
            '<button type="button" data-clear-filter="' +
            escapeHtml(ch.key) +
            '" aria-label="Remove ' +
            escapeHtml(ch.label) +
            '">&times;</button></span>'
          );
        })
        .join('');
    } else {
      els.activeFilterBadge.hidden = true;
      els.activeFilterChips.hidden = true;
      els.activeFilterChips.innerHTML = '';
    }
  }

  function renderKPIs() {
    const kpi = E.computeKPIs(state.filteredOrders);

    els.kpiSales.textContent = kpi.totalSales !== null ? E.formatNumber(kpi.totalSales) : '—';
    els.kpiSalesSub.textContent =
      kpi.orderCount > 0
        ? 'From ' + E.formatInteger(kpi.validSalesCount) + ' valid total_sales records'
        : 'No matching orders';

    els.kpiProfit.textContent = kpi.totalProfit !== null ? E.formatNumber(kpi.totalProfit) : '—';
    els.kpiProfit.classList.toggle('negative', kpi.totalProfit !== null && kpi.totalProfit < 0);
    els.kpiProfitSub.textContent =
      kpi.profitMarginPct !== null
        ? 'Observed profit margin: ' + E.formatPctValue(kpi.profitMarginPct)
        : 'Observed profit margin: —';

    els.kpiOrders.textContent = E.formatInteger(kpi.orderCount);
    const sc = kpi.statusCounts;
    els.kpiOrdersSub.textContent =
      'Delivered: ' +
      E.formatInteger(sc.Delivered || 0) +
      ' • Returned: ' +
      E.formatInteger(sc.Returned || 0) +
      ' • Cancelled: ' +
      E.formatInteger(sc.Cancelled || 0);

    els.kpiAov.textContent = kpi.aov !== null ? E.formatNumber(kpi.aov) : '—';
    els.kpiAovSub.textContent =
      kpi.orderCount > 0
        ? 'Total sales ÷ ' + E.formatInteger(kpi.orderCount) + ' orders (currency unspecified)'
        : 'Requires at least 1 order';

    els.kpiRating.textContent =
      kpi.avgRating !== null ? E.formatNumber(kpi.avgRating, 2) + ' / 5.0' : '—';
    els.kpiRatingSub.textContent =
      kpi.validRatingCount > 0
        ? 'Mean of ' +
          E.formatInteger(kpi.validRatingCount) +
          ' ratings • Avg delivery: ' +
          E.formatNumber(kpi.avgDeliveryDays, 2) +
          'd'
        : 'No valid customer_rating records';
  }

  function renderAllCharts() {
    const orders = state.filteredOrders;

    // 1. Time Series
    const tsData = E.aggregateTimeSeries(orders, state.chartViews.tsGran);
    C.renderTimeSeriesChart(els.chartTimeSeries, tsData);

    // 2. Category / Subcategory
    const isSub = state.chartViews.prodLevel === 'sub_category';
    const prodData = E.aggregateByDimension(
      orders,
      function (o) {
        return isSub ? o.sub_category : o.category;
      },
      isSub
        ? function (o) {
            return o.category;
          }
        : null,
      state.chartViews.prodSort
    );
    C.renderHorizontalPairedBars(els.chartProduct, prodData, {
      leftPad: isSub ? 164 : 152,
      emptyReason: 'No product category records match the active filters.'
    });

    // 3. Region / City
    const isCity = state.chartViews.geoLevel === 'city';
    const geoData = E.aggregateByDimension(
      orders,
      function (o) {
        return isCity ? o.city : o.region;
      },
      isCity
        ? function (o) {
            return o.region;
          }
        : null,
      state.chartViews.geoSort
    );
    C.renderHorizontalPairedBars(els.chartGeo, geoData, {
      leftPad: isCity ? 132 : 122,
      emptyReason: 'No regional or city records match the active filters.'
    });

    // 4. Marketing Channel
    const channelData = E.aggregateByDimension(
      orders,
      function (o) {
        return o.marketing_channel;
      },
      null,
      'orders'
    );
    C.renderChannelDualChart(els.chartChannel, channelData);

    // 5. Customer Segment
    const segmentData = E.aggregateByDimension(
      orders,
      function (o) {
        return o.customer_segment;
      },
      null,
      'sales'
    );
    C.renderSegmentTripleChart(els.chartSegment, segmentData);

    // 6. Discount Rate vs Profit
    const discAnalysis = E.aggregateDiscountAnalysis(orders);
    C.renderDiscountProfitChart(els.chartDiscountProfit, discAnalysis, state.chartViews.discView);
    renderDiscountSummaryStrip(discAnalysis);

    // 7. Delivery Days & Customer Ratings
    const delivMode = state.chartViews.delivMode;
    const delivData = E.aggregateDeliveryAndRating(orders, delivMode);
    if (delivMode === 'days') {
      els.deliveryLegend.innerHTML =
        '<span class="leg-item"><i class="dot" style="background:#94A3B8"></i>Order Volume</span>' +
        '<span class="leg-item"><i class="dot dot-rating"></i>Avg Rating (1–5)</span>';
    } else {
      els.deliveryLegend.innerHTML =
        '<span class="leg-item"><i class="dot dot-discount"></i>Avg Delivery Days</span>' +
        '<span class="leg-item"><i class="dot dot-rating"></i>Avg Rating (0–5)</span>';
    }
    C.renderDeliveryRatingChart(els.chartDeliveryRating, delivData, delivMode);
    renderDeliverySummaryStrip(orders, delivData, delivMode);
  }

  function renderDiscountSummaryStrip(analysis) {
    if (!analysis.tiers || analysis.tiers.length === 0) {
      els.discountStrip.textContent = 'No discount vs. profit records available in current slice.';
      return;
    }
    const low = analysis.tiers[0];
    const high = analysis.tiers[analysis.tiers.length - 1];
    const totalNeg = analysis.tiers.reduce(function (acc, t) {
      return acc + t.nonPositiveCount;
    }, 0);
    els.discountStrip.textContent =
      'Observed in filtered slice: At ' +
      low.label +
      ' discount (n=' +
      E.formatInteger(low.orderCount) +
      '), mean profit is ' +
      E.formatNumber(low.avgProfit) +
      '; at ' +
      high.label +
      ' discount (n=' +
      E.formatInteger(high.orderCount) +
      '), mean profit is ' +
      E.formatNumber(high.avgProfit) +
      '. Total orders with profit ≤ 0: ' +
      E.formatInteger(totalNeg) +
      '.';
  }

  function renderDeliverySummaryStrip(orders, delivData, mode) {
    if (!delivData || delivData.length === 0) {
      els.deliveryStrip.textContent = 'No delivery/rating comparison available in current slice.';
      return;
    }
    if (mode === 'days') {
      const fast = orders.filter(function (o) {
        return o.delivery_days !== null && o.delivery_days <= 3 && o.customer_rating !== null;
      });
      const slow = orders.filter(function (o) {
        return o.delivery_days !== null && o.delivery_days >= 7 && o.customer_rating !== null;
      });
      const fastAvg =
        fast.length > 0
          ? fast.reduce(function (a, b) {
              return a + b.customer_rating;
            }, 0) / fast.length
          : null;
      const slowAvg =
        slow.length > 0
          ? slow.reduce(function (a, b) {
              return a + b.customer_rating;
            }, 0) / slow.length
          : null;
      els.deliveryStrip.textContent =
        'Observed in filtered slice: 1–3 day deliveries (n=' +
        E.formatInteger(fast.length) +
        ') average ' +
        (fastAvg !== null ? E.formatNumber(fastAvg, 2) + '★' : '—') +
        '; 7+ day deliveries (n=' +
        E.formatInteger(slow.length) +
        ') average ' +
        (slowAvg !== null ? E.formatNumber(slowAvg, 2) + '★' : '—') +
        '.';
    } else {
      const parts = delivData.map(function (d) {
        return (
          d.key +
          ': ' +
          E.formatNumber(d.avgDeliveryDays, 2) +
          'd / ' +
          E.formatNumber(d.avgRating, 2) +
          '★'
        );
      });
      els.deliveryStrip.textContent = 'Observed averages — ' + parts.join('  •  ');
    }
  }

  const MPL_CHARTS = [
    { file: '01_sales_profit_over_time.png', title: '1. Sales & Net Profit Over Time', span: 'span-12' },
    { file: '02_category_subcategory.png', title: '2. Sales & Profit by Category & Subcategory', span: 'span-6' },
    { file: '03_region_city.png', title: '3. Sales & Profit by Region & City', span: 'span-6' },
    { file: '04_marketing_channels.png', title: '4. Orders & Profit by Marketing Channel', span: 'span-6' },
    { file: '05_customer_segments.png', title: '5. Segment Performance & Avg Discount Rate', span: 'span-6' },
    { file: '06_discount_vs_profit.png', title: '6. Discount Rate vs. Net Profit', span: 'span-6' },
    { file: '07_delivery_and_ratings.png', title: '7. Delivery Days & Customer Ratings', span: 'span-6' }
  ];

  function renderMatplotlibGallery(bustCache) {
    if (!els.mplGrid) return;
    const suffix = bustCache ? '?t=' + Date.now() : '';
    els.mplGrid.innerHTML = MPL_CHARTS.map(function (ch) {
      return (
        '<article class="chart-card ' +
        ch.span +
        '">' +
        '<div class="chart-header"><div><h2>' +
        escapeHtml(ch.title) +
        '</h2><p class="chart-subtitle">Rendered by Python Matplotlib (<code>src/generate_charts.py</code>)</p></div></div>' +
        '<div class="mpl-img-wrap">' +
        '<img src="assets/charts/' +
        escapeHtml(ch.file) +
        suffix +
        '" alt="' +
        escapeHtml(ch.title) +
        '" loading="lazy" />' +
        '<div class="chart-empty-state" hidden>' +
        '<div class="chart-empty-icon" aria-hidden="true">!</div>' +
        '<div class="chart-empty-title">Matplotlib chart image not generated yet</div>' +
        '<p class="chart-empty-reason">Install Matplotlib (<code>pip install -r requirements.txt</code>) and run <code>python src/generate_charts.py</code> to generate <code>assets/charts/' +
        escapeHtml(ch.file) +
        '</code>.</p>' +
        '</div>' +
        '</div>' +
        '</article>'
      );
    }).join('');

    els.mplGrid.querySelectorAll('img').forEach(function (img) {
      img.addEventListener('error', function () {
        img.hidden = true;
        const fallback = img.nextElementSibling;
        if (fallback) fallback.hidden = false;
      });
    });
  }

  function getTableRows() {
    const term = state.table.search.trim().toLowerCase();
    let list = state.filteredOrders;
    if (term) {
      list = list.filter(function (o) {
        return (
          o.order_id.toLowerCase().indexOf(term) !== -1 ||
          o.customer_id.toLowerCase().indexOf(term) !== -1 ||
          o.city.toLowerCase().indexOf(term) !== -1 ||
          o.sub_category.toLowerCase().indexOf(term) !== -1 ||
          o.region.toLowerCase().indexOf(term) !== -1 ||
          o.category.toLowerCase().indexOf(term) !== -1 ||
          o.order_status.toLowerCase().indexOf(term) !== -1
        );
      });
    }
    return E.sortOrders(list, state.table.sortKey, state.table.sortDir);
  }

  function renderTable() {
    const sorted = getTableRows();
    const total = sorted.length;
    const pageSize = state.table.pageSize;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (state.table.page > totalPages) state.table.page = totalPages;

    const startIdx = (state.table.page - 1) * pageSize;
    const slice = sorted.slice(startIdx, startIdx + pageSize);

    if (slice.length === 0) {
      els.ordersTbody.innerHTML =
        '<tr><td colspan="11" style="text-align:center; padding: 28px; color: #64748b;">No order records match the current filters and table search.</td></tr>';
    } else {
      els.ordersTbody.innerHTML = slice
        .map(function (o) {
          const statusClass =
            o.order_status === 'Delivered'
              ? 'status-delivered'
              : o.order_status === 'Returned'
              ? 'status-returned'
              : 'status-cancelled';
          const profitClass =
            o.net_profit === null ? '' : o.net_profit <= 0 ? 'profit-neg' : 'profit-pos';

          return (
            '<tr>' +
            '<td>' + escapeHtml(o.order_date) + '</td>' +
            '<td><strong>' + escapeHtml(o.order_id) + '</strong><span class="cell-sub">' + escapeHtml(o.customer_id) + '</span></td>' +
            '<td>' + escapeHtml(o.customer_segment) + '</td>' +
            '<td>' + escapeHtml(o.region) + '<span class="cell-sub">' + escapeHtml(o.city) + '</span></td>' +
            '<td>' + escapeHtml(o.category) + '<span class="cell-sub">' + escapeHtml(o.sub_category) + '</span></td>' +
            '<td class="num">' + E.formatNumber(o.total_sales) + '</td>' +
            '<td class="num ' + profitClass + '">' + E.formatNumber(o.net_profit) + '</td>' +
            '<td class="num">' + E.formatPercent(o.discount_rate, 1) + '</td>' +
            '<td class="num">' + (o.delivery_days !== null ? E.formatInteger(o.delivery_days) + ' d' : '—') + '</td>' +
            '<td class="num">' + (o.customer_rating !== null ? E.formatNumber(o.customer_rating, 1) + ' ★' : '—') + '</td>' +
            '<td><span class="status-pill ' + statusClass + '">' + escapeHtml(o.order_status) + '</span></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    const fromNum = total === 0 ? 0 : startIdx + 1;
    const toNum = startIdx + slice.length;
    els.tableStatus.textContent =
      'Showing ' +
      E.formatInteger(fromNum) +
      '–' +
      E.formatInteger(toNum) +
      ' of ' +
      E.formatInteger(total) +
      ' matching orders';
    els.pageIndicator.textContent =
      'Page ' + E.formatInteger(state.table.page) + ' of ' + E.formatInteger(totalPages);
    els.pagePrev.disabled = state.table.page <= 1;
    els.pageNext.disabled = state.table.page >= totalPages;

    // Update header sort indicators
    els.ordersTable.querySelectorAll('thead th[data-sort]').forEach(function (th) {
      const key = th.getAttribute('data-sort');
      const ind = th.querySelector('.sort-ind');
      if (key === state.table.sortKey) {
        th.setAttribute('aria-sort', state.table.sortDir === 'asc' ? 'ascending' : 'descending');
        ind.textContent = state.table.sortDir === 'asc' ? '▲' : '▼';
      } else {
        th.setAttribute('aria-sort', 'none');
        ind.textContent = '';
      }
    });
  }

  function exportFilteredCsv() {
    const rows = getTableRows();
    if (rows.length === 0) return;
    const cols = E.REQUIRED_COLUMNS;
    const csvEscape = function (v) {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [cols.join(',')];
    rows.forEach(function (o) {
      lines.push(
        cols
          .map(function (c) {
            return csvEscape(o[c]);
          })
          .join(',')
      );
    });
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'filtered_ecommerce_orders.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    els.dateStart.addEventListener('change', function () {
      state.filters.dateStart = els.dateStart.value;
      setActivePresetButton('');
      state.table.page = 1;
      applyFiltersAndRender();
    });
    els.dateEnd.addEventListener('change', function () {
      state.filters.dateEnd = els.dateEnd.value;
      setActivePresetButton('');
      state.table.page = 1;
      applyFiltersAndRender();
    });
    els.region.addEventListener('change', function () {
      state.filters.region = els.region.value;
      state.table.page = 1;
      applyFiltersAndRender();
    });
    els.category.addEventListener('change', function () {
      state.filters.category = els.category.value;
      state.table.page = 1;
      applyFiltersAndRender();
    });
    els.segment.addEventListener('change', function () {
      state.filters.segment = els.segment.value;
      state.table.page = 1;
      applyFiltersAndRender();
    });
    els.channel.addEventListener('change', function () {
      state.filters.channel = els.channel.value;
      state.table.page = 1;
      applyFiltersAndRender();
    });

    document.querySelectorAll('.preset-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyDatePreset(btn.getAttribute('data-preset'));
      });
    });

    els.resetFiltersBtn.addEventListener('click', resetFilters);
    els.emptyResetBtn.addEventListener('click', resetFilters);

    els.activeFilterChips.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-clear-filter]');
      if (!btn || !state.dataset) return;
      const key = btn.getAttribute('data-clear-filter');
      if (key === 'dateStart') {
        state.filters.dateStart = state.dataset.quality.minDate || '';
        els.dateStart.value = state.filters.dateStart;
      } else if (key === 'dateEnd') {
        state.filters.dateEnd = state.dataset.quality.maxDate || '';
        els.dateEnd.value = state.filters.dateEnd;
      } else {
        state.filters[key] = 'ALL';
        if (els[key]) els[key].value = 'ALL';
      }
      setActivePresetButton('');
      state.table.page = 1;
      applyFiltersAndRender();
    });

    els.toggleFiltersMobile.addEventListener('click', function () {
      els.filterGrid.classList.toggle('collapsed-mobile');
    });

    // Chart engine mode toggle (Interactive Canvas vs. Matplotlib Python PNGs)
    document.querySelectorAll('[data-chart-engine]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-chart-engine]').forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        state.chartViews.engine = btn.getAttribute('data-chart-engine');
        const showMpl = state.chartViews.engine === 'matplotlib';
        els.interactiveChartsSection.hidden = showMpl;
        els.mplGallery.hidden = !showMpl;
        if (showMpl) {
          renderMatplotlibGallery();
        } else {
          renderAllCharts();
        }
      });
    });

    els.mplRefreshBtn.addEventListener('click', function () {
      renderMatplotlibGallery(true);
    });

    // Segmented chart toggles
    function bindSegmented(attr, stateKey) {
      document.querySelectorAll('[' + attr + ']').forEach(function (btn) {
        btn.addEventListener('click', function () {
          document.querySelectorAll('[' + attr + ']').forEach(function (b) {
            b.classList.remove('active');
          });
          btn.classList.add('active');
          state.chartViews[stateKey] = btn.getAttribute(attr);
          renderAllCharts();
        });
      });
    }
    bindSegmented('data-ts-gran', 'tsGran');
    bindSegmented('data-prod-level', 'prodLevel');
    bindSegmented('data-prod-sort', 'prodSort');
    bindSegmented('data-geo-level', 'geoLevel');
    bindSegmented('data-geo-sort', 'geoSort');
    bindSegmented('data-disc-view', 'discView');
    bindSegmented('data-deliv-mode', 'delivMode');

    // Table sorting
    els.ordersTable.querySelectorAll('thead th[data-sort]').forEach(function (th) {
      function toggleSort() {
        const key = th.getAttribute('data-sort');
        if (state.table.sortKey === key) {
          state.table.sortDir = state.table.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.table.sortKey = key;
          state.table.sortDir =
            key === 'total_sales' ||
            key === 'net_profit' ||
            key === 'discount_rate' ||
            key === 'delivery_days' ||
            key === 'customer_rating' ||
            key === 'order_date'
              ? 'desc'
              : 'asc';
        }
        state.table.page = 1;
        renderTable();
      }
      th.addEventListener('click', toggleSort);
      th.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleSort();
        }
      });
    });

    els.tableSearch.addEventListener('input', function () {
      state.table.search = els.tableSearch.value;
      state.table.page = 1;
      renderTable();
    });

    els.tablePageSize.addEventListener('change', function () {
      state.table.pageSize = Number(els.tablePageSize.value) || 25;
      state.table.page = 1;
      renderTable();
    });

    els.pagePrev.addEventListener('click', function () {
      if (state.table.page > 1) {
        state.table.page--;
        renderTable();
      }
    });

    els.pageNext.addEventListener('click', function () {
      state.table.page++;
      renderTable();
    });

    els.exportCsvBtn.addEventListener('click', exportFilteredCsv);

    // Custom CSV upload
    els.csvInput.addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function (ev) {
        loadCsvText(String(ev.target.result || ''), file.name);
      };
      reader.readAsText(file, 'utf-8');
      els.csvInput.value = '';
    });

    // Responsive redraw on resize
    let resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (state.dataset) renderAllCharts();
      }, 120);
    });
  }

  function init() {
    cacheElements();
    bindEvents();

    // Prefer live CSV fetch when served over HTTP; fall back cleanly to embedded CSV on file://
    if (window.location.protocol !== 'file:') {
      fetch('./ecommerce_sales_analytics_5000.csv')
        .then(function (resp) {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          return resp.text();
        })
        .then(function (txt) {
          loadCsvText(txt, 'ecommerce_sales_analytics_5000.csv');
        })
        .catch(function () {
          if (window.__EMBEDDED_CSV__) {
            loadCsvText(window.__EMBEDDED_CSV__, window.__EMBEDDED_CSV_NAME__ || 'ecommerce_sales_analytics_5000.csv');
          }
        });
    } else if (window.__EMBEDDED_CSV__) {
      loadCsvText(window.__EMBEDDED_CSV__, window.__EMBEDDED_CSV_NAME__ || 'ecommerce_sales_analytics_5000.csv');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
