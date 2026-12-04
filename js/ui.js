/* ==========================================================================
   Loam — Shared o03 SaaS UI Primitives, Chrome, Drawers, Cmd+K Palette & CSV
   1.5px stroke SVGs · Split-capsule CTAs · Collapsible Left Sidebar · Org Switcher
   JSON Diff Viewer Drawer · Typed-Name Confirmation Modal · RFC-4180 CSV Export
   ========================================================================== */

(function (global) {
  'use strict';

  var toastTimer = null;

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var ICON_PATHS = {
    overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    analytics: '<path d="M4 19.5h16"/><path d="M7 16v-5"/><path d="M12 16V7"/><path d="M17 16v-8"/>',
    tenants: '<path d="M4 20V6.5A1.5 1.5 0 0 1 5.5 5h7A1.5 1.5 0 0 1 14 6.5V20"/><path d="M14 10h4.5A1.5 1.5 0 0 1 20 11.5V20"/><path d="M2.5 20h19"/><path d="M8 9h2M8 13h2M16.5 14h1"/>',
    users: '<circle cx="9.5" cy="8.5" r="3.2"/><path d="M3.5 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9.5" r="2.3"/><path d="M16.5 14.5a4.5 4.5 0 0 1 4 4.5"/>',
    flags: '<path d="M5 4v16"/><path d="M5 5h11l-2.2 4.5L16 14H5"/>',
    audit: '<path d="M12 3l7 3v5.5c0 4.4-3 7.8-7 9.5-4-1.7-7-5.1-7-9.5V6l7-3z"/><path d="M9.5 12l2 2 3.5-4"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.4M12 18.6V21M4.6 7.5l2.1 1.2M17.3 15.3l2.1 1.2M4.6 16.5l2.1-1.2M17.3 8.7l2.1-1.2"/>',
    arrow: '<path d="M4 12h15"/><path d="M13 6l6 6-6 6"/>',
    arrowLeft: '<path d="M20 12H5"/><path d="M11 6l-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M5.5 15.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h9a1.5 1.5 0 0 1 1.5 1.5v.5"/>',
    download: '<path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M4.5 19.5h15"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>',
    menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
    spark: '<path d="M12 3l1.9 6.1L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-1.9L12 3z"/>',
    alert: '<path d="M12 4L3.5 19h17L12 4z"/><path d="M12 10v4"/><circle cx="12" cy="16.5" r="0.6" fill="currentColor"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/>',
    trash: '<path d="M4.5 7h15"/><path d="M9.5 4.5h5"/><path d="M7 7l1 12.5h8L17 7"/>',
    refresh: '<path d="M4.5 12a7.5 7.5 0 0 1 13-5.2L20 9.5"/><path d="M20 4.5v5h-5"/><path d="M19.5 12a7.5 7.5 0 0 1-13 5.2L4 14.5"/><path d="M4 19.5v-5h5"/>',
    sort: '<path d="M8 9l4-4 4 4"/><path d="M16 15l-4 4-4-4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    sliders: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="var(--moss)"/><circle cx="15" cy="12" r="2" fill="var(--moss)"/><circle cx="10" cy="17" r="2" fill="var(--moss)"/>',
    code: '<path d="M8 7l-4.5 5L8 17"/><path d="M16 7l4.5 5-4.5 5"/><path d="M13.5 5.5l-3 13"/>',
    billing: '<rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="M3 10h18"/><path d="M7 14.5h4"/>',
    plug: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0V8z"/><path d="M12 17v4"/>',
    bell: '<path d="M18 10a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5"/><path d="M10.2 20a2 2 0 0 0 3.6 0"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17"/><path d="M8 3.5v3M16 3.5v3"/>',
    columns: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15M14.5 4.5v15"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.5M10 10h.5M13.5 10h.5M17 10h.5M8 14h8"/>',
    key: '<circle cx="8.5" cy="12" r="3.5"/><path d="M12 12h9"/><path d="M17.5 12v3M20.5 12v2.2"/>',
    logOut: '<path d="M10 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4"/><path d="M14.5 8l4.5 4-4.5 4"/><path d="M9 12h10"/>',
    bookmark: '<path d="M6 4.5h12v16l-6-4-6 4v-16z"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4.5 7l7.5 5.5L19.5 7"/>',
    inventory: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/><path d="M12 12L4 7.5"/>'
  };

  function icon(name, size) {
    var sz = size || 16;
    var path = ICON_PATHS[name] || ICON_PATHS.arrow;
    return (
      '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true">' + path + '</svg>'
    );
  }

  function splitCta(opts) {
    var o = opts || {};
    var variant = o.variant || 'chartreuse';
    var sizeClass = o.size === 'sm' ? ' split-cta--sm' : '';
    var extraClass = o.className ? ' ' + o.className : '';
    var attrs = o.attrs ? ' ' + o.attrs : '';
    var iconName = o.iconName || 'arrow';
    var inner =
      '<span class="split-cta__label">' + esc(o.label || 'Continue') + '</span>' +
      '<span class="split-cta__circle">' + icon(iconName, o.size === 'sm' ? 14 : 16) + '</span>';

    if (o.href) {
      return (
        '<a class="split-cta' + sizeClass + extraClass + '" data-variant="' + esc(variant) +
        '" href="' + esc(o.href) + '"' + attrs + '>' + inner + '</a>'
      );
    }
    return (
      '<button type="' + esc(o.type || 'button') + '" class="split-cta' + sizeClass + extraClass +
      '" data-variant="' + esc(variant) + '"' + attrs + '>' + inner + '</button>'
    );
  }

  function toast(msg, tone) {
    var host = document.getElementById('loam-toast-host');
    if (!host) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    var toneClass = tone ? ' toast--' + esc(tone) : '';
    host.innerHTML =
      '<div class="toast' + toneClass + '" role="status" aria-live="polite">' +
        '<div class="toast__row">' +
          '<span>' + esc(msg) + '</span>' +
          '<button type="button" class="icon-btn icon-btn--paper" data-close-toast aria-label="Dismiss notice">' +
            icon('close', 13) +
          '</button>' +
        '</div>' +
        '<div class="toast__track"><div class="toast__bar"></div></div>' +
      '</div>';

    var closeBtn = host.querySelector('[data-close-toast]');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        host.innerHTML = '';
        if (toastTimer) clearTimeout(toastTimer);
      });
    }

    toastTimer = setTimeout(function () {
      host.innerHTML = '';
      toastTimer = null;
    }, 3700);
  }

  function copyText(text, successMsg) {
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      toast(successMsg || 'Copied to clipboard', 'chartreuse');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast(successMsg || 'Copied to clipboard', 'chartreuse');
      }, fallback);
    } else {
      fallback();
    }
  }

  function formatMoney(n) {
    return 'QAR ' + Number(n || 0).toLocaleString('en-US');
  }

  function formatCompact(n) {
    var num = Number(n || 0);
    if (num >= 1000000) return (num / 1000000).toFixed(2).replace(/\.00$/, '') + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(num);
  }

  function formatTimestamp(iso) {
    if (!iso) return '—';
    return String(iso).replace('T', ' ').replace('Z', ' UTC');
  }

  function closeModal() {
    var root = document.getElementById('loam-modal-root');
    if (!root) return;
    root.classList.remove('is-open', 'is-drawer', 'is-palette');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  }

  function openModal(html, opts) {
    var root = document.getElementById('loam-modal-root');
    if (!root) return null;
    var o = opts || {};
    root.classList.remove('is-drawer', 'is-palette');
    var wideClass = o.wide ? ' modal-panel--wide' : '';
    var toneClass = o.paper ? ' modal-panel--paper' : '';
    var titleHtml = o.title
      ? '<div class="modal-head">' +
          '<h2 class="title-md">' + esc(o.title) + '</h2>' +
          '<button type="button" class="icon-btn ' + (o.paper ? 'icon-btn--paper' : 'icon-btn--dark') + '" data-close-modal aria-label="Close modal">' +
            icon('close', 15) +
          '</button>' +
        '</div>'
      : '';

    root.innerHTML =
      '<div class="modal-scrim" data-close-modal></div>' +
      '<div class="modal-panel' + wideClass + toneClass + '" role="dialog" aria-modal="true" aria-label="' + esc(o.title || 'Dialog') + '">' +
        titleHtml +
        '<div class="modal-body">' + html + '</div>' +
      '</div>';

    root.classList.add('is-open');
    root.setAttribute('aria-hidden', 'false');

    root.querySelectorAll('[data-close-modal]').forEach(function (el) {
      el.addEventListener('click', closeModal);
    });

    return root.querySelector('.modal-panel');
  }

  function openDrawer(html, opts) {
    var root = document.getElementById('loam-modal-root');
    if (!root) return null;
    var o = opts || {};
    root.classList.remove('is-palette');
    root.classList.add('is-drawer', 'is-open');
    root.setAttribute('aria-hidden', 'false');

    root.innerHTML =
      '<div class="modal-scrim" data-close-modal></div>' +
      '<aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="' + esc(o.title || 'Inspector Drawer') + '">' +
        '<div class="modal-head">' +
          '<h2 class="title-md">' + esc(o.title || 'Details') + '</h2>' +
          '<button type="button" class="icon-btn icon-btn--dark" data-close-modal aria-label="Close drawer">' +
            icon('close', 15) +
          '</button>' +
        '</div>' +
        '<div class="stack-md" style="flex:1 1 auto;">' + html + '</div>' +
      '</aside>';

    root.querySelectorAll('[data-close-modal]').forEach(function (el) {
      el.addEventListener('click', closeModal);
    });

    return root.querySelector('.drawer-panel');
  }

  /**
   * Confirmation modal requiring exact typed resource name before unlocking submit.
   */
  function openConfirmModal(opts) {
    var o = opts || {};
    var target = String(o.resourceName || 'confirm');
    var html =
      '<div class="stack-md">' +
        '<p class="body-muted">' + esc(o.description || 'This action is irreversible and will be recorded in the immutable security audit log.') + '</p>' +
        '<div class="card-soil stack-xs">' +
          '<span class="caps-label">Type the exact resource identifier to confirm</span>' +
          '<span class="mono" style="color:var(--terracotta);font-size:15px;font-weight:600;">' + esc(target) + '</span>' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="loam-confirm-input" class="caps-label">Confirm identifier</label>' +
          '<input id="loam-confirm-input" class="pill-input mono" type="text" placeholder="' + esc(target) + '" autocomplete="off" />' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          splitCta({
            label: o.confirmLabel || 'Confirm Action',
            variant: o.variant || 'terracotta',
            attrs: 'id="loam-confirm-submit" disabled'
          }) +
        '</div>' +
      '</div>';

    var panel = openModal(html, {
      title: o.title || 'Confirm Destructive Action',
      meta: 'Protected Safeguard · Audit Logged'
    });
    if (!panel) return;

    var input = panel.querySelector('#loam-confirm-input');
    var submit = panel.querySelector('#loam-confirm-submit');

    if (input && submit) {
      input.focus();
      input.addEventListener('input', function () {
        var matched = input.value.trim() === target;
        submit.disabled = !matched;
      });
      submit.addEventListener('click', function () {
        if (input.value.trim() !== target) return;
        closeModal();
        if (typeof o.onConfirm === 'function') o.onConfirm();
      });
    }
  }

  /**
   * JSON Diff Viewer Slide-Over Drawer for immutable audit events.
   */
  function buildDiffLines(beforeObj, afterObj) {
    var bStr = beforeObj === null || beforeObj === undefined ? 'null' : JSON.stringify(beforeObj, null, 2);
    var aStr = afterObj === null || afterObj === undefined ? 'null' : JSON.stringify(afterObj, null, 2);
    var bLines = bStr.split('\n');
    var aLines = aStr.split('\n');
    var out = [];

    bLines.forEach(function (line) {
      var unchanged = aLines.indexOf(line) !== -1;
      out.push({
        type: unchanged ? 'ctx' : 'removed',
        sign: unchanged ? ' ' : '-',
        text: line
      });
    });

    aLines.forEach(function (line) {
      if (bLines.indexOf(line) === -1) {
        out.push({ type: 'added', sign: '+', text: line });
      }
    });

    return out;
  }

  function openJsonDiffDrawer(auditEntry) {
    if (!auditEntry) return;
    var tenant = global.LoamStore.getTenant(auditEntry.tenantId);
    var diffLines = buildDiffLines(auditEntry.diff && auditEntry.diff.before, auditEntry.diff && auditEntry.diff.after);
    var outcomeChip = auditEntry.outcome === 'success'
      ? '<span class="chip chip--chartreuse">Success</span>'
      : '<span class="chip chip--terracotta">' + esc(auditEntry.outcome) + '</span>';

    var diffHtml = diffLines.map(function (l) {
      return (
        '<div class="diff-line diff-line--' + l.type + '">' +
          '<span class="diff-sign">' + esc(l.sign) + '</span>' +
          '<span>' + esc(l.text) + '</span>' +
        '</div>'
      );
    }).join('');

    var payloadJson = JSON.stringify(auditEntry, null, 2);

    var html =
      '<div class="row-center">' +
        outcomeChip +
        '<span class="chip">' + esc(auditEntry.env) + '</span>' +
        '<span class="chip">' + esc(auditEntry.category) + '</span>' +
      '</div>' +
      '<p class="body-text">' + esc(auditEntry.summary) + '</p>' +
      '<div class="card-soil grid-2" style="gap:14px;">' +
        '<div class="stack-xs"><span class="caps-label">Actor</span><span class="body-text">' + esc(auditEntry.actor) + '</span><span class="body-sm">' + esc(auditEntry.actorRole) + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">Organization</span><span class="body-text">' + esc(tenant ? tenant.name : auditEntry.tenantId) + '</span><span class="body-sm mono">' + esc(auditEntry.resource) + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">Source IP</span><span class="mono" style="font-size:14px;">' + esc(auditEntry.ip) + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">Timestamp</span><span class="mono" style="font-size:13px;">' + esc(formatTimestamp(auditEntry.timestamp)) + '</span></div>' +
      '</div>' +
      '<div class="stack-xs">' +
        '<div class="row-between" style="align-items:center;">' +
          '<span class="caps-label">Resource State Diff (Before / After)</span>' +
          '<button type="button" class="pill-btn pill-btn--sm" data-copy-diff>' + icon('copy', 13) + '<span>Copy JSON</span></button>' +
        '</div>' +
        '<div class="diff-block">' + diffHtml + '</div>' +
      '</div>' +
      '<div class="stack-xs">' +
        '<span class="caps-label">Immutable Event Envelope</span>' +
        '<pre class="diff-block" style="margin:0;max-height:200px;">' + esc(payloadJson) + '</pre>' +
      '</div>';

    var drawer = openDrawer(html, {
      title: auditEntry.action,
      meta: 'Audit Event · ' + auditEntry.id
    });

    if (drawer) {
      var copyBtn = drawer.querySelector('[data-copy-diff]');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          copyText(payloadJson, 'Copied audit event JSON envelope');
        });
      }
    }
  }

  /**
   * RFC-4180 Compliant CSV Export
   */
  function csvEscapeField(val) {
    var str = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportCsv(filename, headers, rows) {
    var lines = [headers.map(csvEscapeField).join(',')];
    rows.forEach(function (r) {
      lines.push(r.map(csvEscapeField).join(','));
    });
    var csvBody = lines.join('\r\n') + '\r\n';
    var blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported ' + rows.length + ' rows to ' + filename + ' (RFC-4180 CSV)', 'chartreuse');
  }

  function exportJson(filename, data) {
    var jsonBody = JSON.stringify(data, null, 2) + '\n';
    var blob = new Blob([jsonBody], { type: 'application/json;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported non-transferable policy to PC (' + filename + ')', 'chartreuse');
  }

  /**
   * Global Cmd+K Command Palette
   */
  function openCommandPalette() {
    var root = document.getElementById('loam-modal-root');
    if (!root) return;
    root.classList.remove('is-drawer');
    root.classList.add('is-palette', 'is-open');
    root.setAttribute('aria-hidden', 'false');

    root.innerHTML =
      '<div class="modal-scrim" data-close-modal></div>' +
      '<div class="palette-panel" role="dialog" aria-modal="true" aria-label="Command palette">' +
        '<div class="palette-input-wrap">' +
          icon('search', 18) +
          '<input id="loam-palette-input" class="palette-input" type="text" placeholder="Jump to view, switch workspace, or inspect audit..." autocomplete="off" />' +
          '<span class="kbd-tag">ESC</span>' +
        '</div>' +
        '<div id="loam-palette-list" class="palette-list"></div>' +
        '<div class="palette-foot">' +
          '<span>↑↓ Navigate · Enter Execute</span>' +
          '<span class="mono">Command Palette</span>' +
        '</div>' +
      '</div>';

    root.querySelectorAll('[data-close-modal]').forEach(function (el) {
      el.addEventListener('click', closeModal);
    });

    var input = root.querySelector('#loam-palette-input');
    var listEl = root.querySelector('#loam-palette-list');
    var highlighted = 0;
    var flatItems = [];

    function buildItems(query) {
      var q = (query || '').trim().toLowerCase();
      var st = global.LoamStore.getState();
      var groups = [];

      /* Navigation */
      var navItems = global.LoamStore.NAV_ITEMS.filter(function (n) {
        return !q || (n.label + ' ' + n.section + ' ' + n.id).toLowerCase().indexOf(q) !== -1;
      }).map(function (n) {
        return {
          title: n.label,
          sub: 'View · ' + n.section,
          tag: n.shortcut,
          run: function () { global.LoamApp.navigate(n.id); }
        };
      });
      if (navItems.length) groups.push({ label: 'Views', items: navItems });

      /* Switch Workspace */
      var orgItems = st.tenants.filter(function (t) {
        return !q || (t.name + ' ' + t.plan + ' ' + t.slug + ' switch tenant org').toLowerCase().indexOf(q) !== -1;
      }).map(function (t) {
        var isActive = global.LoamStore.getActiveTenant().id === t.id;
        return {
          title: 'Switch to ' + t.name,
          sub: t.plan + ' · ' + formatMoney(t.mrr) + '/mo · ' + t.region,
          tag: isActive ? 'Active' : 'Switch',
          run: function () {
            global.LoamStore.switchTenant(t.id);
            global.LoamApp.rerender();
            toast('Active workspace switched to ' + t.name, 'chartreuse');
          }
        };
      });
      if (orgItems.length) groups.push({ label: 'Organizations & Tenants', items: orgItems });

      /* Quick Actions */
      var actions = [
        {
          title: 'Prepare Quote / Invoice with Gemini AI',
          sub: 'Auto-generate itemized QAR hardware + installation quote from job description',
          tag: 'Gemini AI',
          run: function () {
            if (global.LoamApp && typeof global.LoamApp.openGeminiQuoteFromMail === 'function') {
              global.LoamApp.openGeminiQuoteFromMail({ docType: 'quote', promptText: '' });
            } else {
              global.LoamApp.navigate('billing');
            }
          }
        },
        {
          title: 'Open Gate Hardware Inventory',
          sub: 'Track Salwa Road warehouse & service van motors, barriers, and spares',
          tag: 'Inventory',
          run: function () {
            global.LoamApp.navigate('inventory');
          }
        },
        {
          title: 'Open Gmail Backend Mail Dashboard',
          sub: 'Read, search, triage, and reply to service & AMC correspondence',
          tag: 'Gmail API',
          run: function () {
            global.LoamApp.navigate('mail');
          }
        },
        {
          title: 'AI Audit: Show failed permission changes (7d)',
          sub: 'Runs natural-language forensic query on Audit Log',
          tag: 'AI Assist',
          run: function () {
            global.LoamApp.setPendingAuditQuery('Show failed permission changes from the last 7 days');
            global.LoamApp.navigate('audit');
          }
        },
        {
          title: 'Export Full Audit Log (RFC-4180 CSV)',
          sub: 'Downloads all ' + st.auditLogs.length + ' immutable security events',
          tag: 'CSV',
          run: function () {
            exportCsv(
              'audit-log.csv',
              ['id', 'timestamp', 'tenantId', 'actor', 'actorRole', 'ip', 'env', 'category', 'action', 'resource', 'outcome', 'summary'],
              st.auditLogs.map(function (l) {
                return [l.id, l.timestamp, l.tenantId, l.actor, l.actorRole, l.ip, l.env, l.category, l.action, l.resource, l.outcome, l.summary];
              })
            );
          }
        },
        {
          title: 'Export Non-Transferable Policy (.qa/.gov) to PC',
          sub: 'Downloads signed non-transferable site policy JSON for the active workspace',
          tag: 'Policy PC',
          run: function () {
            var active = global.LoamStore.getActiveTenant();
            var bundle = global.LoamStore.buildNonTransferablePolicyExport(active.id);
            var fname = 'comunello-qatar-policy-' + (active.slug || active.id) + '.json';
            exportJson(fname, bundle);
            global.LoamStore.recordAudit({
              tenantId: active.id,
              category: 'settings',
              action: 'policy.export.pc',
              resource: 'policy:' + (bundle && bundle.policyId ? bundle.policyId : active.slug),
              summary: 'Exported non-transferable policy bundle (' + fname + ') to local PC.',
              diff: { before: null, after: { filename: fname, policyChecksum: bundle && bundle.policyChecksum, nonTransferable: true } }
            });
          }
        }
      ].filter(function (a) {
        return !q || (a.title + ' ' + a.sub + ' ' + a.tag).toLowerCase().indexOf(q) !== -1;
      });
      if (actions.length) groups.push({ label: 'Quick Actions', items: actions });

      /* Feature Flags */
      var flagItems = st.featureFlags.filter(function (f) {
        return q && (f.key + ' ' + f.name + ' flag').toLowerCase().indexOf(q) !== -1;
      }).slice(0, 4).map(function (f) {
        return {
          title: f.name,
          sub: f.key + ' · Rollout ' + f.rolloutPercent + '%',
          tag: 'Flag',
          run: function () { global.LoamApp.navigate('flags'); }
        };
      });
      if (flagItems.length) groups.push({ label: 'Feature Flags', items: flagItems });

      return groups;
    }

    function renderPalette(query) {
      var groups = buildItems(query);
      flatItems = [];
      if (!groups.length) {
        listEl.innerHTML = '<div class="body-muted" style="padding:24px;text-align:center;">No commands matched "' + esc(query) + '".</div>';
        return;
      }

      var idx = 0;
      listEl.innerHTML = groups.map(function (g) {
        var rows = g.items.map(function (item) {
          var myIdx = idx++;
          flatItems.push(item);
          return (
            '<button type="button" class="palette-item' + (myIdx === highlighted ? ' is-highlighted' : '') + '" data-pal-idx="' + myIdx + '">' +
              '<div class="stack-xs" style="gap:2px;min-width:0;">' +
                '<span style="font-size:14px;font-weight:600;">' + esc(item.title) + '</span>' +
                '<span class="palette-item__sub">' + esc(item.sub) + '</span>' +
              '</div>' +
              '<span class="kbd-tag" style="color:inherit;border-color:currentColor;opacity:0.65;">' + esc(item.tag) + '</span>' +
            '</button>'
          );
        }).join('');
        return '<div class="palette-group-label">' + esc(g.label) + '</div>' + rows;
      }).join('');

      listEl.querySelectorAll('[data-pal-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = parseInt(btn.getAttribute('data-pal-idx'), 10);
          var chosen = flatItems[i];
          closeModal();
          if (chosen && chosen.run) chosen.run();
        });
      });
    }

    renderPalette('');
    if (input) {
      input.focus();
      input.addEventListener('input', function () {
        highlighted = 0;
        renderPalette(input.value);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (flatItems.length) {
            highlighted = (highlighted + 1) % flatItems.length;
            renderPalette(input.value);
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (flatItems.length) {
            highlighted = (highlighted - 1 + flatItems.length) % flatItems.length;
            renderPalette(input.value);
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          var chosen = flatItems[highlighted];
          if (chosen && chosen.run) {
            closeModal();
            chosen.run();
          }
        }
      });
    }
  }

  /**
   * Top-Bar Notification Center Slide-Over Drawer
   */
  function openNotificationsDrawer() {
    var Store = global.LoamStore;
    var activeFilter = 'All';

    function buildHtml() {
      var st = Store.getState();
      var unread = st.notifications.filter(function (n) { return !n.read; }).length;
      var items = st.notifications.filter(function (n) {
        return activeFilter === 'All' || n.category === activeFilter;
      });

      return (
        '<div class="row-between" style="align-items:center;">' +
          '<div class="segmented">' +
            ['All', 'Security', 'Delivery', 'Billing'].map(function (cat) {
              return '<button type="button" class="segmented__tab' + (activeFilter === cat ? ' is-active' : '') + '" data-not-cat="' + cat + '">' + cat + '</button>';
            }).join('') +
          '</div>' +
          (unread > 0
            ? '<button type="button" class="pill-btn pill-btn--sm" data-not-read-all>Mark All Read (' + unread + ')</button>'
            : '<span class="body-sm">All caught up</span>') +
        '</div>' +
        (items.length
          ? '<div class="stack-sm">' + items.map(function (n) {
              var catTone = n.category === 'Security' ? 'chip--terracotta' : (n.category === 'Billing' ? 'chip--lilac' : 'chip--chartreuse');
              return (
                '<div class="card-soil stack-xs notif-item' + (n.read ? ' is-read' : '') + '" data-not-jump="' + esc(n.id) + '">' +
                  '<div class="row-between" style="align-items:center;">' +
                    '<span class="chip ' + catTone + '">' + esc(n.category) + '</span>' +
                    '<span class="body-sm mono" style="font-size:11px;">' + esc(formatTimestamp(n.timestamp).slice(5, 16)) + '</span>' +
                  '</div>' +
                  '<div style="font-weight:700;font-size:14.5px;color:var(--bone);">' + esc(n.title) + '</div>' +
                  '<p class="body-sm">' + esc(n.detail) + '</p>' +
                  '<div class="row-between" style="align-items:center;padding-top:4px;">' +
                    '<span class="body-sm" style="color:var(--chartreuse);font-weight:600;">Open in ' + esc(n.targetRoute) + ' →</span>' +
                    (!n.read ? '<button type="button" class="pill-btn pill-btn--sm" data-not-mark="' + esc(n.id) + '">Mark Read</button>' : '') +
                  '</div>' +
                '</div>'
              );
            }).join('') + '</div>'
          : '<div class="empty-state"><div class="body-muted">No notifications in this category.</div></div>')
      );
    }

    function renderIntoDrawer() {
      var drawer = openDrawer(buildHtml(), { title: 'Notifications' });
      if (!drawer) return;

      drawer.querySelectorAll('[data-not-cat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeFilter = btn.getAttribute('data-not-cat');
          renderIntoDrawer();
        });
      });

      var readAll = drawer.querySelector('[data-not-read-all]');
      if (readAll) {
        readAll.addEventListener('click', function () {
          Store.markAllNotificationsRead();
          global.LoamApp.rerender();
          renderIntoDrawer();
          toast('Marked all notifications as read', 'chartreuse');
        });
      }

      drawer.querySelectorAll('[data-not-mark]').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          Store.markNotificationRead(btn.getAttribute('data-not-mark'));
          global.LoamApp.rerender();
          renderIntoDrawer();
        });
      });

      drawer.querySelectorAll('[data-not-jump]').forEach(function (card) {
        card.addEventListener('click', function () {
          var id = card.getAttribute('data-not-jump');
          var n = Store.getState().notifications.find(function (x) { return x.id === id; });
          if (!n) return;
          Store.markNotificationRead(id);
          closeModal();
          global.LoamApp.navigate(n.targetRoute || 'overview');
        });
      });
    }

    renderIntoDrawer();
  }

  /**
   * Keyboard Shortcuts Cheat-Sheet Modal (?)
   */
  function openShortcutsModal() {
    var Store = global.LoamStore;
    var globalKeys = [
      { keys: '⌘ K', desc: 'Open Global Command Palette' },
      { keys: '[', desc: 'Collapse / Expand Left Sidebar' },
      { keys: '?', desc: 'Open Keyboard Shortcuts Reference' },
      { keys: 'ESC', desc: 'Close Active Modal, Drawer, or Popover' }
    ];

    var html =
      '<div class="stack-md">' +
        '<div class="stack-xs">' +
          '<span class="caps-label">Global Shell Controls</span>' +
          '<div class="dense-list">' +
            globalKeys.map(function (item) {
              return (
                '<div class="row-between" style="align-items:center;padding:10px 0;border-bottom:1px solid var(--hairline);">' +
                  '<span class="body-text" style="font-size:14.5px;">' + esc(item.desc) + '</span>' +
                  '<span class="kbd-tag">' + esc(item.keys) + '</span>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="stack-xs">' +
          '<span class="caps-label">Quick Navigation Chords (Press G then key)</span>' +
          '<div class="grid-2" style="gap:10px;">' +
            Store.NAV_ITEMS.map(function (n) {
              return (
                '<div class="row-between" style="align-items:center;padding:9px 12px;border-radius:12px;background:var(--soil);border:1px solid var(--hairline);">' +
                  '<span style="font-size:13.5px;font-weight:600;">' + esc(n.label) + '</span>' +
                  '<span class="kbd-tag">' + esc(n.shortcut) + '</span>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>';

    openModal(html, { title: 'Keyboard Shortcuts' });
  }

  /**
   * Operator Account & Active Sessions Slide-Over Drawer
   */
  function openAccountDrawer() {
    var Store = global.LoamStore;

    function renderIntoDrawer() {
      var st = Store.getState();
      var op = st.operator;
      var html =
        '<div class="card-soil row-center" style="gap:14px;border:1px solid var(--hairline);">' +
          '<span class="avatar-circle" style="width:48px;height:48px;flex:0 0 48px;">' +
            '<img src="' + esc(op.avatar) + '" alt="' + esc(op.name) + '" referrerPolicy="no-referrer" />' +
          '</span>' +
          '<div class="stack-xs" style="gap:2px;">' +
            '<span style="font-weight:700;font-size:16px;">' + esc(op.name) + '</span>' +
            '<span class="body-sm mono">' + esc(op.email) + '</span>' +
            '<span class="body-sm">' + esc(op.role) + ' · Hardware 2FA Active</span>' +
          '</div>' +
        '</div>' +

        '<div class="stack-sm">' +
          '<div class="row-between" style="align-items:center;">' +
            '<span class="caps-label">Active Operator Sessions (' + st.operatorSessions.length + ')</span>' +
            '<span class="body-sm mono">' + esc(op.ip) + '</span>' +
          '</div>' +
          '<div class="stack-xs">' +
            st.operatorSessions.map(function (s) {
              return (
                '<div class="card-soil row-between" style="align-items:center;padding:14px 16px;border:1px solid var(--hairline);">' +
                  '<div class="stack-xs" style="gap:2px;">' +
                    '<div class="row-center" style="gap:8px;">' +
                      '<span style="font-weight:700;font-size:14px;">' + esc(s.device) + '</span>' +
                      (s.current ? '<span class="chip chip--chartreuse">Current</span>' : '') +
                    '</div>' +
                    '<span class="body-sm mono">' + esc(s.location) + ' · ' + esc(s.ip) + ' · ' + esc(s.lastActive) + '</span>' +
                  '</div>' +
                  (!s.current
                    ? '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-revoke-session="' + esc(s.id) + '">Revoke</button>'
                    : '') +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:16px;border-top:1px solid var(--hairline);">' +
          '<button type="button" class="pill-btn pill-btn--sm" data-open-shortcuts-from-acc>' + icon('keyboard', 13) + '<span>Shortcuts</span></button>' +
          '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-acc-signout>' + icon('logOut', 13) + '<span>Sign Out</span></button>' +
        '</div>';

      var drawer = openDrawer(html, { title: 'Operator Account' });
      if (!drawer) return;

      drawer.querySelectorAll('[data-revoke-session]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          Store.revokeSession(btn.getAttribute('data-revoke-session'));
          toast('Revoked operator session (recorded in Audit Log)', 'terracotta');
          renderIntoDrawer();
        });
      });

      var scBtn = drawer.querySelector('[data-open-shortcuts-from-acc]');
      if (scBtn) {
        scBtn.addEventListener('click', function () {
          openShortcutsModal();
        });
      }

      var signOutBtn = drawer.querySelector('[data-acc-signout]');
      if (signOutBtn) {
        signOutBtn.addEventListener('click', function () {
          openConfirmModal({
            title: 'Sign Out of Operator Console',
            resourceName: op.email,
            description: 'Confirm your operator email to terminate this session and clear temporary impersonation tokens.',
            confirmLabel: 'Sign Out',
            variant: 'terracotta',
            onConfirm: function () {
              Store.stopImpersonation();
              global.LoamApp.rerender();
              toast('Operator session lock verified for ' + op.email, 'paper');
            }
          });
        });
      }
    }

    renderIntoDrawer();
  }

  /**
   * Multi-Step Tenant Onboarding Wizard Modal (4 Steps)
   */
  function openOnboardingWizard(onCreated) {
    var Store = global.LoamStore;
    var step = 1;
    var draft = {
      name: '',
      plan: 'Scale',
      region: 'qa-doha-01',
      domain: '',
      ssoProvider: 'SAML 2.0 Identity Provider',
      ssoEnforced: true,
      mfaRequired: true,
      inviteEmail: '',
      inviteRoleId: 'role_sec_admin'
    };
    var errorMsg = '';

    var steps = [
      { num: 1, label: 'Site Details' },
      { num: 2, label: 'Domain & SSO' },
      { num: 3, label: 'Initial Team' },
      { num: 4, label: 'Review' }
    ];

    function renderStep() {
      var st = Store.getState();
      var stepperHtml =
        '<div class="wizard-stepper" role="list">' +
          steps.map(function (s) {
            var cls = s.num === step ? ' is-current' : (s.num < step ? ' is-done' : '');
            return (
              '<div class="wizard-step' + cls + '" role="listitem">' +
                '<span class="wizard-step__num">' + (s.num < step ? icon('check', 12) : s.num) + '</span>' +
                '<span class="wizard-step__label">' + esc(s.label) + '</span>' +
              '</div>'
            );
          }).join('') +
        '</div>';

      var errHtml = errorMsg
        ? '<div class="field-error-banner" role="alert">' + icon('alert', 15) + '<span>' + esc(errorMsg) + '</span></div>'
        : '';

      var body = '';
      if (step === 1) {
        body =
          '<div class="stack-md">' +
            '<div class="field-group">' +
              '<label for="wiz-name" class="caps-label">Site / Compound Name</label>' +
              '<input id="wiz-name" class="pill-input" type="text" placeholder="e.g. West Bay Diplomatic Compound" value="' + esc(draft.name) + '" />' +
            '</div>' +
            '<div class="grid-2">' +
              '<div class="field-group">' +
                '<label for="wiz-plan" class="caps-label">AMC Tier</label>' +
                '<select id="wiz-plan" class="select-input">' +
                  '<option value="Enterprise"' + (draft.plan === 'Enterprise' ? ' selected' : '') + '>Enterprise (QAR 6,400/mo · 60 seats)</option>' +
                  '<option value="Scale"' + (draft.plan === 'Scale' ? ' selected' : '') + '>Scale (QAR 2,800/mo · 30 seats)</option>' +
                  '<option value="Growth"' + (draft.plan === 'Growth' ? ' selected' : '') + '>Growth (QAR 950/mo · 15 seats)</option>' +
                '</select>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="wiz-region" class="caps-label">Qatar Zone</label>' +
                '<select id="wiz-region" class="select-input">' +
                  '<option value="qa-doha-01"' + (draft.region === 'qa-doha-01' ? ' selected' : '') + '>qa-doha-01 (Doha / The Pearl)</option>' +
                  '<option value="qa-lusail-01"' + (draft.region === 'qa-lusail-01' ? ' selected' : '') + '>qa-lusail-01 (Lusail City)</option>' +
                  '<option value="qa-wakrah-01"' + (draft.region === 'qa-wakrah-01' ? ' selected' : '') + '>qa-wakrah-01 (Al Wakrah)</option>' +
                  '<option value="qa-rayyan-01"' + (draft.region === 'qa-rayyan-01' ? ' selected' : '') + '>qa-rayyan-01 (Al Rayyan)</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
          '</div>';
      } else if (step === 2) {
        var slugGuess = draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
        body =
          '<div class="stack-md">' +
            '<div class="field-group">' +
              '<label for="wiz-domain" class="caps-label">Primary Site Domain</label>' +
              '<input id="wiz-domain" class="pill-input mono" type="text" placeholder="' + esc(slugGuess) + '.comunelloqatar.com" value="' + esc(draft.domain) + '" />' +
            '</div>' +
            '<div class="field-group">' +
              '<label for="wiz-idp" class="caps-label">Identity Provider (SSO)</label>' +
              '<select id="wiz-idp" class="select-input">' +
                ['SAML 2.0 Identity Provider', 'OIDC Enterprise Federation', 'Directory Sync (SCIM 2.0)', 'Not Configured'].map(function (idp) {
                  return '<option value="' + esc(idp) + '"' + (draft.ssoProvider === idp ? ' selected' : '') + '>' + esc(idp) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div class="card-soil stack-sm" style="border:1px solid var(--hairline);">' +
              '<div class="row-between" style="align-items:center;">' +
                '<div><div style="font-weight:700;font-size:14px;">Enforce SSO Sign-In</div><div class="body-sm">Require IdP authentication for all invited seats</div></div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (draft.ssoEnforced ? 'true' : 'false') + '" data-wiz-toggle="ssoEnforced"></button>' +
              '</div>' +
              '<div style="height:1px;background:var(--hairline);"></div>' +
              '<div class="row-between" style="align-items:center;">' +
                '<div><div style="font-weight:700;font-size:14px;">Require 2FA / Hardware MFA</div><div class="body-sm">Mandate MFA for RBAC and feature flag changes</div></div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (draft.mfaRequired ? 'true' : 'false') + '" data-wiz-toggle="mfaRequired"></button>' +
              '</div>' +
            '</div>' +
          '</div>';
      } else if (step === 3) {
        body =
          '<div class="stack-md">' +
            '<p class="body-muted">Optionally invite a founding administrator right away. They will receive a signed workspace invite link on launch.</p>' +
            '<div class="field-group">' +
              '<label for="wiz-inv-email" class="caps-label">Admin Email (Optional)</label>' +
              '<input id="wiz-inv-email" class="pill-input" type="email" placeholder="security@workspace.example" value="' + esc(draft.inviteEmail) + '" />' +
            '</div>' +
            '<div class="field-group">' +
              '<label for="wiz-inv-role" class="caps-label">Assigned Role</label>' +
              '<select id="wiz-inv-role" class="select-input">' +
                st.roles.map(function (r) {
                  return '<option value="' + esc(r.id) + '"' + (draft.inviteRoleId === r.id ? ' selected' : '') + '>' + esc(r.name) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
          '</div>';
      } else {
        var slugPreview = draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
        body =
          '<div class="card-soil grid-2" style="gap:16px;border:1px solid var(--hairline);">' +
            '<div class="stack-xs"><span class="caps-label">Organization</span><span style="font-weight:700;font-size:16px;">' + esc(draft.name) + '</span></div>' +
            '<div class="stack-xs"><span class="caps-label">Plan &amp; Region</span><span style="font-weight:600;">' + esc(draft.plan) + ' · ' + esc(draft.region) + '</span></div>' +
            '<div class="stack-xs"><span class="caps-label">Primary Domain</span><span class="mono" style="font-size:13px;">' + esc(draft.domain || ('console.' + slugPreview + '.example')) + '</span></div>' +
            '<div class="stack-xs"><span class="caps-label">Security Posture</span><span class="body-sm">' + esc(draft.ssoProvider) + ' · MFA ' + (draft.mfaRequired ? 'ON' : 'OFF') + '</span></div>' +
            (draft.inviteEmail
              ? '<div class="stack-xs" style="grid-column:1 / -1;"><span class="caps-label">Initial Invite</span><span class="mono" style="font-size:13px;color:var(--chartreuse);">' + esc(draft.inviteEmail) + ' (' + esc(Store.getRole(draft.inviteRoleId).name) + ')</span></div>'
              : '') +
          '</div>';
      }

      var footerHtml =
        '<div class="row-between" style="align-items:center;padding-top:10px;border-top:1px solid var(--hairline);">' +
          (step > 1
            ? '<button type="button" class="pill-btn" data-wiz-prev>' + icon('arrowLeft', 14) + '<span>Back</span></button>'
            : '<button type="button" class="pill-btn" data-close-modal>Cancel</button>') +
          (step < 4
            ? splitCta({ label: 'Continue', variant: 'chartreuse', attrs: 'data-wiz-next' })
            : splitCta({ label: 'Launch Organization', variant: 'chartreuse', iconName: 'check', attrs: 'data-wiz-launch' })) +
        '</div>';

      var panel = openModal('<div class="stack-md">' + stepperHtml + errHtml + body + footerHtml + '</div>', {
        title: 'Provision New Organization',
        wide: true
      });
      if (!panel) return;

      function syncFields() {
        if (step === 1) {
          var n = panel.querySelector('#wiz-name');
          var p = panel.querySelector('#wiz-plan');
          var r = panel.querySelector('#wiz-region');
          if (n) draft.name = n.value.trim();
          if (p) draft.plan = p.value;
          if (r) draft.region = r.value;
        } else if (step === 2) {
          var d = panel.querySelector('#wiz-domain');
          var i = panel.querySelector('#wiz-idp');
          if (d) draft.domain = d.value.trim();
          if (i) draft.ssoProvider = i.value;
        } else if (step === 3) {
          var em = panel.querySelector('#wiz-inv-email');
          var rl = panel.querySelector('#wiz-inv-role');
          if (em) draft.inviteEmail = em.value.trim();
          if (rl) draft.inviteRoleId = rl.value;
        }
      }

      panel.querySelectorAll('[data-wiz-toggle]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          syncFields();
          var k = btn.getAttribute('data-wiz-toggle');
          draft[k] = !draft[k];
          renderStep();
        });
      });

      var prevBtn = panel.querySelector('[data-wiz-prev]');
      if (prevBtn) {
        prevBtn.addEventListener('click', function () {
          syncFields();
          errorMsg = '';
          step = Math.max(1, step - 1);
          renderStep();
        });
      }

      var nextBtn = panel.querySelector('[data-wiz-next]');
      if (nextBtn) {
        nextBtn.addEventListener('click', function () {
          syncFields();
          if (step === 1 && draft.name.length < 2) {
            errorMsg = 'Enter an organization name (at least 2 characters) to continue.';
            renderStep();
            return;
          }
          if (step === 3 && draft.inviteEmail && draft.inviteEmail.indexOf('@') === -1) {
            errorMsg = 'Please enter a valid email address or leave the invite field blank.';
            renderStep();
            return;
          }
          errorMsg = '';
          step = Math.min(4, step + 1);
          renderStep();
        });
      }

      var launchBtn = panel.querySelector('[data-wiz-launch]');
      if (launchBtn) {
        launchBtn.addEventListener('click', function () {
          var created = Store.addTenant({
            name: draft.name,
            plan: draft.plan,
            region: draft.region,
            domain: draft.domain || undefined
          });
          Store.updateTenantSettings(created.id, {
            security: {
              ssoEnforced: draft.ssoEnforced,
              ssoProvider: draft.ssoProvider,
              mfaRequired: draft.mfaRequired
            }
          }, 'Applied initial SSO & MFA security policy during organization onboarding.');
          if (draft.inviteEmail) {
            var prevActive = Store.getState().activeTenantId;
            Store.getState().activeTenantId = created.id;
            Store.inviteMember(draft.inviteEmail, draft.inviteRoleId);
            Store.getState().activeTenantId = prevActive;
          }
          var chk = Store.getState().onboardingChecklist.items.find(function (i) { return i.id === 'chk_tenant'; });
          if (chk) chk.done = true;
          closeModal();
          global.LoamApp.rerender();
          toast('Provisioned "' + created.name + '" via onboarding wizard', 'chartreuse');
          if (typeof onCreated === 'function') onCreated(created);
        });
      }
    }

    renderStep();
  }

  /**
   * Reusable Table Pagination Footer Helper
   */
  function renderPagination(totalItems, page, pageSize) {
    var totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    var safePage = Math.max(1, Math.min(page, totalPages));
    var start = totalItems === 0 ? 0 : ((safePage - 1) * pageSize) + 1;
    var end = Math.min(totalItems, safePage * pageSize);

    return (
      '<div class="table-pagination">' +
        '<span class="body-sm tabular">Showing ' + start + '–' + end + ' of ' + totalItems + '</span>' +
        '<div class="row-center" style="gap:10px;">' +
          '<div class="row-center" style="gap:6px;">' +
            '<span class="body-sm">Rows</span>' +
            '<select class="select-input select-input--sm" style="width:auto;min-width:80px;" data-page-size>' +
              [5, 10, 25, 50].map(function (sz) {
                return '<option value="' + sz + '"' + (pageSize === sz ? ' selected' : '') + '>' + sz + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="row-center" style="gap:6px;">' +
            '<button type="button" class="pill-btn pill-btn--sm" data-page-nav="' + (safePage - 1) + '"' + (safePage <= 1 ? ' disabled' : '') + '>Prev</button>' +
            '<span class="body-sm mono" style="padding:0 6px;">' + safePage + ' / ' + totalPages + '</span>' +
            '<button type="button" class="pill-btn pill-btn--sm" data-page-nav="' + (safePage + 1) + '"' + (safePage >= totalPages ? ' disabled' : '') + '>Next</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /**
   * Reusable Custom Date Range Picker Control
   */
  function renderDateRangeControl(stateObj) {
    var label = stateObj.preset === 'custom' && stateObj.startDate && stateObj.endDate
      ? (stateObj.startDate + ' → ' + stateObj.endDate)
      : (stateObj.label || 'Last 14 Days');

    return (
      '<div class="popover-anchor" data-daterange-wrap>' +
        '<button type="button" class="pill-btn pill-btn--sm" data-daterange-trigger>' +
          icon('calendar', 13) +
          '<span class="mono" style="font-size:11.5px;">' + esc(label) + '</span>' +
          icon('chevronDown', 12) +
        '</button>' +
        '<div class="popover-panel" data-daterange-panel>' +
          '<div class="stack-sm">' +
            '<span class="caps-label">Quick Presets</span>' +
            '<div class="row-center" style="gap:6px;">' +
              [
                { id: '1', label: '24H' },
                { id: '7', label: '7D' },
                { id: '14', label: '14D' },
                { id: '30', label: '30D' },
                { id: 'all', label: 'All Time' }
              ].map(function (p) {
                return '<button type="button" class="pill-btn pill-btn--sm' + (stateObj.preset === p.id ? ' is-active' : '') + '" data-dr-preset="' + p.id + '">' + p.label + '</button>';
              }).join('') +
            '</div>' +
            '<div style="height:1px;background:var(--hairline);"></div>' +
            '<span class="caps-label">Custom Range</span>' +
            '<div class="grid-2" style="gap:8px;">' +
              '<input type="date" class="pill-input" style="height:34px;font-size:12px;padding:0 10px;" data-dr-start value="' + esc(stateObj.startDate || '2026-11-15') + '" />' +
              '<input type="date" class="pill-input" style="height:34px;font-size:12px;padding:0 10px;" data-dr-end value="' + esc(stateObj.endDate || '2026-11-29') + '" />' +
            '</div>' +
            '<button type="button" class="pill-btn pill-btn--sm is-active" data-dr-apply style="width:100%;">Apply Custom Dates</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function bindDateRangeControl(container, onChange) {
    var wrap = container.querySelector('[data-daterange-wrap]');
    if (!wrap) return;
    var trigger = wrap.querySelector('[data-daterange-trigger]');
    var panel = wrap.querySelector('[data-daterange-panel]');
    if (trigger && panel) {
      trigger.addEventListener('click', function (e) {
        e.stopPropagation();
        panel.classList.toggle('is-open');
      });
    }
    wrap.querySelectorAll('[data-dr-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-dr-preset');
        var labels = { '1': 'Last 24 Hours', '7': 'Last 7 Days', '14': 'Last 14 Days', '30': 'Last 30 Days', 'all': 'All Dates' };
        if (panel) panel.classList.remove('is-open');
        onChange({ preset: pid, label: labels[pid] || pid, startDate: '', endDate: '' });
      });
    });
    var applyBtn = wrap.querySelector('[data-dr-apply]');
    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        var s = wrap.querySelector('[data-dr-start]').value;
        var e = wrap.querySelector('[data-dr-end]').value;
        if (panel) panel.classList.remove('is-open');
        onChange({ preset: 'custom', label: (s && e ? s + ' → ' + e : 'Custom'), startDate: s, endDate: e });
      });
    }
  }

  /**
   * Reusable Loading Skeleton Primitive (for backend binding readiness)
   */
  function renderSkeletonRows(count) {
    var n = count || 4;
    var rows = [];
    for (var i = 0; i < n; i++) {
      rows.push(
        '<div class="skeleton-row">' +
          '<div class="skeleton-bar" style="width:28%;"></div>' +
          '<div class="skeleton-bar" style="width:42%;"></div>' +
          '<div class="skeleton-bar" style="width:16%;"></div>' +
        '</div>'
      );
    }
    return '<div class="stack-sm">' + rows.join('') + '</div>';
  }

  /**
   * Left Sidebar with Collapsible Rail, Org Switcher, Env Switcher & Operator Account Menu
   */
  function renderSidebar(activeRoute) {
    var Store = global.LoamStore;
    var st = Store.getState();
    var activeTenant = Store.getActiveTenant();
    var tenantMembers = Store.getTenantMembers(activeTenant.id);
    var pendingInvites = Store.getTenantInvitations(activeTenant.id);
    var failedAuditCount = st.auditLogs.filter(function (l) {
      return l.outcome === 'failed' || l.outcome === 'denied';
    }).length;
    var openAlerts = (st.alertHistory || []).filter(function (a) { return a.status === 'Open'; }).length;
    var lowStockCount = (st.inventory || []).filter(function (i) { return Number(i.qty) <= Number(i.minQty); }).length;
    var openQuotesCount = (st.quotes || []).filter(function (q) { return q.status !== 'Converted'; }).length;
    var unreadCount = (st.notifications || []).filter(function (n) { return !n.read; }).length;

    var counts = {
      inventory: lowStockCount > 0 ? lowStockCount + ' low' : (st.inventory || []).length,
      billing: openQuotesCount > 0 ? openQuotesCount : undefined,
      tenants: st.tenants.length,
      rbac: tenantMembers.length + pendingInvites.length,
      flags: st.featureFlags.length,
      audit: failedAuditCount > 0 ? failedAuditCount + '!' : st.auditLogs.length,
      alerts: openAlerts > 0 ? openAlerts : undefined
    };

    var sections = ['Workspace', 'Delivery', 'Governance', 'System'];
    var navHtml = sections.map(function (sec) {
      var items = Store.NAV_ITEMS.filter(function (i) { return i.section === sec; });
      if (!items.length) return '';
      return (
        '<div class="sidebar-section-label">' + esc(sec) + '</div>' +
        items.map(function (item) {
          var isCur = activeRoute === item.id;
          var countText = counts[item.id] !== undefined ? '<span class="rail-link__count">' + esc(counts[item.id]) + '</span>' : '';
          return (
            '<a class="rail-link' + (isCur ? ' is-active' : '') + '" href="#/' + esc(item.id) + '" title="' + esc(item.label) + '" data-nav-link>' +
              '<span class="rail-link__left">' +
                icon(item.icon, 16) +
                '<span class="rail-link__text">' + esc(item.label) + '</span>' +
              '</span>' +
              countText +
            '</a>'
          );
        }).join('')
      );
    }).join('');

    return (
      '<div class="sidebar">' +
        '<div class="sidebar__top">' +
          '<a href="#/" class="brand-wordmark" style="margin-right:auto;" title="Comunello Qatar Home">comunello qa</a>' +
          '<div class="sidebar__top-actions">' +
            '<button type="button" class="icon-btn icon-btn--dark" data-open-shortcuts title="Keyboard Shortcuts (?)" aria-label="Keyboard Shortcuts">' +
              icon('keyboard', 15) +
            '</button>' +
            '<button type="button" class="icon-btn icon-btn--dark sidebar-notif-btn" data-open-notifications title="Notification Center" aria-label="Notifications (' + unreadCount + ' unread)">' +
              icon('bell', 15) +
              (unreadCount > 0 ? '<span class="topbar-notif-badge" aria-hidden="true"></span>' : '') +
            '</button>' +
            '<button type="button" class="icon-btn icon-btn--dark sidebar-collapse-btn" data-toggle-sidebar aria-label="Toggle sidebar collapse" title="Collapse sidebar ([)">' +
              icon('sidebar', 15) +
            '</button>' +
            '<button type="button" class="icon-btn icon-btn--dark sidebar-mobile-close-btn" data-close-mobile-nav aria-label="Close navigation" title="Close navigation">' +
              icon('close', 15) +
            '</button>' +
          '</div>' +
        '</div>' +

        '<div class="org-switcher-wrap">' +
          '<button type="button" class="org-switcher-btn" data-org-trigger aria-expanded="false" aria-haspopup="true" title="Switch active workspace">' +
            '<span class="org-switcher-collapsed-icon">' + icon('tenants', 16) + '</span>' +
            '<div class="org-switcher-meta">' +
              '<span class="org-switcher-name">' + esc(activeTenant.name) + '</span>' +
              '<span class="org-switcher-tier">' + esc(activeTenant.plan) + ' · ' + esc(activeTenant.region) + '</span>' +
            '</div>' +
            '<span class="org-switcher-caret">' + icon('chevronDown', 14) + '</span>' +
          '</button>' +
          '<div class="org-dropdown" data-org-menu role="menu">' +
            '<div class="org-dropdown__label">Workspaces</div>' +
            st.tenants.map(function (t) {
              var isSel = t.id === activeTenant.id;
              return (
                '<button type="button" class="org-option' + (isSel ? ' is-active' : '') + '" data-switch-org="' + esc(t.id) + '" role="menuitem">' +
                  '<div class="org-option__left">' +
                    '<span class="chip chip--soil" style="padding:3px 7px;font-size:10.5px;">' + esc(t.monogram) + '</span>' +
                    '<div class="stack-xs" style="gap:1px;min-width:0;">' +
                      '<span class="org-option__title">' + esc(t.name) + '</span>' +
                      '<span class="org-option__sub">' + esc(t.plan) + ' · ' + esc(formatMoney(t.mrr)) + '/mo</span>' +
                    '</div>' +
                  '</div>' +
                  (isSel ? icon('check', 14) : '') +
                '</button>'
              );
            }).join('') +
          '</div>' +
        '</div>' +

        '<button type="button" class="sidebar-cmd-btn" data-open-palette title="Open Command Palette (Cmd+K)">' +
          '<span class="row-center" style="gap:8px;flex-wrap:nowrap;">' +
            icon('search', 14) +
            '<span class="sidebar-cmd-btn__text">Quick Command...</span>' +
          '</span>' +
          '<span class="kbd-tag">⌘K</span>' +
        '</button>' +

        '<nav class="sidebar-nav" aria-label="Primary sections">' +
          navHtml +
        '</nav>' +

        '<div class="sidebar-divider"></div>' +

        '<div class="sidebar-operator">' +
          '<button type="button" class="sidebar-operator__trigger" data-open-account title="Operator Account &amp; Sessions">' +
            '<span class="avatar-circle">' +
              '<img src="' + esc(st.operator.avatar) + '" alt="' + esc(st.operator.name) + '" referrerPolicy="no-referrer" onerror="this.style.display=\'none\';this.parentNode.textContent=\'CQ\';" />' +
            '</span>' +
            '<div class="sidebar-operator__text stack-xs" style="gap:1px;min-width:0;text-align:left;">' +
              '<span style="font-size:13px;font-weight:700;color:var(--bone);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(st.operator.name) + '</span>' +
              '<span style="font-size:11px;color:var(--bone-soft);white-space:nowrap;">' + esc(st.operator.role) + '</span>' +
            '</div>' +
          '</button>' +
          '<button type="button" class="icon-btn icon-btn--dark sidebar-reset-btn" data-reset-demo title="Reset demo data" aria-label="Reset demo data">' +
            icon('refresh', 14) +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTopbar(activeRoute) {
    var Store = global.LoamStore;
    var tenant = Store.getActiveTenant();
    var navItem = Store.NAV_ITEMS.find(function (n) { return n.id === activeRoute; }) || Store.NAV_ITEMS[0];

    return (
      '<header class="topbar" role="banner">' +
        '<div class="topbar-left">' +
          '<button type="button" class="icon-btn icon-btn--paper topbar-mobile-btn" data-open-mobile-nav aria-label="Open navigation">' +
            icon('menu', 16) +
          '</button>' +
          '<div class="topbar-breadcrumb">' +
            '<span class="topbar-breadcrumb__org">' + esc(tenant.name) + '</span>' +
            '<span class="topbar-breadcrumb__sep" aria-hidden="true">/</span>' +
            '<span class="topbar-breadcrumb__current">' + esc(navItem.label) + '</span>' +
          '</div>' +
        '</div>' +
      '</header>'
    );
  }

  function renderMobileNav(activeRoute) {
    var Store = global.LoamStore;
    var st = Store.getState();
    var navItem = Store.NAV_ITEMS.find(function (n) { return n.id === activeRoute; }) || Store.NAV_ITEMS[0];
    var unreadCount = (st.notifications || []).filter(function (n) { return !n.read; }).length;

    return (
      '<header class="mobile-nav-bar" role="banner">' +
        '<div class="mobile-nav-bar__row">' +
          '<div class="mobile-nav-bar__left">' +
            '<button type="button" class="icon-btn icon-btn--dark mobile-nav-menu-btn" data-open-mobile-nav aria-label="Open navigation menu">' +
              icon('menu', 16) +
            '</button>' +
            '<div class="mobile-nav-bar__heading">' +
              '<span class="mobile-nav-bar__title">' + esc(navItem.label) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="mobile-nav-bar__actions">' +
            '<button type="button" class="icon-btn icon-btn--dark" data-open-palette-mobile aria-label="Quick Command">' +
              icon('search', 15) +
            '</button>' +
            '<button type="button" class="icon-btn icon-btn--dark sidebar-notif-btn" data-open-notifications-mobile aria-label="Notifications (' + unreadCount + ' unread)">' +
              icon('bell', 15) +
              (unreadCount > 0 ? '<span class="topbar-notif-badge" aria-hidden="true"></span>' : '') +
            '</button>' +
          '</div>' +
        '</div>' +
      '</header>'
    );
  }

  function renderImpersonationBanner() {
    var Store = global.LoamStore;
    var st = Store.getState();
    if (!st.impersonatingTenantId) return '';
    var target = Store.getTenant(st.impersonatingTenantId);
    if (!target) return '';

    return (
      '<div class="impersonation-banner" role="alert">' +
        '<div class="row-center" style="gap:12px;">' +
          icon('eye', 18) +
          '<span style="font-weight:700;font-size:14px;">Impersonating ' + esc(target.name) + ' (' + esc(target.plan) + ')</span>' +
          '<span style="font-size:13px;opacity:0.86;">All scoped views reflect this tenant. Every action is tagged in the Audit Log.</span>' +
        '</div>' +
        '<button type="button" class="pill-btn pill-btn--sm" data-stop-impersonation>Exit Impersonation</button>' +
      '</div>'
    );
  }

  global.LoamUI = {
    esc: esc,
    icon: icon,
    splitCta: splitCta,
    toast: toast,
    copyText: copyText,
    formatMoney: formatMoney,
    formatCompact: formatCompact,
    formatTimestamp: formatTimestamp,
    openModal: openModal,
    openDrawer: openDrawer,
    closeModal: closeModal,
    openConfirmModal: openConfirmModal,
    openJsonDiffDrawer: openJsonDiffDrawer,
    openCommandPalette: openCommandPalette,
    openNotificationsDrawer: openNotificationsDrawer,
    openShortcutsModal: openShortcutsModal,
    openAccountDrawer: openAccountDrawer,
    openOnboardingWizard: openOnboardingWizard,
    renderPagination: renderPagination,
    renderDateRangeControl: renderDateRangeControl,
    bindDateRangeControl: bindDateRangeControl,
    renderSkeletonRows: renderSkeletonRows,
    exportCsv: exportCsv,
    exportJson: exportJson,
    renderSidebar: renderSidebar,
    renderTopbar: renderTopbar,
    renderMobileNav: renderMobileNav,
    renderImpersonationBanner: renderImpersonationBanner
  };
})(window);
