// GuapWise: "Connect your AI". `connectAi` puts everything on the server:
// the address AIs talk to, the page that lets them in, and what the app's
// settings screen asks for.
import { AI_MAX_RULES } from '@actual-app/core/shared/guapwise-ai';
import type { AiStatus } from '@actual-app/core/shared/guapwise-ai';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';

import { isAdmin } from '#account-db';
import { canAccessActiveFile } from '#services/user-service';
import {
  errorMiddleware,
  requestLoggerMiddleware,
  validateSessionMiddleware,
} from '#util/middlewares';

import { stopBudgetWorker } from './budget-worker';
import { handleMcp } from './mcp';
import { app as oauthApp, resourceMetadata, serverMetadata } from './oauth';
import {
  disconnect,
  getAiSettings,
  getChange,
  isAiEnabled,
  isEncrypted,
  listChanges,
  listConnections,
  markUndone,
  saveAiSettings,
  setAiEnabled,
  setConnectionPermission,
} from './store';

/** Off means off: as if none of this were here. */
function onlyWhenOn(_req: Request, res: Response, next: NextFunction) {
  if (isAiEnabled()) {
    next();
    return;
  }
  res.status(404).json({
    error: 'not_found',
    error_description:
      'Connect your AI is off. Switch it on in GuapWise under Settings.',
  });
}

const settingsApp = express();
settingsApp.use(express.json());
settingsApp.use(validateSessionMiddleware);
settingsApp.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

settingsApp.post('/enabled', (req, res) => {
  if (!isAdmin(res.locals.user_id)) {
    res.status(403).send({ status: 'error', reason: 'not-admin' });
    return;
  }
  const { enabled } = req.body ?? {};
  if (typeof enabled !== 'boolean') {
    res.status(400).send({ status: 'error', reason: 'invalid-request' });
    return;
  }
  setAiEnabled(enabled);
  if (!enabled) stopBudgetWorker();
  res.send({ status: 'ok' });
});

/** The rest is about one budget, which must be the user's to open. */
const budgetApp = express.Router({ mergeParams: true });
settingsApp.use(
  '/budgets/:fileId',
  (req, res, next) => {
    const { fileId } = req.params;
    if (!canAccessActiveFile(fileId, res.locals.user_id)) {
      res.status(404).send({ status: 'error', reason: 'file-not-found' });
      return;
    }
    res.locals.fileId = fileId;
    next();
  },
  budgetApp,
);

budgetApp.get('/status', (_req, res) => {
  const { fileId, user_id: userId } = res.locals;
  const data: AiStatus = {
    enabled: isAiEnabled(),
    canSwitch: isAdmin(userId),
    isEncrypted: isEncrypted(fileId),
    connections: listConnections(userId, fileId),
    ...getAiSettings(fileId),
  };
  res.send({ status: 'ok', data });
});

budgetApp.post('/settings', (req, res) => {
  const { hiddenAccounts, rules } = req.body ?? {};
  if (
    (hiddenAccounts !== undefined &&
      !(
        Array.isArray(hiddenAccounts) &&
        hiddenAccounts.length <= 1000 &&
        hiddenAccounts.every(id => typeof id === 'string' && id.length <= 100)
      )) ||
    (rules !== undefined &&
      !(typeof rules === 'string' && rules.length <= AI_MAX_RULES))
  ) {
    res.status(400).send({ status: 'error', reason: 'invalid-request' });
    return;
  }
  const current = getAiSettings(res.locals.fileId);
  saveAiSettings(res.locals.fileId, {
    hiddenAccounts: hiddenAccounts ?? current.hiddenAccounts,
    rules: rules ?? current.rules,
  });
  res.send({ status: 'ok' });
});

function done(res: Response, isFound: boolean) {
  if (isFound) {
    res.send({ status: 'ok' });
  } else {
    res.status(404).send({ status: 'error', reason: 'not-found' });
  }
}

budgetApp.post('/connections/:id', (req, res) => {
  const { permission } = req.body ?? {};
  if (permission !== 'look' && permission !== 'change') {
    res.status(400).send({ status: 'error', reason: 'invalid-request' });
    return;
  }
  done(
    res,
    setConnectionPermission(req.params.id, res.locals.user_id, permission),
  );
});

budgetApp.delete('/connections/:id', (req, res) => {
  done(res, disconnect(req.params.id, res.locals.user_id));
});

budgetApp.get('/changes', (_req, res) => {
  res.send({ status: 'ok', data: listChanges(res.locals.fileId, 200) });
});

// Hands the change over to be undone, to one device only
budgetApp.post('/changes/:id/undo', (req, res) => {
  const { fileId } = res.locals;
  const change = getChange(req.params.id, fileId);
  if (!change) {
    res.status(404).send({ status: 'error', reason: 'not-found' });
    return;
  }
  if (!markUndone(req.params.id, fileId)) {
    res.status(409).send({ status: 'error', reason: 'already-undone' });
    return;
  }
  res.send({ status: 'ok', data: { cells: change.cells } });
});

/** Must come before the web app, which answers every other address. */
export function connectAi(app: Express) {
  const wellKnown = '/.well-known';
  app.get(
    [
      `${wellKnown}/oauth-protected-resource`,
      `${wellKnown}/oauth-protected-resource/mcp`,
    ],
    onlyWhenOn,
    (req, res) => {
      res.set('Cache-Control', 'no-store').json(resourceMetadata(req));
    },
  );
  app.get(`${wellKnown}/oauth-authorization-server`, onlyWhenOn, (req, res) => {
    res.set('Cache-Control', 'no-store').json(serverMetadata(req));
  });
  // Apps try more places; a web page there would confuse them
  app.use(wellKnown, (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });
  app.all('/mcp', requestLoggerMiddleware, onlyWhenOn, handleMcp);
  app.use('/ai/oauth', requestLoggerMiddleware, onlyWhenOn, oauthApp);
  app.use('/ai', requestLoggerMiddleware, settingsApp);
  app.use(['/mcp', '/ai'], errorMiddleware);
}
