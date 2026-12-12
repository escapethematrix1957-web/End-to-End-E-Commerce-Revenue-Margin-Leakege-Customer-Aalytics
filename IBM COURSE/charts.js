/**
 * Interactive, zero-dependency HiDPI Canvas chart renderer with floating tooltips,
 * responsive ResizeObserver support, and graceful empty/unsupported state handling.
 */
(function (root) {
  'use strict';

  const E = root.AnalyticsEngine;

  const COLORS = {
    sales: '#3B5BDB',
    salesSoft: 'rgba(59, 91, 219, 0.16)',
    profit: '#0D9488',
    profitSoft: 'rgba(13, 148, 136, 0.18)',
    negative: '#E11D48',
    negativeSoft: 'rgba(225, 29, 72, 0.18)',
    discount: '#D97706',
    rating: '#7C3AED',
    orders: '#4F46E5',
    ordersSoft: 'rgba(79, 70, 229, 0.16)',
    grid: '#E2E8F0',
    axis: '#94A3B8',
    text: '#0F172A',
    muted: '#64748B',
    cardBg: '#FFFFFF'
  };

  function setupCanvas(container, heightPx) {
    container.innerHTML = '';
    const rect = container.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || container.clientWidth || 560));
    const height = heightPx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    canvas.setAttribute('role', 'img');
    container.appendChild(canvas);

    const tooltip = document.createElement('div');
    tooltip.className = 'chart-tooltip';
    tooltip.hidden = true;
    container.appendChild(tooltip);

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.font = '12px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    return { canvas: canvas, ctx: ctx, tooltip: tooltip, width: width, height: height };
  }

  function renderEmptyState(container, title, reason) {
    container.innerHTML =
      '<div class="chart-empty-state" role="status">' +
      '<div class="chart-empty-icon" aria-hidden="true">∅</div>' +
      '<div class="chart-empty-title">' + escapeHtml(title) + '</div>' +
      '<p class="chart-empty-reason">' + escapeHtml(reason) + '</p>' +
      '</div>';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function positionTooltip(tooltip, container, clientX, clientY, html) {
    tooltip.innerHTML = html;
    tooltip.hidden = false;
    const cRect = container.getBoundingClientRect();
    const tRect = tooltip.getBoundingClientRect();
    let left = clientX - cRect.left + 14;
    let top = clientY - cRect.top - tRect.height - 10;

    if (left + tRect.width > cRect.width - 8) {
      left = clientX - cRect.left - tRect.width - 14;
    }
    if (left < 6) left = 6;
    if (top < 6) {
      top = clientY - cRect.top + 16;
    }
    if (top + tRect.height > cRect.height - 6) {
      top = Math.max(6, cRect.height - tRect.height - 6);
    }

    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }

  function hideTooltip(tooltip) {
    if (tooltip) tooltip.hidden = true;
  }

  function attachPointerListeners(canvas, container, tooltip, hitTestFn) {
    function handleMove(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const hit = hitTestFn(x, y);
      if (hit) {
        canvas.style.cursor = 'pointer';
        positionTooltip(tooltip, container, clientX, clientY, hit);
      } else {
        canvas.style.cursor = 'default';
        hideTooltip(tooltip);
      }
    }

    canvas.addEventListener('mousemove', function (e) {
      handleMove(e.clientX, e.clientY);
    });
    canvas.addEventListener('mouseleave', function () {
      hideTooltip(tooltip);
    });
    canvas.addEventListener(
      'touchstart',
      function (e) {
        if (e.touches && e.touches[0]) {
          handleMove(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );
  }

  function niceDomain(minVal, maxVal, includeZero) {
    let lo = includeZero ? Math.min(0, minVal) : minVal;
    let hi = includeZero ? Math.max(0, maxVal) : maxVal;
    if (lo === hi) {
      if (lo === 0) {
        hi = 100;
      } else {
        lo -= Math.abs(lo) * 0.2;
        hi += Math.abs(hi) * 0.2;
      }
    }
    const span = hi - lo;
    const rawStep = span / 5;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let stepMag = 1;
    if (norm > 5) stepMag = 10;
    else if (norm > 2) stepMag = 5;
    else if (norm > 1) stepMag = 2;
    const step = stepMag * mag;
    const niceMin = Math.floor(lo / step) * step;
    const niceMax = Math.ceil(hi / step) * step;
    const ticks = [];
    for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
      ticks.push(Math.round(v * 1e6) / 1e6);
    }
    return { min: niceMin, max: niceMax, step: step, ticks: ticks };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  /**
   * 1. Sales and Profit Over Time (Bars for Total Sales + Line/Markers for Net Profit)
   */
  function renderTimeSeriesChart(container, data) {
    const valid = data.filter(function (d) {
      return d.validSalesCount > 0 || d.validProfitCount > 0;
    });
    if (valid.length === 0) {
      renderEmptyState(
        container,
        'No time-series data to display',
        'No orders with valid order_date, total_sales, or net_profit match the active filters.'
      );
      return;
    }

    const setup = setupCanvas(container, 290);
    const ctx = setup.ctx;
    const W = setup.width;
    const H = setup.height;
    const pad = { top: 18, right: 16, bottom: 42, left: 62 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    let minV = 0;
    let maxV = 0;
    valid.forEach(function (d) {
      if (d.totalSales < minV) minV = d.totalSales;
      if (d.totalProfit < minV) minV = d.totalProfit;
      if (d.totalSales > maxV) maxV = d.totalSales;
      if (d.totalProfit > maxV) maxV = d.totalProfit;
    });
    const dom = niceDomain(minV, maxV, true);
    const yScale = function (v) {
      return pad.top + ((dom.max - v) / (dom.max - dom.min)) * plotH;
    };
    const zeroY = yScale(0);

    // Grid & Y labels
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    dom.ticks.forEach(function (t) {
      const y = yScale(t);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillText(E.formatCompact(t), pad.left - 8, y);
    });

    if (dom.min < 0) {
      ctx.save();
      ctx.strokeStyle = COLORS.axis;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(pad.left, zeroY);
      ctx.lineTo(W - pad.right, zeroY);
      ctx.stroke();
      ctx.restore();
    }

    const slotW = plotW / valid.length;
    const barW = Math.max(3, Math.min(28, slotW * 0.56));
    const hitAreas = [];

    // Bars (Total Sales)
    valid.forEach(function (d, i) {
      const cx = pad.left + slotW * i + slotW / 2;
      const yTop = yScale(Math.max(0, d.totalSales));
      const yBot = yScale(Math.min(0, d.totalSales));
      const bh = Math.max(1, yBot - yTop);

      ctx.fillStyle = COLORS.sales;
      drawRoundedRect(ctx, cx - barW / 2, yTop, barW, bh, 3);
      ctx.fill();

      hitAreas.push({
        x1: pad.left + slotW * i,
        x2: pad.left + slotW * (i + 1),
        d: d
      });
    });

    // Area + Line (Net Profit)
    if (valid.length > 1) {
      ctx.beginPath();
      valid.forEach(function (d, i) {
        const cx = pad.left + slotW * i + slotW / 2;
        const py = yScale(d.totalProfit);
        if (i === 0) ctx.moveTo(cx, py);
        else ctx.lineTo(cx, py);
      });
      ctx.strokeStyle = COLORS.profit;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    valid.forEach(function (d, i) {
      const cx = pad.left + slotW * i + slotW / 2;
      const py = yScale(d.totalProfit);
      ctx.beginPath();
      ctx.arc(cx, py, valid.length > 40 ? 2.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = d.totalProfit < 0 ? COLORS.negative : COLORS.profit;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    // X labels
    const maxLabels = Math.max(3, Math.floor(plotW / 64));
    const labelStep = Math.ceil(valid.length / maxLabels);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    valid.forEach(function (d, i) {
      if (i % labelStep !== 0 && i !== valid.length - 1) return;
      const cx = pad.left + slotW * i + slotW / 2;
      ctx.fillText(d.label, cx, H - pad.bottom + 10);
    });

    attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
      if (my < pad.top || my > H - pad.bottom) return null;
      for (let i = 0; i < hitAreas.length; i++) {
        const h = hitAreas[i];
        if (mx >= h.x1 && mx <= h.x2) {
          const d = h.d;
          return (
            '<div class="tt-title">' + escapeHtml(d.label) + ' (' + escapeHtml(d.key) + ')</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.sales + '"></span>Total Sales: <strong>' + E.formatNumber(d.totalSales) + '</strong></div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + (d.totalProfit < 0 ? COLORS.negative : COLORS.profit) + '"></span>Net Profit: <strong>' + E.formatNumber(d.totalProfit) + '</strong></div>' +
            '<div class="tt-meta">Orders: ' + E.formatInteger(d.orderCount) + ' &bull; Margin: ' + E.formatPctValue(d.marginPct) + '</div>'
          );
        }
      }
      return null;
    });
  }

  /**
   * 2 & 3. Horizontal Paired Bars (Category/Subcategory, Region/City)
   */
  function renderHorizontalPairedBars(container, items, options) {
    const opts = options || {};
    if (!items || items.length === 0) {
      renderEmptyState(
        container,
        'No records match current filters',
        opts.emptyReason || 'Adjust or reset filters to view this breakdown.'
      );
      return;
    }

    const rowH = items.length > 10 ? 34 : 44;
    const pad = { top: 12, right: 20, bottom: 28, left: opts.leftPad || 152 };
    const height = Math.max(240, pad.top + pad.bottom + items.length * rowH);
    const setup = setupCanvas(container, height);
    const ctx = setup.ctx;
    const W = setup.width;
    const H = setup.height;

    // Responsive left padding on narrow screens
    const effLeft = W < 420 ? Math.min(pad.left, 118) : pad.left;
    const plotW = Math.max(100, W - effLeft - pad.right);
    const plotH = H - pad.top - pad.bottom;

    let minV = 0;
    let maxV = 0;
    items.forEach(function (it) {
      if (it.totalSales < minV) minV = it.totalSales;
      if (it.totalProfit < minV) minV = it.totalProfit;
      if (it.totalSales > maxV) maxV = it.totalSales;
      if (it.totalProfit > maxV) maxV = it.totalProfit;
    });

    const dom = niceDomain(minV, maxV, true);
    const xScale = function (v) {
      return effLeft + ((v - dom.min) / (dom.max - dom.min)) * plotW;
    };
    const zeroX = xScale(0);

    // Vertical grid & X ticks
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    dom.ticks.forEach(function (t, idx) {
      const x = xScale(t);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, H - pad.bottom);
      ctx.stroke();
      if (W >= 420 || idx % 2 === 0) {
        ctx.fillText(E.formatCompact(t), x, H - pad.bottom + 8);
      }
    });

    if (dom.min < 0) {
      ctx.strokeStyle = COLORS.axis;
      ctx.beginPath();
      ctx.moveTo(zeroX, pad.top);
      ctx.lineTo(zeroX, H - pad.bottom);
      ctx.stroke();
    }

    const barH = items.length > 10 ? 10 : 13;
    const gap = 3;
    const hitRows = [];

    items.forEach(function (it, i) {
      const rowTop = pad.top + i * rowH;
      const midY = rowTop + rowH / 2;

      // Label
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = '600 11.5px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      let label = it.key;
      const maxChars = W < 420 ? 15 : 22;
      if (label.length > maxChars) label = label.slice(0, maxChars - 1) + '…';
      ctx.fillText(label, effLeft - 10, it.meta && items.length <= 19 ? midY - 6 : midY);

      if (it.meta && items.length <= 19) {
        ctx.fillStyle = COLORS.muted;
        ctx.font = '10px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        let meta = it.meta;
        if (meta.length > maxChars + 2) meta = meta.slice(0, maxChars + 1) + '…';
        ctx.fillText(meta, effLeft - 10, midY + 7);
      }

      // Sales bar
      const sx1 = Math.min(zeroX, xScale(it.totalSales));
      const sx2 = Math.max(zeroX, xScale(it.totalSales));
      ctx.fillStyle = COLORS.sales;
      drawRoundedRect(ctx, sx1, midY - barH - gap / 2, Math.max(2, sx2 - sx1), barH, 2.5);
      ctx.fill();

      // Profit bar
      const px1 = Math.min(zeroX, xScale(it.totalProfit));
      const px2 = Math.max(zeroX, xScale(it.totalProfit));
      ctx.fillStyle = it.totalProfit < 0 ? COLORS.negative : COLORS.profit;
      drawRoundedRect(ctx, px1, midY + gap / 2, Math.max(2, px2 - px1), barH, 2.5);
      ctx.fill();

      hitRows.push({ y1: rowTop, y2: rowTop + rowH, item: it });
    });

    attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
      if (my < pad.top || my > H - pad.bottom) return null;
      for (let i = 0; i < hitRows.length; i++) {
        if (my >= hitRows[i].y1 && my <= hitRows[i].y2) {
          const it = hitRows[i].item;
          return (
            '<div class="tt-title">' + escapeHtml(it.key) + (it.meta ? ' <span class="tt-sub">(' + escapeHtml(it.meta) + ')</span>' : '') + '</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.sales + '"></span>Total Sales: <strong>' + E.formatNumber(it.totalSales) + '</strong></div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + (it.totalProfit < 0 ? COLORS.negative : COLORS.profit) + '"></span>Net Profit: <strong>' + E.formatNumber(it.totalProfit) + '</strong></div>' +
            '<div class="tt-meta">Orders: ' + E.formatInteger(it.orderCount) + ' &bull; AOV: ' + E.formatNumber(it.aov) + ' &bull; Margin: ' + E.formatPctValue(it.marginPct) + '</div>'
          );
        }
      }
      return null;
    });
  }

  /**
   * 4. Orders and Profit by Marketing Channel (Dual-axis paired vertical bars)
   */
  function renderChannelDualChart(container, items) {
    if (!items || items.length === 0) {
      renderEmptyState(
        container,
        'No marketing channel data',
        'No matching orders remain under the active filters.'
      );
      return;
    }

    const totalOrders = items.reduce(function (a, b) {
      return a + b.orderCount;
    }, 0);
    const setup = setupCanvas(container, 280);
    const ctx = setup.ctx;
    const W = setup.width;
    const H = setup.height;
    const pad = { top: 24, right: 58, bottom: 48, left: 52 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    let maxOrders = 0;
    let minProfit = 0;
    let maxProfit = 0;
    items.forEach(function (it) {
      if (it.orderCount > maxOrders) maxOrders = it.orderCount;
      if (it.totalProfit < minProfit) minProfit = it.totalProfit;
      if (it.totalProfit > maxProfit) maxProfit = it.totalProfit;
    });

    const ordDom = maxOrders <= 5 ? { min: 0, max: Math.max(1, Math.ceil(maxOrders)), step: 1, ticks: Array.from({ length: Math.max(1, Math.ceil(maxOrders)) + 1 }, function (_, idx) { return idx; }) } : niceDomain(0, maxOrders, true);
    const profDom = niceDomain(minProfit, maxProfit, true);

    const yOrders = function (v) {
      return pad.top + ((ordDom.max - v) / (ordDom.max - ordDom.min)) * plotH;
    };
    const yProfit = function (v) {
      return pad.top + ((profDom.max - v) / (profDom.max - profDom.min)) * plotH;
    };

    // Grid lines aligned to order ticks
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ordDom.ticks.forEach(function (t) {
      const y = yOrders(t);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.orders;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(E.formatCompact(t), pad.left - 8, y);
    });

    // Right axis profit ticks
    profDom.ticks.forEach(function (t) {
      const y = yProfit(t);
      ctx.fillStyle = COLORS.profit;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(E.formatCompact(t), W - pad.right + 8, y);
    });

    // Axis titles
    ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
    ctx.fillStyle = COLORS.orders;
    ctx.textAlign = 'left';
    ctx.fillText('Orders', pad.left, 10);
    ctx.fillStyle = COLORS.profit;
    ctx.textAlign = 'right';
    ctx.fillText('Net Profit', W - pad.right, 10);

    const slotW = plotW / items.length;
    const barW = Math.max(10, Math.min(26, slotW * 0.28));
    const profZeroY = yProfit(0);
    const hitSlots = [];

    items.forEach(function (it, i) {
      const cx = pad.left + slotW * i + slotW / 2;
      const oy = yOrders(it.orderCount);
      ctx.fillStyle = COLORS.orders;
      drawRoundedRect(ctx, cx - barW - 2, oy, barW, pad.top + plotH - oy, 3);
      ctx.fill();

      const pyTop = yProfit(Math.max(0, it.totalProfit));
      const pyBot = yProfit(Math.min(0, it.totalProfit));
      ctx.fillStyle = it.totalProfit < 0 ? COLORS.negative : COLORS.profit;
      drawRoundedRect(ctx, cx + 2, pyTop, barW, Math.max(2, pyBot - pyTop), 3);
      ctx.fill();

      // X Label
      ctx.fillStyle = COLORS.text;
      ctx.font = '500 11px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let lbl = it.key;
      if (W < 480 && lbl.indexOf(' ') > -1) {
        const parts = lbl.split(' ');
        ctx.fillText(parts[0], cx, H - pad.bottom + 8);
        ctx.fillText(parts.slice(1).join(' '), cx, H - pad.bottom + 21);
      } else {
        ctx.fillText(lbl, cx, H - pad.bottom + 10);
      }

      hitSlots.push({ x1: pad.left + slotW * i, x2: pad.left + slotW * (i + 1), item: it });
    });

    if (profDom.min < 0) {
      ctx.save();
      ctx.strokeStyle = COLORS.axis;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(pad.left, profZeroY);
      ctx.lineTo(W - pad.right, profZeroY);
      ctx.stroke();
      ctx.restore();
    }

    attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
      if (my < pad.top || my > H - pad.bottom) return null;
      for (let i = 0; i < hitSlots.length; i++) {
        if (mx >= hitSlots[i].x1 && mx <= hitSlots[i].x2) {
          const it = hitSlots[i].item;
          const share = totalOrders > 0 ? (it.orderCount / totalOrders) * 100 : 0;
          return (
            '<div class="tt-title">' + escapeHtml(it.key) + '</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.orders + '"></span>Orders: <strong>' + E.formatInteger(it.orderCount) + '</strong> (' + E.formatPctValue(share) + ')</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + (it.totalProfit < 0 ? COLORS.negative : COLORS.profit) + '"></span>Net Profit: <strong>' + E.formatNumber(it.totalProfit) + '</strong></div>' +
            '<div class="tt-meta">Sales: ' + E.formatNumber(it.totalSales) + ' &bull; Margin: ' + E.formatPctValue(it.marginPct) + '</div>'
          );
        }
      }
      return null;
    });
  }

  /**
   * 5. Sales, Profit, and Average Discount Rate by Customer Segment
   */
  function renderSegmentTripleChart(container, items) {
    if (!items || items.length === 0) {
      renderEmptyState(
        container,
        'No customer segment data',
        'No matching orders remain under the active filters.'
      );
      return;
    }

    const setup = setupCanvas(container, 280);
    const ctx = setup.ctx;
    const W = setup.width;
    const H = setup.height;
    const pad = { top: 26, right: 54, bottom: 40, left: 58 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    let minV = 0;
    let maxV = 0;
    let maxDisc = 0.2;
    items.forEach(function (it) {
      if (it.totalSales < minV) minV = it.totalSales;
      if (it.totalProfit < minV) minV = it.totalProfit;
      if (it.totalSales > maxV) maxV = it.totalSales;
      if (it.totalProfit > maxV) maxV = it.totalProfit;
      if (it.avgDiscountRate !== null && it.avgDiscountRate > maxDisc) {
        maxDisc = it.avgDiscountRate;
      }
    });

    const monDom = niceDomain(minV, maxV, true);
    const discMax = Math.ceil((maxDisc * 100) / 5) * 5 + 5; // percentage e.g. 20% or 25%
    const yMon = function (v) {
      return pad.top + ((monDom.max - v) / (monDom.max - monDom.min)) * plotH;
    };
    const yDisc = function (rate) {
      const pct = (rate || 0) * 100;
      return pad.top + ((discMax - pct) / discMax) * plotH;
    };

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    monDom.ticks.forEach(function (t) {
      const y = yMon(t);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(E.formatCompact(t), pad.left - 8, y);
    });

    // Right axis: Avg Discount %
    for (let p = 0; p <= discMax; p += 5) {
      const y = pad.top + ((discMax - p) / discMax) * plotH;
      ctx.fillStyle = COLORS.discount;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(p + '%', W - pad.right + 8, y);
    }

    ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.fillText('Sales / Profit', pad.left, 10);
    ctx.fillStyle = COLORS.discount;
    ctx.textAlign = 'right';
    ctx.fillText('Avg Discount %', W - pad.right, 10);

    const slotW = plotW / items.length;
    const barW = Math.max(12, Math.min(34, slotW * 0.24));
    const zeroY = yMon(0);
    const hitSlots = [];

    items.forEach(function (it, i) {
      const cx = pad.left + slotW * i + slotW / 2;

      const syTop = yMon(Math.max(0, it.totalSales));
      const syBot = yMon(Math.min(0, it.totalSales));
      ctx.fillStyle = COLORS.sales;
      drawRoundedRect(ctx, cx - barW - 2, syTop, barW, Math.max(2, syBot - syTop), 3);
      ctx.fill();

      const pyTop = yMon(Math.max(0, it.totalProfit));
      const pyBot = yMon(Math.min(0, it.totalProfit));
      ctx.fillStyle = it.totalProfit < 0 ? COLORS.negative : COLORS.profit;
      drawRoundedRect(ctx, cx + 2, pyTop, barW, Math.max(2, pyBot - pyTop), 3);
      ctx.fill();

      // Segment Label
      ctx.fillStyle = COLORS.text;
      ctx.font = '600 11.5px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(it.key, cx, H - pad.bottom + 10);

      hitSlots.push({ x1: pad.left + slotW * i, x2: pad.left + slotW * (i + 1), cx: cx, item: it });
    });

    // Avg Discount Line + Diamond Markers
    const discPoints = hitSlots.filter(function (s) {
      return s.item.avgDiscountRate !== null;
    });
    if (discPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = COLORS.discount;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      discPoints.forEach(function (s, idx) {
        const dy = yDisc(s.item.avgDiscountRate);
        if (idx === 0) ctx.moveTo(s.cx, dy);
        else ctx.lineTo(s.cx, dy);
      });
      ctx.stroke();
      ctx.restore();
    }

    discPoints.forEach(function (s) {
      const dy = yDisc(s.item.avgDiscountRate);
      const r = 6;
      ctx.beginPath();
      ctx.moveTo(s.cx, dy - r);
      ctx.lineTo(s.cx + r, dy);
      ctx.lineTo(s.cx, dy + r);
      ctx.lineTo(s.cx - r, dy);
      ctx.closePath();
      ctx.fillStyle = COLORS.discount;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = COLORS.discount;
      ctx.font = '700 11px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(E.formatPercent(s.item.avgDiscountRate, 1), s.cx, dy - 8);
    });

    if (monDom.min < 0) {
      ctx.strokeStyle = COLORS.axis;
      ctx.beginPath();
      ctx.moveTo(pad.left, zeroY);
      ctx.lineTo(W - pad.right, zeroY);
      ctx.stroke();
    }

    attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
      if (my < pad.top || my > H - pad.bottom) return null;
      for (let i = 0; i < hitSlots.length; i++) {
        if (mx >= hitSlots[i].x1 && mx <= hitSlots[i].x2) {
          const it = hitSlots[i].item;
          return (
            '<div class="tt-title">' + escapeHtml(it.key) + '</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.sales + '"></span>Total Sales: <strong>' + E.formatNumber(it.totalSales) + '</strong></div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + (it.totalProfit < 0 ? COLORS.negative : COLORS.profit) + '"></span>Net Profit: <strong>' + E.formatNumber(it.totalProfit) + '</strong></div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.discount + '"></span>Avg Discount Rate: <strong>' + E.formatPercent(it.avgDiscountRate, 1) + '</strong></div>' +
            '<div class="tt-meta">Orders: ' + E.formatInteger(it.orderCount) + ' &bull; AOV: ' + E.formatNumber(it.aov) + ' &bull; Margin: ' + E.formatPctValue(it.marginPct) + '</div>'
          );
        }
      }
      return null;
    });
  }

  /**
   * 6. Discount Rate vs Net Profit (Scatter + Mean Trend OR Tier Summary)
   */
  function renderDiscountProfitChart(container, analysis, viewMode) {
    const mode = viewMode || 'scatter';
    if (!analysis || !analysis.points || analysis.points.length === 0) {
      renderEmptyState(
        container,
        'No valid discount vs. profit records',
        'Available filtered orders lack valid numeric discount_rate or net_profit values.'
      );
      return;
    }

    const tiers = analysis.tiers;
    const points = analysis.points;
    const setup = setupCanvas(container, 290);
    const ctx = setup.ctx;
    const W = setup.width;
    const H = setup.height;

    if (mode === 'tiers') {
      const pad = { top: 22, right: 16, bottom: 44, left: 56 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      let minP = 0;
      let maxP = 0;
      tiers.forEach(function (t) {
        if (t.avgProfit < minP) minP = t.avgProfit;
        if (t.avgProfit > maxP) maxP = t.avgProfit;
      });
      const dom = niceDomain(minP, maxP, true);
      const yScale = function (v) {
        return pad.top + ((dom.max - v) / (dom.max - dom.min)) * plotH;
      };
      const zeroY = yScale(0);

      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      dom.ticks.forEach(function (t) {
        const y = yScale(t);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(W - pad.right, y);
        ctx.stroke();
        ctx.fillStyle = COLORS.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(E.formatNumber(t, 0), pad.left - 8, y);
      });

      const slotW = plotW / tiers.length;
      const barW = Math.max(14, Math.min(44, slotW * 0.56));
      const hitAreas = [];

      tiers.forEach(function (t, i) {
        const cx = pad.left + slotW * i + slotW / 2;
        const yTop = yScale(Math.max(0, t.avgProfit));
        const yBot = yScale(Math.min(0, t.avgProfit));
        ctx.fillStyle = t.avgProfit < 0 ? COLORS.negative : COLORS.profit;
        drawRoundedRect(ctx, cx - barW / 2, yTop, barW, Math.max(2, yBot - yTop), 3);
        ctx.fill();

        ctx.fillStyle = COLORS.text;
        ctx.font = '600 11px Inter, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(E.formatNumber(t.avgProfit, 1), cx, yTop - 4);

        ctx.fillStyle = COLORS.muted;
        ctx.font = '500 11px Inter, -apple-system, sans-serif';
        ctx.textBaseline = 'top';
        ctx.fillText(t.label, cx, H - pad.bottom + 8);
        ctx.font = '10px Inter, -apple-system, sans-serif';
        ctx.fillText('n=' + t.orderCount, cx, H - pad.bottom + 22);

        hitAreas.push({ x1: pad.left + slotW * i, x2: pad.left + slotW * (i + 1), tier: t });
      });

      if (dom.min < 0) {
        ctx.strokeStyle = COLORS.axis;
        ctx.beginPath();
        ctx.moveTo(pad.left, zeroY);
        ctx.lineTo(W - pad.right, zeroY);
        ctx.stroke();
      }

      attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
        if (my < pad.top || my > H - pad.bottom) return null;
        for (let i = 0; i < hitAreas.length; i++) {
          if (mx >= hitAreas[i].x1 && mx <= hitAreas[i].x2) {
            const t = hitAreas[i].tier;
            return (
              '<div class="tt-title">Discount Rate: ' + escapeHtml(t.label) + '</div>' +
              '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.profit + '"></span>Mean Net Profit/Order: <strong>' + E.formatNumber(t.avgProfit) + '</strong></div>' +
              '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.negative + '"></span>Orders &le; 0 Profit: <strong>' + t.nonPositiveCount + ' (' + E.formatPctValue(t.nonPositivePct) + ')</strong></div>' +
              '<div class="tt-meta">Orders: ' + E.formatInteger(t.orderCount) + ' &bull; Total Profit: ' + E.formatNumber(t.totalProfit) + '</div>'
            );
          }
        }
        return null;
      });
      return;
    }

    // Scatter + Observed Mean Line
    const pad = { top: 20, right: 20, bottom: 40, left: 58 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    let minY = 0;
    let maxY = 0;
    let minX = 0;
    let maxX = 0.3;
    points.forEach(function (p) {
      if (p.net_profit < minY) minY = p.net_profit;
      if (p.net_profit > maxY) maxY = p.net_profit;
      if (p.discount_rate > maxX) maxX = p.discount_rate;
    });
    maxX = Math.max(0.3, Math.ceil(maxX * 20) / 20);
    const yDom = niceDomain(minY, maxY, true);

    const xScale = function (r) {
      const span = maxX - minX || 0.3;
      const innerPad = plotW * 0.06;
      return pad.left + innerPad + ((r - minX) / span) * (plotW - innerPad * 2);
    };
    const yScale = function (v) {
      return pad.top + ((yDom.max - v) / (yDom.max - yDom.min)) * plotH;
    };
    const zeroY = yScale(0);

    // Grid
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    yDom.ticks.forEach(function (t) {
      const y = yScale(t);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(E.formatCompact(t), pad.left - 8, y);
    });

    // X ticks (every 5%)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let r = 0; r <= maxX + 0.001; r += 0.05) {
      const rr = Math.round(r * 100) / 100;
      const x = xScale(rr);
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, H - pad.bottom);
      ctx.stroke();
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(E.formatPercent(rr, 0), x, H - pad.bottom + 8);
    }

    // Zero profit reference line
    ctx.save();
    ctx.strokeStyle = COLORS.negative;
    ctx.globalAlpha = 0.65;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pad.left, zeroY);
    ctx.lineTo(W - pad.right, zeroY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = COLORS.negative;
    ctx.font = '600 10px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('Break-even (0)', W - pad.right - 2, zeroY - 3);

    // Deterministic jittered scatter points
    const jitterWidth = Math.min(22, plotW * 0.045);
    const plotted = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const hash = ((p.idx * 2654435761) >>> 0) % 1000;
      const jitter = (hash / 1000 - 0.5) * jitterWidth;
      const px = xScale(p.discount_rate) + jitter;
      const py = yScale(p.net_profit);

      ctx.beginPath();
      ctx.arc(px, py, p.net_profit <= 0 ? 2.6 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle =
        p.net_profit <= 0 ? 'rgba(225, 29, 72, 0.72)' : 'rgba(13, 148, 136, 0.28)';
      ctx.fill();

      plotted.push({ px: px, py: py, p: p });
    }

    // Mean Net Profit Line across tiers
    if (tiers.length > 1) {
      ctx.beginPath();
      tiers.forEach(function (t, i) {
        const tx = xScale(t.rate);
        const ty = yScale(t.avgProfit);
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    const tierNodes = tiers.map(function (t) {
      const tx = xScale(t.rate);
      const ty = yScale(t.avgProfit);
      ctx.beginPath();
      ctx.arc(tx, ty, 5, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.discount;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      return { tx: tx, ty: ty, tier: t };
    });

    attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
      // Check tier mean nodes first (radius 12)
      for (let i = 0; i < tierNodes.length; i++) {
        const n = tierNodes[i];
        const dist = Math.hypot(mx - n.tx, my - n.ty);
        if (dist <= 12) {
          const t = n.tier;
          return (
            '<div class="tt-title">Tier Mean @ ' + escapeHtml(t.label) + ' Discount</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.discount + '"></span>Mean Net Profit: <strong>' + E.formatNumber(t.avgProfit) + '</strong></div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.negative + '"></span>Orders &le; 0 Profit: <strong>' + t.nonPositiveCount + ' / ' + t.orderCount + ' (' + E.formatPctValue(t.nonPositivePct) + ')</strong></div>' +
            '<div class="tt-meta">Range: ' + E.formatNumber(t.minProfit) + ' to ' + E.formatNumber(t.maxProfit) + '</div>'
          );
        }
      }
      // Nearest scatter dot within 10px
      let best = null;
      let bestDist = 10;
      for (let i = 0; i < plotted.length; i++) {
        const pt = plotted[i];
        const d = Math.hypot(mx - pt.px, my - pt.py);
        if (d < bestDist) {
          bestDist = d;
          best = pt.p;
        }
      }
      if (best) {
        return (
          '<div class="tt-title">' + escapeHtml(best.order_id) + '</div>' +
          '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.discount + '"></span>Discount Rate: <strong>' + E.formatPercent(best.discount_rate, 1) + '</strong></div>' +
          '<div class="tt-row"><span class="tt-dot" style="background:' + (best.net_profit <= 0 ? COLORS.negative : COLORS.profit) + '"></span>Net Profit: <strong>' + E.formatNumber(best.net_profit) + '</strong></div>' +
          '<div class="tt-meta">' + escapeHtml(best.category) + ' &bull; ' + escapeHtml(best.sub_category) + '</div>'
        );
      }
      return null;
    });
  }

  /**
   * 7. Delivery Days and Customer Ratings (Compare Status, Region, or By Delivery Days)
   */
  function renderDeliveryRatingChart(container, items, mode) {
    const view = mode || 'status';
    if (!items || items.length === 0) {
      renderEmptyState(
        container,
        'No delivery or rating records',
        'Available filtered orders do not contain valid delivery_days or customer_rating values.'
      );
      return;
    }

    const setup = setupCanvas(container, 290);
    const ctx = setup.ctx;
    const W = setup.width;
    const H = setup.height;
    const pad = { top: 24, right: 48, bottom: 44, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    if (view === 'days') {
      let maxOrders = 0;
      items.forEach(function (it) {
        if (it.orderCount > maxOrders) maxOrders = it.orderCount;
      });
      const ordDom = maxOrders <= 5 ? { min: 0, max: Math.max(1, Math.ceil(maxOrders)), step: 1, ticks: Array.from({ length: Math.max(1, Math.ceil(maxOrders)) + 1 }, function (_, idx) { return idx; }) } : niceDomain(0, maxOrders, true);
      const yOrders = function (v) {
        return pad.top + ((ordDom.max - v) / (ordDom.max - ordDom.min)) * plotH;
      };
      const yRating = function (r) {
        return pad.top + ((5 - r) / 4) * plotH; // 1.0 to 5.0 scale
      };

      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      for (let r = 1; r <= 5; r++) {
        const y = yRating(r);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(W - pad.right, y);
        ctx.stroke();
        ctx.fillStyle = COLORS.rating;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.toFixed(1) + '★', W - pad.right + 6, y);
      }

      ordDom.ticks.forEach(function (t, idx) {
        if (idx % 2 !== 0 && idx !== ordDom.ticks.length - 1) return;
        const y = yOrders(t);
        ctx.fillStyle = COLORS.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(E.formatCompact(t), pad.left - 8, y);
      });

      ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'left';
      ctx.fillText('Orders', pad.left, 10);
      ctx.fillStyle = COLORS.rating;
      ctx.textAlign = 'right';
      ctx.fillText('Avg Rating (1–5)', W - pad.right, 10);

      const slotW = plotW / items.length;
      const barW = Math.max(10, Math.min(34, slotW * 0.56));
      const hitSlots = [];

      items.forEach(function (it, i) {
        const cx = pad.left + slotW * i + slotW / 2;
        const oy = yOrders(it.orderCount);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        drawRoundedRect(ctx, cx - barW / 2, oy, barW, pad.top + plotH - oy, 3);
        ctx.fill();

        ctx.fillStyle = COLORS.text;
        ctx.font = '500 11px Inter, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(it.key, cx, H - pad.bottom + 10);

        hitSlots.push({ x1: pad.left + slotW * i, x2: pad.left + slotW * (i + 1), cx: cx, item: it });
      });

      const validRatings = hitSlots.filter(function (s) {
        return s.item.avgRating !== null;
      });
      if (validRatings.length > 1) {
        ctx.beginPath();
        validRatings.forEach(function (s, idx) {
          const ry = yRating(s.item.avgRating);
          if (idx === 0) ctx.moveTo(s.cx, ry);
          else ctx.lineTo(s.cx, ry);
        });
        ctx.strokeStyle = COLORS.rating;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
      validRatings.forEach(function (s) {
        const ry = yRating(s.item.avgRating);
        ctx.beginPath();
        ctx.arc(s.cx, ry, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.rating;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      });

      attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
        if (my < pad.top || my > H - pad.bottom) return null;
        for (let i = 0; i < hitSlots.length; i++) {
          if (mx >= hitSlots[i].x1 && mx <= hitSlots[i].x2) {
            const it = hitSlots[i].item;
            return (
              '<div class="tt-title">Delivery Time: ' + escapeHtml(it.key) + '</div>' +
              '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.rating + '"></span>Avg Customer Rating: <strong>' + E.formatNumber(it.avgRating, 2) + ' / 5.0</strong></div>' +
              '<div class="tt-row"><span class="tt-dot" style="background:#94A3B8"></span>Order Volume: <strong>' + E.formatInteger(it.orderCount) + '</strong></div>' +
              '<div class="tt-meta">Returned Share: ' + E.formatPctValue(it.returnedPct) + '</div>'
            );
          }
        }
        return null;
      });
      return;
    }

    // Status or Region Comparison: Paired Avg Delivery Days (left) + Avg Rating (right)
    let maxDays = 5;
    items.forEach(function (it) {
      if (it.avgDeliveryDays !== null && it.avgDeliveryDays > maxDays) {
        maxDays = it.avgDeliveryDays;
      }
    });
    maxDays = Math.ceil(maxDays) + 1;
    const yDays = function (d) {
      return pad.top + ((maxDays - (d || 0)) / maxDays) * plotH;
    };
    const yRating = function (r) {
      return pad.top + ((5 - (r || 0)) / 5) * plotH;
    };

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    for (let r = 0; r <= 5; r++) {
      const y = yRating(r);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.rating;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.toFixed(1) + '★', W - pad.right + 6, y);
    }

    const dayStep = maxDays > 7 ? 2 : 1;
    for (let d = 0; d <= maxDays; d += dayStep) {
      const y = yDays(d);
      ctx.fillStyle = COLORS.discount;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(d + 'd', pad.left - 8, y);
    }

    ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
    ctx.fillStyle = COLORS.discount;
    ctx.textAlign = 'left';
    ctx.fillText('Avg Delivery Days', pad.left, 10);
    ctx.fillStyle = COLORS.rating;
    ctx.textAlign = 'right';
    ctx.fillText('Avg Rating (0–5)', W - pad.right, 10);

    const slotW = plotW / items.length;
    const barW = Math.max(12, Math.min(30, slotW * 0.25));
    const hitSlots = [];

    items.forEach(function (it, i) {
      const cx = pad.left + slotW * i + slotW / 2;

      if (it.avgDeliveryDays !== null) {
        const dy = yDays(it.avgDeliveryDays);
        ctx.fillStyle = COLORS.discount;
        drawRoundedRect(ctx, cx - barW - 2, dy, barW, pad.top + plotH - dy, 3);
        ctx.fill();
        ctx.fillStyle = COLORS.discount;
        ctx.font = '700 10.5px Inter, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(it.avgDeliveryDays.toFixed(2) + 'd', cx - barW / 2 - 2, dy - 3);
      }

      if (it.avgRating !== null) {
        const ry = yRating(it.avgRating);
        ctx.fillStyle = COLORS.rating;
        drawRoundedRect(ctx, cx + 2, ry, barW, pad.top + plotH - ry, 3);
        ctx.fill();
        ctx.fillStyle = COLORS.rating;
        ctx.font = '700 10.5px Inter, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(it.avgRating.toFixed(2) + '★', cx + barW / 2 + 2, ry - 3);
      }

      ctx.fillStyle = COLORS.text;
      ctx.font = '600 11px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let lbl = it.key;
      if (W < 440 && lbl.indexOf(' ') > -1) {
        const parts = lbl.split(' ');
        ctx.fillText(parts[0], cx, H - pad.bottom + 8);
        ctx.fillText(parts.slice(1).join(' '), cx, H - pad.bottom + 21);
      } else {
        ctx.fillText(lbl, cx, H - pad.bottom + 10);
      }

      hitSlots.push({ x1: pad.left + slotW * i, x2: pad.left + slotW * (i + 1), item: it });
    });

    attachPointerListeners(setup.canvas, container, setup.tooltip, function (mx, my) {
      if (my < pad.top || my > H - pad.bottom) return null;
      for (let i = 0; i < hitSlots.length; i++) {
        if (mx >= hitSlots[i].x1 && mx <= hitSlots[i].x2) {
          const it = hitSlots[i].item;
          return (
            '<div class="tt-title">' + escapeHtml(it.key) + '</div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.discount + '"></span>Avg Delivery Days: <strong>' + E.formatNumber(it.avgDeliveryDays, 2) + ' days</strong></div>' +
            '<div class="tt-row"><span class="tt-dot" style="background:' + COLORS.rating + '"></span>Avg Customer Rating: <strong>' + E.formatNumber(it.avgRating, 2) + ' / 5.0</strong></div>' +
            '<div class="tt-meta">Orders: ' + E.formatInteger(it.orderCount) + ' &bull; Sales: ' + E.formatNumber(it.totalSales) + '</div>'
          );
        }
      }
      return null;
    });
  }

  root.DashboardCharts = {
    renderTimeSeriesChart: renderTimeSeriesChart,
    renderHorizontalPairedBars: renderHorizontalPairedBars,
    renderChannelDualChart: renderChannelDualChart,
    renderSegmentTripleChart: renderSegmentTripleChart,
    renderDiscountProfitChart: renderDiscountProfitChart,
    renderDeliveryRatingChart: renderDeliveryRatingChart
  };
})(typeof self !== 'undefined' ? self : this);
