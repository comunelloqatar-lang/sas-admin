import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { lookup } from 'node:dns/promises';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;
const SAFE_ATTACHMENT_ID_RE = /^[a-zA-Z0-9_-]{4,1024}$/;
const SAFE_INLINE_TOKEN_RE = /^inline-(\d{1,3})$/;
const SAFE_LABEL_RE = /^[a-zA-Z0-9_ /-]{1,64}$/;
const SAFE_PAGE_TOKEN_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const BEARER_RE = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/;
const SAFE_INLINE_PREVIEW_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
]);

interface GmailRequest extends Request {
  gmailToken?: string;
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPart {
  mimeType?: string;
  filename?: string;
  body?: {
    data?: string;
    size?: number;
    attachmentId?: string;
  };
  headers?: GmailHeader[];
  parts?: GmailPart[];
}

interface GmailMessageRaw {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

interface ExtractedAttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
  isInline: boolean;
}

function decodeBase64Url(data?: string): string {
  return decodeBase64UrlBuffer(data).toString('utf8');
}

function decodeBase64UrlBuffer(data?: string): Buffer {
  if (!data) return Buffer.alloc(0);
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad === 0 ? normalized : normalized + '='.repeat(4 - pad);
  return Buffer.from(padded, 'base64');
}

function encodeBase64Url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function wrapBase6476(b64: string): string {
  return b64.replace(/(.{1,76})/g, '$1\r\n').replace(/\r\n$/, '');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function htmlToSafePlainText(html: string): string {
  const withoutScripts = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<(td|th)\b[^>]*>/gi, '  ')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutScripts)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeEmailHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
    .replace(/<(iframe|object|embed|form|base|meta|link|svg|math)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|form|base|meta|link|input|button|textarea|select)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|action|formaction|xlink:href)\s*=\s*(['"]?)\s*(?:javascript|vbscript):[^'">\s]*\2/gi, ' $1="#"')
    .replace(/\s(href|src)\s*=\s*(['"]?)\s*data:(?!image\/(?:png|jpeg|gif|webp);base64,)[^'">\s]*\2/gi, ' $1="#"')
    .slice(0, 180000)
    .trim();
}

function extractSafeUrls(text: string): string[] {
  const found = new Set<string>();
  const matches = text.match(/https?:\/\/[^\s<>"')\]}]+/gi) || [];
  for (const raw of matches) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        found.add(parsed.toString());
        if (found.size >= 15) break;
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return Array.from(found);
}

function sanitizeAttachmentFilename(raw: string | undefined, fallback = 'attachment.bin'): string {
  const cleaned = String(raw || '')
    .replace(/[\r\n\u0000-\u001F\u007F"\\/:*?<>|]+/g, '_')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}

function getHeader(headers: GmailHeader[] | undefined, target: string): string {
  if (!headers) return '';
  const lower = target.toLowerCase();
  const match = headers.find((h) => (h.name || '').toLowerCase() === lower);
  return match?.value || '';
}

function extractMimeContent(part: GmailPart | undefined): {
  plainText: string;
  safeHtml: string;
  hasHtml: boolean;
  attachments: ExtractedAttachmentMeta[];
  inlineParts: Array<{ filename: string; mimeType: string; data: string }>;
} {
  const plainChunks: string[] = [];
  const htmlChunks: string[] = [];
  const attachments: ExtractedAttachmentMeta[] = [];
  const inlineParts: Array<{ filename: string; mimeType: string; data: string }> = [];

  function walk(node: GmailPart | undefined): void {
    if (!node) return;
    const mime = (node.mimeType || '').toLowerCase();
    const rawFilename = (node.filename || '').trim();
    const disp = getHeader(node.headers, 'Content-Disposition').toLowerCase();
    const contentId = getHeader(node.headers, 'Content-ID');
    const isAttachmentNode =
      Boolean(rawFilename) ||
      disp.includes('attachment') ||
      (Boolean(node.body?.attachmentId) && !mime.startsWith('text/'));

    if (isAttachmentNode) {
      const safeName = sanitizeAttachmentFilename(
        rawFilename,
        mime.startsWith('image/') ? `inline-${attachments.length + 1}.${mime.split('/')[1] || 'png'}` : `attachment-${attachments.length + 1}.bin`
      );
      let resolvedId = node.body?.attachmentId || '';
      if (!resolvedId && node.body?.data) {
        const inlineIdx = inlineParts.length;
        inlineParts.push({
          filename: safeName,
          mimeType: node.mimeType || 'application/octet-stream',
          data: node.body.data,
        });
        resolvedId = `inline-${inlineIdx}`;
      }
      if (resolvedId) {
        attachments.push({
          attachmentId: resolvedId,
          filename: safeName,
          mimeType: node.mimeType || 'application/octet-stream',
          size: Number(node.body?.size || (node.body?.data ? Math.round((node.body.data.length * 3) / 4) : 0)),
          isInline: disp.includes('inline') || Boolean(contentId),
        });
      }
    } else if (mime === 'text/plain' && node.body?.data) {
      const decoded = decodeBase64Url(node.body.data).trim();
      if (decoded) plainChunks.push(decoded);
    } else if (mime === 'text/html' && node.body?.data) {
      const decodedHtml = decodeBase64Url(node.body.data).trim();
      if (decodedHtml) htmlChunks.push(decodedHtml);
    }

    if (Array.isArray(node.parts)) {
      for (const child of node.parts) {
        walk(child);
      }
    }
  }

  walk(part);

  const combinedHtml = htmlChunks.join('\n');
  const safeHtml = combinedHtml ? sanitizeEmailHtml(combinedHtml) : '';
  const combinedPlain = plainChunks.join('\n\n').trim();
  const plainText = combinedPlain || (combinedHtml ? htmlToSafePlainText(combinedHtml) : '');

  return {
    plainText,
    safeHtml,
    hasHtml: Boolean(safeHtml),
    attachments,
    inlineParts,
  };
}

function stripHeaderCrLf(value: string): string {
  return value.replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ').trim();
}

function isValidEmailList(raw: string): boolean {
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 10) return false;
  const simpleEmailRe = /^([^<>@\s]+@[^<>@\s]+\.[^<>@\s]+|[^<>]+<\s*[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+\s*>)$/;
  return parts.every((p) => simpleEmailRe.test(p));
}

function requireBearerToken(req: GmailRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const match = BEARER_RE.exec(header);
  if (!match || match[1].length < 20 || match[1].length > 4096) {
    res.status(401).json({
      error: 'Authentication required. Sign in with Google to provide an active Gmail access token.',
      code: 'MISSING_BEARER_TOKEN',
    });
    return;
  }
  req.gmailToken = match[1];
  next();
}

async function gmailFetchJson<T>(
  endpointPath: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<{ status: number; ok: boolean; data: T | { error?: { message?: string; status?: string } } }> {
  const upstream = await fetch(`${GMAIL_API_BASE}${endpointPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  const text = await upstream.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: { message: text || upstream.statusText } };
  }

  return {
    status: upstream.status,
    ok: upstream.ok,
    data: parsed as T,
  };
}

function sendUpstreamError(res: Response, status: number, payload: unknown): void {
  const errObj = (payload as { error?: { message?: string; status?: string } })?.error;
  res.status(status >= 400 ? status : 502).json({
    error: errObj?.message || 'Gmail API request failed.',
    upstreamStatus: errObj?.status || String(status),
  });
}

interface QuoteCatalogInput {
  sku: string;
  name: string;
  category: string;
  priceQar: number;
  qty: number;
  location: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isPrivateOrReservedIp(ipRaw: string): boolean {
  let ip = String(ipRaw || '').trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const ipVer = isIP(ip);
  if (ipVer === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ipVer === 6) {
    const bare = ip.split('%')[0];
    if (bare === '::' || bare === '::1') return true;
    if (bare.startsWith('fc') || bare.startsWith('fd')) return true;
    if (bare.startsWith('fe8') || bare.startsWith('fe9') || bare.startsWith('fea') || bare.startsWith('feb')) return true;
    if (bare.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function validatePublicTargetUrl(rawInput: string): Promise<URL> {
  let trimmed = String(rawInput || '').trim().slice(0, 512);
  if (!trimmed) {
    throw new Error('Enter a website URL to audit.');
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:[/?#].*)?$/.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    } else {
      throw new Error('URL must begin with https:// or http://.');
    }
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Malformed target URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only public http:// and https:// URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  parsed.hash = '';
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    throw new Error('Local and internal hostnames cannot be audited.');
  }
  if (isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Blocked target: private, loopback, or link-local IP addresses are not allowed.');
    }
    return parsed;
  }
  const resolved = await lookup(host, { all: true });
  if (!resolved || resolved.length === 0) {
    throw new Error(`DNS resolution failed for ${host}.`);
  }
  for (const rec of resolved) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Blocked target: ${host} resolved to a non-public IP address.`);
    }
  }
  return parsed;
}

async function safePublicFetch(initialUrl: URL, timeoutMs = 8000): Promise<{ response: globalThis.Response; finalUrl: URL }> {
  let currentUrl = await validatePublicTargetUrl(initialUrl.toString());
  for (let hop = 0; hop < 4; hop++) {
    const resp = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'ComunelloQatarSiteAuditor/1.0 (+https://comunelloqatar.com)',
        Accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) {
        return { response: resp, finalUrl: currentUrl };
      }
      const nextUrl = new URL(location, currentUrl);
      currentUrl = await validatePublicTargetUrl(nextUrl.toString());
      continue;
    }
    return { response: resp, finalUrl: currentUrl };
  }
  throw new Error('Too many HTTP redirects while auditing target URL.');
}

function extractTagAttr(tagHtml: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(tagHtml);
  return m ? decodeHtmlEntities((m[1] ?? m[2] ?? m[3] ?? '').trim()) : '';
}

function parseMetaContent(html: string, attrKey: 'name' | 'property', attrVal: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const target = attrVal.toLowerCase();
  for (const tag of tags) {
    if (extractTagAttr(tag, attrKey).toLowerCase() === target) {
      return extractTagAttr(tag, 'content');
    }
  }
  return '';
}

function parseCanonicalHref(html: string): string {
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const rel = extractTagAttr(tag, 'rel').toLowerCase().split(/\s+/);
    if (rel.includes('canonical')) {
      return extractTagAttr(tag, 'href');
    }
  }
  return '';
}

function detectDomainPriorityTier(hostname: string): 'gov' | 'qa' | 'standard' {
  const lower = String(hostname || '').toLowerCase();
  if (/\.gov\.qa$|\.gov(?:\.[a-z]{2})?$/.test(lower)) return 'gov';
  if (/\.qa$/.test(lower)) return 'qa';
  return 'standard';
}

function isValidSearchConsoleSiteUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (s.length < 4 || s.length > 256) return false;
  return /^(https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/.*|sc-domain:[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/.test(s);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'comunello-qatar-gmail-backend' });
  });

  app.get('/api/gmail/profile', requireBearerToken, async (req: GmailRequest, res: Response) => {
    try {
      const result = await gmailFetchJson('/profile', req.gmailToken!);
      if (!result.ok) {
        sendUpstreamError(res, result.status, result.data);
        return;
      }
      res.json(result.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Gmail API.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/gmail/labels', requireBearerToken, async (req: GmailRequest, res: Response) => {
    try {
      const listRes = await gmailFetchJson<{ labels?: Array<{ id: string; name: string; type?: string }> }>(
        '/labels',
        req.gmailToken!
      );
      if (!listRes.ok) {
        sendUpstreamError(res, listRes.status, listRes.data);
        return;
      }
      const rawLabels = Array.isArray((listRes.data as { labels?: unknown[] }).labels)
        ? (listRes.data as { labels: Array<{ id: string; name: string; type?: string }> }).labels
        : [];

      const priorityOrder = ['INBOX', 'UNREAD', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFT', 'TRASH'];
      const prioritySet = new Set(priorityOrder);
      const selected = [
        ...priorityOrder
          .map((id) => rawLabels.find((l) => l.id === id))
          .filter((l): l is { id: string; name: string; type?: string } => Boolean(l)),
        ...rawLabels.filter((l) => !prioritySet.has(l.id) && l.type === 'user').slice(0, 8),
      ];

      const detailed = await Promise.allSettled(
        selected.map(async (lbl) => {
          const detail = await gmailFetchJson<Record<string, unknown>>(
            `/labels/${encodeURIComponent(lbl.id)}`,
            req.gmailToken!
          );
          if (!detail.ok) return lbl;
          return {
            id: lbl.id,
            name: String((detail.data as { name?: string }).name || lbl.name),
            type: lbl.type || 'system',
            messagesTotal: Number((detail.data as { messagesTotal?: number }).messagesTotal || 0),
            messagesUnread: Number((detail.data as { messagesUnread?: number }).messagesUnread || 0),
            threadsTotal: Number((detail.data as { threadsTotal?: number }).threadsTotal || 0),
            threadsUnread: Number((detail.data as { threadsUnread?: number }).threadsUnread || 0),
          };
        })
      );

      res.json({
        labels: detailed.map((entry, idx) =>
          entry.status === 'fulfilled' ? entry.value : selected[idx]
        ),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch Gmail labels.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/gmail/messages', requireBearerToken, async (req: GmailRequest, res: Response) => {
    try {
      const params = new URLSearchParams();
      const rawMax = Number(req.query.maxResults || 15);
      const maxResults = Number.isFinite(rawMax) ? Math.min(25, Math.max(1, Math.trunc(rawMax))) : 15;
      params.set('maxResults', String(maxResults));

      const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
      if (rawQ) params.set('q', rawQ);

      const rawLabelId = typeof req.query.labelId === 'string' ? req.query.labelId.trim() : '';
      if (rawLabelId && rawLabelId !== 'ALL') {
        if (!SAFE_LABEL_RE.test(rawLabelId)) {
          res.status(400).json({ error: 'Invalid labelId parameter.' });
          return;
        }
        params.append('labelIds', rawLabelId);
      }

      const rawPageToken = typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '';
      if (rawPageToken) {
        if (!SAFE_PAGE_TOKEN_RE.test(rawPageToken)) {
          res.status(400).json({ error: 'Invalid pageToken parameter.' });
          return;
        }
        params.set('pageToken', rawPageToken);
      }

      const listRes = await gmailFetchJson<{
        messages?: Array<{ id: string; threadId?: string }>;
        nextPageToken?: string;
        resultSizeEstimate?: number;
      }>(`/messages?${params.toString()}`, req.gmailToken!);

      if (!listRes.ok) {
        sendUpstreamError(res, listRes.status, listRes.data);
        return;
      }

      const listBody = listRes.data as {
        messages?: Array<{ id: string; threadId?: string }>;
        nextPageToken?: string;
        resultSizeEstimate?: number;
      };
      const stubs = Array.isArray(listBody.messages) ? listBody.messages.slice(0, maxResults) : [];

      const hydrated = await Promise.allSettled(
        stubs.map(async (stub) => {
          if (!SAFE_ID_RE.test(stub.id)) return null;
          const metaParams = new URLSearchParams({ format: 'metadata' });
          for (const h of ['Subject', 'From', 'To', 'Date']) {
            metaParams.append('metadataHeaders', h);
          }
          const msgRes = await gmailFetchJson<GmailMessageRaw>(
            `/messages/${encodeURIComponent(stub.id)}?${metaParams.toString()}`,
            req.gmailToken!
          );
          if (!msgRes.ok) return null;
          const m = msgRes.data as GmailMessageRaw;
          const headers = m.payload?.headers;
          const labels = Array.isArray(m.labelIds) ? m.labelIds : [];
          return {
            id: m.id,
            threadId: m.threadId || stub.threadId || '',
            labelIds: labels,
            snippet: decodeHtmlEntities(m.snippet || ''),
            subject: getHeader(headers, 'Subject') || '(No subject)',
            from: getHeader(headers, 'From') || 'Unknown sender',
            to: getHeader(headers, 'To') || '',
            date: getHeader(headers, 'Date') || '',
            internalDate: m.internalDate || '',
            unread: labels.includes('UNREAD'),
            starred: labels.includes('STARRED'),
          };
        })
      );

      const messages = hydrated.flatMap((entry) =>
        entry.status === 'fulfilled' && entry.value !== null ? [entry.value] : []
      );

      res.json({
        messages,
        nextPageToken: listBody.nextPageToken || null,
        resultSizeEstimate: Number(listBody.resultSizeEstimate || messages.length),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to list Gmail messages.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/gmail/messages/:id', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid Gmail message identifier.' });
      return;
    }

    try {
      const msgRes = await gmailFetchJson<GmailMessageRaw>(
        `/messages/${encodeURIComponent(id)}?format=full`,
        req.gmailToken!
      );
      if (!msgRes.ok) {
        sendUpstreamError(res, msgRes.status, msgRes.data);
        return;
      }

      const m = msgRes.data as GmailMessageRaw;
      const headers = m.payload?.headers;
      const labels = Array.isArray(m.labelIds) ? m.labelIds : [];
      const extracted = extractMimeContent(m.payload);
      const bodyText = extracted.plainText || decodeHtmlEntities(m.snippet || '');

      res.json({
        id: m.id,
        threadId: m.threadId || '',
        labelIds: labels,
        snippet: decodeHtmlEntities(m.snippet || ''),
        subject: getHeader(headers, 'Subject') || '(No subject)',
        from: getHeader(headers, 'From') || 'Unknown sender',
        replyTo: getHeader(headers, 'Reply-To') || '',
        to: getHeader(headers, 'To') || '',
        cc: getHeader(headers, 'Cc') || '',
        date: getHeader(headers, 'Date') || '',
        messageIdHeader: getHeader(headers, 'Message-ID') || '',
        referencesHeader: getHeader(headers, 'References') || '',
        unread: labels.includes('UNREAD'),
        starred: labels.includes('STARRED'),
        bodyText,
        safeHtml: extracted.safeHtml,
        hasHtml: extracted.hasHtml,
        links: extractSafeUrls(bodyText + '\n' + extracted.safeHtml),
        attachments: extracted.attachments,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch Gmail message.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/gmail/messages/:id/attachments/:attachmentId', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const id = String(req.params.id || '');
    const attachmentId = String(req.params.attachmentId || '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid Gmail message identifier.' });
      return;
    }

    const inlineMatch = SAFE_INLINE_TOKEN_RE.exec(attachmentId);
    if (!inlineMatch && !SAFE_ATTACHMENT_ID_RE.test(attachmentId)) {
      res.status(400).json({ error: 'Invalid Gmail attachment identifier.' });
      return;
    }

    const safeFilename = sanitizeAttachmentFilename(
      typeof req.query.filename === 'string' ? req.query.filename : undefined,
      'attachment.bin'
    );
    const requestedMime = stripHeaderCrLf(
      typeof req.query.mimeType === 'string' ? req.query.mimeType : ''
    ).toLowerCase();
    const wantsInline = req.query.inline === '1';

    try {
      let binaryBuffer: Buffer;
      let resolvedMime = requestedMime || 'application/octet-stream';
      let resolvedName = safeFilename;

      if (inlineMatch) {
        const msgRes = await gmailFetchJson<GmailMessageRaw>(
          `/messages/${encodeURIComponent(id)}?format=full`,
          req.gmailToken!
        );
        if (!msgRes.ok) {
          sendUpstreamError(res, msgRes.status, msgRes.data);
          return;
        }
        const extracted = extractMimeContent((msgRes.data as GmailMessageRaw).payload);
        const idx = Number(inlineMatch[1]);
        const target = extracted.inlineParts[idx];
        if (!target) {
          res.status(404).json({ error: 'Inline attachment part not found.' });
          return;
        }
        binaryBuffer = decodeBase64UrlBuffer(target.data);
        resolvedMime = stripHeaderCrLf(target.mimeType || resolvedMime).toLowerCase();
        resolvedName = sanitizeAttachmentFilename(target.filename, safeFilename);
      } else {
        const attRes = await gmailFetchJson<{ data?: string; size?: number }>(
          `/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
          req.gmailToken!
        );
        if (!attRes.ok) {
          sendUpstreamError(res, attRes.status, attRes.data);
          return;
        }
        binaryBuffer = decodeBase64UrlBuffer((attRes.data as { data?: string }).data);
      }

      const allowInline = wantsInline && SAFE_INLINE_PREVIEW_MIMES.has(resolvedMime);
      const outputMime = SAFE_INLINE_PREVIEW_MIMES.has(resolvedMime)
        ? resolvedMime
        : 'application/octet-stream';

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', outputMime);
      res.setHeader(
        'Content-Disposition',
        `${allowInline ? 'inline' : 'attachment'}; filename="${resolvedName}"`
      );
      res.send(binaryBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to download Gmail attachment.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/gmail/messages/:id/modify', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid Gmail message identifier.' });
      return;
    }

    const addLabelIds = Array.isArray(req.body?.addLabelIds)
      ? req.body.addLabelIds.filter((x: unknown): x is string => typeof x === 'string' && SAFE_LABEL_RE.test(x)).slice(0, 10)
      : [];
    const removeLabelIds = Array.isArray(req.body?.removeLabelIds)
      ? req.body.removeLabelIds.filter((x: unknown): x is string => typeof x === 'string' && SAFE_LABEL_RE.test(x)).slice(0, 10)
      : [];

    if (addLabelIds.length === 0 && removeLabelIds.length === 0) {
      res.status(400).json({ error: 'Provide at least one valid label to add or remove.' });
      return;
    }

    try {
      const modRes = await gmailFetchJson<{ id: string; labelIds?: string[] }>(
        `/messages/${encodeURIComponent(id)}/modify`,
        req.gmailToken!,
        {
          method: 'POST',
          body: JSON.stringify({ addLabelIds, removeLabelIds }),
        }
      );
      if (!modRes.ok) {
        sendUpstreamError(res, modRes.status, modRes.data);
        return;
      }
      res.json(modRes.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update Gmail message labels.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/gmail/messages/:id/trash', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid Gmail message identifier.' });
      return;
    }

    try {
      const trashRes = await gmailFetchJson<{ id: string; labelIds?: string[] }>(
        `/messages/${encodeURIComponent(id)}/trash`,
        req.gmailToken!,
        { method: 'POST' }
      );
      if (!trashRes.ok) {
        sendUpstreamError(res, trashRes.status, trashRes.data);
        return;
      }
      res.json(trashRes.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to move Gmail message to trash.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/gmail/send', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const to = stripHeaderCrLf(String(req.body?.to || ''));
    const cc = stripHeaderCrLf(String(req.body?.cc || ''));
    const subject = stripHeaderCrLf(String(req.body?.subject || '')).slice(0, 250);
    const body = String(req.body?.body || '').slice(0, 80000);
    const threadId = typeof req.body?.threadId === 'string' && SAFE_ID_RE.test(req.body.threadId)
      ? req.body.threadId
      : undefined;
    const inReplyTo = stripHeaderCrLf(String(req.body?.inReplyTo || '')).slice(0, 250);
    const references = stripHeaderCrLf(String(req.body?.references || '')).slice(0, 500);

    if (!isValidEmailList(to)) {
      res.status(400).json({ error: 'Enter a valid recipient email address.' });
      return;
    }
    if (cc && !isValidEmailList(cc)) {
      res.status(400).json({ error: 'Enter valid Cc email address(es) separated by commas.' });
      return;
    }
    if (!subject) {
      res.status(400).json({ error: 'Email subject cannot be empty.' });
      return;
    }
    if (!body.trim()) {
      res.status(400).json({ error: 'Email message body cannot be empty.' });
      return;
    }

    const mimeParts: Array<{ filename: string; mimeType: string; base64: string }> = [];
    let totalBytes = 0;

    // 1. New local file uploads from the composer
    const uploadedAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 8) : [];
    for (const item of uploadedAttachments) {
      if (!item || typeof item !== 'object') continue;
      const filename = sanitizeAttachmentFilename(String((item as { filename?: unknown }).filename || ''), 'file.bin');
      const mimeType = stripHeaderCrLf(String((item as { mimeType?: unknown }).mimeType || 'application/octet-stream')).slice(0, 120) || 'application/octet-stream';
      const rawB64 = String((item as { contentBase64?: unknown }).contentBase64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
      if (!rawB64) continue;
      const decodedSize = Math.floor((rawB64.length * 3) / 4);
      totalBytes += decodedSize;
      if (totalBytes > 7 * 1024 * 1024) {
        res.status(400).json({ error: 'Total attachment size exceeds the 7 MB limit per email.' });
        return;
      }
      mimeParts.push({ filename, mimeType, base64: rawB64 });
    }

    // 2. Forwarded attachments fetched directly from Gmail by the backend
    const fwdSpec = req.body?.forwardAttachments;
    if (
      fwdSpec &&
      typeof fwdSpec === 'object' &&
      typeof (fwdSpec as { sourceMessageId?: unknown }).sourceMessageId === 'string' &&
      SAFE_ID_RE.test((fwdSpec as { sourceMessageId: string }).sourceMessageId) &&
      Array.isArray((fwdSpec as { items?: unknown }).items)
    ) {
      const sourceMsgId = (fwdSpec as { sourceMessageId: string }).sourceMessageId;
      const requestedItems = (fwdSpec as { items: unknown[] }).items.slice(0, 8);
      let inlineCache: Array<{ filename: string; mimeType: string; data: string }> | null = null;

      for (const rawItem of requestedItems) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const attId = String((rawItem as { attachmentId?: unknown }).attachmentId || '');
        const filename = sanitizeAttachmentFilename(String((rawItem as { filename?: unknown }).filename || ''), 'forwarded-file.bin');
        const mimeType = stripHeaderCrLf(String((rawItem as { mimeType?: unknown }).mimeType || 'application/octet-stream')).slice(0, 120) || 'application/octet-stream';

        const inlineMatch = SAFE_INLINE_TOKEN_RE.exec(attId);
        let fileBuf: Buffer | null = null;
        if (inlineMatch) {
          if (!inlineCache) {
            const msgRes = await gmailFetchJson<GmailMessageRaw>(
              `/messages/${encodeURIComponent(sourceMsgId)}?format=full`,
              req.gmailToken!
            );
            if (msgRes.ok) {
              inlineCache = extractMimeContent((msgRes.data as GmailMessageRaw).payload).inlineParts;
            } else {
              inlineCache = [];
            }
          }
          const idx = Number(inlineMatch[1]);
          if (inlineCache[idx]) {
            fileBuf = decodeBase64UrlBuffer(inlineCache[idx].data);
          }
        } else if (SAFE_ATTACHMENT_ID_RE.test(attId)) {
          const attRes = await gmailFetchJson<{ data?: string }>(
            `/messages/${encodeURIComponent(sourceMsgId)}/attachments/${encodeURIComponent(attId)}`,
            req.gmailToken!
          );
          if (attRes.ok && (attRes.data as { data?: string }).data) {
            fileBuf = decodeBase64UrlBuffer((attRes.data as { data?: string }).data);
          }
        }

        if (fileBuf && fileBuf.length > 0) {
          totalBytes += fileBuf.length;
          if (totalBytes > 7 * 1024 * 1024) {
            res.status(400).json({ error: 'Total attachment size exceeds the 7 MB limit per email.' });
            return;
          }
          mimeParts.push({
            filename,
            mimeType,
            base64: fileBuf.toString('base64'),
          });
        }
      }
    }

    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
    const headers = [
      `To: ${to}`,
      ...(cc ? [`Cc: ${cc}`] : []),
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
    ];
    if (inReplyTo) {
      headers.push(`In-Reply-To: ${inReplyTo}`);
      headers.push(`References: ${references ? `${references} ${inReplyTo}` : inReplyTo}`);
    }

    let rfc2822: string;
    if (mimeParts.length === 0) {
      headers.push('Content-Type: text/plain; charset="UTF-8"');
      headers.push('Content-Transfer-Encoding: base64');
      rfc2822 = `${headers.join('\r\n')}\r\n\r\n${wrapBase6476(Buffer.from(body, 'utf8').toString('base64'))}`;
    } else {
      const boundary = `----=_ComunelloQA_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

      const bodySegments: string[] = [
        `--${boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrapBase6476(Buffer.from(body, 'utf8').toString('base64'))}`,
      ];

      for (const att of mimeParts) {
        const safeB64Name = `=?UTF-8?B?${Buffer.from(att.filename, 'utf8').toString('base64')}?=`;
        bodySegments.push(
          `--${boundary}\r\nContent-Type: ${att.mimeType}; name="${safeB64Name}"\r\nContent-Disposition: attachment; filename="${safeB64Name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrapBase6476(att.base64)}`
        );
      }

      bodySegments.push(`--${boundary}--`);
      rfc2822 = `${headers.join('\r\n')}\r\n\r\n${bodySegments.join('\r\n')}`;
    }

    const raw = encodeBase64Url(rfc2822);

    try {
      const sendRes = await gmailFetchJson<{ id: string; threadId?: string; labelIds?: string[] }>(
        '/messages/send',
        req.gmailToken!,
        {
          method: 'POST',
          body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
        }
      );
      if (!sendRes.ok) {
        sendUpstreamError(res, sendRes.status, sendRes.data);
        return;
      }
      res.json(sendRes.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send Gmail message.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/quote-invoice', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings -> Secrets or .env to generate Quotes and Invoices with Gemini AI.',
        code: 'MISSING_GEMINI_API_KEY',
      });
      return;
    }

    const docType = req.body?.docType === 'invoice' ? 'invoice' : 'quote';
    const promptText = String(req.body?.promptText || '').trim().slice(0, 8000);
    if (!promptText) {
      res.status(400).json({ error: 'Describe the gate job, spares, or AMC request to generate a quote or invoice.' });
      return;
    }

    const customerNameHint = String(req.body?.customerName || '').trim().slice(0, 140);
    const customerEmailHint = String(req.body?.customerEmail || '').trim().slice(0, 140);
    const siteLocationHint = String(req.body?.siteLocation || 'Doha, Qatar').trim().slice(0, 140);
    const includeInstallation = req.body?.includeInstallation !== false;
    const includeAmc = Boolean(req.body?.includeAmc);
    const requestedPriority = String(req.body?.priorityTier || '').toLowerCase();
    const combinedSignals = `${customerEmailHint} ${customerNameHint} ${siteLocationHint} ${promptText}`.toLowerCase();
    const detectedPriorityTier: 'gov' | 'qa' | 'standard' =
      requestedPriority === 'gov' || /\.gov\.qa\b|\.gov(?:\.[a-z]{2})?\b/.test(combinedSignals)
        ? 'gov'
        : requestedPriority === 'qa' || /\.qa\b/.test(combinedSignals)
          ? 'qa'
          : 'standard';

    const rawCatalog = Array.isArray(req.body?.inventoryCatalog) ? req.body.inventoryCatalog.slice(0, 60) : [];
    const catalog: QuoteCatalogInput[] = rawCatalog
      .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item: Record<string, unknown>) => ({
        sku: String(item.sku || '').trim().slice(0, 48),
        name: String(item.name || '').trim().slice(0, 140),
        category: String(item.category || '').trim().slice(0, 60),
        priceQar: Math.max(0, Number(item.priceQar) || 0),
        qty: Math.max(0, Math.trunc(Number(item.qty) || 0)),
        location: String(item.location || '').trim().slice(0, 80),
      }))
      .filter((item: QuoteCatalogInput) => Boolean(item.sku && item.name));

    const catalogBySku = new Map<string, QuoteCatalogInput>();
    for (const item of catalog) {
      catalogBySku.set(item.sku.toUpperCase(), item);
    }

    const catalogSummary = catalog
      .map((c) => `- SKU: ${c.sku} | ${c.name} (${c.category}) | Sell: QAR ${c.priceQar} | On-hand: ${c.qty} @ ${c.location}`)
      .join('\n');

    const priorityInstruction =
      detectedPriorityTier === 'gov'
        ? '6. PRIORITY GOVERNMENT ACCOUNT (.GOV / .GOV.QA): Assign 2-hour emergency dispatch SLA, set validityOrDueDays to at least 30 days for government procurement tender compliance, and mention Civil Defense / Ashghal-aligned safety testing & non-transferable site warranty in warrantyTerms/notes.'
        : detectedPriorityTier === 'qa'
          ? '6. PRIORITY QATAR NATIONAL DOMAIN (.QA): Assign 4-hour priority dispatch SLA and Doha local parts fulfillment priority in notes and warrantyTerms.'
          : '6. Standard dispatch SLA (24 hours) applies.';

    const systemInstruction = [
      'You are the Senior Estimation & Billing Engineer for Comunello Qatar (comunelloqatar.com), a medium-scale automatic gates, boom barriers, rising bollards, ANPR, and GSM access-control contractor operating in Doha, Lusail, The Pearl-Qatar, Al Wakrah, and Al Rayyan.',
      'Prepare accurate, structured QAR (Qatari Riyal) commercial Quotes or Tax Invoices grounded in our live Comunello Qatar hardware inventory catalog.',
      'Rules:',
      '1. Match hardware to exact SKU codes and QAR unit sell prices from the provided inventory catalog whenever applicable. Never invent fake Comunello SKUs if an existing SKU fits; use "CUSTOM" or "SERVICE" only for bespoke civil works, trenching, cabling, or annual maintenance labor not in the SKU list.',
      '2. Include necessary safety accessories automatically for gate motor installs (e.g., Dart photocells COM-DART-24, nylon gear rack COM-RACK-NYL for sliding gates, Keep remotes COM-KEEP-4CH, loop detector COM-LOOP-DET for boom barriers) when appropriate.',
      '3. Set installationFeeQar sensibly in QAR (e.g., QAR 850-1650 for villa sliding/swing install, QAR 1450-2400 for boom barrier/ANPR commissioning, or 0 if supply-only or if installation is disabled).',
      '4. If AMC is requested, add an AMC line item (e.g., QAR 950/yr villa or QAR 2800-6400/yr compound).',
      '5. Write crisp, professional emailDraftSubject and emailDraftBody ready to send via comunelloqa@gmail.com.',
      priorityInstruction,
    ].join('\n');

    const userPrompt = [
      `Document Type: ${docType === 'invoice' ? 'TAX INVOICE' : 'CUSTOMER QUOTATION'}`,
      `Domain Priority Tier: ${detectedPriorityTier.toUpperCase()}`,
      `Customer Name Hint: ${customerNameHint || 'Extract from request or infer Qatar client'}`,
      `Customer Email Hint: ${customerEmailHint || 'Extract from request if present, else empty string'}`,
      `Site Location Hint: ${siteLocationHint}`,
      `Include Supply & Installation Labor: ${includeInstallation ? 'YES' : 'NO (supply only)'}`,
      `Include 1-Year Preventive AMC: ${includeAmc ? 'YES' : 'NO'}`,
      '',
      'Live Comunello Qatar Inventory Catalog:',
      catalogSummary || '(No catalog items supplied)',
      '',
      'Customer Requirement / Job Notes / Email Inquiry:',
      promptText,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentType: { type: Type.STRING, description: 'Either "quote" or "invoice"' },
              customerName: { type: Type.STRING },
              customerEmail: { type: Type.STRING },
              siteLocation: { type: Type.STRING },
              projectTitle: { type: Type.STRING },
              summary: { type: Type.STRING },
              lineItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sku: { type: Type.STRING },
                    description: { type: Type.STRING },
                    qty: { type: Type.INTEGER },
                    unitPriceQar: { type: Type.NUMBER },
                  },
                  required: ['sku', 'description', 'qty', 'unitPriceQar'],
                },
              },
              installationFeeQar: { type: Type.NUMBER },
              discountQar: { type: Type.NUMBER },
              warrantyTerms: { type: Type.STRING },
              validityOrDueDays: { type: Type.INTEGER },
              notes: { type: Type.STRING },
              emailDraftSubject: { type: Type.STRING },
              emailDraftBody: { type: Type.STRING },
            },
            required: [
              'documentType',
              'customerName',
              'customerEmail',
              'siteLocation',
              'projectTitle',
              'summary',
              'lineItems',
              'installationFeeQar',
              'discountQar',
              'warrantyTerms',
              'validityOrDueDays',
              'notes',
              'emailDraftSubject',
              'emailDraftBody',
            ],
          },
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again with more job detail.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        documentType?: string;
        customerName?: string;
        customerEmail?: string;
        siteLocation?: string;
        projectTitle?: string;
        summary?: string;
        lineItems?: Array<{ sku?: string; description?: string; qty?: number; unitPriceQar?: number }>;
        installationFeeQar?: number;
        discountQar?: number;
        warrantyTerms?: string;
        validityOrDueDays?: number;
        notes?: string;
        emailDraftSubject?: string;
        emailDraftBody?: string;
      };

      const normalizedItems = (Array.isArray(parsed.lineItems) ? parsed.lineItems : [])
        .slice(0, 25)
        .map((li) => {
          const sku = String(li.sku || 'CUSTOM').trim().slice(0, 48) || 'CUSTOM';
          const stockMatch = catalogBySku.get(sku.toUpperCase());
          const qty = Math.max(1, Math.min(500, Math.round(Number(li.qty) || 1)));
          const unitPriceQar = Math.max(0, Math.round(Number(li.unitPriceQar ?? stockMatch?.priceQar ?? 0)));
          return {
            sku: stockMatch ? stockMatch.sku : sku,
            description: String(li.description || stockMatch?.name || 'Gate Automation Component').trim().slice(0, 200),
            qty,
            unitPriceQar,
            lineTotalQar: qty * unitPriceQar,
            inInventory: Boolean(stockMatch),
            availableQty: stockMatch ? stockMatch.qty : null,
          };
        });

      const subtotalQar = normalizedItems.reduce((sum, item) => sum + item.lineTotalQar, 0);
      const installationFeeQar = includeInstallation
        ? Math.max(0, Math.round(Number(parsed.installationFeeQar) || 0))
        : 0;
      const discountQar = Math.max(0, Math.min(subtotalQar + installationFeeQar, Math.round(Number(parsed.discountQar) || 0)));
      const totalQar = Math.max(0, subtotalQar + installationFeeQar - discountQar);

      res.json({
        model: 'gemini-4-hydrogen',
        documentType: docType,
        priorityTier: detectedPriorityTier,
        customerName: String(parsed.customerName || customerNameHint || 'Qatar Site Client').trim(),
        customerEmail: String(parsed.customerEmail || customerEmailHint || '').trim(),
        siteLocation: String(parsed.siteLocation || siteLocationHint || 'Doha, Qatar').trim(),
        projectTitle: String(parsed.projectTitle || 'Automatic Gate Supply & Commissioning').trim(),
        summary: String(parsed.summary || '').trim(),
        lineItems: normalizedItems,
        installationFeeQar,
        discountQar,
        subtotalQar,
        totalQar,
        warrantyTerms: String(parsed.warrantyTerms || '24 months Comunello Qatar hardware warranty & 12 months workmanship coverage').trim(),
        validityOrDueDays: Math.max(7, Math.min(90, Math.round(Number(parsed.validityOrDueDays) || (detectedPriorityTier === 'gov' ? 30 : docType === 'quote' ? 14 : 15)))),
        notes: String(parsed.notes || '').trim(),
        emailDraftSubject: String(parsed.emailDraftSubject || '').trim(),
        emailDraftBody: String(parsed.emailDraftBody || '').trim(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini AI quote generation failed.';
      const status = (err as { status?: number })?.status;
      res.status(typeof status === 'number' && status >= 400 && status < 600 ? status : 502).json({
        error: msg,
      });
    }
  });

  app.post('/api/site-audit', async (req: Request, res: Response) => {
    const rawTarget = typeof req.body?.targetUrl === 'string' && req.body.targetUrl.trim()
      ? req.body.targetUrl.trim()
      : 'https://comunelloqatar.com/';
    const mode = req.body?.mode === 'sitemap' || req.body?.mode === 'robots' ? req.body.mode : 'full';

    let validatedUrl: URL;
    try {
      validatedUrl = await validatePublicTargetUrl(rawTarget);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid audit target URL.';
      res.status(400).json({ error: msg, code: 'INVALID_AUDIT_TARGET' });
      return;
    }

    const priorityTier = detectDomainPriorityTier(validatedUrl.hostname);
    const origin = validatedUrl.origin;
    const startedAt = Date.now();
    const findings: string[] = [];

    let httpStatus = 0;
    let reachable = false;
    let finalUrl = validatedUrl.toString();
    let latencyMs = 0;
    let titleTag = '';
    let metaDescription = '';
    let hasMetaDescription = false;
    let canonicalUrl = '';
    let metaRobots = '';
    let noIndexFlagged = false;
    let ogTitle = '';
    let h1Count = 0;
    let missingAltCount = 0;
    let httpsEnforced = validatedUrl.protocol === 'https:';
    let securityHeaders = {
      hsts: false,
      xContentTypeOptions: false,
      xFrameOptions: false,
      csp: false,
    };

    try {
      const { response, finalUrl: resolvedFinal } = await safePublicFetch(validatedUrl, 8000);
      latencyMs = Date.now() - startedAt;
      httpStatus = response.status;
      reachable = true;
      finalUrl = resolvedFinal.toString();
      httpsEnforced = resolvedFinal.protocol === 'https:';

      securityHeaders = {
        hsts: Boolean(response.headers.get('strict-transport-security')),
        xContentTypeOptions: Boolean(response.headers.get('x-content-type-options')),
        xFrameOptions: Boolean(response.headers.get('x-frame-options')),
        csp: Boolean(response.headers.get('content-security-policy')),
      };

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        const html = (await response.text()).slice(0, 350000);
        const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
        titleTag = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()).slice(0, 200) : '';
        metaDescription = parseMetaContent(html, 'name', 'description').slice(0, 300);
        hasMetaDescription = metaDescription.length > 0;
        canonicalUrl = parseCanonicalHref(html).slice(0, 512);
        metaRobots = parseMetaContent(html, 'name', 'robots').slice(0, 120);
        noIndexFlagged = /noindex/i.test(metaRobots);
        ogTitle = parseMetaContent(html, 'property', 'og:title').slice(0, 200);
        h1Count = (html.match(/<h1\b/gi) || []).length;
        const imgTags = html.match(/<img\b[^>]*>/gi) || [];
        missingAltCount = imgTags.filter((tag) => !extractTagAttr(tag, 'alt')).length;
      }
    } catch (err) {
      latencyMs = Date.now() - startedAt;
      const msg = err instanceof Error ? err.message : 'Target host unreachable.';
      findings.push(`Live fetch error: ${msg.slice(0, 140)}`);
    }

    let robotsStatus = 0;
    let robotsAllowed = true;
    let sitemapFromRobots = '';
    try {
      const robotsUrl = new URL('/robots.txt', origin);
      const { response: rResp } = await safePublicFetch(robotsUrl, 5000);
      robotsStatus = rResp.status;
      if (rResp.ok) {
        const robotsText = (await rResp.text()).slice(0, 64000);
        const sitemapMatch = /^Sitemap:\s*(\S+)/im.exec(robotsText);
        if (sitemapMatch?.[1]) {
          sitemapFromRobots = sitemapMatch[1].trim().slice(0, 300);
        }
        let inStarBlock = false;
        for (const rawLine of robotsText.split(/\r?\n/)) {
          const line = rawLine.split('#')[0].trim();
          if (!line) continue;
          if (/^User-agent:\s*\*\s*$/i.test(line)) {
            inStarBlock = true;
            continue;
          }
          if (/^User-agent:/i.test(line)) {
            inStarBlock = false;
            continue;
          }
          if (inStarBlock && /^Disallow:\s*\/\s*$/i.test(line)) {
            robotsAllowed = false;
          }
        }
      } else {
        findings.push(`robots.txt returned HTTP ${rResp.status} on ${origin}.`);
      }
    } catch {
      findings.push('robots.txt could not be retrieved within timeout.');
    }

    let sitemapStatus = 0;
    let sitemapUrlCount = 0;
    let inspectedSitemapUrl = `${origin}/sitemap.xml`;
    try {
      const candidateSitemap = sitemapFromRobots
        ? await validatePublicTargetUrl(sitemapFromRobots)
        : new URL('/sitemap.xml', origin);
      inspectedSitemapUrl = candidateSitemap.toString();
      const { response: sResp } = await safePublicFetch(candidateSitemap, 5000);
      sitemapStatus = sResp.status;
      if (sResp.ok) {
        const xml = (await sResp.text()).slice(0, 400000);
        sitemapUrlCount = (xml.match(/<loc\b/gi) || []).length;
        if (sitemapUrlCount === 0) {
          findings.push('Sitemap XML is reachable but contains 0 <loc> URLs.');
        }
      } else {
        findings.push(`sitemap.xml returned HTTP ${sResp.status}.`);
      }
    } catch {
      findings.push('sitemap.xml is unavailable or timed out.');
    }

    let score = 0;
    if (reachable && httpStatus >= 200 && httpStatus < 400) {
      score += 25;
      findings.push(`HTTP ${httpStatus} reachable in ${latencyMs}ms.`);
    } else if (reachable) {
      findings.push(`Target responded with HTTP ${httpStatus}.`);
    }

    if (httpsEnforced) {
      score += 15;
    } else {
      findings.push('HTTPS is not enforced on the final URL.');
    }

    if (titleTag.length >= 15 && titleTag.length <= 75) {
      score += 15;
    } else if (titleTag.length > 0) {
      score += 8;
      findings.push(`Title tag length (${titleTag.length} chars) sits outside the ideal 15–75 char window.`);
    } else if (reachable) {
      findings.push('Missing <title> tag for Search Console snippet generation.');
    }

    if (metaDescription.length >= 40) {
      score += 15;
    } else if (hasMetaDescription) {
      score += 8;
      findings.push('Meta description is short (<40 chars); expand for better CTR.');
    } else if (reachable) {
      findings.push('Missing <meta name="description"> tag.');
    }

    if (canonicalUrl) {
      score += 10;
    } else if (reachable) {
      findings.push('Missing <link rel="canonical"> tag.');
    }

    if (robotsAllowed && !noIndexFlagged) {
      score += 10;
    } else {
      findings.push(!robotsAllowed ? 'robots.txt blocks User-agent: * with Disallow: /.' : 'Meta robots includes noindex.');
    }

    if (sitemapStatus >= 200 && sitemapStatus < 300 && sitemapUrlCount > 0) {
      score += 5;
      findings.push(`Sitemap verified (${sitemapUrlCount} URLs indexed in XML).`);
    }

    if (securityHeaders.hsts || securityHeaders.xContentTypeOptions) {
      score += 5;
    } else if (reachable) {
      findings.push('Add Strict-Transport-Security and X-Content-Type-Options headers.');
    }

    if (reachable && h1Count === 0) {
      findings.push('No <h1> heading detected on audited landing HTML.');
    }
    if (reachable && missingAltCount > 0) {
      findings.push(`${missingAltCount} image tag(s) missing descriptive alt text.`);
    }

    score = Math.max(0, Math.min(100, score));
    const verdict = !reachable
      ? 'UNREACHABLE'
      : !robotsAllowed || noIndexFlagged
        ? 'BLOCKED_OR_NOINDEX'
        : score >= 80
          ? 'INDEXABLE_HEALTHY'
          : 'INDEXABLE_NEEDS_WORK';

    const summary = reachable
      ? `Audit (${mode}) for ${validatedUrl.hostname}: HTTP ${httpStatus}, Score ${score}/100, ${sitemapUrlCount} sitemap URLs, robots ${robotsAllowed ? 'allowed' : 'disallowed'}.`
      : `Host ${validatedUrl.hostname} did not respond during live HTTP probe; check DNS, TLS, or origin uptime.`;

    res.json({
      mode,
      targetUrl: validatedUrl.toString(),
      finalUrl,
      reachable,
      httpStatus,
      latencyMs,
      score,
      verdict,
      priorityTier,
      titleTag,
      hasMetaDescription,
      metaDescription,
      canonicalUrl,
      metaRobots,
      noIndexFlagged,
      ogTitle,
      h1Count,
      missingAltCount,
      httpsEnforced,
      securityHeaders,
      robotsStatus,
      robotsAllowed,
      sitemapUrl: inspectedSitemapUrl,
      sitemapStatus,
      sitemapUrlCount,
      summary: summary.slice(0, 400),
      findings: findings.slice(0, 12),
      auditedAt: new Date().toISOString(),
    });
  });

  app.get('/api/search-console/sites', requireBearerToken, async (req: GmailRequest, res: Response) => {
    try {
      const upstream = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
        headers: {
          Authorization: `Bearer ${req.gmailToken!}`,
        },
        signal: AbortSignal.timeout(10000),
      });
      const payload = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        sendUpstreamError(res, upstream.status, payload);
        return;
      }
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Google Search Console API.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/search-console/query', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const siteUrl = req.body?.siteUrl;
    if (!isValidSearchConsoleSiteUrl(siteUrl)) {
      res.status(400).json({ error: 'Provide a valid Search Console property URL (e.g. https://comunelloqatar.com/ or sc-domain:comunelloqatar.com).' });
      return;
    }
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const today = new Date();
    const endDate = typeof req.body?.endDate === 'string' && dateRe.test(req.body.endDate)
      ? req.body.endDate
      : today.toISOString().slice(0, 10);
    const defaultStart = new Date(today.getTime() - 14 * 86400000).toISOString().slice(0, 10);
    const startDate = typeof req.body?.startDate === 'string' && dateRe.test(req.body.startDate)
      ? req.body.startDate
      : defaultStart;
    const rawLimit = Number(req.body?.rowLimit || 15);
    const rowLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.trunc(rawLimit))) : 15;

    try {
      const upstream = await fetch(
        `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl.trim())}/searchAnalytics/query`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${req.gmailToken!}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            startDate,
            endDate,
            dimensions: ['query', 'page'],
            rowLimit,
          }),
          signal: AbortSignal.timeout(10000),
        }
      );
      const payload = (await upstream.json().catch(() => ({}))) as {
        rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }>;
        error?: { message?: string; status?: string };
      };
      if (!upstream.ok) {
        sendUpstreamError(res, upstream.status, payload);
        return;
      }

      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      const totalClicks = rows.reduce((sum, r) => sum + Number(r.clicks || 0), 0);
      const totalImpressions = rows.reduce((sum, r) => sum + Number(r.impressions || 0), 0);
      const ctrPct = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
      const weightedPos = totalImpressions > 0
        ? rows.reduce((sum, r) => sum + Number(r.position || 0) * Number(r.impressions || 0), 0) / totalImpressions
        : rows.length > 0
          ? rows.reduce((sum, r) => sum + Number(r.position || 0), 0) / rows.length
          : 0;

      res.json({
        siteUrl: siteUrl.trim(),
        startDate,
        endDate,
        rows,
        totals: {
          clicks: totalClicks,
          impressions: totalImpressions,
          ctrPct,
          avgPosition: Number(weightedPos.toFixed(1)),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to query Google Search Console analytics.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/search-console/inspect', requireBearerToken, async (req: GmailRequest, res: Response) => {
    const siteUrl = req.body?.siteUrl;
    const inspectionUrl = req.body?.inspectionUrl;
    if (!isValidSearchConsoleSiteUrl(siteUrl)) {
      res.status(400).json({ error: 'Provide a valid Search Console property URL.' });
      return;
    }
    if (typeof inspectionUrl !== 'string' || !/^https?:\/\/[^\s]{4,500}$/.test(inspectionUrl.trim())) {
      res.status(400).json({ error: 'Provide a valid http(s) URL to inspect.' });
      return;
    }

    try {
      const upstream = await fetch('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${req.gmailToken!}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inspectionUrl: inspectionUrl.trim(),
          siteUrl: siteUrl.trim(),
          languageCode: 'en-US',
        }),
        signal: AbortSignal.timeout(12000),
      });
      const payload = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        sendUpstreamError(res, upstream.status, payload);
        return;
      }
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run Search Console URL Inspection.';
      res.status(502).json({ error: msg });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const useProdStatic = process.env.NODE_ENV === 'production' && existsSync(distDir);

  if (useProdStatic) {
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Comunello Qatar Gmail & Operations server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Express server:', err);
  process.exit(1);
});
