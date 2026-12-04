/* ==========================================================================
   Loam — View 10: Integrations & Directory Sync (SCIM)
   Filterable B2B connector directory with slide-over configuration drawer
   and SCIM external identity group -> Loam RBAC role mapping matrix.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var viewState = {
    search: '',
    status: 'all',
    category: 'all'
  };

  function openIntegrationDrawer(integrationId) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var item = st.integrations.find(function (x) { return x.id === integrationId; });
    if (!item) return;

    var isConnected = item.status === 'Connected';
    var primaryKey = Object.keys(item.config || {}).find(function (k) {
      return k !== 'syncInterval' && k !== 'lastSync';
    }) || 'endpoint';
    var primaryLabelMap = {
      domain: 'Identity Provider Domain',
      channel: 'Target Chat Channel',
      site: 'Telemetry Endpoint Host',
      account: 'Billing Account ID',
      serviceKey: 'Incident Routing Key',
      warehouse: 'Data Warehouse Name',
      org: 'Repository Namespace'
    };
    var primaryLabel = primaryLabelMap[primaryKey] || 'Connection Target';

    var html =
      '<div class="row-center" style="gap:8px;">' +
        '<span class="chip ' + (isConnected ? 'chip--chartreuse' : 'chip--lilac') + '">' + UI.esc(item.status) + '</span>' +
        '<span class="chip">' + UI.esc(item.category) + '</span>' +
        '<span class="body-sm mono">Last sync: ' + UI.esc(item.config.lastSync || 'Never') + '</span>' +
      '</div>' +

      '<p class="body-muted">' + UI.esc(item.description) + '</p>' +

      '<form id="loam-int-config-form" class="stack-md" style="flex:1 1 auto;">' +
        '<div class="field-group">' +
          '<label for="int-primary-field" class="caps-label">' + UI.esc(primaryLabel) + '</label>' +
          '<input id="int-primary-field" class="pill-input mono" type="text" required placeholder="Enter ' + UI.esc(primaryLabel.toLowerCase()) + '" value="' + UI.esc(item.config[primaryKey] || '') + '" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="int-sync-interval" class="caps-label">Synchronization Cadence</label>' +
          '<select id="int-sync-interval" class="select-input">' +
            ['Real-time', '1 min', '15 min', '30 min', 'Hourly', 'Daily', 'On deploy'].map(function (iv) {
              return '<option value="' + iv + '"' + (item.config.syncInterval === iv ? ' selected' : '') + '>' + iv + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:16px;border-top:1px solid var(--hairline);">' +
          (isConnected
            ? '<button type="button" class="pill-btn pill-btn--danger" data-disconnect-int>Disconnect</button>'
            : '<button type="button" class="pill-btn" data-close-modal>Cancel</button>') +
          UI.splitCta({ label: isConnected ? 'Save & Resync' : 'Connect App', variant: 'chartreuse', iconName: 'check', type: 'submit' }) +
        '</div>' +
      '</form>';

    var drawer = UI.openDrawer(html, { title: item.name });
    if (!drawer) return;

    var form = drawer.querySelector('#loam-int-config-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var patch = { syncInterval: form.querySelector('#int-sync-interval').value };
        patch[primaryKey] = form.querySelector('#int-primary-field').value.trim();
        Store.updateIntegration(item.id, 'Connected', patch);
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast((isConnected ? 'Updated & synced ' : 'Connected ') + item.name, 'chartreuse');
      });
    }

    var disBtn = drawer.querySelector('[data-disconnect-int]');
    if (disBtn) {
      disBtn.addEventListener('click', function () {
        Store.updateIntegration(item.id, 'Available', {});
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast('Disconnected ' + item.name + ' (audit event recorded)', 'terracotta');
      });
    }
  }

  function openAddScimModal() {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();

    var html =
      '<form id="loam-scim-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="scim-provider" class="caps-label">Identity Provider</label>' +
          '<select id="scim-provider" class="select-input">' +
            '<option value="SAML & SCIM Identity Sync">SAML &amp; SCIM Identity Sync</option>' +
            '<option value="OIDC Directory Federation">OIDC Directory Federation</option>' +
            '<option value="Custom SCIM 2.0 Provider">Custom SCIM 2.0 Provider</option>' +
          '</select>' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="scim-group" class="caps-label">External Directory Group Slug</label>' +
          '<input id="scim-group" class="pill-input mono" type="text" required placeholder="e.g. idp:sre-oncall" />' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="scim-role" class="caps-label">Target RBAC Role</label>' +
            '<select id="scim-role" class="select-input">' +
              st.roles.map(function (r) {
                return '<option value="' + UI.esc(r.id) + '">' + UI.esc(r.name) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="scim-count" class="caps-label">Expected Members</label>' +
            '<input id="scim-count" class="pill-input mono" type="number" min="1" max="500" value="4" />' +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Create Mapping', variant: 'chartreuse', iconName: 'plus', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: 'Add SCIM Group Mapping' });
    if (!panel) return;

    var form = panel.querySelector('#loam-scim-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var grp = form.querySelector('#scim-group').value.trim();
        if (!grp) return;
        Store.addScimMapping({
          provider: form.querySelector('#scim-provider').value,
          externalGroup: grp,
          roleId: form.querySelector('#scim-role').value,
          syncedUsers: Number(form.querySelector('#scim-count').value) || 1
        });
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast('Added SCIM mapping for ' + grp, 'chartreuse');
      });
    }
  }

  function renderIntegrations(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();

    var connectedCount = st.integrations.filter(function (i) { return i.status === 'Connected'; }).length;
    var activeScim = st.scimMappings.filter(function (m) { return m.active; }).length;
    var totalMappedUsers = st.scimMappings.reduce(function (acc, m) { return acc + (m.active ? m.syncedUsers : 0); }, 0);

    var filtered = st.integrations.filter(function (item) {
      if (viewState.status !== 'all' && item.status !== viewState.status) return false;
      if (viewState.category !== 'all' && item.category !== viewState.category) return false;
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        if ((item.name + ' ' + item.category + ' ' + item.description).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var cardsHtml = filtered.length
      ? '<div class="grid-3">' +
          filtered.map(function (item) {
            var conn = item.status === 'Connected';
            return (
              '<div class="card-paper integration-card">' +
                '<div class="row-between" style="align-items:center;">' +
                  '<span class="chip">' + UI.esc(item.category) + '</span>' +
                  '<span class="chip ' + (conn ? 'chip--chartreuse' : 'chip--lilac') + '">' + UI.esc(item.status) + '</span>' +
                '</div>' +
                '<div class="stack-xs" style="gap:6px;">' +
                  '<div class="subhead-bold">' + UI.esc(item.name) + '</div>' +
                  '<p class="body-sm">' + UI.esc(item.description) + '</p>' +
                '</div>' +
                '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:14px;border-top:1px solid var(--border-subtle);">' +
                  '<span class="body-sm mono">' + (conn ? 'Synced ' + UI.esc(item.config.lastSync) : UI.esc(item.config.syncInterval)) + '</span>' +
                  '<button type="button" class="pill-btn pill-btn--sm" data-open-int="' + UI.esc(item.id) + '">' + (conn ? 'Configure' : 'Connect') + '</button>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>'
      : '<div class="surface surface-paper empty-state"><div class="title-md">No integrations match your filter</div></div>';

    var scimRowsHtml = st.scimMappings.map(function (m) {
      var role = Store.getRole(m.roleId);
      return (
        '<tr>' +
          '<td style="font-weight:600;">' + UI.esc(m.provider) + '</td>' +
          '<td class="mono" style="font-size:12.5px;color:var(--oxblood);font-weight:600;">' + UI.esc(m.externalGroup) + '</td>' +
          '<td><span class="chip chip--soil">' + UI.esc(role.name) + '</span></td>' +
          '<td class="is-right tabular" style="font-weight:600;">' + m.syncedUsers + ' seats</td>' +
          '<td>' +
            '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (m.active ? 'true' : 'false') + '" aria-label="Toggle SCIM rule ' + UI.esc(m.externalGroup) + '" data-toggle-scim="' + UI.esc(m.id) + '"></button>' +
          '</td>' +
          '<td class="is-right">' +
            '<button type="button" class="pill-btn pill-btn--sm" data-delete-scim="' + UI.esc(m.id) + '">Remove</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    container.innerHTML =
      '<div class="view-stack">' +
        /* Consistent Header Card */
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Integrations &amp; Directory Sync</h1>' +
              '<p class="body-muted measure">Connect identity providers, telemetry pipelines, and billing syncs, and map SCIM directory groups directly into workspace RBAC roles.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'Add SCIM Mapping', variant: 'chartreuse', iconName: 'plus', attrs: 'data-open-add-scim' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        /* 4-Column Uniform Dark Moss KPI Strip */
        '<section class="grid-4" aria-label="Integration KPIs">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Connected Apps</span>' +
            '<span class="metric-value">' + connectedCount + '<span style="font-size:20px;opacity:0.55;"> / ' + st.integrations.length + '</span></span>' +
            '<span class="body-sm">Active workspace connectors</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Active SCIM Rules</span>' +
            '<span class="metric-value">' + activeScim + '</span>' +
            '<span class="body-sm">' + st.scimMappings.length + ' directory group mappings</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Synced Identities</span>' +
            '<span class="metric-value">' + totalMappedUsers + '</span>' +
            '<span class="body-sm">Provisioned via SCIM 2.0</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Directory Sync</span>' +
            '<span class="metric-value" style="font-size:clamp(24px,2vw,32px);">Healthy</span>' +
            '<span class="body-sm mono">SAML/SCIM · 15m interval</span>' +
          '</div>' +
        '</section>' +

        /* Filter Bar */
        '<section class="toolbar-row">' +
          '<div class="toolbar-filters">' +
            '<div class="search-box" style="max-width:280px;">' +
              '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
              '<input id="int-search" class="pill-input" type="search" placeholder="Search connectors..." value="' + UI.esc(viewState.search) + '" />' +
            '</div>' +
            '<select id="int-cat" class="select-input" style="width:auto;min-width:170px;">' +
              '<option value="all"' + (viewState.category === 'all' ? ' selected' : '') + '>All Categories</option>' +
              ['Identity & SSO', 'Alerting', 'Observability', 'Billing & Data'].map(function (c) {
                return '<option value="' + c + '"' + (viewState.category === c ? ' selected' : '') + '>' + c + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="segmented">' +
            ['all', 'Connected', 'Available'].map(function (s) {
              return '<button type="button" class="segmented__tab' + (viewState.status === s ? ' is-active' : '') + '" data-int-status="' + s + '">' + (s === 'all' ? 'All' : s) + '</button>';
            }).join('') +
          '</div>' +
        '</section>' +

        /* Connector Card Grid */
        cardsHtml +

        /* SCIM Group -> RBAC Role Mapping Table (Paper Surface) */
        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<div class="stack-xs" style="gap:2px;">' +
              '<h2 class="title-lg">SCIM Directory Group → RBAC Mapping</h2>' +
              '<span class="body-sm">External IdP group memberships automatically assign or revoke workspace seats on sync</span>' +
            '</div>' +
            '<button type="button" class="pill-btn pill-btn--sm" data-open-add-scim>' + UI.icon('plus', 13) + '<span>New Mapping</span></button>' +
          '</div>' +
          '<div class="table-wrap">' +
            '<table class="data-table">' +
              '<thead>' +
                '<tr>' +
                  '<th>Provider</th>' +
                  '<th>External Directory Group</th>' +
                  '<th>Mapped Role</th>' +
                  '<th class="is-right">Synced Seats</th>' +
                  '<th>Sync Active</th>' +
                  '<th class="is-right">Actions</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' + scimRowsHtml + '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>' +
      '</div>';

    /* Bindings */
    container.querySelectorAll('[data-open-int]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openIntegrationDrawer(btn.getAttribute('data-open-int'));
      });
    });

    container.querySelectorAll('[data-open-add-scim]').forEach(function (btn) {
      btn.addEventListener('click', openAddScimModal);
    });

    var searchEl = container.querySelector('#int-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        viewState.search = searchEl.value;
        renderIntegrations(container);
        var next = container.querySelector('#int-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    var catEl = container.querySelector('#int-cat');
    if (catEl) {
      catEl.addEventListener('change', function () {
        viewState.category = catEl.value;
        renderIntegrations(container);
      });
    }

    container.querySelectorAll('[data-int-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.status = btn.getAttribute('data-int-status');
        renderIntegrations(container);
      });
    });

    container.querySelectorAll('[data-toggle-scim]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = Store.toggleScimMapping(btn.getAttribute('data-toggle-scim'));
        renderIntegrations(container);
        if (m) UI.toast((m.active ? 'Activated ' : 'Paused ') + 'SCIM rule ' + m.externalGroup, 'paper');
      });
    });

    container.querySelectorAll('[data-delete-scim]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.deleteScimMapping(btn.getAttribute('data-delete-scim'));
        renderIntegrations(container);
        UI.toast('Removed SCIM directory mapping', 'terracotta');
      });
    });
  }

  global.LOAM_VIEWS.integrations = renderIntegrations;
})(window);
