/* ==========================================================================
   Loam — View 6: Workspace Settings
   General branding, domain/subdomain config, security policies (SSO/2FA),
   and Danger Zone protected by typed-resource-name confirmation modals.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var settingsUiState = {
    signingIn: false,
    googleError: ''
  };

  function encodeUtf8Base64(text) {
    if (typeof TextEncoder !== 'undefined') {
      var bytes = new TextEncoder().encode(text);
      var bin = '';
      for (var i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      return btoa(bin);
    }
    return btoa(text);
  }

  function renderSettingsGoogleBtn(disabled) {
    return (
      '<button type="button" class="gsi-material-button" data-settings-google-connect' + (disabled ? ' disabled' : '') + '>' +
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
          '<span class="gsi-material-button-contents">' + (disabled ? 'Connecting Google...' : 'Connect by Google') + '</span>' +
        '</div>' +
      '</button>'
    );
  }

  function renderSettings(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();
    var sec = tenant.security || {};
    var gmail = global.ComunelloGmail || null;
    var googleConnected = !!(gmail && gmail.isConnected());
    var googleUser = gmail ? gmail.getUser() : null;
    var googleErr = settingsUiState.googleError || (gmail && gmail.getLastError()) || '';
    var checksum = sec.policyChecksum || Store.computePolicyChecksum(tenant);
    var policyId = sec.policyId || ('pol_' + String(tenant.slug || tenant.id).replace(/[^a-z0-9]+/g, '_'));
    var domainPriorityOn = sec.domainPriorityEnabled !== false;
    var boundEmail = sec.boundGoogleAccount || st.operator.email || 'comunelloqa@gmail.com';
    var matchesBound = !!(googleUser && googleUser.email && googleUser.email.toLowerCase() === boundEmail.toLowerCase() && sec.googleConnectedVerified);

    container.innerHTML =
      '<div class="view-stack">' +
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Workspace Settings</h1>' +
              '<p class="body-muted measure">Configure organization identity, <span class="mono">.qa / .gov</span> priority SLAs, non-transferable site policy locks, local PC export, and Google Workspace binding for <strong>' + UI.esc(tenant.name) + '</strong>.</p>' +
            '</div>' +
            '<div class="row-center" style="gap:8px;">' +
              '<span class="chip chip--lilac">' + UI.icon('lock', 12) + '<span>Non-Transferable</span></span>' +
              '<span class="chip chip--chartreuse">' + UI.esc(tenant.plan) + ' Plan · ' + UI.esc(tenant.region) + '</span>' +
            '</div>' +
          '</div>' +
        '</section>' +

        /* Priority Policy (.qa / .gov), Non-Transferable Lock, Export to PC & Connect by Google */
        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;gap:12px;">' +
            '<div class="stack-xs" style="gap:2px;">' +
              '<h2 class="title-lg">.qa / .gov Priority Policy &amp; Non-Transferable Export</h2>' +
              '<span class="body-sm">Priority routing for Qatari government (<span class="mono">.gov / .gov.qa</span>) and national (<span class="mono">.qa</span>) domains with non-transferable site &amp; Google binding.</span>' +
            '</div>' +
            '<div class="row-center" style="gap:8px;">' +
              '<span class="chip chip--terracotta">' + UI.icon('lock', 12) + '<span>Non-Transferable: LOCKED</span></span>' +
              '<span class="chip ' + (domainPriorityOn ? 'chip--chartreuse' : '') + '">' + (domainPriorityOn ? '.qa / .gov Priority Active' : '.qa / .gov Priority Paused') + '</span>' +
              '<span class="chip ' + (googleConnected ? 'chip--chartreuse' : '') + '">' + (googleConnected && googleUser ? 'Google: ' + UI.esc(googleUser.email) : 'Google Disconnected') + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="split-2col--even">' +
            /* Left: .qa / .gov Priority + Non-Transferable Site Policy Lock + Export to PC */
            '<div class="callout-sand stack-md">' +
              '<div class="row-between" style="align-items:center;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span style="font-weight:700;font-size:15px;">.qa, .gov &amp; .gov.qa Domain Priority Routing</span>' +
                  '<span class="body-sm">Prioritizes <span class="mono">.gov / .gov.qa</span> (2h SLA) and <span class="mono">.qa</span> (4h SLA) in Mail, Quotes &amp; Invoices, and Gemini AI</span>' +
                '</div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (domainPriorityOn ? 'true' : 'false') + '" data-toggle-sec="domainPriorityEnabled" aria-label="Toggle .qa and .gov domain priority"></button>' +
              '</div>' +

              '<div style="height:1px;background:var(--soil-stroke);"></div>' +

              '<div class="grid-2" style="gap:10px;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="caps-label">Policy Identifier</span>' +
                  '<span class="mono body-sm" style="font-weight:700;">' + UI.esc(policyId) + '</span>' +
                '</div>' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="caps-label">Lock Checksum</span>' +
                  '<span class="mono body-sm" style="font-weight:700;">' + UI.esc(checksum) + '</span>' +
                '</div>' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="caps-label">Bound Organization Domain</span>' +
                  '<span class="mono body-sm">' + UI.esc(tenant.domain) + '</span>' +
                '</div>' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="caps-label">Cross-Org Transfer</span>' +
                  '<span class="body-sm" style="color:var(--terracotta);font-weight:700;">Disabled (Non-Transferable)</span>' +
                '</div>' +
              '</div>' +

              '<div class="row-center" style="gap:8px;padding-top:4px;">' +
                UI.splitCta({ label: 'Export Policy to PC (.JSON)', variant: 'chartreuse', size: 'sm', iconName: 'download', attrs: 'data-export-policy-json' }) +
                '<button type="button" class="pill-btn pill-btn--sm" data-export-policy-csv>' + UI.icon('download', 13) + '<span>Export Matrix (.CSV)</span></button>' +
              '</div>' +
            '</div>' +

            /* Right: Connect by Google & Bound Operator Verification */
            '<div class="callout-sand stack-md">' +
              '<div class="row-between" style="align-items:center;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span style="font-weight:700;font-size:15px;">Connect by Google &amp; Account Lock</span>' +
                  '<span class="body-sm">Binds this non-transferable policy to a verified Google account and unlocks Gmail backup</span>' +
                '</div>' +
                '<span class="chip ' + (sec.googleConnectedVerified ? 'chip--chartreuse' : 'chip--lilac') + '">' + (sec.googleConnectedVerified ? 'Verified Bind' : 'Pending Sign-In') + '</span>' +
              '</div>' +

              '<div style="height:1px;background:var(--soil-stroke);"></div>' +

              '<div class="grid-2" style="gap:10px;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="caps-label">Bound Google Account</span>' +
                  '<span class="mono body-sm" style="font-weight:700;">' + UI.esc(boundEmail) + '</span>' +
                '</div>' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="caps-label">Priority Domain Suffixes</span>' +
                  '<span class="mono body-sm">.gov.qa · .gov · .qa</span>' +
                '</div>' +
              '</div>' +

              (googleErr
                ? '<div class="mail-error-banner" role="alert" style="padding:10px 12px;">' + UI.icon('alert', 16) + '<span class="body-sm">' + UI.esc(googleErr) + '</span></div>'
                : '') +

              (googleConnected && googleUser
                ? '<div class="stack-sm" style="margin-top:auto;">' +
                    '<div class="body-sm">Signed in as <strong class="mono">' + UI.esc(googleUser.email) + '</strong>' + (googleUser.displayName ? ' (' + UI.esc(googleUser.displayName) + ')' : '') + '</div>' +
                    '<div class="row-center" style="gap:8px;flex-wrap:wrap;">' +
                      '<button type="button" class="pill-btn pill-btn--sm' + (matchesBound ? '' : ' is-active') + '" data-bind-google-policy>' + UI.icon('lock', 13) + '<span>' + (matchesBound ? 'Bound to ' + UI.esc(googleUser.email) : 'Bind Policy to ' + UI.esc(googleUser.email)) + '</span></button>' +
                      '<button type="button" class="pill-btn pill-btn--sm" data-backup-policy-gmail>' + UI.icon('mail', 13) + '<span>Email Policy Backup (.JSON)</span></button>' +
                      '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-settings-google-disconnect>' + UI.icon('logOut', 13) + '<span>Disconnect</span></button>' +
                    '</div>' +
                  '</div>'
                : '<div class="row-between" style="align-items:center;margin-top:auto;gap:10px;flex-wrap:wrap;">' +
                    renderSettingsGoogleBtn(settingsUiState.signingIn) +
                    '<span class="body-sm">Token stays in memory only (zero localStorage persistence)</span>' +
                  '</div>') +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="split-2col--even">' +
          /* General Branding & Domain / Subdomain */
          '<form id="settings-general-form" class="surface surface-paper stack-md">' +
            '<h2 class="title-lg">Branding &amp; Domains</h2>' +

            '<div class="field-group">' +
              '<label for="set-name" class="caps-label">Organization Display Name</label>' +
              '<input id="set-name" class="pill-input" type="text" required value="' + UI.esc(tenant.name) + '" />' +
            '</div>' +

            '<div class="grid-2">' +
              '<div class="field-group">' +
                '<label for="set-subdomain" class="caps-label">Subdomain Slug</label>' +
                '<input id="set-subdomain" class="pill-input mono" type="text" value="' + UI.esc(tenant.subdomain) + '" />' +
                '<span class="body-sm mono">https://' + UI.esc(tenant.subdomain) + '.comunelloqatar.com</span>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="set-region" class="caps-label">Qatar Zone</label>' +
                '<select id="set-region" class="select-input">' +
                  '<option value="qa-lusail-01"' + (tenant.region === 'qa-lusail-01' ? ' selected' : '') + '>qa-lusail-01 (Lusail City)</option>' +
                  '<option value="qa-doha-01"' + (tenant.region === 'qa-doha-01' ? ' selected' : '') + '>qa-doha-01 (Doha / The Pearl)</option>' +
                  '<option value="qa-wakrah-01"' + (tenant.region === 'qa-wakrah-01' ? ' selected' : '') + '>qa-wakrah-01 (Al Wakrah)</option>' +
                  '<option value="qa-rayyan-01"' + (tenant.region === 'qa-rayyan-01' ? ' selected' : '') + '>qa-rayyan-01 (Al Rayyan)</option>' +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="field-group">' +
              '<div class="row-between" style="align-items:center;">' +
                '<label for="set-domain" class="caps-label">Custom Primary Domain</label>' +
                '<span class="chip chip--chartreuse">TLS Verified</span>' +
              '</div>' +
              '<input id="set-domain" class="pill-input mono" type="text" value="' + UI.esc(tenant.domain) + '" />' +
            '</div>' +

            '<div class="field-group">' +
              '<label for="set-email" class="caps-label">Security &amp; Billing Contact Email</label>' +
              '<input id="set-email" class="pill-input" type="email" value="' + UI.esc(tenant.supportEmail) + '" />' +
            '</div>' +

            '<div class="field-group">' +
              '<label for="set-webhook" class="caps-label">SIEM / Event Webhook Endpoint</label>' +
              '<input id="set-webhook" class="pill-input mono" type="url" value="' + UI.esc(tenant.webhookUrl) + '" />' +
            '</div>' +

            '<div style="margin-top:auto;padding-top:6px;">' +
              UI.splitCta({ label: 'Save Branding & Domain', variant: 'chartreuse', type: 'submit' }) +
            '</div>' +
          '</form>' +

          /* Security Policies (Paper surface) */
          '<form id="settings-security-form" class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<h2 class="title-lg">Security Policies</h2>' +
              '<span class="chip ' + (sec.qatarGeoPolicyEnabled || sec.policyGuardEnabled ? 'chip--terracotta' : 'chip--chartreuse') + '">' +
                (sec.qatarGeoPolicyEnabled || sec.policyGuardEnabled ? 'Policy Restricted' : 'Unblocked · Geo Unrestricted') +
              '</span>' +
            '</div>' +

            '<div class="callout-sand stack-md">' +
              '<div class="row-between" style="align-items:center;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span style="font-weight:700;font-size:15px;">Qatar-Based Geo &amp; CIDR IP Policy</span>' +
                  '<span class="body-sm">' + (sec.qatarGeoPolicyEnabled ? 'Restricts console &amp; gate access to Qatar CIDR ranges' : 'Disabled — all geographic regions and IPs are permitted') + '</span>' +
                '</div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (sec.qatarGeoPolicyEnabled ? 'true' : 'false') + '" data-toggle-sec="qatarGeoPolicyEnabled" aria-label="Toggle Qatar geo IP restriction"></button>' +
              '</div>' +
              '<div style="height:1px;background:var(--soil-stroke);"></div>' +
              '<div class="row-between" style="align-items:center;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span style="font-weight:700;font-size:15px;">Strict Policy Escalation Block</span>' +
                  '<span class="body-sm">' + (sec.policyGuardEnabled ? 'Blocks RBAC &amp; technician role mutations automatically' : 'Unblocked — role &amp; policy updates proceed without lockout') + '</span>' +
                '</div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (sec.policyGuardEnabled ? 'true' : 'false') + '" data-toggle-sec="policyGuardEnabled" aria-label="Toggle strict policy block"></button>' +
              '</div>' +
              '<div style="height:1px;background:var(--soil-stroke);"></div>' +
              '<div class="row-between" style="align-items:center;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span style="font-weight:700;font-size:15px;">Enforce SAML 2.0 / OIDC SSO</span>' +
                  '<span class="body-sm">Require identity provider sign-in for all seats</span>' +
                '</div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (sec.ssoEnforced ? 'true' : 'false') + '" data-toggle-sec="ssoEnforced" aria-label="Toggle SSO enforcement"></button>' +
              '</div>' +
              '<div style="height:1px;background:var(--soil-stroke);"></div>' +
              '<div class="row-between" style="align-items:center;">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span style="font-weight:700;font-size:15px;">Mandatory 2FA / Hardware MFA</span>' +
                  '<span class="body-sm">Require 2FA step-up for high-risk workspace mutations</span>' +
                '</div>' +
                '<button type="button" class="toggle-pill" role="switch" aria-checked="' + (sec.mfaRequired ? 'true' : 'false') + '" data-toggle-sec="mfaRequired" aria-label="Toggle 2FA requirement"></button>' +
              '</div>' +
            '</div>' +

            '<div class="field-group">' +
              '<label for="sec-idp" class="caps-label">Configured Identity Provider</label>' +
              '<select id="sec-idp" class="select-input">' +
                ['SAML 2.0 Identity Provider', 'OIDC Enterprise Federation', 'Directory Sync (SCIM 2.0)', 'Custom SAML Provider', 'Not Configured'].map(function (idp) {
                  return '<option value="' + UI.esc(idp) + '"' + (sec.ssoProvider === idp ? ' selected' : '') + '>' + UI.esc(idp) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +

            '<div class="grid-2">' +
              '<div class="field-group">' +
                '<label for="sec-timeout" class="caps-label">Session Timeout (Hours)</label>' +
                '<input id="sec-timeout" class="pill-input tabular" type="number" min="1" max="168" value="' + sec.sessionTimeoutHours + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="sec-retention" class="caps-label">Audit Log Retention (Days)</label>' +
                '<input id="sec-retention" class="pill-input tabular" type="number" min="30" max="2555" value="' + sec.auditRetentionDays + '" />' +
              '</div>' +
            '</div>' +

            '<div class="field-group">' +
              '<div class="row-between" style="align-items:center;">' +
                '<label for="sec-allowlist" class="caps-label">CIDR IP Allowlist (Comma-Separated)</label>' +
                '<span class="body-sm">' + (sec.qatarGeoPolicyEnabled ? 'Enforced' : 'Disabled (unrestricted)') + '</span>' +
              '</div>' +
              '<input id="sec-allowlist" class="pill-input mono" type="text" placeholder="Disabled — all regions permitted" value="' + UI.esc(sec.ipAllowlist || '') + '" />' +
            '</div>' +

            '<div class="row-between" style="margin-top:auto;padding-top:6px;gap:10px;flex-wrap:wrap;">' +
              '<button type="button" class="pill-btn" data-unblock-all-policies>Unblock &amp; Disable Qatar Geo (All Sites)</button>' +
              UI.splitCta({ label: 'Update Security Policy', variant: 'oxblood', type: 'submit' }) +
            '</div>' +
          '</form>' +
        '</section>' +

        /* Danger Zone Slab (Oxblood with typed-name confirmation modals) */
        '<section class="surface surface-oxblood stack-md">' +
          '<h2 class="title-lg">Danger Zone</h2>' +

          '<div class="dense-list">' +
            '<div class="dense-row">' +
              UI.icon('lock', 20) +
              '<div class="stack-xs" style="gap:2px;">' +
                '<span style="font-weight:700;font-size:16px;">Rotate All Production API Signing Keys</span>' +
                '<span class="body-sm" style="color:var(--lilac);">Immediately invalidates existing service bearer tokens and issues a fresh signing key generation.</span>' +
              '</div>' +
              '<button type="button" class="pill-btn" data-danger-rotate>Rotate Keys</button>' +
            '</div>' +

            '<div class="dense-row">' +
              UI.icon('refresh', 20) +
              '<div class="stack-xs" style="gap:2px;">' +
                '<span style="font-weight:700;font-size:16px;">Purge Staging Environment Data</span>' +
                '<span class="body-sm" style="color:var(--lilac);">Clears ephemeral staging webhook buffers and test fixtures without touching Production.</span>' +
              '</div>' +
              '<button type="button" class="pill-btn" data-danger-purge>Purge Staging</button>' +
            '</div>' +

            '<div class="dense-row">' +
              UI.icon('trash', 20) +
              '<div class="stack-xs" style="gap:2px;">' +
                '<span style="font-weight:700;font-size:16px;">Delete Organization Workspace</span>' +
                '<span class="body-sm" style="color:var(--lilac);">Permanently removes <strong>' + UI.esc(tenant.name) + '</strong>, revokes all seats, and archives the final deletion diff.</span>' +
              '</div>' +
              '<button type="button" class="pill-btn pill-btn--danger" data-danger-delete' + (st.tenants.length <= 1 ? ' disabled title="At least one organization must remain"' : '') + '>Delete Organization</button>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    /* Bindings: PC Policy Export & Connect by Google */
    var exportJsonBtn = container.querySelector('[data-export-policy-json]');
    if (exportJsonBtn) {
      exportJsonBtn.addEventListener('click', function () {
        var bundle = Store.buildNonTransferablePolicyExport(tenant.id);
        var filename = 'comunello-qatar-policy-' + (tenant.slug || tenant.id) + '.json';
        UI.exportJson(filename, bundle);
        Store.recordAudit({
          tenantId: tenant.id,
          category: 'settings',
          action: 'policy.export.pc',
          resource: 'policy:' + policyId,
          summary: 'Exported non-transferable site policy (' + filename + ') to local PC.',
          diff: { before: null, after: { filename: filename, policyChecksum: checksum, nonTransferable: true } }
        });
      });
    }

    var exportCsvBtn = container.querySelector('[data-export-policy-csv]');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function () {
        var bundle = Store.buildNonTransferablePolicyExport(tenant.id);
        var filename = 'comunello-qatar-policy-matrix-' + (tenant.slug || tenant.id) + '.csv';
        UI.exportCsv(
          filename,
          ['policy_id', 'checksum', 'site_id', 'site_name', 'domain', 'non_transferable', 'transfer_allowed', 'domain_priority_enabled', 'priority_domains', 'bound_google_account', 'google_verified', 'sso_enforced', 'mfa_required', 'qatar_geo_restricted'],
          [[
            bundle.policyId,
            bundle.policyChecksum,
            bundle.boundSite.siteId,
            bundle.boundSite.name,
            bundle.boundSite.primaryDomain,
            'true',
            'false',
            bundle.priorityRouting.enabled ? 'true' : 'false',
            bundle.priorityRouting.priorityDomains.join('|'),
            bundle.boundGoogleAccount.email,
            bundle.boundGoogleAccount.verifiedViaGoogleSignIn ? 'true' : 'false',
            bundle.securityPosture.ssoEnforced ? 'true' : 'false',
            bundle.securityPosture.mfaRequired ? 'true' : 'false',
            bundle.securityPosture.qatarGeoPolicyEnabled ? 'true' : 'false'
          ]]
        );
        Store.recordAudit({
          tenantId: tenant.id,
          category: 'settings',
          action: 'policy.export.pc_csv',
          resource: 'policy:' + policyId,
          summary: 'Exported non-transferable policy matrix CSV (' + filename + ') to local PC.',
          diff: { before: null, after: { filename: filename, policyChecksum: checksum } }
        });
      });
    }

    var connectGoogleBtn = container.querySelector('[data-settings-google-connect]');
    if (connectGoogleBtn && gmail) {
      connectGoogleBtn.addEventListener('click', function () {
        settingsUiState.signingIn = true;
        settingsUiState.googleError = '';
        gmail.clearError();
        renderSettings(container);
        gmail.signIn().then(function (u) {
          settingsUiState.signingIn = false;
          if (u && u.email) {
            Store.bindPolicyToGoogleAccount(tenant.id, u.email, u.displayName || '');
            UI.toast('Connected Google & bound policy to ' + u.email, 'chartreuse');
          }
          global.LoamApp.rerender();
        }).catch(function (err) {
          settingsUiState.signingIn = false;
          settingsUiState.googleError = err.message || 'Unable to connect Google account.';
          renderSettings(container);
        });
      });
    }

    var bindPolicyBtn = container.querySelector('[data-bind-google-policy]');
    if (bindPolicyBtn && googleUser && googleUser.email) {
      bindPolicyBtn.addEventListener('click', function () {
        Store.bindPolicyToGoogleAccount(tenant.id, googleUser.email, googleUser.displayName || '');
        global.LoamApp.rerender();
        UI.toast('Non-transferable policy bound to ' + googleUser.email, 'chartreuse');
      });
    }

    var disconnectGoogleBtn = container.querySelector('[data-settings-google-disconnect]');
    if (disconnectGoogleBtn && gmail) {
      disconnectGoogleBtn.addEventListener('click', function () {
        var modalHtml =
          '<div class="stack-md">' +
            '<p class="body-muted">Disconnect <strong class="mono">' + UI.esc(googleUser ? googleUser.email : 'Google account') + '</strong> and clear its in-memory OAuth token?</p>' +
            '<div class="row-between" style="align-items:center;padding-top:6px;">' +
              '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
              UI.splitCta({ label: 'Disconnect Google', variant: 'terracotta', iconName: 'logOut', attrs: 'id="set-confirm-g-disc"' }) +
            '</div>' +
          '</div>';
        var panel = UI.openModal(modalHtml, { title: 'Disconnect Google Account' });
        if (panel) {
          var btn = panel.querySelector('#set-confirm-g-disc');
          if (btn) {
            btn.addEventListener('click', function () {
              UI.closeModal();
              gmail.signOut().then(function () {
                global.LoamApp.rerender();
                UI.toast('Disconnected Google account & cleared token', 'paper');
              });
            });
          }
        }
      });
    }

    var backupGmailBtn = container.querySelector('[data-backup-policy-gmail]');
    if (backupGmailBtn && gmail && googleUser && googleUser.email) {
      backupGmailBtn.addEventListener('click', function () {
        var bundle = Store.buildNonTransferablePolicyExport(tenant.id);
        var jsonText = JSON.stringify(bundle, null, 2) + '\n';
        var attName = 'comunello-qatar-policy-' + (tenant.slug || tenant.id) + '.json';
        var subj = 'Comunello Qatar Non-Transferable Policy Backup — ' + tenant.name + ' (' + bundle.policyChecksum + ')';
        var body =
          'Comunello Qatar Non-Transferable Site Policy Backup\n\n' +
          'Site: ' + tenant.name + ' (' + tenant.domain + ')\n' +
          'Policy ID: ' + bundle.policyId + '\n' +
          'Checksum: ' + bundle.policyChecksum + '\n' +
          'Bound Google Account: ' + bundle.boundGoogleAccount.email + '\n' +
          'Priority Domains: .gov.qa (2h SLA), .gov (2h SLA), .qa (4h SLA)\n' +
          'Transfer Allowed: FALSE (Site-locked & non-transferable)\n';

        var confirmHtml =
          '<div class="stack-md">' +
            '<p class="body-muted">Send a signed non-transferable policy JSON backup to your connected Google mailbox via <span class="mono">/api/gmail/send</span>?</p>' +
            '<div class="card-soil stack-xs" style="border:1px solid var(--hairline);">' +
              '<div class="row-between"><span class="caps-label">Recipient</span><span class="mono body-sm">' + UI.esc(googleUser.email) + '</span></div>' +
              '<div class="row-between"><span class="caps-label">Attachment</span><span class="mono body-sm">' + UI.esc(attName) + '</span></div>' +
              '<div class="row-between"><span class="caps-label">Lock Checksum</span><span class="mono body-sm" style="color:var(--chartreuse);">' + UI.esc(bundle.policyChecksum) + '</span></div>' +
            '</div>' +
            '<div class="row-between" style="align-items:center;padding-top:6px;">' +
              '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
              UI.splitCta({ label: 'Send Backup Email', variant: 'chartreuse', iconName: 'mail', attrs: 'id="set-confirm-g-backup"' }) +
            '</div>' +
          '</div>';

        var panel = UI.openModal(confirmHtml, { title: 'Confirm Gmail Policy Backup' });
        if (panel) {
          var sendBtn = panel.querySelector('#set-confirm-g-backup');
          if (sendBtn) {
            sendBtn.addEventListener('click', function () {
              UI.closeModal();
              UI.toast('Sending policy backup to ' + googleUser.email + '...', 'paper');
              gmail.sendMessage({
                to: googleUser.email,
                subject: subj,
                body: body,
                attachments: [{
                  filename: attName,
                  mimeType: 'application/json',
                  contentBase64: encodeUtf8Base64(jsonText)
                }]
              }).then(function (sent) {
                Store.recordAudit({
                  tenantId: tenant.id,
                  category: 'settings',
                  action: 'policy.backup.gmail',
                  resource: 'policy:' + bundle.policyId,
                  summary: 'Emailed non-transferable policy JSON backup (' + attName + ') to ' + googleUser.email + '.',
                  diff: { before: null, after: { recipient: googleUser.email, gmailId: sent && sent.id, checksum: bundle.policyChecksum } }
                });
                UI.toast('Policy backup emailed to ' + googleUser.email, 'chartreuse');
              }).catch(function (err) {
                settingsUiState.googleError = err.message || 'Failed to send policy backup.';
                renderSettings(container);
                UI.toast(settingsUiState.googleError, 'terracotta');
              });
            });
          }
        }
      });
    }

    /* Bindings: General & Security Forms */
    var genForm = container.querySelector('#settings-general-form');
    if (genForm) {
      genForm.addEventListener('submit', function (e) {
        e.preventDefault();
        Store.updateTenantSettings(tenant.id, {
          name: genForm.querySelector('#set-name').value.trim() || tenant.name,
          subdomain: genForm.querySelector('#set-subdomain').value.trim() || tenant.subdomain,
          region: genForm.querySelector('#set-region').value,
          domain: genForm.querySelector('#set-domain').value.trim() || tenant.domain,
          supportEmail: genForm.querySelector('#set-email').value.trim() || tenant.supportEmail,
          webhookUrl: genForm.querySelector('#set-webhook').value.trim() || tenant.webhookUrl
        }, 'Updated general branding, custom domain, and routing settings for ' + tenant.name + '.');
        global.LoamApp.rerender();
        UI.toast('Workspace branding & domain saved (audit logged)', 'chartreuse');
      });
    }

    container.querySelectorAll('[data-toggle-sec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-toggle-sec');
        var curVal = key === 'domainPriorityEnabled'
          ? (tenant.security[key] !== false)
          : !!tenant.security[key];
        var nextVal = !curVal;
        var patch = { security: {} };
        patch.security[key] = nextVal;
        if (key === 'qatarGeoPolicyEnabled' && !nextVal) {
          patch.security.ipAllowlist = '';
        }
        var labelMap = {
          domainPriorityEnabled: '.qa & .gov priority domain routing',
          ssoEnforced: 'SAML SSO enforcement',
          mfaRequired: 'mandatory 2FA',
          qatarGeoPolicyEnabled: 'Qatar-based geo & CIDR IP policy',
          policyGuardEnabled: 'strict policy escalation block'
        };
        Store.updateTenantSettings(
          tenant.id,
          patch,
          (nextVal ? 'Enabled ' : 'Disabled ') + (labelMap[key] || key) + ' for ' + tenant.name + '.'
        );
        global.LoamApp.rerender();
        UI.toast('Security policy updated and recorded in Audit Log', 'chartreuse');
      });
    });

    var unblockAllBtn = container.querySelector('[data-unblock-all-policies]');
    if (unblockAllBtn) {
      unblockAllBtn.addEventListener('click', function () {
        var count = Store.unblockSecurityPolicies();
        global.LoamApp.rerender();
        UI.toast('Policy guard unblocked & Qatar geo policy disabled across ' + count + ' sites', 'chartreuse');
      });
    }

    var secForm = container.querySelector('#settings-security-form');
    if (secForm) {
      secForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var allowVal = secForm.querySelector('#sec-allowlist').value.trim();
        Store.updateTenantSettings(tenant.id, {
          security: {
            ssoProvider: secForm.querySelector('#sec-idp').value,
            sessionTimeoutHours: Number(secForm.querySelector('#sec-timeout').value) || 12,
            auditRetentionDays: Number(secForm.querySelector('#sec-retention').value) || 365,
            ipAllowlist: allowVal,
            qatarGeoPolicyEnabled: allowVal ? !!tenant.security.qatarGeoPolicyEnabled : false
          }
        }, 'Updated SSO provider, session timeout, and geo/IP policy for ' + tenant.name + '.');
        global.LoamApp.rerender();
        UI.toast('Security policies saved (audit logged)', 'chartreuse');
      });
    }

    var rotBtn = container.querySelector('[data-danger-rotate]');
    if (rotBtn) {
      rotBtn.addEventListener('click', function () {
        UI.openConfirmModal({
          title: 'Rotate All Production API Keys',
          description: 'All existing service bearer tokens for ' + tenant.name + ' will be immediately revoked and replaced with a new key prefix.',
          resourceName: tenant.slug,
          confirmLabel: 'Rotate Signing Keys',
          variant: 'terracotta',
          onConfirm: function () {
            var prefix = Store.rotateApiKeys(tenant.id);
            global.LoamApp.rerender();
            UI.toast('API keys rotated — new prefix ' + prefix + ' (audit logged)', 'terracotta');
          }
        });
      });
    }

    var purgeBtn = container.querySelector('[data-danger-purge]');
    if (purgeBtn) {
      purgeBtn.addEventListener('click', function () {
        UI.openConfirmModal({
          title: 'Purge Staging Environment Data',
          description: 'This clears staging webhook queues and ephemeral test data for ' + tenant.name + '.',
          resourceName: tenant.slug,
          confirmLabel: 'Purge Staging',
          variant: 'terracotta',
          onConfirm: function () {
            Store.purgeStagingData(tenant.id);
            global.LoamApp.rerender();
            UI.toast('Staging data purged for ' + tenant.name + ' (audit logged)', 'chartreuse');
          }
        });
      });
    }

    var delBtn = container.querySelector('[data-danger-delete]');
    if (delBtn && !delBtn.disabled) {
      delBtn.addEventListener('click', function () {
        UI.openConfirmModal({
          title: 'Delete Organization Workspace',
          description: 'This permanently deletes "' + tenant.name + '" and switches your active scope to another workspace. Type the exact organization name to confirm.',
          resourceName: tenant.name,
          confirmLabel: 'Delete Organization',
          variant: 'terracotta',
          onConfirm: function () {
            var deletedName = tenant.name;
            if (Store.deleteTenant(tenant.id)) {
              global.LoamApp.navigate('overview');
              UI.toast('Deleted organization "' + deletedName + '" (audit logged)', 'terracotta');
            }
          }
        });
      });
    }
  }

  global.addEventListener('comunello:gmail-auth', function () {
    if (global.LoamApp && global.LoamApp.getCurrentRoute && global.LoamApp.getCurrentRoute() === 'settings') {
      var mainHost = document.getElementById('loam-main');
      if (mainHost) renderSettings(mainHost);
    }
  });

  global.LOAM_VIEWS.settings = renderSettings;
})(window);
