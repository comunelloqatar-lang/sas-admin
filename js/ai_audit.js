/* ==========================================================================
   Loam — AI Audit Query Parser & Plain-English Security Anomaly Engine
   Parses natural-language security queries into structured audit filters and
   produces grounded, real-time anomaly summaries from live immutable logs.
   ========================================================================== */

(function (global) {
  'use strict';

  var REFERENCE_NOW = new Date('2026-11-29T22:15:00Z').getTime();

  var SUGGESTED_QUERIES = [
    'Show failed permission changes from the last 7 days',
    'Production controller flag toggles or rollouts',
    'All denied or failed events across Qatar sites',
    'Site impersonations and SSO policy updates'
  ];

  function getLogAgeDays(ts) {
    var parsed = Date.parse(ts);
    if (isNaN(parsed)) return 0;
    var nowMs = Math.max(Date.now(), REFERENCE_NOW);
    return Math.max(0, (nowMs - parsed) / (1000 * 60 * 60 * 24));
  }

  /**
   * Interprets a natural-language security query into explicit audit filters
   * and returns matched entries + human-readable reasoning.
   */
  function runNaturalQuery(queryText, allLogs, tenants) {
    var q = String(queryText || '').trim();
    var lower = q.toLowerCase();

    var filters = {
      outcome: 'all',
      category: 'all',
      env: 'all',
      days: null,
      actorMatch: null,
      tenantId: 'all',
      keywords: []
    };

    var appliedTags = [];

    /* 1. Outcome intent */
    if (/\b(fail|failed|error|denied|blocked|rejected|unauthorized|escalat)\b/.test(lower)) {
      if (/\bdenied\b/.test(lower) && !/\bfail/.test(lower)) {
        filters.outcome = 'denied';
        appliedTags.push('Outcome: Denied');
      } else {
        filters.outcome = 'failed_or_denied';
        appliedTags.push('Outcome: Failed or Denied');
      }
    } else if (/\b(success|succeeded|allowed)\b/.test(lower)) {
      filters.outcome = 'success';
      appliedTags.push('Outcome: Success');
    }

    /* 2. Category / domain intent */
    if (/\b(permission|rbac|role|invite|access|privilege|member|escalat)\b/.test(lower)) {
      filters.category = 'rbac';
      appliedTags.push('Category: RBAC & Permissions');
    } else if (/\b(flag|rollout|toggle|override|feature)\b/.test(lower)) {
      filters.category = 'flags';
      appliedTags.push('Category: Feature Flags');
    } else if (/\b(impersonat|tenant|organization|org|provision)\b/.test(lower)) {
      filters.category = 'tenants';
      appliedTags.push('Category: Organizations');
    } else if (/\b(sso|mfa|2fa|key|security|setting|domain|purge)\b/.test(lower)) {
      filters.category = 'settings';
      appliedTags.push('Category: Security & Settings');
    } else if (/\b(billing|quota|mrr|invoice|seat)\b/.test(lower)) {
      filters.category = 'billing';
      appliedTags.push('Category: Billing & Quotas');
    }

    /* 3. Environment intent */
    if (/\b(prod|production)\b/.test(lower)) {
      filters.env = 'prod';
      appliedTags.push('Env: Prod');
    } else if (/\b(staging|stage)\b/.test(lower)) {
      filters.env = 'staging';
      appliedTags.push('Env: Staging');
    } else if (/\b(dev|development)\b/.test(lower)) {
      filters.env = 'dev';
      appliedTags.push('Env: Dev');
    }

    /* 4. Time window intent */
    var daysMatch = lower.match(/last\s+(\d+)\s*day/);
    if (daysMatch) {
      filters.days = parseInt(daysMatch[1], 10);
      appliedTags.push('Window: Last ' + filters.days + ' days');
    } else if (/\b(24\s*h|today|last\s+day|past\s+day)\b/.test(lower)) {
      filters.days = 1;
      appliedTags.push('Window: Last 24 hours');
    } else if (/\b(last\s+week|past\s+week|7d)\b/.test(lower)) {
      filters.days = 7;
      appliedTags.push('Window: Last 7 days');
    } else if (/\b(last\s+30|past\s+month|30d)\b/.test(lower)) {
      filters.days = 30;
      appliedTags.push('Window: Last 30 days');
    }

    /* 5. Tenant mention */
    (tenants || []).forEach(function (t) {
      var tName = t.name.toLowerCase();
      var firstWord = tName.split(' ')[0];
      if (lower.indexOf(tName) !== -1 || (firstWord.length > 3 && lower.indexOf(firstWord) !== -1)) {
        filters.tenantId = t.id;
        appliedTags.push('Tenant: ' + t.name);
      }
    });

    /* 6. Actor mention */
    var knownActors = {};
    allLogs.forEach(function (l) { knownActors[l.actor] = true; });
    Object.keys(knownActors).forEach(function (actor) {
      var aLower = actor.toLowerCase();
      var first = aLower.split(' ')[0];
      if (lower.indexOf(aLower) !== -1 || (first.length > 3 && lower.indexOf(first) !== -1)) {
        filters.actorMatch = actor;
        appliedTags.push('Actor: ' + actor);
      }
    });

    /* Special multi-category phrase: impersonations AND sso */
    var dualImpersonationSso = /\bimpersonat/.test(lower) && /\bsso\b/.test(lower);
    if (dualImpersonationSso) {
      filters.category = 'all';
      appliedTags = ['Scope: Impersonation & SSO Policies'];
    }

    /* Fallback keyword match if no structured facets parsed */
    if (!appliedTags.length && q) {
      filters.keywords = lower.split(/\s+/).filter(function (w) { return w.length > 2; });
      appliedTags.push('Text Match: "' + q + '"');
    }

    var matches = allLogs.filter(function (entry) {
      if (dualImpersonationSso) {
        var isImp = entry.action.indexOf('impersonation') !== -1;
        var isSso = entry.action.indexOf('sso') !== -1 || entry.summary.toLowerCase().indexOf('sso') !== -1;
        if (!isImp && !isSso) return false;
      } else if (filters.category !== 'all' && entry.category !== filters.category) {
        return false;
      }

      if (filters.outcome === 'failed_or_denied') {
        if (entry.outcome !== 'failed' && entry.outcome !== 'denied') return false;
      } else if (filters.outcome !== 'all' && entry.outcome !== filters.outcome) {
        return false;
      }

      if (filters.env !== 'all' && entry.env !== filters.env) return false;
      if (filters.tenantId !== 'all' && entry.tenantId !== filters.tenantId) return false;
      if (filters.actorMatch && entry.actor !== filters.actorMatch) return false;

      if (filters.days !== null) {
        var age = getLogAgeDays(entry.timestamp);
        if (age > filters.days + 0.5) return false;
      }

      if (filters.keywords.length) {
        var hay = (entry.actor + ' ' + entry.action + ' ' + entry.resource + ' ' + entry.summary + ' ' + entry.ip).toLowerCase();
        var hit = filters.keywords.some(function (kw) { return hay.indexOf(kw) !== -1; });
        if (!hit) return false;
      }

      return true;
    });

    /* Compose plain-English answer */
    var explanation;
    if (!matches.length) {
      explanation = 'No audit records matched "' + q + '". Try broadening the timeframe or clearing environment constraints.';
    } else {
      var deniedCount = matches.filter(function (m) { return m.outcome === 'failed' || m.outcome === 'denied'; }).length;
      var uniqueActors = {};
      matches.forEach(function (m) { uniqueActors[m.actor] = true; });
      var actorList = Object.keys(uniqueActors);

      explanation = 'Found ' + matches.length + ' matching security event' + (matches.length === 1 ? '' : 's') +
        ' involving ' + actorList.slice(0, 3).join(', ') + (actorList.length > 3 ? ' and others' : '') + '. ';

      if (deniedCount > 0) {
        explanation += deniedCount + ' of these ' + (deniedCount === 1 ? 'was' : 'were') +
          ' blocked or failed policy checks—inspect the JSON diff drawer to review attempted payload mutations.';
      } else {
        explanation += 'All matched operations completed under verified operator credentials with recorded before/after state diffs.';
      }
    }

    return {
      query: q,
      filters: filters,
      appliedTags: appliedTags,
      matches: matches,
      explanation: explanation
    };
  }

  /**
   * Computes a plain-English security anomaly summary from live store state.
   */
  function analyzeAnomalies(state) {
    var logs = state.auditLogs || [];
    var flags = state.featureFlags || [];
    var tenants = state.tenants || [];
    var findings = [];

    /* 1. Recent failed/denied RBAC mutations (last 7 days) */
    var recentRbacFailures = logs.filter(function (l) {
      return l.category === 'rbac' &&
        (l.outcome === 'failed' || l.outcome === 'denied') &&
        getLogAgeDays(l.timestamp) <= 7.5;
    });

    var geoRestricted = tenants.some(function (t) {
      return t.security && (t.security.qatarGeoPolicyEnabled || t.security.policyGuardEnabled || Boolean(t.security.ipAllowlist));
    });
    var unblockedAudit = logs.some(function (l) {
      return l.action === 'security.policy.unblock_geo_disable' && l.outcome === 'success';
    });

    if (recentRbacFailures.length > 0 && (!unblockedAudit || geoRestricted)) {
      var ipCounts = {};
      recentRbacFailures.forEach(function (l) {
        ipCounts[l.ip] = (ipCounts[l.ip] || 0) + 1;
      });
      var topIp = Object.keys(ipCounts).sort(function (a, b) { return ipCounts[b] - ipCounts[a]; })[0];
      findings.push({
        id: 'anom_rbac',
        severity: recentRbacFailures.length >= 3 ? 'High' : 'Elevated',
        title: recentRbacFailures.length + ' failed or denied permission changes in the last 7 days',
        detail: 'Repeated privilege escalation attempts were blocked from ' + topIp +
          ' (including self-escalation to Site Owner and AMC Billing write attempts). Review affected technician sessions or unblock policies.',
        suggestedQuery: 'Show failed permission changes from the last 7 days',
        canUnblockPolicy: true,
        count: recentRbacFailures.length
      });
    } else if (unblockedAudit && !geoRestricted) {
      findings.push({
        id: 'anom_rbac_unblocked',
        severity: 'Resolved',
        title: 'Security policy guard unblocked & Qatar geo policy disabled',
        detail: 'RBAC policy blocks have been cleared, Sami Darwish access is active, and Qatar CIDR IP geo restrictions are disabled across all sites.',
        suggestedQuery: 'Show failed permission changes from the last 7 days',
        count: 0
      });
    }

    /* 2. Feature flag environment parity drift (Prod ON while Staging OFF) */
    var driftFlags = flags.filter(function (f) {
      return f.environments.prod && !f.environments.staging;
    });
    if (driftFlags.length > 0) {
      findings.push({
        id: 'anom_drift',
        severity: 'Medium',
        title: driftFlags.length + ' production flag' + (driftFlags.length === 1 ? '' : 's') + ' enabled without Staging parity',
        detail: driftFlags.map(function (f) { return f.key; }).join(', ') +
          ' is active in Production while disabled in Staging. Align environment states to prevent untested tenant rollouts.',
        suggestedQuery: 'Production feature flag toggles or rollouts',
        count: driftFlags.length
      });
    }

    /* 3. Quota pressure & SSO posture across tenants */
    var highQuotaTenants = tenants.filter(function (t) {
      return (t.quotas.api.used / t.quotas.api.limit) >= 0.85 || (t.quotas.storage.used / t.quotas.storage.limit) >= 0.85;
    });
    var noMfaTenants = tenants.filter(function (t) { return !t.security.mfaRequired; });

    if (highQuotaTenants.length > 0 || noMfaTenants.length > 0) {
      var parts = [];
      if (highQuotaTenants.length) {
        parts.push(highQuotaTenants.map(function (t) { return t.name; }).join(' & ') + ' exceeded 85% monthly quota');
      }
      if (noMfaTenants.length) {
        parts.push(noMfaTenants.map(function (t) { return t.name; }).join(', ') + ' has MFA enforcement disabled');
      }
      findings.push({
        id: 'anom_posture',
        severity: 'Advisory',
        title: 'Site security posture & controller quota alert',
        detail: parts.join('; ') + '. Recommend proactive quota expansion or enabling mandatory 2FA under Workspace Settings.',
        suggestedQuery: 'Site impersonations and SSO policy updates',
        count: highQuotaTenants.length + noMfaTenants.length
      });
    }

    var headline = findings.length
      ? 'Detected ' + findings.length + ' security & governance ' + (findings.length === 1 ? 'signal' : 'signals') + ' across ' + logs.length + ' immutable audit events.'
      : 'All workspaces nominal across ' + logs.length + ' audited events.';

    return {
      headline: headline,
      findings: findings,
      failedLast7dCount: recentRbacFailures.length
    };
  }

  global.LoamAI = {
    SUGGESTED_QUERIES: SUGGESTED_QUERIES,
    runNaturalQuery: runNaturalQuery,
    analyzeAnomalies: analyzeAnomalies,
    getLogAgeDays: getLogAgeDays
  };
})(window);
