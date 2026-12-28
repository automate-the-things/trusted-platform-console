# Tenants: engineering

> **Status: NORMATIVE** · Scope: the tenant administration, member list, invitation and quota routes, their calls and limits in `web/src` · Last verified: 2026-12-28
> Conflicts with this document are defects. Fix them here first.

Pages are `web/src/app/(dashboard)/iam/tenants/` and `web/src/app/(dashboard)/tenant/`. Components are in `web/src/components/features/tenant/`. Gating and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1`. For `/tenant/members` the table covers the reads and the invitation.

| Route | SDK call | Gate |
|---|---|---|
| `/iam/tenants` | `listTenants`, `createTenant` | `GET`, `POST /iam/tenants` |
| | `deleteTenant` | `DELETE /iam/tenants/{tenant}` |
| `/tenant` | `getTenant` | `GET /tenants/{id}` |
| | `listUsers` (every page, for the member count) | also `GET /iam/tenants/{tenant}/users` |
| | `createInitialAdminInvitation` | `POST /tenants/{id}/initial-admin-invitation` |
| `/tenant/members` | `listUsers` | `GET /iam/tenants/{tenant}/users` |
| | `listRoles` | also `GET /iam/tenants/{tenant}/roles` |
| | `create` from `useInvitation` | `POST /invitations` |
| `/tenant/invitations` | `useInvitationList`; `create`, `resend`, `revoke` and `service.get` from `useInvitation` | `GET`, `POST /invitations`; `POST /invitations/{id:[0-9]+}/resend`; `DELETE`, `GET /invitations/{id:[0-9]+}` |
| | `listRoles` | none |
| `/tenant/quotas` | `getQuotas`, `getUsage` | `GET /tenants/{id}/quotas` and `GET /tenants/{id}/usage`, both needed |
| | `updateQuotas` | `PUT /tenants/{id}/quotas` |

An invited person meets the invitation on `/auth/webauthn?invitation=<token>`. The page reads `GET /api/v1/invitations/token/{token}` and sends the token with the passkey registration. Passkey login does not send it.

Two older pages, `/admin/tenant` and `/admin/invitations`, call `/api/v1/tenant` and `/api/v1/invitations` directly. They link to each other. The only way in from the dashboard is **Create Organization**, which `/tenant` shows to an account without a tenant. New work belongs in the routes above.

## Invariants

- Deleting a tenant and cancelling an invitation ask for confirmation.
- Quota values are whole numbers, 0 or more.
- Invitation forms offer the tenant's own IAM roles.
- The owner invitation form shows the server's refusal. The page does not decide who may send one.
- `/tenant` reads the users as the role pages do (`readAllUsers` in `web/src/app/(dashboard)/iam/roles/role-users.ts`) and shows the member count only when every user was read: `…` while loading, **Unknown** with the reason when the session may not list users or a page is refused. It shows no active count; the server sends no user status.

## Known limits

- `/tenant` counts the pending invitations over every page of `GET /api/v1/invitations` and shows the number only when the list is complete: the ellipsis while it loads, and Unknown with the reason when the list is refused, not offered or ends early. It shows the vCPU limit as the maximum number of members. Without a `plan` label it guesses the plan from the VM limit: over 10 is enterprise, over 5 is pro. Allowed domains and features are read from labels and annotations.
- `/tenant/members` asks for 100 users and shows the first role of each. `MemberRoleEditor` knows only owner, admin, member and viewer. It fails to render for any other first role.
- The invitation dialog promises an email; nothing in the console sends one. `/tenant/members` shows the token after creation, `/tenant/invitations` does not.
- `/tenant/quotas` always shows a disk limit of 0 and cannot set it.
- `/admin/tenant` links to `/admin/members`, which has no page.

## Tests

Unit tests sit beside the pages and components. Browser tests are in `web/e2e/`. See [web/docs/testing.md](../../web/docs/testing.md).
