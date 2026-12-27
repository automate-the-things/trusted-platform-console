# TPM: user guide

> **Status: NORMATIVE** · Scope: the TPM and vTPM runtime pages of the web console · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

These pages work on the server's own TPM. The **vTPM Runtime** page works on the virtual TPM of one VM bundle.

## Prerequisites

- You are signed in, and the server has a TPM that it can use.
- For administration, you know the owner or lockout password if one is set.
- A control that the server does not offer is disabled and gives the reason.

## First run: look at the TPM

1. Open **TPM > Status**. It shows the manufacturer, the version and which keys were found.
2. Open **TPM > PCR Banks** to see the PCR values.
3. Open **TPM > Keys** to see the endorsement, storage and identity keys.

If the TPM has no keys, see [Provision the TPM](#provision-the-tpm).

## Pages

| Page | Address | What you can do |
|---|---|---|
| Status | `/tpm/status` | See the TPM's identity and keys |
| Keys | `/tpm/keys` | View public keys and certificates, copy a public key |
| PCR Banks | `/tpm/pcrs` | Read PCRs 0 to 23 in SHA-1, SHA-256, SHA-384 or SHA-512; extend a PCR |
| Event Log | `/tpm/eventlog` | Download the raw boot event log |
| Quote / Attestation | `/tpm/quote` | Get and verify a quote |
| Lockout | `/tpm/lockout` | See the lockout counter and timers |
| NVRAM | `/tpm/nvram` | Define, read, write and remove an NV index |
| Seal/Unseal | `/tpm/seal` | Seal and unseal data against PCR values |
| Credential / Random | `/tpm/credential` | Make and activate a credential, get random bytes, certify a key |
| Admin | `/tpm/admin` | Provision, clear, and manage the endorsement, storage and attestation keys |
| vTPM Runtime | `/tpm/vtpm/<bundle>` | Run a VM bundle's virtual TPM |

## Common tasks

### Get and verify a quote

1. Open **Quote / Attestation**. The page suggests PCRs 0, 1, 4, 7 and 9 and a random nonce.
2. Choose **Generate Quote**. The console refuses a quote that is not bound to the nonce and channel binding it came with.
3. The result fills the verify form. Choose **Verify Quote**. The page shows VERIFIED or INVALID.

Your browser cannot prove that the channel binding in the quote belongs to its own connection.

### Seal and unseal data

1. Open **Seal/Unseal**. On **Seal Data**, enter the data and a common name, and choose the PCRs. The default is PCR 7.
2. To unseal, first choose the same PCRs on **Seal Data**. The **Unseal Data** tab has no PCR list; it uses that choice.
3. On **Unseal Data**, enter the same common name.

The console sends only the common name and the PCRs when it unseals. Text in any language unseals unchanged. A value that is not valid UTF-8 text is shown as hex, with a note that says so. This includes accented text that an earlier version of the page sealed.

### Extend a PCR

Open **PCR Banks**, extend the PCR you choose and confirm. The default is PCR 16. The new value cannot be undone until the platform resets, and secrets sealed to this PCR stop unsealing.

### Work with NVRAM

1. Choose **Define Index**. The defaults are index `0x1500001` and 32 bytes.
2. Use the icons on the row to write text to the index and to read it. After a write, read the index to check it.
3. Undefine the index when you are done, and confirm.

The console writes text in any language as UTF-8, and the write dialog counts its bytes. Text larger than the index is refused, never cut. A read shows the text without the unused bytes after it, and every byte as hex. Bytes that are not valid UTF-8 are shown as hex only.

The define dialog accepts a handle from `0x01000000` to `0x01FFFFFF` and a size from 1 to 2048 bytes.

### Read the event log

Open **Event Log** and choose **Download .bin**. Read the file with a tool such as `tpm2_eventlog`. The page itself lists events only when the server sends them already decoded, and then it lists all of them.

### Provision the TPM

Open **Admin** and choose **Provision**. Enter the owner password only if one is set. The console does not ask you to confirm.

From the same page you can create or delete the endorsement and storage keys, import an endorsement certificate and create the attestation key. The page has no control to delete the attestation key. Deleting the storage key also loses every key sealed under it.

**Clear** loses every key in the owner hierarchy. The console asks you to confirm.

### Use a VM's virtual TPM

1. Under **Devices > vTPM Bundles**, open the bundle's row menu and choose **View Runtime State**. Or open **vTPM Runtime** and enter the bundle ID.
2. Choose **Check state**, then **Start vTPM** if it is stopped. The state is "Unknown" until you check, start or stop it.
3. Use **Quote**, **Seal**, **Unseal**, **Read PCR** or **Extend PCR**. Extension data is hexadecimal, and an extension cannot be undone until the vTPM restarts.

**Stop vTPM** takes the TPM away from the guest until the vTPM starts again.

## Troubleshooting

| What you see | What it means |
|---|---|
| **Lockout** has no reset control | The page is read only |
| **Lockout** shows a value as "Unknown" | The server did not send it. The lockout state is "Unknown" too unless both the counter and the threshold were sent |
| A key has no creation time | The server did not report one |
| **Status** shows a key as "unknown" | The server does not offer that key read, or reading it failed. It does not mean that the TPM has no such key |
| **Status** cannot tell whether the TPM is provisioned | A read of the endorsement or storage key failed or is not offered. Refresh the page before you provision |
| A key is missing from **Keys** | The server does not offer that key, or reading it failed |
| vTPM Runtime opens empty | Enter the bundle ID, or open the page from the bundle's row menu. The sidebar link does not choose one |
