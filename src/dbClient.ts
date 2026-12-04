import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db, firebaseConfig } from './firebaseApp';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface SiteSyncPayload {
  id: string;
  name?: string;
  domain?: string;
  subdomain?: string;
  region?: string;
  plan?: string;
  status?: string;
  security?: {
    domainPriorityEnabled?: boolean;
    boundGoogleAccount?: string;
    policyId?: string;
    policyChecksum?: string;
    qatarGeoPolicyEnabled?: boolean;
    policyGuardEnabled?: boolean;
  };
}

export interface StoredAnalyticsSnapshot {
  snapshotId: string;
  siteId: string;
  propertyUrl: string;
  dateRange: '7d' | '14d' | '30d';
  clicks: number;
  impressions: number;
  ctrPct: number;
  avgPosition: number;
  indexedPages: number;
  excludedPages: number;
  lcpMs: number;
  searchConsoleConnected: boolean;
  source: string;
  createdAtIso: string;
}

export interface StoredIndexingCheck {
  checkId: string;
  siteId: string;
  inspectedUrl: string;
  propertyUrl: string;
  verdict: string;
  coverageState: string;
  indexingState: string;
  robotsTxtState: string;
  lastCrawlTime: string;
  canonicalUrl: string;
  priorityTier: 'gov' | 'qa' | 'standard';
  createdAtIso: string;
}

export interface StoredSiteAudit {
  auditId: string;
  siteId: string;
  targetUrl: string;
  httpStatus: number;
  score: number;
  titleTag: string;
  hasMetaDescription: boolean;
  canonicalUrl: string;
  robotsAllowed: boolean;
  sitemapUrlCount: number;
  httpsEnforced: boolean;
  priorityTier: 'gov' | 'qa' | 'standard';
  summary: string;
  findings: string[];
  createdAtIso: string;
}

export interface SiteDbTelemetry {
  snapshots: StoredAnalyticsSnapshot[];
  indexingChecks: StoredIndexingCheck[];
  siteAudits: StoredSiteAudit[];
  lastSyncedAt: string | null;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_PLANS = new Set(['Growth', 'Scale', 'Enterprise']);
const VALID_STATUSES = new Set(['Active', 'Trial', 'Suspended']);
const VALID_TIERS = new Set(['gov', 'qa', 'standard']);
const VALID_RANGES = new Set(['7d', '14d', '30d']);
const VALID_QUOTE_STATUSES = new Set(['Draft', 'Sent', 'Approved', 'Converted']);

let authReady = false;
let currentUser: User | null = null;
let dbReachable: boolean | null = null;
let lastDbError: string | null = null;
let activeSubscribedSiteId: string | null = null;
let activeUnsubs: Unsubscribe[] = [];
const telemetryBySite = new Map<string, SiteDbTelemetry>();

function sanitizeId(raw: unknown, fallbackPrefix: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clampStr(raw: unknown, maxLen: number, fallback = ''): string {
  const s = String(raw ?? fallback).trim();
  return (s || fallback).slice(0, maxLen);
}

function clampNum(raw: unknown, min = 0, max = 1e9): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function emitDbEvent(): void {
  window.dispatchEvent(
    new CustomEvent('comunello:db-update', {
      detail: {
        authReady,
        connected: Boolean(currentUser),
        reachable: dbReachable,
        databaseId: firebaseConfig.firestoreDatabaseId || '',
        projectId: firebaseConfig.projectId || '',
        error: lastDbError,
        activeSiteId: activeSubscribedSiteId,
      },
    })
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const message = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: message,
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  lastDbError = message;
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  emitDbEvent();
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    dbReachable = true;
    lastDbError = null;
    emitDbEvent();
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      dbReachable = false;
      lastDbError = 'Firestore client is offline. Verify firebase-applet-config.json.';
      console.error('Please check your Firebase configuration.');
    } else if (msg.toLowerCase().includes('permission') && !auth.currentUser) {
      // Unauthenticated startup ping reached Firestore backend cleanly
      dbReachable = true;
      lastDbError = null;
    } else {
      dbReachable = true;
      lastDbError = msg;
    }
    emitDbEvent();
    return Boolean(dbReachable);
  }
}

function clearSubscriptions(): void {
  for (const unsub of activeUnsubs) {
    try {
      unsub();
    } catch {
      // Ignore unsubscribe errors
    }
  }
  activeUnsubs = [];
  activeSubscribedSiteId = null;
}

async function upsertUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid, 'usr');
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      displayName: clampStr(user.displayName || user.email || 'Operator', 120, 'Operator'),
      roleLabel: user.email === 'comunelloqa@gmail.com' ? 'Qatar Operations Director' : 'Workspace Operator',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'private', 'info'), {
      uid,
      email: clampStr(user.email || '', 180, 'operator@comunelloqatar.com'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function ensureSiteDocument(site: SiteSyncPayload): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to connect and sync the Firestore database.');
  if (!user.emailVerified) throw new Error('A verified Google account email is required to write to Firestore.');

  const siteId = sanitizeId(site?.id, 'org_alpha');
  const ownerId = sanitizeId(user.uid, 'usr');
  const sec = site?.security || {};
  const siteRef = doc(db, 'sites', siteId);
  const path = `sites/${siteId}`;

  const plan = VALID_PLANS.has(String(site?.plan)) ? String(site.plan) : 'Enterprise';
  const status = VALID_STATUSES.has(String(site?.status)) ? String(site.status) : 'Active';
  const policyId = sanitizeId(sec.policyId || `pol_${siteId}`, 'pol');

  const mutableFields = {
    name: clampStr(site?.name, 140, 'Comunello Qatar Site'),
    domain: clampStr(site?.domain, 180, 'comunelloqatar.com'),
    subdomain: clampStr(site?.subdomain, 80, 'www'),
    region: clampStr(site?.region, 64, 'qa-doha-01'),
    plan,
    status,
    domainPriorityEnabled: sec.domainPriorityEnabled !== false,
    nonTransferable: true,
    policyTransferAllowed: false,
    boundGoogleAccount: clampStr(sec.boundGoogleAccount || user.email || 'comunelloqa@gmail.com', 180),
    policyId,
    policyChecksum: clampStr(sec.policyChecksum, 64, 'CQ-POL-00000001'),
    qatarGeoPolicyEnabled: Boolean(sec.qatarGeoPolicyEnabled),
    policyGuardEnabled: Boolean(sec.policyGuardEnabled),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(siteRef);
    if (!existingSnap.exists()) {
      await setDoc(siteRef, {
        siteId,
        ownerId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(siteRef, mutableFields);
    }
    lastDbError = null;
    emitDbEvent();
    return siteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function getOrCreateCache(siteId: string): SiteDbTelemetry {
  let cache = telemetryBySite.get(siteId);
  if (!cache) {
    cache = {
      snapshots: [],
      indexingChecks: [],
      siteAudits: [],
      lastSyncedAt: null,
    };
    telemetryBySite.set(siteId, cache);
  }
  return cache;
}

export function subscribeSite(siteIdRaw: string): void {
  const siteId = sanitizeId(siteIdRaw, 'org_alpha');
  if (!authReady || !currentUser) {
    clearSubscriptions();
    return;
  }
  if (activeSubscribedSiteId === siteId && activeUnsubs.length > 0) {
    return;
  }

  clearSubscriptions();
  activeSubscribedSiteId = siteId;
  const ownerId = sanitizeId(currentUser.uid, 'usr');
  const cache = getOrCreateCache(siteId);

  const snapPath = `sites/${siteId}/analyticsSnapshots`;
  const snapQ = query(collection(db, 'sites', siteId, 'analyticsSnapshots'), where('ownerId', '==', ownerId), limit(25));
  activeUnsubs.push(
    onSnapshot(
      snapQ,
      (qs) => {
        const items: StoredAnalyticsSnapshot[] = qs.docs.map((d) => {
          const data = d.data();
          return {
            snapshotId: String(data.snapshotId || d.id),
            siteId,
            propertyUrl: String(data.propertyUrl || ''),
            dateRange: (VALID_RANGES.has(String(data.dateRange)) ? data.dateRange : '14d') as '7d' | '14d' | '30d',
            clicks: Number(data.clicks || 0),
            impressions: Number(data.impressions || 0),
            ctrPct: Number(data.ctrPct || 0),
            avgPosition: Number(data.avgPosition || 0),
            indexedPages: Number(data.indexedPages || 0),
            excludedPages: Number(data.excludedPages || 0),
            lcpMs: Number(data.lcpMs || 0),
            searchConsoleConnected: Boolean(data.searchConsoleConnected),
            source: String(data.source || 'firestore'),
            createdAtIso: tsToIso(data.createdAt),
          };
        });
        items.sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));
        cache.snapshots = items;
        cache.lastSyncedAt = new Date().toISOString();
        emitDbEvent();
      },
      (error) => handleFirestoreError(error, OperationType.GET, snapPath)
    )
  );

  const idxPath = `sites/${siteId}/indexingChecks`;
  const idxQ = query(collection(db, 'sites', siteId, 'indexingChecks'), where('ownerId', '==', ownerId), limit(25));
  activeUnsubs.push(
    onSnapshot(
      idxQ,
      (qs) => {
        const items: StoredIndexingCheck[] = qs.docs.map((d) => {
          const data = d.data();
          return {
            checkId: String(data.checkId || d.id),
            siteId,
            inspectedUrl: String(data.inspectedUrl || ''),
            propertyUrl: String(data.propertyUrl || ''),
            verdict: String(data.verdict || ''),
            coverageState: String(data.coverageState || ''),
            indexingState: String(data.indexingState || ''),
            robotsTxtState: String(data.robotsTxtState || ''),
            lastCrawlTime: String(data.lastCrawlTime || ''),
            canonicalUrl: String(data.canonicalUrl || ''),
            priorityTier: (VALID_TIERS.has(String(data.priorityTier)) ? data.priorityTier : 'standard') as 'gov' | 'qa' | 'standard',
            createdAtIso: tsToIso(data.createdAt),
          };
        });
        items.sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));
        cache.indexingChecks = items;
        cache.lastSyncedAt = new Date().toISOString();
        emitDbEvent();
      },
      (error) => handleFirestoreError(error, OperationType.GET, idxPath)
    )
  );

  const auditPath = `sites/${siteId}/siteAudits`;
  const auditQ = query(collection(db, 'sites', siteId, 'siteAudits'), where('ownerId', '==', ownerId), limit(25));
  activeUnsubs.push(
    onSnapshot(
      auditQ,
      (qs) => {
        const items: StoredSiteAudit[] = qs.docs.map((d) => {
          const data = d.data();
          return {
            auditId: String(data.auditId || d.id),
            siteId,
            targetUrl: String(data.targetUrl || ''),
            httpStatus: Number(data.httpStatus || 0),
            score: Number(data.score || 0),
            titleTag: String(data.titleTag || ''),
            hasMetaDescription: Boolean(data.hasMetaDescription),
            canonicalUrl: String(data.canonicalUrl || ''),
            robotsAllowed: Boolean(data.robotsAllowed),
            sitemapUrlCount: Number(data.sitemapUrlCount || 0),
            httpsEnforced: Boolean(data.httpsEnforced),
            priorityTier: (VALID_TIERS.has(String(data.priorityTier)) ? data.priorityTier : 'standard') as 'gov' | 'qa' | 'standard',
            summary: String(data.summary || ''),
            findings: Array.isArray(data.findings) ? data.findings.map(String) : [],
            createdAtIso: tsToIso(data.createdAt),
          };
        });
        items.sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));
        cache.siteAudits = items;
        cache.lastSyncedAt = new Date().toISOString();
        emitDbEvent();
      },
      (error) => handleFirestoreError(error, OperationType.GET, auditPath)
    )
  );
}

export async function saveAnalyticsSnapshot(
  site: SiteSyncPayload,
  input: Omit<StoredAnalyticsSnapshot, 'snapshotId' | 'siteId' | 'createdAtIso'>
): Promise<StoredAnalyticsSnapshot> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to persist analytics snapshots to Firestore.');

  const siteId = await ensureSiteDocument(site);
  const snapshotId = sanitizeId(`snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 'snap');
  const ownerId = sanitizeId(user.uid, 'usr');
  const dateRange = VALID_RANGES.has(input.dateRange) ? input.dateRange : '14d';
  const path = `sites/${siteId}/analyticsSnapshots/${snapshotId}`;

  const docData = {
    snapshotId,
    siteId,
    ownerId,
    propertyUrl: clampStr(input.propertyUrl, 256, 'https://comunelloqatar.com/'),
    dateRange,
    clicks: clampNum(input.clicks, 0, 1e9),
    impressions: clampNum(input.impressions, 0, 1e10),
    ctrPct: clampNum(input.ctrPct, 0, 100),
    avgPosition: clampNum(input.avgPosition, 0, 1000),
    indexedPages: clampNum(input.indexedPages, 0, 1e7),
    excludedPages: clampNum(input.excludedPages, 0, 1e7),
    lcpMs: clampNum(input.lcpMs, 0, 60000),
    searchConsoleConnected: Boolean(input.searchConsoleConnected),
    source: clampStr(input.source, 64, 'workspace-sync'),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sites', siteId, 'analyticsSnapshots', snapshotId), docData);
    subscribeSite(siteId);
    const saved: StoredAnalyticsSnapshot = {
      ...docData,
      dateRange: dateRange as '7d' | '14d' | '30d',
      createdAtIso: new Date().toISOString(),
    };
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveIndexingCheck(
  site: SiteSyncPayload,
  input: Omit<StoredIndexingCheck, 'checkId' | 'siteId' | 'createdAtIso'>
): Promise<StoredIndexingCheck> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to save Search Console indexing checks to Firestore.');

  const siteId = await ensureSiteDocument(site);
  const checkId = sanitizeId(`idx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 'idx');
  const ownerId = sanitizeId(user.uid, 'usr');
  const priorityTier = (VALID_TIERS.has(input.priorityTier) ? input.priorityTier : 'standard') as 'gov' | 'qa' | 'standard';
  const path = `sites/${siteId}/indexingChecks/${checkId}`;

  const docData = {
    checkId,
    siteId,
    ownerId,
    inspectedUrl: clampStr(input.inspectedUrl, 512, 'https://comunelloqatar.com/'),
    propertyUrl: clampStr(input.propertyUrl, 256, 'https://comunelloqatar.com/'),
    verdict: clampStr(input.verdict, 64, 'PASS'),
    coverageState: clampStr(input.coverageState, 180, 'Submitted and indexed'),
    indexingState: clampStr(input.indexingState, 120, 'INDEXING_ALLOWED'),
    robotsTxtState: clampStr(input.robotsTxtState, 80, 'ALLOWED'),
    lastCrawlTime: clampStr(input.lastCrawlTime, 64, ''),
    canonicalUrl: clampStr(input.canonicalUrl, 512, ''),
    priorityTier,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sites', siteId, 'indexingChecks', checkId), docData);
    subscribeSite(siteId);
    return {
      ...docData,
      priorityTier,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveSiteAudit(
  site: SiteSyncPayload,
  input: Omit<StoredSiteAudit, 'auditId' | 'siteId' | 'createdAtIso'>
): Promise<StoredSiteAudit> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to save site audit reports to Firestore.');

  const siteId = await ensureSiteDocument(site);
  const auditId = sanitizeId(`aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 'aud');
  const ownerId = sanitizeId(user.uid, 'usr');
  const priorityTier = (VALID_TIERS.has(input.priorityTier) ? input.priorityTier : 'standard') as 'gov' | 'qa' | 'standard';
  const findings = (Array.isArray(input.findings) ? input.findings : [])
    .slice(0, 12)
    .map((f) => clampStr(f, 180, 'Check verified'))
    .filter(Boolean);
  const path = `sites/${siteId}/siteAudits/${auditId}`;

  const docData = {
    auditId,
    siteId,
    ownerId,
    targetUrl: clampStr(input.targetUrl, 512, 'https://comunelloqatar.com/'),
    httpStatus: clampNum(input.httpStatus, 0, 599),
    score: clampNum(input.score, 0, 100),
    titleTag: clampStr(input.titleTag, 200, ''),
    hasMetaDescription: Boolean(input.hasMetaDescription),
    canonicalUrl: clampStr(input.canonicalUrl, 512, ''),
    robotsAllowed: Boolean(input.robotsAllowed),
    sitemapUrlCount: clampNum(input.sitemapUrlCount, 0, 1e6),
    httpsEnforced: Boolean(input.httpsEnforced),
    priorityTier,
    summary: clampStr(input.summary, 400, ''),
    findings,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sites', siteId, 'siteAudits', auditId), docData);
    subscribeSite(siteId);
    return {
      ...docData,
      priorityTier,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncWorkspace(
  site: SiteSyncPayload,
  quotes: Array<{
    id: string;
    number?: string;
    customerName?: string;
    projectTitle?: string;
    totalQar?: number;
    status?: string;
    priorityTier?: string;
  }> = [],
  auditLogs: Array<{
    id: string;
    category?: string;
    action?: string;
    resource?: string;
    summary?: string;
    outcome?: string;
  }> = []
): Promise<{ siteId: string; syncedQuotes: number; syncedAudits: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to synchronize data to Firestore.');

  const siteId = await ensureSiteDocument(site);
  const ownerId = sanitizeId(user.uid, 'usr');
  let syncedQuotes = 0;
  let syncedAudits = 0;

  for (const q of quotes.slice(0, 10)) {
    const quoteId = sanitizeId(q.id, 'qt');
    const qRef = doc(db, 'sites', siteId, 'quotes', quoteId);
    const qPath = `sites/${siteId}/quotes/${quoteId}`;
    const qStatus = VALID_QUOTE_STATUSES.has(String(q.status)) ? String(q.status) : 'Draft';
    const qTier = VALID_TIERS.has(String(q.priorityTier)) ? String(q.priorityTier) : 'standard';

    try {
      const existing = await getDoc(qRef);
      if (!existing.exists()) {
        await setDoc(qRef, {
          quoteId,
          siteId,
          ownerId,
          number: clampStr(q.number, 48, quoteId),
          customerName: clampStr(q.customerName, 140, 'Qatar Client'),
          projectTitle: clampStr(q.projectTitle, 200, 'Gate Automation Project'),
          totalQar: clampNum(q.totalQar, 0, 1e9),
          status: qStatus,
          priorityTier: qTier,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        syncedQuotes += 1;
      } else if (existing.data().status !== 'Converted') {
        await updateDoc(qRef, {
          status: qStatus,
          totalQar: clampNum(q.totalQar, 0, 1e9),
          projectTitle: clampStr(q.projectTitle, 200, 'Gate Automation Project'),
          priorityTier: qTier,
          updatedAt: serverTimestamp(),
        });
        syncedQuotes += 1;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, qPath);
    }
  }

  for (const al of auditLogs.slice(0, 8)) {
    const logId = sanitizeId(al.id, 'aud');
    const lRef = doc(db, 'sites', siteId, 'auditLogs', logId);
    const lPath = `sites/${siteId}/auditLogs/${logId}`;
    const outcome = al.outcome === 'failed' || al.outcome === 'denied' ? al.outcome : 'success';

    try {
      const existing = await getDoc(lRef);
      if (!existing.exists()) {
        await setDoc(lRef, {
          logId,
          siteId,
          ownerId,
          category: clampStr(al.category, 40, 'settings'),
          action: clampStr(al.action, 120, 'workspace.sync'),
          resource: clampStr(al.resource, 180, `site:${siteId}`),
          summary: clampStr(al.summary, 500, 'Workspace audit event'),
          outcome,
          createdAt: serverTimestamp(),
        });
        syncedAudits += 1;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, lPath);
    }
  }

  subscribeSite(siteId);
  const cache = getOrCreateCache(siteId);
  cache.lastSyncedAt = new Date().toISOString();
  emitDbEvent();
  return { siteId, syncedQuotes, syncedAudits };
}

onAuthStateChanged(auth, (user) => {
  authReady = true;
  currentUser = user;
  if (!user) {
    clearSubscriptions();
    emitDbEvent();
    return;
  }
  void (async () => {
    await testConnection();
    await upsertUserProfile(user);
    if (activeSubscribedSiteId) {
      subscribeSite(activeSubscribedSiteId);
    }
    emitDbEvent();
  })();
});

// Initial connectivity check on boot
void testConnection();

const dbBridge = {
  isReady: () => authReady,
  isConnected: () => Boolean(currentUser),
  isReachable: () => dbReachable,
  getDatabaseId: () => firebaseConfig.firestoreDatabaseId || '',
  getProjectId: () => firebaseConfig.projectId || '',
  getLastError: () => lastDbError,
  getUser: () =>
    currentUser
      ? {
          uid: currentUser.uid,
          email: currentUser.email || '',
          displayName: currentUser.displayName || '',
          emailVerified: currentUser.emailVerified,
        }
      : null,
  testConnection,
  ensureSiteDocument,
  subscribeSite,
  getSiteData: (siteId: string): SiteDbTelemetry => getOrCreateCache(sanitizeId(siteId, 'org_alpha')),
  syncWorkspace,
  saveAnalyticsSnapshot,
  saveIndexingCheck,
  saveSiteAudit,
};

declare global {
  interface Window {
    ComunelloDB: typeof dbBridge;
  }
}

window.ComunelloDB = dbBridge;
export default dbBridge;
