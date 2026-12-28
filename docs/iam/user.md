# Identity and access: user guide

> **Status: NORMATIVE** · Scope: sign-in, account security, users, roles, groups, policies, applications and API tokens in the web console · Last verified: 2026-12-28
> Conflicts with this document are defects. Fix them here first.

These pages manage how you sign in, and the users, roles, groups, policies and applications of your tenant.

## Prerequisites

- A browser that supports passkeys, and a passkey, security key or client certificate.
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
| Other sign-in methods | `/auth/login` | Sign in with a client certificate or a FIDO2 key |
| Sign out | `/logout` | Sign out of the console in this browser |
| Account security | `/account/security` | Manage your authentication factors |
| Users | `/iam/users` | List, create, edit and delete users |
| Roles | `/iam/roles` | List, create, edit and delete roles |
| Groups | `/iam/groups` | List, create, edit and delete groups; manage members |
| Policies | `/iam/policies` | Create, edit, validate, test and delete policies |
| Applications | `/iam/apps` | Register, rename and delete applications; rotate secrets |
| API Tokens | `/iam/tokens` | Register and delete client credentials; rotate secrets |
| Access Control | `/iam/permissions` | See groups, policies and permissions; check one permission |

The menu does not link to `/account/security`, `/iam/permissions` or `/auth/login`. Enter the address.

## Common tasks

### Sign in with a client certificate

Open `/auth/login`. The page tests whether certificate sign-in is available and says why when it is not. PIV sign-in needs the desktop application.

### Manage your authentication factors

On `/account/security`, choose **Add factor** and then a type:

- **FIDO2 / Passkey**: follow your browser's prompts.
- **mTLS Certificate**: choose **Upload existing cert**, and upload the PEM file of a certificate whose private key you already hold. Do the same when you rotate a certificate.

PIV needs the desktop application. You can also rename, rotate or remove a factor. You cannot remove the last one.

### Create a user and give them roles

1. Open **Identity & Access > Users** and choose **Add User**.
2. Complete the form, choose the roles, and choose **Create User**.

The console's sign-in pages accept passkeys, FIDO2 keys and client certificates. They do not accept a password.

After you delete several users at once, the list is read again. If the server refused some deletes, the message says how many and gives the server's reasons.

If the console could not read every user, the Users page says the list is not complete, gives the reason, and shows the users it read. Choose **Retry** to read again.

To change the roles, open the user. Remove one role there, or choose **Edit User** to change the set.

### Create a role

Open **Roles** and choose **Add Role**. Enter a name, a description and the permissions, separated by commas. To change the name, the description or the permissions later, open the role and choose **Edit Role**. The permissions field holds the full list, separated by commas; **Save Changes** replaces the role's permissions with that list. The name cannot be empty.

### Manage a group

Open **Groups** and choose **Add Group**. Enter a name and a description. The console makes the group's ID from the name. Open the group to add a member by user ID, or to remove one. Removing a member does not ask for confirmation.

To change a group's name or description, choose **Edit** on its row in **Groups**, or open the group. Change the fields and choose **Save**. Save stays off until something changed, and while the name is empty. You can clear the description. Save sends only the fields you changed; the group's ID and members stay as they are. If the server refuses the change, the page shows its reason and keeps what you typed. If the server cannot change groups, Save stays off and shows the server's reason.

The current server does not send a group's description when the console reads the group. A saved description therefore shows only until you reload or open the group again; after that the page shows **No description** and an empty Description field, although the server still holds it.

### Write and test a policy

1. Open **Policies** and create a policy. The form builds a policy with one rule: an effect, actions and resources.
2. Choose **Validate** to check it, then **Create Policy**.
3. Open the policy to test it. Give a subject, roles, groups, an action and a resource, and choose **Run test**.

You can change a policy's description, priority and labels. To change its rules, delete it and create it again.

### Register an application or a token

Choose **Register Application** under **Applications** or **API Tokens**. **Copy the secret at once.** The console shows it only when you register the application or rotate the secret. After a rotation, the old secret stops working at once.

Both pages list the same applications. Deleting an entry on either page deletes the application.

### Check one permission

Open `/iam/permissions`, enter a user ID, a resource and an action, and choose **Check permission**. The check uses the roles and groups of that user.

## Troubleshooting

| What you see | What it means |
|---|---|
| **Disable** is greyed out for a user | The server keeps no user status. The console shows none |
| A role's user count shows **Unknown** | The console could not read all users: your account may not list users, or the server refused a page of the list. Hover over **Unknown** for the reason. The role itself still works |
| A role's user count shows **…** | The console is still reading the users |
| A user's activity log or direct permissions are empty | The console does not read them |
| A group shows "members unavailable" | The server did not return the members. The group may still have some |
| A group shows 0 members in a list | The list also shows 0 when the server returned no members. Open the group to check |
| A single control turns grey after you use it | The server does not provide that function. The message gives the reason |
