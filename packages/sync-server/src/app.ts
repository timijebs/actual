import fs, { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import cors from 'cors';
import createDebug from 'debug';
import express from 'express';
import rateLimit from 'express-rate-limit';

import { bootstrap } from './account-db';
import * as accountApp from './app-account';
import * as adminApp from './app-admin';
import { connectAi } from './app-ai/app-ai';
import * as akahuApp from './app-akahu/app-akahu.js';
import * as apiKeysApp from './app-api-keys';
import * as corsApp from './app-cors-proxy';
import * as devicesApp from './app-devices';
import * as enableBankingApp from './app-enablebanking/app-enablebanking';
import * as goCardlessApp from './app-gocardless/app-gocardless';
import * as importProxyApp from './app-import-proxy';
import * as openidApp from './app-openid';
import * as pluggai from './app-pluggyai/app-pluggyai';
import * as pricesApp from './app-prices';
import * as secretApp from './app-secrets';
import * as simpleFinApp from './app-simplefin/app-simplefin';
import * as syncApp from './app-sync';
import { config } from './load-config';
import * as sharedAccountApp from './shared-server/app-shared-account';
import { isSharedServer } from './shared-server/config';
import { tidyUp } from './shared-server/user-data';
import { listen } from './util/server-listen';

const debugSensitive = createDebug('actual-sensitive:server');

/** Paths that only exist on someone's own server. */
const OWN_SERVER_ONLY = [
  '/admin',
  '/ai',
  '/akahu',
  '/api-keys',
  '/cors-proxy',
  '/enablebanking',
  '/gocardless',
  '/import-proxy',
  '/mcp',
  '/metrics',
  '/openid',
  '/pluggyai',
  '/prices',
  '/secret',
  '/simplefin',
  '/.well-known',
];

const app = express();

function mountOwnServerApps() {
  app.use('/account', accountApp.handlers);
  app.use('/api-keys', apiKeysApp.handlers);
  app.use('/devices', devicesApp.handlers);
  app.use('/gocardless', goCardlessApp.handlers);
  app.use('/simplefin', simpleFinApp.handlers);
  app.use('/pluggyai', pluggai.handlers);
  app.use('/akahu', akahuApp.handlers);
  app.use('/enablebanking', enableBankingApp.handlers);
  app.use('/prices', pricesApp.handlers);
  app.use('/import-proxy', importProxyApp.handlers);
  app.use('/secret', secretApp.handlers);

  if (config.get('corsProxy.enabled')) {
    app.use('/cors-proxy', corsApp.handlers);
  }

  app.use('/admin', adminApp.handlers);
  app.use('/openid', openidApp.handlers);

  connectAi(app);
}

process.on('unhandledRejection', reason => {
  console.log('Unhandled rejection');
  debugSensitive('Unhandled rejection: %O', reason);
});

app.disable('x-powered-by');
const isShared = isSharedServer();
app.use(cors(isShared ? { maxAge: 24 * 60 * 60 } : undefined));
app.set('trust proxy', config.get('trustedProxies'));
if (process.env.NODE_ENV !== 'development') {
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 500,
      legacyHeaders: false,
      standardHeaders: true,
      // GuapWise: one first visit loads over 200 of the app's own files, so
      // counting them left a second device on the same wifi with a blank page
      skip: req =>
        req.method === 'GET' &&
        /\.(js|css|woff2|png|svg|ico|wasm|sql|sqlite|json|txt|webmanifest)$/.test(
          req.path,
        ),
    }),
  );
}

// GuapWise: on a shared server, large requests are only read once it is known
// who sends them (app-sync does that itself)
app.use(
  express.json({
    limit: isShared ? '100kb' : `${config.get('upload.fileSizeLimitMB')}mb`,
  }),
);

if (!isShared) {
  app.use(
    express.raw({
      type: 'application/actual-sync',
      limit: `${config.get('upload.fileSizeSyncLimitMB')}mb`,
    }),
  );

  app.use(
    express.raw({
      type: 'application/encrypted-file',
      limit: `${config.get('upload.syncEncryptedFileSizeLimitMB')}mb`,
    }),
  );
}

app.use('/sync', syncApp.handlers);

// GuapWise: a shared server has budgets, sign-ins and devices, and nothing
// else. Everything with a setting, key or right that counts for the whole
// server stays off: bank links, AI, prices, API keys, admins, OpenID.
if (isShared) {
  app.use('/account', sharedAccountApp.handlers);
  app.use('/devices', devicesApp.handlers);
  app.use(OWN_SERVER_ONLY, (_req, res) => {
    res.status(404).send({ status: 'error', reason: 'not-on-shared-server' });
  });
} else {
  mountOwnServerApps();
}

app.get('/mode', (req, res) => {
  res.send(config.get('mode'));
});

app.get('/info', (_req, res) => {
  function findPackageJson(startDir: string) {
    // find the nearest package.json file while traversing up the directory tree
    let currentPath = startDir;
    let directoriesSearched = 0;
    const pathRoot = resolve(currentPath, '/');
    try {
      while (currentPath !== pathRoot && directoriesSearched < 5) {
        const packageJsonPath = resolve(currentPath, 'package.json');
        if (fs.existsSync(packageJsonPath)) {
          const packageJson = JSON.parse(
            readFileSync(packageJsonPath, 'utf-8'),
          );

          if (packageJson.name === '@actual-app/sync-server') {
            return packageJson;
          }
        }

        currentPath = resolve(join(currentPath, '..')); // Move up one directory
        directoriesSearched++;
      }
    } catch (error) {
      console.error('Error while searching for package.json:', error);
    }

    return null;
  }

  const dirname = resolve(fileURLToPath(import.meta.url), '../');
  const packageJson = findPackageJson(dirname);

  res.status(200).json({
    build: {
      name: packageJson?.name,
      description: packageJson?.description,
      version: packageJson?.version,
    },
  });
});

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'UP' });
});

app.get('/metrics', (_req, res) => {
  res.status(200).json({
    mem: process.memoryUsage(),
    uptime: process.uptime(),
  });
});

// The web frontend.
// Dev mode proxies to Vite, which injects inline preamble scripts and uses
// a websocket for HMR. Loosen script-src and connect-src accordingly.
// `'unsafe-eval'` is required at runtime for the Electron app, so it is
// kept in both branches.
const isDev = process.env.NODE_ENV === 'development';
const scriptSrc = isDev
  ? "'self' 'unsafe-inline' 'unsafe-eval' blob:"
  : "'self' 'unsafe-eval' blob:";
const connectSrc = isDev ? "'self' ws: wss: http: https:" : 'http: https:';
const csp = [
  "default-src 'self' blob:",
  "img-src 'self' blob: data:",
  `script-src ${scriptSrc}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `connect-src ${connectSrc}`,
  // GuapWise: no other site may show the app inside its own page
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

app.use((req, res, next) => {
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Embedder-Policy', 'require-corp');
  res.set('Content-Security-Policy', csp);
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
if (isDev) {
  console.log(
    'Running in development mode - Proxying frontend routes to React Dev Server',
  );

  // Imported within Dev block to allow dev dependency in package.json (reduces package size in production)
  const httpProxyMiddleware = await import('http-proxy-middleware');

  app.use(
    httpProxyMiddleware.createProxyMiddleware({
      target: 'http://localhost:3001',
      changeOrigin: true,
      ws: true,
    }),
  );
} else {
  console.log('Running in production mode - Serving static React app');

  // GuapWise: the page is never kept by the browser's back button. Safari
  // would freeze it with the budget's storage still open, and the next page
  // would wait for that forever. The offline copy (service worker) stays.
  const webRoot = config.get('webRoot');
  app.use(
    express.static(webRoot, {
      index: false,
      setHeaders: (res, file) => {
        if (file.endsWith('index.html')) {
          res.set('Cache-Control', 'no-store');
        }
      },
    }),
  );
  app.get('/{*splat}', (req, res) =>
    res.sendFile('index.html', {
      root: webRoot,
      cacheControl: false,
      headers: { 'Cache-Control': 'no-store' },
    }),
  );
}

export function parseHTTPSConfig(value: string) {
  if (value.startsWith('-----BEGIN')) {
    // Values passed via environment variables may escape newlines as `\n`.
    // Restore them so the PEM data is valid.
    return value.replace(/\\n/g, '\n');
  }
  return fs.readFileSync(value);
}

function sendServerStartedMessage(address: string) {
  // Signify to any parent process that the server has started. Used in electron desktop app
  // oxlint-disable-next-line typescript/ban-ts-comment
  // @ts-ignore-error electron types
  process.parentPort?.postMessage({ type: 'server-started' });
  console.log('Listening on ' + address + ':' + config.get('port') + '...');
}

export async function run() {
  const portVal = config.get('port');
  const port = typeof portVal === 'string' ? parseInt(portVal) : portVal;
  const hostname = config.get('hostname');
  if (isShared) {
    await tidyUp();
  }
  const openIdConfig = config?.getProperties()?.openId;
  if (
    openIdConfig?.discoveryURL ||
    openIdConfig?.issuer?.authorization_endpoint
  ) {
    console.log('OpenID configuration found. Preparing server to use it');
    try {
      const result = await bootstrap({ openId: openIdConfig }, true);
      if ('error' in result && result.error) {
        console.log(result.error);
      } else {
        console.log('OpenID configured!');
      }
    } catch (err) {
      console.error(err);
    }
  }

  if (config.get('https.key') && config.get('https.cert')) {
    const https = await import('node:https');
    const httpsOptions = {
      ...config.get('https'),
      key: parseHTTPSConfig(config.get('https.key')),
      cert: parseHTTPSConfig(config.get('https.cert')),
    };
    sendServerStartedMessage(
      await listen(https.createServer(httpsOptions, app), port, hostname),
    );
  } else {
    const http = await import('node:http');
    sendServerStartedMessage(
      await listen(http.createServer(app), port, hostname),
    );
  }
}
