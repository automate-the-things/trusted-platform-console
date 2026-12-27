# Identity and access: user guide

> **Status: NORMATIVE** · Scope: sign-in, account security, users, roles, groups, policies, applications and API tokens in the web console · Last verified: 2026-12-23
> Conflicts with this document are defects. Fix them here first.

These pages manage how you sign in, and the users, roles, groups, policies and applications of your tenant.

## Prerequisites

- A browser that supports passkeys, and a passkey or security key.
- For the administration pages, an account that the server allows to administer your tenant.
- A control that the server does not offer is greyed out, and its tooltip gives the reason. If the server does not offer a list, the page says that it is not enabled and gives the reason.

## First run: register and sign in

1. Open the console. When you are signed out, it takes you to `/auth/webauthn`.
2. To register, choose **Register**, enter your email address and create a passkey. If you have an invitation, open its link instead.
3. To sign in later, choose **Log In**. You do not type a user name.

After sign-in the console opens the dashboard.

## Pages

| Page | Address | What you can do |
|---|---|---|
| Passkey sign-in | `/auth/webauthn` | Register, or sign in with a passkey |
| Other sign-in methods | `/auth/login` | Sign in with a FIDO2 key; see whether certificate sign-in is available |
| Sign out | `/logout` | Sign out of the console in this browser |
| Account security | `/account/security` | Manage your authentication factors |
| Users | `/iam/users` | List, create, edit and delete users |
| Roles | `/iam/roles` | List, create, edit and delete roles |
| Groups | `/iam/groups` | List, create and delete groups; manage members |
| Policies | `/iam/policies` | Create, edit, validate, test and delete policies |
| Applications | `/iam/apps` | Register, rename and delete applications; rotate secrets |
| API Tokens | `/iam/tokens` | Register and delete client credentials; rotate secrets |
| Access Control | `/iam/permissions` | See groups, policies and permissions; check one permission |

The menu does not link to `/account/security`, `/iam/permissions` or `/auth/login`. Enter the address.

## Common tasks

### Certificate sign-in

The server declines certificate sign-in for now: sign in with a passkey or a FIDO2 key. `/auth/login` tests whether certificate sign-in is available and says why when it is not. PIV sign-in needs the desktop application.

### Manage your authentication factors

On `/account/security`, choose **Add factor** and then a type:

- **FIDO2 / Passkey**: choose **Register security key** and follow your browser's prompts. If you cancel the prompt, or registration fails, the wizard says so and why; choose **Register security key** again to retry.
- **mTLS Certificate**: choose **Generate new cert** to make a key pair in the browser and have the platform CA sign it; save the private key when the wizard offers it, because it cannot be fetched again. Or choose **Upload existing cert** and upload the PEM file of a certificate whose private key you already hold. Do the same when you rotate a certificate. The server stores the certificate with your account but does not accept it for sign-in yet, and the wizard says so.

PIV needs the desktop application. You can also rename, rotate or remove a factor. You cannot remove the last one. Rotating a factor opens the wizard at its second step; **Add factor** opens it at the first.

### Create a user and give them roles

1. Open **Identity & Access > Users** and choose **Add User**.
2. Complete the form, choose the roles, and choose **Create User**.

The console's sign-in pages accept passkeys and FIDO2 keys. They do not accept a password, and the server does not accept a client certificate yet.

When you delete several users, applications, tokens, roles, groups or policies at once, the console says how many of them could not be deleted and reads the list again. If **Edit User** is refused, the dialog stays open with what you typed. When you edit a user, leave the password empty to keep it; a new password needs at least 8 characters.

To change the roles, open the user. Remove one role there, or choose **Edit User** to change the set.

### Create a role

Open **Roles** and choose **Add Role**. Enter a name, a description and the permissions, separated by commas. You can change the name and description later with **Edit Role**. You cannot change the permissions there.

### Manage a group

Open **Groups** and choose **Add Group**. Enter a name and a description. The console makes the group's ID from the name. Open the group to add a member by user ID, or to remove one. Removing a member does not ask for confirmation. The console cannot change a group's name or description.

### Write and test a policy

1. Open **Policies** and create a policy. The form builds a policy with one rule: an effect, actions and resources.
2. Choose **Validate** to check it, then **Create Policy**.
3. Open the policy to test it. Give a subject, roles, groups, an action and a resource, and choose **Run test**.

You can change a policy's description, priority and labels. Its rules cannot be changed after creation: to change them, delete it and create it again. The new policy page says so.

### Register an application or a token

Choose **Register Application** under **Applications** or **API Tokens**. On **API Tokens**, the form opens empty each time; click a scope, or its row, once to select it and again to clear it. **Copy the secret at once.** The console shows it only when you register the application or rotate the secret. After a rotation, the old secret stops working at once.

Both pages list the same applications. Deleting an entry on either page deletes the application.

### Check one permission

Open `/iam/permissions`, enter a user ID, a resource and an action, and choose **Check permission**. The check uses the roles and groups of that user.

## Troubleshooting

| What you see | What it means |
|---|---|
| **Disable** is greyed out for a user | The server keeps no user status. Every user is shown as active |
| A role shows 0 users | The console does not read this count |
| A user's activity log or direct permissions are empty | The console does not read them |
| A group shows "members unavailable" | The server did not return the members. The group may still have some |
| A group shows 0 members in a list | The list also shows 0 when the server returned no members. Open the group to check |
| A single control turns grey after you use it | The server does not provide that function. The message gives the reason |
| Access Control shows a dash and "list is not enabled on this server" | The server does not offer that list. The notice gives the reason |
| A tenants page fails to load | Choose **Retry**, or **Previous** to go back a page |
