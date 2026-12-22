import * as db from '#server/db';
import { batchMessages } from '#server/sync';

import { storeTemplates } from './goal-template';

/**
 * Saves a category's GuapWise targets and clears its old Actual templates
 * in one step, so a target change is a single Undo (it used to be two: the
 * first Undo only reverted the template clean-up and seemed to do nothing).
 */
export async function saveTarget({
  categoryId,
  value,
  month,
}: {
  categoryId: string;
  /** The serialized targets; '' when the last one was deleted. */
  value: string;
  /** The month whose recorded goal is refreshed. */
  month: string;
}): Promise<void> {
  await batchMessages(async () => {
    await db.update('preferences', {
      id: `guapwise-target-${categoryId}`,
      value,
    });
  });
  await storeTemplates({
    categoriesWithTemplates: [{ id: categoryId, templates: [] }],
    source: 'ui',
    month,
  });
}
