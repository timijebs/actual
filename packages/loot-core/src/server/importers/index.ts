import { logger } from '#platform/server/log';
import * as db from '#server/db';
import { handlers } from '#server/main';

import { importActual } from './actual';
import * as YNAB4 from './ynab4';
import * as YNAB5 from './ynab5';

export type ImportableBudgetType = 'ynab4' | 'ynab5' | 'actual';

type Importer = {
  parseFile(buffer: Buffer): unknown;
  getBudgetName(filepath: string, data: unknown): string | null;
  doImport(data: unknown): Promise<void>;
  /** Runs once the import is finished and the budget is loaded. */
  afterImport?(data: unknown): Promise<void>;
};

const importers: Record<Exclude<ImportableBudgetType, 'actual'>, Importer> = {
  ynab4: YNAB4,
  ynab5: YNAB5,
};

export async function handleBudgetImport(
  type: ImportableBudgetType,
  filepath: string,
  buffer: Buffer,
) {
  if (type === 'actual') {
    return importActual(filepath, buffer);
  }
  const importer = importers[type];
  let imported: unknown;
  try {
    let data: unknown;
    let budgetName: string | null = null;
    try {
      data = importer.parseFile(buffer);
      budgetName = importer.getBudgetName(filepath, data);
    } catch (e) {
      logger.error('failed to parse file', e);
    }
    if (!budgetName) {
      return { error: 'not-' + type };
    }

    try {
      await handlers['api/start-import']({ budgetName });
    } catch (e) {
      logger.error('failed to start import', e);
      return { error: 'unknown' };
    }
    // GuapWise: one transaction around the whole import. In the browser every
    // statement outside one is its own lock and commit on the stored file,
    // and an import runs several for each transaction: ten years of data took
    // many minutes instead of seconds.
    await db.asyncTransaction(() => importer.doImport(data), {
      immediate: true,
    });
    imported = data;
  } catch (e) {
    await handlers['api/abort-import']();
    logger.error('failed to run import', e);
    return { error: 'unknown' };
  }

  await handlers['api/finish-import']();
  await importer.afterImport?.(imported);
}
