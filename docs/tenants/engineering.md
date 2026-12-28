# Tenants: engineering

> **Status: NORMATIVE** · Scope: the tenant administration, member list, invitation and quota routes, their calls and limits in `web/src` · Last verified: 2026-12-23
> Conflicts with this document are defects. Fix them here first.

Pages are `web/src/app/(dashboard)/iam/tenants/` and `web/src/app/(dashboard)/tenant/`. Components are in `web/src/components/features/tenant/`. Gating and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1`. For `/tenant/members` the table covers the reads and the invitation.

| Route | SDK call | Gate |
|---|---|---|
| `/iam/tenants` | `listTenants`, `createTenant` | `GET`, `POST /iam/tenants` |
| | `deleteTenant` | `DELETE /iam/tenants/{tenant}` |
| `/tenant` | `getTenant`, `listUsers` | `GET /tenants/{id}` |
| | `createInitialAdminInvitation` | `POST /tenants/{id}/initial-admin-invitation` |
| `/tenant/members` | `listUsers`, every page | `GET /iam/tenants/{tenant}/users` |
| | `listRoles` | also `GET /iam/tenants/{tenant}/roles` |
| | `create` from `useInvitation` | `POST /invitations` |
| `/tenant/invitations` | `service.list`, every page; `create`, `resend`, `revoke` and `service.get` from `useInvitation` | `GET`, `POST /invitations`; `POST /invitations/{id:[0-9]+}/resend`; `POST /invitations/{id:[0-9]+}/revoke`; `GET /invitations/{id:[0-9]+}` |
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
- `/tenant/members` and `/tenant/invitations` read their list page by page, 100 entries a page, through `readAllPages` in `web/src/app/(dashboard)/tenant/read-all-pages.tsx`. The list is complete when the server's `total` (or `pagination.totalItems`) is reached or, without a total, when a page comes back empty. Entries are matched by id, so a page sent again adds no row and ends the read. After 50 pages, a refused later page or a list that ends before its total, the page keeps the entries read, says why the list is not complete, offers Retry, and shows each count as "At least N". A refused first page shows the error as before.

## Known limits

- `/tenant` always shows 0 pending invitations, counts every user as active, and shows the vCPU limit as the maximum number of members. Without a `plan` label it guesses the plan from the VM limit: over 10 is enterprise, over 5 is pro. Allowed domains and features are read from labels and annotations.
- `/tenant/members` shows the first role of each member, by name when the tenant's roles list it. A member without a role shows "No role". `MemberRoleEditor` offers only owner, admin, member and viewer; any other role is shown by its name. A role change or removal keeps the member's row locked until the request ends.
- The invitation dialog promises an email; nothing in the console sends one. `/tenant/members` shows the token after creation, `/tenant/invitations` does not.
- `/tenant/quotas` always shows a disk limit of 0 and cannot set it.
- `/admin/tenant` links to `/admin/members`, which has no page.

## Tests

Unit tests sit beside the pages and components. Browser tests are in `web/e2e/`. See [web/docs/testing.md](../../web/docs/testing.md).
