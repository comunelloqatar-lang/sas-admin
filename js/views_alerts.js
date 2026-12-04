/* ==========================================================================
   Loam — View 11: Alerts & Threshold Rules
   Threshold rule builder with live Test Trigger (feeds Alert History and
   Top-Bar Notification Center), interactive Channel Routing Matrix, and
   filterable Alert History with Acknowledge & Resolve workflows.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var viewState = {
    historyStatus: 'all'
  };

  var TOPICS = [
    { key: 'security', label: 'Security & RBAC Denials' },
    { key: 'quotas',   label: 'API & Storage Quota Warnings' },
    { key: 'flags',    label: 'Production Flag Toggles' },
    { key: 'billing',  label: 'Invoice & Plan Events' }
  ];

  var CHANNELS = [
    { key: 'in_app',  label: 'In-App' },
    { key: 'email',   label: 'Email' },
    { key: 'chat',    label: 'Chat' },
    { key: 'webhook', label: 'Webhook' }
  ];

  function openCreateRuleModal() {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var selectedChannels = { in_app: true, chat: true, email: false, webhook: false };

    var html =
      '<form id="loam-rule-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="ar-name" class="caps-label">Rule Name</label>' +
          '<input id="ar-name" class="pill-input" type="text" required placeholder="e.g. Storage Capacity Breach" />' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="ar-metric" class="caps-label">Monitored Metric</label>' +
            '<select id="ar-metric" class="select-input">' +
              '<option value="API Quota Utilization">API Quota Utilization</option>' +
              '<option value="Failed RBAC Mutations">Failed RBAC Mutations</option>' +
              '<option value="p95 Edge Latency">p95 Edge Latency</option>' +
              '<option value="Webhook 5xx Rate">Webhook 5xx Rate</option>' +
              '<option value="Storage Quota Utilization">Storage Quota Utilization</option>' +
            '</select>' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="ar-severity" class="caps-label">Severity</label>' +
            '<select id="ar-severity" class="select-input">' +
              '<option value="Critical">Critical</option>' +
              '<option value="Warning" selected>Warning</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="grid-3">' +
          '<div class="field-group">' +
            '<label for="ar-op" class="caps-label">Condition</label>' +
            '<select id="ar-op" class="select-input">' +
              '<option value=">">Greater than (&gt;)</option>' +
              '<option value=">=">At least (&gt;=)</option>' +
              '<option value="==">Equals (==)</option>' +
            '</select>' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="ar-threshold" class="caps-label">Threshold</label>' +
            '<input id="ar-threshold" class="pill-input mono" type="text" required value="90%" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="ar-window" class="caps-label">Eval Window</label>' +
            '<select id="ar-window" class="select-input">' +
              '<option value="5 min">5 min</option>' +
              '<option value="15 min" selected>15 min</option>' +
              '<option value="1 hour">1 hour</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="stack-xs">' +
          '<span class="caps-label">Notification Channels</span>' +
          '<div class="row-center" style="gap:8px;">' +
            CHANNELS.map(function (c) {
              return '<button type="button" class="pill-btn pill-btn--sm' + (selectedChannels[c.key] ? ' is-active' : '') + '" data-rule-ch="' + c.key + '">' + c.label + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Create Rule', variant: 'chartreuse', iconName: 'plus', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: 'Create Threshold Alert Rule' });
    if (!panel) return;

    panel.querySelectorAll('[data-rule-ch]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.getAttribute('data-rule-ch');
        selectedChannels[k] = !selectedChannels[k];
        btn.classList.toggle('is-active', selectedChannels[k]);
      });
    });

    var form = panel.querySelector('#loam-rule-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = form.querySelector('#ar-name').value.trim();
        if (!name) return;
        var chs = Object.keys(selectedChannels).filter(function (k) { return selectedChannels[k]; });
        Store.createAlertRule({
          name: name,
          metric: form.querySelector('#ar-metric').value,
          severity: form.querySelector('#ar-severity').value,
          operator: form.querySelector('#ar-op').value,
          threshold: form.querySelector('#ar-threshold').value.trim() || '85%',
          window: form.querySelector('#ar-window').value,
          channels: chs.length ? chs : ['in_app']
        });
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast('Created alert rule "' + name + '"', 'chartreuse');
      });
    }
  }

  function renderAlerts(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();

    var activeRulesCount = st.alertRules.filter(function (r) { return r.enabled; }).length;
    var openCount = st.alertHistory.filter(function (a) { return a.status === 'Open'; }).length;
    var ackCount = st.alertHistory.filter(function (a) { return a.status === 'Acknowledged'; }).length;
    var resCount = st.alertHistory.filter(function (a) { return a.status === 'Resolved'; }).length;

    var filteredHistory = st.alertHistory.filter(function (a) {
      return viewState.historyStatus === 'all' || a.status === viewState.historyStatus;
    });

    var rulesHtml = st.alertRules.map(function (r) {
      return (
        '<div class="card-soil stack-sm">' +
          '<div class="row-between" style="align-items:flex-start;">' +
            '<div class="stack-xs" style="gap:3px;">' +
              '<div class="row-center" style="gap:8px;">' +
                '<span style="font-weight:700;font-size:15px;">' + UI.esc(r.name) + '</span>' +
                '<span class="chip ' + (r.severity === 'Critical' ? 'chip--terracotta' : 'chip--lilac') + '">' + UI.esc(r.severity) + '</span>' +
              '</div>' +
              '<span class="body-sm mono">' + UI.esc(r.metric) + ' ' + UI.esc(r.operator) + ' ' + UI.esc(r.threshold) + ' · ' + UI.esc(r.window) + '</span>' +
            '</div>' +
            '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (r.enabled ? 'true' : 'false') + '" aria-label="Toggle rule ' + UI.esc(r.name) + '" data-toggle-rule="' + UI.esc(r.id) + '"></button>' +
          '</div>' +
          '<div class="row-between" style="align-items:center;padding-top:4px;">' +
            '<div class="row-center" style="gap:6px;">' +
              r.channels.map(function (ch) { return '<span class="chip">' + UI.esc(ch.replace('_', ' ')) + '</span>'; }).join('') +
            '</div>' +
            '<button type="button" class="pill-btn pill-btn--sm" data-test-rule="' + UI.esc(r.id) + '">Test Trigger</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var matrixRowsHtml = TOPICS.map(function (topic) {
      var rowState = st.routingMatrix[topic.key] || {};
      return (
        '<tr>' +
          '<td style="font-weight:600;color:var(--soil);">' + UI.esc(topic.label) + '</td>' +
          CHANNELS.map(function (ch) {
            var on = !!rowState[ch.key];
            return (
              '<td class="perm-col">' +
                '<button type="button" class="o03-check' + (on ? ' is-checked' : '') + '" role="checkbox" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + UI.esc(topic.label + ' via ' + ch.label) + '" data-route-topic="' + topic.key + '" data-route-ch="' + ch.key + '">' +
                  UI.icon('check', 13) +
                '</button>' +
              '</td>'
            );
          }).join('') +
        '</tr>'
      );
    }).join('');

    var historyHtml = filteredHistory.length
      ? filteredHistory.map(function (al) {
          var org = Store.getTenant(al.tenantId);
          var statusChip = al.status === 'Open'
            ? '<span class="chip chip--terracotta">Open</span>'
            : (al.status === 'Acknowledged' ? '<span class="chip chip--lilac">Acknowledged</span>' : '<span class="chip chip--chartreuse">Resolved</span>');
          return (
            '<div class="alert-history-row">' +
              '<div class="stack-xs" style="gap:6px;min-width:0;">' +
                '<div style="font-weight:700;font-size:15px;">' + UI.esc(al.title) + '</div>' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<div class="body-sm">' + UI.esc(al.detail) + '</div>' +
                  '<div class="body-sm mono" style="font-size:11.5px;">' + UI.esc(org ? org.name : al.tenantId) + ' · ' + al.channelCount + ' channels notified · ' + UI.esc(UI.formatTimestamp(al.triggeredAt)) + '</div>' +
                '</div>' +
                '<div class="row-center" style="gap:8px;padding-top:2px;">' +
                  statusChip +
                  '<span class="chip">' + UI.esc(al.severity) + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="row-center" style="gap:6px;flex-wrap:nowrap;">' +
                (al.status === 'Open'
                  ? '<button type="button" class="pill-btn pill-btn--sm" data-alert-status="' + UI.esc(al.id) + '" data-next-status="Acknowledged">Acknowledge</button>'
                  : '') +
                (al.status !== 'Resolved'
                  ? '<button type="button" class="pill-btn pill-btn--sm" data-alert-status="' + UI.esc(al.id) + '" data-next-status="Resolved">Resolve</button>'
                  : '<span class="body-sm mono">Closed</span>') +
              '</div>' +
            '</div>'
          );
        }).join('')
      : '<div class="empty-state"><div class="title-md">No alerts in this status</div></div>';

    container.innerHTML =
      '<div class="view-stack">' +
        /* Consistent Header Card */
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Alerts &amp; Threshold Rules</h1>' +
              '<p class="body-muted measure">Define automated telemetry and security threshold rules, configure multi-channel routing policies, and triage active workspace incidents.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'Create Alert Rule', variant: 'chartreuse', iconName: 'plus', attrs: 'data-open-create-rule' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        /* 4-Column Uniform Dark Moss KPI Strip */
        '<section class="grid-4" aria-label="Alert metrics">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Active Rules</span>' +
            '<span class="metric-value">' + activeRulesCount + '<span style="font-size:20px;opacity:0.55;"> / ' + st.alertRules.length + '</span></span>' +
            '<span class="body-sm">Evaluating telemetry windows</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Open Incidents</span>' +
            '<span class="metric-value">' + openCount + '</span>' +
            '<span class="body-sm">' + (openCount > 0 ? 'Requires operator triage' : 'Zero active escalations') + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Acknowledged</span>' +
            '<span class="metric-value">' + ackCount + '</span>' +
            '<span class="body-sm">Assigned to on-call</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Resolved</span>' +
            '<span class="metric-value">' + resCount + '</span>' +
            '<span class="body-sm">Closed within SLA window</span>' +
          '</div>' +
        '</section>' +

        /* Equal-Height Split Row: Threshold Rules (Paper) + Channel Routing Matrix (Paper) */
        '<section class="split-2col">' +
          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:baseline;">' +
              '<h2 class="title-lg">Threshold Rules</h2>' +
              '<span class="body-sm">Use Test Trigger to emit a live alert &amp; top-bar notification</span>' +
            '</div>' +
            '<div class="stack-sm" style="flex:1 1 auto;">' + rulesHtml + '</div>' +
          '</div>' +

          '<div class="surface surface-paper stack-md">' +
            '<div class="stack-xs" style="gap:4px;">' +
              '<h2 class="title-lg">Channel Routing Matrix</h2>' +
              '<span class="body-sm">Control which destinations receive events by operational category</span>' +
            '</div>' +
            '<div class="table-wrap" style="flex:1 1 auto;">' +
              '<table class="data-table rbac-matrix-table">' +
                '<thead>' +
                  '<tr>' +
                    '<th>Event Category</th>' +
                    CHANNELS.map(function (c) { return '<th class="perm-col">' + c.label + '</th>'; }).join('') +
                  '</tr>' +
                '</thead>' +
                '<tbody>' + matrixRowsHtml + '</tbody>' +
              '</table>' +
            '</div>' +
            '<div class="callout-sand stack-xs" style="margin-top:auto;padding:18px 22px;">' +
              '<span style="font-weight:700;font-size:14px;color:var(--soil);">Escalation Guardrail</span>' +
              '<p class="body-sm" style="color:var(--soil-soft);">Critical security rules always emit an In-App notification badge and persist to the immutable Audit Log even when Chat or Email channels are muted.</p>' +
            '</div>' +
          '</div>' +
        '</section>' +

        /* Alert History Feed */
        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<h2 class="title-lg">Alert History</h2>' +
            '<div class="segmented">' +
              ['all', 'Open', 'Acknowledged', 'Resolved'].map(function (stOpt) {
                return '<button type="button" class="segmented__tab' + (viewState.historyStatus === stOpt ? ' is-active' : '') + '" data-al-filter="' + stOpt + '">' + (stOpt === 'all' ? 'All (' + st.alertHistory.length + ')' : stOpt) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="dense-list">' + historyHtml + '</div>' +
        '</section>' +
      '</div>';

    /* Bindings */
    var createBtn = container.querySelector('[data-open-create-rule]');
    if (createBtn) createBtn.addEventListener('click', openCreateRuleModal);

    container.querySelectorAll('[data-toggle-rule]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var r = Store.toggleAlertRule(btn.getAttribute('data-toggle-rule'));
        global.LoamApp.rerender();
        if (r) UI.toast((r.enabled ? 'Enabled ' : 'Paused ') + r.name, 'chartreuse');
      });
    });

    container.querySelectorAll('[data-test-rule]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var al = Store.triggerTestAlert(btn.getAttribute('data-test-rule'));
        global.LoamApp.rerender();
        if (al) UI.toast('Triggered test alert & dispatched top-bar notification', 'terracotta');
      });
    });

    container.querySelectorAll('[data-route-topic]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.toggleRoutingChannel(btn.getAttribute('data-route-topic'), btn.getAttribute('data-route-ch'));
        renderAlerts(container);
      });
    });

    container.querySelectorAll('[data-al-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.historyStatus = btn.getAttribute('data-al-filter');
        renderAlerts(container);
      });
    });

    container.querySelectorAll('[data-alert-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-alert-status');
        var nextStatus = btn.getAttribute('data-next-status');
        Store.updateAlertStatus(id, nextStatus);
        global.LoamApp.rerender();
        UI.toast('Marked alert as ' + nextStatus, 'chartreuse');
      });
    });
  }

  global.LOAM_VIEWS.alerts = renderAlerts;
})(window);
