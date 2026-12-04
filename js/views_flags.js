/* ==========================================================================
   Loam — View 4: Feature Flags & Environments
   Dev / Staging / Prod toggle matrix, percentage rollout sliders (with 25%
   quick rollout), tenant override rules, and instant audit-log recording.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var viewState = {
    search: '',
    filter: 'all',
    expandedFlagId: null
  };

  function resolveEffectiveState(flag, tenantId, env) {
    var ov = flag.overrides && flag.overrides[tenantId];
    if (ov === 'force_on') return { active: true, source: 'Tenant Override (Force ON)' };
    if (ov === 'force_off') return { active: false, source: 'Tenant Override (Force OFF)' };
    var envOn = !!flag.environments[env];
    if (!envOn) return { active: false, source: env.toUpperCase() + ' Disabled' };
    if (flag.rolloutPercent === 100) return { active: true, source: '100% Rollout' };
    if (flag.rolloutPercent === 0) return { active: false, source: '0% Rollout' };
    return { active: true, source: flag.rolloutPercent + '% Cohort' };
  }

  function openCreateFlagModal() {
    var Store = global.LoamStore;
    var UI = global.LoamUI;

    var html =
      '<form id="loam-flag-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="flag-name" class="caps-label">Flag Display Name</label>' +
          '<input id="flag-name" class="pill-input" type="text" required placeholder="e.g. Granular Webhook Retries" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="flag-key" class="caps-label">Flag Key (snake_case)</label>' +
          '<input id="flag-key" class="pill-input mono" type="text" required placeholder="granular_webhook_retries" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="flag-desc" class="caps-label">Description</label>' +
          '<textarea id="flag-desc" class="area-input" placeholder="Describe blast radius and tenant rollout criteria..."></textarea>' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="flag-rollout" class="caps-label">Initial Rollout Percentage</label>' +
          '<input id="flag-rollout" class="pill-input tabular" type="number" min="0" max="100" value="25" />' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Create Feature Flag', variant: 'chartreuse', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, {
      title: 'Create Feature Flag',
      meta: 'Progressive Delivery · Audit Logged'
    });
    if (!panel) return;

    var nameInput = panel.querySelector('#flag-name');
    var keyInput = panel.querySelector('#flag-key');
    nameInput.addEventListener('input', function () {
      if (!keyInput.dataset.touched) {
        keyInput.value = nameInput.value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      }
    });
    keyInput.addEventListener('input', function () {
      keyInput.dataset.touched = '1';
    });

    panel.querySelector('#loam-flag-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = nameInput.value.trim();
      var key = keyInput.value.trim();
      if (!name || !key) return;
      var created = Store.createFlag({
        name: name,
        key: key,
        description: panel.querySelector('#flag-desc').value.trim(),
        rolloutPercent: panel.querySelector('#flag-rollout').value,
        staging: true,
        prod: false
      });
      UI.closeModal();
      global.LoamApp.rerender();
      UI.toast('Created flag "' + created.key + '" (recorded in Audit Log)', 'chartreuse');
    });
  }

  function renderFlags(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();
    var activeEnv = st.activeEnv || 'prod';

    var prodOn = st.featureFlags.filter(function (f) { return f.environments.prod; }).length;
    var parityDrifts = st.featureFlags.filter(function (f) { return f.environments.prod && !f.environments.staging; }).length;
    var totalOverrides = st.featureFlags.reduce(function (acc, f) {
      return acc + Object.keys(f.overrides || {}).length;
    }, 0);

    var filtered = st.featureFlags.filter(function (f) {
      if (viewState.filter === 'prod_on' && !f.environments.prod) return false;
      if (viewState.filter === 'overridden' && !Object.keys(f.overrides || {}).length) return false;
      if (viewState.filter === 'drift' && !(f.environments.prod && !f.environments.staging)) return false;
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        if ((f.name + ' ' + f.key + ' ' + f.description + ' ' + f.owner).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var cardsHtml = filtered.length
      ? filtered.map(function (flag) {
          var eff = resolveEffectiveState(flag, tenant.id, activeEnv);
          var hasDrift = flag.environments.prod && !flag.environments.staging;
          var overrideEntries = Object.keys(flag.overrides || {});
          var isExpanded = viewState.expandedFlagId === flag.id;

          var overrideBadges = overrideEntries.length
            ? overrideEntries.map(function (tid) {
                var t = Store.getTenant(tid);
                var rule = flag.overrides[tid];
                return (
                  '<span class="chip ' + (rule === 'force_on' ? 'chip--chartreuse' : 'chip--terracotta') + '">' +
                    UI.esc(t ? t.name : tid) + ': ' + (rule === 'force_on' ? 'ON' : 'OFF') +
                  '</span>'
                );
              }).join('')
            : '<span class="body-sm">No tenant overrides</span>';

          var overrideEditorHtml = isExpanded
            ? '<div class="card-soil stack-sm" style="margin-top:8px;">' +
                '<div class="row-between" style="align-items:center;">' +
                  '<span class="caps-label">Tenant Override Rules — ' + UI.esc(flag.key) + '</span>' +
                  '<span class="body-sm">Overrides supersede percentage rollouts and environment defaults</span>' +
                '</div>' +
                '<div class="grid-2" style="gap:12px;">' +
                  st.tenants.map(function (t) {
                    var curRule = (flag.overrides && flag.overrides[t.id]) || 'inherit';
                    return (
                      '<div class="row-between" style="align-items:center;padding:10px 14px;border-radius:16px;border:1px solid var(--border-subtle);">' +
                        '<div class="stack-xs" style="gap:1px;">' +
                          '<span style="font-weight:700;font-size:14px;">' + UI.esc(t.name) + '</span>' +
                          '<span class="body-sm">' + UI.esc(t.plan) + '</span>' +
                        '</div>' +
                        '<select class="select-input select-input--sm" style="width:auto;min-width:148px;font-size:12px;" data-override-flag="' + UI.esc(flag.id) + '" data-override-tenant="' + UI.esc(t.id) + '">' +
                          '<option value="inherit"' + (curRule === 'inherit' ? ' selected' : '') + '>Inherit (' + flag.rolloutPercent + '%)</option>' +
                          '<option value="force_on"' + (curRule === 'force_on' ? ' selected' : '') + '>Force ON</option>' +
                          '<option value="force_off"' + (curRule === 'force_off' ? ' selected' : '') + '>Force OFF</option>' +
                        '</select>' +
                      '</div>'
                    );
                  }).join('') +
                '</div>' +
              '</div>'
            : '';

          var envTogglesHtml = [
            { key: 'dev', label: 'Dev' },
            { key: 'staging', label: 'Staging' },
            { key: 'prod', label: 'Prod' }
          ].map(function (envSpec) {
            var isOn = !!(flag.environments && flag.environments[envSpec.key]);
            var toggleClass = envSpec.key === 'prod' ? 'toggle-pill toggle-pill--prod' : 'toggle-pill';
            return (
              '<div class="row-center" style="gap:8px;padding:6px 10px 6px 12px;border-radius:var(--r-pill);border:1px solid var(--border-subtle);flex-wrap:nowrap;">' +
                '<span class="caps-label" style="color:var(--text-primary);">' + envSpec.label + '</span>' +
                '<button type="button" class="' + toggleClass + '" role="switch" aria-checked="' + (isOn ? 'true' : 'false') + '" aria-label="Toggle ' + UI.esc(flag.name) + ' in ' + envSpec.label + '" data-toggle-flag="' + UI.esc(flag.id) + '" data-flag-env="' + envSpec.key + '"></button>' +
              '</div>'
            );
          }).join('');

          return (
            '<article class="card-paper stack-md">' +
              '<div class="row-between" style="align-items:flex-start;">' +
                '<div class="stack-xs" style="min-width:0;flex:1 1 280px;">' +
                  '<div class="row-center" style="gap:8px;">' +
                    '<h3 class="title-md">' + UI.esc(flag.name) + '</h3>' +
                    (hasDrift ? '<span class="chip chip--terracotta">Staging Parity Drift</span>' : '') +
                  '</div>' +
                  '<p class="body-muted measure">' + UI.esc(flag.description) + '</p>' +
                '</div>' +
                '<div class="row-center" style="gap:10px;" role="group" aria-label="Environment toggles for ' + UI.esc(flag.name) + '">' +
                  envTogglesHtml +
                '</div>' +
              '</div>' +

              /* Percentage Rollout Slider + Tenant Evaluation */
              '<div class="split-2col--even" style="padding-top:14px;border-top:1px solid var(--border-subtle);align-items:center;">' +
                '<div class="stack-xs">' +
                  '<div class="row-between" style="align-items:center;">' +
                    '<span class="caps-label">Tenant Rollout Percentage</span>' +
                    '<div class="row-center" style="gap:6px;">' +
                      [0, 25, 50, 100].map(function (preset) {
                        var isCur = flag.rolloutPercent === preset;
                        return '<button type="button" class="pill-btn pill-btn--sm' + (isCur ? ' is-active' : '') + '" data-rollout-preset="' + UI.esc(flag.id) + ':' + preset + '">' + preset + '%</button>';
                      }).join('') +
                    '</div>' +
                  '</div>' +
                  '<div class="row-center" style="gap:14px;flex-wrap:nowrap;">' +
                    '<input type="range" class="rollout-slider" min="0" max="100" step="5" value="' + flag.rolloutPercent + '" data-rollout-slider="' + UI.esc(flag.id) + '" aria-label="Rollout percentage for ' + UI.esc(flag.name) + '" />' +
                    '<span class="mono" style="min-width:46px;text-align:right;font-weight:700;font-size:15px;" data-rollout-val="' + UI.esc(flag.id) + '">' + flag.rolloutPercent + '%</span>' +
                  '</div>' +
                '</div>' +

                '<div class="row-between" style="align-items:center;gap:12px;">' +
                  '<div class="stack-xs" style="gap:4px;">' +
                    '<span class="caps-label">Effective for ' + UI.esc(tenant.name) + ' (' + activeEnv.toUpperCase() + ')</span>' +
                    '<div class="row-center" style="gap:8px;">' +
                      '<span class="chip ' + (eff.active ? 'chip--chartreuse' : 'chip--soil') + '">' + (eff.active ? 'Enabled' : 'Disabled') + '</span>' +
                      '<span class="body-sm">' + UI.esc(eff.source) + '</span>' +
                    '</div>' +
                  '</div>' +
                  '<button type="button" class="pill-btn pill-btn--sm' + (isExpanded ? ' is-active' : '') + '" data-toggle-overrides="' + UI.esc(flag.id) + '">' +
                    UI.icon('sliders', 13) +
                    '<span>Overrides (' + overrideEntries.length + ')</span>' +
                  '</button>' +
                '</div>' +
              '</div>' +

              '<div class="row-between" style="align-items:center;">' +
                '<div class="row-center" style="gap:8px;">' + overrideBadges + '</div>' +
                '<span class="body-sm tabular">Owner: ' + UI.esc(flag.owner) + ' · Updated ' + UI.esc(flag.updatedAt) + '</span>' +
              '</div>' +

              overrideEditorHtml +
            '</article>'
          );
        }).join('')
      : '<div class="surface surface-paper"><div class="empty-state"><div class="body-muted">No feature flags matched your filter.</div></div></div>';

    container.innerHTML =
      '<div class="view-stack">' +
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Feature Flags &amp; Environments</h1>' +
              '<p class="body-muted measure">Toggle capabilities across Dev, Staging, and Production, dial tenant percentage rollouts, and apply per-organization overrides with automatic audit logging.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'New Feature Flag', variant: 'chartreuse', iconName: 'plus', attrs: 'data-open-create-flag' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="grid-3">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Production Active</span>' +
            '<span class="metric-value">' + prodOn + '<span style="font-size:20px;opacity:0.55;"> / ' + st.featureFlags.length + '</span></span>' +
            '<span class="body-sm">Live flags evaluated across all tenants</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Tenant Override Rules</span>' +
            '<span class="metric-value">' + totalOverrides + '</span>' +
            '<span class="body-sm">Explicit force ON/OFF workspace rules</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Environment Parity Drift</span>' +
            '<span class="metric-value" style="color:' + (parityDrifts ? 'var(--terracotta)' : 'var(--chartreuse)') + ';">' + parityDrifts + '</span>' +
            '<span class="body-sm">' + (parityDrifts ? 'Prod ON while Staging OFF' : 'Staging & Prod aligned') + '</span>' +
          '</div>' +
        '</section>' +

        '<section class="toolbar-row">' +
          '<div class="toolbar-filters">' +
            '<div class="search-box">' +
              '<span class="search-box__icon">' + UI.icon('search', 15) + '</span>' +
              '<input id="flag-search" class="pill-input" type="search" placeholder="Search flag keys, names, or owners..." value="' + UI.esc(viewState.search) + '" />' +
            '</div>' +
            '<div class="segmented">' +
              '<button type="button" class="segmented__tab' + (viewState.filter === 'all' ? ' is-active' : '') + '" data-flag-filter="all">All (' + st.featureFlags.length + ')</button>' +
              '<button type="button" class="segmented__tab' + (viewState.filter === 'prod_on' ? ' is-active' : '') + '" data-flag-filter="prod_on">Prod ON</button>' +
              '<button type="button" class="segmented__tab' + (viewState.filter === 'overridden' ? ' is-active' : '') + '" data-flag-filter="overridden">With Overrides</button>' +
              '<button type="button" class="segmented__tab' + (viewState.filter === 'drift' ? ' is-active' : '') + '" data-flag-filter="drift">Parity Drift (' + parityDrifts + ')</button>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="stack-md">' + cardsHtml + '</section>' +
      '</div>';

    /* Bindings */
    var newBtn = container.querySelector('[data-open-create-flag]');
    if (newBtn) newBtn.addEventListener('click', openCreateFlagModal);

    var searchEl = container.querySelector('#flag-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        viewState.search = searchEl.value;
        renderFlags(container);
        var next = container.querySelector('#flag-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    container.querySelectorAll('[data-flag-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.filter = btn.getAttribute('data-flag-filter');
        renderFlags(container);
      });
    });

    container.querySelectorAll('[data-toggle-flag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var fid = btn.getAttribute('data-toggle-flag');
        var env = btn.getAttribute('data-flag-env');
        var updated = Store.toggleFlagEnv(fid, env);
        global.LoamApp.rerender();
        if (updated) {
          UI.toast(updated.key + ' ' + (updated.environments[env] ? 'enabled' : 'disabled') + ' in ' + env.toUpperCase() + ' (audit logged)', env === 'prod' ? 'terracotta' : 'chartreuse');
        }
      });
    });

    container.querySelectorAll('[data-rollout-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var parts = btn.getAttribute('data-rollout-preset').split(':');
        var updated = Store.setFlagRollout(parts[0], Number(parts[1]));
        global.LoamApp.rerender();
        if (updated) {
          UI.toast('Rolled out "' + updated.key + '" to ' + updated.rolloutPercent + '% of tenants (audit logged)', 'chartreuse');
        }
      });
    });

    container.querySelectorAll('[data-rollout-slider]').forEach(function (slider) {
      var fid = slider.getAttribute('data-rollout-slider');
      var label = container.querySelector('[data-rollout-val="' + fid + '"]');
      slider.addEventListener('input', function () {
        if (label) label.textContent = slider.value + '%';
      });
      slider.addEventListener('change', function () {
        var updated = Store.setFlagRollout(fid, Number(slider.value));
        global.LoamApp.rerender();
        if (updated) {
          UI.toast('Updated "' + updated.key + '" rollout to ' + updated.rolloutPercent + '% (audit logged)', 'chartreuse');
        }
      });
    });

    container.querySelectorAll('[data-toggle-overrides]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var fid = btn.getAttribute('data-toggle-overrides');
        viewState.expandedFlagId = viewState.expandedFlagId === fid ? null : fid;
        renderFlags(container);
      });
    });

    container.querySelectorAll('[data-override-flag]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var fid = sel.getAttribute('data-override-flag');
        var tid = sel.getAttribute('data-override-tenant');
        var updated = Store.setFlagOverride(fid, tid, sel.value);
        global.LoamApp.rerender();
        if (updated) {
          UI.toast('Saved tenant override for "' + updated.key + '" (audit logged)', 'chartreuse');
        }
      });
    });
  }

  global.LOAM_VIEWS.flags = renderFlags;
})(window);
