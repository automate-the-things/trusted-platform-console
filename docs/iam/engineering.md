# Identity and access: engineering

> **Status: NORMATIVE** · Scope: the sign-in, account security and IAM routes, their calls and limits in `web/src` · Last verified: 2026-12-28
> Conflicts with this document are defects. Fix them here first.

Administration pages are under `web/src/app/(dashboard)/iam/`; account security is `web/src/app/(dashboard)/account/security/`; sign-in is `web/src/app/auth/`. Forms and cards are in `web/src/components/features/iam/` and `web/src/components/security/`. Gating, dynamic routes and the session are common to all features: see [web/README.md](../../web/README.md). Tenant administration is in [Tenants](../tenants/engineering.md).

## Administration routes and calls

Gates are relative to `/api/v1/iam/tenants/{tenant}`. Where the table says "per operation", the gate is `GET` or `POST` on the collection, or `GET`, `PUT` or `DELETE` on the item.

| Route | SDK call | Gate |
|---|---|---|
| `/iam/users` | `listUsers`, `listRoles`, `createUser`, `deleteUser` | per operation |
| `/iam/users/[id]` | `getUser`, `listRoles`, `updateUser` | per operation |
| | `revokeRole` | `DELETE /users/{id}/roles/{role}` |
| `/iam/roles` | `listRoles`, `deleteRole` | per operation |
| `/iam/roles/new`, `/iam/roles/[id]` | `createRole`; `getRole`, `updateRole` | per operation |
| `/iam/groups` | `listGroups`, `deleteGroup` | per operation |
| `/iam/groups/new` | `createGroup` | per operation |
| `/iam/groups/[id]` | `getGroup`, `updateGroup` (only the changed name or description; a cleared description is sent as `''`), `deleteGroup` | per operation |
| | `addGroupMember`, `removeGroupMember` | `POST`, `DELETE /groups/{id}/members/{user}` |
| `/iam/policies` | `listPolicies`, `deletePolicy` | per operation |
| `/iam/policies/new` | `validatePolicy`, `createPolicy` | `POST /policies/validate`, `POST /policies` |
| `/iam/policies/[name]` | `getPolicy`, `updatePolicy`, `deletePolicy` | per operation |
| | `validatePolicy`, `testPolicy` | `POST /policies/validate`, `POST /policies/test` |
| `/iam/apps`, `/iam/tokens` | `listApps`, `deleteApp`, `rotateAppSecret` | `POST /apps/{id}/rotate` for rotation |
| `/iam/apps/new`, `/iam/tokens` | `registerApp` | per operation |
| `/iam/apps/[clientId]` | `getApp`, `updateApp`, `deleteApp`, `rotateAppSecret` | `POST /apps/{id}/rotate` for rotation |
| `/iam/permissions` | `listGroups`, `listPolicies`, `listRoles`, `getUser`, `checkPermission` | `POST /permissions/check` for the check |

## Sign-in and account calls

These do not all go through SDK services.

| Area | Endpoint |
|---|---|
| Passkey registration | `POST /api/v1/webauthn/registration/begin`, `/finish` |
| Passkey login | `POST /api/v1/webauthn/login/begin`, `/finish` |
| Client certificate login | `POST /api/v1/login`; availability from `HEAD /api/v1/auth/mtls/probe` |
| Factors | `/api/v1/users/{id}/factors` and, below it, `/{factor_id}`, `/{factor_id}/rotate`, `/{factor_id}/label`, `/mtls/issue-cert` |
| Adding a FIDO2 factor | `POST /api/v1/webauthn/register/begin` |
| Two-factor policy | `PUT /api/v1/tenants/{id}/security/mfa-policy` |

The factor calls are raw requests in `web/src/utils/auth-factors-api.ts` and `web/src/components/security/add-factor-wizard.tsx`.

## Invariants

- The console shows an application secret only after `registerApp` or `rotateAppSecret`.
- `updatePolicy` sends only the changed fields among description, priority and labels. The policy's rules are read only.
- `/iam/groups/[id]` shows members that the server did not return as unavailable, not as an empty list. `/iam/permissions` marks a list that failed to load.
- `/iam/users` reads every page of `listUsers` (`readAllUsers` in `web/src/app/(dashboard)/iam/roles/role-users.ts`, same limits as the role pages). When the read stops early it keeps the users already read, says the list is not complete with the reason, and shows the total as **At least** that number.
- Bulk delete on `/iam/users` checks each `deleteUser` result. It reports how many deletes failed with the server's reasons, and reads the list again after every bulk delete.
- A 501, or a 503 with the reason `SERVICE_NOT_CONFIGURED`, disables only the control that received it, with the server's message. This covers group members, group edit, application rename, permission check and policy validation. See `web/src/lib/backend-unavailable.ts`.

## Error semantics

The SDK reports an HTTP refusal as a response with `success: false`; it does not throw. A page that calls it directly must look at each result, also when it awaits several calls at once.

## Known limits

- The server sends no user status. `/iam/users` shows no status column, status filter or active and pending counts, and **Disable** is always off.
- `/iam/users/[id]` always shows empty direct permissions and activity.
- `/iam/roles` and `/iam/roles/[id]` find the users of a role by reading every page of `iam.listUsers` and matching each user's `roles` (role IDs) to the role, in `web/src/app/(dashboard)/iam/roles/role-users.ts`. The SDK names no call for the users of one role, so each page load reads the whole user list. A count is shown only when the list is known to be complete: the pages reach the `total` (or `pagination.totalItems`) the server sends, or, without a total, a page comes back empty. The pages ask for 100 users at a time and read at most 100 pages; a longer list counts as not read. While the users load, the pages show `…`; when the session may not list users (`GET /api/v1/iam/tenants/{tenant}/users` is off) or a page is refused, they show **Unknown** with the reason, never 0, and the role stays usable. The list's **Users with a role** tile counts a user with several roles once. The SDK lists no permission catalogue, so the edit form on `/iam/roles/[id]` takes the permissions as comma-separated text, as `/iam/roles/new` does: entries are trimmed, empty and repeated ones are dropped, and Save sends the full list the field shows (an emptied field sends an empty list).
- The lists on `/iam/groups` and `/iam/permissions` show 0 members when the server returned none.
- `/iam/groups/[id]` edits only the name and description; the group ID cannot change.
- The pinned server release leaves the description out of the group read (`getGroup`), while create and update store it and send it back. After a reload `/iam/groups/[id]` shows no description and an empty Description field, even when the group has one. The real-server test `web/e2e/real-server/iam-group-edit.spec.ts` reads a new group through the SDK first; when the read has no description, it skips only the check that a description survives a reload and names this limit as the reason. The PUT bodies, the responses and the renamed group after a reload are still checked.
- The pinned server release answers a group update with an empty description (`''`) with success and the old description, so a description cannot be cleared. `/iam/groups/[id]` shows the description the server answered. The real-server test checks that the page shows that answer and notes the limit.
- `/iam/policies/new` builds a policy with one rule. No page edits the rules afterwards.
- `/iam/permissions`, `/account/security` and `/auth/login` have no navigation entry.

## Tests

Unit tests sit beside the pages and components. Browser tests are in `web/e2e/`. See [web/docs/testing.md](../../web/docs/testing.md).
