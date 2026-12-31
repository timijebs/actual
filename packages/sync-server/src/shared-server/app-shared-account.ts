// The /account routes of a shared server. They answer the same questions as
// app-account.js does on someone's own server, so the app can talk to both.
import express from 'express';
import rateLimit from 'express-rate-limit';

import { getAccountDb, getUserInfo } from '#account-db';
import { noteDevice } from '#util/devices';
import { errorMiddleware, requestLoggerMiddleware } from '#util/middlewares';
import { validateSession } from '#util/validate-user';

import { cleanEmail, placesLeft, sendCode, signInWithCode } from './sign-in';
import { removeAccount } from './user-data';

const app = express();
export { app as handlers };

app.use(express.json({ limit: '10kb' }));
app.use(requestLoggerMiddleware);
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const LOGIN_METHODS = [{ method: 'email', displayName: 'Email', active: 1 }];

function limitTo(max: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    legacyHeaders: false,
    standardHeaders: true,
    message: { status: 'error', reason: 'too-many-requests' },
  });
}

export const codeLimiter = limitTo(12);
export const signInLimiter = limitTo(40);

app.get('/needs-bootstrap', (_req, res) => {
  res.send({
    status: 'ok',
    data: {
      bootstrapped: true,
      loginMethod: 'email',
      availableLoginMethods: LOGIN_METHODS,
      multiuser: false,
      shared: placesLeft(),
    },
  });
});

app.get('/login-methods', (_req, res) => {
  res.send({ status: 'ok', methods: LOGIN_METHODS });
});

app.post('/email-code', codeLimiter, async (req, res) => {
  const result = await sendCode(req.body?.email);
  if ('problem' in result) {
    res.status(400).send({ status: 'error', reason: result.problem });
    return;
  }
  res.send({ status: 'ok', data: result });
});

app.post('/login', signInLimiter, (req, res) => {
  const result = signInWithCode(req.body ?? {});
  if ('problem' in result) {
    res.status(400).send({ status: 'error', reason: result.problem });
    return;
  }
  noteDevice(result.token, req);
  res.send({ status: 'ok', data: result });
});

app.post('/logout', (req, res) => {
  const token = req.body?.token;
  if (typeof token !== 'string' || !token) {
    res.status(400).send({ status: 'error', reason: 'invalid-token' });
    return;
  }
  getAccountDb().mutate('DELETE FROM sessions WHERE token = ?', [token]);
  res.send({ status: 'ok', data: {} });
});

app.get('/validate', (req, res) => {
  const session = validateSession(req, res);
  if (!session) return;
  const user = getUserInfo(session.user_id);
  res.send({
    status: 'ok',
    data: {
      validated: true,
      userName: user.user_name,
      permission: user.role,
      userId: session.user_id,
      displayName: user.display_name,
      loginMethod: 'email',
      prefs: {},
    },
  });
});

app.post('/delete-account', async (req, res) => {
  const session = validateSession(req, res);
  if (!session) return;
  // Typed by hand, so that it never happens by accident
  if (cleanEmail(req.body?.email) !== getUserInfo(session.user_id)?.user_name) {
    res.status(400).send({ status: 'error', reason: 'invalid-email' });
    return;
  }
  await removeAccount(session.user_id);
  res.send({ status: 'ok', data: {} });
});

app.use((_req, res) => {
  res.status(404).send({ status: 'error', reason: 'not-found' });
});
app.use(errorMiddleware);
