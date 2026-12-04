/* ==========================================================================
   Comunello Qatar — Welcome Landing Page (comunelloqatar.com)
   3-Zone Top Bar, Architectural Gate Automation Showcase & Mail Dashboard CTA
   ========================================================================== */

(function (global) {
  'use strict';

  function renderLanding(container) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var st = Store.getState();
    var tenantCount = st.tenants ? st.tenants.length : 4;
    var navCount = Store.NAV_ITEMS ? Store.NAV_ITEMS.length : 12;

    container.innerHTML =
      '<div class="landing-page">' +
        '<header class="landing-header" role="banner">' +
          '<div class="landing-header__inner">' +
            '<a href="#/" class="landing-wordmark">comunello qatar</a>' +
            '<nav class="landing-header__nav" aria-label="Landing sections">' +
              '<a href="#landing-inside" class="landing-nav-link">Mail &amp; Triage</a>' +
              '<a href="#landing-inside" class="landing-nav-link">Site Operations</a>' +
              '<a href="#landing-highlights" class="landing-nav-link">AMC &amp; Governance</a>' +
              '<a href="#/overview" class="landing-nav-link">Console</a>' +
            '</nav>' +
            '<a href="#/mail" class="landing-header__cta" data-enter-mail>Open Mail Dashboard</a>' +
          '</div>' +
        '</header>' +

        '<main class="landing-main">' +
          '<section class="landing-hero" aria-labelledby="landing-hero-title">' +
            '<div class="landing-hero__copy">' +
              '<span class="landing-kicker">comunelloqatar.com · Italian Gate Automation &amp; Access Engineering</span>' +
              '<h1 id="landing-hero-title" class="landing-headline">Precision access control &amp; live dispatch across Qatar.</h1>' +
              '<p class="landing-lead">' +
                'Manage automated gates, rising bollards, ANPR barriers, and Annual Maintenance Contracts across Doha, Lusail, The Pearl-Qatar, Al Wakrah, and Al Rayyan—paired with a live Gmail API backend Mail Dashboard.' +
              '</p>' +
              '<div class="landing-hero__actions">' +
                UI.splitCta({
                  label: 'Open Mail Dashboard',
                  variant: 'chartreuse',
                  className: 'landing-hero-cta',
                  attrs: 'data-enter-mail'
                }) +
                '<a href="#/overview" class="pill-btn" data-enter-overview>Operations Console</a>' +
              '</div>' +
              '<div class="landing-meta-line" aria-label="Workspace overview">' +
                '<span>Live Gmail API Backend</span>' +
                '<span aria-hidden="true">·</span>' +
                '<span>Gemini AI Quotes &amp; Inventory</span>' +
                '<span aria-hidden="true">·</span>' +
                '<span>' + navCount + ' Operational Modules</span>' +
              '</div>' +
            '</div>' +

            '<div class="landing-preview" aria-hidden="true">' +
              '<div class="landing-preview__frame">' +
                '<aside class="landing-preview__rail">' +
                  '<div class="landing-preview__rail-group">Workspace</div>' +
                  '<div class="landing-preview__rail-item is-active">Mail Dashboard</div>' +
                  '<div class="landing-preview__rail-item">Site Overview</div>' +
                  '<div class="landing-preview__rail-item">Analytics</div>' +
                  '<div class="landing-preview__rail-item">Gate Inventory</div>' +
                  '<div class="landing-preview__rail-item">AMC Billing</div>' +
                  '<div class="landing-preview__rail-group">Delivery</div>' +
                  '<div class="landing-preview__rail-item">Controller Flags</div>' +
                  '<div class="landing-preview__rail-item">API &amp; Webhooks</div>' +
                  '<div class="landing-preview__rail-group">Governance</div>' +
                  '<div class="landing-preview__rail-item">Users &amp; Access</div>' +
                '</aside>' +
                '<div class="landing-preview__canvas">' +
                  '<div class="landing-preview__hero-slab">' +
                    '<div class="landing-preview__eyebrow">comunelloqatar.com · Backend Dispatch</div>' +
                    '<div class="landing-preview__title">Gmail Triage &amp; Site Telemetry</div>' +
                    '<div class="landing-hero-photo">' +
                      '<img src="./src/assets/images/comunello_gate_hero_1796355288730.jpg" alt="Comunello Qatar automated gate barrier system" />' +
                    '</div>' +
                  '</div>' +
                  '<div class="landing-preview__kpis">' +
                    '<div class="landing-preview__kpi">' +
                      '<span class="landing-preview__kpi-label">Active Sites</span>' +
                      '<span class="landing-preview__kpi-val tabular">' + tenantCount + '</span>' +
                    '</div>' +
                    '<div class="landing-preview__kpi">' +
                      '<span class="landing-preview__kpi-label">SLA Uptime</span>' +
                      '<span class="landing-preview__kpi-val tabular">99.98%</span>' +
                    '</div>' +
                    '<div class="landing-preview__kpi">' +
                      '<span class="landing-preview__kpi-label">Dispatch</span>' +
                      '<span class="landing-preview__kpi-val tabular">Gmail API</span>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</section>' +

          '<section id="landing-inside" class="landing-section" aria-labelledby="landing-inside-title">' +
            '<div class="landing-section__head">' +
              '<h2 id="landing-inside-title" class="landing-section__title">Unified mail triage &amp; Qatar site operations</h2>' +
              '<p class="landing-section__lead">' +
                'Connect Google Workspace directly to the Express Gmail backend for AMC correspondence, then switch seamlessly across site quotas, QAR billing, controller rollouts, and audit forensics.' +
              '</p>' +
            '</div>' +

            '<div class="landing-bento">' +
              '<div class="landing-bento__row landing-bento__row--a">' +
                '<article class="landing-card landing-card--paper">' +
                  '<h3 class="landing-card__title">Gmail Backend Mail Dashboard</h3>' +
                  '<p class="landing-card__body">' +
                    'Sign in with Google via Firebase Auth and proxy inbox, label filtering, full MIME message inspection, and outbound replies securely through /api/gmail/* with confirmation prompts on every change.' +
                  '</p>' +
                  '<p class="landing-card__routes">Mail Dashboard · Live /api/gmail Backend</p>' +
                '</article>' +

                '<article class="landing-card landing-card--paper">' +
                  '<h3 class="landing-card__title">Sites, Quotas &amp; QAR AMC Billing</h3>' +
                  '<p class="landing-card__body">' +
                    'Switch between Lusail Marina Towers, The Pearl Villa Compound, Al Wakrah Logistics Park, and Al Rayyan Private Estates with QAR invoicing and telemetry monitoring.' +
                  '</p>' +
                  '<p class="landing-card__routes">Site Overview · Organizations · QAR Billing</p>' +
                '</article>' +
              '</div>' +

              '<div class="landing-bento__row landing-bento__row--b">' +
                '<article class="landing-card landing-card--paper">' +
                  '<h3 class="landing-card__title">Controller Rollouts &amp; Gate Webhooks</h3>' +
                  '<p class="landing-card__body">' +
                    'Toggle ANPR plate sync, GSM gate relay v2, and anti-passback firmware flags across Dev, Staging, and Production while inspecting ANPR and BMS webhook deliveries.' +
                  '</p>' +
                  '<p class="landing-card__routes">Feature Flags · API &amp; Webhooks · Integrations</p>' +
                '</article>' +

                '<article class="landing-card landing-card--paper">' +
                  '<h3 class="landing-card__title">RBAC Governance &amp; Audit Forensics</h3>' +
                  '<p class="landing-card__body">' +
                    'Control site permissions across Field Technicians and Security Admins, review JSON diffs on every action, and query security logs in plain English.' +
                  '</p>' +
                  '<p class="landing-card__routes">Users &amp; Access · Alerts &amp; Rules · Audit Log</p>' +
                '</article>' +
              '</div>' +
            '</div>' +
          '</section>' +

          '<section id="landing-highlights" class="landing-section" aria-labelledby="landing-highlights-title">' +
            '<h2 id="landing-highlights-title" class="sr-only">Platform highlights</h2>' +
            '<div class="landing-notes">' +
              '<div class="landing-note">' +
                '<h3 class="landing-note__title">Express Gmail API backend</h3>' +
                '<p class="landing-note__body">' +
                  'Client-side Google Sign-In keeps tokens strictly in memory and sends Bearer authorization headers to server-validated /api/gmail/* routes.' +
                '</p>' +
              '</div>' +
              '<div class="landing-note">' +
                '<h3 class="landing-note__title">Qatar multi-site switcher</h3>' +
                '<p class="landing-note__body">' +
                  'Move across Doha, Lusail, The Pearl, Al Wakrah, and Al Rayyan deployments from the left sidebar switcher or Cmd+K palette.' +
                '</p>' +
              '</div>' +
              '<div class="landing-note">' +
                '<h3 class="landing-note__title">Safeguarded operations</h3>' +
                '<p class="landing-note__body">' +
                  'Outbound emails, message trashing, key rotation, and workspace mutations require explicit operator confirmation and log audit trails.' +
                '</p>' +
              '</div>' +
            '</div>' +
          '</section>' +

          '<section class="landing-cta-slab" aria-labelledby="landing-cta-title">' +
            '<div class="landing-cta-slab__copy">' +
              '<h2 id="landing-cta-title" class="landing-cta-slab__title">Connect your Comunello Qatar mailbox</h2>' +
              '<p class="landing-cta-slab__body">' +
                'Launch the Mail Dashboard to sign in with Google and manage live service, quotation, and AMC correspondence.' +
              '</p>' +
            '</div>' +
            '<div class="landing-cta-slab__action">' +
              UI.splitCta({
                label: 'Open Mail Dashboard',
                variant: 'oxblood',
                attrs: 'data-enter-mail'
              }) +
            '</div>' +
          '</section>' +
        '</main>' +

        '<footer class="landing-footer">' +
          '<div class="landing-footer__inner">' +
            '<span>Comunello Qatar · comunelloqatar.com</span>' +
            '<span>Doha · Lusail · The Pearl-Qatar · Al Wakrah · Al Rayyan</span>' +
          '</div>' +
        '</footer>' +
      '</div>';

    container.querySelectorAll('[data-enter-mail]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        if (global.LoamApp && typeof global.LoamApp.navigate === 'function') {
          global.LoamApp.navigate('mail');
        } else {
          global.location.hash = '#/mail';
        }
      });
    });

    container.querySelectorAll('[data-enter-overview]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        if (global.LoamApp && typeof global.LoamApp.navigate === 'function') {
          global.LoamApp.navigate('overview');
        } else {
          global.location.hash = '#/overview';
        }
      });
    });
  }

  global.LoamLanding = {
    render: renderLanding
  };
})(window);
