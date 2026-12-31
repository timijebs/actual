import React from 'react';
import { useTranslation } from 'react-i18next';

import { Cell, SelectCell, TableHeader } from '#components/table';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';

/** Room for the Edit button at the end of each row. */
export const EDIT_CELL_WIDTH = 76;

export function RulesHeader() {
  const { t } = useTranslation();
  const selectedItems = useSelectedItems();
  const dispatchSelected = useSelectedDispatch();

  return (
    <TableHeader style={{}}>
      <SelectCell
        exposed
        focused={false}
        selected={selectedItems.size > 0}
        onSelect={e =>
          dispatchSelected({ type: 'select-all', isRangeSelect: e.shiftKey })
        }
      />
      <Cell value={t('When a payment looks like this')} width="flex" />
      <Cell value={t('Do this')} width="flex" />
      <Cell value="" width={EDIT_CELL_WIDTH} />
    </TableHeader>
  );
}
