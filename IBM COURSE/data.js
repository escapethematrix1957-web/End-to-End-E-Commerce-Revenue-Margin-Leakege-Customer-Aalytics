/**
 * Core CSV parsing, validation, filtering, aggregation, and formatting engine
 * for the Ecommerce Sales & Profit Dashboard.
 *
 * Rules enforced:
 * - Uses provided total_sales and net_profit verbatim (never recalculates/overwrites).
 * - Average Order Value = total_sales / orderCount in current filtered data.
 * - Currency is unspecified (no currency symbol assumed).
 * - Discount is formatted consistently as a percentage rate.
 * - Missing or invalid values are tracked and handled gracefully.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AnalyticsEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const REQUIRED_COLUMNS = [
    'order_id',
    'order_date',
    'customer_id',
    'customer_segment',
    'region',
    'city',
    'category',
    'sub_category',
    'unit_price',
    'quantity',
    'discount_rate',
    'total_sales',
    'net_profit',
    'payment_method',
    'marketing_channel',
    'delivery_days',
    'customer_rating',
    'order_status'
  ];

  /**
   * RFC-4180 compliant CSV parser supporting BOM, quoted fields, escaped quotes, and CRLF/LF.
   */
  function parseCSV(text) {
    if (typeof text !== 'string' || !text.trim()) {
      return { headers: [], rows: [] };
    }
    const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const records = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          currentRow.push(currentField);
          currentField = '';
        } else if (ch === '\r') {
          if (clean[i + 1] === '\n') {
            i++;
          }
          currentRow.push(currentField);
          if (currentRow.length > 1 || currentRow[0] !== '') {
            records.push(currentRow);
          }
          currentRow = [];
          currentField = '';
        } else if (ch === '\n') {
          currentRow.push(currentField);
          if (currentRow.length > 1 || currentRow[0] !== '') {
            records.push(currentRow);
          }
          currentRow = [];
          currentField = '';
        } else {
          currentField += ch;
        }
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      if (currentRow.length > 1 || currentRow[0] !== '') {
        records.push(currentRow);
      }
    }

    if (records.length === 0) {
      return { headers: [], rows: [] };
    }

    const headers = records[0].map(function (h) {
      return String(h || '').trim();
    });
    const rows = [];
    for (let r = 1; r < records.length; r++) {
      const vals = records[r];
      if (vals.length === 1 && vals[0].trim() === '') continue;
      const obj = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = vals[c] !== undefined ? String(vals[c]).trim() : '';
      }
      rows.push(obj);
    }
    return { headers: headers, rows: rows };
  }

  /**
   * Parses YYYY-MM-DD strictly and returns normalized string or null if invalid.
   */
  function parseValidDate(str) {
    if (!str || typeof str !== 'string') return null;
    const trimmed = str.trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      return null;
    }
    return trimmed;
  }

  function parseFiniteNumber(val) {
    if (val === null || val === undefined) return null;
    const s = String(val).trim();
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function cleanText(val, fallback) {
    if (val === null || val === undefined) return fallback;
    const s = String(val).trim();
    return s === '' ? fallback : s;
  }

  /**
   * Parses raw CSV text into validated order objects and a data quality summary.
   */
  function parseDataset(csvText) {
    const parsed = parseCSV(csvText);
    const missingColumns = REQUIRED_COLUMNS.filter(function (col) {
      return parsed.headers.indexOf(col) === -1;
    });

    const invalidFieldCounts = {};
    REQUIRED_COLUMNS.forEach(function (col) {
      invalidFieldCounts[col] = 0;
    });

    const orders = [];
    let skippedRows = 0;
    let minDate = null;
    let maxDate = null;

    const dimensions = {
      regions: new Set(),
      cities: new Set(),
      categories: new Set(),
      subCategories: new Set(),
      segments: new Set(),
      channels: new Set(),
      statuses: new Set(),
      paymentMethods: new Set()
    };

    for (let i = 0; i < parsed.rows.length; i++) {
      const raw = parsed.rows[i];
      const orderId = cleanText(raw.order_id, '');
      const orderDate = parseValidDate(raw.order_date);

      if (!orderId) invalidFieldCounts.order_id++;
      if (!orderDate) invalidFieldCounts.order_date++;

      if (!orderId || !orderDate) {
        skippedRows++;
        continue;
      }

      const unitPrice = parseFiniteNumber(raw.unit_price);
      const quantity = parseFiniteNumber(raw.quantity);
      const discountRate = parseFiniteNumber(raw.discount_rate);
      const totalSales = parseFiniteNumber(raw.total_sales);
      const netProfit = parseFiniteNumber(raw.net_profit);
      const deliveryDays = parseFiniteNumber(raw.delivery_days);
      const customerRating = parseFiniteNumber(raw.customer_rating);

      if (unitPrice === null) invalidFieldCounts.unit_price++;
      if (quantity === null) invalidFieldCounts.quantity++;
      if (discountRate === null || discountRate < 0 || discountRate > 1) {
        invalidFieldCounts.discount_rate++;
      }
      if (totalSales === null) invalidFieldCounts.total_sales++;
      if (netProfit === null) invalidFieldCounts.net_profit++;
      if (deliveryDays === null || deliveryDays < 0) invalidFieldCounts.delivery_days++;
      if (customerRating === null || customerRating < 0 || customerRating > 5) {
        invalidFieldCounts.customer_rating++;
      }

      const segment = cleanText(raw.customer_segment, 'Unknown');
      const region = cleanText(raw.region, 'Unknown');
      const city = cleanText(raw.city, 'Unknown');
      const category = cleanText(raw.category, 'Unknown');
      const subCategory = cleanText(raw.sub_category, 'Unknown');
      const paymentMethod = cleanText(raw.payment_method, 'Unknown');
      const marketingChannel = cleanText(raw.marketing_channel, 'Unknown');
      const orderStatus = cleanText(raw.order_status, 'Unknown');
      const customerId = cleanText(raw.customer_id, '—');

      if (segment === 'Unknown') invalidFieldCounts.customer_segment++;
      if (region === 'Unknown') invalidFieldCounts.region++;
      if (city === 'Unknown') invalidFieldCounts.city++;
      if (category === 'Unknown') invalidFieldCounts.category++;
      if (subCategory === 'Unknown') invalidFieldCounts.sub_category++;
      if (paymentMethod === 'Unknown') invalidFieldCounts.payment_method++;
      if (marketingChannel === 'Unknown') invalidFieldCounts.marketing_channel++;
      if (orderStatus === 'Unknown') invalidFieldCounts.order_status++;

      const validDiscount =
        discountRate !== null && discountRate >= 0 && discountRate <= 1
          ? discountRate
          : null;
      const validDelivery =
        deliveryDays !== null && deliveryDays >= 0 ? deliveryDays : null;
      const validRating =
        customerRating !== null && customerRating >= 0 && customerRating <= 5
          ? customerRating
          : null;

      if (!minDate || orderDate < minDate) minDate = orderDate;
      if (!maxDate || orderDate > maxDate) maxDate = orderDate;

      dimensions.regions.add(region);
      dimensions.cities.add(city);
      dimensions.categories.add(category);
      dimensions.subCategories.add(subCategory);
      dimensions.segments.add(segment);
      dimensions.channels.add(marketingChannel);
      dimensions.statuses.add(orderStatus);
      dimensions.paymentMethods.add(paymentMethod);

      orders.push({
        _idx: orders.length,
        order_id: orderId,
        order_date: orderDate,
        order_month: orderDate.slice(0, 7),
        customer_id: customerId,
        customer_segment: segment,
        region: region,
        city: city,
        category: category,
        sub_category: subCategory,
        unit_price: unitPrice,
        quantity: quantity,
        discount_rate: validDiscount,
        total_sales: totalSales, // verbatim from dataset
        net_profit: netProfit,   // verbatim from dataset
        payment_method: paymentMethod,
        marketing_channel: marketingChannel,
        delivery_days: validDelivery,
        customer_rating: validRating,
        order_status: orderStatus
      });
    }

    const totalInvalidFields = Object.keys(invalidFieldCounts).reduce(function (acc, k) {
      return acc + invalidFieldCounts[k];
    }, 0);

    return {
      orders: orders,
      quality: {
        rawRowCount: parsed.rows.length,
        validRowCount: orders.length,
        skippedRows: skippedRows,
        missingColumns: missingColumns,
        invalidFieldCounts: invalidFieldCounts,
        totalInvalidFields: totalInvalidFields,
        minDate: minDate,
        maxDate: maxDate
      },
      dimensions: {
        regions: Array.from(dimensions.regions).sort(),
        cities: Array.from(dimensions.cities).sort(),
        categories: Array.from(dimensions.categories).sort(),
        subCategories: Array.from(dimensions.subCategories).sort(),
        segments: Array.from(dimensions.segments).sort(),
        channels: Array.from(dimensions.channels).sort(),
        statuses: Array.from(dimensions.statuses).sort(),
        paymentMethods: Array.from(dimensions.paymentMethods).sort()
      }
    };
  }

  /**
   * Filters orders by global dashboard filters.
   */
  function filterOrders(orders, filters) {
    const f = filters || {};
    const dateStart = f.dateStart || '';
    const dateEnd = f.dateEnd || '';
    const region = f.region && f.region !== 'ALL' ? f.region : '';
    const category = f.category && f.category !== 'ALL' ? f.category : '';
    const segment = f.segment && f.segment !== 'ALL' ? f.segment : '';
    const channel = f.channel && f.channel !== 'ALL' ? f.channel : '';

    return orders.filter(function (o) {
      if (dateStart && o.order_date < dateStart) return false;
      if (dateEnd && o.order_date > dateEnd) return false;
      if (region && o.region !== region) return false;
      if (category && o.category !== category) return false;
      if (segment && o.customer_segment !== segment) return false;
      if (channel && o.marketing_channel !== channel) return false;
      return true;
    });
  }

  /**
   * Computes core KPI metrics on a filtered array of orders.
   */
  function computeKPIs(orders) {
    const orderCount = orders.length;
    let totalSales = 0;
    let validSalesCount = 0;
    let totalProfit = 0;
    let validProfitCount = 0;
    let ratingSum = 0;
    let validRatingCount = 0;
    let deliverySum = 0;
    let validDeliveryCount = 0;
    let discountSum = 0;
    let validDiscountCount = 0;

    const statusCounts = { Delivered: 0, Returned: 0, Cancelled: 0 };

    for (let i = 0; i < orderCount; i++) {
      const o = orders[i];
      if (o.total_sales !== null) {
        totalSales += o.total_sales;
        validSalesCount++;
      }
      if (o.net_profit !== null) {
        totalProfit += o.net_profit;
        validProfitCount++;
      }
      if (o.customer_rating !== null) {
        ratingSum += o.customer_rating;
        validRatingCount++;
      }
      if (o.delivery_days !== null) {
        deliverySum += o.delivery_days;
        validDeliveryCount++;
      }
      if (o.discount_rate !== null) {
        discountSum += o.discount_rate;
        validDiscountCount++;
      }
      if (statusCounts[o.order_status] !== undefined) {
        statusCounts[o.order_status]++;
      } else {
        statusCounts[o.order_status] = (statusCounts[o.order_status] || 0) + 1;
      }
    }

    // AOV strictly defined as total sales divided by order count in filtered data
    const aov = orderCount > 0 && validSalesCount > 0 ? totalSales / orderCount : null;
    const avgRating = validRatingCount > 0 ? ratingSum / validRatingCount : null;
    const avgDeliveryDays = validDeliveryCount > 0 ? deliverySum / validDeliveryCount : null;
    const avgDiscountRate = validDiscountCount > 0 ? discountSum / validDiscountCount : null;
    const profitMarginPct =
      validSalesCount > 0 && totalSales !== 0 && validProfitCount > 0
        ? (totalProfit / totalSales) * 100
        : null;

    return {
      orderCount: orderCount,
      totalSales: validSalesCount > 0 ? totalSales : null,
      validSalesCount: validSalesCount,
      totalProfit: validProfitCount > 0 ? totalProfit : null,
      validProfitCount: validProfitCount,
      profitMarginPct: profitMarginPct,
      aov: aov,
      avgRating: avgRating,
      validRatingCount: validRatingCount,
      avgDeliveryDays: avgDeliveryDays,
      validDeliveryCount: validDeliveryCount,
      avgDiscountRate: avgDiscountRate,
      validDiscountCount: validDiscountCount,
      statusCounts: statusCounts
    };
  }

  function getQuarterKey(dateStr) {
    const y = dateStr.slice(0, 4);
    const m = Number(dateStr.slice(5, 7));
    const q = Math.floor((m - 1) / 3) + 1;
    return y + '-Q' + q;
  }

  function getWeekStartKey(dateStr) {
    const y = Number(dateStr.slice(0, 4));
    const m = Number(dateStr.slice(5, 7)) - 1;
    const d = Number(dateStr.slice(8, 10));
    const dt = new Date(Date.UTC(y, m, d));
    const day = dt.getUTCDay(); // 0=Sun..6=Sat
    const diff = day === 0 ? -6 : 1 - day; // Monday start
    dt.setUTCDate(dt.getUTCDate() + diff);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return yy + '-' + mm + '-' + dd;
  }

  function formatPeriodLabel(key, granularity) {
    if (granularity === 'quarter') return key;
    if (granularity === 'week') return key;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const y = key.slice(2, 4);
    const mIdx = Number(key.slice(5, 7)) - 1;
    return (months[mIdx] || key) + " '" + y;
  }

  function aggregateTimeSeries(orders, granularity) {
    const gran = granularity || 'month';
    const map = new Map();

    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      let key;
      if (gran === 'quarter') {
        key = getQuarterKey(o.order_date);
      } else if (gran === 'week') {
        key = getWeekStartKey(o.order_date);
      } else {
        key = o.order_month;
      }

      let bucket = map.get(key);
      if (!bucket) {
        bucket = {
          key: key,
          label: formatPeriodLabel(key, gran),
          orderCount: 0,
          totalSales: 0,
          validSalesCount: 0,
          totalProfit: 0,
          validProfitCount: 0
        };
        map.set(key, bucket);
      }
      bucket.orderCount++;
      if (o.total_sales !== null) {
        bucket.totalSales += o.total_sales;
        bucket.validSalesCount++;
      }
      if (o.net_profit !== null) {
        bucket.totalProfit += o.net_profit;
        bucket.validProfitCount++;
      }
    }

    return Array.from(map.values())
      .sort(function (a, b) {
        return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
      })
      .map(function (b) {
        b.marginPct =
          b.validSalesCount > 0 && b.totalSales !== 0 && b.validProfitCount > 0
            ? (b.totalProfit / b.totalSales) * 100
            : null;
        return b;
      });
  }

  function aggregateByDimension(orders, keyFn, metaFn, sortBy) {
    const map = new Map();
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      const key = keyFn(o);
      let b = map.get(key);
      if (!b) {
        b = {
          key: key,
          meta: metaFn ? metaFn(o) : '',
          orderCount: 0,
          totalSales: 0,
          validSalesCount: 0,
          totalProfit: 0,
          validProfitCount: 0,
          discountSum: 0,
          validDiscountCount: 0,
          deliverySum: 0,
          validDeliveryCount: 0,
          ratingSum: 0,
          validRatingCount: 0,
          nonPositiveProfitCount: 0
        };
        map.set(key, b);
      }
      b.orderCount++;
      if (o.total_sales !== null) {
        b.totalSales += o.total_sales;
        b.validSalesCount++;
      }
      if (o.net_profit !== null) {
        b.totalProfit += o.net_profit;
        b.validProfitCount++;
        if (o.net_profit <= 0) b.nonPositiveProfitCount++;
      }
      if (o.discount_rate !== null) {
        b.discountSum += o.discount_rate;
        b.validDiscountCount++;
      }
      if (o.delivery_days !== null) {
        b.deliverySum += o.delivery_days;
        b.validDeliveryCount++;
      }
      if (o.customer_rating !== null) {
        b.ratingSum += o.customer_rating;
        b.validRatingCount++;
      }
    }

    const list = Array.from(map.values()).map(function (b) {
      b.aov = b.orderCount > 0 && b.validSalesCount > 0 ? b.totalSales / b.orderCount : null;
      b.marginPct =
        b.validSalesCount > 0 && b.totalSales !== 0 && b.validProfitCount > 0
          ? (b.totalProfit / b.totalSales) * 100
          : null;
      b.avgDiscountRate = b.validDiscountCount > 0 ? b.discountSum / b.validDiscountCount : null;
      b.avgDeliveryDays = b.validDeliveryCount > 0 ? b.deliverySum / b.validDeliveryCount : null;
      b.avgRating = b.validRatingCount > 0 ? b.ratingSum / b.validRatingCount : null;
      return b;
    });

    const metric = sortBy || 'sales';
    list.sort(function (a, b) {
      if (metric === 'profit') return b.totalProfit - a.totalProfit;
      if (metric === 'orders') return b.orderCount - a.orderCount;
      if (metric === 'key') return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
      return b.totalSales - a.totalSales;
    });
    return list;
  }

  /**
   * Computes scatter points + tier summaries for Discount Rate vs Net Profit.
   */
  function aggregateDiscountAnalysis(orders) {
    const points = [];
    const tierMap = new Map();

    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (o.discount_rate === null || o.net_profit === null) continue;

      points.push({
        idx: o._idx,
        order_id: o.order_id,
        category: o.category,
        sub_category: o.sub_category,
        discount_rate: o.discount_rate,
        total_sales: o.total_sales,
        net_profit: o.net_profit
      });

      // Group to nearest 0.5% to avoid float key artifacts
      const rateKey = Math.round(o.discount_rate * 1000) / 1000;
      let tier = tierMap.get(rateKey);
      if (!tier) {
        tier = {
          rate: rateKey,
          label: formatPercent(rateKey, 1),
          orderCount: 0,
          totalProfit: 0,
          totalSales: 0,
          nonPositiveCount: 0,
          minProfit: o.net_profit,
          maxProfit: o.net_profit
        };
        tierMap.set(rateKey, tier);
      }
      tier.orderCount++;
      tier.totalProfit += o.net_profit;
      if (o.total_sales !== null) tier.totalSales += o.total_sales;
      if (o.net_profit <= 0) tier.nonPositiveCount++;
      if (o.net_profit < tier.minProfit) tier.minProfit = o.net_profit;
      if (o.net_profit > tier.maxProfit) tier.maxProfit = o.net_profit;
    }

    const tiers = Array.from(tierMap.values())
      .sort(function (a, b) {
        return a.rate - b.rate;
      })
      .map(function (t) {
        t.avgProfit = t.orderCount > 0 ? t.totalProfit / t.orderCount : null;
        t.nonPositivePct = t.orderCount > 0 ? (t.nonPositiveCount / t.orderCount) * 100 : 0;
        return t;
      });

    return { points: points, tiers: tiers };
  }

  /**
   * Computes delivery days & customer ratings grouped by status, region, or exact delivery days.
   */
  function aggregateDeliveryAndRating(orders, mode) {
    const view = mode || 'status';

    if (view === 'days') {
      const dayMap = new Map();
      for (let i = 0; i < orders.length; i++) {
        const o = orders[i];
        if (o.delivery_days === null) continue;
        const dKey = Math.round(o.delivery_days);
        let b = dayMap.get(dKey);
        if (!b) {
          b = {
            day: dKey,
            key: dKey + ' d',
            orderCount: 0,
            ratingSum: 0,
            validRatingCount: 0,
            returnedCount: 0,
            cancelledCount: 0
          };
          dayMap.set(dKey, b);
        }
        b.orderCount++;
        if (o.customer_rating !== null) {
          b.ratingSum += o.customer_rating;
          b.validRatingCount++;
        }
        if (o.order_status === 'Returned') b.returnedCount++;
        if (o.order_status === 'Cancelled') b.cancelledCount++;
      }

      return Array.from(dayMap.values())
        .sort(function (a, b) {
          return a.day - b.day;
        })
        .map(function (b) {
          b.avgRating = b.validRatingCount > 0 ? b.ratingSum / b.validRatingCount : null;
          b.avgDeliveryDays = b.day;
          b.returnedPct = b.orderCount > 0 ? (b.returnedCount / b.orderCount) * 100 : 0;
          return b;
        });
    }

    const keyFn =
      view === 'region'
        ? function (o) {
            return o.region;
          }
        : function (o) {
            return o.order_status;
          };

    const grouped = aggregateByDimension(orders, keyFn, null, 'orders');
    return grouped.filter(function (g) {
      return g.validDeliveryCount > 0 || g.validRatingCount > 0;
    });
  }

  /**
   * Sorts orders by any table column safely, keeping null values at the end.
   */
  function sortOrders(orders, sortKey, sortDir) {
    const dir = sortDir === 'asc' ? 1 : -1;
    const key = sortKey || 'order_date';
    const numericCols = {
      total_sales: true,
      net_profit: true,
      discount_rate: true,
      delivery_days: true,
      customer_rating: true
    };
    const isNum = !!numericCols[key];

    return orders.slice().sort(function (a, b) {
      const va = a[key];
      const vb = b[key];
      if (va === null || va === undefined || va === '') {
        return vb === null || vb === undefined || vb === '' ? 0 : 1;
      }
      if (vb === null || vb === undefined || vb === '') {
        return -1;
      }
      if (isNum) {
        if (va !== vb) return (va - vb) * dir;
      } else {
        const sa = String(va).toLowerCase();
        const sb = String(vb).toLowerCase();
        if (sa < sb) return -1 * dir;
        if (sa > sb) return 1 * dir;
      }
      return a._idx - b._idx;
    });
  }

  function formatNumber(val, decimals) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const d = decimals === undefined ? 2 : decimals;
    return val.toLocaleString('en-US', {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    });
  }

  function formatInteger(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    return Math.round(val).toLocaleString('en-US');
  }

  function formatCompact(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1e6) return sign + (abs / 1e6).toFixed(2) + 'M';
    if (abs >= 1e3) return sign + (abs / 1e3).toFixed(1) + 'K';
    return sign + abs.toFixed(0);
  }

  function formatPercent(rate, decimals) {
    if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—';
    const d = decimals === undefined ? 1 : decimals;
    return (rate * 100).toFixed(d) + '%';
  }

  function formatPctValue(pct, decimals) {
    if (pct === null || pct === undefined || !Number.isFinite(pct)) return '—';
    const d = decimals === undefined ? 1 : decimals;
    return pct.toFixed(d) + '%';
  }

  return {
    REQUIRED_COLUMNS: REQUIRED_COLUMNS,
    parseCSV: parseCSV,
    parseValidDate: parseValidDate,
    parseFiniteNumber: parseFiniteNumber,
    parseDataset: parseDataset,
    filterOrders: filterOrders,
    computeKPIs: computeKPIs,
    aggregateTimeSeries: aggregateTimeSeries,
    aggregateByDimension: aggregateByDimension,
    aggregateDiscountAnalysis: aggregateDiscountAnalysis,
    aggregateDeliveryAndRating: aggregateDeliveryAndRating,
    sortOrders: sortOrders,
    formatNumber: formatNumber,
    formatInteger: formatInteger,
    formatCompact: formatCompact,
    formatPercent: formatPercent,
    formatPctValue: formatPctValue
  };
});
