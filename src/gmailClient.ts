import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from './firebaseApp';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.modify'];
export const SEARCH_CONSOLE_SCOPES = ['https://www.googleapis.com/auth/webmasters.readonly'];

const provider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

const searchConsoleProvider = new GoogleAuthProvider();
for (const scope of SEARCH_CONSOLE_SCOPES) {
  searchConsoleProvider.addScope(scope);
}
searchConsoleProvider.setCustomParameters({ prompt: 'consent select_account' });

// Strict in-memory token cache — never stored in localStorage or sessionStorage
let cachedAccessToken: string | null = null;
let cachedSearchConsoleToken: string | null = null;
let currentUser: User | null = null;
let isSigningIn = false;
let authReady = false;
let lastAuthError: string | null = null;

export interface GmailLabelSummary {
  id: string;
  name: string;
  type?: string;
  messagesTotal?: number;
  messagesUnread?: number;
  threadsTotal?: number;
  threadsUnread?: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  internalDate: string;
  unread: boolean;
  starred: boolean;
}

export interface GmailAttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
  isInline?: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  replyTo: string;
  cc: string;
  messageIdHeader: string;
  referencesHeader: string;
  bodyText: string;
  safeHtml: string;
  hasHtml: boolean;
  links: string[];
  attachments: GmailAttachmentMeta[];
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  historyId: string;
}

function emitAuthChange(): void {
  window.dispatchEvent(
    new CustomEvent('comunello:gmail-auth', {
      detail: {
        connected: Boolean(currentUser && cachedAccessToken),
        searchConsoleConnected: Boolean(currentUser && cachedSearchConsoleToken),
        needsAuth: !cachedAccessToken,
        user: currentUser
          ? {
              email: currentUser.email || '',
              displayName: currentUser.displayName || '',
              photoURL: currentUser.photoURL || '',
            }
          : null,
        error: lastAuthError,
      },
    })
  );
}

onAuthStateChanged(auth, (user) => {
  authReady = true;
  currentUser = user;
  if (!user && !isSigningIn) {
    cachedAccessToken = null;
    cachedSearchConsoleToken = null;
  } else if (user && !cachedAccessToken && !isSigningIn) {
    cachedAccessToken = null;
  }
  emitAuthChange();
});

export function formatFriendlyGmailError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || 'Gmail connection error.');
  const lower = msg.toLowerCase();
  if (lower.includes('popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing authorization.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Browser blocked the Google sign-in popup. Allow popups for this preview window and retry.';
  }
  if (
    lower.includes('access_denied') ||
    lower.includes('access_blocked') ||
    lower.includes('insufficient') ||
    lower.includes('gmail api has not been used') ||
    lower.includes('has not been used in project') ||
    lower.includes('disabled')
  ) {
    return `${msg} — Verify Gmail API is enabled and your Google account is authorized on the OAuth consent screen for project gen-lang-client-0760684315.`;
  }
  return msg;
}

export async function signInWithGoogle(): Promise<{
  email: string;
  displayName: string;
  photoURL: string;
}> {
  isSigningIn = true;
  lastAuthError = null;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in succeeded, but no Gmail access token was returned.');
    }
    cachedAccessToken = credential.accessToken;
    currentUser = result.user;
    emitAuthChange();
    return {
      email: result.user.email || '',
      displayName: result.user.displayName || '',
      photoURL: result.user.photoURL || '',
    };
  } catch (err) {
    lastAuthError = formatFriendlyGmailError(err);
    emitAuthChange();
    throw new Error(lastAuthError);
  } finally {
    isSigningIn = false;
  }
}

export async function connectSearchConsole(): Promise<{
  email: string;
  displayName: string;
  photoURL: string;
}> {
  isSigningIn = true;
  lastAuthError = null;
  try {
    const result = await signInWithPopup(auth, searchConsoleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in succeeded, but no Search Console access token was returned.');
    }
    cachedSearchConsoleToken = credential.accessToken;
    currentUser = result.user;
    emitAuthChange();
    return {
      email: result.user.email || '',
      displayName: result.user.displayName || '',
      photoURL: result.user.photoURL || '',
    };
  } catch (err) {
    lastAuthError = formatFriendlyGmailError(err);
    emitAuthChange();
    throw new Error(lastAuthError);
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogle(): Promise<void> {
  cachedAccessToken = null;
  cachedSearchConsoleToken = null;
  lastAuthError = null;
  await signOut(auth);
  currentUser = null;
  emitAuthChange();
}

async function searchConsoleRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!cachedSearchConsoleToken) {
    emitAuthChange();
    throw new Error('Connect Google Search Console to query Search Analytics and URL Inspection.');
  }
  const res = await fetch(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${cachedSearchConsoleToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string'
        ? payload.error
        : `Search Console API returned HTTP ${res.status}.`;
    if (res.status === 401) {
      cachedSearchConsoleToken = null;
      emitAuthChange();
    }
    throw new Error(errMsg);
  }
  return payload as T;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!cachedAccessToken) {
    emitAuthChange();
    throw new Error('Sign in with Google to authorize Gmail access.');
  }

  const res = await fetch(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${cachedAccessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string'
        ? payload.error
        : `Gmail backend returned HTTP ${res.status}.`;
    if (res.status === 401) {
      cachedAccessToken = null;
      lastAuthError = 'Your Google session token expired. Please sign in again.';
      emitAuthChange();
    } else {
      lastAuthError = formatFriendlyGmailError(errMsg);
    }
    throw new Error(formatFriendlyGmailError(errMsg));
  }

  lastAuthError = null;
  return payload as T;
}

const gmailBridge = {
  isReady: () => authReady,
  isConnected: () => Boolean(currentUser && cachedAccessToken),
  isSignedInFirebase: () => Boolean(currentUser),
  isSearchConsoleConnected: () => Boolean(currentUser && cachedSearchConsoleToken),
  needsAuth: () => !cachedAccessToken,
  getLastError: () => lastAuthError,
  clearError: () => {
    lastAuthError = null;
  },
  getUser: () =>
    currentUser
      ? {
          email: currentUser.email || '',
          displayName: currentUser.displayName || '',
          photoURL: currentUser.photoURL || '',
        }
      : null,
  signIn: signInWithGoogle,
  connectSearchConsole,
  signOut: disconnectGoogle,
  checkHealth: async (): Promise<{ ok: boolean; service: string }> => {
    const r = await fetch('/api/health');
    if (!r.ok) throw new Error('Backend health check failed');
    return r.json();
  },
  listSearchConsoleSites: () =>
    searchConsoleRequest<{ siteEntry?: Array<{ siteUrl: string; permissionLevel: string }> }>('/api/search-console/sites'),
  querySearchConsoleAnalytics: (payload: { siteUrl: string; startDate: string; endDate: string; rowLimit?: number }) =>
    searchConsoleRequest<{
      rows?: Array<{ keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }>;
      totals?: { clicks: number; impressions: number; ctrPct: number; avgPosition: number };
    }>('/api/search-console/query', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  inspectSearchConsoleUrl: (payload: { siteUrl: string; inspectionUrl: string }) =>
    searchConsoleRequest<{
      inspectionResult?: {
        indexStatusResult?: {
          verdict?: string;
          coverageState?: string;
          indexingState?: string;
          robotsTxtState?: string;
          lastCrawlTime?: string;
          googleCanonical?: string;
          userCanonical?: string;
        };
      };
    }>('/api/search-console/inspect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getProfile: () => apiRequest<GmailProfile>('/api/gmail/profile'),
  listLabels: () => apiRequest<{ labels: GmailLabelSummary[] }>('/api/gmail/labels'),
  listMessages: (opts?: { q?: string; labelId?: string; maxResults?: number; pageToken?: string }) => {
    const params = new URLSearchParams();
    if (opts?.q) params.set('q', opts.q);
    if (opts?.labelId) params.set('labelId', opts.labelId);
    if (opts?.maxResults) params.set('maxResults', String(opts.maxResults));
    if (opts?.pageToken) params.set('pageToken', opts.pageToken);
    const qs = params.toString();
    return apiRequest<{
      messages: GmailMessageSummary[];
      nextPageToken: string | null;
      resultSizeEstimate: number;
    }>(`/api/gmail/messages${qs ? '?' + qs : ''}`);
  },
  getMessage: (id: string) => apiRequest<GmailMessageDetail>(`/api/gmail/messages/${encodeURIComponent(id)}`),
  fetchAttachmentBlob: async (
    messageId: string,
    attachment: { attachmentId: string; filename: string; mimeType: string },
    inline = false
  ): Promise<{ blob: Blob; contentType: string }> => {
    if (!cachedAccessToken) {
      emitAuthChange();
      throw new Error('Sign in with Google to authorize Gmail access.');
    }
    const qs = new URLSearchParams({
      filename: attachment.filename || 'attachment.bin',
      mimeType: attachment.mimeType || 'application/octet-stream',
    });
    if (inline) qs.set('inline', '1');
    const res = await fetch(
      `/api/gmail/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachment.attachmentId)}?${qs.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${cachedAccessToken}`,
        },
      }
    );
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const errMsg =
        typeof errJson?.error === 'string'
          ? errJson.error
          : `Unable to fetch attachment (HTTP ${res.status}).`;
      if (res.status === 401) {
        cachedAccessToken = null;
        lastAuthError = 'Your Google session token expired. Please sign in again.';
        emitAuthChange();
      }
      throw new Error(formatFriendlyGmailError(errMsg));
    }
    const blob = await res.blob();
    return {
      blob,
      contentType: res.headers.get('content-type') || attachment.mimeType || 'application/octet-stream',
    };
  },
  modifyLabels: (id: string, addLabelIds: string[], removeLabelIds: string[]) =>
    apiRequest<{ id: string; labelIds?: string[] }>(`/api/gmail/messages/${encodeURIComponent(id)}/modify`, {
      method: 'POST',
      body: JSON.stringify({ addLabelIds, removeLabelIds }),
    }),
  trashMessage: (id: string) =>
    apiRequest<{ id: string; labelIds?: string[] }>(`/api/gmail/messages/${encodeURIComponent(id)}/trash`, {
      method: 'POST',
    }),
  sendMessage: (payload: {
    to: string;
    cc?: string;
    subject: string;
    body: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
    attachments?: Array<{ filename: string; mimeType: string; contentBase64: string }>;
    forwardAttachments?: {
      sourceMessageId: string;
      items: Array<{ attachmentId: string; filename: string; mimeType: string }>;
    };
  }) =>
    apiRequest<{ id: string; threadId?: string; labelIds?: string[] }>('/api/gmail/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

declare global {
  interface Window {
    ComunelloGmail: typeof gmailBridge;
  }
}

window.ComunelloGmail = gmailBridge;
export default gmailBridge;
