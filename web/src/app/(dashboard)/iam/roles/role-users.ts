/**
 * The users of a role, as the role pages show them.
 *
 * The pinned SDK names no endpoint for the users of a role: each user of
 * `iam.listUsers` carries `roles`, the IDs of the roles it holds, as the user
 * pages read them. The list is paged, so a count is only known once every
 * page is read; when a page cannot be read, or the answers do not show that
 * the list is complete, the count is not known and no number is shown.
 */
import type {
  ApiResponse,
  IAMUser,
  ListIAMUsersRequest,
  ListIAMUsersResponse,
} from 'trusted-platform-sdk';

/** The capability the users page checks for the same call. */
export const LIST_USERS_OP = 'GET /api/v1/iam/tenants/{tenant}/users';

/** Users asked for per page. */
export const USERS_PAGE_SIZE = 100;

/** Pages read at most; a longer list is reported as not read. */
export const USERS_MAX_PAGES = 100;

export interface AllUsers {
  users: IAMUser[];
}

type ListUsers = (request: ListIAMUsersRequest) => Promise<ApiResponse<ListIAMUsersResponse>>;

function failure(message: string, error?: ApiResponse<unknown>['error']): ApiResponse<AllUsers> {
  return { success: false, error: error ?? { code: 'USERS_INCOMPLETE', message } };
}

function knownNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** What one read of the whole user list found. */
export interface UserListRead {
  /** The users read, from every page that could be read. */
  users: IAMUser[];
  /** True only when the answers show that these are all the users. */
  complete: boolean;
  /** Why the list is not known to be complete; set when `complete` is false. */
  reason?: string;
  /** The server's error, when a page was refused. */
  error?: ApiResponse<unknown>['error'];
}

/**
 * Reads every page of the user list and keeps what it read. The list is
 * complete only when the pages reached the total the server gave, or, when
 * it gave none, a page came back empty. A server may send fewer users per
 * page than asked for, so a short page alone does not end the list. When a
 * page cannot be read, the users of the pages before it are kept, with the
 * reason the list is not complete.
 */
export async function readAllUsers(
  listUsers: ListUsers,
  tenantId: string,
  pageSize: number = USERS_PAGE_SIZE,
  maxPages: number = USERS_MAX_PAGES,
): Promise<UserListRead> {
  const byId = new Map<string, IAMUser>();
  const stop = (reason: string, error?: ApiResponse<unknown>['error']): UserListRead => ({
    users: [...byId.values()],
    complete: false,
    reason,
    ...(error ? { error } : {}),
  });
  for (let page = 1; page <= maxPages; page++) {
    let answer: ApiResponse<ListIAMUsersResponse>;
    try {
      answer = await listUsers({ tenantId, page, pageSize });
    } catch (err) {
      return stop(err instanceof Error ? err.message : 'The users could not be read');
    }
    if (!answer?.success) {
      return stop(answer?.error?.message || 'The users could not be read', answer?.error);
    }
    const users = answer.data?.users;
    if (!Array.isArray(users)) {
      return stop('The server sent no user list');
    }
    const before = byId.size;
    for (const user of users) {
      if (user && typeof user.id === 'string') byId.set(user.id, user);
    }
    const total = knownNumber(answer.data?.pagination?.totalItems) ?? knownNumber(answer.data?.total);
    if (total !== undefined && byId.size >= total) {
      return { users: [...byId.values()], complete: true };
    }
    if (byId.size === before) {
      // A page with nothing new ends the list. Without a total, only an
      // empty page shows the end: a page that repeats users may be a server
      // that ignores the page asked for. With a total, the list fell short.
      if (total === undefined && users.length === 0) {
        return { users: [...byId.values()], complete: true };
      }
      return stop('The user list ended before every user was read');
    }
  }
  return stop('The user list is longer than the console reads');
}

/**
 * Reads every page of the user list. Answers success only when the list is
 * known to be complete (see readAllUsers); otherwise a failure with the
 * server's error or the reason, and no users.
 */
export async function listAllUsers(
  listUsers: ListUsers,
  tenantId: string,
  pageSize: number = USERS_PAGE_SIZE,
  maxPages: number = USERS_MAX_PAGES,
): Promise<ApiResponse<AllUsers>> {
  const read = await readAllUsers(listUsers, tenantId, pageSize, maxPages);
  if (read.complete) return { success: true, data: { users: read.users } };
  return failure(read.error ? 'The users could not be read' : read.reason || 'The users could not be read', read.error);
}

/** The users that hold the role with this ID. */
export function usersWithRole(users: readonly IAMUser[], roleId: string): IAMUser[] {
  return users.filter((user) => Array.isArray(user.roles) && user.roles.includes(roleId));
}

/** The number of users that hold each of these roles, by role ID. */
export function countUsersByRole(
  users: readonly IAMUser[],
  roleIds: readonly string[],
): Map<string, number> {
  const counts = new Map<string, number>(roleIds.map((id) => [id, 0]));
  for (const user of users) {
    for (const roleId of new Set(Array.isArray(user.roles) ? user.roles : [])) {
      const count = counts.get(roleId);
      if (count !== undefined) counts.set(roleId, count + 1);
    }
  }
  return counts;
}

/** The number of users that hold at least one of these roles; each counts once. */
export function countUsersWithAnyRole(users: readonly IAMUser[], roleIds: readonly string[]): number {
  const ids = new Set(roleIds);
  return users.filter((user) => Array.isArray(user.roles) && user.roles.some((id) => ids.has(id))).length;
}

/** What the role pages know of the users. */
export type RoleUsersState =
  | { status: 'loading' }
  | { status: 'unavailable'; reason: string }
  | { status: 'ready'; users: IAMUser[] };

/**
 * The state of the user read: loading while the capability or the users
 * load, unavailable when the session may not list users or the read failed.
 */
export function roleUsersState(input: {
  capsLoading: boolean;
  listCap: { enabled: boolean; reason?: string };
  isLoading: boolean;
  error?: { message?: string } | null;
  data?: AllUsers | null;
}): RoleUsersState {
  if (input.capsLoading) return { status: 'loading' };
  if (!input.listCap.enabled) {
    return { status: 'unavailable', reason: input.listCap.reason || 'This session may not list users' };
  }
  if (input.error) {
    return { status: 'unavailable', reason: input.error.message || 'The users could not be read' };
  }
  if (input.isLoading) return { status: 'loading' };
  if (!input.data || !Array.isArray(input.data.users)) return { status: 'loading' };
  return { status: 'ready', users: input.data.users };
}
