/* ==========================================================================
   Loam — View 5: Immutable Audit Log & AI Security Assist
   Natural-language AI audit query bar, plain-English security anomaly summary,
   multi-facet actor/event/date filters, JSON Diff Viewer Drawer & RFC-4180 CSV.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var viewState = {
    aiQuery: '',
    aiResult: null,
    chatOpen: false,
    chatMessages: [],
    search: '',
    actor: 'all',
    category: 'all',
    outcome: 'all',
    dateRange: { preset: 'all', label: 'All Dates', startDate: '', endDate: '' },
    scope: 'all',
    page: 1,
    pageSize: 10,
    compact: false,
    columns: { actor: true, resource: true, ip: true, env: true, outcome: true }
  };

  function openSaveAuditViewModal(container) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var html =
      '<form id="loam-save-av-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="av-name" class="caps-label">Saved Audit View Name</label>' +
          '<input id="av-name" class="pill-input" type="text" required placeholder="e.g. Production Failures" />' +
        '</div>' +
        '<div class="body-sm mono">Filters: cat=' + UI.esc(viewState.category) + ' · outcome=' + UI.esc(viewState.outcome) + ' · range=' + UI.esc(viewState.dateRange.label) + '</div>' +
        '<div class="row-between" style="align-items:center;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Save View', variant: 'chartreuse', iconName: 'bookmark', type: 'submit' }) +
        '</div>' +
      '</form>';
    var panel = UI.openModal(html, { title: 'Save Audit Filter View' });
    if (!panel) return;
    var form = panel.querySelector('#loam-save-av-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = form.querySelector('#av-name').value.trim();
        if (!name) return;
        Store.saveFilterView('audit', name, {
          category: viewState.category,
          outcome: viewState.outcome,
          days: viewState.dateRange.preset,
          scope: viewState.scope,
          actor: viewState.actor,
          search: viewState.search
        });
        UI.closeModal();
        renderAudit(container);
        UI.toast('Saved audit view "' + name + '"', 'chartreuse');
      });
    }
  }

  function executeAiQuery(queryText) {
    var Store = global.LoamStore;
    var AI = global.LoamAI;
    var st = Store.getState();
    var q = String(queryText || '').trim();
    viewState.aiQuery = q;
    if (!q) {
      viewState.aiResult = null;
      return;
    }
    var result = AI.runNaturalQuery(q, st.auditLogs, st.tenants);
    viewState.aiResult = result;
    viewState.page = 1;
    viewState.chatMessages.push({ role: 'user', text: q });
    viewState.chatMessages.push({ role: 'assistant', text: result.explanation });
  }

  function renderAudit(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var AI = global.LoamAI;
    var st = Store.getState();
    var activeTenant = Store.getActiveTenant();

    /* Check if navigated with a pending AI query */
    if (global.LoamApp && global.LoamApp.consumePendingAuditQuery) {
      var pending = global.LoamApp.consumePendingAuditQuery();
      if (pending) {
        executeAiQuery(pending);
        viewState.chatOpen = true;
      }
    }

    var anomalySummary = AI.analyzeAnomalies(st);

    /* Unique actors for filter dropdown */
    var actorSet = {};
    st.auditLogs.forEach(function (l) { actorSet[l.actor] = true; });
    var actors = Object.keys(actorSet).sort();

    /* Base list: either AI query matches or full audit logs */
    var baseList = viewState.aiResult ? viewState.aiResult.matches.slice() : st.auditLogs.slice();

    /* Apply manual facet filters */
    var filtered = baseList.filter(function (entry) {
      if (viewState.scope === 'active' && entry.tenantId !== activeTenant.id) return false;
      if (viewState.actor !== 'all' && entry.actor !== viewState.actor) return false;
      if (viewState.category !== 'all' && entry.category !== viewState.category) return false;
      if (viewState.outcome !== 'all' && entry.outcome !== viewState.outcome) return false;
      var dr = viewState.dateRange;
      if (dr && dr.preset === 'custom' && dr.startDate && dr.endDate) {
        var dayStr = String(entry.timestamp || '').slice(0, 10);
        if (dayStr < dr.startDate || dayStr > dr.endDate) return false;
      } else if (dr && dr.preset !== 'all') {
        var maxDays = Number(dr.preset);
        if (!isNaN(maxDays) && AI.getLogAgeDays(entry.timestamp) > maxDays + 0.5) return false;
      }
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        var hay = (entry.actor + ' ' + entry.action + ' ' + entry.resource + ' ' + entry.summary + ' ' + entry.ip + ' ' + entry.id).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var totalPages = Math.max(1, Math.ceil(filtered.length / viewState.pageSize));
    if (viewState.page > totalPages) viewState.page = totalPages;
    var paged = filtered.slice((viewState.page - 1) * viewState.pageSize, viewState.page * viewState.pageSize);
    var cols = viewState.columns;

    var chatMessagesHtml =
      '<div class="ai-chat-msg ai-chat-msg--assistant">' +
        '<div class="ai-chat-bubble">Ask a plain-English question about your audit logs to filter events and summarize activity.</div>' +
      '</div>' +
      '<div class="ai-chat-suggestions">' +
        '<span class="ai-chat-suggestions__label">Try asking</span>' +
        AI.SUGGESTED_QUERIES.map(function (sq) {
          return '<button type="button" class="ai-prompt-chip" data-run-preset="' + UI.esc(sq) + '">' + UI.esc(sq) + '</button>';
        }).join('') +
      '</div>' +
      viewState.chatMessages.map(function (msg) {
        var roleClass = msg.role === 'user' ? 'ai-chat-msg--user' : 'ai-chat-msg--assistant';
        return (
          '<div class="ai-chat-msg ' + roleClass + '">' +
            '<div class="ai-chat-bubble">' + UI.esc(msg.text) + '</div>' +
          '</div>'
        );
      }).join('');

    var chatbotOverlayHtml =
      '<div class="ai-chatbot-overlay">' +
        (viewState.chatOpen
          ? '<section class="ai-chatbot-panel" role="dialog" aria-label="AI Audit Assist">' +
              '<div class="ai-chatbot-header">' +
                '<div class="ai-chatbot-header__id">' +
                  '<span class="ai-chatbot-header__badge">' + UI.icon('spark', 16) + '</span>' +
                  '<div>' +
                    '<div class="ai-chatbot-header__title">AI Audit Assist</div>' +
                    '<div class="ai-chatbot-header__sub">Ask in plain English to filter logs</div>' +
                  '</div>' +
                '</div>' +
                '<div class="ai-chatbot-header__actions">' +
                  ((viewState.aiResult || viewState.chatMessages.length)
                    ? '<button type="button" class="ai-chatbot-clear-btn" data-clear-ai-query>Clear</button>'
                    : '') +
                  '<button type="button" class="ai-chatbot-close" data-toggle-ai-chat aria-label="Close AI Audit Assist">' + UI.icon('close', 15) + '</button>' +
                '</div>' +
              '</div>' +
              '<div class="ai-chatbot-messages" id="ai-chatbot-messages">' +
                chatMessagesHtml +
              '</div>' +
              '<form id="ai-audit-form" class="ai-chatbot-composer">' +
                '<input id="ai-audit-input" class="pill-input" type="text" autocomplete="off" placeholder="Ask about audit logs..." />' +
                '<button type="submit" class="ai-chatbot-send" aria-label="Send message">' + UI.icon('arrow', 16) + '</button>' +
              '</form>' +
            '</section>'
          : '<button type="button" class="ai-chatbot-launcher" data-toggle-ai-chat aria-label="Open AI Audit Assist">' +
              '<span class="ai-chatbot-launcher__icon">' + UI.icon('spark', 16) + '</span>' +
              '<span>Ask AI Assist</span>' +
            '</button>') +
      '</div>';

    var anomalyCardsHtml = anomalySummary.findings.map(function (f) {
      return (
        '<div class="card-soil stack-sm">' +
          '<div style="font-weight:700;font-size:19px;line-height:1.28;">' + UI.esc(f.title) + '</div>' +
          '<p class="body-sm">' + UI.esc(f.detail) + '</p>' +
          '<div class="row-center" style="margin-top:auto;padding-top:4px;gap:8px;">' +
            '<button type="button" class="pill-btn pill-btn--sm" data-run-preset="' + UI.esc(f.suggestedQuery) + '">Filter Events</button>' +
            (f.canUnblockPolicy
              ? '<button type="button" class="pill-btn pill-btn--sm is-active" data-audit-unblock-policy>Unblock &amp; Disable Qatar Geo</button>'
              : '') +
          '</div>' +
        '</div>'
      );
    }).join('');

    var rowsHtml = paged.map(function (entry) {
      var tenant = Store.getTenant(entry.tenantId);
      var outChip = entry.outcome === 'success'
        ? '<span class="chip chip--chartreuse">Success</span>'
        : '<span class="chip chip--terracotta">' + UI.esc(entry.outcome) + '</span>';
      return (
        '<tr class="is-clickable" data-open-diff="' + UI.esc(entry.id) + '">' +
          '<td class="mono" style="font-size:12px;white-space:nowrap;">' + UI.esc(UI.formatTimestamp(entry.timestamp)) + '</td>' +
          (cols.actor ? '<td>' +
            '<div class="stack-xs" style="gap:1px;">' +
              '<span style="font-weight:700;">' + UI.esc(entry.actor) + '</span>' +
              '<span class="body-sm">' + UI.esc(entry.actorRole) + '</span>' +
            '</div>' +
          '</td>' : '') +
          '<td>' +
            '<div class="stack-xs" style="gap:2px;max-width:340px;">' +
              '<span class="mono" style="font-size:12.5px;color:var(--oxblood);font-weight:600;">' + UI.esc(entry.action) + '</span>' +
              '<span class="body-sm" style="color:var(--text-primary);">' + UI.esc(entry.summary) + '</span>' +
            '</div>' +
          '</td>' +
          (cols.resource ? '<td>' +
            '<div class="stack-xs" style="gap:1px;">' +
              '<span style="font-weight:600;">' + UI.esc(tenant ? tenant.name : entry.tenantId) + '</span>' +
              '<span class="body-sm mono">' + UI.esc(entry.resource) + '</span>' +
            '</div>' +
          '</td>' : '') +
          (cols.ip ? '<td class="mono" style="font-size:12px;white-space:nowrap;">' + UI.esc(entry.ip) + '</td>' : '') +
          (cols.env ? '<td><span class="chip">' + UI.esc(entry.env) + '</span></td>' : '') +
          (cols.outcome ? '<td>' + outChip + '</td>' : '') +
          '<td class="is-right">' +
            '<button type="button" class="pill-btn pill-btn--sm" data-open-diff="' + UI.esc(entry.id) + '">Diff</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    container.innerHTML =
      '<div class="view-stack">' +
        /* Consistent Page Header Card */
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Audit Log</h1>' +
              '<p class="body-muted measure">Ask plain-English security questions, inspect before/after JSON state diffs, and export RFC-4180 compliance CSV archives.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'Export RFC-4180 CSV (' + filtered.length + ')', variant: 'chartreuse', iconName: 'download', attrs: 'data-export-audit-csv' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        /* Plain-English Security Anomaly Summary */
        '<section class="surface surface-paper stack-md">' +
          '<h2 class="title-md">' + UI.esc(anomalySummary.headline) + '</h2>' +
          '<div class="grid-3">' + anomalyCardsHtml + '</div>' +
        '</section>' +

        /* Chronological Filterable Audit Table */
        '<section class="surface surface-paper stack-md">' +
          '<div class="saved-views-bar">' +
            '<span class="caps-label" style="margin-right:4px;">Saved Views</span>' +
            ((st.savedViews && st.savedViews.audit) || []).map(function (sv) {
              return (
                '<span class="saved-view-chip">' +
                  '<button type="button" class="saved-view-chip__apply" data-apply-aview="' + UI.esc(sv.id) + '">' + UI.icon('bookmark', 11) + '<span>' + UI.esc(sv.name) + '</span></button>' +
                  '<button type="button" class="saved-view-chip__del" data-del-aview="' + UI.esc(sv.id) + '" aria-label="Delete saved view ' + UI.esc(sv.name) + '">&times;</button>' +
                '</span>'
              );
            }).join('') +
            '<button type="button" class="pill-btn pill-btn--sm" data-save-aview>' + UI.icon('plus', 11) + '<span>Save Current</span></button>' +
          '</div>' +

          '<div class="toolbar-row">' +
            '<div class="toolbar-filters">' +
              '<div class="search-box" style="max-width:240px;">' +
                '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
                '<input id="audit-search" class="pill-input" type="search" placeholder="Search IP, resource, action..." value="' + UI.esc(viewState.search) + '" />' +
              '</div>' +
              '<select id="audit-actor" class="select-input" style="width:auto;min-width:150px;">' +
                '<option value="all">All Actors</option>' +
                actors.map(function (a) {
                  return '<option value="' + UI.esc(a) + '"' + (viewState.actor === a ? ' selected' : '') + '>' + UI.esc(a) + '</option>';
                }).join('') +
              '</select>' +
              '<select id="audit-category" class="select-input" style="width:auto;min-width:140px;">' +
                '<option value="all"' + (viewState.category === 'all' ? ' selected' : '') + '>All Events</option>' +
                '<option value="rbac"' + (viewState.category === 'rbac' ? ' selected' : '') + '>RBAC &amp; Access</option>' +
                '<option value="flags"' + (viewState.category === 'flags' ? ' selected' : '') + '>Feature Flags</option>' +
                '<option value="tenants"' + (viewState.category === 'tenants' ? ' selected' : '') + '>Organizations</option>' +
                '<option value="settings"' + (viewState.category === 'settings' ? ' selected' : '') + '>Security &amp; Settings</option>' +
                '<option value="billing"' + (viewState.category === 'billing' ? ' selected' : '') + '>Billing &amp; Quotas</option>' +
              '</select>' +
              '<select id="audit-outcome" class="select-input" style="width:auto;min-width:130px;">' +
                '<option value="all"' + (viewState.outcome === 'all' ? ' selected' : '') + '>All Outcomes</option>' +
                '<option value="success"' + (viewState.outcome === 'success' ? ' selected' : '') + '>Success</option>' +
                '<option value="failed"' + (viewState.outcome === 'failed' ? ' selected' : '') + '>Failed</option>' +
                '<option value="denied"' + (viewState.outcome === 'denied' ? ' selected' : '') + '>Denied</option>' +
              '</select>' +
              UI.renderDateRangeControl(viewState.dateRange) +
            '</div>' +

            '<div class="row-center" style="gap:8px;">' +
              '<button type="button" class="pill-btn pill-btn--sm' + (viewState.compact ? ' is-active' : '') + '" data-toggle-adensity>' + (viewState.compact ? 'Compact' : 'Comfortable') + '</button>' +
              '<div class="popover-anchor">' +
                '<button type="button" class="pill-btn pill-btn--sm" data-acol-trigger>' + UI.icon('columns', 13) + '<span>Columns</span></button>' +
                '<div class="popover-panel" data-acol-panel>' +
                  '<div class="stack-xs">' +
                    '<span class="caps-label" style="margin-bottom:4px;">Visible Columns</span>' +
                    [
                      { k: 'actor', label: 'Actor' },
                      { k: 'resource', label: 'Resource' },
                      { k: 'ip', label: 'IP Address' },
                      { k: 'env', label: 'Environment' },
                      { k: 'outcome', label: 'Outcome' }
                    ].map(function (c) {
                      var on = !!cols[c.k];
                      return (
                        '<button type="button" class="row-between" style="align-items:center;padding:6px 4px;color:var(--bone);" data-toggle-acol="' + c.k + '">' +
                          '<span style="font-size:13px;">' + c.label + '</span>' +
                          '<span class="o03-check' + (on ? ' is-checked' : '') + '">' + UI.icon('check', 12) + '</span>' +
                        '</button>'
                      );
                    }).join('') +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="segmented">' +
                '<button type="button" class="segmented__tab' + (viewState.scope === 'all' ? ' is-active' : '') + '" data-audit-scope="all">All Tenants</button>' +
                '<button type="button" class="segmented__tab' + (viewState.scope === 'active' ? ' is-active' : '') + '" data-audit-scope="active">' + UI.esc(activeTenant.name) + '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +

          (paged.length
            ? '<div class="table-wrap">' +
                '<table class="data-table' + (viewState.compact ? ' is-compact' : '') + '">' +
                  '<thead>' +
                    '<tr>' +
                      '<th>Timestamp</th>' +
                      (cols.actor ? '<th>Actor</th>' : '') +
                      '<th>Event &amp; Summary</th>' +
                      (cols.resource ? '<th>Resource</th>' : '') +
                      (cols.ip ? '<th>IP Address</th>' : '') +
                      (cols.env ? '<th>Env</th>' : '') +
                      (cols.outcome ? '<th>Outcome</th>' : '') +
                      '<th class="is-right">Payload</th>' +
                    '</tr>' +
                  '</thead>' +
                  '<tbody>' + rowsHtml + '</tbody>' +
                '</table>' +
              '</div>' +
              UI.renderPagination(filtered.length, viewState.page, viewState.pageSize)
            : '<div class="empty-state">' +
                '<div class="title-md">No audit events match your current filters</div>' +
                '<p class="body-muted">Reset the AI query or facet dropdowns to inspect the full chronological log.</p>' +
                '<button type="button" class="pill-btn" data-reset-audit-filters>Clear All Filters</button>' +
              '</div>') +
        '</section>' +
      '</div>' +
      chatbotOverlayHtml;

    /* Scroll chatbot thread to bottom when open */
    var chatMessagesEl = container.querySelector('#ai-chatbot-messages');
    if (chatMessagesEl) {
      chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
    }

    /* Bindings */
    container.querySelectorAll('[data-toggle-ai-chat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.chatOpen = !viewState.chatOpen;
        renderAudit(container);
        if (viewState.chatOpen) {
          var chatInput = container.querySelector('#ai-audit-input');
          if (chatInput) chatInput.focus();
        }
      });
    });

    var aiForm = container.querySelector('#ai-audit-form');
    if (aiForm) {
      aiForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var inputEl = container.querySelector('#ai-audit-input');
        var val = inputEl ? inputEl.value : '';
        if (!String(val || '').trim()) return;
        executeAiQuery(val);
        viewState.chatOpen = true;
        renderAudit(container);
        var nextChatInput = container.querySelector('#ai-audit-input');
        if (nextChatInput) nextChatInput.focus();
      });
    }

    container.querySelectorAll('[data-run-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var preset = btn.getAttribute('data-run-preset');
        viewState.scope = 'all';
        viewState.actor = 'all';
        viewState.category = 'all';
        viewState.outcome = 'all';
        viewState.dateRange = { preset: 'all', label: 'All Dates', startDate: '', endDate: '' };
        viewState.search = '';
        viewState.page = 1;
        viewState.chatOpen = true;
        executeAiQuery(preset);
        renderAudit(container);
      });
    });

    container.querySelectorAll('[data-audit-unblock-policy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var count = Store.unblockSecurityPolicies();
        renderAudit(container);
        UI.toast('Unblocked security policy & disabled Qatar geo restriction across ' + count + ' sites', 'chartreuse');
      });
    });

    var clearAiBtn = container.querySelector('[data-clear-ai-query]');
    if (clearAiBtn) {
      clearAiBtn.addEventListener('click', function () {
        viewState.aiQuery = '';
        viewState.aiResult = null;
        viewState.chatMessages = [];
        viewState.page = 1;
        renderAudit(container);
      });
    }

    var resetAllBtn = container.querySelector('[data-reset-audit-filters]');
    if (resetAllBtn) {
      resetAllBtn.addEventListener('click', function () {
        viewState.aiQuery = '';
        viewState.aiResult = null;
        viewState.chatMessages = [];
        viewState.search = '';
        viewState.actor = 'all';
        viewState.category = 'all';
        viewState.outcome = 'all';
        viewState.dateRange = { preset: 'all', label: 'All Dates', startDate: '', endDate: '' };
        viewState.scope = 'all';
        viewState.page = 1;
        renderAudit(container);
      });
    }

    var searchEl = container.querySelector('#audit-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        viewState.search = searchEl.value;
        viewState.page = 1;
        renderAudit(container);
        var next = container.querySelector('#audit-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    ['actor', 'category', 'outcome'].forEach(function (key) {
      var el = container.querySelector('#audit-' + key);
      if (el) {
        el.addEventListener('change', function () {
          viewState[key] = el.value;
          viewState.page = 1;
          renderAudit(container);
        });
      }
    });

    UI.bindDateRangeControl(container, function (nextRange) {
      viewState.dateRange = nextRange;
      viewState.page = 1;
      renderAudit(container);
    });

    container.querySelectorAll('[data-audit-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.scope = btn.getAttribute('data-audit-scope');
        viewState.page = 1;
        renderAudit(container);
      });
    });

    /* Saved views, density, column visibility & pagination */
    var saveAvBtn = container.querySelector('[data-save-aview]');
    if (saveAvBtn) saveAvBtn.addEventListener('click', function () { openSaveAuditViewModal(container); });

    container.querySelectorAll('[data-apply-aview]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sv = (st.savedViews.audit || []).find(function (v) { return v.id === btn.getAttribute('data-apply-aview'); });
        if (!sv) return;
        viewState.aiQuery = '';
        viewState.aiResult = null;
        viewState.category = sv.filters.category || 'all';
        viewState.outcome = sv.filters.outcome || 'all';
        viewState.actor = sv.filters.actor || 'all';
        viewState.scope = sv.filters.scope || 'all';
        viewState.search = sv.filters.search || '';
        var p = sv.filters.days || 'all';
        var labels = { '1': 'Last 24 Hours', '7': 'Last 7 Days', '14': 'Last 14 Days', '30': 'Last 30 Days', 'all': 'All Dates' };
        viewState.dateRange = { preset: p, label: labels[p] || 'All Dates', startDate: '', endDate: '' };
        viewState.page = 1;
        renderAudit(container);
        UI.toast('Applied audit view "' + sv.name + '"', 'paper');
      });
    });

    container.querySelectorAll('[data-del-aview]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        Store.deleteFilterView('audit', btn.getAttribute('data-del-aview'));
        renderAudit(container);
      });
    });

    var adensBtn = container.querySelector('[data-toggle-adensity]');
    if (adensBtn) {
      adensBtn.addEventListener('click', function () {
        viewState.compact = !viewState.compact;
        renderAudit(container);
      });
    }

    var acolTrig = container.querySelector('[data-acol-trigger]');
    var acolPanel = container.querySelector('[data-acol-panel]');
    if (acolTrig && acolPanel) {
      acolTrig.addEventListener('click', function (e) {
        e.stopPropagation();
        acolPanel.classList.toggle('is-open');
      });
    }

    container.querySelectorAll('[data-toggle-acol]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var k = btn.getAttribute('data-toggle-acol');
        viewState.columns[k] = !viewState.columns[k];
        renderAudit(container);
      });
    });

    container.querySelectorAll('[data-page-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.page = Math.max(1, Number(btn.getAttribute('data-page-nav')) || 1);
        renderAudit(container);
      });
    });

    var pageSizeSel = container.querySelector('[data-page-size]');
    if (pageSizeSel) {
      pageSizeSel.addEventListener('change', function () {
        viewState.pageSize = Number(pageSizeSel.value) || 10;
        viewState.page = 1;
        renderAudit(container);
      });
    }

    container.querySelectorAll('[data-open-diff]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = el.getAttribute('data-open-diff');
        var found = st.auditLogs.find(function (l) { return l.id === id; });
        if (found) UI.openJsonDiffDrawer(found);
      });
    });

    var exportBtn = container.querySelector('[data-export-audit-csv]');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var rows = filtered.map(function (l) {
          var t = Store.getTenant(l.tenantId);
          return [
            l.id,
            l.timestamp,
            t ? t.name : l.tenantId,
            l.actor,
            l.actorRole,
            l.ip,
            l.env,
            l.category,
            l.action,
            l.resource,
            l.outcome,
            l.summary,
            JSON.stringify(l.diff || {})
          ];
        });
        UI.exportCsv(
          'audit-log-' + activeTenant.slug + '.csv',
          ['event_id', 'timestamp_utc', 'organization', 'actor', 'actor_role', 'source_ip', 'environment', 'category', 'action', 'resource', 'outcome', 'summary', 'diff_json'],
          rows
        );
      });
    }
  }

  global.LOAM_VIEWS.audit = renderAudit;
})(window);
