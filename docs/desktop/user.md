# Desktop GUI: user guide

> **Status: NORMATIVE** · Scope: using the desktop GUI · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.
> † marks a statement that the source in this repository cannot confirm, because it depends on go-trusted-platform.

The desktop GUI connects to a platform daemon and shows its state. You can manage services, host hardware, device identity, artifacts and enrollment credentials from it.

## Before you start

You need:

- The desktop build of `platformctl`. It comes from [go-trusted-platform](https://github.com/automate-the-things/go-trusted-platform) †. The files released in this repository are only its screens and do not run on their own.
- A running platform daemon, and its address.

## Connect

1. Start the application. It shows "Connect to a platform daemon".
2. Choose the protocol. The address changes to that protocol's default.
3. Enter the address of your daemon.
4. Select **Connect**.

| Protocol | Default address |
|---|---|
| Unix Socket | `/run/platformd.sock` |
| gRPC | `localhost:10443` |
| REST | `https://localhost:8443` |
| QUIC | `localhost:9444` |
| MCP | `http://localhost:9445` |

Leave **Skip TLS verification (dev only)** off. With it on, you cannot tell your daemon from an impostor †.

The status bar shows the connection and the client version. To leave, select **Disconnect** at the bottom of the menu. **Light Mode** or **Dark Mode**, above it, changes the colours until you close the application.

## See the daemon and its services

**Dashboard** shows the daemon's status, version and health, the connection, and the services. Select **Refresh** to load current data.

Use **Stop** or **Restart** beside a running service, or **Start** beside any other. They act at once, without asking. If a service does not change state, the application does not say why: check the daemon's log.

## Look up and accept an invitation

1. On **Dashboard**, find **Invitation Details**.
2. Enter the **Invitation ID** and select **Look up**, or enter the **Invitation token** and select **Look up by token**.
3. To accept it, look it up by token, enter the **Accepting user ID**, and select **Accept invitation**.

Only a pending invitation can be accepted. What you typed here is cleared by **Refresh** on the dashboard, by starting, stopping or restarting a service, and by opening another menu item.

## Manage a host's hardware

1. Open **BMC**.
2. Enter the **Profile ID** of the host and select **Load**.

| Section | What you can do |
|---|---|
| Power | Turn the host on or off, reset it, or cycle its power |
| Boot device | Choose the next boot device and select **Set boot device**. **Persistent** keeps the choice for later boots † |
| Virtual media | Mount an ISO image from a URL, or unmount it |
| Sensors, System info, Web certificate | Read the current values |
| Provisioning | Install the host from an ISO image. A blank URL uses the server's default † |

**Power On**, **Set boot device** and **Mount** act at once. The other power actions, unmounting and provisioning ask you to confirm. Provisioning reimages the host: treat the data on it as lost.

## Manage device identity

**Identity** shows whether the device has its IDevID and IAK keys, and its attributes.

- **Generate IAK** creates the attestation key. It asks you to confirm, and it is off when the key exists.
- **Create IAK CSR** gives a request for your certificate authority to sign. Install the signed certificate in the same view with **Install IAK certificate**, which replaces the installed one and asks you to confirm.
- **Install IDevID certificate** replaces the installed one. It asks you to confirm.
- **Delete IAK certificate** removes the certificate. It asks you to confirm.
- **Create LDevID** creates a local device identity.
- **Credential activation** decrypts a challenge from a certificate authority. Paste the credential blob and the encrypted secret as base64. The view then shows the decrypted secret in base64.
- **Flush transient contexts** frees temporary objects in the TPM. Loaded transient keys are lost. It asks you to confirm.

## Manage artifacts

1. Open **Registry**. The top shows the registry's health and whether it is read-only.
2. Enter a repository, for example `platform/agent`, and select **List**.
3. Select **Inspect** for the details of an artifact, or **Load more** for the next 50.

**Delete** asks you to confirm. It is off when the registry is read-only.

## Manage enrollment credentials

**EAB Credentials** lists the external account binding (EAB) credentials that ACME clients enroll with.

To create one:

1. Fill in the **Create** form and select **Create**.
2. Copy the **Key ID** and the **HMAC key** from the result.
3. Select **Done**.

The HMAC key is shown once. It disappears when you select **Done**, create another credential, open another menu item or disconnect, and this view does not show it again.

For an existing credential you can show its QR code or enrollment URL, mark it used, revoke it or delete it. Marking it used, revoking it and deleting it ask you to confirm. You can also look one up by ID or key ID, or check whether a key ID and an HMAC key are valid.

**Clean up expired** removes the expired credentials of the tenant in the **Tenant** box. With a blank tenant it does so for every tenant. It asks you to confirm.

A control is off when the connection does not offer the action. Point at it to see the reason. The daemon can still refuse an action whose control is on; the view then shows the error.

## Troubleshooting

| What you see | Cause | What to do |
|---|---|---|
| An error in the connection form | The daemon is not reachable, or refused the connection | Check that the daemon runs, and check the protocol and address |
| A certificate error on connecting | Your system does not trust the daemon's certificate †. The application has no field for a certificate authority | Connect over the Unix socket on the daemon's host, or have the certificate trusted † |
| "is not available in this version." | The menu item has no screen yet | Use the web console |
| "Profile ID must be a positive integer" | The profile ID is blank or not a whole number above zero | Enter the number of the host's profile |
| "An ISO URL is required" | **Mount** was selected with no URL | Enter the image's URL |
| A **BMC** section is empty or shows `-`, with an error at the top | The daemon refused or failed that reading | Read the message. When several readings fail, only the last error is shown |
| The dashboard shows an error and no invitation form | One of the dashboard's calls failed | Fix the cause in the message and select **Refresh** |
