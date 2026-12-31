import { MemoryRouter } from 'react-router';

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestAppStore, TestProviders } from '#mocks';

import { MOBILE_NAV_HEIGHT, MobileNavTabs } from './MobileNavTabs';

let mockIsNarrowWidth = true;

vi.mock('@actual-app/components/hooks/useResponsive', () => ({
  useResponsive: () => ({ isNarrowWidth: mockIsNarrowWidth }),
}));

function show(path = '/budget') {
  const store = createTestAppStore();
  const { unmount } = render(
    <TestProviders store={store}>
      <MemoryRouter initialEntries={[path]}>
        <MobileNavTabs />
      </MemoryRouter>
    </TestProviders>,
  );
  return { store, unmount };
}

describe('MobileNavTabs', () => {
  beforeEach(() => {
    mockIsNarrowWidth = true;
  });

  it('keeps notifications above the bar while it is there', () => {
    const { store, unmount } = show();
    expect(store.getState().notifications.inset?.bottom).toBeGreaterThan(
      MOBILE_NAV_HEIGHT,
    );
    unmount();
    expect(store.getState().notifications.inset).toEqual({});
  });

  it('shows nothing on wide screens', () => {
    mockIsNarrowWidth = false;
    const { store } = show();
    expect(store.getState().notifications.inset).toEqual({});
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('has the four places and the add button, and marks where you are', () => {
    show('/accounts');
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([
      'Budget',
      'Accounts',
      'Insights',
      'More',
    ]);
    expect(
      screen
        .getByRole('link', { name: 'Accounts' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen.getByRole('button', { name: 'Add a transaction' }),
    ).toBeTruthy();
  });
});
