/* ==========================================================================
   Loam — Multi-Tenant SaaS Shell Router, Chrome Controller & Hotkeys
   Routes: #/overview, #/tenants, #/rbac, #/flags, #/audit, #/settings
   Hotkeys: Cmd/Ctrl+K (Command Palette), [ (Collapse Sidebar), Esc (Close)
   ========================================================================== */

(function (global) {
  'use strict';

  var VALID_ROUTES = ['mail', 'overview', 'inventory', 'analytics', 'billing', 'flags', 'developers', 'integrations', 'rbac', 'audit', 'alerts', 'settings'];
  var currentRoute = 'mail';
  var pendingAuditQuery = null;
  var pendingQuoteDraft = null;
  var pendingMailCompose = null;
  var chordPending = false;
  var chordTimer = null;

  function isLandingHash(rawHash) {
    var clean = String(rawHash || '').replace(/^#\/?/, '').trim().toLowerCase().split('?')[0].replace(/\/+$/, '');
    return clean === '' || clean === 'welcome' || clean === 'landing';
  }

  function resolveRoute(rawHash) {
    var clean = String(rawHash || '').replace(/^#\/?/, '').trim().toLowerCase().split('?')[0].replace(/\/+$/, '');
    if (VALID_ROUTES.indexOf(clean) !== -1) return clean;
    return 'mail';
  }

  function closeOrgDropdown() {
    var menu = document.querySelector('[data-org-menu]');
    var trigger = document.querySelector('[data-org-trigger]');
    if (menu) menu.classList.remove('is-open');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function closeMobileNav() {
    var shell = document.getElementById('loam-shell');
    if (shell) shell.classList.remove('is-mobile-open');
  }

  function bindShellChrome() {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var shell = document.getElementById('loam-shell');
    var sidebarHost = document.getElementById('loam-sidebar-host');
    var mobileNavHost = document.getElementById('loam-mobile-nav-host');
    var impHost = document.getElementById('loam-impersonation-host');
    var scrim = document.getElementById('loam-sidebar-scrim');

    if (shell) {
      shell.classList.toggle('is-collapsed', !!Store.getState().sidebarCollapsed);
    }

    if (scrim) {
      scrim.onclick = closeMobileNav;
    }

    if (mobileNavHost) {
      var openMobileBtn = mobileNavHost.querySelector('[data-open-mobile-nav]');
      if (openMobileBtn && shell) {
        openMobileBtn.addEventListener('click', function () {
          shell.classList.add('is-mobile-open');
        });
      }

      var mobPaletteBtn = mobileNavHost.querySelector('[data-open-palette-mobile]');
      if (mobPaletteBtn) {
        mobPaletteBtn.addEventListener('click', function () {
          closeMobileNav();
          UI.openCommandPalette();
        });
      }

      var mobNotifBtn = mobileNavHost.querySelector('[data-open-notifications-mobile]');
      if (mobNotifBtn) {
        mobNotifBtn.addEventListener('click', function () {
          closeMobileNav();
          UI.openNotificationsDrawer();
        });
      }
    }

    if (sidebarHost) {
      var closeMobileBtn = sidebarHost.querySelector('[data-close-mobile-nav]');
      if (closeMobileBtn) {
        closeMobileBtn.addEventListener('click', closeMobileNav);
      }

      var collapseBtn = sidebarHost.querySelector('[data-toggle-sidebar]');
      if (collapseBtn) {
        collapseBtn.addEventListener('click', function () {
          Store.toggleSidebar();
          if (shell) shell.classList.toggle('is-collapsed', !!Store.getState().sidebarCollapsed);
        });
      }

      var orgTrigger = sidebarHost.querySelector('[data-org-trigger]');
      var orgMenu = sidebarHost.querySelector('[data-org-menu]');
      if (orgTrigger && orgMenu) {
        orgTrigger.addEventListener('click', function (e) {
          e.stopPropagation();
          var open = !orgMenu.classList.contains('is-open');
          orgMenu.classList.toggle('is-open', open);
          orgTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
      }

      sidebarHost.querySelectorAll('[data-switch-org]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-switch-org');
          closeOrgDropdown();
          closeMobileNav();
          var switched = Store.switchTenant(id);
          renderApp();
          if (switched) {
            UI.toast('Switched active workspace to ' + switched.name, 'chartreuse');
          }
        });
      });

      sidebarHost.querySelectorAll('[data-close-org-menu]').forEach(function (a) {
        a.addEventListener('click', function () {
          closeOrgDropdown();
          closeMobileNav();
        });
      });

      sidebarHost.querySelectorAll('[data-nav-link]').forEach(function (a) {
        a.addEventListener('click', closeMobileNav);
      });

      sidebarHost.querySelectorAll('[data-open-palette]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          closeMobileNav();
          UI.openCommandPalette();
        });
      });

      var wizBtn = sidebarHost.querySelector('[data-open-wizard-sidebar]');
      if (wizBtn) {
        wizBtn.addEventListener('click', function () {
          closeOrgDropdown();
          closeMobileNav();
          UI.openOnboardingWizard();
        });
      }

      var accBtn = sidebarHost.querySelector('[data-open-account]');
      if (accBtn) {
        accBtn.addEventListener('click', function () {
          closeMobileNav();
          UI.openAccountDrawer();
        });
      }

      var notifBtn = sidebarHost.querySelector('[data-open-notifications]');
      if (notifBtn) {
        notifBtn.addEventListener('click', function () {
          closeMobileNav();
          UI.openNotificationsDrawer();
        });
      }

      var scBtn = sidebarHost.querySelector('[data-open-shortcuts]');
      if (scBtn) {
        scBtn.addEventListener('click', function () {
          closeMobileNav();
          UI.openShortcutsModal();
        });
      }

      var resetBtn = sidebarHost.querySelector('[data-reset-demo]');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          Store.resetDemo();
          renderApp();
          UI.toast('Workspace state reset to default multi-tenant seed', 'chartreuse');
        });
      }
    }

    if (impHost) {
      var stopImp = impHost.querySelector('[data-stop-impersonation]');
      if (stopImp) {
        stopImp.addEventListener('click', function () {
          Store.stopImpersonation();
          renderApp();
          UI.toast('Exited tenant impersonation session', 'chartreuse');
        });
      }
    }
  }

  function renderApp() {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var landingHost = document.getElementById('loam-landing-host');
    var shell = document.getElementById('loam-shell');

    if (isLandingHash(global.location.hash)) {
      currentRoute = 'landing';
      document.title = 'Comunello Qatar — Mail & Operations Workspace';
      if (shell) shell.hidden = true;
      if (landingHost) {
        landingHost.hidden = false;
        if (global.LoamLanding && typeof global.LoamLanding.render === 'function') {
          global.LoamLanding.render(landingHost);
        }
      }
      return;
    }

    if (landingHost) {
      landingHost.hidden = true;
      landingHost.innerHTML = '';
    }
    if (shell) shell.hidden = false;

    currentRoute = resolveRoute(global.location.hash);

    var tenant = Store.getActiveTenant();
    var navItem = Store.NAV_ITEMS.find(function (n) { return n.id === currentRoute; }) || Store.NAV_ITEMS[0];
    document.title = navItem.label + ' · ' + tenant.name + ' · Comunello Qatar';

    var sidebarHost = document.getElementById('loam-sidebar-host');
    var mobileNavHost = document.getElementById('loam-mobile-nav-host');
    var impHost = document.getElementById('loam-impersonation-host');
    var mainHost = document.getElementById('loam-main');

    if (sidebarHost) sidebarHost.innerHTML = UI.renderSidebar(currentRoute);
    if (mobileNavHost && typeof UI.renderMobileNav === 'function') {
      mobileNavHost.innerHTML = UI.renderMobileNav(currentRoute);
    }
    if (impHost) impHost.innerHTML = UI.renderImpersonationBanner();

    bindShellChrome();

    if (mainHost) {
      mainHost.innerHTML = '';
      var renderer = global.LOAM_VIEWS && global.LOAM_VIEWS[currentRoute];
      if (typeof renderer === 'function') {
        try {
          renderer(mainHost);
        } catch (err) {
          console.error('View error in ' + currentRoute + ':', err);
          mainHost.innerHTML = '<section class="surface surface-moss"><h1 class="title-lg">View render error</h1><p class="body-muted">' + UI.esc(err.message) + '</p></section>';
        }
      }
    }
  }

  function navigate(route) {
    var clean = resolveRoute(route);
    var nextHash = '#/' + clean;
    if (global.LoamUI) global.LoamUI.closeModal();
    closeOrgDropdown();
    closeMobileNav();
    if (global.location.hash === nextHash) {
      renderApp();
    } else {
      global.location.hash = nextHash;
    }
    global.scrollTo(0, 0);
  }

  function isTypingTarget(el) {
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function bindGlobalListeners() {
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.org-switcher-wrap')) {
        closeOrgDropdown();
      }
      if (!e.target.closest('.popover-anchor')) {
        document.querySelectorAll('.popover-panel.is-open').forEach(function (p) {
          p.classList.remove('is-open');
        });
      }
    });

    document.addEventListener('keydown', function (e) {
      if (isLandingHash(global.location.hash)) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        global.LoamUI.openCommandPalette();
        return;
      }
      if (e.key === 'Escape') {
        global.LoamUI.closeModal();
        closeOrgDropdown();
        closeMobileNav();
        document.querySelectorAll('.popover-panel.is-open').forEach(function (p) {
          p.classList.remove('is-open');
        });
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) {
        return;
      }
      if (e.key === '[') {
        e.preventDefault();
        global.LoamStore.toggleSidebar();
        var shell = document.getElementById('loam-shell');
        if (shell) shell.classList.toggle('is-collapsed', !!global.LoamStore.getState().sidebarCollapsed);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        global.LoamUI.openShortcutsModal();
        return;
      }
      var lower = e.key.toLowerCase();
      if (chordPending) {
        chordPending = false;
        if (chordTimer) clearTimeout(chordTimer);
        var chordMap = {
          m: 'mail', o: 'overview', v: 'inventory', n: 'analytics', b: 'billing',
          f: 'flags', d: 'developers', i: 'integrations', u: 'rbac',
          a: 'audit', r: 'alerts', s: 'settings'
        };
        if (chordMap[lower]) {
          e.preventDefault();
          navigate(chordMap[lower]);
        }
        return;
      }
      if (lower === 'g') {
        chordPending = true;
        if (chordTimer) clearTimeout(chordTimer);
        chordTimer = setTimeout(function () { chordPending = false; }, 900);
      }
    });
  }

  function boot() {
    bindGlobalListeners();
    global.addEventListener('hashchange', function () {
      if (global.LoamUI) global.LoamUI.closeModal();
      renderApp();
      global.scrollTo(0, 0);
    });
    renderApp();
  }

  global.LoamApp = {
    navigate: navigate,
    rerender: renderApp,
    getCurrentRoute: function () { return currentRoute; },
    setPendingAuditQuery: function (q) { pendingAuditQuery = q; },
    consumePendingAuditQuery: function () {
      var q = pendingAuditQuery;
      pendingAuditQuery = null;
      return q;
    },
    openGeminiQuoteFromMail: function (draft) {
      pendingQuoteDraft = draft || {};
      navigate('billing');
    },
    consumePendingQuoteDraft: function () {
      var d = pendingQuoteDraft;
      pendingQuoteDraft = null;
      return d;
    },
    openMailComposeWithDraft: function (draft) {
      pendingMailCompose = draft || {};
      navigate('mail');
    },
    consumePendingMailCompose: function () {
      var d = pendingMailCompose;
      pendingMailCompose = null;
      return d;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
