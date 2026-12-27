# Identity and access: engineering

> **Status: NORMATIVE** · Scope: the sign-in, account security and IAM routes, their calls and limits in `web/src` · Last verified: 2026-12-23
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
| `/iam/groups/[id]` | `getGroup`, `deleteGroup` | per operation |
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
| Client certificate login | `POST /api/v1/login`; availability from `HEAD /api/v1/auth/mtls/probe`. The server declines it for now |
| Factors | `/api/v1/users/{id}/factors` and, below it, `/{factor_id}`, `/{factor_id}/rotate`, `/{factor_id}/label`, `/mtls/issue-cert` |
| Adding a FIDO2 factor | `POST /api/v1/webauthn/register/begin` |
| Two-factor policy | `PUT /api/v1/tenants/{id}/security/mfa-policy` |

The factor calls are raw requests in `web/src/utils/auth-factors-api.ts` and `web/src/components/security/add-factor-wizard.tsx`.

## Invariants

- The console shows an application secret only after `registerApp` or `rotateAppSecret`.
- `updatePolicy` sends only the changed fields among description, priority and labels. The policy's rules are read only.
- `/iam/groups/[id]` shows members that the server did not return as unavailable, not as an empty list. `/iam/permissions` marks a list that failed to load.
- A 501, or a 503 with the reason `SERVICE_NOT_CONFIGURED`, disables only the control that received it, with the server's message. This covers group members, application rename, permission check and policy validation. See `web/src/lib/backend-unavailable.ts`.

## Error semantics

The SDK reports an HTTP refusal as a response with `success: false`; it does not throw. A page that calls it directly must look at each result, also when it awaits several calls at once.

- Bulk delete on the users, roles, groups, policies, applications and tokens pages awaits every delete with `Promise.allSettled`, counts a rejected call and a `success: false` answer as failed, shows a success toast only when none failed and otherwise an error toast naming how many failed, and reads the list again in both cases.
- The user form resets only when it opens, or opens for another user ID, so a refusal or a later roles read keeps what was typed. The 8-character password minimum applies whenever a password is typed, also when editing; an empty password when editing is not sent.
- The token form toggles a scope with a functional update; a row click ignores clicks that come from the checkbox or its hidden input, so one click toggles once. The form is reset when it opens, during render, not in an effect.
- `/iam/permissions` shows a dash count and a not-enabled notice with the reason for each list whose read op the server does not offer (permissions follow the roles op), and sends no read for it.
- `/iam/tenants` keeps **Previous** and **Retry** in the error notice when a page read fails.
- **Generate new cert** in the factor wizard makes an ECDSA P-256 key pair in the browser, sends a PKCS#10 request as `csr_pem` to `/mtls/issue-cert` (`web/src/utils/pkcs10.ts`), and keeps **Next** disabled until the private key is saved. After a certificate factor is added, the wizard says that the server does not accept certificate sign-in yet; it does not call the certificate a way to sign in.
- `getUserFromToken` decodes the JWT payload as UTF-8 (`TextDecoder` with `fatal`), so an accented email decodes; a malformed token still gives no user.

## Known limits

- The user status is always shown as active, and **Disable** is always off.
- `/iam/users/[id]` always shows empty direct permissions and activity.
- `/iam/roles` and `/iam/roles/[id]` show 0 users for each role. The edit form gets an empty permission catalogue, so it cannot add or remove permissions; it sends the existing ones again.
- The lists on `/iam/groups` and `/iam/permissions` show 0 members when the server returned none.
- `/iam/groups/[id]` has no fields to edit.
- `/iam/policies/new` builds a policy with one rule. No page edits the rules afterwards.
- `/iam/permissions`, `/account/security` and `/auth/login` have no navigation entry.
- `/iam/users` shows no pending-users count; the server keeps no user status.
- The "require 2 or more factors" switch on `/account/security` does not show the stored rule; that needs a server and SDK read.

## Tests

Unit tests sit beside the pages and components. Browser tests are in `web/e2e/`. See [web/docs/testing.md](../../web/docs/testing.md).
