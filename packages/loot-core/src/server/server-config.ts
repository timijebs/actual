import * as fs from '#platform/server/fs';
import { logger } from '#platform/server/log';

type ServerConfig = {
  BASE_SERVER: string;
  SYNC_SERVER: string;
  SIGNUP_SERVER: string;
  GOCARDLESS_SERVER: string;
  SIMPLEFIN_SERVER: string;
  PLUGGYAI_SERVER: string;
  AKAHU_SERVER: string;
  ENABLEBANKING_SERVER: string;
  PRICES_SERVER: string;
  IMPORT_SERVER: string;
};

let config: ServerConfig | null = null;

function joinURL(base: string | URL, ...paths: string[]): string {
  const url = new URL(base);
  url.pathname = fs.join(url.pathname, ...paths);
  return url.toString();
}

export function isValidBaseURL(base: string): boolean {
  try {
    return Boolean(new URL(base));
  } catch {
    return false;
  }
}

// GuapWise: the server that everybody shares only keeps budgets in step
let isShared = false;

export function setServer(
  url: string | null,
  { shared = false }: { shared?: boolean } = {},
): void {
  isShared = url != null && shared;
  if (url == null) {
    config = null;
  } else {
    config = getServer(url);
  }
}

// `url` is optional; if not given it will provide the global config
export function getServer(url?: string): ServerConfig | null {
  if (url) {
    try {
      return {
        BASE_SERVER: url,
        SYNC_SERVER: joinURL(url, '/sync'),
        SIGNUP_SERVER: joinURL(url, '/account'),
        GOCARDLESS_SERVER: joinURL(url, '/gocardless'),
        SIMPLEFIN_SERVER: joinURL(url, '/simplefin'),
        PLUGGYAI_SERVER: joinURL(url, '/pluggyai'),
        AKAHU_SERVER: joinURL(url, '/akahu'),
        ENABLEBANKING_SERVER: joinURL(url, '/enablebanking'),
        PRICES_SERVER: joinURL(url, '/prices'),
        IMPORT_SERVER: joinURL(url, '/import-proxy'),
      };
    } catch (error) {
      logger.warn(
        'Unable to parse server URL - using the global config.',
        { config },
        error,
      );
      return config;
    }
  }
  return config;
}

export function isSharedServer(): boolean {
  return isShared;
}

/**
 * GuapWise: the server when it is the user's own. Bank keys, tokens and what
 * someone invests in are only ever sent to that one.
 */
export function getOwnServer(): ServerConfig | null {
  return isShared ? null : config;
}
