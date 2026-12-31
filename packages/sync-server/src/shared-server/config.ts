import { config } from '#load-config';

/**
 * One server for many people who do not know each other, instead of someone's
 * own. The machine it
 * runs on is set up by scripts/guapwise/shared-server (see the README there).
 */
export function isSharedServer(): boolean {
  return config.get('shared.enabled');
}
