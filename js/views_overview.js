/* ==========================================================================
   Loam — View 1: Workspace Overview
   Workspace health KPIs, active seats, API/storage quota meters, 14d API
   throughput chart, recent immutable activity feed, and quick actions.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  function pct(used, limit) {
    if (!limit) return 0;
    return Math.min(100, Math.round((used / limit) * 100));
  }

  function renderApiChart(series) {
    var vals = series && series.length ? series : [100, 120, 140, 130, 160];
    var maxVal = Math.max.apply(null, vals.concat([1]));
    var w = 520;
    var h = 156;
    var padX = 8;
    var padTop = 18;
    var padBottom = 26;
    var chartH = h - padTop - padBottom;
    var step = (w - padX * 2) / vals.length;
    var barW = Math.max(12, step - 10);
    var maxIdx = vals.indexOf(maxVal);

    var bars = vals.map(function (v, idx) {
      var bh = Math.max(8, Math.round((v / maxVal) * chartH));
      var x = Math.round(padX + idx * step + (step - barW) / 2);
      var y = padTop + (chartH - bh);
      var fill = idx === maxIdx ? '#764135' : '#1E2A27';
      var dayNum = 16 + idx;
      return (
        '<g>' +
          '<rect class="chart-bar-grow" x="' + x + '" y="' + y + '" width="' + barW + '" height="' + bh +
            '" rx="6" fill="' + fill + '" style="animation-delay:' + (idx * 24) + 'ms">' +
            '<title>Nov ' + dayNum + ': ' + v + 'K API requests</title>' +
          '</rect>' +
          (idx % 2 === 0 || idx === vals.length - 1
            ? '<text x="' + (x + barW / 2) + '" y="' + (h - 6) + '" text-anchor="middle" fill="rgba(30,42,39,0.65)" font-size="10" font-family="IBM Plex Mono, monospace">' + dayNum + '</text>'
            : '') +
        '</g>'
      );
    }).join('');

    return (
      '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="14-day API request volume">' +
        bars +
      '</svg>'
    );
  }

  function renderOverview(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var AI = global.LoamAI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();
    var env = st.activeEnv || 'prod';

    var members = Store.getTenantMembers(tenant.id);
    var activeMembers = members.filter(function (m) { return m.status === 'Active'; }).length;
    var pendingInvites = Store.getTenantInvitations(tenant.id).length;

    var enabledFlagsInEnv = st.featureFlags.filter(function (f) {
      var ov = f.overrides && f.overrides[tenant.id];
      if (ov === 'force_on') return true;
      if (ov === 'force_off') return false;
      return !!f.environments[env];
    }).length;

    var apiPct = pct(tenant.quotas.api.used, tenant.quotas.api.limit);
    var storagePct = pct(tenant.quotas.storage.used, tenant.quotas.storage.limit);
    var webhookPct = pct(tenant.quotas.webhooks.used, tenant.quotas.webhooks.limit);
    var seatPct = pct(activeMembers, tenant.seatLimit);

    var scopedLogs = Store.getTenantAuditLogs(tenant.id).slice(0, 6);
    var anomalies = AI.analyzeAnomalies(st);

    var quotaItems = [
      {
        label: 'Monthly API Requests',
        usedText: UI.formatCompact(tenant.quotas.api.used) + ' / ' + UI.formatCompact(tenant.quotas.api.limit),
        pct: apiPct,
        note: apiPct >= 85 ? 'Approaching monthly ceiling' : (100 - apiPct) + '% headroom remaining'
      },
      {
        label: 'Encrypted Object Storage',
        usedText: tenant.quotas.storage.used + ' GB / ' + tenant.quotas.storage.limit + ' GB',
        pct: storagePct,
        note: 'Region: ' + tenant.region
      },
      {
        label: 'Webhook Event Delivery',
        usedText: UI.formatCompact(tenant.quotas.webhooks.used) + ' / ' + UI.formatCompact(tenant.quotas.webhooks.limit),
        pct: webhookPct,
        note: '99.94% 2xx delivery rate'
      },
      {
        label: 'Licensed Workspace Seats',
        usedText: activeMembers + ' active / ' + tenant.seatLimit + ' cap',
        pct: seatPct,
        note: pendingInvites + ' pending invite' + (pendingInvites === 1 ? '' : 's')
      }
    ];

    var quotasHtml = quotaItems.map(function (q) {
      var warn = q.pct >= 85;
      return (
        '<div class="stack-xs">' +
          '<div class="row-between" style="align-items:baseline;">' +
            '<span style="font-weight:600;font-size:15px;">' + UI.esc(q.label) + '</span>' +
            '<span class="mono" style="font-size:13px;font-weight:600;">' + UI.esc(q.usedText) + ' (' + q.pct + '%)</span>' +
          '</div>' +
          '<div class="progress-track">' +
            '<div class="progress-track__fill' + (warn ? ' progress-track__fill--warn' : '') + '" style="width:' + q.pct + '%"></div>' +
          '</div>' +
          '<div class="body-sm">' + UI.esc(q.note) + '</div>' +
        '</div>'
      );
    }).join('');

    var feedHtml = scopedLogs.length
      ? scopedLogs.map(function (entry) {
          var badge = entry.outcome === 'success'
            ? '<span class="chip chip--chartreuse">Success</span>'
            : '<span class="chip chip--terracotta">' + UI.esc(entry.outcome) + '</span>';
          return (
            '<div class="dense-row" style="cursor:pointer;" data-inspect-audit="' + UI.esc(entry.id) + '">' +
              '<div class="row-center" style="gap:8px;">' +
                badge +
                '<span class="chip">' + UI.esc(entry.env) + '</span>' +
              '</div>' +
              '<div class="stack-xs" style="gap:3px;min-width:0;">' +
                '<div class="body-text" style="font-weight:600;">' + UI.esc(entry.summary) + '</div>' +
                '<div class="body-sm tabular">' +
                  UI.esc(entry.actor) + ' · ' + UI.esc(entry.action) + ' · <span class="mono">' + UI.esc(entry.ip) + '</span> · ' + UI.esc(UI.formatTimestamp(entry.timestamp)) +
                '</div>' +
              '</div>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-inspect-audit="' + UI.esc(entry.id) + '">JSON Diff</button>' +
            '</div>'
          );
        }).join('')
      : '<div class="empty-state"><div class="body-muted">No recent audit events recorded for ' + UI.esc(tenant.name) + '.</div></div>';

    var checklist = st.onboardingChecklist || { dismissed: true, items: [] };
    var chkDoneCount = (checklist.items || []).filter(function (i) { return i.done; }).length;
    var chkTotal = (checklist.items || []).length || 1;
    var chkPct = Math.round((chkDoneCount / chkTotal) * 100);
    var checklistHtml = !checklist.dismissed
      ? '<section class="surface surface-paper stack-md" aria-label="Workspace setup checklist">' +
          '<div class="row-between" style="align-items:center;">' +
            '<div class="stack-xs" style="gap:3px;">' +
              '<h2 class="title-md">Workspace Setup Checklist</h2>' +
              '<span class="body-sm">' + chkDoneCount + ' of ' + chkTotal + ' foundational rollout milestones completed (' + chkPct + '%)</span>' +
            '</div>' +
            '<div class="row-center" style="gap:10px;">' +
              '<button type="button" class="pill-btn pill-btn--sm" data-launch-wizard-ov>' + UI.icon('plus', 12) + '<span>Launch Tenant Wizard</span></button>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-dismiss-checklist>Dismiss</button>' +
            '</div>' +
          '</div>' +
          '<div class="progress-track"><div class="progress-track__fill" style="width:' + chkPct + '%;"></div></div>' +
          '<div class="grid-2" style="gap:10px;">' +
            checklist.items.map(function (item) {
              return (
                '<div class="checklist-item' + (item.done ? ' is-done' : '') + '">' +
                  '<button type="button" class="o03-check' + (item.done ? ' is-checked' : '') + '" role="checkbox" aria-checked="' + (item.done ? 'true' : 'false') + '" aria-label="Mark ' + UI.esc(item.label) + ' complete" data-toggle-chk="' + UI.esc(item.id) + '">' +
                    UI.icon('check', 13) +
                  '</button>' +
                  '<div class="stack-xs" style="gap:2px;flex:1 1 auto;min-width:0;">' +
                    '<span class="checklist-item__title">' + UI.esc(item.label) + '</span>' +
                    '<span class="body-sm">' + UI.esc(item.desc) + '</span>' +
                  '</div>' +
                  (item.id === 'chk_tenant'
                    ? '<button type="button" class="pill-btn pill-btn--sm" data-launch-wizard-ov>Start</button>'
                    : '<a class="pill-btn pill-btn--sm" href="#/' + UI.esc(item.route) + '">Open</a>') +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</section>'
      : '';

    container.innerHTML =
      '<div class="view-stack">' +
        /* Workspace Hero Header */
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">' + UI.esc(tenant.name) + '</h1>' +
              '<p class="body-muted measure">Multi-tenant health, licensed seats, quota consumption, and live security activity scoped to <span class="mono">' + UI.esc(tenant.domain) + '</span>.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'Open Mail Dashboard', variant: 'chartreuse', iconName: 'mail', href: '#/mail' }) +
              '<a class="pill-btn" href="#/rbac">Invite Technician</a>' +
              '<a class="pill-btn" href="#/analytics">Site Analytics</a>' +
            '</div>' +
          '</div>' +
        '</section>' +

        checklistHtml +

        /* 4-Column Health KPI Strip */
        '<section class="grid-4" aria-label="Workspace health KPIs">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Active Seats</span>' +
            '<span class="metric-value">' + activeMembers + '<span style="font-size:20px;opacity:0.55;"> / ' + tenant.seatLimit + '</span></span>' +
            '<span class="body-sm">' + pendingInvites + ' pending invite' + (pendingInvites === 1 ? '' : 's') + ' · ' + members.filter(function (m) { return m.mfa; }).length + '/' + members.length + ' MFA</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Monthly Recurring</span>' +
            '<span class="metric-value">' + UI.formatMoney(tenant.mrr) + '</span>' +
            '<span class="body-sm">' + UI.esc(tenant.plan) + ' Tier · Status: ' + UI.esc(tenant.status) + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">SLA Uptime · 30d</span>' +
            '<span class="metric-value">' + tenant.uptimePct.toFixed(2) + '%</span>' +
            '<span class="body-sm tabular">p95 ' + tenant.p95LatencyMs + 'ms · Error budget ' + tenant.errorBudgetPct + '%</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Flags Active (' + UI.esc(env.toUpperCase()) + ')</span>' +
            '<span class="metric-value">' + enabledFlagsInEnv + '<span style="font-size:20px;opacity:0.55;"> / ' + st.featureFlags.length + '</span></span>' +
            '<span class="body-sm">' + st.featureFlags.filter(function (f) { return f.overrides && f.overrides[tenant.id]; }).length + ' tenant-specific override(s)</span>' +
          '</div>' +
        '</section>' +

        /* Quota Meters (Paper) + Security & Quick Actions (Moss) */
        '<section class="split-2col">' +
          '<div class="surface surface-paper stack-lg">' +
            '<h2 class="title-lg">API &amp; Storage Quotas</h2>' +
            '<div class="stack-md">' + quotasHtml + '</div>' +
            '<div class="callout-sand stack-sm" style="margin-top:auto;padding:22px 26px;">' +
              '<div class="row-between" style="align-items:baseline;">' +
                '<span style="font-weight:600;font-size:14px;color:var(--soil);">14-Day API Throughput (Thousands / Day)</span>' +
                '<span class="mono" style="font-size:12px;color:var(--oxblood);">Peak ' + Math.max.apply(null, tenant.dailyApiSeries) + 'K/day</span>' +
              '</div>' +
              renderApiChart(tenant.dailyApiSeries) +
            '</div>' +
          '</div>' +

          '<div class="stack-lg" style="height:100%;">' +
            '<div class="surface surface-oxblood stack-md">' +
              '<h2 class="title-md">' + UI.esc(anomalies.headline) + '</h2>' +
              '<div class="stack-sm">' +
                anomalies.findings.slice(0, 2).map(function (f) {
                  return (
                    '<div style="padding-top:12px;border-top:1px solid rgba(224,192,217,0.28);">' +
                      '<div class="row-between" style="align-items:center;margin-bottom:4px;">' +
                        '<strong style="font-size:14px;color:var(--bone);">' + UI.esc(f.title) + '</strong>' +
                        '<span class="chip chip--lilac">' + UI.esc(f.severity) + '</span>' +
                      '</div>' +
                      '<p class="body-sm" style="color:var(--lilac);opacity:0.9;">' + UI.esc(f.detail) + '</p>' +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
              '<div>' +
                UI.splitCta({ label: 'Investigate in Audit Log', variant: 'chartreuse', size: 'sm', attrs: 'data-run-ai-scan' }) +
              '</div>' +
            '</div>' +

            '<div class="surface surface-paper stack-md" style="flex:1 1 auto;">' +
              '<div class="row-between" style="align-items:baseline;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<h2 class="title-lg">Quick Actions</h2>' +
                  '<span class="body-sm">Jump directly to workspace governance &amp; delivery workflows</span>' +
                '</div>' +
                '<span class="body-sm mono">' + (tenant.security.ssoEnforced ? 'SSO Enforced' : 'SSO Optional') + ' · ' + (tenant.security.mfaRequired ? 'MFA On' : 'MFA Off') + '</span>' +
              '</div>' +
              '<div class="grid-2" style="gap:16px;flex:1 1 auto;">' +
                '<a class="card-soil quick-action-tile" href="#/mail">' +
                  '<div class="quick-action-tile__top">' +
                    '<span class="quick-action-tile__icon">' + UI.icon('mail', 18) + '</span>' +
                    '<span class="quick-action-tile__arrow">' + UI.icon('arrow', 16) + '</span>' +
                  '</div>' +
                  '<div class="stack-xs" style="gap:4px;">' +
                    '<span class="quick-action-tile__title">Gmail Dispatch</span>' +
                    '<span class="quick-action-tile__desc">Triage live AMC &amp; gate support emails via /api/gmail backend</span>' +
                  '</div>' +
                '</a>' +
                '<a class="card-soil quick-action-tile" href="#/flags">' +
                  '<div class="quick-action-tile__top">' +
                    '<span class="quick-action-tile__icon">' + UI.icon('flags', 18) + '</span>' +
                    '<span class="quick-action-tile__arrow">' + UI.icon('arrow', 16) + '</span>' +
                  '</div>' +
                  '<div class="stack-xs" style="gap:4px;">' +
                    '<span class="quick-action-tile__title">Controller Flags</span>' +
                    '<span class="quick-action-tile__desc">Adjust ANPR, GSM relay &amp; barrier toggles across environments</span>' +
                  '</div>' +
                '</a>' +
                '<a class="card-soil quick-action-tile" href="#/analytics">' +
                  '<div class="quick-action-tile__top">' +
                    '<span class="quick-action-tile__icon">' + UI.icon('analytics', 18) + '</span>' +
                    '<span class="quick-action-tile__arrow">' + UI.icon('arrow', 16) + '</span>' +
                  '</div>' +
                  '<div class="stack-xs" style="gap:4px;">' +
                    '<span class="quick-action-tile__title">Web Analytics &amp; SEO</span>' +
                    '<span class="quick-action-tile__desc">Inspect Search Console indexing, site SEO audit &amp; Firestore sync</span>' +
                  '</div>' +
                '</a>' +
                '<a class="card-soil quick-action-tile" href="#/settings">' +
                  '<div class="quick-action-tile__top">' +
                    '<span class="quick-action-tile__icon">' + UI.icon('lock', 18) + '</span>' +
                    '<span class="quick-action-tile__arrow">' + UI.icon('arrow', 16) + '</span>' +
                  '</div>' +
                  '<div class="stack-xs" style="gap:4px;">' +
                    '<span class="quick-action-tile__title">Security Policies</span>' +
                    '<span class="quick-action-tile__desc">Configure SAML SSO, custom domains &amp; API signing keys</span>' +
                  '</div>' +
                '</a>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +

        /* Recent Scoped Activity Feed */
        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<h2 class="title-lg">Recent Activity Feed</h2>' +
            '<a class="pill-btn" href="#/audit">View Full Audit Log</a>' +
          '</div>' +
          '<div class="dense-list">' + feedHtml + '</div>' +
        '</section>' +
      '</div>';

    container.querySelectorAll('[data-inspect-audit]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = el.getAttribute('data-inspect-audit');
        var item = st.auditLogs.find(function (l) { return l.id === id; });
        if (item) UI.openJsonDiffDrawer(item);
      });
    });

    var aiBtn = container.querySelector('[data-run-ai-scan]');
    if (aiBtn) {
      aiBtn.addEventListener('click', function () {
        global.LoamApp.setPendingAuditQuery('Show failed permission changes from the last 7 days');
        global.LoamApp.navigate('audit');
      });
    }

    container.querySelectorAll('[data-toggle-chk]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.toggleChecklistItem(btn.getAttribute('data-toggle-chk'));
        renderOverview(container);
      });
    });

    var dismissChkBtn = container.querySelector('[data-dismiss-checklist]');
    if (dismissChkBtn) {
      dismissChkBtn.addEventListener('click', function () {
        Store.dismissChecklist();
        renderOverview(container);
        UI.toast('Dismissed workspace setup checklist', 'paper');
      });
    }

    container.querySelectorAll('[data-launch-wizard-ov]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        UI.openOnboardingWizard();
      });
    });
  }

  global.LOAM_VIEWS.overview = renderOverview;
})(window);
