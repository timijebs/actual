// @ts-strict-ignore
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { InlineField } from '@actual-app/components/inline-field';
import { Input } from '@actual-app/components/input';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import {
  amountToInteger,
  integerToAmount,
  toRelaxedNumber,
} from '@actual-app/core/shared/util';

import { useCreateAccountMutation } from '#accounts';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import {
  ACCOUNT_FAMILIES,
  ACCOUNT_TYPES,
  familyOf,
  isAccountType,
  isOffBudgetType,
  useAccountTypeLabels,
} from '#components/guapwise/accountTypes';
import type { AccountType } from '#components/guapwise/accountTypes';
import { GuideLink } from '#components/guapwise/guides/GuideText';
import {
  emptyLoanDraft,
  LoanSetupFields,
  useFinishLoanSetup,
} from '#components/guapwise/LoanSetup';
import { CalculatorAmountInput } from '#components/mobile/transactions/CalculatorAmountInput';
import { CALCULATOR_KEYBOARD_HEIGHT } from '#components/mobile/transactions/CalculatorKeyboard';
import { validateAccountName } from '#components/util/accountValidation';
import { useAccounts } from '#hooks/useAccounts';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';
import { closeModal } from '#modals/modalsSlice';
import { saveSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

export function CreateLocalAccountModal() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isUsingServer = useSyncServerStatus() !== 'no-server';
  const { data: accounts = [] } = useAccounts();
  const [name, setName] = useState('');
  // GuapWise: pick the account's type; loans and tracking accounts stay
  // out of the budget.
  const [accountType, setAccountType] = useState<AccountType>('checking');
  const offbudget = isOffBudgetType(accountType);
  const typeLabels = useAccountTypeLabels();
  // GuapWise: loans ask a few more questions, like interest and payments.
  const isLoan =
    familyOf(accountType) === 'loan' && accountType !== 'pay-later';
  const [loanDraft, setLoanDraft] = useState(emptyLoanDraft);
  const finishLoanSetup = useFinishLoanSetup();
  const [balance, setBalance] = useState('0');
  const { isNarrowWidth } = useResponsive();
  const isCalculatorEnabled =
    useFeatureFlag('mobileCalculator') && isNarrowWidth;

  const [nameError, setNameError] = useState(null);
  const [balanceError, setBalanceError] = useState(false);

  const validateBalance = balance => !isNaN(parseFloat(balance));

  const validateAndSetName = (name: string) => {
    const nameError = validateAccountName(name, '', accounts);
    if (nameError) {
      setNameError(nameError);
    } else {
      setName(name);
      setNameError(null);
    }
  };

  const createAccount = useCreateAccountMutation();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nameError = validateAccountName(name, '', accounts);

    const balanceError = !validateBalance(balance);
    setBalanceError(balanceError);

    if (!nameError && !balanceError) {
      const typed = toRelaxedNumber(balance);
      createAccount.mutate(
        {
          name,
          // What a loan still owes is a debt, even when typed as positive.
          balance: isLoan ? -Math.abs(typed) : typed,
          offBudget: offbudget,
        },
        {
          onSuccess: async id => {
            await dispatch(
              saveSyncedPrefs({
                prefs: { [`guapwise-account-type-${id}`]: accountType },
              }),
            );
            if (isLoan) {
              await finishLoanSetup(id, name, loanDraft);
            }
            dispatch(closeModal());
            void navigate('/accounts/' + id);
          },
        },
      );
    }
  };
  return (
    <Modal
      name="add-local-account"
      wrapperProps={{
        // Keeps the whole form, down to its buttons, above the open keypad
        style: isCalculatorEnabled
          ? { paddingBottom: CALCULATOR_KEYBOARD_HEIGHT }
          : undefined,
      }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={
              <ModalTitle
                title={
                  isUsingServer ? t('Create Local Account') : t('Add account')
                }
                shrinkOnOverflow
              />
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View data-guide="account-form">
            {!isUsingServer && (
              <Text
                style={{
                  color: theme.pageTextSubdued,
                  lineHeight: 1.5,
                  marginBottom: 15,
                }}
              >
                <Trans>
                  You can{' '}
                  <GuideLink to="bring-transactions">
                    import a file from your bank
                  </GuideLink>{' '}
                  afterwards.
                </Trans>
              </Text>
            )}
            <Form onSubmit={onSubmit}>
              <InlineField label={t('Name')} width="100%">
                <InitialFocus>
                  <Input
                    name="name"
                    value={name}
                    placeholder={t('Such as My bank or Cash')}
                    onChangeValue={setName}
                    onUpdate={value => {
                      const name = value.trim();
                      validateAndSetName(name);
                    }}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                </InitialFocus>
              </InlineField>
              {nameError && (
                <FormError style={{ marginLeft: 75, color: theme.warningText }}>
                  {nameError}
                </FormError>
              )}

              <InlineField label={t('Type')} width="100%">
                <select
                  name="type"
                  aria-label={t('Account type')}
                  value={accountType}
                  onChange={event => {
                    const value = event.target.value;
                    if (isAccountType(value)) setAccountType(value);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 32,
                    padding: '0 8px',
                    borderRadius: 10,
                    border: `1px solid ${theme.formInputBorder}`,
                    background: theme.formInputBackground,
                    color: theme.formInputText,
                    font: 'inherit',
                    colorScheme: 'dark',
                  }}
                >
                  {ACCOUNT_FAMILIES.map(family => (
                    <optgroup key={family} label={typeLabels.families[family]}>
                      {ACCOUNT_TYPES[family].map(type => (
                        <option key={type} value={type}>
                          {typeLabels.types[type]}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </InlineField>
              <Text
                style={{
                  display: 'block',
                  textAlign: 'right',
                  fontSize: '0.8em',
                  color: theme.pageTextLight,
                  margin: '3px 0 10px',
                }}
              >
                {offbudget ? (
                  <Trans>
                    Followed outside the budget. It can later switch to any
                    other loan or tracking type.
                  </Trans>
                ) : (
                  <Trans>
                    Money you budget with. It can later switch to any other
                    budget account type.
                  </Trans>
                )}
              </Text>

              {isLoan && (
                <LoanSetupFields draft={loanDraft} onChange={setLoanDraft} />
              )}

              <InlineField
                label={isLoan ? t('Owed') : t('Balance')}
                width="100%"
              >
                {isCalculatorEnabled ? (
                  <CalculatorAmountInput
                    variant="signed"
                    value={toRelaxedNumber(balance)}
                    // Whole cents with two decimals read the same in every
                    // number format
                    onChange={amount =>
                      setBalance(
                        integerToAmount(amountToInteger(amount)).toFixed(2),
                      )
                    }
                    style={{ flex: 1 }}
                  />
                ) : (
                  <Input
                    name="balance"
                    inputMode="decimal"
                    value={balance}
                    onChangeValue={setBalance}
                    onUpdate={value => {
                      const balance = value.trim();
                      setBalance(balance);
                      if (validateBalance(balance) && balanceError) {
                        setBalanceError(false);
                      }
                    }}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                )}
              </InlineField>
              {(accountType === 'credit-card' ||
                accountType === 'line-of-credit') && (
                <Text
                  style={{
                    display: 'block',
                    textAlign: 'right',
                    fontSize: '0.8em',
                    color: theme.pageTextLight,
                    margin: '3px 0 0',
                  }}
                >
                  <Trans>
                    If you owe money on it, start with a minus: -250.
                  </Trans>
                </Text>
              )}
              {balanceError && (
                <FormError style={{ marginLeft: 75, color: theme.warningText }}>
                  <Trans>Type the balance as a number, such as 250.</Trans>
                </FormError>
              )}

              <ModalButtons>
                <Button onPress={() => state.close()}>
                  {isUsingServer ? <Trans>Back</Trans> : <Trans>Cancel</Trans>}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  style={{ marginLeft: 10 }}
                >
                  <Trans>Create</Trans>
                </Button>
              </ModalButtons>
            </Form>
          </View>
        </>
      )}
    </Modal>
  );
}
