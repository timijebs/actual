// GuapWise: what Settings asks to show the signed-in devices and sign the
// others out. Only a person's own sign-ins, never an API key or an AI.
import express from 'express';

import { listDevices, signOutDevice, signOutOtherDevices } from '#util/devices';
import type { SignedInDevice } from '#util/devices';
import {
  errorMiddleware,
  requestLoggerMiddleware,
  validateSessionMiddleware,
} from '#util/middlewares';

const app = express();
app.use(requestLoggerMiddleware);
app.use(express.json());
app.use(validateSessionMiddleware);
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

export { app as handlers };

function currentSession(locals: Record<string, unknown>) {
  return { token: String(locals.token), user_id: String(locals.user_id) };
}

app.get('/', (_req, res) => {
  const data: SignedInDevice[] = listDevices(currentSession(res.locals));
  res.send({ status: 'ok', data });
});

app.post('/sign-out', (req, res) => {
  const { id } = req.body ?? {};
  if (typeof id !== 'string') {
    res.status(400).send({ status: 'error', reason: 'invalid-request' });
    return;
  }
  // Gone already is what was asked for
  signOutDevice(currentSession(res.locals), id);
  res.send({ status: 'ok', data: {} });
});

app.post('/sign-out-others', (_req, res) => {
  const signedOut = signOutOtherDevices(currentSession(res.locals));
  res.send({ status: 'ok', data: { signedOut } });
});

app.use(errorMiddleware);
