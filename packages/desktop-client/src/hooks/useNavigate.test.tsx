import type { PropsWithChildren } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import type { NavigateOptions } from 'react-router';

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useNavigate } from './useNavigate';

function openAt(path: string) {
  const { result } = renderHook(
    () => ({ go: useNavigate(), path: useLocation().pathname }),
    {
      wrapper: ({ children }: PropsWithChildren) => (
        <MemoryRouter initialEntries={['/before', path]} initialIndex={1}>
          {children}
        </MemoryRouter>
      ),
    },
  );
  return {
    go: (to: string, options?: NavigateOptions) => {
      void act(() => void result.current.go(to, options));
    },
    path: () => result.current.path,
  };
}

describe('useNavigate', () => {
  it('stays on a screen that is opened again and again', () => {
    const app = openAt('/budget');
    app.go('/budget');
    app.go('/budget');
    app.go('/budget');
    expect(app.path()).toBe('/budget');
  });

  it('still goes back to the screen before', () => {
    const app = openAt('/budget');
    app.go('/payees');
    app.go('/payees');
    app.go('/budget');
    expect(app.path()).toBe('/budget');
    app.go('/payees');
    expect(app.path()).toBe('/payees');
  });

  it('goes back and forth between screens that replace each other', () => {
    const app = openAt('/accounts');
    app.go('/accounts/one');
    app.go('/accounts/two', { replace: true });
    app.go('/accounts/one', { replace: true });
    expect(app.path()).toBe('/accounts/one');
    app.go('/accounts');
    app.go('/before');
    expect(app.path()).toBe('/before');
  });
});
