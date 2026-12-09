import { sendCatch } from '@actual-app/core/platform/client/connection';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { TestProviders } from '#mocks';

import { EnableBankingExternalMsgModal } from './EnableBankingExternalMsgModal';

vi.mock('@actual-app/core/platform/client/connection', () => ({
  send: vi.fn(),
  sendCatch: vi.fn(),
}));

vi.mock('#hooks/useGlobalPref', () => ({
  useGlobalPref: () => [null],
}));

vi.mock('#hooks/useEnableBankingStatus', () => ({
  useEnableBankingStatus: () => ({
    configuredEnableBanking: true,
    isLoading: false,
  }),
}));

vi.mock('#components/util/localeToCountry', () => ({
  getCountryFromBrowser: () => 'DE',
}));

it('shows the reason when Enable Banking refuses to list banks', async () => {
  vi.mocked(sendCatch).mockResolvedValue({
    data: { error: 'Application is not active' },
    error: undefined,
  });

  render(
    <TestProviders>
      <EnableBankingExternalMsgModal
        onMoveExternal={vi.fn()}
        onSuccess={vi.fn()}
        onClose={vi.fn()}
      />
    </TestProviders>,
  );

  expect(
    await screen.findByText('Details: Application is not active'),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('Choose your bank:')).not.toBeInTheDocument();
});

it('shows the reason when the request for the bank list fails', async () => {
  vi.mocked(sendCatch).mockResolvedValue({
    data: undefined,
    error: { type: 'ServerError', message: 'network-failure' },
  });

  render(
    <TestProviders>
      <EnableBankingExternalMsgModal
        onMoveExternal={vi.fn()}
        onSuccess={vi.fn()}
        onClose={vi.fn()}
      />
    </TestProviders>,
  );

  expect(
    await screen.findByText('Details: network-failure'),
  ).toBeInTheDocument();
});

it('goes straight to the bank being reconnected', async () => {
  vi.mocked(sendCatch).mockResolvedValue({
    data: {
      aspsps: [
        { name: 'Revolut', country: 'FR' },
        { name: 'LCL', country: 'FR', maximum_consent_validity: 15552000 },
      ],
    },
    error: undefined,
  });
  const onMoveExternal = vi.fn().mockResolvedValue({ error: 'timeout' });

  render(
    <TestProviders>
      <EnableBankingExternalMsgModal
        preselectedBank={{ name: 'LCL', country: 'FR' }}
        onMoveExternal={onMoveExternal}
        onSuccess={vi.fn()}
        onClose={vi.fn()}
      />
    </TestProviders>,
  );

  const findLink = () =>
    screen.getByRole('button', { name: /Link bank in browser/ });
  await waitFor(() => expect(findLink()).toBeEnabled());
  await userEvent.click(findLink());

  expect(onMoveExternal).toHaveBeenCalledWith(
    expect.objectContaining({
      aspspId: 'LCL',
      country: 'FR',
      maxConsentValidity: 15552000,
    }),
  );
});
