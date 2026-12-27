# Key management: user guide

> **Status: NORMATIVE** · Scope: the key management pages of the web console · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Use these pages to create keys on the server, and to encrypt, decrypt, sign and verify small pieces of data with them.

## Prerequisites

- You are signed in.
- The server offers the key operations. A control that the server does not offer is greyed out, and its tooltip gives the reason.

## First run: create a key and use it

1. Open **Security > Key Management** (`/kms`).
2. Choose **Generate Key**, enter a name and keep the default algorithm, AES-256. The others are RSA-2048, RSA-4096, ECDSA P-256 and ECDSA P-384.
3. Open the key from the table with **View Details**.
4. On the **Encrypt/Decrypt** tab, enter some text and encrypt it. Then decrypt the result to check it.

## Common tasks

### Encrypt or decrypt

Open the key and use the **Encrypt/Decrypt** tab. The decrypt form appears after you encrypt something on the page. The key must be active.

### Sign or verify

Open an RSA or ECDSA key and use the **Sign/Verify** tab. The verify form appears after you sign something on the page. For an AES key the tab is greyed out. The key must be active. The console creates every key for encryption and decryption only, so the server may refuse to sign with a key that was created here.

### Rotate a key

In the key list, choose **Rotate Key** and confirm. The console asks the server to keep the old version, so that data encrypted with it stays readable. Only active keys can be rotated. The **Rotate** control on the key's own page does not work; use the list.

### Export a key

In the key list, choose **Export Key** and confirm. The browser saves `key_export.json`, which holds the key ID, the format, the wrapped key material and the version. If the server returns no key material, nothing is saved and no message appears. Only active keys can be exported. Store the file as a secret.

### Delete a key

Choose **Delete Key** in the key list, or **Delete** on the page of an active key, and confirm. This cannot be undone. Data encrypted with the key can no longer be decrypted.

## Troubleshooting

| What you see | What it means |
|---|---|
| **Rotate** says that it is not supported | You are on the key's own page. Rotate from the list |
| The rotation count is 0, or there is no usage history | The key's page does not read these values |
| A key's creation time is the current time | The server sent no creation time, or the zero time |
| "Keys are not enabled on this server" on the list, or "Key details is not enabled on this server" on a key's page | The server does not offer the key list or the key read. The card gives the server's reason |
| A key shows as disabled in the list but as active on its own page | The list treats only an enabled key as active. The key's page treats every status except disabled as active |
| A key shows AES-256 in the list but another algorithm on its own page | The list labels an algorithm it does not know as AES-256. The key's page shows the real algorithm |
| The page says "Key disabled successfully" after a delete | The console asked the server to delete the key, not to disable it |
| **Key Encryption** (`/kms/encrypt`) says "Coming Soon" | That page does nothing. Open the key itself to encrypt |
