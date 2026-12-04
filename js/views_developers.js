/* ==========================================================================
   Loam — View 9: API Keys & Webhooks
   Scoped API key lifecycle with one-time secret reveal, signed webhook
   endpoint registry, HMAC secret rotation, test pings, and delivery logs
   with JSON payload inspector and one-click replay.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var AVAILABLE_TOPICS = [
    'rbac.permission.update',
    'flag.env.toggle',
    'flag.rollout.update',
    'tenant.impersonation.start',
    'quota.threshold.85',
    'billing.plan.change'
  ];

  var viewState = {
    tab: 'keys',       /* 'keys' | 'webhooks' | 'deliveries' */
    scope: 'all',      /* 'all' | 'active' */
    search: '',
    deliveryFilter: 'all' /* 'all' | '2xx' | 'failed' */
  };

  function openOneTimeSecretModal(title, secretValue, subtitle) {
    var UI = global.LoamUI;
    var html =
      '<div class="stack-md">' +
        '<div class="field-error-banner" style="background:rgba(212,224,125,0.16);border-color:var(--chartreuse);color:var(--chartreuse);">' +
          UI.icon('key', 16) +
          '<span>Copy this secret now. For your security, it will never be displayed in plaintext again.</span>' +
        '</div>' +
        '<div class="stack-xs">' +
          '<span class="caps-label">' + UI.esc(subtitle || 'Generated Secret Token') + '</span>' +
          '<div class="diff-block" style="font-size:14px;color:var(--chartreuse);word-break:break-all;">' + UI.esc(secretValue) + '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;">' +
          '<button type="button" class="pill-btn" data-copy-secret>' + UI.icon('copy', 14) + '<span>Copy Secret</span></button>' +
          UI.splitCta({ label: 'Done', variant: 'chartreuse', iconName: 'check', attrs: 'data-close-modal' }) +
        '</div>' +
      '</div>';

    var panel = UI.openModal(html, { title: title });
    if (!panel) return;
    var copyBtn = panel.querySelector('[data-copy-secret]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        UI.copyText(secretValue, 'Copied secret to clipboard');
      });
    }
  }

  function openCreateKeyModal() {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var st = Store.getState();
    var selectedScopes = { read: true, write: true, webhooks: false, admin: false };

    function renderForm() {
      var html =
        '<form id="loam-create-key-form" class="stack-md">' +
          '<div class="field-group">' +
            '<label for="ak-name" class="caps-label">Key Label</label>' +
            '<input id="ak-name" class="pill-input" type="text" required placeholder="e.g. Production Audit Exporter" />' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field-group">' +
              '<label for="ak-env" class="caps-label">Target Environment</label>' +
              '<select id="ak-env" class="select-input">' +
                ['prod', 'staging', 'dev'].map(function (env) {
                  return '<option value="' + env + '"' + (st.activeEnv === env ? ' selected' : '') + '>' + env.toUpperCase() + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div class="field-group">' +
              '<label for="ak-exp" class="caps-label">Expiration Date</label>' +
              '<input id="ak-exp" class="pill-input mono" type="date" value="2027-11-29" />' +
            '</div>' +
          '</div>' +
          '<div class="stack-xs">' +
            '<span class="caps-label">Permission Scopes</span>' +
            '<div class="row-center" style="gap:8px;">' +
              ['read', 'write', 'webhooks', 'admin'].map(function (sc) {
                var on = !!selectedScopes[sc];
                return '<button type="button" class="pill-btn pill-btn--sm' + (on ? ' is-active' : '') + '" data-toggle-scope="' + sc + '">' + sc.toUpperCase() + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="row-between" style="align-items:center;padding-top:6px;">' +
            '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
            UI.splitCta({ label: 'Generate Key', variant: 'chartreuse', iconName: 'key', type: 'submit' }) +
          '</div>' +
        '</form>';

      var panel = UI.openModal(html, { title: 'Create Scoped API Key' });
      if (!panel) return;

      panel.querySelectorAll('[data-toggle-scope]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var sc = btn.getAttribute('data-toggle-scope');
          selectedScopes[sc] = !selectedScopes[sc];
          btn.classList.toggle('is-active', selectedScopes[sc]);
        });
      });

      var form = panel.querySelector('#loam-create-key-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var name = form.querySelector('#ak-name').value.trim();
          if (!name) return;
          var scopes = Object.keys(selectedScopes).filter(function (k) { return selectedScopes[k]; });
          if (!scopes.length) scopes = ['read'];
          var res = Store.createApiKey({
            name: name,
            env: form.querySelector('#ak-env').value,
            expiresAt: form.querySelector('#ak-exp').value,
            scopes: scopes
          });
          global.LoamApp.rerender();
          openOneTimeSecretModal('API Key Created', res.rawSecret, 'Bearer Token · ' + res.key.name);
        });
      }
    }

    renderForm();
  }

  function openCreateWebhookModal() {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var chosen = { 'rbac.permission.update': true, 'flag.env.toggle': true };

    var html =
      '<form id="loam-create-wh-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="wh-url" class="caps-label">Endpoint HTTPS URL</label>' +
          '<input id="wh-url" class="pill-input mono" type="url" required placeholder="https://hooks.comunelloqatar.com/events" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="wh-desc" class="caps-label">Description</label>' +
          '<input id="wh-desc" class="pill-input" type="text" placeholder="Security & flag change collector" />' +
        '</div>' +
        '<div class="stack-xs">' +
          '<span class="caps-label">Subscribed Event Topics</span>' +
          '<div class="row-center" style="gap:8px;">' +
            AVAILABLE_TOPICS.map(function (t) {
              return '<button type="button" class="pill-btn pill-btn--sm' + (chosen[t] ? ' is-active' : '') + '" data-wh-topic="' + t + '">' + t + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Register Endpoint', variant: 'chartreuse', iconName: 'plus', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: 'Register Webhook Endpoint' });
    if (!panel) return;

    panel.querySelectorAll('[data-wh-topic]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-wh-topic');
        chosen[t] = !chosen[t];
        btn.classList.toggle('is-active', chosen[t]);
      });
    });

    var form = panel.querySelector('#loam-create-wh-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var url = form.querySelector('#wh-url').value.trim();
        if (!url) return;
        var events = Object.keys(chosen).filter(function (k) { return chosen[k]; });
        var res = Store.createWebhook({
          url: url,
          description: form.querySelector('#wh-desc').value.trim(),
          events: events.length ? events : ['rbac.permission.update']
        });
        viewState.tab = 'webhooks';
        global.LoamApp.rerender();
        openOneTimeSecretModal('Webhook Signing Secret', res.rawSecret, 'HMAC-SHA256 Secret · ' + res.webhook.url);
      });
    }
  }

  function openDeliveryDrawer(deliveryId) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var del = st.webhookDeliveries.find(function (d) { return d.id === deliveryId; });
    if (!del) return;
    var wh = st.webhooks.find(function (w) { return w.id === del.webhookId; });
    var ok = del.statusCode >= 200 && del.statusCode < 300;
    var payloadStr = JSON.stringify(del.payload, null, 2);

    var html =
      '<div class="row-center" style="gap:8px;">' +
        '<span class="chip ' + (ok ? 'chip--chartreuse' : 'chip--terracotta') + '">HTTP ' + del.statusCode + '</span>' +
        '<span class="chip">' + del.latencyMs + ' ms</span>' +
        '<span class="chip">' + UI.esc(del.event) + '</span>' +
      '</div>' +

      '<div class="card-soil stack-xs" style="border:1px solid var(--hairline);">' +
        '<span class="caps-label">Destination Endpoint</span>' +
        '<span class="mono" style="font-size:13px;word-break:break-all;">' + UI.esc(wh ? wh.url : del.webhookId) + '</span>' +
        '<span class="body-sm mono">Emitted ' + UI.esc(UI.formatTimestamp(del.timestamp)) + '</span>' +
      '</div>' +

      '<div class="stack-xs">' +
        '<div class="row-between" style="align-items:center;">' +
          '<span class="caps-label">Request JSON Payload</span>' +
          '<button type="button" class="pill-btn pill-btn--sm" data-copy-payload>' + UI.icon('copy', 12) + '<span>Copy</span></button>' +
        '</div>' +
        '<pre class="diff-block" style="margin:0;">' + UI.esc(payloadStr) + '</pre>' +
      '</div>' +

      '<div class="stack-xs">' +
        '<span class="caps-label">Receiver Response Body</span>' +
        '<pre class="diff-block" style="margin:0;color:' + (ok ? 'var(--chartreuse)' : 'var(--terracotta)') + ';">' + UI.esc(del.responseBody || '') + '</pre>' +
      '</div>' +

      '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:16px;border-top:1px solid var(--hairline);">' +
        '<button type="button" class="pill-btn" data-close-modal>Close</button>' +
        UI.splitCta({ label: 'Replay Delivery', variant: 'chartreuse', iconName: 'refresh', attrs: 'data-drawer-replay' }) +
      '</div>';

    var drawer = UI.openDrawer(html, { title: 'Delivery · ' + del.id });
    if (!drawer) return;

    var copyBtn = drawer.querySelector('[data-copy-payload]');
    if (copyBtn) copyBtn.addEventListener('click', function () { UI.copyText(payloadStr, 'Copied webhook JSON payload'); });

    var repBtn = drawer.querySelector('[data-drawer-replay]');
    if (repBtn) {
      repBtn.addEventListener('click', function () {
        var replayed = Store.replayWebhookDelivery(del.id);
        UI.closeModal();
        global.LoamApp.rerender();
        if (replayed) UI.toast('Replayed ' + del.id + ' → HTTP 200 (' + replayed.latencyMs + 'ms)', 'chartreuse');
      });
    }
  }

  function renderDevelopers(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();

    var scopedKeys = st.apiKeys.filter(function (k) {
      if (viewState.scope === 'active' && k.tenantId !== tenant.id) return false;
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        if ((k.name + ' ' + k.prefix + ' ' + k.scopes.join(' ')).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var scopedWebhooks = st.webhooks.filter(function (w) {
      if (viewState.scope === 'active' && w.tenantId !== tenant.id) return false;
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        if ((w.url + ' ' + w.description + ' ' + w.events.join(' ')).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var scopedDeliveries = st.webhookDeliveries.filter(function (d) {
      if (viewState.scope === 'active' && d.tenantId !== tenant.id) return false;
      if (viewState.deliveryFilter === '2xx' && (d.statusCode < 200 || d.statusCode >= 300)) return false;
      if (viewState.deliveryFilter === 'failed' && d.statusCode >= 200 && d.statusCode < 300) return false;
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        if ((d.id + ' ' + d.event + ' ' + d.statusCode).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var activeKeysCount = st.apiKeys.filter(function (k) { return k.status === 'Active'; }).length;
    var activeWhCount = st.webhooks.filter(function (w) { return w.status === 'Active'; }).length;
    var failedDelCount = st.webhookDeliveries.filter(function (d) { return d.statusCode >= 400; }).length;
    var okDelCount = st.webhookDeliveries.length - failedDelCount;
    var deliveryRate = st.webhookDeliveries.length ? ((okDelCount / st.webhookDeliveries.length) * 100).toFixed(1) : '100.0';

    var tabBodyHtml = '';

    if (viewState.tab === 'keys') {
      tabBodyHtml = scopedKeys.length
        ? '<div class="table-wrap">' +
            '<table class="data-table">' +
              '<thead>' +
                '<tr>' +
                  '<th>Key Label</th>' +
                  '<th>Token Prefix</th>' +
                  '<th>Env</th>' +
                  '<th>Scopes</th>' +
                  '<th>Last Used</th>' +
                  '<th>Status</th>' +
                  '<th class="is-right">Actions</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' +
                scopedKeys.map(function (k) {
                  var org = Store.getTenant(k.tenantId);
                  return (
                    '<tr>' +
                      '<td>' +
                        '<div class="stack-xs" style="gap:2px;">' +
                          '<span style="font-weight:700;">' + UI.esc(k.name) + '</span>' +
                          '<span class="body-sm">' + UI.esc(org ? org.name : k.tenantId) + ' · Expires ' + UI.esc(k.expiresAt) + '</span>' +
                        '</div>' +
                      '</td>' +
                      '<td class="mono" style="font-size:12.5px;">' + UI.esc(k.prefix) + '</td>' +
                      '<td><span class="chip">' + UI.esc(k.env) + '</span></td>' +
                      '<td><div class="row-center" style="gap:5px;">' + k.scopes.map(function (sc) { return '<span class="chip">' + UI.esc(sc) + '</span>'; }).join('') + '</div></td>' +
                      '<td class="mono body-sm">' + UI.esc(k.lastUsed) + '</td>' +
                      '<td><span class="chip ' + (k.status === 'Active' ? 'chip--chartreuse' : 'chip--terracotta') + '">' + UI.esc(k.status) + '</span></td>' +
                      '<td class="is-right">' +
                        (k.status === 'Active'
                          ? '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-revoke-key="' + UI.esc(k.id) + '">Revoke</button>'
                          : '<span class="body-sm">Revoked</span>') +
                      '</td>' +
                    '</tr>'
                  );
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>'
        : '<div class="empty-state"><div class="title-md">No API keys found</div><p class="body-muted">Issue a scoped bearer key to authenticate external services.</p></div>';
    } else if (viewState.tab === 'webhooks') {
      tabBodyHtml = scopedWebhooks.length
        ? '<div class="stack-sm">' +
            scopedWebhooks.map(function (wh) {
              var org = Store.getTenant(wh.tenantId);
              var isOn = wh.status === 'Active';
              return (
                '<div class="card-soil stack-sm" style="border:1px solid var(--border-subtle);">' +
                  '<div class="row-between" style="align-items:flex-start;">' +
                    '<div class="stack-xs" style="gap:4px;min-width:0;">' +
                      '<div class="row-center" style="gap:8px;">' +
                        '<span class="mono" style="font-weight:600;font-size:14px;color:var(--soil);word-break:break-all;">' + UI.esc(wh.url) + '</span>' +
                        '<span class="chip ' + (isOn ? 'chip--chartreuse' : 'chip--terracotta') + '">' + UI.esc(wh.status) + '</span>' +
                      '</div>' +
                      '<span class="body-sm">' + UI.esc(wh.description) + ' · ' + UI.esc(org ? org.name : wh.tenantId) + ' · Secret <span class="mono">' + UI.esc(wh.secretPrefix) + '</span></span>' +
                    '</div>' +
                    '<div class="row-center" style="gap:10px;flex-shrink:0;">' +
                      '<span class="mono body-sm" style="color:var(--oxblood);font-weight:600;">' + wh.successRate.toFixed(1) + '% 2xx</span>' +
                      '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (isOn ? 'true' : 'false') + '" aria-label="Toggle webhook ' + UI.esc(wh.url) + '" data-toggle-wh="' + UI.esc(wh.id) + '"></button>' +
                    '</div>' +
                  '</div>' +
                  '<div class="row-between" style="align-items:center;padding-top:10px;border-top:1px solid var(--border-subtle);">' +
                    '<div class="row-center" style="gap:6px;">' +
                      wh.events.map(function (ev) { return '<span class="chip">' + UI.esc(ev) + '</span>'; }).join('') +
                    '</div>' +
                    '<div class="row-center" style="gap:8px;">' +
                      '<button type="button" class="pill-btn pill-btn--sm" data-test-wh="' + UI.esc(wh.id) + '">Send Test Event</button>' +
                      '<button type="button" class="pill-btn pill-btn--sm" data-rotate-wh="' + UI.esc(wh.id) + '">Rotate Secret</button>' +
                    '</div>' +
                  '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>'
        : '<div class="empty-state"><div class="title-md">No webhook endpoints registered</div><p class="body-muted">Add an HTTPS receiver to stream signed audit, RBAC, and flag events.</p></div>';
    } else {
      tabBodyHtml =
        '<div class="row-between" style="align-items:center;">' +
          '<span class="body-sm">Click any delivery row to inspect the JSON request payload and receiver response body.</span>' +
          '<div class="segmented">' +
            ['all', '2xx', 'failed'].map(function (f) {
              var lbl = f === 'all' ? 'All' : (f === '2xx' ? '2xx OK' : 'Failed');
              return '<button type="button" class="segmented__tab' + (viewState.deliveryFilter === f ? ' is-active' : '') + '" data-del-filter="' + f + '">' + lbl + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        (scopedDeliveries.length
          ? '<div class="table-wrap">' +
              '<table class="data-table">' +
                '<thead>' +
                  '<tr>' +
                    '<th>Delivery ID</th>' +
                    '<th>Event Topic</th>' +
                    '<th>Endpoint</th>' +
                    '<th>Status</th>' +
                    '<th class="is-right">Latency</th>' +
                    '<th>Timestamp</th>' +
                    '<th class="is-right">Actions</th>' +
                  '</tr>' +
                '</thead>' +
                '<tbody>' +
                  scopedDeliveries.map(function (d) {
                    var wh = st.webhooks.find(function (w) { return w.id === d.webhookId; });
                    var ok = d.statusCode >= 200 && d.statusCode < 300;
                    return (
                      '<tr class="is-clickable" data-open-delivery="' + UI.esc(d.id) + '">' +
                        '<td class="mono" style="font-size:12.5px;font-weight:600;">' + UI.esc(d.id) + '</td>' +
                        '<td class="mono" style="font-size:12.5px;color:var(--oxblood);font-weight:600;">' + UI.esc(d.event) + '</td>' +
                        '<td class="mono body-sm" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + UI.esc(wh ? wh.url : d.webhookId) + '</td>' +
                        '<td><span class="chip ' + (ok ? 'chip--chartreuse' : 'chip--terracotta') + '">HTTP ' + d.statusCode + '</span></td>' +
                        '<td class="is-right mono body-sm">' + d.latencyMs + ' ms</td>' +
                        '<td class="mono body-sm" style="white-space:nowrap;">' + UI.esc(UI.formatTimestamp(d.timestamp).slice(5, 19)) + '</td>' +
                        '<td class="is-right">' +
                          '<div class="row-center" style="justify-content:flex-end;gap:6px;flex-wrap:nowrap;">' +
                            '<button type="button" class="pill-btn pill-btn--sm" data-open-delivery="' + UI.esc(d.id) + '">Inspect</button>' +
                            '<button type="button" class="pill-btn pill-btn--sm" data-replay-delivery="' + UI.esc(d.id) + '">Replay</button>' +
                          '</div>' +
                        '</td>' +
                      '</tr>'
                    );
                  }).join('') +
                '</tbody>' +
              '</table>' +
            '</div>'
          : '<div class="empty-state"><div class="title-md">No delivery records match</div></div>');
    }

    container.innerHTML =
      '<div class="view-stack">' +
        /* Consistent Header Card */
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">API Keys &amp; Webhooks</h1>' +
              '<p class="body-muted measure">Provision scoped API bearer keys with one-time secret reveal, manage HMAC-signed webhook endpoints, and replay failed event deliveries.</p>' +
            '</div>' +
            '<div class="row-center">' +
              '<button type="button" class="pill-btn" data-open-add-wh>' + UI.icon('plus', 14) + '<span>Add Webhook</span></button>' +
              UI.splitCta({ label: 'Create API Key', variant: 'chartreuse', iconName: 'key', attrs: 'data-open-create-key' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        /* 4-Column Uniform Dark Moss KPI Strip */
        '<section class="grid-4" aria-label="Developer platform KPIs">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Active API Keys</span>' +
            '<span class="metric-value">' + activeKeysCount + '</span>' +
            '<span class="body-sm">' + st.apiKeys.length + ' total issued across workspaces</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Webhook Endpoints</span>' +
            '<span class="metric-value">' + activeWhCount + '<span style="font-size:20px;opacity:0.55;"> / ' + st.webhooks.length + '</span></span>' +
            '<span class="body-sm">HMAC-SHA256 payload signing</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">24h Delivery Rate</span>' +
            '<span class="metric-value">' + deliveryRate + '%</span>' +
            '<span class="body-sm tabular">' + okDelCount + ' succeeded · ' + st.webhookDeliveries.length + ' logged</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Failed Deliveries</span>' +
            '<span class="metric-value">' + failedDelCount + '</span>' +
            '<span class="body-sm">' + (failedDelCount > 0 ? 'Eligible for one-click replay' : 'Zero pending retries') + '</span>' +
          '</div>' +
        '</section>' +

        /* Tabbed Developer Workspace */
        '<section class="surface surface-paper stack-md">' +
          '<div class="toolbar-row">' +
            '<div class="segmented" role="tablist">' +
              '<button type="button" class="segmented__tab' + (viewState.tab === 'keys' ? ' is-active' : '') + '" data-dev-tab="keys">API Keys (' + scopedKeys.length + ')</button>' +
              '<button type="button" class="segmented__tab' + (viewState.tab === 'webhooks' ? ' is-active' : '') + '" data-dev-tab="webhooks">Webhooks (' + scopedWebhooks.length + ')</button>' +
              '<button type="button" class="segmented__tab' + (viewState.tab === 'deliveries' ? ' is-active' : '') + '" data-dev-tab="deliveries">Delivery Logs (' + scopedDeliveries.length + ')</button>' +
            '</div>' +
            '<div class="row-center" style="gap:10px;">' +
              '<div class="search-box" style="max-width:230px;">' +
                '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
                '<input id="dev-search" class="pill-input" type="search" placeholder="Filter keys, URLs..." value="' + UI.esc(viewState.search) + '" />' +
              '</div>' +
              '<div class="segmented">' +
                '<button type="button" class="segmented__tab' + (viewState.scope === 'all' ? ' is-active' : '') + '" data-dev-scope="all">All Orgs</button>' +
                '<button type="button" class="segmented__tab' + (viewState.scope === 'active' ? ' is-active' : '') + '" data-dev-scope="active">' + UI.esc(tenant.name) + '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +

          tabBodyHtml +
        '</section>' +
      '</div>';

    /* Bindings */
    var createKeyBtn = container.querySelector('[data-open-create-key]');
    if (createKeyBtn) createKeyBtn.addEventListener('click', openCreateKeyModal);

    var addWhBtn = container.querySelector('[data-open-add-wh]');
    if (addWhBtn) addWhBtn.addEventListener('click', openCreateWebhookModal);

    container.querySelectorAll('[data-dev-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.tab = btn.getAttribute('data-dev-tab');
        renderDevelopers(container);
      });
    });

    container.querySelectorAll('[data-dev-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.scope = btn.getAttribute('data-dev-scope');
        renderDevelopers(container);
      });
    });

    container.querySelectorAll('[data-del-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.deliveryFilter = btn.getAttribute('data-del-filter');
        renderDevelopers(container);
      });
    });

    var searchEl = container.querySelector('#dev-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        viewState.search = searchEl.value;
        renderDevelopers(container);
        var next = container.querySelector('#dev-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    container.querySelectorAll('[data-revoke-key]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-revoke-key');
        var k = st.apiKeys.find(function (x) { return x.id === id; });
        if (!k) return;
        UI.openConfirmModal({
          title: 'Revoke API Key',
          resourceName: k.name,
          description: 'Type the key label below to permanently revoke bearer token ' + k.prefix + '. Active integrations using this key will immediately receive HTTP 401.',
          confirmLabel: 'Revoke Key',
          variant: 'terracotta',
          onConfirm: function () {
            Store.revokeApiKey(k.id);
            global.LoamApp.rerender();
            UI.toast('Revoked API key "' + k.name + '"', 'terracotta');
          }
        });
      });
    });

    container.querySelectorAll('[data-toggle-wh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var wh = Store.toggleWebhook(btn.getAttribute('data-toggle-wh'));
        global.LoamApp.rerender();
        if (wh) UI.toast((wh.status === 'Active' ? 'Resumed ' : 'Paused ') + wh.url, 'chartreuse');
      });
    });

    container.querySelectorAll('[data-test-wh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var del = Store.sendTestWebhook(btn.getAttribute('data-test-wh'));
        viewState.tab = 'deliveries';
        global.LoamApp.rerender();
        if (del) UI.toast('Sent test event (' + del.event + ') → HTTP 200 in ' + del.latencyMs + 'ms', 'chartreuse');
      });
    });

    container.querySelectorAll('[data-rotate-wh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var res = Store.rotateWebhookSecret(btn.getAttribute('data-rotate-wh'));
        global.LoamApp.rerender();
        if (res) openOneTimeSecretModal('Rotated Webhook Secret', res.rawSecret, 'New HMAC-SHA256 Secret · ' + res.webhook.url);
      });
    });

    container.querySelectorAll('[data-open-delivery]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        openDeliveryDrawer(el.getAttribute('data-open-delivery'));
      });
    });

    container.querySelectorAll('[data-replay-delivery]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var replayed = Store.replayWebhookDelivery(btn.getAttribute('data-replay-delivery'));
        global.LoamApp.rerender();
        if (replayed) UI.toast('Replayed webhook delivery → HTTP 200 (' + replayed.latencyMs + 'ms)', 'chartreuse');
      });
    });
  }

  global.LOAM_VIEWS.developers = renderDevelopers;
})(window);
