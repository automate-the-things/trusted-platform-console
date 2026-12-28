// #11: the role pages count and list the users of a role from every page of
// the user list. The fake list answers in the shape the pinned SDK reads:
// ApiResponse<ListIAMUsersResponse>, i.e. { data: { users, total, pagination } }.
import type { IAMUser, ListIAMUsersRequest } from 'trusted-platform-sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  countUsersByRole,
  countUsersWithAnyRole,
  listAllUsers,
  readAllUsers,
  roleUsersState,
  usersWithRole,
} from './role-users';

function user(id: string, roles: string[]): IAMUser {
  return {
    id,
    tenantId: 't-1',
    email: `${id}@example.com`,
    name: id,
    roles,
    groups: [],
    mfaVerified: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

// A server that pages: `page` and `pageSize` select the slice; `total` and
// `pagination` describe the whole list unless told to leave them out.
function pagedServer(all: IAMUser[], opts: { withTotals?: boolean } = {}) {
  const withTotals = opts.withTotals ?? true;
  return vi.fn(async (request: ListIAMUsersRequest) => {
    const page = request.page ?? 1;
    const size = request.pageSize ?? 50;
    const users = all.slice((page - 1) * size, page * size);
    return {
      success: true,
      data: withTotals
        ? {
            users,
            total: all.length,
            timestamp: '2026-01-01T00:00:00Z',
            pagination: {
              page,
              pageSize: size,
              totalPages: Math.ceil(all.length / size) || 1,
              totalItems: all.length,
            },
          }
        : ({ users, timestamp: '2026-01-01T00:00:00Z' } as unknown as { users: IAMUser[]; total: number; timestamp: string }),
    };
  });
}

describe('listAllUsers', () => {
  it('reads every page, so a user on the second page is counted', async () => {
    const all = [user('a', ['r1']), user('b', []), user('c', ['r1', 'r2'])];
    const listUsers = pagedServer(all);

    const answer = await listAllUsers(listUsers, 't-1', 2);

    expect(answer.success).toBe(true);
    expect(answer.data?.users.map((u) => u.id)).toEqual(['a', 'b', 'c']);
    expect(listUsers.mock.calls.map(([r]) => [r.tenantId, r.page, r.pageSize])).toEqual([
      ['t-1', 1, 2],
      ['t-1', 2, 2],
    ]);
    expect(usersWithRole(answer.data!.users, 'r1').map((u) => u.id)).toEqual(['a', 'c']);
  });

  it('reads on when the server sends fewer users per page than asked for', async () => {
    const server = pagedServer([user('a', ['r1']), user('b', []), user('c', ['r1'])]);
    // The server caps its pages at two users, whatever the console asks.
    const listUsers = vi.fn((request: ListIAMUsersRequest) => server({ ...request, pageSize: 2 }));

    const answer = await listAllUsers(listUsers, 't-1');

    expect(answer.success).toBe(true);
    expect(usersWithRole(answer.data!.users, 'r1').map((u) => u.id)).toEqual(['a', 'c']);
    expect(listUsers).toHaveBeenCalledTimes(2);
  });

  it('reads until an empty page when the server gives no total', async () => {
    const listUsers = pagedServer([user('a', []), user('b', []), user('c', [])], { withTotals: false });

    const answer = await listAllUsers(listUsers, 't-1', 2);

    expect(answer.success).toBe(true);
    expect(answer.data?.users).toHaveLength(3);
    expect(listUsers).toHaveBeenCalledTimes(3);
  });

  it('fails when, without a total, a page repeats the users before it', async () => {
    const listUsers = vi.fn(async () => ({
      success: true,
      data: { users: [user('a', [])], timestamp: '2026-01-01T00:00:00Z' } as never,
    }));

    expect((await listAllUsers(listUsers, 't-1', 1)).success).toBe(false);
  });

  it('fails when a later page is refused, rather than count the first page', async () => {
    const all = [user('a', ['r1']), user('b', ['r1'])];
    const server = pagedServer(all);
    const listUsers = vi.fn(async (request: ListIAMUsersRequest) =>
      request.page === 2
        ? { success: false, error: { code: 'FORBIDDEN', message: 'forbidden', status: 403 } }
        : server(request),
    );

    const answer = await listAllUsers(listUsers, 't-1', 1);

    expect(answer.success).toBe(false);
    expect(answer.error?.message).toBe('forbidden');
    expect(answer.data).toBeUndefined();
  });

  it('fails when the server ignores the page and repeats the first one', async () => {
    const first = [user('a', ['r1']), user('b', ['r1'])];
    const listUsers = vi.fn(async () => ({
      success: true,
      data: { users: first, total: 5, timestamp: '2026-01-01T00:00:00Z' },
    }));

    const answer = await listAllUsers(listUsers, 't-1', 2);

    expect(answer.success).toBe(false);
  });

  it('fails when the pages end before the total', async () => {
    const listUsers = vi.fn(async () => ({
      success: true,
      data: { users: [user('a', [])], total: 4, timestamp: '2026-01-01T00:00:00Z' },
    }));

    expect((await listAllUsers(listUsers, 't-1', 2)).success).toBe(false);
  });

  it('fails when the list is longer than it reads', async () => {
    const listUsers = pagedServer([user('a', []), user('b', []), user('c', [])]);

    expect((await listAllUsers(listUsers, 't-1', 1, 2)).success).toBe(false);
  });

  it('fails when the call throws or sends no list', async () => {
    const throws = vi.fn(async () => {
      throw new Error('network down');
    });
    const empty = vi.fn(async () => ({ success: true, data: {} as never }));

    expect((await listAllUsers(throws, 't-1')).error?.message).toBe('network down');
    expect((await listAllUsers(empty, 't-1')).success).toBe(false);
  });
});

describe('readAllUsers', () => {
  it('keeps the users of the pages before a refused page, with the reason', async () => {
    const server = pagedServer([user('a', []), user('b', []), user('c', [])]);
    const listUsers = vi.fn(async (request: ListIAMUsersRequest) =>
      request.page === 2
        ? { success: false, error: { code: 'FORBIDDEN', message: 'forbidden', status: 403 } }
        : server(request),
    );

    const read = await readAllUsers(listUsers, 't-1', 1);

    expect(read.complete).toBe(false);
    expect(read.users.map((u) => u.id)).toEqual(['a']);
    expect(read.reason).toBe('forbidden');
    expect(read.error?.code).toBe('FORBIDDEN');
  });

  it('is complete with every user when every page is read', async () => {
    const read = await readAllUsers(pagedServer([user('a', []), user('b', [])]), 't-1', 1);

    expect(read).toEqual({ users: [user('a', []), user('b', [])], complete: true });
  });
});

describe('counting', () => {
  const users = [user('a', ['r1', 'r2']), user('b', ['r1']), user('c', ['r3']), user('d', [])];

  it('counts the users of each role by role ID', () => {
    expect(Object.fromEntries(countUsersByRole(users, ['r1', 'r2', 'r9']))).toEqual({ r1: 2, r2: 1, r9: 0 });
  });

  it('counts a user with two of the roles once', () => {
    expect(countUsersWithAnyRole(users, ['r1', 'r2'])).toBe(2);
    expect(countUsersWithAnyRole(users, ['r1', 'r2', 'r3'])).toBe(3);
  });

  it('matches role IDs, not role names', () => {
    expect(usersWithRole([user('a', ['Admin'])], 'r1')).toEqual([]);
  });
});

describe('roleUsersState', () => {
  const on = { enabled: true };
  const data = { users: [user('a', ['r1'])] };

  it('loads while the capability or the users load', () => {
    expect(roleUsersState({ capsLoading: true, listCap: on, isLoading: false })).toEqual({ status: 'loading' });
    expect(roleUsersState({ capsLoading: false, listCap: on, isLoading: true })).toEqual({ status: 'loading' });
  });

  it('is unavailable with the reason when the session may not list users', () => {
    expect(
      roleUsersState({ capsLoading: false, listCap: { enabled: false, reason: 'denied' }, isLoading: false, data }),
    ).toEqual({ status: 'unavailable', reason: 'denied' });
  });

  it('is unavailable when the read failed', () => {
    expect(
      roleUsersState({ capsLoading: false, listCap: on, isLoading: false, error: { message: 'forbidden' } }),
    ).toEqual({ status: 'unavailable', reason: 'forbidden' });
  });

  it('is ready with the users once read', () => {
    expect(roleUsersState({ capsLoading: false, listCap: on, isLoading: false, data })).toEqual({
      status: 'ready',
      users: data.users,
    });
  });
});
