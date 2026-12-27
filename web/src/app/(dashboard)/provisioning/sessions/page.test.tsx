import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ProvisioningSessionsPage from './page';

const LIST_OP = 'GET /api/v1/provisioning/sessions';
const FULFILL_OP = 'POST /api/v1/provisioning/sessions/{sessionID}/fulfill';
const TEMPLATES_OP = 'GET /api/v1/device/templates';

type Answer = { enabled: boolean; reason?: string };

const { push, toast, refetch, sessionsState, sessionsArgs, templatesState, templatesArgs, caps } = vi.hoisted(() => ({
  push: vi.fn(),
  toast: vi.fn(),
  refetch: vi.fn(),
  sessionsState: { result: {} as Record<string, unknown> },
  sessionsArgs: [] as unknown[],
  templatesState: { result: {} as Record<string, unknown> },
  templatesArgs: [] as unknown[],
  caps: {
    loading: false,
    capability: (_op: string): { enabled: boolean; reason?: string } => ({ enabled: true }),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/hooks', () => ({
  useToast: () => ({ toast }),
  useProvisioningSessions: (...args: unknown[]) => {
    sessionsArgs.push(args[0]);
    return sessionsState.result;
  },
  useDeviceTemplates: (...args: unknown[]) => {
    templatesArgs.push(args[2]);
    return templatesState.result;
  },
}));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: caps.loading,
    error: undefined,
    capability: (op: string) => caps.capability(op),
  }),
}));

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div role="menu">{children}</div>,
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({
    children,
    onClick,
    disabled,
    title,
  }: {
    children: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    title?: string;
  }) => (
    <div role="menuitem" onClick={onClick} aria-disabled={disabled} title={title}>
      {children}
    </div>
  ),
}));

const pending = {
  id: 'sess-1',
  ek_serial: 'EK-1',
  mac_address: '02:00:00:00:00:01',
  fulfilled: false,
  created_at: '2026-11-01T00:00:00Z',
  expires_at: '2099-01-01T00:00:00Z',
};

function setCaps(answers: Record<string, Answer>) {
  caps.capability = (op: string) => answers[op] ?? { enabled: true };
}

function setSessions(overrides: Record<string, unknown> = {}) {
  sessionsState.result = {
    sessions: [pending],
    isLoading: false,
    error: null,
    refetch,
    fulfill: { mutateAsync: vi.fn(), isLoading: false },
    ...overrides,
  };
}

const templatesRefetch = vi.fn();

function setTemplates(overrides: Record<string, unknown> = {}) {
  templatesState.result = {
    templates: [],
    isLoading: false,
    error: null,
    refetch: templatesRefetch,
    ...overrides,
  };
}

beforeEach(() => {
  push.mockReset();
  toast.mockReset();
  refetch.mockReset();
  templatesRefetch.mockReset();
  sessionsArgs.length = 0;
  templatesArgs.length = 0;
  setTemplates();
  caps.loading = false;
  setCaps({});
  setSessions();
});

afterEach(() => {
  cleanup();
});

function menuItem(name: string): HTMLElement {
  return screen.getByRole('menuitem', { name: new RegExp(name) });
}

describe('ProvisioningSessionsPage capability gate', () => {
  it('withholds Refresh when the server does not offer the session list', () => {
    setCaps({ [LIST_OP]: { enabled: false, reason: 'not-configured: provisioning' } });
    render(<ProvisioningSessionsPage />);

    const refresh = screen.getByRole('button', { name: /Refresh/ });
    expect((refresh as HTMLButtonElement).disabled).toBe(true);
    expect(refresh.getAttribute('title')).toBe('not-configured: provisioning');
    expect(refresh.getAttribute('data-capability-op')).toBe(LIST_OP);
    fireEvent.click(refresh);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('withholds the row Assign Template when the server does not offer the fulfil', () => {
    setCaps({ [FULFILL_OP]: { enabled: false, reason: 'unimplemented' } });
    render(<ProvisioningSessionsPage />);

    const assign = menuItem('Assign Template');
    expect(assign.getAttribute('aria-disabled')).toBe('true');
    expect(assign.getAttribute('title')).toBe('unimplemented');
    fireEvent.click(assign);
    expect(screen.queryByText('Assign Template to Session')).toBeNull();

    fireEvent.click(menuItem('View Session'));
    expect(push).toHaveBeenCalledWith('/provisioning/sessions/sess-1');
  });

  it('shows the not-enabled notice, not a load error, when the server does not offer the list', () => {
    setCaps({ [LIST_OP]: { enabled: false, reason: 'not-configured: provisioning' } });
    setSessions({ error: new Error('boom') });
    render(<ProvisioningSessionsPage />);

    expect(screen.getByTestId('sessions-not-enabled').textContent).toContain(
      'not-configured: provisioning',
    );
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull();
    expect(screen.queryByText('boom')).toBeNull();
  });

  it('leaves the controls on when the server offers them', () => {
    render(<ProvisioningSessionsPage />);
    expect(screen.getByTestId('provisioning-session-sess-1')).not.toBeNull();

    const refresh = screen.getByRole('button', { name: /Refresh/ });
    expect((refresh as HTMLButtonElement).disabled).toBe(false);
    expect(refresh.getAttribute('data-capability-enabled')).toBe('true');

    const assign = menuItem('Assign Template');
    expect(assign.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(assign);
    expect(screen.queryByText('Assign Template to Session')).not.toBeNull();
  });
});

// #2036: the mocked e2e/provisioning.spec.ts row cases moved here; the
// real-server harness holds no sessions until a device boots, so its row
// loop in provisioning-sessions.spec.ts runs only when rows exist.
describe('ProvisioningSessionsPage rows', () => {
  it('shows the snake_case fields of an unexpired, unfulfilled session as Pending', () => {
    render(<ProvisioningSessionsPage />);

    const row = screen.getByTestId('provisioning-session-sess-1');
    expect(within(row).getByText('EK-1')).toBeTruthy();
    expect(within(row).getByText('02:00:00:00:00:01')).toBeTruthy();
    expect(within(row).getByText('Pending')).toBeTruthy();
    expect(within(row).queryByText('Expired')).toBeNull();
    expect(row.textContent).not.toContain('Invalid Date');
  });

  it('shows a session past its expires_at as Expired', () => {
    setSessions({ sessions: [{ ...pending, expires_at: '2020-01-01T00:00:00Z' }] });
    render(<ProvisioningSessionsPage />);

    const row = screen.getByTestId('provisioning-session-sess-1');
    expect(within(row).getByText('Expired')).toBeTruthy();
    expect(within(row).queryByText('Pending')).toBeNull();
  });
});

function recordedEnabled(): unknown[] {
  return sessionsArgs.map((opts) => (opts as { enabled?: unknown } | undefined)?.enabled);
}

describe('ProvisioningSessionsPage list capability', () => {
  const listOff = { [LIST_OP]: { enabled: false, reason: 'not-configured: provisioning' } };

  it('does not ask for the list when the server does not offer it', () => {
    setCaps(listOff);
    render(<ProvisioningSessionsPage />);

    expect(sessionsArgs.length).toBeGreaterThan(0);
    expect(recordedEnabled().every((v) => v === false)).toBe(true);
  });

  it('shows the not-enabled notice with the reason', () => {
    setCaps(listOff);
    render(<ProvisioningSessionsPage />);

    expect(screen.getByTestId('sessions-not-enabled').textContent).toContain(
      'not-configured: provisioning',
    );
    expect(screen.queryByTestId('provisioning-session-sess-1')).toBeNull();
    expect(screen.queryByText('No provisioning sessions found')).toBeNull();
  });

  it('does not poll when the list is off', () => {
    vi.useFakeTimers();
    try {
      setCaps(listOff);
      render(<ProvisioningSessionsPage />);
      vi.advanceTimersByTime(30_000);
      expect(refetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('polls every 10 seconds when the list is on', () => {
    vi.useFakeTimers();
    try {
      render(<ProvisioningSessionsPage />);
      expect(sessionsArgs.length).toBeGreaterThan(0);
      expect(recordedEnabled().every((v) => v === true)).toBe(true);
      vi.advanceTimersByTime(10_000);
      expect(refetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for the capability answer before asking', () => {
    caps.loading = true;
    render(<ProvisioningSessionsPage />);

    expect(sessionsArgs.length).toBeGreaterThan(0);
    expect(recordedEnabled().every((v) => v === false)).toBe(true);
    expect(screen.queryByTestId('sessions-not-enabled')).toBeNull();
  });
});

// #14: a failed read is not an empty answer, and it does not wipe what was read.
describe('ProvisioningSessionsPage read failures', () => {
  // An SDK refusal is a plain object, not an Error.
  const refusal = { code: 'FORBIDDEN', message: 'role viewer may not list sessions' };

  function openAssign() {
    fireEvent.click(menuItem('Assign Template'));
    expect(screen.queryByText('Assign Template to Session')).not.toBeNull();
  }

  it('keeps the last good rows and an open Assign dialog after a failed refresh, with the error above', () => {
    const { rerender } = render(<ProvisioningSessionsPage />);
    openAssign();

    setSessions({ error: refusal });
    rerender(<ProvisioningSessionsPage />);

    expect(screen.getByTestId('sessions-error-message').textContent).toBe(
      'role viewer may not list sessions',
    );
    expect(screen.getByTestId('provisioning-session-sess-1')).not.toBeNull();
    expect(screen.queryByText('Assign Template to Session')).not.toBeNull();

    // The open dialog hides the page behind it from the accessibility tree.
    fireEvent.click(
      within(screen.getByTestId('sessions-error')).getByRole('button', { name: /Retry/, hidden: true }),
    );
    expect(refetch).toHaveBeenCalled();
  });

  it('shows a failed first read as an error, never as no sessions', () => {
    setSessions({ sessions: [], error: refusal });
    render(<ProvisioningSessionsPage />);

    expect(screen.getByTestId('sessions-error-message').textContent).toBe(
      'role viewer may not list sessions',
    );
    expect(screen.queryByText('No provisioning sessions found')).toBeNull();
  });

  it('shows a failed template read in the Assign dialog with Retry, never as no templates', () => {
    setTemplates({ error: { message: 'template store down' } });
    render(<ProvisioningSessionsPage />);
    openAssign();

    const alert = screen.getByTestId('assign-templates-error');
    expect(alert.textContent).toContain('template store down');
    expect(screen.queryByText(/Create a template first/)).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: /Retry/ }));
    expect(templatesRefetch).toHaveBeenCalled();
  });

  it('says why templates are not offered and asks for none', () => {
    setCaps({ [TEMPLATES_OP]: { enabled: false, reason: 'not-configured: templates' } });
    render(<ProvisioningSessionsPage />);
    openAssign();

    expect(screen.getByTestId('assign-templates-not-enabled').textContent).toContain(
      'not-configured: templates',
    );
    expect(templatesArgs.length).toBeGreaterThan(0);
    expect(templatesArgs.every((o) => (o as { enabled?: unknown } | undefined)?.enabled === false)).toBe(true);
  });
});
