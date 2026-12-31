// GuapWise: lets an AI app in, the way Claude and ChatGPT expect it (OAuth
// 2.1 with PKCE). The app sends the user here, the user signs in and picks a
// budget and a permission, and the app gets tokens for just that.
//
// Apps introduce themselves in one of two ways: by registering here (RFC
// 7591), or with a web address that describes them (client ID metadata).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import type { AiPermission } from '@actual-app/core/shared/guapwise-ai';
import express from 'express';
import type { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { fetch } from 'undici';

import { getAccountDb, getActiveLoginMethod } from '#account-db';
import { checkPassword } from '#accounts/password';
import { assertUrlAllowed, createSsrfDispatcher } from '#util/ssrf';

import { allowPage, messagePage, signInPage } from './page';
import type { AskingApp, BudgetChoice } from './page';
import {
  ACCESS_SECONDS,
  canUseBudget,
  createGrant,
  digest,
  findRegisteredClient,
  refreshGrant,
  registerClient,
  revokeToken,
} from './store';
import type { AiClient } from './store';

const SCOPE = 'budget';
const SCOPES = [SCOPE, 'offline_access'];
const REQUEST_MS = 15 * 60 * 1000;
const CODE_MS = 2 * 60 * 1000;
const MAX_OPEN = 1000;
const COOKIE = 'guapwise_ai';

/** The address the user typed into their AI. */
export function baseUrl(req: Request): string {
  return `${req.protocol}://${req.get('host')}`;
}

export function challenge(req: Request, error?: string): string {
  return [
    `Bearer resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource/mcp"`,
    `scope="${SCOPES.join(' ')}"`,
    ...(error ? [`error="${error}"`] : []),
  ].join(', ');
}

export function resourceMetadata(req: Request) {
  const base = baseUrl(req);
  return {
    resource: `${base}/mcp`,
    resource_name: 'GuapWise',
    authorization_servers: [base],
    scopes_supported: SCOPES,
    bearer_methods_supported: ['header'],
  };
}

export function serverMetadata(req: Request) {
  const base = baseUrl(req);
  return {
    issuer: base,
    authorization_endpoint: `${base}/ai/oauth/authorize`,
    token_endpoint: `${base}/ai/oauth/token`,
    registration_endpoint: `${base}/ai/oauth/register`,
    revocation_endpoint: `${base}/ai/oauth/revoke`,
    scopes_supported: SCOPES,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

function readUrl(value: unknown): URL | null {
  return typeof value === 'string' &&
    value.length <= 2000 &&
    URL.canParse(value)
    ? new URL(value)
    : null;
}

/** https, or an app on the user's own computer. */
function isRedirectUri(value: unknown): value is string {
  const url = readUrl(value);
  return (
    url !== null &&
    !url.hash &&
    !url.username &&
    !url.password &&
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && LOOPBACK.includes(url.hostname)))
  );
}

/** Exactly a registered address; an app on this computer may use any port. */
function allowsRedirect({ redirectUris }: AiClient, wanted: string): boolean {
  if (redirectUris.includes(wanted)) return true;
  const url = readUrl(wanted);
  if (!url || url.protocol !== 'http:' || !LOOPBACK.includes(url.hostname)) {
    return false;
  }
  return redirectUris.some(uri => {
    const known = readUrl(uri);
    if (!known || known.hostname !== url.hostname) return false;
    known.port = url.port;
    return known.href === url.href;
  });
}

function cleanName(value: unknown): string {
  const name =
    typeof value === 'string'
      ? value
          .replace(/[\p{C}\s]+/gu, ' ')
          .trim()
          .slice(0, 60)
      : '';
  return name || 'An app';
}

const KNOWN_APPS = new Map([
  ['claude.ai', 'Claude'],
  ['claude.com', 'Claude'],
  ['chatgpt.com', 'ChatGPT'],
]);

/** Goes by where the answer is sent, never by what the app claims to be. */
function describeApp(client: AiClient, redirectUri: string): AskingApp {
  const { hostname, protocol } = new URL(redirectUri);
  if (protocol === 'http:') {
    return { name: client.name, host: 'this computer', isKnown: false };
  }
  const known = KNOWN_APPS.get(hostname);
  return {
    name: known ?? client.name,
    host: hostname,
    isKnown: known !== undefined,
  };
}

// Apps that introduce themselves with a web address (Claude Code, ChatGPT)
const MAX_DOCUMENT_BYTES = 64 * 1024;
const DOCUMENT_MS = 60 * 60 * 1000;
const documents = new Map<string, { at: number; client: AiClient }>();
const dispatcher = createSsrfDispatcher({});

async function readLimited(response: Awaited<ReturnType<typeof fetch>>) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_DOCUMENT_BYTES) throw new Error('Too big');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchClient(id: string): Promise<AiClient | null> {
  const known = documents.get(id);
  if (known && known.at > Date.now() - DOCUMENT_MS) return known.client;
  const url = readUrl(id);
  if (!url || url.protocol !== 'https:' || url.pathname === '/' || url.hash) {
    return null;
  }
  try {
    await assertUrlAllowed(id);
    const response = await fetch(id, {
      dispatcher,
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const document: unknown = JSON.parse(await readLimited(response));
    if (typeof document !== 'object' || document === null) return null;
    const uris: unknown = Reflect.get(document, 'redirect_uris');
    if (
      Reflect.get(document, 'client_id') !== id ||
      !Array.isArray(uris) ||
      uris.length === 0
    ) {
      return null;
    }
    const client = {
      id,
      name: cleanName(Reflect.get(document, 'client_name')),
      redirectUris: uris.filter(isRedirectUri),
    };
    if (documents.size >= 200) documents.clear();
    documents.set(id, { at: Date.now(), client });
    return client;
  } catch {
    return null;
  }
}

async function findClient(id: unknown): Promise<AiClient | null> {
  if (typeof id !== 'string' || id.length > 2000) return null;
  return id.startsWith('https://') ? fetchClient(id) : findRegisteredClient(id);
}

/** An app waiting for the user's answer. Lost on a restart, which is fine. */
type OpenRequest = {
  expiresAt: number;
  /** The browser that opened the page: only it may answer. */
  browser: string;
  app: AskingApp;
  clientId: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  /** Set once the password was right. */
  signedIn: SignedIn | null;
};
/** Only good for as long as the password stays what it was. */
type SignedIn = { userId: string; passwordMark: string };
type Code = {
  expiresAt: number;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  passwordMark: string;
  grant: Parameters<typeof createGrant>[0];
};

const requests = new Map<string, OpenRequest>();
const codes = new Map<string, Code>();

function keep<T extends { expiresAt: number }>(map: Map<string, T>, value: T) {
  for (const [key, { expiresAt }] of map) {
    if (expiresAt < Date.now() || map.size >= MAX_OPEN) map.delete(key);
  }
  const id = randomBytes(32).toString('base64url');
  map.set(digest(id), value);
  return id;
}

function look<T extends { expiresAt: number }>(
  map: Map<string, T>,
  id: unknown,
): T | null {
  const value = typeof id === 'string' ? map.get(digest(id)) : undefined;
  return value && value.expiresAt >= Date.now() ? value : null;
}

function sendPage(
  res: Response,
  html: string,
  { status = 200, redirectUri }: { status?: number; redirectUri?: string } = {},
) {
  // The browser checks form-action on the way back to the app too
  const back = redirectUri ? ` ${new URL(redirectUri).origin}` : '';
  res.status(status).set({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'${back}; frame-ancestors 'none'; base-uri 'none'`,
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  res.send(html);
}

function sendBack(
  req: Request,
  res: Response,
  { redirectUri, state }: Pick<OpenRequest, 'redirectUri' | 'state'>,
  answer: Record<string, string>,
) {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries({
    ...answer,
    ...(state === null ? {} : { state }),
    iss: baseUrl(req),
  })) {
    url.searchParams.set(key, value);
  }
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.redirect(303, url.href);
}

function readCookie(req: Request): string | null {
  for (const part of (req.get('cookie') ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE && value) return value;
  }
  return null;
}

function isSame(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
}

/** The one user of a server with a password. */
function passwordUserId(): string | null {
  const row: { id: string } | null = getAccountDb().first(
    "SELECT id FROM users WHERE user_name = '' AND enabled = 1",
  );
  return row?.id ?? null;
}

/** Changes with the password, so nothing begun with the old one finishes. */
function currentPasswordMark(): string {
  const row: { extra_data: string } | null = getAccountDb().first(
    "SELECT extra_data FROM auth WHERE method = 'password'",
  );
  return digest(row?.extra_data ?? '');
}

function usesPassword(): boolean {
  return getActiveLoginMethod() === 'password';
}

function listBudgets(userId: string): BudgetChoice[] {
  const rows: Array<{ id: string; name: string | null; encrypted: number }> =
    getAccountDb().all(
      `SELECT id, name, encrypt_keyid IS NOT NULL AS encrypted FROM files
       WHERE deleted = 0 ORDER BY name`,
    );
  return rows
    .map(row => ({
      id: row.id,
      name: row.name || 'My budget',
      isEncrypted: row.encrypted === 1,
    }))
    .filter(({ id, isEncrypted }) => isEncrypted || canUseBudget(id, userId));
}

function oauthError(
  res: Response,
  status: number,
  error: string,
  description: string,
) {
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json({ error, error_description: description });
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export const app = express();

app.use(express.urlencoded({ extended: false, limit: '64kb' }));

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  legacyHeaders: false,
  standardHeaders: true,
  message: { error: 'temporarily_unavailable' },
});

app.post('/register', registerLimiter, (req, res) => {
  const { redirect_uris: uris, client_name: name } = req.body ?? {};
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > 10 ||
    !uris.every(isRedirectUri)
  ) {
    oauthError(
      res,
      400,
      'invalid_redirect_uri',
      'redirect_uris must be https, or http on localhost',
    );
    return;
  }
  const client = registerClient(cleanName(name), uris);
  res
    .status(201)
    .set('Cache-Control', 'no-store')
    .json({
      client_id: client.id,
      client_id_issued_at: client.createdAt,
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPES.join(' '),
    });
});

// Each visit can make the server look up the app that asks, so not endlessly
const visitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  legacyHeaders: false,
  standardHeaders: true,
  handler: (_req, res) =>
    sendPage(
      res,
      messagePage(
        'Too many tries',
        'Wait 15 minutes, then connect again from your AI.',
      ),
      { status: 429 },
    ),
});

/**
 * Tells the app what is wrong with its request. Anyone can register an app,
 * so only one that is known is sent back without the user saying so: this
 * server's address must not lead people to a stranger's page.
 */
function refuse(
  req: Request,
  res: Response,
  client: AiClient,
  back: Pick<OpenRequest, 'redirectUri' | 'state'>,
  answer: Record<string, string>,
) {
  if (describeApp(client, back.redirectUri).isKnown) {
    sendBack(req, res, back, answer);
    return;
  }
  sendPage(
    res,
    messagePage(
      'This app asked in a way GuapWise does not support',
      `Nothing was connected. The app can read why here: ${answer.error}${answer.error_description ? ` (${answer.error_description})` : ''}.`,
    ),
    { status: 400 },
  );
}

app.get('/authorize', visitLimiter, async (req, res) => {
  const { query } = req;
  const client = await findClient(query.client_id);
  const redirectUri = text(query.redirect_uri);
  // Never send anyone to an address the app did not name before
  if (!client || !redirectUri || !allowsRedirect(client, redirectUri)) {
    sendPage(
      res,
      messagePage(
        'This link does not work',
        'GuapWise does not know the app that sent you here. In your AI, remove the GuapWise connector, add it again, and connect once more.',
      ),
      { status: 400 },
    );
    return;
  }
  const back = { redirectUri, state: text(query.state) };
  if (query.response_type !== 'code') {
    refuse(req, res, client, back, { error: 'unsupported_response_type' });
    return;
  }
  const codeChallenge = text(query.code_challenge);
  if (
    !codeChallenge ||
    !/^[\w-]{43}$/.test(codeChallenge) ||
    query.code_challenge_method !== 'S256'
  ) {
    refuse(req, res, client, back, {
      error: 'invalid_request',
      error_description: 'PKCE with S256 is required',
    });
    return;
  }
  if (!isOurResource(req, query.resource)) {
    refuse(req, res, client, back, { error: 'invalid_target' });
    return;
  }
  if (!usesPassword()) {
    sendPage(
      res,
      messagePage(
        'Not possible on this server yet',
        'Connecting an AI works on servers with a password. This one uses another way to sign in.',
      ),
      { status: 501 },
    );
    return;
  }
  const askingApp = describeApp(client, redirectUri);
  const browser = readCookie(req) ?? randomBytes(32).toString('base64url');
  const request = keep(requests, {
    expiresAt: Date.now() + REQUEST_MS,
    browser,
    app: askingApp,
    clientId: client.id,
    ...back,
    codeChallenge,
    signedIn: null,
  });
  res.cookie(COOKIE, browser, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    path: '/ai/oauth',
    maxAge: REQUEST_MS,
  });
  sendPage(res, signInPage(askingApp, request), { redirectUri });
});

/** The token is only good for this server's own address. */
function isOurResource(req: Request, resource: unknown): boolean {
  if (resource === undefined) return true;
  const base = baseUrl(req);
  return [`${base}/mcp`, `${base}/mcp/`, base, `${base}/`].includes(
    text(resource) ?? '',
  );
}

const TOO_OFTEN = messagePage(
  'Too many wrong passwords',
  'Wait 15 minutes, then connect again from your AI.',
);

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  legacyHeaders: false,
  standardHeaders: true,
  skipSuccessfulRequests: true,
  skip: req => req.body?.answer !== 'sign-in',
  handler: (_req, res) => sendPage(res, TOO_OFTEN, { status: 429 }),
});

app.post('/authorize', passwordLimiter, async (req, res) => {
  const body: Record<string, unknown> = req.body ?? {};
  const id = text(body.request) ?? '';
  const request = look(requests, id);
  const browser = readCookie(req);
  if (!request || !browser || !isSame(browser, request.browser)) {
    sendPage(
      res,
      messagePage(
        'This page is too old',
        'Go back to your AI and connect GuapWise again.',
      ),
      { status: 400 },
    );
    return;
  }
  const { redirectUri } = request;

  if (body.answer === 'no') {
    requests.delete(digest(id));
    sendBack(req, res, request, { error: 'access_denied' });
    return;
  }

  if (body.answer === 'sign-in') {
    const userId = passwordUserId();
    // Before the check: a password changed meanwhile must not count
    const passwordMark = currentPasswordMark();
    if (
      !userId ||
      !usesPassword() ||
      !(await checkPassword(text(body.password) ?? ''))
    ) {
      sendPage(
        res,
        signInPage(request.app, id, 'That password is not right. Try again.'),
        { status: 401, redirectUri },
      );
      return;
    }
    request.signedIn = { userId, passwordMark };
    sendPage(res, allowPage(request.app, id, listBudgets(userId)), {
      redirectUri,
    });
    return;
  }

  const permission: AiPermission | null =
    body.permission === 'look' || body.permission === 'change'
      ? body.permission
      : null;
  const fileId = text(body.budget);
  const { signedIn } = request;
  if (
    body.answer !== 'yes' ||
    !signedIn ||
    signedIn.passwordMark !== currentPasswordMark()
  ) {
    request.signedIn = null;
    sendPage(res, signInPage(request.app, id), { status: 400, redirectUri });
    return;
  }
  const { userId, passwordMark } = signedIn;
  if (!permission || !fileId || !canUseBudget(fileId, userId)) {
    sendPage(res, allowPage(request.app, id, listBudgets(userId)), {
      status: 400,
      redirectUri,
    });
    return;
  }
  requests.delete(digest(id));
  const code = keep(codes, {
    expiresAt: Date.now() + CODE_MS,
    clientId: request.clientId,
    redirectUri,
    codeChallenge: request.codeChallenge,
    passwordMark,
    grant: {
      userId,
      fileId,
      clientId: request.clientId,
      clientName: request.app.name,
      clientHost: request.app.host,
      permission,
    },
  });
  sendBack(req, res, request, { code });
});

app.post('/token', (req, res) => {
  const body: Record<string, unknown> = req.body ?? {};
  if (!isOurResource(req, body.resource)) {
    oauthError(res, 400, 'invalid_target', 'Not a resource of this server');
    return;
  }
  let tokens = null;
  if (body.grant_type === 'authorization_code') {
    const code = look(codes, body.code);
    // A code works once, right or wrong
    codes.delete(digest(text(body.code) ?? ''));
    const verifier = text(body.code_verifier);
    if (
      code &&
      verifier &&
      code.clientId === body.client_id &&
      code.redirectUri === body.redirect_uri &&
      isSame(
        createHash('sha256').update(verifier).digest('base64url'),
        code.codeChallenge,
      ) &&
      code.passwordMark === currentPasswordMark() &&
      canUseBudget(code.grant.fileId, code.grant.userId)
    ) {
      tokens = createGrant(code.grant);
    }
  } else if (body.grant_type === 'refresh_token') {
    tokens = refreshGrant(body.refresh_token, body.client_id);
  } else {
    oauthError(
      res,
      400,
      'unsupported_grant_type',
      'Use authorization_code or refresh_token',
    );
    return;
  }
  if (!tokens) {
    oauthError(res, 400, 'invalid_grant', 'Connect to GuapWise again');
    return;
  }
  res.set('Cache-Control', 'no-store').json({
    access_token: tokens.access,
    token_type: 'Bearer',
    expires_in: ACCESS_SECONDS,
    refresh_token: tokens.refresh,
    scope: SCOPES.join(' '),
  });
});

app.post('/revoke', (req, res) => {
  revokeToken(req.body?.token);
  res.status(200).end();
});
