// GuapWise: lets the user's own server ask the old budgeting app for their
// budget, when the browser is not allowed to ask itself. It only ever talks to
// one address, only for the list of budgets and one budget by its id, and it
// keeps nothing: the token is used for that one call and forgotten.
import createDebug from 'debug';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { fetch } from 'undici';

import {
  requestLoggerMiddleware,
  validateSessionMiddleware,
} from './util/middlewares';

const debug = createDebug('actual:import-proxy');

const OLD_APP_API = 'https://api.ynab.com/v1';
const TIMEOUT_MS = 90 * 1000;
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function askOldApp(path: string, token: string) {
  const response = await fetch(`${OLD_APP_API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // An answer without a body still has a status worth passing on.
  }
  return { status: response.status, body };
}

const app = express();
export { app as handlers };

app.use(requestLoggerMiddleware);
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    legacyHeaders: false,
    standardHeaders: true,
  }),
);
app.use(express.json());
app.use(validateSessionMiddleware);

/**
 * The old app's token. It travels as `accessToken`: a `token` in the body
 * would be read as the GuapWise session, and the call refused.
 */
function readToken(body: unknown): string | null {
  const token = (body as { accessToken?: unknown } | null)?.accessToken;
  return typeof token === 'string' && TOKEN.test(token) ? token : null;
}

app.post('/plans', async (req, res) => {
  const token = readToken(req.body);
  if (!token) {
    res.status(400).send({ status: 'error', reason: 'invalid-token' });
    return;
  }
  try {
    res.send({ status: 'ok', data: await askOldApp('/plans', token) });
  } catch (error) {
    debug('Plans call failed: %O', error);
    res.status(502).send({ status: 'error', reason: 'unreachable' });
  }
});

app.post('/plan', async (req, res) => {
  const token = readToken(req.body);
  const planId = (req.body as { planId?: unknown } | null)?.planId;
  if (!token || typeof planId !== 'string' || !UUID.test(planId)) {
    res.status(400).send({ status: 'error', reason: 'invalid-request' });
    return;
  }
  try {
    res.send({
      status: 'ok',
      data: await askOldApp(`/plans/${planId}`, token),
    });
  } catch (error) {
    debug('Plan call failed: %O', error);
    res.status(502).send({ status: 'error', reason: 'unreachable' });
  }
});
