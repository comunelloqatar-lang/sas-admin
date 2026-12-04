/* ==========================================================================
   Loam — Multi-Tenant B2B SaaS Reactive Client Store (loam.saas.v1)
   Multi-workspace state: Tenants, Scoped Quotas, RBAC Matrix, Feature Flags,
   Immutable Audit Logs with JSON Diffs, Impersonation & Workspace Settings.
   ========================================================================== */

(function (global) {
  'use strict';

  var STORAGE_KEY = 'comunelloqa.ops.v1';

  var NAV_ITEMS = [
    { id: 'mail',         label: 'Mail Dashboard', section: 'Workspace', icon: 'mail', shortcut: 'G M' },
    { id: 'overview',     label: 'Site Overview', section: 'Workspace', icon: 'overview', shortcut: 'G O' },
    { id: 'inventory',    label: 'Gate Inventory', section: 'Workspace', icon: 'inventory', shortcut: 'G V' },
    { id: 'billing',      label: 'Quotes & Invoices', section: 'Workspace', icon: 'billing', shortcut: 'G B' },
    { id: 'analytics',    label: 'Analytics', section: 'Workspace', icon: 'analytics', shortcut: 'G N' },
    { id: 'flags',        label: 'Controller Flags', section: 'Delivery', icon: 'flags', shortcut: 'G F' },
    { id: 'developers',   label: 'API & Webhooks', section: 'Delivery', icon: 'code', shortcut: 'G D' },
    { id: 'integrations', label: 'Integrations', section: 'Delivery', icon: 'plug', shortcut: 'G I' },
    { id: 'rbac',         label: 'Users & Access', section: 'Governance', icon: 'users', shortcut: 'G U' },
    { id: 'audit',        label: 'Audit Log', section: 'Governance', icon: 'audit', shortcut: 'G A' },
    { id: 'alerts',       label: 'Alerts & Rules', section: 'Governance', icon: 'bell', shortcut: 'G R' },
    { id: 'settings',     label: 'Site Settings', section: 'System', icon: 'settings', shortcut: 'G S' }
  ];

  var RBAC_MODULES = [
    { id: 'workspaces', label: 'Sites & Telemetry', desc: 'Gate uptime, telemetry throughput, and controller quotas' },
    { id: 'rbac',       label: 'Operators & Technicians', desc: 'Field technician roster, invite tokens, and role policies' },
    { id: 'flags',      label: 'Controller Flags', desc: 'ANPR, GSM relay, and barrier firmware rollouts' },
    { id: 'audit',      label: 'Audit Log & Forensics', desc: 'Security trail inspection, AI queries, CSV export' },
    { id: 'billing',    label: 'AMC Billing (QAR)', desc: 'Maintenance contracts, QAR ledgers, invoices, seat caps' }
  ];

  var RBAC_ACTIONS = ['read', 'write', 'admin', 'billing'];

  function extractHostnameFromInput(raw) {
    var str = String(raw || '').trim().toLowerCase();
    if (!str) return '';
    var angle = str.match(/<([^>]+)>/);
    if (angle && angle[1]) str = angle[1].trim();
    var atIdx = str.lastIndexOf('@');
    if (atIdx !== -1) {
      str = str.slice(atIdx + 1);
    } else {
      str = str.replace(/^https?:\/\//, '');
    }
    var token = str.split(/[\s,;/|()[\]{}'"]+/)[0] || '';
    return token.replace(/:\d+$/, '').replace(/\.+$/, '');
  }

  function getDomainPriority(emailOrDomain) {
    var host = extractHostnameFromInput(emailOrDomain);
    if (!host) {
      var rawLower = String(emailOrDomain || '').toLowerCase();
      if (/\.gov\.qa\b|\.gov\b/.test(rawLower)) {
        return { level: 'gov', rank: 3, label: '.GOV Priority', suffix: '.gov', slaHours: 2, chipClass: 'chip--chartreuse', host: '' };
      }
      if (/\.qa\b/.test(rawLower)) {
        return { level: 'qa', rank: 2, label: '.QA Priority', suffix: '.qa', slaHours: 4, chipClass: 'chip--lilac', host: '' };
      }
      return { level: 'standard', rank: 1, label: 'Standard', suffix: '', slaHours: 24, chipClass: '', host: '' };
    }
    if (/\.gov\.qa$/i.test(host) || /\.gov(?:\.[a-z]{2})?$/i.test(host)) {
      return { level: 'gov', rank: 3, label: '.GOV Priority', suffix: '.gov', slaHours: 2, chipClass: 'chip--chartreuse', host: host };
    }
    if (/\.qa$/i.test(host)) {
      return { level: 'qa', rank: 2, label: '.QA Priority', suffix: '.qa', slaHours: 4, chipClass: 'chip--lilac', host: host };
    }
    return { level: 'standard', rank: 1, label: 'Standard', suffix: '', slaHours: 24, chipClass: '', host: host };
  }

  function computePolicyChecksum(tenant) {
    if (!tenant) return 'CQ-POL-00000000';
    var sec = tenant.security || {};
    var payload = JSON.stringify({
      id: tenant.id,
      slug: tenant.slug,
      domain: tenant.domain,
      nonTransferable: true,
      policyTransferAllowed: false,
      domainPriorityEnabled: sec.domainPriorityEnabled !== false,
      priorityDomains: ['.qa', '.gov', '.gov.qa'],
      boundGoogleAccount: String(sec.boundGoogleAccount || '').toLowerCase(),
      ssoEnforced: !!sec.ssoEnforced,
      mfaRequired: !!sec.mfaRequired,
      qatarGeoPolicyEnabled: !!sec.qatarGeoPolicyEnabled,
      policyGuardEnabled: !!sec.policyGuardEnabled,
      sessionTimeoutHours: Number(sec.sessionTimeoutHours) || 12,
      auditRetentionDays: Number(sec.auditRetentionDays) || 365
    });
    var hash = 2166136261;
    for (var i = 0; i < payload.length; i++) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    var hex = (hash >>> 0).toString(16).toUpperCase();
    while (hex.length < 8) hex = '0' + hex;
    return 'CQ-POL-' + hex;
  }

  function createSeedState() {
    var seed = {
      version: 2,
      operator: {
        id: 'op_tariq',
        name: 'Tariq Al-Mansoori',
        email: 'comunelloqa@gmail.com',
        role: 'Qatar Operations Director',
        avatar: './src/assets/images/operator_avatar_1796355288437.jpg',
        ip: '185.28.44.18'
      },
      activeTenantId: 'org_alpha',
      impersonatingTenantId: null,
      activeEnv: 'prod',
      sidebarCollapsed: false,

      tenants: [
        {
          id: 'org_alpha',
          name: 'Lusail Marina Towers',
          slug: 'lusail-marina',
          monogram: 'LM',
          plan: 'Enterprise',
          mrr: 6400,
          status: 'Active',
          region: 'qa-lusail-01',
          domain: 'lusail.comunelloqatar.com',
          subdomain: 'lusail',
          supportEmail: 'facilities@lusailmarina.qa',
          webhookUrl: 'https://hooks.comunelloqatar.com/lusail/events',
          createdAt: '2025-04-12',
          uptimePct: 99.98,
          errorBudgetPct: 94,
          p95LatencyMs: 68,
          seatLimit: 60,
          quotas: {
            api: { used: 8420000, limit: 10000000, unit: 'req/mo' },
            storage: { used: 382, limit: 500, unit: 'GB' },
            webhooks: { used: 148200, limit: 250000, unit: 'events' }
          },
          dailyApiSeries: [510, 540, 595, 620, 608, 490, 465, 645, 710, 742, 725, 790, 815, 842],
          security: {
            ssoEnforced: true,
            ssoProvider: 'SAML 2.0 Identity Provider',
            mfaRequired: true,
            qatarGeoPolicyEnabled: false,
            policyGuardEnabled: false,
            domainPriorityEnabled: true,
            priorityDomains: ['.qa', '.gov', '.gov.qa'],
            nonTransferable: true,
            policyTransferAllowed: false,
            boundGoogleAccount: 'comunelloqa@gmail.com',
            googleConnectedVerified: false,
            policyId: 'pol_lusail_marina',
            sessionTimeoutHours: 12,
            auditRetentionDays: 365,
            ipAllowlist: ''
          }
        },
        {
          id: 'org_beta',
          name: 'The Pearl Villa Compound',
          slug: 'pearl-compound',
          monogram: 'PC',
          plan: 'Enterprise',
          mrr: 8200,
          status: 'Active',
          region: 'qa-doha-01',
          domain: 'pearl.comunelloqatar.com',
          subdomain: 'pearl',
          supportEmail: 'security@thepearl.qa',
          webhookUrl: 'https://hooks.comunelloqatar.com/pearl/events',
          createdAt: '2025-01-28',
          uptimePct: 99.99,
          errorBudgetPct: 98,
          p95LatencyMs: 52,
          seatLimit: 100,
          quotas: {
            api: { used: 14100000, limit: 20000000, unit: 'req/mo' },
            storage: { used: 890, limit: 1000, unit: 'GB' },
            webhooks: { used: 412000, limit: 500000, unit: 'events' }
          },
          dailyApiSeries: [890, 920, 960, 980, 1010, 840, 820, 1040, 1090, 1120, 1180, 1210, 1190, 1245],
          security: {
            ssoEnforced: true,
            ssoProvider: 'OIDC Enterprise Federation',
            mfaRequired: true,
            qatarGeoPolicyEnabled: false,
            policyGuardEnabled: false,
            domainPriorityEnabled: true,
            priorityDomains: ['.qa', '.gov', '.gov.qa'],
            nonTransferable: true,
            policyTransferAllowed: false,
            boundGoogleAccount: 'comunelloqa@gmail.com',
            googleConnectedVerified: false,
            policyId: 'pol_pearl_compound',
            sessionTimeoutHours: 8,
            auditRetentionDays: 730,
            ipAllowlist: ''
          }
        },
        {
          id: 'org_gamma',
          name: 'Al Wakrah Logistics Park',
          slug: 'wakrah-logistics',
          monogram: 'WL',
          plan: 'Scale',
          mrr: 2800,
          status: 'Active',
          region: 'qa-wakrah-01',
          domain: 'wakrah.comunelloqatar.com',
          subdomain: 'wakrah',
          supportEmail: 'ops@wakrahpark.qa',
          webhookUrl: 'https://hooks.comunelloqatar.com/wakrah/events',
          createdAt: '2025-09-03',
          uptimePct: 99.92,
          errorBudgetPct: 81,
          p95LatencyMs: 94,
          seatLimit: 25,
          quotas: {
            api: { used: 4550000, limit: 5000000, unit: 'req/mo' },
            storage: { used: 142, limit: 250, unit: 'GB' },
            webhooks: { used: 89400, limit: 100000, unit: 'events' }
          },
          dailyApiSeries: [240, 265, 290, 315, 340, 280, 260, 355, 380, 410, 425, 440, 452, 468],
          security: {
            ssoEnforced: false,
            ssoProvider: 'Directory Sync (SCIM 2.0)',
            mfaRequired: true,
            qatarGeoPolicyEnabled: false,
            policyGuardEnabled: false,
            domainPriorityEnabled: true,
            priorityDomains: ['.qa', '.gov', '.gov.qa'],
            nonTransferable: true,
            policyTransferAllowed: false,
            boundGoogleAccount: 'comunelloqa@gmail.com',
            googleConnectedVerified: false,
            policyId: 'pol_wakrah_logistics',
            sessionTimeoutHours: 24,
            auditRetentionDays: 90,
            ipAllowlist: ''
          }
        },
        {
          id: 'org_delta',
          name: 'Al Rayyan Private Estates',
          slug: 'rayyan-estates',
          monogram: 'RE',
          plan: 'Growth',
          mrr: 950,
          status: 'Trial',
          region: 'qa-rayyan-01',
          domain: 'rayyan.comunelloqatar.com',
          subdomain: 'rayyan',
          supportEmail: 'infra@rayyanestates.qa',
          webhookUrl: 'https://hooks.comunelloqatar.com/rayyan/events',
          createdAt: '2026-11-08',
          uptimePct: 99.95,
          errorBudgetPct: 91,
          p95LatencyMs: 74,
          seatLimit: 15,
          quotas: {
            api: { used: 620000, limit: 2000000, unit: 'req/mo' },
            storage: { used: 34, limit: 100, unit: 'GB' },
            webhooks: { used: 18500, limit: 50000, unit: 'events' }
          },
          dailyApiSeries: [22, 28, 35, 41, 48, 32, 30, 52, 58, 63, 66, 71, 74, 79],
          security: {
            ssoEnforced: false,
            ssoProvider: 'Not Configured',
            mfaRequired: false,
            qatarGeoPolicyEnabled: false,
            policyGuardEnabled: false,
            domainPriorityEnabled: true,
            priorityDomains: ['.qa', '.gov', '.gov.qa'],
            nonTransferable: true,
            policyTransferAllowed: false,
            boundGoogleAccount: 'comunelloqa@gmail.com',
            googleConnectedVerified: false,
            policyId: 'pol_rayyan_estates',
            sessionTimeoutHours: 48,
            auditRetentionDays: 30,
            ipAllowlist: ''
          }
        }
      ],

      roles: [
        {
          id: 'role_owner',
          name: 'Site Owner',
          description: 'Full control over Qatar site gate policies, RBAC, controller flags, and QAR AMC billing.',
          system: true,
          permissions: {
            workspaces: { read: true, write: true, admin: true, billing: true },
            tenants:    { read: true, write: true, admin: true, billing: true },
            rbac:       { read: true, write: true, admin: true, billing: false },
            flags:      { read: true, write: true, admin: true, billing: false },
            audit:      { read: true, write: false, admin: true, billing: false },
            billing:    { read: true, write: true, admin: true, billing: true }
          }
        },
        {
          id: 'role_sec_admin',
          name: 'Security & Gate Admin',
          description: 'Manages SSO/2FA policies, ANPR operator roles, and immutable gate audit logs.',
          system: true,
          permissions: {
            workspaces: { read: true, write: true, admin: false, billing: false },
            tenants:    { read: true, write: false, admin: true, billing: false },
            rbac:       { read: true, write: true, admin: true, billing: false },
            flags:      { read: true, write: false, admin: false, billing: false },
            audit:      { read: true, write: true, admin: true, billing: false },
            billing:    { read: true, write: false, admin: false, billing: false }
          }
        },
        {
          id: 'role_release_eng',
          name: 'Field Technician',
          description: 'Controls gate controller firmware flags, GSM relay tests, and site rollout overrides.',
          system: false,
          permissions: {
            workspaces: { read: true, write: false, admin: false, billing: false },
            tenants:    { read: true, write: false, admin: false, billing: false },
            rbac:       { read: true, write: false, admin: false, billing: false },
            flags:      { read: true, write: true, admin: true, billing: false },
            audit:      { read: true, write: false, admin: false, billing: false },
            billing:    { read: false, write: false, admin: false, billing: false }
          }
        },
        {
          id: 'role_billing',
          name: 'AMC Billing Analyst',
          description: 'Monitors QAR AMC contracts, maintenance visits, seat caps, and recurring revenue.',
          system: false,
          permissions: {
            workspaces: { read: true, write: false, admin: false, billing: true },
            tenants:    { read: true, write: false, admin: false, billing: true },
            rbac:       { read: true, write: false, admin: false, billing: false },
            flags:      { read: false, write: false, admin: false, billing: false },
            audit:      { read: true, write: false, admin: false, billing: false },
            billing:    { read: true, write: true, admin: false, billing: true }
          }
        }
      ],

      members: [
        /* Lusail Marina Towers */
        { id: 'm1', tenantId: 'org_alpha', name: 'Tariq Al-Mansoori', email: 'comunelloqa@gmail.com', roleId: 'role_owner', status: 'Active', mfa: true, lastActive: '2m ago' },
        { id: 'm2', tenantId: 'org_alpha', name: 'Khalid Al-Kuwari', email: 'khalid@comunelloqatar.com', roleId: 'role_sec_admin', status: 'Active', mfa: true, lastActive: '18m ago' },
        { id: 'm3', tenantId: 'org_alpha', name: 'Rami Haddad', email: 'rami@comunelloqatar.com', roleId: 'role_release_eng', status: 'Active', mfa: true, lastActive: '41m ago' },
        { id: 'm4', tenantId: 'org_alpha', name: 'Fatima Al-Thani', email: 'fatima@comunelloqatar.com', roleId: 'role_billing', status: 'Active', mfa: true, lastActive: '3h ago' },
        { id: 'm5', tenantId: 'org_alpha', name: 'Sami Darwish', email: 'sami@comunelloqatar.com', roleId: 'role_release_eng', status: 'Active', mfa: false, lastActive: '6d ago' },
        /* The Pearl Villa Compound */
        { id: 'm6', tenantId: 'org_beta', name: 'Noura Al-Sulaiti', email: 'noura@thepearl.qa', roleId: 'role_owner', status: 'Active', mfa: true, lastActive: '5m ago' },
        { id: 'm7', tenantId: 'org_beta', name: 'Marco Bellini', email: 'marco@comunelloqatar.com', roleId: 'role_sec_admin', status: 'Active', mfa: true, lastActive: '29m ago' },
        { id: 'm8', tenantId: 'org_beta', name: 'Imran Qureshi', email: 'imran@comunelloqatar.com', roleId: 'role_release_eng', status: 'Active', mfa: true, lastActive: '1h ago' },
        { id: 'm9', tenantId: 'org_beta', name: 'Layla Nasser', email: 'layla@thepearl.qa', roleId: 'role_billing', status: 'Active', mfa: true, lastActive: '4h ago' },
        /* Al Wakrah Logistics Park */
        { id: 'm10', tenantId: 'org_gamma', name: 'Faisal Al-Marri', email: 'faisal@wakrahpark.qa', roleId: 'role_owner', status: 'Active', mfa: true, lastActive: '12m ago' },
        { id: 'm11', tenantId: 'org_gamma', name: 'Yousef Haddad', email: 'yousef@comunelloqatar.com', roleId: 'role_release_eng', status: 'Active', mfa: true, lastActive: '52m ago' },
        { id: 'm12', tenantId: 'org_gamma', name: 'bilal.khan', email: 'bilal@wakrahpark.qa', roleId: 'role_sec_admin', status: 'Active', mfa: false, lastActive: '2d ago' },
        /* Al Rayyan Private Estates */
        { id: 'm13', tenantId: 'org_delta', name: 'Hamad Al-Naimi', email: 'hamad@rayyanestates.qa', roleId: 'role_owner', status: 'Active', mfa: true, lastActive: '9m ago' },
        { id: 'm14', tenantId: 'org_delta', name: 'Zaid Farooq', email: 'zaid@comunelloqatar.com', roleId: 'role_release_eng', status: 'Active', mfa: false, lastActive: '5h ago' }
      ],

      invitations: [
        { id: 'inv1', tenantId: 'org_alpha', email: 'salma.ahmed@comunelloqatar.com', roleId: 'role_sec_admin', invitedBy: 'Tariq Al-Mansoori', sentAt: '2026-11-28', expiresAt: '2026-12-05', token: 'inv_cq_9f8a21c4' },
        { id: 'inv2', tenantId: 'org_alpha', email: 'omar.farid@comunelloqatar.com', roleId: 'role_release_eng', invitedBy: 'Khalid Al-Kuwari', sentAt: '2026-11-29', expiresAt: '2026-12-06', token: 'inv_cq_4e7b10d9' },
        { id: 'inv3', tenantId: 'org_beta', email: 'amna.khalifa@thepearl.qa', roleId: 'role_billing', invitedBy: 'Noura Al-Sulaiti', sentAt: '2026-11-27', expiresAt: '2026-12-04', token: 'inv_pc_2c1a99f0' },
        { id: 'inv4', tenantId: 'org_gamma', email: 'karim.zaidi@wakrahpark.qa', roleId: 'role_release_eng', invitedBy: 'Faisal Al-Marri', sentAt: '2026-11-29', expiresAt: '2026-12-06', token: 'inv_wl_7b2d41e2' }
      ],

      featureFlags: [
        {
          id: 'ff_1',
          key: 'anpr_plate_sync',
          name: 'ANPR License Plate Barrier Sync',
          description: 'Automatically syncs approved resident & fleet license plates across Comunello Limitless barriers in under 2s.',
          owner: 'Khalid Al-Kuwari',
          environments: { dev: true, staging: true, prod: true },
          rolloutPercent: 100,
          overrides: { org_delta: 'force_off' },
          updatedAt: '2026-11-29 11:20 UTC'
        },
        {
          id: 'ff_2',
          key: 'gsm_remote_relay_v2',
          name: 'GSM & Cloud Relay Failsafe v2',
          description: 'Dual-path GSM + fiber command telemetry for hydraulic rising bollards and sliding gate motors.',
          owner: 'Rami Haddad',
          environments: { dev: true, staging: true, prod: false },
          rolloutPercent: 25,
          overrides: { org_beta: 'force_on' },
          updatedAt: '2026-11-29 09:45 UTC'
        },
        {
          id: 'ff_3',
          key: 'solar_battery_telemetry',
          name: 'Solar & 24V Battery Health Stream',
          description: 'Reports desert heat thermal throttling, 24V backup voltage, and motor cycle counts every 60 seconds.',
          owner: 'Tariq Al-Mansoori',
          environments: { dev: true, staging: true, prod: true },
          rolloutPercent: 50,
          overrides: { org_alpha: 'force_on', org_gamma: 'force_off' },
          updatedAt: '2026-11-28 17:12 UTC'
        },
        {
          id: 'ff_4',
          key: 'multi_lane_anti_passback',
          name: 'Multi-Lane Anti-Passback Enforcement',
          description: 'Prevents tailgating across paired entry/exit UHF readers at commercial parking basements.',
          owner: 'Rami Haddad',
          environments: { dev: true, staging: false, prod: true },
          rolloutPercent: 40,
          overrides: { org_alpha: 'force_on', org_beta: 'force_on' },
          updatedAt: '2026-11-27 14:30 UTC'
        },
        {
          id: 'ff_5',
          key: 'amc_auto_dispatch',
          name: 'AMC Preventive Dispatch Scheduler',
          description: 'Schedules quarterly lubrication, photocell alignment, and encoder calibration work orders automatically.',
          owner: 'Marco Bellini',
          environments: { dev: true, staging: true, prod: false },
          rolloutPercent: 10,
          overrides: {},
          updatedAt: '2026-11-26 20:05 UTC'
        },
        {
          id: 'ff_6',
          key: 'gmail_service_triage',
          name: 'Gmail Backend Service Triage',
          description: 'Connects comunelloqa@gmail.com to the Express /api/gmail backend for AMC and site support correspondence.',
          owner: 'Tariq Al-Mansoori',
          environments: { dev: true, staging: true, prod: true },
          rolloutPercent: 100,
          overrides: { org_alpha: 'force_on' },
          updatedAt: '2026-11-29 13:05 UTC'
        }
      ],

      _qatarGeoUnblockedV1: true,
      _mediumGateCompanyV1: true,
      _priorityPolicyNonTransferableV1: true,

      auditLogs: [
        {
          id: 'aud_1019',
          timestamp: '2026-12-03T19:51:00Z',
          tenantId: 'org_alpha',
          actor: 'Tariq Al-Mansoori',
          actorRole: 'Qatar Operations Director',
          ip: '185.28.44.18',
          env: 'prod',
          category: 'settings',
          action: 'security.policy.unblock_geo_disable',
          resource: 'policy:qatar-geo-and-rbac-guard',
          outcome: 'success',
          summary: 'Unblocked RBAC security policy guard, restored Sami Darwish access, and disabled Qatar-based geo IP restriction across all sites.',
          diff: {
            before: {
              qatarGeoPolicyEnabled: true,
              policyGuardEnabled: true,
              ipAllowlistRestricted: true,
              samiDarwishStatus: 'Suspended'
            },
            after: {
              qatarGeoPolicyEnabled: false,
              policyGuardEnabled: false,
              ipAllowlist: '',
              samiDarwishStatus: 'Active'
            }
          }
        },
        {
          id: 'aud_1018',
          timestamp: '2026-11-29T21:42:10Z',
          tenantId: 'org_alpha',
          actor: 'Sami Darwish',
          actorRole: 'Field Technician',
          ip: '185.220.101.14',
          env: 'prod',
          category: 'rbac',
          action: 'rbac.permission.update',
          resource: 'role:role_release_eng',
          outcome: 'denied',
          summary: 'Attempted to grant Admin + Billing write on AMC Billing without Security & Gate Admin scope.',
          diff: {
            before: { module: 'billing', read: false, write: false, admin: false, billing: false },
            after: { module: 'billing', read: true, write: true, admin: true, billing: true, rejectedReason: 'MISSING_RBAC_ADMIN' }
          }
        },
        {
          id: 'aud_1017',
          timestamp: '2026-11-29T20:15:33Z',
          tenantId: 'org_alpha',
          actor: 'Sami Darwish',
          actorRole: 'Field Technician',
          ip: '185.220.101.14',
          env: 'prod',
          category: 'rbac',
          action: 'rbac.role.assign',
          resource: 'member:sami@comunelloqatar.com',
          outcome: 'failed',
          summary: 'Failed self-escalation from Field Technician to Site Owner blocked by policy guard.',
          diff: {
            before: { member: 'sami@comunelloqatar.com', roleId: 'role_release_eng' },
            after: { member: 'sami@comunelloqatar.com', attemptedRoleId: 'role_owner', error: 'ERR_SELF_ESCALATION_DENIED' }
          }
        },
        {
          id: 'aud_1016',
          timestamp: '2026-11-29T19:08:04Z',
          tenantId: 'org_alpha',
          actor: 'Khalid Al-Kuwari',
          actorRole: 'Security & Gate Admin',
          ip: '185.28.44.24',
          env: 'prod',
          category: 'rbac',
          action: 'member.status.suspend',
          resource: 'member:sami@comunelloqatar.com',
          outcome: 'success',
          summary: 'Suspended Sami Darwish following repeated unauthorized privilege escalation attempts.',
          diff: {
            before: { status: 'Active', mfa: false },
            after: { status: 'Suspended', mfa: false, reason: 'Anomalous RBAC escalation' }
          }
        },
        {
          id: 'aud_1015',
          timestamp: '2026-11-29T17:45:19Z',
          tenantId: 'org_alpha',
          actor: 'Rami Haddad',
          actorRole: 'Field Technician',
          ip: '185.28.44.51',
          env: 'prod',
          category: 'flags',
          action: 'flag.rollout.update',
          resource: 'flag:gsm_remote_relay_v2',
          outcome: 'success',
          summary: 'Adjusted rollout percentage for GSM & Cloud Relay Failsafe v2 to 25% of Qatar compounds.',
          diff: {
            before: { rolloutPercent: 10, prod: false },
            after: { rolloutPercent: 25, prod: false }
          }
        },
        {
          id: 'aud_1014',
          timestamp: '2026-11-29T16:11:50Z',
          tenantId: 'org_beta',
          actor: 'Marco Bellini',
          actorRole: 'Security & Gate Admin',
          ip: '185.28.45.88',
          env: 'prod',
          category: 'flags',
          action: 'flag.override.set',
          resource: 'flag:gsm_remote_relay_v2',
          outcome: 'success',
          summary: 'Added forced ON site override for The Pearl Villa Compound rising bollard relay.',
          diff: {
            before: { overrides: {} },
            after: { overrides: { org_beta: 'force_on' } }
          }
        },
        {
          id: 'aud_1013',
          timestamp: '2026-11-28T23:19:44Z',
          tenantId: 'org_gamma',
          actor: 'bilal.khan',
          actorRole: 'Security & Gate Admin',
          ip: '185.28.48.71',
          env: 'prod',
          category: 'rbac',
          action: 'rbac.permission.update',
          resource: 'role:role_billing',
          outcome: 'failed',
          summary: 'Failed permission update on AMC Billing Analyst role due to expired 2FA step-up token.',
          diff: {
            before: { module: 'tenants', admin: false },
            after: { module: 'tenants', attemptedAdmin: true, error: 'ERR_MFA_STEPUP_EXPIRED' }
          }
        },
        {
          id: 'aud_1012',
          timestamp: '2026-11-28T18:30:12Z',
          tenantId: 'org_alpha',
          actor: 'Tariq Al-Mansoori',
          actorRole: 'Qatar Operations Director',
          ip: '185.28.44.18',
          env: 'prod',
          category: 'settings',
          action: 'security.sso.enforce',
          resource: 'tenant:org_alpha',
          outcome: 'success',
          summary: 'Verified SAML 2.0 assertion certificate and enforced SSO across Lusail Marina Towers.',
          diff: {
            before: { ssoEnforced: false, sessionTimeoutHours: 24 },
            after: { ssoEnforced: true, sessionTimeoutHours: 12 }
          }
        },
        {
          id: 'aud_1011',
          timestamp: '2026-11-27T14:32:00Z',
          tenantId: 'org_alpha',
          actor: 'Rami Haddad',
          actorRole: 'Field Technician',
          ip: '185.28.44.51',
          env: 'prod',
          category: 'flags',
          action: 'flag.env.toggle',
          resource: 'flag:multi_lane_anti_passback',
          outcome: 'success',
          summary: 'Enabled Multi-Lane Anti-Passback Enforcement in Prod while Staging remained OFF (parity drift).',
          diff: {
            before: { staging: false, prod: false },
            after: { staging: false, prod: true }
          }
        },
        {
          id: 'aud_1010',
          timestamp: '2026-11-26T15:04:22Z',
          tenantId: 'org_beta',
          actor: 'Noura Al-Sulaiti',
          actorRole: 'Site Owner',
          ip: '185.28.45.15',
          env: 'prod',
          category: 'rbac',
          action: 'rbac.invite.create',
          resource: 'invite:amna.khalifa@thepearl.qa',
          outcome: 'success',
          summary: 'Issued signed invite link for AMC Billing Analyst seat (expires Dec 4).',
          diff: {
            before: null,
            after: { email: 'amna.khalifa@thepearl.qa', roleId: 'role_billing' }
          }
        },
        {
          id: 'aud_1009',
          timestamp: '2026-11-25T11:22:09Z',
          tenantId: 'org_delta',
          actor: 'Zaid Farooq',
          actorRole: 'Field Technician',
          ip: '185.28.49.209',
          env: 'staging',
          category: 'rbac',
          action: 'rbac.permission.update',
          resource: 'role:role_owner',
          outcome: 'denied',
          summary: 'Denied modification of immutable Site Owner system role permissions.',
          diff: {
            before: { role: 'role_owner', system: true },
            after: { attemptedAction: 'revoke_audit_admin', error: 'ERR_SYSTEM_ROLE_IMMUTABLE' }
          }
        },
        {
          id: 'aud_1008',
          timestamp: '2026-11-24T09:15:40Z',
          tenantId: 'org_gamma',
          actor: 'Faisal Al-Marri',
          actorRole: 'Site Owner',
          ip: '185.28.48.19',
          env: 'prod',
          category: 'billing',
          action: 'quota.threshold.warn',
          resource: 'tenant:org_gamma/api',
          outcome: 'success',
          summary: 'Monthly ANPR & gate telemetry utilization crossed 90% threshold at Al Wakrah Logistics Park.',
          diff: {
            before: { usedPercent: 84 },
            after: { usedPercent: 91, alertSentTo: 'ops@wakrahpark.qa' }
          }
        },
        {
          id: 'aud_1007',
          timestamp: '2026-11-23T16:48:03Z',
          tenantId: 'org_alpha',
          actor: 'Tariq Al-Mansoori',
          actorRole: 'Qatar Operations Director',
          ip: '185.28.44.18',
          env: 'prod',
          category: 'tenants',
          action: 'tenant.impersonation.start',
          resource: 'tenant:org_gamma',
          outcome: 'success',
          summary: 'Started time-boxed support impersonation session for Al Wakrah barrier webhook debugging.',
          diff: {
            before: { impersonatingTenantId: null },
            after: { impersonatingTenantId: 'org_gamma', ticket: 'CQ-4812' }
          }
        },
        {
          id: 'aud_1006',
          timestamp: '2026-11-18T10:12:55Z',
          tenantId: 'org_beta',
          actor: 'Layla Nasser',
          actorRole: 'AMC Billing Analyst',
          ip: '185.28.45.41',
          env: 'prod',
          category: 'rbac',
          action: 'rbac.permission.update',
          resource: 'role:role_billing',
          outcome: 'failed',
          summary: 'Historical failed permission change (>7 days ago) rejected by dual-approval policy.',
          diff: {
            before: { module: 'flags', write: false },
            after: { module: 'flags', attemptedWrite: true, error: 'ERR_DUAL_APPROVAL_REQUIRED' }
          }
        }
      ],

      /* Billing Profiles & Invoices (QAR) */
      billingProfiles: {
        org_alpha: { cycle: 'annual', cardBrand: 'QNB Corporate Card', cardLast4: '4829', cardExp: '09/2028', taxId: 'QA-CR-104829', billingEmail: 'ap@lusailmarina.qa', nextRenewal: '2026-12-15' },
        org_beta:  { cycle: 'annual', cardBrand: 'QIB Corporate IBAN', cardLast4: '9041', cardExp: '04/2029', taxId: 'QA-CR-298410', billingEmail: 'finance@thepearl.qa', nextRenewal: '2026-12-01' },
        org_gamma: { cycle: 'monthly', cardBrand: 'Wire Transfer', cardLast4: '3017', cardExp: '11/2027', taxId: 'QA-CR-440281', billingEmail: 'billing@wakrahpark.qa', nextRenewal: '2026-12-03' },
        org_delta: { cycle: 'monthly', cardBrand: 'Corporate Card', cardLast4: '7712', cardExp: '06/2028', taxId: 'QA-CR-118203', billingEmail: 'ops@rayyanestates.qa', nextRenewal: '2026-12-08' }
      },

      invoices: [
        { id: 'inv_2026_1108', number: 'CQ-2026-1108', tenantId: 'org_alpha', customerName: 'Lusail Marina Towers', customerEmail: 'facilities@lusailmarina.qa', siteLocation: 'Lusail Marina, Qatar', docKind: 'Hardware & Install', date: '2026-11-28', plan: 'Project', seats: 0, overage: 0, installationFeeQar: 1650, discountQar: 0, amount: 13530, status: 'Open', notes: 'North Basement Barrier Replacement', lineItems: [{ sku: 'COM-LIMIT-4M', desc: 'Comunello Limit 400 24V Boom Barrier (4m LED Arm)', qty: 1, unitPrice: 7200, total: 7200 }, { sku: 'COM-ANPR-CAM', desc: 'ANPR License Plate Reader (Qatar Plates)', qty: 1, unitPrice: 4650, total: 4650 }, { sku: 'COM-DART-24', desc: 'Comunello Dart Photocell Safety Beam Pair', qty: 1, unitPrice: 290, total: 290 }, { sku: 'INSTALL', desc: 'On-site commissioning, civil anchoring & loop calibration', qty: 1, unitPrice: 1390, total: 1390 }] },
        { id: 'inv_2026_1104', number: 'CQ-2026-1104', tenantId: 'org_alpha', customerName: 'Lusail Marina Towers', customerEmail: 'ap@lusailmarina.qa', siteLocation: 'Lusail, Qatar', docKind: 'AMC Contract', date: '2026-11-15', plan: 'Enterprise', seats: 60, overage: 420, amount: 6820, status: 'Paid', lineItems: [{ sku: 'AMC-ENT', desc: 'Quarterly Tower Barrier & Bollard AMC (16 lanes)', qty: 1, total: 6400 }, { sku: 'CALLOUT', desc: 'After-hours emergency call-out surcharge', qty: 1, total: 420 }] },
        { id: 'inv_2026_1101', number: 'CQ-2026-1101', tenantId: 'org_beta', customerName: 'The Pearl Villa Compound', customerEmail: 'finance@thepearl.qa', siteLocation: 'The Pearl-Qatar', docKind: 'AMC Contract', date: '2026-11-01', plan: 'Enterprise', seats: 100, overage: 0, amount: 6400, status: 'Paid', lineItems: [{ sku: 'AMC-ENT', desc: 'Compound Perimeter Sliding Gates & Bollards AMC', qty: 1, total: 6400 }] },
        { id: 'inv_2026_1103', number: 'CQ-2026-1103', tenantId: 'org_gamma', customerName: 'Al Wakrah Logistics Park', customerEmail: 'billing@wakrahpark.qa', siteLocation: 'Al Wakrah, Qatar', docKind: 'AMC Contract', date: '2026-11-03', plan: 'Scale', seats: 25, overage: 310, amount: 3110, status: 'Open', lineItems: [{ sku: 'AMC-SCALE', desc: 'Industrial Heavy Sliding Gate & Barrier AMC', qty: 1, total: 2800 }, { sku: 'SPARES', desc: 'Keep 4-Ch Remotes & Safety Edge Replacement', qty: 1, total: 310 }] },
        { id: 'inv_2026_1015', number: 'CQ-2026-1015', tenantId: 'org_delta', customerName: 'Al Rayyan Private Estates', customerEmail: 'ops@rayyanestates.qa', siteLocation: 'Al Rayyan, Qatar', docKind: 'Hardware & Install', date: '2026-10-15', plan: 'Growth', seats: 15, overage: 0, amount: 4980, status: 'Paid', lineItems: [{ sku: 'COM-FORT-700', desc: 'Comunello Fort 700 24V Sliding Gate Motor Kit', qty: 1, total: 3450 }, { sku: 'COM-RACK-NYL', desc: 'Galvanized Steel-Core Nylon Gear Rack (5m)', qty: 5, total: 700 }, { sku: 'INSTALL', desc: 'Villa Gate Supply & Commissioning Labor', qty: 1, total: 830 }] }
      ],

      quotes: [
        {
          id: 'qt_2026_041',
          number: 'QT-2026-041',
          tenantId: 'org_delta',
          customerName: 'Al Rayyan Private Estates',
          customerEmail: 'infra@rayyanestates.qa',
          siteLocation: 'Al Rayyan North Villa #14, Qatar',
          projectTitle: 'Dual Villa Sliding Gate Automation + 4G GSM Entry',
          date: '2026-11-29',
          validUntil: '2026-12-13',
          status: 'Sent',
          source: 'Gemini AI',
          installationFeeQar: 1200,
          discountQar: 250,
          subtotalQar: 6290,
          totalQar: 7240,
          warrantyTerms: '24 months Comunello motor & board warranty; 12 months site workmanship',
          notes: 'Includes 6m nylon gear rack, dual safety photocells, 4 rolling-code remotes, and GSM 500-user controller.',
          lineItems: [
            { sku: 'COM-FORT-700', description: 'Comunello Fort 700 24V Sliding Gate Motor Kit (up to 700kg)', qty: 1, unitPriceQar: 3450, lineTotalQar: 3450 },
            { sku: 'COM-SWIFT-GSM', description: '4G/GSM Dual-Relay Gate Opener Module (500 Users)', qty: 1, unitPriceQar: 980, lineTotalQar: 980 },
            { sku: 'COM-RACK-NYL', description: 'Galvanized Steel-Core Nylon Gear Rack (1m Section)', qty: 6, unitPriceQar: 140, lineTotalQar: 840 },
            { sku: 'COM-DART-24', description: 'Comunello Dart Photocell Safety Beam Pair (180° Swivel)', qty: 2, unitPriceQar: 290, lineTotalQar: 580 },
            { sku: 'COM-KEEP-4CH', description: 'Comunello Keep 4-Channel Rolling Code Remote (433.92 MHz)', qty: 4, unitPriceQar: 110, lineTotalQar: 440 }
          ]
        },
        {
          id: 'qt_2026_040',
          number: 'QT-2026-040',
          tenantId: 'org_gamma',
          customerName: 'Al Wakrah Logistics Park',
          customerEmail: 'ops@wakrahpark.qa',
          siteLocation: 'Al Wakrah Gate B Cargo Bay, Qatar',
          projectTitle: '6m Heavy Boom Barrier & Dual-Loop Truck Lane Upgrade',
          date: '2026-11-26',
          validUntil: '2026-12-10',
          status: 'Approved',
          source: 'Manual',
          installationFeeQar: 1850,
          discountQar: 0,
          subtotalQar: 9810,
          totalQar: 11660,
          warrantyTerms: '24 months hardware warranty + 1 free 90-day torque check',
          notes: 'Requires Salwa store restock on COM-LIMIT-6M & COM-LOOP-DET prior to dispatch.',
          lineItems: [
            { sku: 'COM-LIMIT-6M', description: 'Comunello Limit 600 Heavy Duty Boom Barrier (6m)', qty: 1, unitPriceQar: 8900, lineTotalQar: 8900 },
            { sku: 'COM-LOOP-DET', description: 'Dual-Channel Inductive Vehicle Loop Detector + 50m Coil', qty: 1, unitPriceQar: 620, lineTotalQar: 620 },
            { sku: 'COM-DART-24', description: 'Comunello Dart Photocell Safety Beam Pair (180° Swivel)', qty: 1, unitPriceQar: 290, lineTotalQar: 290 }
          ]
        },
        {
          id: 'qt_2026_039',
          number: 'QT-2026-039',
          tenantId: 'org_alpha',
          customerName: 'Lusail Marina Towers',
          customerEmail: 'facilities@lusailmarina.qa',
          siteLocation: 'Lusail Marina Basement P1, Qatar',
          projectTitle: 'ANPR Barrier Sync & Photocell Safety Retrofit',
          date: '2026-11-20',
          validUntil: '2026-12-04',
          status: 'Converted',
          convertedInvoiceNumber: 'CQ-2026-1108',
          source: 'Gemini AI',
          installationFeeQar: 1390,
          discountQar: 0,
          subtotalQar: 12140,
          totalQar: 13530,
          warrantyTerms: '24 months Comunello Qatar warranty',
          notes: 'Converted directly into Invoice CQ-2026-1108.',
          lineItems: [
            { sku: 'COM-LIMIT-4M', description: 'Comunello Limit 400 24V Boom Barrier (4m LED Arm)', qty: 1, unitPriceQar: 7200, lineTotalQar: 7200 },
            { sku: 'COM-ANPR-CAM', description: 'Hikvision/Comunello ANPR License Plate Reader (Qatar Plates)', qty: 1, unitPriceQar: 4650, lineTotalQar: 4650 },
            { sku: 'COM-DART-24', description: 'Comunello Dart Photocell Safety Beam Pair (180° Swivel)', qty: 1, unitPriceQar: 290, lineTotalQar: 290 }
          ]
        }
      ],

      /* Comunello Qatar Gate Automation Hardware & Spares Inventory */
      inventory: [
        { id: 'inv_sku_01', sku: 'COM-FORT-700',  name: 'Comunello Fort 700 24V Sliding Gate Motor Kit (700kg)', category: 'Sliding Motors',   location: 'Salwa Road Store · Doha', qty: 9,  minQty: 4,  costQar: 2150, priceQar: 3450, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-29' },
        { id: 'inv_sku_02', sku: 'COM-FORT-1000', name: 'Comunello Fort 1000 AC Heavy Sliding Motor (1000kg)', category: 'Sliding Motors',   location: 'Salwa Road Store · Doha', qty: 3,  minQty: 4,  costQar: 2850, priceQar: 4400, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-28' },
        { id: 'inv_sku_03', sku: 'COM-ABACUS-300',name: 'Comunello Abacus 300 Dual Swing Gate Actuator Kit',     category: 'Swing Operators',  location: 'Salwa Road Store · Doha', qty: 6,  minQty: 3,  costQar: 2600, priceQar: 4150, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-27' },
        { id: 'inv_sku_04', sku: 'COM-EAGLE-5',   name: 'Comunello Eagle 5 Underground Hydraulic Swing Kit',    category: 'Swing Operators',  location: 'Salwa Road Store · Doha', qty: 2,  minQty: 2,  costQar: 4200, priceQar: 6500, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-25' },
        { id: 'inv_sku_05', sku: 'COM-LIMIT-4M',  name: 'Comunello Limit 400 24V Boom Barrier (4m LED Arm)',    category: 'Boom Barriers',    location: 'Salwa Road Store · Doha', qty: 5,  minQty: 3,  costQar: 4600, priceQar: 7200, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-29' },
        { id: 'inv_sku_06', sku: 'COM-LIMIT-6M',  name: 'Comunello Limit 600 Heavy Duty Boom Barrier (6m)',     category: 'Boom Barriers',    location: 'Lusail Van #1',           qty: 1,  minQty: 2,  costQar: 5800, priceQar: 8900, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-29' },
        { id: 'inv_sku_07', sku: 'BFT-STOP-H275', name: 'Hydraulic Rising Bollard 275x600mm Stainless + LED',   category: 'Rising Bollards',  location: 'Salwa Road Store · Doha', qty: 2,  minQty: 3,  costQar: 7900, priceQar: 11800,supplier: 'Comunello Qatar Security',  updatedAt: '2026-11-24' },
        { id: 'inv_sku_08', sku: 'COM-KONE-PCB',  name: 'Comunello K-ONE 24V Universal Control Board',          category: 'Control & Logic',  location: 'Lusail Van #1',           qty: 11, minQty: 5,  costQar: 620,  priceQar: 1150, supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-28' },
        { id: 'inv_sku_09', sku: 'COM-DART-24',   name: 'Comunello Dart Photocell Safety Beam Pair (180°)',     category: 'Safety & Sensors', location: 'Wakrah Van #2',           qty: 18, minQty: 8,  costQar: 145,  priceQar: 290,  supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-29' },
        { id: 'inv_sku_10', sku: 'COM-SWIFT-GSM', name: '4G/GSM Dual-Relay Gate Opener Module (500 Users)',     category: 'Access Control',   location: 'Salwa Road Store · Doha', qty: 7,  minQty: 4,  costQar: 540,  priceQar: 980,  supplier: 'Gulf Access Telecom QA',    updatedAt: '2026-11-27' },
        { id: 'inv_sku_11', sku: 'COM-ANPR-CAM',  name: 'Hikvision/Comunello ANPR Plate Reader (Qatar Plates)', category: 'Access Control',   location: 'Salwa Road Store · Doha', qty: 4,  minQty: 2,  costQar: 2900, priceQar: 4650, supplier: 'Gulf Access Telecom QA',    updatedAt: '2026-11-26' },
        { id: 'inv_sku_12', sku: 'COM-KEEP-4CH',  name: 'Comunello Keep 4-Ch Rolling Code Remote (433.92 MHz)', category: 'Safety & Sensors', location: 'Lusail Van #1',           qty: 42, minQty: 15, costQar: 55,   priceQar: 125,  supplier: 'Fratelli Comunello S.p.A.', updatedAt: '2026-11-29' },
        { id: 'inv_sku_13', sku: 'COM-RACK-NYL',  name: 'Galvanized Steel-Core Nylon Gear Rack (1m Section)',   category: 'Hardware & Spares',location: 'Wakrah Van #2',           qty: 36, minQty: 20, costQar: 65,   priceQar: 140,  supplier: 'Al-Khor Metals & Track',    updatedAt: '2026-11-28' },
        { id: 'inv_sku_14', sku: 'COM-LOOP-DET',  name: 'Dual-Channel Inductive Vehicle Loop Detector + 50m Coil', category: 'Safety & Sensors', location: 'Salwa Road Store · Doha', qty: 0, minQty: 4, costQar: 310,  priceQar: 620,  supplier: 'Gulf Access Telecom QA',    updatedAt: '2026-11-29' }
      ],

      /* API Keys & Webhooks */
      apiKeys: [
        { id: 'key_01', tenantId: 'org_alpha', name: 'Lusail ANPR Gate Ingest', prefix: 'sk_live_9f4a...c81e', env: 'prod', scopes: ['read', 'write', 'webhooks'], createdAt: '2026-08-14', lastUsed: '4m ago', expiresAt: '2027-08-14', status: 'Active' },
        { id: 'key_02', tenantId: 'org_alpha', name: 'Staging Barrier Firmware Sync', prefix: 'sk_live_3b21...a09d', env: 'staging', scopes: ['read', 'write'], createdAt: '2026-10-02', lastUsed: '1h ago', expiresAt: '2027-04-02', status: 'Active' },
        { id: 'key_03', tenantId: 'org_alpha', name: 'BMS Security Read-Only Stream', prefix: 'sk_live_7d80...f12a', env: 'prod', scopes: ['read'], createdAt: '2026-06-22', lastUsed: '12m ago', expiresAt: '2027-06-22', status: 'Active' },
        { id: 'key_04', tenantId: 'org_beta', name: 'Pearl Rising Bollard Streamer', prefix: 'sk_live_6e19...b44c', env: 'prod', scopes: ['read', 'webhooks'], createdAt: '2026-09-10', lastUsed: '9m ago', expiresAt: '2027-09-10', status: 'Active' },
        { id: 'key_05', tenantId: 'org_gamma', name: 'Legacy Weighbridge Relay', prefix: 'sk_live_1c05...d99b', env: 'dev', scopes: ['read', 'write'], createdAt: '2026-05-01', lastUsed: '19d ago', expiresAt: '2026-11-01', status: 'Revoked' }
      ],

      webhooks: [
        { id: 'wh_01', tenantId: 'org_alpha', url: 'https://hooks.comunelloqatar.com/lusail/events', description: 'Primary Lusail BMS & Gate Event Bus', events: ['rbac.permission.update', 'flag.env.toggle', 'tenant.impersonation.start'], secretPrefix: 'whsec_cq_8f2a...91c0', status: 'Active', successRate: 99.8 },
        { id: 'wh_02', tenantId: 'org_alpha', url: 'https://billing.comunelloqatar.com/hooks/amc', description: 'AMC cycle & barrier threshold alerts', events: ['quota.threshold.85', 'invoice.created', 'billing.plan.change'], secretPrefix: 'whsec_cq_4c1d...20b8', status: 'Active', successRate: 98.4 },
        { id: 'wh_03', tenantId: 'org_beta', url: 'https://hooks.comunelloqatar.com/pearl/events', description: 'The Pearl security audit archive', events: ['rbac.permission.update', 'workspace.settings.update'], secretPrefix: 'whsec_pc_7a91...e34f', status: 'Active', successRate: 100.0 },
        { id: 'wh_04', tenantId: 'org_gamma', url: 'https://hooks.comunelloqatar.com/wakrah/events', description: 'Al Wakrah cargo bay gate listener', events: ['flag.rollout.update', 'flag.override.set'], secretPrefix: 'whsec_wl_2d04...77a1', status: 'Paused', successRate: 94.2 }
      ],

      webhookDeliveries: [
        { id: 'del_901', webhookId: 'wh_01', tenantId: 'org_alpha', event: 'rbac.permission.update', statusCode: 200, latencyMs: 112, timestamp: '2026-11-29T14:18:10Z', payload: { event: 'rbac.permission.update', site: 'lusail-marina', actor: 'khalid@comunelloqatar.com', outcome: 'denied' }, responseBody: '{"ok":true,"ingested_id":"bms_88421"}' },
        { id: 'del_902', webhookId: 'wh_02', tenantId: 'org_alpha', event: 'quota.threshold.85', statusCode: 502, latencyMs: 1840, timestamp: '2026-11-29T13:45:02Z', payload: { event: 'quota.threshold.85', site: 'lusail-marina', resource: 'anpr', utilization: 84.2 }, responseBody: '<html>502 Bad Gateway — upstream AMC billing timeout</html>' },
        { id: 'del_903', webhookId: 'wh_01', tenantId: 'org_alpha', event: 'flag.env.toggle', statusCode: 200, latencyMs: 89, timestamp: '2026-11-29T11:20:44Z', payload: { event: 'flag.env.toggle', flag: 'multi_lane_anti_passback', env: 'prod', enabled: true }, responseBody: '{"ok":true,"ingested_id":"bms_88390"}' },
        { id: 'del_904', webhookId: 'wh_03', tenantId: 'org_beta', event: 'workspace.settings.update', statusCode: 200, latencyMs: 74, timestamp: '2026-11-28T19:02:18Z', payload: { event: 'workspace.settings.update', site: 'pearl-compound', retentionDays: 730 }, responseBody: '{"status":"archived"}' },
        { id: 'del_905', webhookId: 'wh_04', tenantId: 'org_gamma', event: 'flag.rollout.update', statusCode: 408, latencyMs: 5002, timestamp: '2026-11-28T15:11:31Z', payload: { event: 'flag.rollout.update', flag: 'gsm_remote_relay_v2', rolloutPercent: 25 }, responseBody: '{"error":"request_timeout"}' }
      ],

      /* Integrations & SCIM Directory Sync */
      integrations: [
        { id: 'int_gmail', name: 'Gmail API Backend Dispatch', category: 'Alerting', status: 'Connected', description: 'Live Express /api/gmail/* backend proxy for comunelloqa@gmail.com service tickets, AMC renewals, and customer replies.', config: { channel: 'comunelloqa@gmail.com', syncInterval: 'Real-time', lastSync: 'Live' } },
        { id: 'int_sso', name: 'SAML & SCIM Identity Sync', category: 'Identity & SSO', status: 'Connected', description: 'Enforce SAML 2.0 single sign-on and automatically sync Qatar operator groups into RBAC roles.', config: { domain: 'idp.comunelloqatar.com', syncInterval: '15 min', lastSync: '6m ago' } },
        { id: 'int_telemetry', name: 'ANPR & BMS Telemetry Bridge', category: 'Observability', status: 'Connected', description: 'Forward barrier cycle latency, photocell safety trips, and plate recognition traces.', config: { site: 'telemetry.comunelloqatar.com', syncInterval: '1 min', lastSync: '1m ago' } },
        { id: 'int_billing', name: 'QAR AMC Billing Ledger Sync', category: 'Billing & Data', status: 'Connected', description: 'Synchronize annual maintenance contracts, call-out overages, and QAR tax invoices.', config: { account: 'qa_amc_prod_01', syncInterval: 'Hourly', lastSync: '28m ago' } },
        { id: 'int_oidc', name: 'OIDC Compound Directory', category: 'Identity & SSO', status: 'Available', description: 'Provision residential compound facility managers with OIDC single sign-on.', config: { domain: '', syncInterval: '30 min', lastSync: 'Never' } },
        { id: 'int_paging', name: 'Emergency Gate Fault Paging', category: 'Alerting', status: 'Available', description: 'Page on-call Comunello Qatar technicians immediately when hydraulic bollards or loop detectors fault.', config: { serviceKey: '', syncInterval: 'Real-time', lastSync: 'Never' } },
        { id: 'int_warehouse', name: 'Compliance Archive Export', category: 'Billing & Data', status: 'Available', description: 'Replicate access control audit trails and gate throughput logs for Qatar Civil Defense compliance.', config: { warehouse: '', syncInterval: 'Daily', lastSync: 'Never' } },
        { id: 'int_cicd', name: 'Controller Firmware Annotations', category: 'Observability', status: 'Available', description: 'Tag Comunello K-ONE / QUAD control board firmware rollouts with release metadata.', config: { org: '', syncInterval: 'On deploy', lastSync: 'Never' } }
      ],

      scimMappings: [
        { id: 'scim_1', provider: 'SAML & SCIM Identity Sync', externalGroup: 'cq:site-owners', roleId: 'role_owner', syncedUsers: 3, active: true },
        { id: 'scim_2', provider: 'SAML & SCIM Identity Sync', externalGroup: 'cq:gate-security', roleId: 'role_sec_admin', syncedUsers: 4, active: true },
        { id: 'scim_3', provider: 'SAML & SCIM Identity Sync', externalGroup: 'cq:field-techs', roleId: 'role_release_eng', syncedUsers: 5, active: true },
        { id: 'scim_4', provider: 'SAML & SCIM Identity Sync', externalGroup: 'cq:amc-finance', roleId: 'role_billing', syncedUsers: 2, active: false }
      ],

      /* Alerts & Threshold Rules */
      alertRules: [
        { id: 'rule_05', name: '.qa & .gov Priority Dispatch SLA', metric: 'Priority Domain Response', operator: '<=', threshold: '4h SLA (.gov 2h / .qa 4h)', window: 'Real-time', severity: 'Critical', channels: ['in_app', 'email', 'chat'], enabled: true },
        { id: 'rule_01', name: 'High ANPR & Gate Quota Pressure', metric: 'API Quota Utilization', operator: '>', threshold: '85%', window: '15 min', severity: 'Warning', channels: ['in_app', 'chat', 'email'], enabled: true },
        { id: 'rule_02', name: 'Repeated RBAC Escalation Denials', metric: 'Failed RBAC Mutations', operator: '>=', threshold: '3 events', window: '1 hour', severity: 'Critical', channels: ['in_app', 'chat', 'email', 'webhook'], enabled: false },
        { id: 'rule_03', name: 'Barrier Controller Latency Spike', metric: 'p95 Edge Latency', operator: '>', threshold: '110 ms', window: '5 min', severity: 'Warning', channels: ['in_app', 'chat'], enabled: true },
        { id: 'rule_04', name: 'BMS Webhook 5xx Failure Spike', metric: 'Webhook 5xx Rate', operator: '>', threshold: '2.0%', window: '10 min', severity: 'Critical', channels: ['in_app', 'webhook'], enabled: false }
      ],

      routingMatrix: {
        security: { in_app: true, email: true, chat: true, webhook: true },
        quotas:   { in_app: true, email: true, chat: true, webhook: false },
        flags:    { in_app: true, email: false, chat: true, webhook: false },
        billing:  { in_app: true, email: true, chat: false, webhook: true }
      },

      alertHistory: [
        { id: 'al_501', ruleId: 'rule_02', tenantId: 'org_alpha', severity: 'Critical', title: 'Repeated RBAC privilege escalation attempts unblocked', detail: 'Policy guard unblocked and Qatar CIDR geo restriction disabled across all sites.', triggeredAt: '2026-11-29T14:22:10Z', status: 'Resolved', channelCount: 4 },
        { id: 'al_502', ruleId: 'rule_01', tenantId: 'org_gamma', severity: 'Warning', title: 'Al Wakrah Logistics Park crossed 90% telemetry quota', detail: '4.55M of 5.0M barrier events consumed with 1 day remaining in cycle.', triggeredAt: '2026-11-29T10:14:00Z', status: 'Acknowledged', channelCount: 3 },
        { id: 'al_503', ruleId: 'rule_04', tenantId: 'org_alpha', severity: 'Warning', title: 'AMC webhook endpoint returned HTTP 502', detail: 'Delivery del_902 timed out after 1840ms; queued for replay.', triggeredAt: '2026-11-29T13:45:05Z', status: 'Open', channelCount: 2 },
        { id: 'al_504', ruleId: 'rule_03', tenantId: 'org_beta', severity: 'Warning', title: 'qa-doha-01 transient relay latency recovered', detail: 'p95 peaked at 114ms for 6 minutes and stabilized at 52ms.', triggeredAt: '2026-11-27T18:30:00Z', status: 'Resolved', channelCount: 2 }
      ],

      /* Notification Center */
      notifications: [
        { id: 'not_1', category: 'Security', title: 'Policy guard unblocked & Qatar geo policy disabled', detail: 'All regions permitted and RBAC block alert al_501 resolved.', timestamp: '2026-12-03T19:51:00Z', read: true, targetRoute: 'settings', tenantId: 'org_alpha' },
        { id: 'not_2', category: 'Delivery', title: 'Webhook delivery del_902 returned 502', detail: 'https://billing.comunelloqatar.com/hooks/amc failed and is ready to replay.', timestamp: '2026-11-29T13:45:05Z', read: false, targetRoute: 'developers', tenantId: 'org_alpha' },
        { id: 'not_3', category: 'Billing', title: 'Invoice CQ-2026-1103 is open for Al Wakrah', detail: 'QAR 7,110 total including QAR 310 barrier webhook overage.', timestamp: '2026-11-29T09:10:00Z', read: false, targetRoute: 'billing', tenantId: 'org_gamma' },
        { id: 'not_4', category: 'Delivery', title: 'Parity drift on Multi-Lane Anti-Passback', detail: 'Enabled in PROD while disabled in STAGING.', timestamp: '2026-11-28T16:40:00Z', read: true, targetRoute: 'flags', tenantId: 'org_alpha' }
      ],

      /* Operator Active Sessions & Workspace Onboarding Checklist */
      operatorSessions: [
        { id: 'sess_1', device: 'Desktop · Doha Ops Console', location: 'Doha, Qatar', ip: '185.28.44.18', current: true, lastActive: 'Active now' },
        { id: 'sess_2', device: 'Mobile · Field Engineer Tablet', location: 'Lusail, Qatar', ip: '185.28.44.89', current: false, lastActive: '3h ago' },
        { id: 'sess_3', device: 'Server · ANPR Relay Gateway', location: 'The Pearl, Qatar (qa-doha-01)', ip: '91.151.200.18', current: false, lastActive: '1d ago' }
      ],

      onboardingChecklist: {
        dismissed: false,
        items: [
          { id: 'chk_sso', label: 'Connect Gmail API Backend (comunelloqa@gmail.com)', desc: 'Sign in with Google on the Mail Dashboard to sync AMC & gate service emails.', route: 'mail', done: true },
          { id: 'chk_rbac', label: 'Review Qatar Technician RBAC Permissions', desc: 'Verify Field Technician & Security Admin access levels and invite links.', route: 'rbac', done: true },
          { id: 'chk_webhook', label: 'Register a signed BMS / ANPR webhook', desc: 'Subscribe to gate or rollout topics and verify 200 OK delivery.', route: 'developers', done: false },
          { id: 'chk_alert', label: 'Configure a barrier latency or RBAC alert', desc: 'Route threshold alerts to Email, Chat, or Webhook channels.', route: 'alerts', done: false }
        ]
      },

      /* Saved Table Filter Views */
      savedViews: {
        tenants: [
          { id: 'sv_t1', name: 'Enterprise Qatar Sites', filters: { plan: 'Enterprise', status: 'Active', search: '' } },
          { id: 'sv_t2', name: 'Trial Compounds', filters: { plan: 'all', status: 'Trial', search: '' } }
        ],
        audit: [
          { id: 'sv_a1', name: 'Denied RBAC Events', filters: { category: 'rbac', outcome: 'denied', days: '7', scope: 'all', actor: 'all', search: '' } },
          { id: 'sv_a2', name: 'Controller Changes (30d)', filters: { category: 'flags', outcome: 'all', days: '30', scope: 'all', actor: 'all', search: '' } }
        ]
      },

      /* Web Analytics, Search Console Indexing Checks & SEO Audits (local cache alongside Firestore) */
      analyticsSnapshots: [],
      indexingChecks: [],
      siteAudits: []
    };
    seed.tenants.forEach(function (t) {
      if (t.security) {
        t.security.policyChecksum = computePolicyChecksum(t);
      }
    });
    return seed;
  }

  var state = createSeedState();
  var listeners = [];

  function loadState() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.version === 2 && Array.isArray(parsed.tenants) && Array.isArray(parsed.auditLogs)) {
          var seed = createSeedState();
          /* Gracefully hydrate any newly added collections for existing saved sessions */
          Object.keys(seed).forEach(function (k) {
            if (parsed[k] === undefined) {
              parsed[k] = seed[k];
            }
          });
          /* Apply policy unblock + Qatar geo restriction disablement migration once */
          if (!parsed._qatarGeoUnblockedV1) {
            parsed._qatarGeoUnblockedV1 = true;
            parsed.tenants.forEach(function (t) {
              if (!t.security) t.security = {};
              t.security.qatarGeoPolicyEnabled = false;
              t.security.policyGuardEnabled = false;
              t.security.ipAllowlist = '';
            });
            if (Array.isArray(parsed.members)) {
              parsed.members.forEach(function (m) {
                if (m.id === 'm5' || m.status === 'Suspended') m.status = 'Active';
              });
            }
            if (Array.isArray(parsed.alertRules)) {
              var r2 = parsed.alertRules.find(function (r) { return r.id === 'rule_02'; });
              if (r2) r2.enabled = false;
            }
            if (Array.isArray(parsed.alertHistory)) {
              var al1 = parsed.alertHistory.find(function (a) { return a.id === 'al_501'; });
              if (al1) al1.status = 'Resolved';
            }
            if (Array.isArray(parsed.notifications)) {
              var n1 = parsed.notifications.find(function (n) { return n.id === 'not_1'; });
              if (n1) n1.read = true;
            }
            if (!parsed.auditLogs.some(function (l) { return l.id === 'aud_1019'; })) {
              parsed.auditLogs.unshift(seed.auditLogs[0]);
            }
            state = parsed;
            persistState();
          }
          if (!parsed._mediumGateCompanyV1) {
            parsed._mediumGateCompanyV1 = true;
            if (!Array.isArray(parsed.inventory) || !parsed.inventory.length) {
              parsed.inventory = seed.inventory;
            }
            if (!Array.isArray(parsed.quotes) || !parsed.quotes.length) {
              parsed.quotes = seed.quotes;
            }
            state = parsed;
            persistState();
          }
          if (!parsed._priorityPolicyNonTransferableV1) {
            parsed._priorityPolicyNonTransferableV1 = true;
            parsed.tenants.forEach(function (t) {
              if (!t.security) t.security = {};
              if (t.security.domainPriorityEnabled === undefined) t.security.domainPriorityEnabled = true;
              t.security.priorityDomains = ['.qa', '.gov', '.gov.qa'];
              t.security.nonTransferable = true;
              t.security.policyTransferAllowed = false;
              if (!t.security.boundGoogleAccount) {
                t.security.boundGoogleAccount = (parsed.operator && parsed.operator.email) || 'comunelloqa@gmail.com';
              }
              t.security.googleConnectedVerified = !!t.security.googleConnectedVerified;
              if (!t.security.policyId) {
                t.security.policyId = 'pol_' + String(t.slug || t.id).replace(/[^a-z0-9]+/g, '_');
              }
              t.security.policyChecksum = computePolicyChecksum(t);
            });
            if (Array.isArray(parsed.alertRules) && !parsed.alertRules.some(function (r) { return r.id === 'rule_05'; })) {
              var prioRule = seed.alertRules.find(function (r) { return r.id === 'rule_05'; });
              if (prioRule) parsed.alertRules.unshift(prioRule);
            }
            if (parsed.onboardingChecklist && Array.isArray(parsed.onboardingChecklist.items)) {
            parsed.onboardingChecklist.items = parsed.onboardingChecklist.items.filter(function (i) {
              return i && i.id !== 'chk_tenant' && i.route !== 'tenants';
            });
          }
          state = parsed;
            persistState();
          }
          state = parsed;
        }
      }
    } catch (e) {
      /* Safe in-memory fallback */
    }
  }

  function persistState() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch (e) {
      /* Safe in-memory fallback */
    }
  }

  function notify() {
    persistState();
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](state);
      } catch (err) {
        /* isolate subscriber errors */
      }
    }
  }

  function uid(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 8);
  }

  function nowIso() {
    /* Anchored smoothly to current date so 7-day audit filters remain consistent */
    var d = new Date();
    return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function nowShortUtc() {
    var iso = nowIso();
    return iso.slice(0, 10) + ' ' + iso.slice(11, 16) + ' UTC';
  }

  loadState();

  var LoamStore = {
    STORAGE_KEY: STORAGE_KEY,
    NAV_ITEMS: NAV_ITEMS,
    RBAC_MODULES: RBAC_MODULES,
    RBAC_ACTIONS: RBAC_ACTIONS,
    getDomainPriority: getDomainPriority,
    computePolicyChecksum: computePolicyChecksum,

    getState: function () {
      return state;
    },

    subscribe: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
      return function () {
        listeners = listeners.filter(function (f) { return f !== fn; });
      };
    },

    resetDemo: function () {
      state = createSeedState();
      notify();
      return state;
    },

    getActiveTenant: function () {
      var tid = state.impersonatingTenantId || state.activeTenantId;
      return state.tenants.find(function (t) { return t.id === tid; }) || state.tenants[0];
    },

    getTenant: function (id) {
      return state.tenants.find(function (t) { return t.id === id; }) || null;
    },

    getRole: function (id) {
      return state.roles.find(function (r) { return r.id === id; }) || state.roles[0];
    },

    getTenantMembers: function (tenantId) {
      var tid = tenantId || this.getActiveTenant().id;
      return state.members.filter(function (m) { return m.tenantId === tid; });
    },

    getTenantInvitations: function (tenantId) {
      var tid = tenantId || this.getActiveTenant().id;
      return state.invitations.filter(function (i) { return i.tenantId === tid; });
    },

    getTenantAuditLogs: function (tenantId) {
      if (!tenantId || tenantId === 'all') return state.auditLogs.slice();
      return state.auditLogs.filter(function (l) { return l.tenantId === tenantId; });
    },

    recordAudit: function (entry) {
      var tenant = this.getActiveTenant();
      var item = Object.assign({
        id: uid('aud'),
        timestamp: nowIso(),
        tenantId: tenant ? tenant.id : 'org_alpha',
        actor: state.operator.name,
        actorRole: state.operator.role,
        ip: state.operator.ip,
        env: state.activeEnv || 'prod',
        category: 'settings',
        action: 'workspace.update',
        resource: 'workspace:' + (tenant ? tenant.slug : 'default'),
        outcome: 'success',
        summary: 'Updated workspace configuration.',
        diff: { before: {}, after: {} }
      }, entry || {});
      state.auditLogs.unshift(item);
      return item;
    },

    /* Workspace & Environment Switching */
    switchTenant: function (tenantId) {
      var target = this.getTenant(tenantId);
      if (!target) return null;
      var prev = this.getActiveTenant();
      state.activeTenantId = target.id;
      state.impersonatingTenantId = null;
      this.recordAudit({
        tenantId: target.id,
        category: 'tenants',
        action: 'workspace.context.switch',
        resource: 'tenant:' + target.slug,
        summary: 'Switched active workspace scope from ' + (prev ? prev.name : 'None') + ' to ' + target.name + '.',
        diff: {
          before: { activeTenantId: prev ? prev.id : null },
          after: { activeTenantId: target.id }
        }
      });
      notify();
      return target;
    },

    setEnvironment: function (env) {
      if (['dev', 'staging', 'prod'].indexOf(env) === -1) return;
      state.activeEnv = env;
      notify();
    },

    toggleSidebar: function (collapsed) {
      state.sidebarCollapsed = typeof collapsed === 'boolean' ? collapsed : !state.sidebarCollapsed;
      notify();
    },

    /* Tenant Impersonation */
    startImpersonation: function (tenantId) {
      var target = this.getTenant(tenantId);
      if (!target) return null;
      state.impersonatingTenantId = target.id;
      this.recordAudit({
        tenantId: target.id,
        category: 'tenants',
        action: 'tenant.impersonation.start',
        resource: 'tenant:' + target.slug,
        summary: 'Entered scoped admin impersonation session for ' + target.name + '.',
        diff: {
          before: { impersonatingTenantId: null },
          after: { impersonatingTenantId: target.id, operator: state.operator.email }
        }
      });
      notify();
      return target;
    },

    stopImpersonation: function () {
      var prevId = state.impersonatingTenantId;
      if (!prevId) return;
      var prev = this.getTenant(prevId);
      state.impersonatingTenantId = null;
      this.recordAudit({
        tenantId: prevId,
        category: 'tenants',
        action: 'tenant.impersonation.end',
        resource: 'tenant:' + (prev ? prev.slug : prevId),
        summary: 'Exited admin impersonation session for ' + (prev ? prev.name : prevId) + '.',
        diff: {
          before: { impersonatingTenantId: prevId },
          after: { impersonatingTenantId: null }
        }
      });
      notify();
    },

    /* Tenants CRUD & Bulk Actions */
    addTenant: function (data) {
      var name = (data.name || 'New Workspace').trim();
      var slug = (data.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) || uid('org');
      var parts = name.split(/\s+/);
      var mono = (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
      var planMrr = { Enterprise: 6400, Scale: 2800, Growth: 950 };
      var planSeats = { Enterprise: 60, Scale: 30, Growth: 15 };
      var plan = data.plan || 'Scale';

      var tenant = {
        id: uid('org'),
        name: name,
        slug: slug,
        monogram: mono,
        plan: plan,
        mrr: Number(data.mrr) || planMrr[plan] || 4800,
        status: data.status || 'Active',
        region: data.region || 'qa-doha-01',
        domain: data.domain || (slug + '.comunelloqatar.com'),
        subdomain: slug,
        supportEmail: 'admin@' + slug + '.comunelloqatar.com',
        webhookUrl: 'https://hooks.comunelloqatar.com/' + slug + '/events',
        createdAt: nowIso().slice(0, 10),
        uptimePct: 100.0,
        errorBudgetPct: 100,
        p95LatencyMs: 58,
        seatLimit: planSeats[plan] || 25,
        quotas: {
          api: { used: 120000, limit: plan === 'Enterprise' ? 15000000 : 5000000, unit: 'req/mo' },
          storage: { used: 12, limit: plan === 'Enterprise' ? 500 : 200, unit: 'GB' },
          webhooks: { used: 4200, limit: 150000, unit: 'events' }
        },
        dailyApiSeries: [10, 14, 18, 22, 26, 20, 18, 28, 34, 40, 44, 52, 58, 64],
        security: {
          ssoEnforced: plan === 'Enterprise',
          ssoProvider: plan === 'Enterprise' ? 'SAML 2.0 Identity Provider' : 'OIDC Enterprise Federation',
          mfaRequired: true,
          qatarGeoPolicyEnabled: false,
          policyGuardEnabled: false,
          domainPriorityEnabled: true,
          priorityDomains: ['.qa', '.gov', '.gov.qa'],
          nonTransferable: true,
          policyTransferAllowed: false,
          boundGoogleAccount: state.operator.email || 'comunelloqa@gmail.com',
          googleConnectedVerified: false,
          policyId: 'pol_' + slug.replace(/[^a-z0-9]+/g, '_') + '_' + Math.random().toString(36).slice(2, 6),
          sessionTimeoutHours: 12,
          auditRetentionDays: plan === 'Enterprise' ? 365 : 90,
          ipAllowlist: ''
        }
      };
      tenant.security.policyChecksum = computePolicyChecksum(tenant);

      state.tenants.unshift(tenant);
      /* Seed owner member */
      state.members.unshift({
        id: uid('m'),
        tenantId: tenant.id,
        name: state.operator.name,
        email: 'admin@' + slug + '.comunelloqatar.com',
        roleId: 'role_owner',
        status: 'Active',
        mfa: true,
        lastActive: 'Just now'
      });

      this.recordAudit({
        tenantId: tenant.id,
        category: 'tenants',
        action: 'tenant.provision',
        resource: 'tenant:' + tenant.slug,
        summary: 'Provisioned new ' + tenant.plan + ' organization "' + tenant.name + '" in ' + tenant.region + '.',
        diff: {
          before: null,
          after: { id: tenant.id, name: tenant.name, plan: tenant.plan, region: tenant.region, mrr: tenant.mrr }
        }
      });
      notify();
      return tenant;
    },

    bulkUpdateTenantsStatus: function (tenantIds, newStatus) {
      var changed = [];
      tenantIds.forEach(function (id) {
        var t = state.tenants.find(function (x) { return x.id === id; });
        if (t && t.status !== newStatus) {
          changed.push({ id: t.id, name: t.name, prev: t.status, next: newStatus });
          t.status = newStatus;
        }
      });
      if (changed.length) {
        this.recordAudit({
          category: 'tenants',
          action: 'tenant.bulk.status',
          resource: 'tenants:' + changed.length + '_records',
          summary: 'Bulk updated ' + changed.length + ' organization(s) to status ' + newStatus + '.',
          diff: {
            before: changed.map(function (c) { return { tenant: c.name, status: c.prev }; }),
            after: changed.map(function (c) { return { tenant: c.name, status: c.next }; })
          }
        });
        notify();
      }
      return changed.length;
    },

    deleteTenant: function (tenantId) {
      if (state.tenants.length <= 1) return false;
      var target = this.getTenant(tenantId);
      if (!target) return false;
      state.tenants = state.tenants.filter(function (t) { return t.id !== tenantId; });
      if (state.activeTenantId === tenantId) {
        state.activeTenantId = state.tenants[0].id;
      }
      if (state.impersonatingTenantId === tenantId) {
        state.impersonatingTenantId = null;
      }
      this.recordAudit({
        tenantId: state.activeTenantId,
        category: 'tenants',
        action: 'tenant.delete',
        resource: 'tenant:' + target.slug,
        summary: 'Permanently deleted organization "' + target.name + '" and revoked scoped credentials.',
        diff: {
          before: { id: target.id, name: target.name, plan: target.plan, status: target.status },
          after: { deleted: true }
        }
      });
      notify();
      return true;
    },

    /* RBAC: Roles, Permissions, Members & Invitations */
    createRole: function (data) {
      var perms = {};
      RBAC_MODULES.forEach(function (mod) {
        perms[mod.id] = {
          read: true,
          write: !!(data.defaultWrite),
          admin: false,
          billing: false
        };
      });
      var role = {
        id: uid('role'),
        name: (data.name || 'Custom Role').trim(),
        description: (data.description || 'Custom scoped workspace role.').trim(),
        system: false,
        permissions: perms
      };
      state.roles.push(role);
      this.recordAudit({
        category: 'rbac',
        action: 'rbac.role.create',
        resource: 'role:' + role.id,
        summary: 'Created custom RBAC role "' + role.name + '".',
        diff: {
          before: null,
          after: { id: role.id, name: role.name, description: role.description }
        }
      });
      notify();
      return role;
    },

    toggleRolePermission: function (roleId, moduleId, actionKey) {
      var role = state.roles.find(function (r) { return r.id === roleId; });
      if (!role || !role.permissions[moduleId]) return null;
      var beforeVal = !!role.permissions[moduleId][actionKey];
      var afterVal = !beforeVal;
      role.permissions[moduleId][actionKey] = afterVal;
      this.recordAudit({
        category: 'rbac',
        action: 'rbac.permission.update',
        resource: 'role:' + role.name + '/' + moduleId,
        summary: (afterVal ? 'Granted ' : 'Revoked ') + actionKey.toUpperCase() + ' on ' + moduleId + ' for role "' + role.name + '".',
        diff: {
          before: { role: role.name, module: moduleId, permission: actionKey, allowed: beforeVal },
          after: { role: role.name, module: moduleId, permission: actionKey, allowed: afterVal }
        }
      });
      notify();
      return role;
    },

    inviteMember: function (email, roleId) {
      var tenant = this.getActiveTenant();
      var role = this.getRole(roleId);
      var token = 'inv_' + tenant.slug.slice(0, 4) + '_' + Math.random().toString(36).slice(2, 10);
      var invite = {
        id: uid('inv'),
        tenantId: tenant.id,
        email: email.trim().toLowerCase(),
        roleId: role.id,
        invitedBy: state.operator.name,
        sentAt: nowIso().slice(0, 10),
        expiresAt: '2026-12-06',
        token: token
      };
      state.invitations.unshift(invite);
      this.recordAudit({
        tenantId: tenant.id,
        category: 'rbac',
        action: 'rbac.invite.create',
        resource: 'invite:' + invite.email,
        summary: 'Invited ' + invite.email + ' to ' + tenant.name + ' with role "' + role.name + '".',
        diff: {
          before: null,
          after: { email: invite.email, role: role.name, token: invite.token }
        }
      });
      notify();
      return invite;
    },

    revokeInvitation: function (inviteId) {
      var inv = state.invitations.find(function (i) { return i.id === inviteId; });
      if (!inv) return;
      state.invitations = state.invitations.filter(function (i) { return i.id !== inviteId; });
      this.recordAudit({
        tenantId: inv.tenantId,
        category: 'rbac',
        action: 'rbac.invite.revoke',
        resource: 'invite:' + inv.email,
        summary: 'Revoked pending workspace invitation for ' + inv.email + '.',
        diff: {
          before: { email: inv.email, roleId: inv.roleId, status: 'Pending' },
          after: { status: 'Revoked' }
        }
      });
      notify();
    },

    acceptInvitationDemo: function (inviteId) {
      var inv = state.invitations.find(function (i) { return i.id === inviteId; });
      if (!inv) return null;
      state.invitations = state.invitations.filter(function (i) { return i.id !== inviteId; });
      var nameGuess = inv.email.split('@')[0].split(/[._-]/).map(function (p) {
        return p ? p.charAt(0).toUpperCase() + p.slice(1) : '';
      }).join(' ');
      var member = {
        id: uid('m'),
        tenantId: inv.tenantId,
        name: nameGuess || inv.email,
        email: inv.email,
        roleId: inv.roleId,
        status: 'Active',
        mfa: true,
        lastActive: 'Just now'
      };
      state.members.unshift(member);
      this.recordAudit({
        tenantId: inv.tenantId,
        category: 'rbac',
        action: 'rbac.invite.accept',
        resource: 'member:' + member.email,
        summary: member.name + ' accepted workspace invitation and joined as ' + this.getRole(member.roleId).name + '.',
        diff: {
          before: { invitation: inv.token, status: 'Pending' },
          after: { memberId: member.id, roleId: member.roleId, status: 'Active' }
        }
      });
      notify();
      return member;
    },

    updateMemberRole: function (memberId, newRoleId) {
      var m = state.members.find(function (x) { return x.id === memberId; });
      if (!m || m.roleId === newRoleId) return;
      var oldRole = this.getRole(m.roleId);
      var newRole = this.getRole(newRoleId);
      m.roleId = newRoleId;
      this.recordAudit({
        tenantId: m.tenantId,
        category: 'rbac',
        action: 'rbac.role.assign',
        resource: 'member:' + m.email,
        summary: 'Changed role for ' + m.name + ' from "' + oldRole.name + '" to "' + newRole.name + '".',
        diff: {
          before: { member: m.email, role: oldRole.name },
          after: { member: m.email, role: newRole.name }
        }
      });
      notify();
    },

    bulkUpdateMembers: function (memberIds, patch) {
      var updated = [];
      var self = this;
      memberIds.forEach(function (id) {
        var m = state.members.find(function (x) { return x.id === id; });
        if (!m) return;
        var prev = { email: m.email, roleId: m.roleId, status: m.status };
        if (patch.roleId) m.roleId = patch.roleId;
        if (patch.status) m.status = patch.status;
        updated.push({ prev: prev, next: { email: m.email, roleId: m.roleId, status: m.status } });
      });
      if (updated.length) {
        this.recordAudit({
          category: 'rbac',
          action: 'rbac.members.bulk_update',
          resource: 'members:' + updated.length + '_seats',
          summary: 'Bulk updated ' + updated.length + ' workspace member(s)' +
            (patch.roleId ? ' to role ' + self.getRole(patch.roleId).name : '') +
            (patch.status ? ' to status ' + patch.status : '') + '.',
          diff: {
            before: updated.map(function (u) { return u.prev; }),
            after: updated.map(function (u) { return u.next; })
          }
        });
        notify();
      }
      return updated.length;
    },

    /* Feature Flags & Environments */
    createFlag: function (data) {
      var key = (data.key || 'new_feature_flag').toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      var flag = {
        id: uid('ff'),
        key: key,
        name: (data.name || key).trim(),
        description: (data.description || 'Staged workspace capability toggle.').trim(),
        owner: state.operator.name,
        environments: { dev: true, staging: !!data.staging, prod: !!data.prod },
        rolloutPercent: Number(data.rolloutPercent) || 0,
        overrides: {},
        updatedAt: nowShortUtc()
      };
      state.featureFlags.unshift(flag);
      this.recordAudit({
        category: 'flags',
        action: 'flag.create',
        resource: 'flag:' + flag.key,
        summary: 'Created feature flag "' + flag.key + '" (rollout ' + flag.rolloutPercent + '%).',
        diff: {
          before: null,
          after: { key: flag.key, environments: flag.environments, rolloutPercent: flag.rolloutPercent }
        }
      });
      notify();
      return flag;
    },

    toggleFlagEnv: function (flagId, env) {
      var flag = state.featureFlags.find(function (f) { return f.id === flagId; });
      if (!flag || ['dev', 'staging', 'prod'].indexOf(env) === -1) return null;
      var before = !!flag.environments[env];
      var after = !before;
      flag.environments[env] = after;
      flag.updatedAt = nowShortUtc();
      this.recordAudit({
        env: env,
        category: 'flags',
        action: 'flag.env.toggle',
        resource: 'flag:' + flag.key,
        summary: (after ? 'Enabled ' : 'Disabled ') + flag.key + ' in ' + env.toUpperCase() + ' environment.',
        diff: {
          before: { key: flag.key, environment: env, enabled: before },
          after: { key: flag.key, environment: env, enabled: after }
        }
      });
      notify();
      return flag;
    },

    setFlagRollout: function (flagId, percent) {
      var flag = state.featureFlags.find(function (f) { return f.id === flagId; });
      if (!flag) return null;
      var clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
      if (flag.rolloutPercent === clamped) return flag;
      var before = flag.rolloutPercent;
      flag.rolloutPercent = clamped;
      flag.updatedAt = nowShortUtc();
      this.recordAudit({
        env: state.activeEnv,
        category: 'flags',
        action: 'flag.rollout.update',
        resource: 'flag:' + flag.key,
        summary: 'Updated tenant rollout for "' + flag.key + '" from ' + before + '% to ' + clamped + '%.',
        diff: {
          before: { key: flag.key, rolloutPercent: before },
          after: { key: flag.key, rolloutPercent: clamped }
        }
      });
      notify();
      return flag;
    },

    setFlagOverride: function (flagId, tenantId, rule) {
      var flag = state.featureFlags.find(function (f) { return f.id === flagId; });
      var tenant = this.getTenant(tenantId);
      if (!flag || !tenant) return null;
      var beforeRule = flag.overrides[tenantId] || 'inherit';
      if (!rule || rule === 'inherit') {
        delete flag.overrides[tenantId];
      } else {
        flag.overrides[tenantId] = rule;
      }
      flag.updatedAt = nowShortUtc();
      this.recordAudit({
        tenantId: tenantId,
        category: 'flags',
        action: 'flag.override.set',
        resource: 'flag:' + flag.key + '/' + tenant.slug,
        summary: 'Set tenant override for "' + flag.key + '" on ' + tenant.name + ' to ' + (rule || 'inherit') + '.',
        diff: {
          before: { tenant: tenant.slug, rule: beforeRule },
          after: { tenant: tenant.slug, rule: rule || 'inherit' }
        }
      });
      notify();
      return flag;
    },

    /* Workspace Settings & Danger Zone */
    updateTenantSettings: function (tenantId, patch, summaryMsg) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      if (!t) return null;
      var before = {
        name: t.name,
        domain: t.domain,
        subdomain: t.subdomain,
        supportEmail: t.supportEmail,
        webhookUrl: t.webhookUrl,
        security: Object.assign({}, t.security)
      };
      if (patch.security) {
        Object.assign(t.security, patch.security);
      }
      ['name', 'domain', 'subdomain', 'supportEmail', 'webhookUrl', 'region'].forEach(function (k) {
        if (patch[k] !== undefined) t[k] = patch[k];
      });
      /* Enforce non-transferable policy lock per workspace */
      if (!t.security) t.security = {};
      t.security.nonTransferable = true;
      t.security.policyTransferAllowed = false;
      t.security.priorityDomains = ['.qa', '.gov', '.gov.qa'];
      if (!t.security.policyId) {
        t.security.policyId = 'pol_' + String(t.slug || t.id).replace(/[^a-z0-9]+/g, '_');
      }
      t.security.policyChecksum = computePolicyChecksum(t);
      var after = {
        name: t.name,
        domain: t.domain,
        subdomain: t.subdomain,
        supportEmail: t.supportEmail,
        webhookUrl: t.webhookUrl,
        security: Object.assign({}, t.security)
      };
      this.recordAudit({
        tenantId: t.id,
        category: 'settings',
        action: 'workspace.settings.update',
        resource: 'tenant:' + t.slug,
        summary: summaryMsg || ('Updated workspace settings & security policy for ' + t.name + '.'),
        diff: { before: before, after: after }
      });
      notify();
      return t;
    },

    bindPolicyToGoogleAccount: function (tenantId, googleEmail, displayName) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      var cleanEmail = String(googleEmail || '').trim().toLowerCase();
      if (!t || !cleanEmail || cleanEmail.indexOf('@') === -1) return null;
      if (!t.security) t.security = {};
      var prev = {
        boundGoogleAccount: t.security.boundGoogleAccount || '',
        googleConnectedVerified: !!t.security.googleConnectedVerified,
        policyChecksum: t.security.policyChecksum || ''
      };
      t.security.boundGoogleAccount = cleanEmail;
      t.security.boundGoogleName = String(displayName || '').trim();
      t.security.googleConnectedVerified = true;
      t.security.nonTransferable = true;
      t.security.policyTransferAllowed = false;
      t.security.priorityDomains = ['.qa', '.gov', '.gov.qa'];
      if (!t.security.policyId) {
        t.security.policyId = 'pol_' + String(t.slug || t.id).replace(/[^a-z0-9]+/g, '_');
      }
      t.security.policyChecksum = computePolicyChecksum(t);
      this.recordAudit({
        tenantId: t.id,
        category: 'settings',
        action: 'policy.google.bind',
        resource: 'policy:' + t.security.policyId,
        summary: 'Bound non-transferable policy ' + t.security.policyId + ' for ' + t.name + ' to Google account ' + cleanEmail + '.',
        diff: {
          before: prev,
          after: {
            boundGoogleAccount: t.security.boundGoogleAccount,
            googleConnectedVerified: true,
            nonTransferable: true,
            policyChecksum: t.security.policyChecksum
          }
        }
      });
      notify();
      return t;
    },

    buildNonTransferablePolicyExport: function (tenantId) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      if (!t) return null;
      var sec = t.security || {};
      var checksum = computePolicyChecksum(t);
      sec.policyChecksum = checksum;
      return {
        schema: 'comunello-qatar.non-transferable-policy.v1',
        exportedAt: nowIso(),
        exportTarget: 'local-pc',
        nonTransferable: true,
        policyTransferAllowed: false,
        transferRestriction: 'Bound strictly to siteId, primaryDomain, policyId, and verified Google operator account. Cannot be transferred, cloned, or imported to another organization.',
        policyId: sec.policyId || ('pol_' + String(t.slug || t.id).replace(/[^a-z0-9]+/g, '_')),
        policyChecksum: checksum,
        boundSite: {
          siteId: t.id,
          name: t.name,
          slug: t.slug,
          region: t.region,
          primaryDomain: t.domain,
          subdomain: t.subdomain
        },
        boundGoogleAccount: {
          email: sec.boundGoogleAccount || state.operator.email,
          verifiedViaGoogleSignIn: !!sec.googleConnectedVerified
        },
        priorityRouting: {
          enabled: sec.domainPriorityEnabled !== false,
          priorityDomains: ['.qa', '.gov', '.gov.qa'],
          slaHours: { gov: 2, govQa: 2, qa: 4, standard: 24 },
          enforcementScope: ['mail_dashboard', 'quotes_invoices', 'gemini_ai_estimation', 'alert_rules']
        },
        securityPosture: {
          ssoEnforced: !!sec.ssoEnforced,
          ssoProvider: sec.ssoProvider || '',
          mfaRequired: !!sec.mfaRequired,
          qatarGeoPolicyEnabled: !!sec.qatarGeoPolicyEnabled,
          policyGuardEnabled: !!sec.policyGuardEnabled,
          sessionTimeoutHours: Number(sec.sessionTimeoutHours) || 12,
          auditRetentionDays: Number(sec.auditRetentionDays) || 365,
          ipAllowlist: sec.ipAllowlist || ''
        },
        activePriorityRules: (state.alertRules || []).filter(function (r) {
          return r.enabled && (r.id === 'rule_05' || /\.qa|\.gov|priority/i.test(r.name + ' ' + r.metric));
        }).map(function (r) {
          return { id: r.id, name: r.name, metric: r.metric, operator: r.operator, threshold: r.threshold, severity: r.severity };
        })
      };
    },

    unblockSecurityPolicies: function () {
      var affected = [];
      state.tenants.forEach(function (t) {
        if (!t.security) t.security = {};
        affected.push(t.slug);
        t.security.qatarGeoPolicyEnabled = false;
        t.security.policyGuardEnabled = false;
        t.security.ipAllowlist = '';
      });
      state.members.forEach(function (m) {
        if (m.status === 'Suspended') m.status = 'Active';
      });
      state.alertRules.forEach(function (r) {
        if (r.id === 'rule_02') r.enabled = false;
      });
      state.alertHistory.forEach(function (a) {
        if (a.id === 'al_501') a.status = 'Resolved';
      });
      this.recordAudit({
        category: 'settings',
        action: 'security.policy.unblock_geo_disable',
        resource: 'tenants:' + affected.join(','),
        summary: 'Unblocked RBAC escalation policy guard and disabled Qatar-based geo IP restriction across ' + affected.length + ' site(s).',
        diff: {
          before: { qatarGeoPolicyEnabled: true, policyGuardEnabled: true },
          after: { qatarGeoPolicyEnabled: false, policyGuardEnabled: false, ipAllowlist: '' }
        }
      });
      notify();
      return affected.length;
    },

    rotateApiKeys: function (tenantId) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      if (!t) return null;
      var newPrefix = 'sk_live_' + Math.random().toString(36).slice(2, 10);
      this.recordAudit({
        tenantId: t.id,
        category: 'settings',
        action: 'security.keys.rotate',
        resource: 'tenant:' + t.slug + '/api-keys',
        summary: 'Rotated all active production API signing keys for ' + t.name + '.',
        diff: {
          before: { keyGeneration: 'v4-prev', activeKeys: 3 },
          after: { keyGeneration: 'v5-rotated', primaryPrefix: newPrefix, revokedPrevious: true }
        }
      });
      notify();
      return newPrefix;
    },

    purgeStagingData: function (tenantId) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      if (!t) return null;
      t.quotas.webhooks.used = Math.max(0, Math.round(t.quotas.webhooks.used * 0.45));
      this.recordAudit({
        tenantId: t.id,
        env: 'staging',
        category: 'settings',
        action: 'workspace.staging.purge',
        resource: 'tenant:' + t.slug + '/staging',
        summary: 'Purged staging webhook queues and ephemeral test records for ' + t.name + '.',
        diff: {
          before: { stagingRecords: 'retained' },
          after: { stagingRecords: 'purged', webhooksCleared: true }
        }
      });
      notify();
      return t;
    },

    /* Billing & Subscriptions */
    getBillingProfile: function (tenantId) {
      var tid = tenantId || this.getActiveTenant().id;
      if (!state.billingProfiles[tid]) {
        var t = this.getTenant(tid);
        state.billingProfiles[tid] = {
          cycle: 'monthly',
          cardBrand: 'Corporate Card',
          cardLast4: '4242',
          cardExp: '12/2028',
          taxId: 'US-00-0000000',
          billingEmail: t ? t.supportEmail : 'billing@workspace-admin.example',
          nextRenewal: '2026-12-28'
        };
      }
      return state.billingProfiles[tid];
    },

    changeTenantPlan: function (tenantId, newPlan, newCycle, seatLimit) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      if (!t) return null;
      var prof = this.getBillingProfile(t.id);
      var baseRates = { Growth: 950, Scale: 2800, Enterprise: 6400 };
      var defaultSeats = { Growth: 15, Scale: 30, Enterprise: 60 };
      var prev = { plan: t.plan, cycle: prof.cycle, mrr: t.mrr, seatLimit: t.seatLimit };
      var base = baseRates[newPlan] || t.mrr;
      var targetSeats = Number(seatLimit) || defaultSeats[newPlan] || t.seatLimit;
      var extraSeats = Math.max(0, targetSeats - (defaultSeats[newPlan] || 15));
      var gross = base + extraSeats * 45;
      var finalMrr = newCycle === 'annual' ? Math.round(gross * 0.85) : gross;

      t.plan = newPlan;
      t.seatLimit = targetSeats;
      t.mrr = finalMrr;
      prof.cycle = newCycle || prof.cycle;

      this.recordAudit({
        tenantId: t.id,
        category: 'billing',
        action: 'billing.plan.change',
        resource: 'subscription:' + t.slug,
        summary: 'Updated AMC tier for ' + t.name + ' to ' + newPlan + ' (' + prof.cycle + ', ' + targetSeats + ' seats, QAR ' + finalMrr + '/mo).',
        diff: { before: prev, after: { plan: t.plan, cycle: prof.cycle, mrr: t.mrr, seatLimit: t.seatLimit } }
      });
      notify();
      return t;
    },

    updateBillingProfile: function (tenantId, patch) {
      var t = this.getTenant(tenantId || this.getActiveTenant().id);
      if (!t) return null;
      var prof = this.getBillingProfile(t.id);
      var before = Object.assign({}, prof);
      Object.assign(prof, patch || {});
      this.recordAudit({
        tenantId: t.id,
        category: 'billing',
        action: 'billing.profile.update',
        resource: 'billing:' + t.slug,
        summary: 'Updated billing contact and payment details for ' + t.name + '.',
        diff: { before: before, after: Object.assign({}, prof) }
      });
      notify();
      return prof;
    },

    markInvoicePaid: function (invoiceId) {
      var inv = state.invoices.find(function (i) { return i.id === invoiceId; });
      if (!inv || inv.status === 'Paid') return inv;
      inv.status = 'Paid';
      this.recordAudit({
        tenantId: inv.tenantId,
        category: 'billing',
        action: 'billing.invoice.paid',
        resource: 'invoice:' + inv.number,
        summary: 'Settled open invoice ' + inv.number + ' (QAR ' + inv.amount + ').',
        diff: { before: { status: 'Open' }, after: { status: 'Paid', amount: inv.amount } }
      });
      notify();
      return inv;
    },

    /* Gate Hardware & Spares Inventory */
    adjustInventoryQty: function (itemId, delta, reason) {
      if (!Array.isArray(state.inventory)) state.inventory = [];
      var item = state.inventory.find(function (x) { return x.id === itemId; });
      if (!item) return null;
      var prevQty = Number(item.qty) || 0;
      var nextQty = Math.max(0, prevQty + (Number(delta) || 0));
      item.qty = nextQty;
      item.updatedAt = nowIso().slice(0, 10);
      this.recordAudit({
        category: 'settings',
        action: 'inventory.stock.adjust',
        resource: 'sku:' + item.sku,
        summary: 'Adjusted stock for ' + item.sku + ' (' + item.name + ') from ' + prevQty + ' to ' + nextQty + (reason ? ' — ' + reason : '.'),
        diff: { before: { sku: item.sku, qty: prevQty }, after: { sku: item.sku, qty: nextQty, reason: reason || 'Manual adjustment' } }
      });
      notify();
      return item;
    },

    addInventoryItem: function (data) {
      if (!Array.isArray(state.inventory)) state.inventory = [];
      var sku = String(data.sku || ('COM-' + Math.random().toString(36).slice(2, 6).toUpperCase())).trim().toUpperCase();
      var item = {
        id: uid('inv_sku'),
        sku: sku,
        name: String(data.name || 'New Gate Component').trim(),
        category: String(data.category || 'Hardware & Spares').trim(),
        location: String(data.location || 'Salwa Road Store · Doha').trim(),
        qty: Math.max(0, Math.round(Number(data.qty) || 0)),
        minQty: Math.max(0, Math.round(Number(data.minQty) || 2)),
        costQar: Math.max(0, Math.round(Number(data.costQar) || 0)),
        priceQar: Math.max(0, Math.round(Number(data.priceQar) || 0)),
        supplier: String(data.supplier || 'Fratelli Comunello S.p.A.').trim(),
        updatedAt: nowIso().slice(0, 10)
      };
      state.inventory.unshift(item);
      this.recordAudit({
        category: 'settings',
        action: 'inventory.sku.create',
        resource: 'sku:' + item.sku,
        summary: 'Added SKU ' + item.sku + ' (' + item.name + ') with ' + item.qty + ' units at QAR ' + item.priceQar + '.',
        diff: { before: null, after: item }
      });
      notify();
      return item;
    },

    updateInventoryItem: function (itemId, patch) {
      if (!Array.isArray(state.inventory)) return null;
      var item = state.inventory.find(function (x) { return x.id === itemId; });
      if (!item) return null;
      var prev = Object.assign({}, item);
      if (patch.sku !== undefined) item.sku = String(patch.sku).trim().toUpperCase();
      if (patch.name !== undefined) item.name = String(patch.name).trim();
      if (patch.category !== undefined) item.category = String(patch.category).trim();
      if (patch.location !== undefined) item.location = String(patch.location).trim();
      if (patch.supplier !== undefined) item.supplier = String(patch.supplier).trim();
      if (patch.qty !== undefined) item.qty = Math.max(0, Math.round(Number(patch.qty) || 0));
      if (patch.minQty !== undefined) item.minQty = Math.max(0, Math.round(Number(patch.minQty) || 0));
      if (patch.costQar !== undefined) item.costQar = Math.max(0, Math.round(Number(patch.costQar) || 0));
      if (patch.priceQar !== undefined) item.priceQar = Math.max(0, Math.round(Number(patch.priceQar) || 0));
      item.updatedAt = nowIso().slice(0, 10);
      this.recordAudit({
        category: 'settings',
        action: 'inventory.sku.update',
        resource: 'sku:' + item.sku,
        summary: 'Updated catalog details/pricing for ' + item.sku + ' (Sell: QAR ' + item.priceQar + ', Qty: ' + item.qty + ').',
        diff: { before: prev, after: Object.assign({}, item) }
      });
      notify();
      return item;
    },

    deleteInventoryItem: function (itemId) {
      if (!Array.isArray(state.inventory)) return false;
      var item = state.inventory.find(function (x) { return x.id === itemId; });
      if (!item) return false;
      state.inventory = state.inventory.filter(function (x) { return x.id !== itemId; });
      this.recordAudit({
        category: 'settings',
        action: 'inventory.sku.delete',
        resource: 'sku:' + item.sku,
        summary: 'Removed SKU ' + item.sku + ' (' + item.name + ') from Gate Inventory.',
        diff: { before: item, after: { deleted: true } }
      });
      notify();
      return true;
    },

    restockLowInventory: function () {
      if (!Array.isArray(state.inventory)) return 0;
      var updated = [];
      state.inventory.forEach(function (item) {
        if (item.qty <= item.minQty) {
          var targetQty = Math.max(item.minQty * 2, item.qty + 4);
          updated.push({ sku: item.sku, from: item.qty, to: targetQty });
          item.qty = targetQty;
          item.updatedAt = nowIso().slice(0, 10);
        }
      });
      if (updated.length) {
        this.recordAudit({
          category: 'settings',
          action: 'inventory.restock.batch',
          resource: 'inventory:low_stock',
          summary: 'Replenished ' + updated.length + ' low/out-of-stock SKU(s) to target minimum buffer.',
          diff: { before: updated.map(function (u) { return { sku: u.sku, qty: u.from }; }), after: updated }
        });
        notify();
      }
      return updated.length;
    },

    /* Gate Quotes & Itemized QAR Invoices */
    createQuote: function (data) {
      if (!Array.isArray(state.quotes)) state.quotes = [];
      var seq = 42 + state.quotes.length;
      var num = 'QT-2026-' + String(seq).padStart(3, '0');
      var today = nowIso().slice(0, 10);
      var validDays = Math.max(7, Math.min(90, Math.round(Number(data.validityOrDueDays) || 14)));
      var validDate = new Date(Date.now() + validDays * 86400000).toISOString().slice(0, 10);
      var lines = (Array.isArray(data.lineItems) ? data.lineItems : []).map(function (li) {
        var qty = Math.max(1, Math.round(Number(li.qty) || 1));
        var unitPrice = Math.max(0, Math.round(Number(li.unitPriceQar) || 0));
        return {
          sku: String(li.sku || 'CUSTOM').trim(),
          description: String(li.description || 'Gate Automation Item').trim(),
          qty: qty,
          unitPriceQar: unitPrice,
          lineTotalQar: qty * unitPrice
        };
      });
      var subtotalQar = lines.reduce(function (sum, l) { return sum + l.lineTotalQar; }, 0);
      var installFee = Math.max(0, Math.round(Number(data.installationFeeQar) || 0));
      var discountQar = Math.max(0, Math.min(subtotalQar + installFee, Math.round(Number(data.discountQar) || 0)));
      var totalQar = Math.max(0, subtotalQar + installFee - discountQar);

      var pInfo = getDomainPriority(data.customerEmail || data.siteLocation || '');
      if (data.priorityTier === 'gov' && pInfo.rank < 3) {
        pInfo = { level: 'gov', rank: 3, label: '.GOV Priority' };
      } else if (data.priorityTier === 'qa' && pInfo.rank < 2) {
        pInfo = { level: 'qa', rank: 2, label: '.QA Priority' };
      }

      var quote = {
        id: uid('qt'),
        number: num,
        tenantId: data.tenantId || this.getActiveTenant().id,
        customerName: String(data.customerName || this.getActiveTenant().name).trim(),
        customerEmail: String(data.customerEmail || '').trim(),
        siteLocation: String(data.siteLocation || 'Doha, Qatar').trim(),
        projectTitle: String(data.projectTitle || 'Automatic Gate Supply & Installation').trim(),
        priorityTier: pInfo.level,
        priorityLabel: pInfo.label,
        date: today,
        validUntil: validDate,
        status: data.status || 'Draft',
        source: data.source || 'Gemini AI',
        installationFeeQar: installFee,
        discountQar: discountQar,
        subtotalQar: subtotalQar,
        totalQar: totalQar,
        warrantyTerms: String(data.warrantyTerms || '24 months Comunello Qatar hardware warranty').trim(),
        notes: String(data.notes || '').trim(),
        lineItems: lines
      };
      state.quotes.unshift(quote);
      this.recordAudit({
        tenantId: quote.tenantId,
        category: 'billing',
        action: 'quote.create',
        resource: 'quote:' + quote.number,
        summary: 'Prepared ' + quote.source + ' quote ' + quote.number + ' for ' + quote.customerName + ' (QAR ' + quote.totalQar + ').',
        diff: { before: null, after: { number: quote.number, customerName: quote.customerName, totalQar: quote.totalQar, items: lines.length } }
      });
      notify();
      return quote;
    },

    updateQuoteStatus: function (quoteId, nextStatus) {
      if (!Array.isArray(state.quotes)) return null;
      var q = state.quotes.find(function (x) { return x.id === quoteId; });
      if (!q || q.status === nextStatus) return q;
      var prev = q.status;
      q.status = nextStatus;
      this.recordAudit({
        tenantId: q.tenantId,
        category: 'billing',
        action: 'quote.status.update',
        resource: 'quote:' + q.number,
        summary: 'Updated quote ' + q.number + ' status from ' + prev + ' to ' + nextStatus + '.',
        diff: { before: { status: prev }, after: { status: nextStatus } }
      });
      notify();
      return q;
    },

    _deductInventoryForLines: function (lines, refLabel) {
      var deducted = [];
      if (!Array.isArray(state.inventory) || !Array.isArray(lines)) return deducted;
      lines.forEach(function (li) {
        var skuUpper = String(li.sku || '').trim().toUpperCase();
        if (!skuUpper || skuUpper === 'CUSTOM' || skuUpper === 'SERVICE' || skuUpper === 'INSTALL') return;
        var invItem = state.inventory.find(function (x) { return x.sku.toUpperCase() === skuUpper; });
        if (invItem) {
          var reqQty = Math.max(0, Math.round(Number(li.qty) || 0));
          var take = Math.min(invItem.qty, reqQty);
          if (take > 0) {
            invItem.qty -= take;
            invItem.updatedAt = nowIso().slice(0, 10);
            deducted.push({ sku: invItem.sku, deducted: take, remaining: invItem.qty, ref: refLabel });
          }
        }
      });
      return deducted;
    },

    createCustomInvoice: function (data, deductStock) {
      var seq = 1109 + state.invoices.length;
      var invNum = 'CQ-2026-' + seq;
      var lines = (Array.isArray(data.lineItems) ? data.lineItems : []).map(function (li) {
        var qty = Math.max(1, Math.round(Number(li.qty) || 1));
        var unitPrice = Math.max(0, Math.round(Number(li.unitPriceQar) || 0));
        return {
          sku: String(li.sku || 'CUSTOM').trim(),
          desc: String(li.description || li.desc || 'Gate Automation Component').trim(),
          qty: qty,
          unitPrice: unitPrice,
          total: qty * unitPrice
        };
      });
      var installFee = Math.max(0, Math.round(Number(data.installationFeeQar) || 0));
      if (installFee > 0) {
        lines.push({
          sku: 'INSTALL',
          desc: 'Installation, Civil Anchoring & Commissioning Labor',
          qty: 1,
          unitPrice: installFee,
          total: installFee
        });
      }
      var discountQar = Math.max(0, Math.round(Number(data.discountQar) || 0));
      if (discountQar > 0) {
        lines.push({
          sku: 'DISCOUNT',
          desc: 'Commercial Package Discount',
          qty: 1,
          unitPrice: -discountQar,
          total: -discountQar
        });
      }
      var total = Math.max(0, lines.reduce(function (s, l) { return s + (Number(l.total) || 0); }, 0));

      var invPrio = getDomainPriority(data.customerEmail || data.siteLocation || '');
      if (data.priorityTier === 'gov' && invPrio.rank < 3) {
        invPrio = { level: 'gov', rank: 3, label: '.GOV Priority' };
      } else if (data.priorityTier === 'qa' && invPrio.rank < 2) {
        invPrio = { level: 'qa', rank: 2, label: '.QA Priority' };
      }

      var inv = {
        id: uid('inv'),
        number: invNum,
        tenantId: data.tenantId || this.getActiveTenant().id,
        customerName: String(data.customerName || this.getActiveTenant().name).trim(),
        customerEmail: String(data.customerEmail || '').trim(),
        siteLocation: String(data.siteLocation || 'Doha, Qatar').trim(),
        docKind: data.docKind || 'Hardware & Install',
        priorityTier: invPrio.level,
        priorityLabel: invPrio.label,
        date: nowIso().slice(0, 10),
        plan: data.plan || 'Project',
        seats: 0,
        overage: 0,
        installationFeeQar: installFee,
        discountQar: discountQar,
        amount: total,
        status: data.status || 'Open',
        notes: String(data.notes || data.projectTitle || '').trim(),
        lineItems: lines
      };
      state.invoices.unshift(inv);

      var deducted = deductStock ? this._deductInventoryForLines(data.lineItems, inv.number) : [];
      this.recordAudit({
        tenantId: inv.tenantId,
        category: 'billing',
        action: 'billing.invoice.create',
        resource: 'invoice:' + inv.number,
        summary: 'Issued invoice ' + inv.number + ' for ' + inv.customerName + ' (QAR ' + inv.amount + ')' + (deducted.length ? ' and deducted ' + deducted.length + ' SKU(s) from inventory.' : '.'),
        diff: { before: null, after: { number: inv.number, amount: inv.amount, deductedStock: deducted } }
      });
      notify();
      return { invoice: inv, deducted: deducted };
    },

    convertQuoteToInvoice: function (quoteId, deductStock) {
      if (!Array.isArray(state.quotes)) return null;
      var q = state.quotes.find(function (x) { return x.id === quoteId; });
      if (!q) return null;
      var created = this.createCustomInvoice({
        tenantId: q.tenantId,
        customerName: q.customerName,
        customerEmail: q.customerEmail,
        siteLocation: q.siteLocation,
        projectTitle: q.projectTitle,
        docKind: 'Quote Conversion (' + q.number + ')',
        plan: 'Project',
        lineItems: q.lineItems,
        installationFeeQar: q.installationFeeQar,
        discountQar: q.discountQar,
        notes: q.notes
      }, !!deductStock);
      q.status = 'Converted';
      q.convertedInvoiceNumber = created.invoice.number;
      notify();
      return created;
    },

    /* API Keys & Webhooks */
    createApiKey: function (data) {
      var tenant = this.getActiveTenant();
      var rawToken = 'sk_' + (data.env === 'prod' ? 'live' : 'test') + '_' +
        Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 12);
      var prefix = rawToken.slice(0, 12) + '...' + rawToken.slice(-4);
      var key = {
        id: uid('key'),
        tenantId: tenant.id,
        name: (data.name || 'Scoped API Key').trim(),
        prefix: prefix,
        env: data.env || state.activeEnv || 'prod',
        scopes: (data.scopes && data.scopes.length) ? data.scopes.slice() : ['read'],
        createdAt: nowIso().slice(0, 10),
        lastUsed: 'Never',
        expiresAt: data.expiresAt || '2027-11-29',
        status: 'Active'
      };
      state.apiKeys.unshift(key);
      this.recordAudit({
        tenantId: tenant.id,
        env: key.env,
        category: 'settings',
        action: 'api_key.create',
        resource: 'key:' + key.prefix,
        summary: 'Issued scoped API key "' + key.name + '" (' + key.scopes.join(', ') + ').',
        diff: { before: null, after: { name: key.name, prefix: key.prefix, scopes: key.scopes, env: key.env } }
      });
      notify();
      return { key: key, rawSecret: rawToken };
    },

    revokeApiKey: function (keyId) {
      var k = state.apiKeys.find(function (x) { return x.id === keyId; });
      if (!k || k.status === 'Revoked') return k;
      k.status = 'Revoked';
      this.recordAudit({
        tenantId: k.tenantId,
        env: k.env,
        category: 'settings',
        action: 'api_key.revoke',
        resource: 'key:' + k.prefix,
        summary: 'Revoked API key "' + k.name + '" (' + k.prefix + ').',
        diff: { before: { status: 'Active' }, after: { status: 'Revoked' } }
      });
      notify();
      return k;
    },

    createWebhook: function (data) {
      var tenant = this.getActiveTenant();
      var secret = 'whsec_' + tenant.slug.slice(0, 2) + '_' + Math.random().toString(36).slice(2, 12);
      var wh = {
        id: uid('wh'),
        tenantId: tenant.id,
        url: (data.url || '').trim(),
        description: (data.description || 'Custom event subscription').trim(),
        events: (data.events && data.events.length) ? data.events.slice() : ['rbac.permission.update'],
        secretPrefix: secret.slice(0, 13) + '...' + secret.slice(-4),
        status: 'Active',
        successRate: 100.0
      };
      state.webhooks.unshift(wh);
      var chk = state.onboardingChecklist.items.find(function (i) { return i.id === 'chk_webhook'; });
      if (chk) chk.done = true;
      this.recordAudit({
        tenantId: tenant.id,
        category: 'settings',
        action: 'webhook.create',
        resource: 'webhook:' + wh.id,
        summary: 'Registered webhook endpoint ' + wh.url + ' (' + wh.events.length + ' topics).',
        diff: { before: null, after: { url: wh.url, events: wh.events } }
      });
      notify();
      return { webhook: wh, rawSecret: secret };
    },

    toggleWebhook: function (webhookId) {
      var wh = state.webhooks.find(function (x) { return x.id === webhookId; });
      if (!wh) return null;
      var before = wh.status;
      wh.status = wh.status === 'Active' ? 'Paused' : 'Active';
      this.recordAudit({
        tenantId: wh.tenantId,
        category: 'settings',
        action: 'webhook.status.toggle',
        resource: 'webhook:' + wh.id,
        summary: (wh.status === 'Active' ? 'Resumed ' : 'Paused ') + 'webhook endpoint ' + wh.url + '.',
        diff: { before: { status: before }, after: { status: wh.status } }
      });
      notify();
      return wh;
    },

    rotateWebhookSecret: function (webhookId) {
      var wh = state.webhooks.find(function (x) { return x.id === webhookId; });
      if (!wh) return null;
      var oldPrefix = wh.secretPrefix;
      var secret = 'whsec_' + Math.random().toString(36).slice(2, 14);
      wh.secretPrefix = secret.slice(0, 13) + '...' + secret.slice(-4);
      this.recordAudit({
        tenantId: wh.tenantId,
        category: 'settings',
        action: 'webhook.secret.rotate',
        resource: 'webhook:' + wh.id,
        summary: 'Rotated HMAC signing secret for webhook ' + wh.url + '.',
        diff: { before: { secretPrefix: oldPrefix }, after: { secretPrefix: wh.secretPrefix } }
      });
      notify();
      return { webhook: wh, rawSecret: secret };
    },

    sendTestWebhook: function (webhookId) {
      var wh = state.webhooks.find(function (x) { return x.id === webhookId; });
      if (!wh) return null;
      var del = {
        id: uid('del'),
        webhookId: wh.id,
        tenantId: wh.tenantId,
        event: wh.events[0] || 'ping.test',
        statusCode: 200,
        latencyMs: 62 + Math.floor(Math.random() * 58),
        timestamp: nowIso(),
        payload: { event: wh.events[0] || 'ping.test', test: true, webhookId: wh.id, emittedAt: nowIso() },
        responseBody: '{"ok":true,"received":true}'
      };
      state.webhookDeliveries.unshift(del);
      notify();
      return del;
    },

    replayWebhookDelivery: function (deliveryId) {
      var orig = state.webhookDeliveries.find(function (d) { return d.id === deliveryId; });
      if (!orig) return null;
      var replayed = {
        id: uid('del'),
        webhookId: orig.webhookId,
        tenantId: orig.tenantId,
        event: orig.event,
        statusCode: 200,
        latencyMs: 78 + Math.floor(Math.random() * 45),
        timestamp: nowIso(),
        payload: Object.assign({}, orig.payload, { replayedFrom: orig.id }),
        responseBody: '{"ok":true,"replayed":true,"original_id":"' + orig.id + '"}'
      };
      state.webhookDeliveries.unshift(replayed);
      this.recordAudit({
        tenantId: orig.tenantId,
        category: 'settings',
        action: 'webhook.delivery.replay',
        resource: 'delivery:' + orig.id,
        summary: 'Replayed webhook delivery ' + orig.id + ' (' + orig.event + ') — received HTTP 200.',
        diff: { before: { deliveryId: orig.id, statusCode: orig.statusCode }, after: { deliveryId: replayed.id, statusCode: 200 } }
      });
      notify();
      return replayed;
    },

    /* Integrations & SCIM Directory Sync */
    updateIntegration: function (integrationId, status, configPatch) {
      var item = state.integrations.find(function (x) { return x.id === integrationId; });
      if (!item) return null;
      var prev = { status: item.status, config: Object.assign({}, item.config) };
      item.status = status;
      if (configPatch) Object.assign(item.config, configPatch);
      item.config.lastSync = status === 'Connected' ? 'Just now' : 'Disconnected';
      this.recordAudit({
        category: 'settings',
        action: status === 'Connected' ? 'integration.connect' : 'integration.disconnect',
        resource: 'integration:' + item.id,
        summary: (status === 'Connected' ? 'Connected ' : 'Disconnected ') + item.name + ' integration.',
        diff: { before: prev, after: { status: item.status, config: Object.assign({}, item.config) } }
      });
      notify();
      return item;
    },

    addScimMapping: function (data) {
      var mapping = {
        id: uid('scim'),
        provider: data.provider || 'SAML & SCIM Identity Sync',
        externalGroup: (data.externalGroup || 'idp:custom-group').trim(),
        roleId: data.roleId || 'role_release_eng',
        syncedUsers: Number(data.syncedUsers) || 1,
        active: true
      };
      state.scimMappings.unshift(mapping);
      this.recordAudit({
        category: 'rbac',
        action: 'scim.mapping.create',
        resource: 'scim:' + mapping.externalGroup,
        summary: 'Mapped SCIM group "' + mapping.externalGroup + '" to role "' + this.getRole(mapping.roleId).name + '".',
        diff: { before: null, after: mapping }
      });
      notify();
      return mapping;
    },

    toggleScimMapping: function (id) {
      var m = state.scimMappings.find(function (x) { return x.id === id; });
      if (!m) return null;
      m.active = !m.active;
      notify();
      return m;
    },

    deleteScimMapping: function (id) {
      var m = state.scimMappings.find(function (x) { return x.id === id; });
      if (!m) return;
      state.scimMappings = state.scimMappings.filter(function (x) { return x.id !== id; });
      this.recordAudit({
        category: 'rbac',
        action: 'scim.mapping.delete',
        resource: 'scim:' + m.externalGroup,
        summary: 'Removed SCIM directory mapping for "' + m.externalGroup + '".',
        diff: { before: m, after: { deleted: true } }
      });
      notify();
    },

    /* Alerts & Threshold Rules */
    createAlertRule: function (data) {
      var rule = {
        id: uid('rule'),
        name: (data.name || 'Custom Threshold Rule').trim(),
        metric: data.metric || 'API Quota Utilization',
        operator: data.operator || '>',
        threshold: (data.threshold || '85%').trim(),
        window: data.window || '15 min',
        severity: data.severity || 'Warning',
        channels: (data.channels && data.channels.length) ? data.channels.slice() : ['in_app'],
        enabled: true
      };
      state.alertRules.unshift(rule);
      var chk = state.onboardingChecklist.items.find(function (i) { return i.id === 'chk_alert'; });
      if (chk) chk.done = true;
      this.recordAudit({
        category: 'settings',
        action: 'alert.rule.create',
        resource: 'alert_rule:' + rule.id,
        summary: 'Created alert rule "' + rule.name + '" (' + rule.metric + ' ' + rule.operator + ' ' + rule.threshold + ').',
        diff: { before: null, after: rule }
      });
      notify();
      return rule;
    },

    toggleAlertRule: function (ruleId) {
      var r = state.alertRules.find(function (x) { return x.id === ruleId; });
      if (!r) return null;
      r.enabled = !r.enabled;
      this.recordAudit({
        category: 'settings',
        action: 'alert.rule.toggle',
        resource: 'alert_rule:' + r.id,
        summary: (r.enabled ? 'Enabled ' : 'Paused ') + 'alert rule "' + r.name + '".',
        diff: { before: { enabled: !r.enabled }, after: { enabled: r.enabled } }
      });
      notify();
      return r;
    },

    triggerTestAlert: function (ruleId) {
      var r = state.alertRules.find(function (x) { return x.id === ruleId; });
      if (!r) return null;
      var t = this.getActiveTenant();
      var item = {
        id: uid('al'),
        ruleId: r.id,
        tenantId: t.id,
        severity: r.severity,
        title: '[Test] ' + r.name + ' triggered on ' + t.name,
        detail: 'Simulated threshold breach: ' + r.metric + ' ' + r.operator + ' ' + r.threshold + ' (' + r.window + ').',
        triggeredAt: nowIso(),
        status: 'Open',
        channelCount: r.channels.length
      };
      state.alertHistory.unshift(item);
      state.notifications.unshift({
        id: uid('not'),
        category: 'Security',
        title: item.title,
        detail: item.detail,
        timestamp: item.triggeredAt,
        read: false,
        targetRoute: 'alerts',
        tenantId: t.id
      });
      notify();
      return item;
    },

    updateAlertStatus: function (alertId, nextStatus) {
      var al = state.alertHistory.find(function (x) { return x.id === alertId; });
      if (!al || al.status === nextStatus) return al;
      var prev = al.status;
      al.status = nextStatus;
      this.recordAudit({
        tenantId: al.tenantId,
        category: 'settings',
        action: 'alert.status.update',
        resource: 'alert:' + al.id,
        summary: 'Marked alert "' + al.title + '" as ' + nextStatus + '.',
        diff: { before: { status: prev }, after: { status: nextStatus } }
      });
      notify();
      return al;
    },

    toggleRoutingChannel: function (topicKey, channelKey) {
      if (!state.routingMatrix[topicKey]) return;
      state.routingMatrix[topicKey][channelKey] = !state.routingMatrix[topicKey][channelKey];
      notify();
    },

    /* Notifications, Sessions, Checklist & Saved Views */
    markNotificationRead: function (id) {
      var n = state.notifications.find(function (x) { return x.id === id; });
      if (n) {
        n.read = true;
        notify();
      }
    },

    markAllNotificationsRead: function () {
      state.notifications.forEach(function (n) { n.read = true; });
      notify();
    },

    revokeSession: function (sessionId) {
      var s = state.operatorSessions.find(function (x) { return x.id === sessionId; });
      if (!s || s.current) return;
      state.operatorSessions = state.operatorSessions.filter(function (x) { return x.id !== sessionId; });
      this.recordAudit({
        category: 'rbac',
        action: 'operator.session.revoke',
        resource: 'session:' + s.id,
        summary: 'Revoked operator session on ' + s.device + ' (' + s.ip + ').',
        diff: { before: s, after: { revoked: true } }
      });
      notify();
    },

    toggleChecklistItem: function (itemId) {
      var item = state.onboardingChecklist.items.find(function (i) { return i.id === itemId; });
      if (item) {
        item.done = !item.done;
        notify();
      }
    },

    dismissChecklist: function () {
      state.onboardingChecklist.dismissed = true;
      notify();
    },

    saveFilterView: function (scope, name, filters) {
      if (!state.savedViews[scope]) state.savedViews[scope] = [];
      var item = { id: uid('sv'), name: (name || 'Saved View').trim(), filters: Object.assign({}, filters) };
      state.savedViews[scope].unshift(item);
      notify();
      return item;
    },

    deleteFilterView: function (scope, id) {
      if (!state.savedViews[scope]) return;
      state.savedViews[scope] = state.savedViews[scope].filter(function (x) { return x.id !== id; });
      notify();
    },

    recordSiteTelemetry: function (kind, item) {
      if (kind !== 'siteAudits' && kind !== 'indexingChecks' && kind !== 'analyticsSnapshots') return null;
      if (!Array.isArray(state[kind])) state[kind] = [];
      var entry = Object.assign({
        localId: uid(kind === 'siteAudits' ? 'aud' : (kind === 'indexingChecks' ? 'idx' : 'snap')),
        createdAtIso: nowIso()
      }, item || {});
      state[kind].unshift(entry);
      if (state[kind].length > 30) state[kind] = state[kind].slice(0, 30);
      persistState();
      return entry;
    },

    persistNow: function () {
      persistState();
    }
  };

  global.LoamStore = LoamStore;
  global.LOAM_VIEWS = global.LOAM_VIEWS || {};
})(window);
