/* ==========================================================================
   Loam — View 7: Analytics, Web Telemetry, Search Console Indexing & Database
   Animated SVG Pie/Donut Chart, Grouped Bar Graph, Multi-Series Line Graph,
   Horizontal Rollout Bars, Live Site SEO/Indexing Audit, Google Search
   Console API Integration & Firestore Database Sync.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var viewState = {
    scope: 'all',        /* 'active' | 'all' */
    range: '14d',        /* '7d' | '14d' | '30d' */
    dateRange: { preset: '14', label: 'Last 14 Days', startDate: '2026-11-16', endDate: '2026-11-29' },
    pieMetric: 'mrr',    /* 'mrr' | 'api' | 'audit' */
    barMode: 'daily',    /* 'daily' | 'org' */
    activePieIdx: null,
    lineSeries: { p95: true, p50: true, webhooks: false },
    animNonce: 0,

    /* Site Web Analytics, Search Console & Database Sync State */
    propertyUrl: 'https://comunelloqatar.com/',
    auditUrl: 'https://comunelloqatar.com/',
    gscSites: [],
    gscRows: [],
    gscTotals: null,
    gscLastFetchedAt: '',
    gscError: '',
    lastAudit: null,
    lastInspection: null,
    busyAction: '',      /* '' | 'gsc-connect' | 'gsc-fetch' | 'inspect' | 'audit' | 'sitemap' | 'db-test' | 'db-sync' | 'db-snap' */
    dbNotice: ''
  };

  var listenersBound = false;
  var activeRenderContainer = null;

  /* Flat o03 chart swatches — paper-safe (high contrast on #EEEBE4) */
  var PAPER_PALETTE = ['#1E2A27', '#764135', '#DD7339', '#414D37', '#8E735B', '#545F5C'];

  /* Deterministic multi-range series generator seeded from tenant.dailyApiSeries */
  function buildSeries(base14, range) {
    var src = (base14 && base14.length) ? base14.slice() : [320, 350, 380, 410, 390, 340, 330, 420, 450, 470, 460, 495, 510, 535];
    if (range === '7d') {
      return src.slice(-7).map(function (v, idx) {
        return { label: 'Nov ' + (23 + idx), value: v };
      });
    }
    if (range === '30d') {
      var out = [];
      for (var i = 0; i < 30; i++) {
        var ref = src[i % src.length];
        var wave = Math.round(ref * (0.76 + (i / 30) * 0.34 + (i % 7 === 5 || i % 7 === 6 ? -0.14 : 0.04)));
        out.push({ label: 'Nov ' + (i + 1), value: Math.max(10, wave) });
      }
      return out;
    }
    return src.map(function (v, idx) {
      return { label: 'Nov ' + (16 + idx), value: v };
    });
  }

  function buildPortfolioDailySeries(tenants, range) {
    var perTenant = tenants.map(function (t) { return buildSeries(t.dailyApiSeries, range); });
    if (!perTenant.length) return [];
    return perTenant[0].map(function (pt, idx) {
      var sum = 0;
      for (var j = 0; j < perTenant.length; j++) {
        sum += perTenant[j][idx].value;
      }
      return { label: pt.label, value: sum };
    });
  }

  function buildLatencySeries(baseP95, range, seedShift) {
    var count = range === '7d' ? 7 : (range === '30d' ? 15 : 14);
    var startDay = range === '7d' ? 23 : (range === '30d' ? 2 : 16);
    var stepDay = range === '30d' ? 2 : 1;
    var points = [];
    for (var i = 0; i < count; i++) {
      var osc = Math.sin((i + seedShift) * 0.72) * 8 + Math.cos((i + seedShift) * 1.3) * 4;
      var p95 = Math.max(24, Math.round(baseP95 + osc));
      var p50 = Math.max(12, Math.round(p95 * 0.46 + Math.sin(i * 0.9) * 3));
      var webhooks = Math.max(40, Math.round(96 + Math.cos((i + seedShift) * 0.6) * 28 + i * 2.2));
      points.push({
        label: 'Nov ' + (startDay + i * stepDay),
        p95: p95,
        p50: p50,
        webhooks: webhooks
      });
    }
    return points;
  }

  /* Polar-to-cartesian helper for donut segments */
  function polarToCartesian(cx, cy, r, angleDeg) {
    var rad = (angleDeg - 90) * Math.PI / 180;
    return {
      x: cx + (r * Math.cos(rad)),
      y: cy + (r * Math.sin(rad))
    };
  }

  function describeArc(cx, cy, r, startAngle, endAngle) {
    var sweep = Math.min(359.8, Math.max(0.5, endAngle - startAngle));
    var end = startAngle + sweep;
    var startPt = polarToCartesian(cx, cy, r, end);
    var endPt = polarToCartesian(cx, cy, r, startAngle);
    var largeArc = sweep > 180 ? 1 : 0;
    return [
      'M', startPt.x.toFixed(2), startPt.y.toFixed(2),
      'A', r, r, 0, largeArc, 0, endPt.x.toFixed(2), endPt.y.toFixed(2)
    ].join(' ');
  }

  function renderDonutChart(slices, UI) {
    var total = slices.reduce(function (acc, s) { return acc + s.value; }, 0) || 1;
    var cx = 120;
    var cy = 120;
    var r = 92;
    var strokeW = 34;
    var gapDeg = slices.length > 1 ? 2.2 : 0;
    var cursor = 0;

    var paths = slices.map(function (s, idx) {
      var frac = s.value / total;
      var span = frac * 360;
      var start = cursor + gapDeg / 2;
      var end = cursor + Math.max(1.5, span - gapDeg / 2);
      cursor += span;

      var d = describeArc(cx, cy, r, start, end);
      var arcLen = Math.max(4, (Math.PI * 2 * r) * (Math.max(1.5, span - gapDeg) / 360));
      var pct = Math.round(frac * 100);
      var isSelected = viewState.activePieIdx === idx;
      var isDimmed = viewState.activePieIdx !== null && viewState.activePieIdx !== idx;

      return (
        '<path class="pie-slice' + (isSelected ? ' is-selected' : '') + (isDimmed ? ' is-dimmed' : '') + '" ' +
          'd="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (isSelected ? strokeW + 5 : strokeW) + '" ' +
          'stroke-linecap="butt" ' +
          'style="stroke-dasharray:' + arcLen.toFixed(1) + ';--arc-len:' + arcLen.toFixed(1) + ';animation-delay:' + (idx * 75) + 'ms;" ' +
          'data-pie-idx="' + idx + '" ' +
          'data-tip-title="' + UI.esc(s.label) + '" ' +
          'data-tip-body="' + UI.esc(s.displayVal + ' (' + pct + '%)') + '" ' +
          'data-tip-meta="' + UI.esc(s.meta || '') + '">' +
        '</path>'
      );
    }).join('');

    var focusSlice = viewState.activePieIdx !== null && slices[viewState.activePieIdx]
      ? slices[viewState.activePieIdx]
      : null;

    var centerTop = focusSlice ? Math.round((focusSlice.value / total) * 100) + '%' : (slices._centerVal || String(total));
    var centerSub = focusSlice ? focusSlice.label : (slices._centerLabel || 'Total');

    return (
      '<div class="analytics-donut-wrap">' +
        '<div class="analytics-donut-stage">' +
          '<svg class="analytics-donut-svg" viewBox="0 0 240 240" role="img" aria-label="Interactive distribution pie chart">' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--sand)" stroke-width="' + strokeW + '" />' +
            paths +
          '</svg>' +
          '<div class="analytics-donut-center" data-donut-center>' +
            '<span class="analytics-donut-center__val tabular">' + UI.esc(centerTop) + '</span>' +
            '<span class="analytics-donut-center__lbl">' + UI.esc(centerSub) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="analytics-legend">' +
          slices.map(function (s, idx) {
            var pct = Math.round((s.value / total) * 100);
            var isSelected = viewState.activePieIdx === idx;
            return (
              '<button type="button" class="analytics-legend__row' + (isSelected ? ' is-selected' : '') + '" data-pie-legend="' + idx + '">' +
                '<span class="analytics-legend__swatch" style="background:' + s.color + ';"></span>' +
                '<span class="analytics-legend__info">' +
                  '<span class="analytics-legend__name">' + UI.esc(s.label) + '</span>' +
                  (s.meta ? '<span class="analytics-legend__meta">' + UI.esc(s.meta) + '</span>' : '') +
                '</span>' +
                '<span class="analytics-legend__nums">' +
                  '<span class="analytics-legend__val mono">' + UI.esc(s.displayVal) + '</span>' +
                  '<span class="analytics-legend__pct mono">' + pct + '% share</span>' +
                '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>' +
      '</div>'
    );
  }

  function renderBarGraph(items, UI, opts) {
    var w = 620;
    var h = 236;
    var padL = 44;
    var padR = 16;
    var padT = 20;
    var padB = 34;
    var chartW = w - padL - padR;
    var chartH = h - padT - padB;

    var maxVal = Math.max.apply(null, items.map(function (it) { return Math.max(it.primary, it.secondary || 0); }).concat([10]));
    var niceMax = Math.ceil(maxVal / 50) * 50 || 100;
    var step = chartW / Math.max(1, items.length);
    var hasSecondary = items.some(function (it) { return typeof it.secondary === 'number'; });
    var barW = hasSecondary
      ? Math.max(8, Math.min(22, (step - 10) / 2))
      : Math.max(10, Math.min(34, step - 10));

    var maxPrimary = Math.max.apply(null, items.map(function (it) { return it.primary; }));

    var ticks = [0, 0.25, 0.5, 0.75, 1];
    var gridHtml = ticks.map(function (t) {
      var y = padT + chartH - (t * chartH);
      var val = Math.round(t * niceMax);
      return (
        '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(30,42,39,0.12)" stroke-width="1" />' +
        '<text x="' + (padL - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" fill="rgba(30,42,39,0.62)" font-size="10" font-family="IBM Plex Mono, monospace">' + val + (opts.unitSuffix || '') + '</text>'
      );
    }).join('');

    var labelEvery = items.length > 16 ? 4 : (items.length > 10 ? 2 : 1);

    var barsHtml = items.map(function (it, idx) {
      var centerX = padL + idx * step + step / 2;
      var h1 = Math.max(5, Math.round((it.primary / niceMax) * chartH));
      var y1 = padT + chartH - h1;
      var isPeak = it.primary === maxPrimary;
      var primaryFill = isPeak ? '#DD7339' : '#1E2A27';

      var x1 = hasSecondary ? (centerX - barW - 2) : (centerX - barW / 2);
      var secRect = '';
      if (hasSecondary) {
        var h2 = Math.max(4, Math.round(((it.secondary || 0) / niceMax) * chartH));
        var y2 = padT + chartH - h2;
        var x2 = centerX + 2;
        secRect =
          '<rect class="chart-bar-grow analytics-bar" x="' + x2.toFixed(1) + '" y="' + y2.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h2 + '" rx="5" fill="#8E735B" style="animation-delay:' + (idx * 26 + 40) + 'ms" />';
      }

      var showLabel = idx % labelEvery === 0 || idx === items.length - 1;
      var tipBody = opts.formatPrimary(it.primary) + (hasSecondary ? ' · ' + opts.formatSecondary(it.secondary || 0) : '');

      return (
        '<g class="analytics-bar-group" ' +
          'data-tip-title="' + UI.esc(it.label) + '" ' +
          'data-tip-body="' + UI.esc(tipBody) + '" ' +
          'data-tip-meta="' + UI.esc(it.meta || (isPeak ? 'Period Peak' : '')) + '">' +
          '<rect class="analytics-bar-hit" x="' + (padL + idx * step).toFixed(1) + '" y="' + padT + '" width="' + step.toFixed(1) + '" height="' + chartH + '" fill="transparent" />' +
          '<rect class="chart-bar-grow analytics-bar" x="' + x1.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h1 + '" rx="5" fill="' + primaryFill + '" style="animation-delay:' + (idx * 26) + 'ms" />' +
          secRect +
          (showLabel
            ? '<text x="' + centerX.toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" fill="rgba(30,42,39,0.72)" font-size="10.5" font-family="IBM Plex Mono, monospace">' + UI.esc(it.shortLabel || it.label) + '</text>'
            : '') +
        '</g>'
      );
    }).join('');

    return (
      '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Animated bar graph">' +
        gridHtml +
        '<line x1="' + padL + '" y1="' + (padT + chartH) + '" x2="' + (w - padR) + '" y2="' + (padT + chartH) + '" stroke="rgba(30,42,39,0.28)" stroke-width="1" />' +
        barsHtml +
      '</svg>'
    );
  }

  function renderLineGraph(points, activeSeries, UI) {
    var w = 620;
    var h = 232;
    var padL = 44;
    var padR = 18;
    var padT = 20;
    var padB = 34;
    var chartW = w - padL - padR;
    var chartH = h - padT - padB;

    var allVals = [];
    points.forEach(function (p) {
      if (activeSeries.p95) allVals.push(p.p95);
      if (activeSeries.p50) allVals.push(p.p50);
      if (activeSeries.webhooks) allVals.push(p.webhooks);
    });
    if (!allVals.length) allVals = [100];
    var maxVal = Math.max.apply(null, allVals);
    var niceMax = Math.ceil(maxVal / 25) * 25 || 100;

    function getX(idx) {
      if (points.length <= 1) return padL;
      return padL + (idx / (points.length - 1)) * chartW;
    }

    function getY(val) {
      return padT + chartH - (val / niceMax) * chartH;
    }

    function buildSmoothPath(key) {
      var pts = points.map(function (p, i) { return { x: getX(i), y: getY(p[key]) }; });
      if (!pts.length) return '';
      var d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
      for (var i = 0; i < pts.length - 1; i++) {
        var cur = pts[i];
        var nxt = pts[i + 1];
        var mx = ((cur.x + nxt.x) / 2).toFixed(1);
        d += ' C ' + mx + ' ' + cur.y.toFixed(1) + ', ' + mx + ' ' + nxt.y.toFixed(1) + ', ' + nxt.x.toFixed(1) + ' ' + nxt.y.toFixed(1);
      }
      return d;
    }

    var ticks = [0, 0.25, 0.5, 0.75, 1];
    var gridHtml = ticks.map(function (t) {
      var y = padT + chartH - (t * chartH);
      var val = Math.round(t * niceMax);
      return (
        '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(30,42,39,0.12)" stroke-width="1" />' +
        '<text x="' + (padL - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" fill="rgba(30,42,39,0.62)" font-size="10" font-family="IBM Plex Mono, monospace">' + val + '</text>'
      );
    }).join('');

    var seriesDefs = [
      { key: 'p95', label: 'p95 Latency', unit: 'ms', color: '#DD7339', fill: 'rgba(221, 115, 57, 0.14)' },
      { key: 'p50', label: 'p50 Latency', unit: 'ms', color: '#4E7346', fill: 'rgba(78, 115, 70, 0.12)' },
      { key: 'webhooks', label: 'Webhook Events (K)', unit: 'K', color: '#764135', fill: 'rgba(118, 65, 53, 0.12)' }
    ];

    var curvesHtml = seriesDefs.map(function (sd, sIdx) {
      if (!activeSeries[sd.key]) return '';
      var lineD = buildSmoothPath(sd.key);
      var areaD = lineD +
        ' L ' + getX(points.length - 1).toFixed(1) + ' ' + (padT + chartH).toFixed(1) +
        ' L ' + getX(0).toFixed(1) + ' ' + (padT + chartH).toFixed(1) + ' Z';
      return (
        '<path class="analytics-area-fade" d="' + areaD + '" fill="' + sd.fill + '" style="animation-delay:' + (160 + sIdx * 90) + 'ms" />' +
        '<path class="analytics-line-draw" d="' + lineD + '" fill="none" stroke="' + sd.color + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="animation-delay:' + (sIdx * 100) + 'ms" />'
      );
    }).join('');

    var labelEvery = points.length > 10 ? 2 : 1;
    var hitCols = points.map(function (p, idx) {
      var x = getX(idx);
      var colW = chartW / Math.max(1, points.length - 1);
      var parts = [];
      if (activeSeries.p95) parts.push('p95: ' + p.p95 + 'ms');
      if (activeSeries.p50) parts.push('p50: ' + p.p50 + 'ms');
      if (activeSeries.webhooks) parts.push('Webhooks: ' + p.webhooks + 'K');

      var dots = seriesDefs.map(function (sd) {
        if (!activeSeries[sd.key]) return '';
        var y = getY(p[sd.key]);
        return '<circle class="analytics-line-dot" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4" fill="' + sd.color + '" stroke="#EEEBE4" stroke-width="2" />';
      }).join('');

      return (
        '<g class="analytics-point-group" ' +
          'data-tip-title="' + UI.esc(p.label) + '" ' +
          'data-tip-body="' + UI.esc(parts.join(' · ') || 'No active series') + '" ' +
          'data-tip-meta="Edge Telemetry Sample">' +
          '<line class="analytics-guide-line" x1="' + x.toFixed(1) + '" y1="' + padT + '" x2="' + x.toFixed(1) + '" y2="' + (padT + chartH) + '" stroke="rgba(30,42,39,0.34)" stroke-dasharray="3 3" stroke-width="1" />' +
          dots +
          '<rect x="' + (x - colW / 2).toFixed(1) + '" y="' + padT + '" width="' + colW.toFixed(1) + '" height="' + chartH + '" fill="transparent" />' +
          ((idx % labelEvery === 0 || idx === points.length - 1)
            ? '<text x="' + x.toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" fill="rgba(30,42,39,0.72)" font-size="10.5" font-family="IBM Plex Mono, monospace">' + UI.esc(p.label.replace('Nov ', '')) + '</text>'
            : '') +
        '</g>'
      );
    }).join('');

    return (
      '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Animated latency and telemetry line graph">' +
        gridHtml +
        '<line x1="' + padL + '" y1="' + (padT + chartH) + '" x2="' + (w - padR) + '" y2="' + (padT + chartH) + '" stroke="rgba(30,42,39,0.28)" stroke-width="1" />' +
        curvesHtml +
        hitCols +
      '</svg>'
    );
  }

  function renderHorizontalBars(rows, UI) {
    return (
      '<div class="analytics-hbar-list">' +
        rows.map(function (row, idx) {
          var pct = Math.max(0, Math.min(100, Math.round(row.pct)));
          return (
            '<div class="analytics-hbar-row" ' +
              (row.actionAttr ? row.actionAttr + ' ' : '') +
              'data-tip-title="' + UI.esc(row.label) + '" ' +
              'data-tip-body="' + UI.esc(row.valueText) + '" ' +
              'data-tip-meta="' + UI.esc(row.meta || '') + '">' +
              '<div class="row-between" style="align-items:baseline;margin-bottom:5px;">' +
                '<span style="font-weight:600;font-size:14.5px;color:var(--soil);">' + UI.esc(row.label) + '</span>' +
                '<span class="mono" style="font-size:12.5px;font-weight:600;color:var(--soil);">' + UI.esc(row.valueText) + '</span>' +
              '</div>' +
              '<div class="analytics-hbar-track">' +
                '<div class="analytics-hbar-fill" style="width:' + pct + '%;background:' + row.color + ';animation-delay:' + (idx * 65) + 'ms;"></div>' +
              '</div>' +
              '<div class="row-between" style="margin-top:4px;">' +
                '<span class="body-sm">' + UI.esc(row.subLeft || '') + '</span>' +
                '<span class="body-sm mono">' + UI.esc(row.subRight || '') + '</span>' +
              '</div>' +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  }

  function renderGoogleConnectBtn(label, attr, disabled) {
    return (
      '<button type="button" class="gsi-material-button" ' + attr + (disabled ? ' disabled' : '') + '>' +
        '<div class="gsi-material-button-state"></div>' +
        '<div class="gsi-material-button-content-wrapper">' +
          '<div class="gsi-material-button-icon">' +
            '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display:block;">' +
              '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>' +
              '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>' +
              '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>' +
              '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>' +
              '<path fill="none" d="M0 0h48v48H0z"></path>' +
            '</svg>' +
          '</div>' +
          '<span class="gsi-material-button-contents">' + label + '</span>' +
        '</div>' +
      '</button>'
    );
  }

  function isoDatesForRange(range) {
    var days = range === '7d' ? 7 : (range === '30d' ? 30 : 14);
    var end = new Date();
    var start = new Date(end.getTime() - days * 86400000);
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10)
    };
  }

  function shortDbId(id) {
    if (!id) return 'default';
    if (id.length <= 22) return id;
    return id.slice(0, 12) + '…' + id.slice(-6);
  }

  function tierChip(Store, urlOrHost, UI) {
    var prio = Store.getDomainPriority(urlOrHost || 'comunelloqatar.com');
    if (prio.level === 'gov') {
      return '<span class="chip chip--chartreuse">.GOV Priority (2h SLA)</span>';
    }
    if (prio.level === 'qa') {
      return '<span class="chip chip--lilac">.QA Priority (4h SLA)</span>';
    }
    return '<span class="chip">Standard (.com)</span>';
  }

  function bindGlobalEventsOnce() {
    if (listenersBound) return;
    listenersBound = true;

    var refreshIfAnalytics = function () {
      if (
        global.LoamApp &&
        global.LoamApp.getCurrentRoute &&
        global.LoamApp.getCurrentRoute() === 'analytics' &&
        activeRenderContainer &&
        document.body.contains(activeRenderContainer)
      ) {
        renderAnalytics(activeRenderContainer);
      }
    };

    global.addEventListener('comunello:db-update', refreshIfAnalytics);
    global.addEventListener('comunello:gmail-auth', refreshIfAnalytics);
  }

  function mergeHistoryRecords(st, dbData, tenantId) {
    var items = [];
    var seen = {};

    function pushItem(item) {
      var key = item.id || (item.kind + '|' + item.url + '|' + item.createdAtIso);
      if (seen[key]) return;
      seen[key] = true;
      items.push(item);
    }

    (dbData.siteAudits || []).forEach(function (a) {
      pushItem({
        id: a.auditId,
        kind: 'SEO Audit',
        url: a.targetUrl,
        statusText: 'HTTP ' + (a.httpStatus || 0),
        detailText: 'Score ' + (a.score || 0) + '/100 · Sitemap ' + (a.sitemapUrlCount || 0) + ' · Robots ' + (a.robotsAllowed ? 'Allowed' : 'Blocked'),
        priorityTier: a.priorityTier || 'standard',
        sourceLabel: 'Firestore DB',
        inDb: true,
        createdAtIso: a.createdAtIso
      });
    });

    (dbData.indexingChecks || []).forEach(function (c) {
      pushItem({
        id: c.checkId,
        kind: 'URL Index',
        url: c.inspectedUrl,
        statusText: c.verdict || 'CHECKED',
        detailText: (c.coverageState || '') + (c.robotsTxtState ? ' · Robots: ' + c.robotsTxtState : ''),
        priorityTier: c.priorityTier || 'standard',
        sourceLabel: 'Firestore DB',
        inDb: true,
        createdAtIso: c.createdAtIso
      });
    });

    (st.siteAudits || []).forEach(function (a) {
      if (a.tenantId && a.tenantId !== tenantId) return;
      pushItem({
        id: a.auditId || a.localId,
        kind: 'SEO Audit',
        url: a.targetUrl,
        statusText: 'HTTP ' + (a.httpStatus || 0),
        detailText: 'Score ' + (a.score || 0) + '/100 · Sitemap ' + (a.sitemapUrlCount || 0) + ' · Robots ' + (a.robotsAllowed ? 'Allowed' : 'Blocked'),
        priorityTier: a.priorityTier || 'standard',
        sourceLabel: a.inDb ? 'Firestore DB' : 'Local Cache',
        inDb: Boolean(a.inDb),
        createdAtIso: a.createdAtIso
      });
    });

    (st.indexingChecks || []).forEach(function (c) {
      if (c.tenantId && c.tenantId !== tenantId) return;
      pushItem({
        id: c.checkId || c.localId,
        kind: 'URL Index',
        url: c.inspectedUrl,
        statusText: c.verdict || 'CHECKED',
        detailText: (c.coverageState || '') + (c.robotsTxtState ? ' · Robots: ' + c.robotsTxtState : ''),
        priorityTier: c.priorityTier || 'standard',
        sourceLabel: c.inDb ? 'Firestore DB' : 'Local Cache',
        inDb: Boolean(c.inDb),
        createdAtIso: c.createdAtIso
      });
    });

    items.sort(function (a, b) {
      return Date.parse(b.createdAtIso || '') - Date.parse(a.createdAtIso || '');
    });
    return items.slice(0, 14);
  }

  function renderSiteWebAnalyticsSection(Store, UI, st, tenant) {
    var gmail = global.ComunelloGmail || null;
    var db = global.ComunelloDB || null;

    var dbConnected = Boolean(db && db.isConnected());
    var dbReachable = db ? db.isReachable() : null;
    var dbId = db ? db.getDatabaseId() : '';
    var dbProject = db ? db.getProjectId() : '';
    var dbErr = db ? db.getLastError() : '';
    var dbUser = db ? db.getUser() : null;
    var dbData = db ? db.getSiteData(tenant.id) : { snapshots: [], indexingChecks: [], siteAudits: [], lastSyncedAt: null };

    if (dbConnected && db) {
      db.subscribeSite(tenant.id);
    }

    var gscConnected = Boolean(gmail && gmail.isSearchConsoleConnected());
    var latestSnap = viewState.gscTotals
      ? {
          clicks: viewState.gscTotals.clicks,
          impressions: viewState.gscTotals.impressions,
          ctrPct: viewState.gscTotals.ctrPct,
          avgPosition: viewState.gscTotals.avgPosition,
          source: 'Search Console Live'
        }
      : (dbData.snapshots[0] || (st.analyticsSnapshots || [])[0] || null);

    var latestAudit = viewState.lastAudit || dbData.siteAudits[0] || (st.siteAudits || [])[0] || null;
    var latestCheck = viewState.lastInspection || dbData.indexingChecks[0] || (st.indexingChecks || [])[0] || null;

    var propertyCandidates = [
      'https://comunelloqatar.com/',
      'sc-domain:comunelloqatar.com',
      'https://' + String(tenant.domain || 'comunelloqatar.com').replace(/^https?:\/\//i, '').replace(/\/+$/, '') + '/'
    ];
    (viewState.gscSites || []).forEach(function (s) {
      if (s && s.siteUrl && propertyCandidates.indexOf(s.siteUrl) === -1) {
        propertyCandidates.push(s.siteUrl);
      }
    });
    if (viewState.propertyUrl && propertyCandidates.indexOf(viewState.propertyUrl) === -1) {
      propertyCandidates.unshift(viewState.propertyUrl);
    }

    var historyRows = mergeHistoryRecords(st, dbData, tenant.id);
    var busy = viewState.busyAction;

    var dbChipClass = dbConnected
      ? (dbReachable === false ? 'chip--terracotta' : 'chip--chartreuse')
      : 'chip--lilac';
    var dbStatusLabel = dbConnected
      ? (dbReachable === false ? 'Firestore Offline' : 'Firestore Connected')
      : (dbReachable === true ? 'Firestore Ready · Sign In to Sync' : 'Checking Firestore...');

    var kpiClicks = latestSnap ? String(Number(latestSnap.clicks || 0).toLocaleString('en-US')) : '—';
    var kpiImpr = latestSnap ? UI.formatCompact(latestSnap.impressions || 0) : '—';
    var kpiCtr = latestSnap ? Number(latestSnap.ctrPct || 0).toFixed(2) + '%' : '—';
    var kpiPos = latestSnap && Number(latestSnap.avgPosition) > 0 ? Number(latestSnap.avgPosition).toFixed(1) : '—';
    var kpiSitemap = latestAudit ? String(latestAudit.sitemapUrlCount || 0) : (latestSnap ? String(latestSnap.indexedPages || 0) : '—');
    var kpiLatency = latestAudit && latestAudit.latencyMs
      ? (latestAudit.latencyMs + 'ms')
      : (latestSnap && latestSnap.lcpMs ? (latestSnap.lcpMs + 'ms') : '—');

    return (
      '<section class="surface surface-paper stack-md" aria-label="Site Web Analytics, Search Console Indexing and Database">' +
        /* Header Row */
        '<div class="row-between" style="align-items:flex-start;gap:12px;flex-wrap:wrap;">' +
          '<div class="stack-xs" style="gap:3px;">' +
            '<div class="row-center" style="gap:8px;flex-wrap:wrap;">' +
              '<h2 class="title-lg">Site Web Analytics, Search Console Indexing &amp; Database</h2>' +
              tierChip(Store, viewState.auditUrl || viewState.propertyUrl, UI) +
            '</div>' +
            '<span class="body-sm">Connect Google Search Console &amp; Firestore DB to inspect indexing status, run live SEO/robots/sitemap audits on <span class="mono">comunelloqatar.com</span>, and persist snapshots.</span>' +
          '</div>' +
          '<div class="row-center" style="gap:8px;flex-wrap:wrap;">' +
            '<span class="chip ' + dbChipClass + '">' + UI.icon('plug', 12) + '<span>' + UI.esc(dbStatusLabel) + '</span></span>' +
            '<span class="chip ' + (gscConnected ? 'chip--chartreuse' : '') + '">' + (gscConnected ? 'Search Console Linked' : 'Search Console Not Linked') + '</span>' +
          '</div>' +
        '</div>' +

        /* Database Connection & Sync Strip */
        '<div class="callout-sand stack-sm">' +
          '<div class="row-between" style="align-items:center;gap:12px;flex-wrap:wrap;">' +
            '<div class="stack-xs" style="gap:2px;">' +
              '<span style="font-weight:700;font-size:14.5px;">Cloud Firestore Database Connection</span>' +
              '<span class="body-sm mono">' +
                'Project: ' + UI.esc(dbProject || 'gen-lang-client-0760684315') +
                ' · DB: ' + UI.esc(shortDbId(dbId)) +
                (dbUser ? (' · Account: ' + UI.esc(dbUser.email)) : '') +
                (dbData.lastSyncedAt ? (' · Last sync: ' + UI.esc(UI.formatTimestamp(dbData.lastSyncedAt))) : '') +
              '</span>' +
            '</div>' +
            '<div class="row-center" style="gap:8px;flex-wrap:wrap;">' +
              (!dbConnected
                ? renderGoogleConnectBtn(busy === 'gsc-connect' ? 'Connecting Google...' : 'Connect DB by Google', 'data-db-signin', Boolean(busy))
                : '') +
              '<button type="button" class="pill-btn pill-btn--sm" data-db-test' + (busy ? ' disabled' : '') + '>' +
                UI.icon('refresh', 13) + '<span>' + (busy === 'db-test' ? 'Testing...' : 'Test DB Connection') + '</span>' +
              '</button>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-db-sync-workspace' + (busy ? ' disabled' : '') + '>' +
                UI.icon('plug', 13) + '<span>' + (busy === 'db-sync' ? 'Syncing...' : 'Sync Workspace & Quotes to DB') + '</span>' +
              '</button>' +
              '<button type="button" class="pill-btn pill-btn--sm is-active" data-db-save-snapshot' + (busy ? ' disabled' : '') + '>' +
                UI.icon('check', 13) + '<span>' + (busy === 'db-snap' ? 'Saving...' : 'Save Snapshot to DB') + '</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
          (dbErr
            ? '<div class="mail-error-banner" role="alert" style="padding:10px 12px;">' + UI.icon('alert', 15) + '<span class="body-sm">' + UI.esc(dbErr) + '</span></div>'
            : '') +
          (viewState.dbNotice
            ? '<div class="body-sm" style="color:var(--soil);font-weight:600;">' + UI.esc(viewState.dbNotice) + '</div>'
            : '') +
        '</div>' +

        /* Property & Inspection Controls + Action Buttons */
        '<div class="callout-sand stack-md">' +
          '<div class="split-2col--even">' +
            '<div class="field-group">' +
              '<label for="gsc-property-select" class="caps-label">Search Console Property URL</label>' +
              '<div class="row-center" style="gap:8px;">' +
                '<select id="gsc-property-select" class="select-input mono" data-gsc-property-select style="flex:1;">' +
                  propertyCandidates.map(function (p) {
                    return '<option value="' + UI.esc(p) + '"' + (p === viewState.propertyUrl ? ' selected' : '') + '>' + UI.esc(p) + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="field-group">' +
              '<label for="site-audit-target" class="caps-label">Target Page / URL to Inspect &amp; Audit</label>' +
              '<input id="site-audit-target" class="pill-input mono" type="url" placeholder="https://comunelloqatar.com/" value="' + UI.esc(viewState.auditUrl) + '" data-audit-target-input />' +
            '</div>' +
          '</div>' +

          '<div class="row-between" style="align-items:center;gap:10px;flex-wrap:wrap;">' +
            '<div class="row-center" style="gap:8px;flex-wrap:wrap;">' +
              (!gscConnected
                ? renderGoogleConnectBtn(busy === 'gsc-connect' ? 'Connecting...' : 'Connect Search Console', 'data-gsc-connect', Boolean(busy))
                : '<button type="button" class="pill-btn pill-btn--sm is-active" data-gsc-fetch' + (busy ? ' disabled' : '') + '>' +
                    UI.icon('refresh', 13) + '<span>' + (busy === 'gsc-fetch' ? 'Querying GSC...' : 'Fetch Search Console Data') + '</span>' +
                  '</button>') +
              '<button type="button" class="pill-btn pill-btn--sm" data-gsc-inspect' + (busy ? ' disabled' : '') + '>' +
                UI.icon('search', 13) + '<span>' + (busy === 'inspect' ? 'Inspecting URL...' : 'Inspect URL Index') + '</span>' +
              '</button>' +
              UI.splitCta({
                label: busy === 'audit' ? 'Auditing Site...' : 'Run Site SEO & Index Audit',
                variant: 'chartreuse',
                size: 'sm',
                iconName: 'spark',
                attrs: 'data-run-site-audit' + (busy ? ' disabled' : '')
              }) +
              '<button type="button" class="pill-btn pill-btn--sm" data-run-sitemap-audit' + (busy ? ' disabled' : '') + '>' +
                UI.icon('audit', 13) + '<span>' + (busy === 'sitemap' ? 'Checking XML...' : 'Check Sitemap & Robots') + '</span>' +
              '</button>' +
            '</div>' +
            '<div class="row-center" style="gap:8px;">' +
              '<button type="button" class="pill-btn pill-btn--sm" data-export-audit-json>' + UI.icon('download', 13) + '<span>Export JSON</span></button>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-export-audit-csv>' + UI.icon('download', 13) + '<span>Export CSV</span></button>' +
            '</div>' +
          '</div>' +

          (viewState.gscError
            ? '<div class="mail-error-banner" role="alert" style="padding:10px 12px;">' + UI.icon('alert', 15) + '<span class="body-sm">' + UI.esc(viewState.gscError) + '</span></div>'
            : '') +
        '</div>' +

        /* Site Web Analytics KPIs (6 Tiles) */
        '<div class="grid-3" aria-label="Search Console & Web Vitals KPIs">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Search Clicks</span>' +
            '<span class="metric-value">' + UI.esc(kpiClicks) + '</span>' +
            '<span class="body-sm">' + UI.esc(latestSnap ? (latestSnap.source || viewState.range.toUpperCase()) : 'Connect Search Console to load') + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Search Impressions</span>' +
            '<span class="metric-value">' + UI.esc(kpiImpr) + '</span>' +
            '<span class="body-sm">' + UI.esc(viewState.gscLastFetchedAt ? ('Updated ' + viewState.gscLastFetchedAt) : 'Query window: ' + viewState.range.toUpperCase()) + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Average CTR &amp; Rank</span>' +
            '<span class="metric-value">' + UI.esc(kpiCtr) + '</span>' +
            '<span class="body-sm tabular">Avg Position: ' + UI.esc(kpiPos) + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Sitemap URLs Found</span>' +
            '<span class="metric-value">' + UI.esc(kpiSitemap) + '</span>' +
            '<span class="body-sm">' + (latestAudit ? (latestAudit.robotsAllowed ? 'robots.txt allows crawl' : 'robots.txt blocks crawl') : 'Run Site Audit to inspect XML') + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">SEO &amp; Index Score</span>' +
            '<span class="metric-value">' + (latestAudit ? (latestAudit.score + '<span style="font-size:18px;opacity:0.65;">/100</span>') : '—') + '</span>' +
            '<span class="body-sm">' + UI.esc(latestAudit ? ('HTTP ' + (latestAudit.httpStatus || 0) + ' · ' + (latestAudit.httpsEnforced ? 'HTTPS OK' : 'HTTP only')) : 'Awaiting live site audit') + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Response / Est. LCP</span>' +
            '<span class="metric-value">' + UI.esc(kpiLatency) + '</span>' +
            '<span class="body-sm">' + UI.esc(latestCheck ? ('Index: ' + latestCheck.verdict) : 'Run Inspect URL Index') + '</span>' +
          '</div>' +
        '</div>' +

        /* Live Audit & URL Inspection Breakdown Cards */
        ((latestAudit || latestCheck)
          ? '<div class="split-2col--even">' +
              (latestAudit
                ? '<div class="callout-sand stack-sm">' +
                    '<div class="row-between" style="align-items:center;">' +
                      '<span style="font-weight:700;font-size:15px;">Latest Site SEO &amp; Indexing Audit</span>' +
                      '<span class="chip ' + (latestAudit.score >= 80 ? 'chip--chartreuse' : (latestAudit.score >= 50 ? 'chip--lilac' : 'chip--terracotta')) + '">Score ' + UI.esc(String(latestAudit.score)) + '/100</span>' +
                    '</div>' +
                    '<div class="body-sm mono">' + UI.esc(latestAudit.targetUrl) + '</div>' +
                    '<div class="body-sm">' + UI.esc(latestAudit.summary || '') + '</div>' +
                    '<div class="grid-2" style="gap:8px;">' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Title Tag</span><span class="body-sm">' + UI.esc(latestAudit.titleTag || 'Missing') + '</span></div>' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Canonical URL</span><span class="body-sm mono">' + UI.esc(latestAudit.canonicalUrl || 'Missing') + '</span></div>' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Meta Description</span><span class="body-sm">' + (latestAudit.hasMetaDescription ? 'Present' : 'Missing') + '</span></div>' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Robots &amp; Sitemap</span><span class="body-sm">' + (latestAudit.robotsAllowed ? 'Allowed' : 'Disallowed') + ' · ' + UI.esc(String(latestAudit.sitemapUrlCount || 0)) + ' URLs</span></div>' +
                    '</div>' +
                    ((latestAudit.findings && latestAudit.findings.length)
                      ? '<ul class="stack-xs" style="margin:4px 0 0 18px;padding:0;font-size:12.5px;color:var(--soil);">' +
                          latestAudit.findings.slice(0, 6).map(function (f) {
                            return '<li>' + UI.esc(f) + '</li>';
                          }).join('') +
                        '</ul>'
                      : '') +
                  '</div>'
                : '<div class="callout-sand stack-sm"><span style="font-weight:700;">Site SEO &amp; Indexing Audit</span><p class="body-sm">Click <strong>Run Site SEO &amp; Index Audit</strong> to inspect HTML metadata, canonical links, HTTPS headers, robots.txt, and sitemap.xml.</p></div>') +

              (latestCheck
                ? '<div class="callout-sand stack-sm">' +
                    '<div class="row-between" style="align-items:center;">' +
                      '<span style="font-weight:700;font-size:15px;">Latest URL Index Inspection</span>' +
                      '<span class="chip ' + (/PASS|HEALTHY|INDEXED/i.test(latestCheck.verdict || '') ? 'chip--chartreuse' : 'chip--terracotta') + '">' + UI.esc(latestCheck.verdict || 'CHECKED') + '</span>' +
                    '</div>' +
                    '<div class="body-sm mono">' + UI.esc(latestCheck.inspectedUrl) + '</div>' +
                    '<div class="grid-2" style="gap:8px;">' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Coverage State</span><span class="body-sm">' + UI.esc(latestCheck.coverageState || '—') + '</span></div>' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Indexing State</span><span class="body-sm mono">' + UI.esc(latestCheck.indexingState || '—') + '</span></div>' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Robots.txt State</span><span class="body-sm mono">' + UI.esc(latestCheck.robotsTxtState || '—') + '</span></div>' +
                      '<div class="stack-xs" style="gap:2px;"><span class="caps-label">Last Crawl / Check</span><span class="body-sm mono">' + UI.esc(latestCheck.lastCrawlTime || latestCheck.createdAtIso || '—') + '</span></div>' +
                    '</div>' +
                    (latestCheck.canonicalUrl
                      ? '<div class="body-sm mono">Canonical: ' + UI.esc(latestCheck.canonicalUrl) + '</div>'
                      : '') +
                  '</div>'
                : '<div class="callout-sand stack-sm"><span style="font-weight:700;">URL Index Inspection</span><p class="body-sm">Click <strong>Inspect URL Index</strong> to check Search Console index coverage or run a live crawl/canonical/noindex probe.</p></div>') +
            '</div>'
          : '') +

        /* Top Search Console Queries (when fetched) */
        (viewState.gscRows && viewState.gscRows.length
          ? '<div class="stack-sm">' +
              '<div class="row-between" style="align-items:center;">' +
                '<span class="caps-label">Top Search Console Queries (' + UI.esc(viewState.propertyUrl) + ')</span>' +
                '<span class="body-sm mono">' + viewState.gscRows.length + ' rows</span>' +
              '</div>' +
              '<div class="table-wrap">' +
                '<table class="data-table">' +
                  '<thead><tr><th>Search Query</th><th>Landing Page</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th></tr></thead>' +
                  '<tbody>' +
                    viewState.gscRows.slice(0, 10).map(function (row) {
                      var q = (row.keys && row.keys[0]) || '(not provided)';
                      var p = (row.keys && row.keys[1]) || '—';
                      return (
                        '<tr>' +
                          '<td style="font-weight:600;">' + UI.esc(q) + '</td>' +
                          '<td class="mono body-sm">' + UI.esc(p) + '</td>' +
                          '<td class="mono tabular">' + UI.esc(String(row.clicks || 0)) + '</td>' +
                          '<td class="mono tabular">' + UI.esc(String(row.impressions || 0)) + '</td>' +
                          '<td class="mono tabular">' + (Number(row.ctr || 0) * 100).toFixed(1) + '%</td>' +
                          '<td class="mono tabular">' + Number(row.position || 0).toFixed(1) + '</td>' +
                        '</tr>'
                      );
                    }).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>' +
            '</div>'
          : '') +

        /* Persisted Database & Session Audit / Indexing Log */
        '<div class="stack-sm">' +
          '<div class="row-between" style="align-items:center;">' +
            '<span class="caps-label">Saved Audits &amp; Indexing Checks (' + historyRows.length + ')</span>' +
            '<span class="body-sm">Tenant scope: <strong class="mono">' + UI.esc(tenant.name) + '</strong></span>' +
          '</div>' +
          (historyRows.length
            ? '<div class="table-wrap">' +
                '<table class="data-table">' +
                  '<thead><tr><th>Time</th><th>Check</th><th>URL</th><th>Status / Verdict</th><th>Findings Summary</th><th>Priority</th><th>Storage</th></tr></thead>' +
                  '<tbody>' +
                    historyRows.map(function (item) {
                      var pChip = item.priorityTier === 'gov'
                        ? '<span class="chip chip--chartreuse">.GOV</span>'
                        : (item.priorityTier === 'qa' ? '<span class="chip chip--lilac">.QA</span>' : '<span class="chip">Std</span>');
                      return (
                        '<tr>' +
                          '<td class="mono body-sm">' + UI.esc(UI.formatTimestamp(item.createdAtIso)) + '</td>' +
                          '<td><span class="chip">' + UI.esc(item.kind) + '</span></td>' +
                          '<td class="mono body-sm">' + UI.esc(item.url) + '</td>' +
                          '<td class="mono" style="font-weight:600;">' + UI.esc(item.statusText) + '</td>' +
                          '<td class="body-sm">' + UI.esc(item.detailText) + '</td>' +
                          '<td>' + pChip + '</td>' +
                          '<td><span class="chip ' + (item.inDb ? 'chip--chartreuse' : '') + '">' + UI.esc(item.sourceLabel) + '</span></td>' +
                        '</tr>'
                      );
                    }).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>'
            : '<div class="callout-sand body-sm">No saved audits or indexing checks yet for ' + UI.esc(tenant.name) + '. Run <strong>Inspect URL Index</strong> or <strong>Run Site SEO &amp; Index Audit</strong> above to record your first report.</div>') +
        '</div>' +
      '</section>'
    );
  }

  function renderAnalytics(container) {
    activeRenderContainer = container;
    bindGlobalEventsOnce();

    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();
    var activeEnv = st.activeEnv || 'prod';

    var scopedTenants = viewState.scope === 'active' ? [tenant] : st.tenants;
    var totalMrr = scopedTenants.reduce(function (acc, t) { return acc + Number(t.mrr || 0); }, 0);
    var totalApiUsed = scopedTenants.reduce(function (acc, t) { return acc + t.quotas.api.used; }, 0);
    var totalApiLimit = scopedTenants.reduce(function (acc, t) { return acc + t.quotas.api.limit; }, 0);
    var avgP95 = Math.round(
      scopedTenants.reduce(function (acc, t) { return acc + t.p95LatencyMs; }, 0) / Math.max(1, scopedTenants.length)
    );
    var avgUptime = (
      scopedTenants.reduce(function (acc, t) { return acc + t.uptimePct; }, 0) / Math.max(1, scopedTenants.length)
    ).toFixed(2);
    var totalWebhooks = scopedTenants.reduce(function (acc, t) { return acc + t.quotas.webhooks.used; }, 0);

    /* 1. Build Donut / Pie Chart slices */
    var pieSlices = [];
    if (viewState.pieMetric === 'mrr') {
      pieSlices = st.tenants.map(function (t, i) {
        return {
          label: t.name,
          value: t.mrr,
          displayVal: UI.formatMoney(t.mrr),
          meta: t.plan + ' · ' + t.status,
          color: PAPER_PALETTE[i % PAPER_PALETTE.length]
        };
      });
      pieSlices._centerVal = UI.formatMoney(st.tenants.reduce(function (a, t) { return a + t.mrr; }, 0));
      pieSlices._centerLabel = 'Total MRR';
    } else if (viewState.pieMetric === 'api') {
      pieSlices = st.tenants.map(function (t, i) {
        var util = Math.round((t.quotas.api.used / t.quotas.api.limit) * 100);
        return {
          label: t.name,
          value: t.quotas.api.used,
          displayVal: UI.formatCompact(t.quotas.api.used),
          meta: util + '% of monthly quota',
          color: PAPER_PALETTE[i % PAPER_PALETTE.length]
        };
      });
      pieSlices._centerVal = UI.formatCompact(st.tenants.reduce(function (a, t) { return a + t.quotas.api.used; }, 0));
      pieSlices._centerLabel = 'API Calls';
    } else {
      var catCounts = {};
      var catNames = { rbac: 'RBAC & Access', flags: 'Feature Flags', tenants: 'Organizations', settings: 'Security & Settings', billing: 'Billing & Quotas' };
      st.auditLogs.forEach(function (l) {
        if (viewState.scope === 'active' && l.tenantId !== tenant.id) return;
        catCounts[l.category] = (catCounts[l.category] || 0) + 1;
      });
      var cats = Object.keys(catCounts);
      pieSlices = cats.map(function (c, i) {
        return {
          label: catNames[c] || c,
          value: catCounts[c],
          displayVal: catCounts[c] + ' events',
          meta: viewState.scope === 'active' ? tenant.name : 'All Tenants',
          color: PAPER_PALETTE[i % PAPER_PALETTE.length]
        };
      });
      var sumEv = pieSlices.reduce(function (a, s) { return a + s.value; }, 0);
      pieSlices._centerVal = String(sumEv);
      pieSlices._centerLabel = 'Audit Events';
    }

    if (viewState.activePieIdx !== null && viewState.activePieIdx >= pieSlices.length) {
      viewState.activePieIdx = null;
    }

    /* 2. Build Bar Graph Dataset */
    var barItems;
    var barOpts;
    if (viewState.barMode === 'org') {
      barItems = st.tenants.map(function (t) {
        var usedPct = Math.min(100, Math.round((t.quotas.api.used / t.quotas.api.limit) * 100));
        var storagePct = Math.min(100, Math.round((t.quotas.storage.used / t.quotas.storage.limit) * 100));
        return {
          label: t.name,
          shortLabel: t.name.split(' ')[0],
          primary: usedPct,
          secondary: storagePct,
          meta: t.plan + ' · ' + t.region
        };
      });
      barOpts = {
        unitSuffix: '%',
        formatPrimary: function (v) { return 'API Quota: ' + v + '%'; },
        formatSecondary: function (v) { return 'Storage: ' + v + '%'; }
      };
    } else {
      var rawSeries = viewState.scope === 'active'
        ? buildSeries(tenant.dailyApiSeries, viewState.range)
        : buildPortfolioDailySeries(st.tenants, viewState.range);
      barItems = rawSeries.map(function (pt, idx) {
        var wh = Math.round(pt.value * (0.24 + (idx % 3) * 0.04));
        return {
          label: pt.label,
          shortLabel: pt.label.replace('Nov ', ''),
          primary: pt.value,
          secondary: wh,
          meta: viewState.scope === 'active' ? tenant.name : 'All Workspaces Combined'
        };
      });
      barOpts = {
        unitSuffix: 'K',
        formatPrimary: function (v) { return 'API: ' + v + 'K req'; },
        formatSecondary: function (v) { return 'Webhooks: ' + v + 'K'; }
      };
    }

    /* 3. Build Multi-Line Telemetry Dataset */
    var seedShift = viewState.scope === 'active'
      ? Math.max(0, st.tenants.findIndex(function (t) { return t.id === tenant.id; })) + 1
      : 0;
    var linePoints = buildLatencySeries(avgP95, viewState.range, seedShift);
    var peakP95 = Math.max.apply(null, linePoints.map(function (p) { return p.p95; }));
    var avgP50 = Math.round(linePoints.reduce(function (a, p) { return a + p.p50; }, 0) / Math.max(1, linePoints.length));
    var avgWhK = Math.round(linePoints.reduce(function (a, p) { return a + p.webhooks; }, 0) / Math.max(1, linePoints.length));

    var pieTotal = pieSlices.reduce(function (a, s) { return a + s.value; }, 0) || 1;
    var leadingSlice = pieSlices.slice().sort(function (a, b) { return b.value - a.value; })[0];
    var leadingPct = leadingSlice ? Math.round((leadingSlice.value / pieTotal) * 100) : 0;

    /* 4. Build Horizontal Feature Flag Rollout / Seat Utilization Rows */
    var flagRows = st.featureFlags.map(function (f) {
      var onInEnv = !!f.environments[activeEnv];
      var overrideCount = Object.keys(f.overrides || {}).length;
      return {
        label: f.name,
        pct: onInEnv ? f.rolloutPercent : 0,
        valueText: onInEnv ? (f.rolloutPercent + '% rollout') : ('OFF in ' + activeEnv.toUpperCase()),
        color: !onInEnv ? '#545F5C' : (f.rolloutPercent >= 100 ? '#1E2A27' : (f.rolloutPercent >= 50 ? '#764135' : '#DD7339')),
        subLeft: 'Owner: ' + f.owner + (overrideCount ? ' · ' + overrideCount + ' override' + (overrideCount === 1 ? '' : 's') : ''),
        subRight: activeEnv.toUpperCase() + (f.environments.prod && !f.environments.staging ? ' · Drift' : ''),
        meta: 'Click to inspect in Feature Flags',
        actionAttr: 'data-nav-target="flags"'
      };
    });

    container.innerHTML =
      '<div class="view-stack" data-anim-nonce="' + viewState.animNonce + '">' +
        /* Consistent Page Header Card */
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Analytics &amp; Web Console</h1>' +
              '<p class="body-muted measure">Live Search Console indexing, site SEO/robots/sitemap audits, Cloud Firestore database sync, and gate controller telemetry.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'Export Telemetry CSV', variant: 'chartreuse', iconName: 'download', attrs: 'data-export-analytics-csv' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        /* Site Web Analytics, Search Console Indexing, Audit Buttons & Firestore Database Sync */
        renderSiteWebAnalyticsSection(Store, UI, st, tenant) +

        /* Interactive Controls Bar */
        '<section class="toolbar-row">' +
          '<div class="toolbar-filters">' +
            '<div class="segmented" role="group" aria-label="Analytics scope">' +
              '<button type="button" class="segmented__tab' + (viewState.scope === 'all' ? ' is-active' : '') + '" data-analytics-scope="all">All Tenants (' + st.tenants.length + ')</button>' +
              '<button type="button" class="segmented__tab' + (viewState.scope === 'active' ? ' is-active' : '') + '" data-analytics-scope="active">' + UI.esc(tenant.name) + '</button>' +
            '</div>' +
            '<div class="segmented" role="group" aria-label="Time window">' +
              ['7d', '14d', '30d'].map(function (r) {
                return '<button type="button" class="segmented__tab' + (viewState.range === r && viewState.dateRange.preset !== 'custom' ? ' is-active' : '') + '" data-analytics-range="' + r + '">' + r.toUpperCase() + '</button>';
              }).join('') +
            '</div>' +
            UI.renderDateRangeControl(viewState.dateRange) +
          '</div>' +
          '<button type="button" class="pill-btn pill-btn--sm" data-replay-charts>' + UI.icon('refresh', 13) + '<span>Replay Animations</span></button>' +
        '</section>' +

        /* 4-Column KPI Strip */
        '<section class="grid-4" aria-label="Analytics KPIs">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">API Utilization</span>' +
            '<span class="metric-value">' + Math.round((totalApiUsed / Math.max(1, totalApiLimit)) * 100) + '%</span>' +
            '<span class="body-sm tabular">' + UI.formatCompact(totalApiUsed) + ' of ' + UI.formatCompact(totalApiLimit) + ' cap</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">' + (viewState.scope === 'active' ? 'Workspace MRR' : 'Portfolio MRR') + '</span>' +
            '<span class="metric-value">' + UI.formatMoney(totalMrr) + '</span>' +
            '<span class="body-sm">' + scopedTenants.length + ' organization' + (scopedTenants.length === 1 ? '' : 's') + ' in view</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Mean p95 Latency</span>' +
            '<span class="metric-value">' + avgP95 + '<span style="font-size:20px;opacity:0.65;">ms</span></span>' +
            '<span class="body-sm tabular">SLA Uptime ' + avgUptime + '%</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Webhook Deliveries</span>' +
            '<span class="metric-value">' + UI.formatCompact(totalWebhooks) + '</span>' +
            '<span class="body-sm">99.94% 2xx delivery · ' + activeEnv.toUpperCase() + '</span>' +
          '</div>' +
        '</section>' +

        /* Row 1: Interactive Donut/Pie Chart (Paper) + Animated Grouped Bar Graph (Paper) */
        '<section class="split-2col--even">' +
          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<h2 class="title-lg">Distribution Breakdown</h2>' +
                '<span class="body-sm">Click or hover a slice to isolate share</span>' +
              '</div>' +
              '<div class="segmented" role="tablist">' +
                '<button type="button" class="segmented__tab' + (viewState.pieMetric === 'mrr' ? ' is-active' : '') + '" data-pie-metric="mrr">MRR</button>' +
                '<button type="button" class="segmented__tab' + (viewState.pieMetric === 'api' ? ' is-active' : '') + '" data-pie-metric="api">API</button>' +
                '<button type="button" class="segmented__tab' + (viewState.pieMetric === 'audit' ? ' is-active' : '') + '" data-pie-metric="audit">Audit</button>' +
              '</div>' +
            '</div>' +
            renderDonutChart(pieSlices, UI) +
            '<div class="analytics-card-foot">' +
              '<span class="body-sm">Leading share: <strong style="color:var(--soil);">' + UI.esc(leadingSlice ? leadingSlice.label : '—') + '</strong> (' + leadingPct + '%)</span>' +
              '<span class="body-sm mono">' + pieSlices.length + ' segments · ' + UI.esc(pieSlices._centerVal || '') + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<h2 class="title-lg">' + (viewState.barMode === 'daily' ? 'Request &amp; Webhook Volume' : 'Quota Utilization by Tenant') + '</h2>' +
                '<span class="body-sm">' + (viewState.barMode === 'daily' ? 'Thousands per day · Peak highlighted in terracotta' : 'API quota % vs. encrypted storage %') + '</span>' +
              '</div>' +
              '<div class="segmented" role="tablist">' +
                '<button type="button" class="segmented__tab' + (viewState.barMode === 'daily' ? ' is-active' : '') + '" data-bar-mode="daily">Daily</button>' +
                '<button type="button" class="segmented__tab' + (viewState.barMode === 'org' ? ' is-active' : '') + '" data-bar-mode="org">By Org</button>' +
              '</div>' +
            '</div>' +
            '<div class="analytics-chart-stage">' +
              renderBarGraph(barItems, UI, barOpts) +
            '</div>' +
            '<div class="analytics-card-foot">' +
              '<div class="row-center" style="gap:16px;">' +
                '<span class="analytics-key-dot"><i style="background:#1E2A27;"></i>' + (viewState.barMode === 'daily' ? 'API Requests' : 'API Quota %') + '</span>' +
                '<span class="analytics-key-dot"><i style="background:#DD7339;"></i>Peak</span>' +
                '<span class="analytics-key-dot"><i style="background:#8E735B;"></i>' + (viewState.barMode === 'daily' ? 'Webhooks' : 'Storage %') + '</span>' +
              '</div>' +
              '<span class="body-sm mono">' + viewState.range.toUpperCase() + ' window</span>' +
            '</div>' +
          '</div>' +
        '</section>' +

        /* Row 2: Animated Multi-Series Line Graph (Paper) + Horizontal Rollout Bars (Paper) */
        '<section class="split-2col">' +
          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<h2 class="title-lg">Latency &amp; Throughput Trend</h2>' +
                '<span class="body-sm">Toggle series pills below or scrub across sample points</span>' +
              '</div>' +
              '<div class="row-center" style="gap:8px;">' +
                '<button type="button" class="pill-btn pill-btn--sm' + (viewState.lineSeries.p95 ? ' is-active' : '') + '" data-toggle-series="p95">' +
                  '<span class="analytics-inline-dot" style="background:#DD7339;"></span>p95 ms' +
                '</button>' +
                '<button type="button" class="pill-btn pill-btn--sm' + (viewState.lineSeries.p50 ? ' is-active' : '') + '" data-toggle-series="p50">' +
                  '<span class="analytics-inline-dot" style="background:#4E7346;"></span>p50 ms' +
                '</button>' +
                '<button type="button" class="pill-btn pill-btn--sm' + (viewState.lineSeries.webhooks ? ' is-active' : '') + '" data-toggle-series="webhooks">' +
                  '<span class="analytics-inline-dot" style="background:#764135;"></span>Webhooks' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="analytics-chart-stage">' +
              renderLineGraph(linePoints, viewState.lineSeries, UI) +
            '</div>' +
            '<div class="analytics-stat-strip">' +
              '<div class="analytics-stat-cell">' +
                '<span class="caps-label">Peak p95</span>' +
                '<span class="analytics-stat-cell__val" style="color:#C4561D;">' + peakP95 + ' ms</span>' +
              '</div>' +
              '<div class="analytics-stat-cell">' +
                '<span class="caps-label">Average p50</span>' +
                '<span class="analytics-stat-cell__val" style="color:#3A5A35;">' + avgP50 + ' ms</span>' +
              '</div>' +
              '<div class="analytics-stat-cell">' +
                '<span class="caps-label">Avg Webhooks / Day</span>' +
                '<span class="analytics-stat-cell__val" style="color:#764135;">' + avgWhK + 'K</span>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<h2 class="title-lg">Feature Rollout Velocity</h2>' +
                '<span class="body-sm">Active environment: ' + UI.esc(activeEnv.toUpperCase()) + ' · Click any bar to configure</span>' +
              '</div>' +
              '<a class="pill-btn pill-btn--sm" href="#/flags">Manage Flags</a>' +
            '</div>' +
            renderHorizontalBars(flagRows, UI) +
          '</div>' +
        '</section>' +

        /* Floating Chart Tooltip */
        '<div id="analytics-tooltip" class="chart-tooltip" role="status" aria-hidden="true"></div>' +
      '</div>';

    /* Interactive Tooltip Binding */
    var tooltipEl = container.querySelector('#analytics-tooltip');
    function showTip(el, evt) {
      if (!tooltipEl) return;
      var title = el.getAttribute('data-tip-title') || '';
      var body = el.getAttribute('data-tip-body') || '';
      var meta = el.getAttribute('data-tip-meta') || '';
      tooltipEl.innerHTML =
        '<div class="chart-tooltip__title">' + UI.esc(title) + '</div>' +
        '<div class="chart-tooltip__body mono">' + UI.esc(body) + '</div>' +
        (meta ? '<div class="chart-tooltip__meta">' + UI.esc(meta) + '</div>' : '');
      tooltipEl.classList.add('is-visible');
      tooltipEl.setAttribute('aria-hidden', 'false');
      positionTip(evt);
    }

    function positionTip(evt) {
      if (!tooltipEl) return;
      var pad = 16;
      var tipW = tooltipEl.offsetWidth || 190;
      var tipH = tooltipEl.offsetHeight || 68;
      var x = evt.clientX + 14;
      var y = evt.clientY - tipH - 12;
      if (x + tipW + pad > global.innerWidth) x = evt.clientX - tipW - 14;
      if (y < pad) y = evt.clientY + 18;
      tooltipEl.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
    }

    function hideTip() {
      if (!tooltipEl) return;
      tooltipEl.classList.remove('is-visible');
      tooltipEl.setAttribute('aria-hidden', 'true');
    }

    container.querySelectorAll('[data-tip-title]').forEach(function (el) {
      el.addEventListener('mouseenter', function (e) { showTip(el, e); });
      el.addEventListener('mousemove', positionTip);
      el.addEventListener('mouseleave', hideTip);
    });

    /* --- Web Analytics, Search Console & Database Event Handlers --- */
    var propSel = container.querySelector('[data-gsc-property-select]');
    if (propSel) {
      propSel.addEventListener('change', function () {
        viewState.propertyUrl = propSel.value;
        if (/^https?:\/\//i.test(propSel.value)) {
          viewState.auditUrl = propSel.value;
        }
        renderAnalytics(container);
      });
    }

    var targetInput = container.querySelector('[data-audit-target-input]');
    if (targetInput) {
      targetInput.addEventListener('input', function () {
        viewState.auditUrl = targetInput.value;
      });
    }

    var dbSignInBtn = container.querySelector('[data-db-signin]');
    if (dbSignInBtn) {
      dbSignInBtn.addEventListener('click', function () {
        var gmail = global.ComunelloGmail;
        if (!gmail) {
          UI.toast('Google authentication bridge is still loading', 'terracotta');
          return;
        }
        viewState.busyAction = 'gsc-connect';
        viewState.dbNotice = '';
        renderAnalytics(container);
        gmail.signIn().then(function (u) {
          viewState.busyAction = '';
          viewState.dbNotice = 'Signed in as ' + (u.email || 'operator') + ' and connected to Firestore DB.';
          if (global.ComunelloDB) {
            global.ComunelloDB.subscribeSite(tenant.id);
          }
          UI.toast('Connected Firestore Database via Google', 'chartreuse');
          renderAnalytics(container);
        }).catch(function (err) {
          viewState.busyAction = '';
          viewState.dbNotice = err.message || 'Google sign-in canceled or failed.';
          UI.toast(viewState.dbNotice, 'terracotta');
          renderAnalytics(container);
        });
      });
    }

    var dbTestBtn = container.querySelector('[data-db-test]');
    if (dbTestBtn) {
      dbTestBtn.addEventListener('click', function () {
        var db = global.ComunelloDB;
        if (!db) {
          UI.toast('Firestore database bridge is not initialized', 'terracotta');
          return;
        }
        viewState.busyAction = 'db-test';
        renderAnalytics(container);
        db.testConnection().then(function (ok) {
          viewState.busyAction = '';
          viewState.dbNotice = ok
            ? ('Firestore backend reachable (' + shortDbId(db.getDatabaseId()) + ').')
            : (db.getLastError() || 'Firestore backend unreachable.');
          UI.toast(ok ? 'Firestore connection verified' : 'Firestore connection check failed', ok ? 'chartreuse' : 'terracotta');
          renderAnalytics(container);
        }).catch(function (err) {
          viewState.busyAction = '';
          viewState.dbNotice = err.message || 'Firestore connection test failed.';
          UI.toast(viewState.dbNotice, 'terracotta');
          renderAnalytics(container);
        });
      });
    }

    var dbSyncBtn = container.querySelector('[data-db-sync-workspace]');
    if (dbSyncBtn) {
      dbSyncBtn.addEventListener('click', function () {
        var db = global.ComunelloDB;
        if (!db || !db.isConnected()) {
          UI.toast('Sign in with Google first to sync workspace data to Firestore', 'lilac');
          return;
        }
        viewState.busyAction = 'db-sync';
        renderAnalytics(container);
        db.syncWorkspace(tenant, st.quotes || [], st.auditLogs || []).then(function (res) {
          viewState.busyAction = '';
          viewState.dbNotice = 'Synced site "' + res.siteId + '" (' + res.syncedQuotes + ' quotes, ' + res.syncedAudits + ' audit logs) to Firestore.';
          Store.recordAudit({
            tenantId: tenant.id,
            category: 'settings',
            action: 'database.firestore.sync',
            resource: 'firestore:sites/' + res.siteId,
            summary: viewState.dbNotice,
            diff: { before: {}, after: res }
          });
          Store.persistNow();
          UI.toast('Workspace synced to Firestore DB', 'chartreuse');
          renderAnalytics(container);
        }).catch(function (err) {
          viewState.busyAction = '';
          viewState.dbNotice = err.message || 'Workspace sync failed.';
          UI.toast(viewState.dbNotice, 'terracotta');
          renderAnalytics(container);
        });
      });
    }

    var dbSnapBtn = container.querySelector('[data-db-save-snapshot]');
    if (dbSnapBtn) {
      dbSnapBtn.addEventListener('click', function () {
        var db = global.ComunelloDB;
        var currentAudit = viewState.lastAudit || (st.siteAudits || [])[0] || null;
        var payload = {
          propertyUrl: viewState.propertyUrl || 'https://comunelloqatar.com/',
          dateRange: viewState.range,
          clicks: Number((viewState.gscTotals && viewState.gscTotals.clicks) || 0),
          impressions: Number((viewState.gscTotals && viewState.gscTotals.impressions) || 0),
          ctrPct: Number((viewState.gscTotals && viewState.gscTotals.ctrPct) || 0),
          avgPosition: Number((viewState.gscTotals && viewState.gscTotals.avgPosition) || 0),
          indexedPages: Number((currentAudit && currentAudit.sitemapUrlCount) || 0),
          excludedPages: 0,
          lcpMs: Number((currentAudit && currentAudit.latencyMs) || tenant.p95LatencyMs || 0),
          searchConsoleConnected: Boolean(global.ComunelloGmail && global.ComunelloGmail.isSearchConsoleConnected()),
          source: viewState.gscTotals ? 'search-console-live' : 'site-audit-snapshot'
        };

        if (!db || !db.isConnected()) {
          Store.recordSiteTelemetry('analyticsSnapshots', Object.assign({ tenantId: tenant.id, inDb: false }, payload));
          viewState.dbNotice = 'Saved analytics snapshot locally (sign in with Google to persist to Firestore DB).';
          UI.toast('Snapshot saved to local cache', 'paper');
          renderAnalytics(container);
          return;
        }

        viewState.busyAction = 'db-snap';
        renderAnalytics(container);
        db.saveAnalyticsSnapshot(tenant, payload).then(function (saved) {
          viewState.busyAction = '';
          Store.recordSiteTelemetry('analyticsSnapshots', Object.assign({ tenantId: tenant.id, inDb: true }, saved));
          Store.recordAudit({
            tenantId: tenant.id,
            category: 'settings',
            action: 'analytics.snapshot.save',
            resource: 'firestore:' + saved.snapshotId,
            summary: 'Saved Web Analytics snapshot for ' + saved.propertyUrl + ' (' + saved.clicks + ' clicks, ' + saved.impressions + ' impressions).',
            diff: { before: {}, after: saved }
          });
          Store.persistNow();
          viewState.dbNotice = 'Saved analytics snapshot "' + saved.snapshotId + '" to Firestore DB.';
          UI.toast('Saved Web Analytics snapshot to DB', 'chartreuse');
          renderAnalytics(container);
        }).catch(function (err) {
          viewState.busyAction = '';
          viewState.dbNotice = err.message || 'Failed to save analytics snapshot.';
          UI.toast(viewState.dbNotice, 'terracotta');
          renderAnalytics(container);
        });
      });
    }

    function querySearchConsoleAndUpdate() {
      var gmail = global.ComunelloGmail;
      if (!gmail || !gmail.isSearchConsoleConnected()) return;
      var rangeDates = isoDatesForRange(viewState.range);
      viewState.busyAction = 'gsc-fetch';
      viewState.gscError = '';
      renderAnalytics(container);

      gmail.listSearchConsoleSites().then(function (siteRes) {
        viewState.gscSites = Array.isArray(siteRes.siteEntry) ? siteRes.siteEntry : [];
        if (viewState.gscSites.length > 0) {
          var hasCur = viewState.gscSites.some(function (s) { return s.siteUrl === viewState.propertyUrl; });
          if (!hasCur) {
            var qatarSite = viewState.gscSites.find(function (s) { return /comunelloqatar/i.test(s.siteUrl); });
            viewState.propertyUrl = qatarSite ? qatarSite.siteUrl : viewState.gscSites[0].siteUrl;
          }
        }
        return gmail.querySearchConsoleAnalytics({
          siteUrl: viewState.propertyUrl,
          startDate: rangeDates.startDate,
          endDate: rangeDates.endDate,
          rowLimit: 15
        });
      }).then(function (qRes) {
        viewState.busyAction = '';
        viewState.gscRows = Array.isArray(qRes.rows) ? qRes.rows : [];
        viewState.gscTotals = qRes.totals || { clicks: 0, impressions: 0, ctrPct: 0, avgPosition: 0 };
        viewState.gscLastFetchedAt = new Date().toLocaleTimeString();
        UI.toast('Loaded live Search Console metrics for ' + viewState.propertyUrl, 'chartreuse');

        if (global.ComunelloDB && global.ComunelloDB.isConnected()) {
          global.ComunelloDB.saveAnalyticsSnapshot(tenant, {
            propertyUrl: viewState.propertyUrl,
            dateRange: viewState.range,
            clicks: Number(viewState.gscTotals.clicks || 0),
            impressions: Number(viewState.gscTotals.impressions || 0),
            ctrPct: Number(viewState.gscTotals.ctrPct || 0),
            avgPosition: Number(viewState.gscTotals.avgPosition || 0),
            indexedPages: Number((viewState.lastAudit && viewState.lastAudit.sitemapUrlCount) || 0),
            excludedPages: 0,
            lcpMs: Number((viewState.lastAudit && viewState.lastAudit.latencyMs) || tenant.p95LatencyMs || 0),
            searchConsoleConnected: true,
            source: 'search-console-live'
          }).catch(function () {});
        }

        renderAnalytics(container);
      }).catch(function (err) {
        viewState.busyAction = '';
        viewState.gscError = err.message || 'Search Console API request failed.';
        UI.toast(viewState.gscError, 'terracotta');
        renderAnalytics(container);
      });
    }

    var gscConnectBtn = container.querySelector('[data-gsc-connect]');
    if (gscConnectBtn) {
      gscConnectBtn.addEventListener('click', function () {
        var gmail = global.ComunelloGmail;
        if (!gmail) {
          UI.toast('Google Search Console client is unavailable', 'terracotta');
          return;
        }
        viewState.busyAction = 'gsc-connect';
        viewState.gscError = '';
        renderAnalytics(container);
        gmail.connectSearchConsole().then(function () {
          viewState.busyAction = '';
          UI.toast('Authorized Google Search Console read-only scope', 'chartreuse');
          querySearchConsoleAndUpdate();
        }).catch(function (err) {
          viewState.busyAction = '';
          viewState.gscError = err.message || 'Failed to connect Google Search Console.';
          UI.toast(viewState.gscError, 'terracotta');
          renderAnalytics(container);
        });
      });
    }

    var gscFetchBtn = container.querySelector('[data-gsc-fetch]');
    if (gscFetchBtn) {
      gscFetchBtn.addEventListener('click', querySearchConsoleAndUpdate);
    }

    function runAuditRequest(mode) {
      var target = (viewState.auditUrl || viewState.propertyUrl || 'https://comunelloqatar.com/').trim();
      viewState.busyAction = mode === 'sitemap' ? 'sitemap' : 'audit';
      viewState.gscError = '';
      renderAnalytics(container);

      return fetch('/api/site-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUrl: target, mode: mode })
      }).then(function (resp) {
        return resp.json().then(function (data) {
          if (!resp.ok) throw new Error(data.error || ('Site audit failed (HTTP ' + resp.status + ')'));
          return data;
        });
      }).then(function (data) {
        viewState.busyAction = '';
        viewState.lastAudit = data;
        var savedLocal = Store.recordSiteTelemetry('siteAudits', {
          tenantId: tenant.id,
          targetUrl: data.targetUrl,
          httpStatus: data.httpStatus,
          score: data.score,
          titleTag: data.titleTag,
          hasMetaDescription: data.hasMetaDescription,
          canonicalUrl: data.canonicalUrl,
          robotsAllowed: data.robotsAllowed,
          sitemapUrlCount: data.sitemapUrlCount,
          httpsEnforced: data.httpsEnforced,
          priorityTier: data.priorityTier,
          summary: data.summary,
          findings: data.findings,
          latencyMs: data.latencyMs,
          inDb: false
        });
        Store.recordAudit({
          tenantId: tenant.id,
          category: 'settings',
          action: mode === 'sitemap' ? 'site.sitemap.audit' : 'site.seo.audit',
          resource: 'url:' + data.targetUrl,
          summary: data.summary,
          outcome: data.reachable ? 'success' : 'failed',
          diff: { before: {}, after: { score: data.score, httpStatus: data.httpStatus, sitemapUrlCount: data.sitemapUrlCount } }
        });
        Store.persistNow();

        if (global.ComunelloDB && global.ComunelloDB.isConnected()) {
          global.ComunelloDB.saveSiteAudit(tenant, {
            targetUrl: data.targetUrl,
            httpStatus: data.httpStatus,
            score: data.score,
            titleTag: data.titleTag,
            hasMetaDescription: data.hasMetaDescription,
            canonicalUrl: data.canonicalUrl,
            robotsAllowed: data.robotsAllowed,
            sitemapUrlCount: data.sitemapUrlCount,
            httpsEnforced: data.httpsEnforced,
            priorityTier: data.priorityTier,
            summary: data.summary,
            findings: data.findings
          }).then(function () {
            if (savedLocal) {
              savedLocal.inDb = true;
              Store.persistNow();
            }
            renderAnalytics(container);
          }).catch(function () {});
        }

        UI.toast('Completed site audit for ' + data.targetUrl + ' (Score ' + data.score + '/100)', data.score >= 70 ? 'chartreuse' : 'terracotta');
        renderAnalytics(container);
      }).catch(function (err) {
        viewState.busyAction = '';
        viewState.gscError = err.message || 'Unable to run site audit.';
        UI.toast(viewState.gscError, 'terracotta');
        renderAnalytics(container);
      });
    }

    var auditBtn = container.querySelector('[data-run-site-audit]');
    if (auditBtn) {
      auditBtn.addEventListener('click', function () {
        runAuditRequest('full');
      });
    }

    var sitemapBtn = container.querySelector('[data-run-sitemap-audit]');
    if (sitemapBtn) {
      sitemapBtn.addEventListener('click', function () {
        runAuditRequest('sitemap');
      });
    }

    var inspectBtn = container.querySelector('[data-gsc-inspect]');
    if (inspectBtn) {
      inspectBtn.addEventListener('click', function () {
        var gmail = global.ComunelloGmail;
        var inspectUrl = (viewState.auditUrl || 'https://comunelloqatar.com/').trim();
        var siteUrl = (viewState.propertyUrl || 'https://comunelloqatar.com/').trim();
        var tier = Store.getDomainPriority(inspectUrl).level;

        viewState.busyAction = 'inspect';
        viewState.gscError = '';
        renderAnalytics(container);

        function persistInspection(checkObj) {
          viewState.busyAction = '';
          viewState.lastInspection = checkObj;
          var savedLocal = Store.recordSiteTelemetry('indexingChecks', Object.assign({ tenantId: tenant.id, inDb: false }, checkObj));
          Store.recordAudit({
            tenantId: tenant.id,
            category: 'settings',
            action: 'search_console.url_inspect',
            resource: 'url:' + checkObj.inspectedUrl,
            summary: 'Inspected index state for ' + checkObj.inspectedUrl + ': ' + checkObj.verdict + ' (' + checkObj.coverageState + ').',
            diff: { before: {}, after: checkObj }
          });
          Store.persistNow();

          if (global.ComunelloDB && global.ComunelloDB.isConnected()) {
            global.ComunelloDB.saveIndexingCheck(tenant, checkObj).then(function () {
              if (savedLocal) {
                savedLocal.inDb = true;
                Store.persistNow();
              }
              renderAnalytics(container);
            }).catch(function () {});
          }
          renderAnalytics(container);
        }

        function runLiveIndexabilityProbe(notePrefix) {
          return fetch('/api/site-audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetUrl: inspectUrl, mode: 'full' })
          }).then(function (resp) {
            return resp.json().then(function (d) {
              if (!resp.ok) throw new Error(d.error || 'Live URL probe failed');
              return d;
            });
          }).then(function (d) {
            var verdict = !d.reachable
              ? 'UNREACHABLE'
              : (d.robotsAllowed && !d.noIndexFlagged && d.httpStatus >= 200 && d.httpStatus < 400 ? 'INDEXABLE' : 'BLOCKED');
            var coverage = (notePrefix ? notePrefix + ' · ' : '') +
              'Live HTTP ' + (d.httpStatus || 0) + ' probe (' + (d.noIndexFlagged ? 'noindex tag present' : 'no noindex tag') + ')';
            persistInspection({
              inspectedUrl: d.targetUrl,
              propertyUrl: siteUrl,
              verdict: verdict,
              coverageState: coverage,
              indexingState: d.noIndexFlagged ? 'BLOCKED_BY_META_TAG' : 'INDEXING_ALLOWED',
              robotsTxtState: d.robotsAllowed ? 'ALLOWED' : 'DISALLOWED',
              lastCrawlTime: d.auditedAt || new Date().toISOString(),
              canonicalUrl: d.canonicalUrl || d.finalUrl || d.targetUrl,
              priorityTier: d.priorityTier || tier
            });
            UI.toast('URL indexability probe finished: ' + verdict, verdict === 'INDEXABLE' ? 'chartreuse' : 'terracotta');
          });
        }

        if (gmail && gmail.isSearchConsoleConnected()) {
          gmail.inspectSearchConsoleUrl({ siteUrl: siteUrl, inspectionUrl: inspectUrl }).then(function (res) {
            var idxRes = (res && res.inspectionResult && res.inspectionResult.indexStatusResult) || {};
            var checkObj = {
              inspectedUrl: inspectUrl,
              propertyUrl: siteUrl,
              verdict: idxRes.verdict || 'NEUTRAL',
              coverageState: idxRes.coverageState || 'Checked via Google Search Console',
              indexingState: idxRes.indexingState || 'INDEXING_ALLOWED',
              robotsTxtState: idxRes.robotsTxtState || 'ALLOWED',
              lastCrawlTime: idxRes.lastCrawlTime || new Date().toISOString(),
              canonicalUrl: idxRes.googleCanonical || idxRes.userCanonical || '',
              priorityTier: tier
            };
            persistInspection(checkObj);
            UI.toast('Search Console URL inspection: ' + checkObj.verdict, 'chartreuse');
          }).catch(function (gscErr) {
            viewState.gscError = 'Search Console URL Inspection fallback: ' + (gscErr.message || 'API unavailable for this property') + ' — ran live HTTP/robots probe.';
            runLiveIndexabilityProbe('GSC fallback').catch(function (probeErr) {
              viewState.busyAction = '';
              viewState.gscError = probeErr.message || 'URL inspection failed.';
              UI.toast(viewState.gscError, 'terracotta');
              renderAnalytics(container);
            });
          });
        } else {
          runLiveIndexabilityProbe('Connect Search Console for Googlebot history').catch(function (probeErr) {
            viewState.busyAction = '';
            viewState.gscError = probeErr.message || 'URL inspection failed.';
            UI.toast(viewState.gscError, 'terracotta');
            renderAnalytics(container);
          });
        }
      });
    }

    var exportAuditJsonBtn = container.querySelector('[data-export-audit-json]');
    if (exportAuditJsonBtn) {
      exportAuditJsonBtn.addEventListener('click', function () {
        var db = global.ComunelloDB;
        var dbData = db ? db.getSiteData(tenant.id) : { snapshots: [], indexingChecks: [], siteAudits: [] };
        UI.exportJson('comunello-site-audit-' + tenant.slug + '.json', {
          exportedAt: new Date().toISOString(),
          workspace: { id: tenant.id, name: tenant.name, domain: tenant.domain },
          propertyUrl: viewState.propertyUrl,
          searchConsoleTotals: viewState.gscTotals,
          topQueries: viewState.gscRows,
          latestAudit: viewState.lastAudit,
          latestInspection: viewState.lastInspection,
          history: mergeHistoryRecords(st, dbData, tenant.id)
        });
        UI.toast('Exported Site SEO & Search Console JSON report', 'chartreuse');
      });
    }

    var exportAuditCsvBtn = container.querySelector('[data-export-audit-csv]');
    if (exportAuditCsvBtn) {
      exportAuditCsvBtn.addEventListener('click', function () {
        var db = global.ComunelloDB;
        var dbData = db ? db.getSiteData(tenant.id) : { snapshots: [], indexingChecks: [], siteAudits: [] };
        var rows = mergeHistoryRecords(st, dbData, tenant.id).map(function (r) {
          return [r.createdAtIso, r.kind, r.url, r.statusText, r.detailText, r.priorityTier, r.sourceLabel];
        });
        UI.exportCsv(
          'comunello-site-audit-' + tenant.slug + '.csv',
          ['timestamp', 'check_type', 'url', 'status_verdict', 'summary', 'priority_tier', 'storage'],
          rows
        );
      });
    }

    /* Scope & Range Switches */
    container.querySelectorAll('[data-analytics-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.scope = btn.getAttribute('data-analytics-scope');
        viewState.activePieIdx = null;
        viewState.animNonce++;
        renderAnalytics(container);
      });
    });

    container.querySelectorAll('[data-analytics-range]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var r = btn.getAttribute('data-analytics-range');
        viewState.range = r;
        var num = r.replace('d', '');
        viewState.dateRange = { preset: num, label: 'Last ' + num + ' Days', startDate: '', endDate: '' };
        viewState.animNonce++;
        renderAnalytics(container);
      });
    });

    UI.bindDateRangeControl(container, function (nextDr) {
      viewState.dateRange = nextDr;
      if (nextDr.preset === '1' || nextDr.preset === '7') viewState.range = '7d';
      else if (nextDr.preset === '30' || nextDr.preset === 'all') viewState.range = '30d';
      else viewState.range = '14d';
      viewState.animNonce++;
      renderAnalytics(container);
    });

    var replayBtn = container.querySelector('[data-replay-charts]');
    if (replayBtn) {
      replayBtn.addEventListener('click', function () {
        viewState.animNonce++;
        renderAnalytics(container);
      });
    }

    /* Pie Metric Tabs & Slice Click Isolation */
    container.querySelectorAll('[data-pie-metric]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.pieMetric = btn.getAttribute('data-pie-metric');
        viewState.activePieIdx = null;
        renderAnalytics(container);
      });
    });

    container.querySelectorAll('[data-pie-idx], [data-pie-legend]').forEach(function (el) {
      el.addEventListener('click', function () {
        var idx = Number(el.getAttribute('data-pie-idx') !== null ? el.getAttribute('data-pie-idx') : el.getAttribute('data-pie-legend'));
        viewState.activePieIdx = viewState.activePieIdx === idx ? null : idx;
        renderAnalytics(container);
      });
    });

    /* Bar Mode Toggle */
    container.querySelectorAll('[data-bar-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.barMode = btn.getAttribute('data-bar-mode');
        renderAnalytics(container);
      });
    });

    /* Line Series Toggles */
    container.querySelectorAll('[data-toggle-series]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-toggle-series');
        var enabledCount = Object.keys(viewState.lineSeries).filter(function (k) { return viewState.lineSeries[k]; }).length;
        if (viewState.lineSeries[key] && enabledCount <= 1) {
          UI.toast('Keep at least one telemetry series active', 'paper');
          return;
        }
        viewState.lineSeries[key] = !viewState.lineSeries[key];
        renderAnalytics(container);
      });
    });

    /* Horizontal Bar Click Navigation */
    container.querySelectorAll('[data-nav-target]').forEach(function (el) {
      el.addEventListener('click', function () {
        var target = el.getAttribute('data-nav-target');
        if (target && global.LoamApp) global.LoamApp.navigate(target);
      });
    });

    /* Export Telemetry CSV */
    var exportBtn = container.querySelector('[data-export-analytics-csv]');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var rows = st.tenants.map(function (t) {
          return [
            t.name,
            t.plan,
            t.region,
            t.mrr,
            t.quotas.api.used,
            t.quotas.api.limit,
            t.quotas.storage.used,
            t.quotas.storage.limit,
            t.p95LatencyMs,
            t.uptimePct
          ];
        });
        UI.exportCsv(
          'analytics-' + viewState.range + '.csv',
          ['organization', 'plan', 'region', 'amc_qar', 'api_used', 'api_limit', 'storage_gb_used', 'storage_gb_limit', 'p95_latency_ms', 'uptime_pct'],
          rows
        );
      });
    }
  }

  global.LOAM_VIEWS.analytics = renderAnalytics;
})(window);
