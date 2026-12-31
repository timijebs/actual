import { pickNameToKeep } from './ConfirmPayeesMergeModal';

const payee = (id: string, payments: number) => ({
  id,
  name: id,
  payments,
  isBankName: false,
});

test('the name used most is kept, and the first one when it is a tie', () => {
  expect(pickNameToKeep([payee('a', 1), payee('b', 5)])?.id).toBe('b');
  expect(pickNameToKeep([payee('a', 5), payee('b', 5)])?.id).toBe('a');
  expect(pickNameToKeep([])).toBeNull();
});
