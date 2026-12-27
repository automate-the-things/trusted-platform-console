# Attestation: architecture

> **Status: NORMATIVE** · Scope: how the attestation overview, the manifest check, the device report and the verdicts page present evidence and verdicts · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

## Problem

An operator must be able to tell a device that the server verified from a device that merely sent evidence. Both arrive as records with PCR values and times, and they are easy to confuse.

## Shape

The surfaces in scope keep two kinds of data apart.

| Kind | Source | What it tells the operator |
|---|---|---|
| Evidence | Manifests | What was reported, and which parts a check covered |
| Verdict | Device reports and the device verdict list | What the server concluded about a device |

- Fleet counts on `/attestation` come from device reports only.
- The manifest check lists the parts that were not checked beside the parts that were.
- A device report that is stale, was never collected, is not configured or cannot be read is named as such.
- When the report list cannot be read, the overview shows "Device verdicts unavailable". When the server answers that reporting is not configured, the overview says so instead. In both cases the counts beside it are not a result.

**Baseline provenance.** A verdict names the baseline the device was compared with. A baseline trusted on first use (TOFU) is a weaker claim than a signed one, so the two never look the same. When a verdict on the verdicts page does not name its baseline, the page says "Baseline unknown". A device report that does not name its baseline shows no baseline badge.

**Rejected: counting manifests as fleet state.** A manifest is only evidence. Counting manifests would make a fleet that nobody verified look clean.

## Boundaries

The console collects input, sends requests and renders answers. Device reports and device verdicts come from the server. The surfaces in scope reach it through the SDK.

## Data flow

1. The overview reads the device reports and the host manifests as two separate requests.
2. The device page reads one device's report. A refresh only queues a collection; the new report comes later.
3. The verdicts page reads once when it opens, then when the user asks. Each read continues from a cursor. When verdicts were missed, the page says so and offers to read again without the cursor.
4. The manifest check sends the manifest and an optional nonce to the server and renders the answer part by part.

## Trust boundaries

- A manifest is untrusted input. Displaying it adds no trust.
- The manifest check is an inspection. It does not restore a quarantined device.
- The caller policy is read only in the console.

## What it does not do

- The manifest check does not check the signature, the Merkle root or the host, VM and container evidence.
- The attestation pages do not read the boot event log.
- The verdicts page has no background refresh.

Routes, calls and limits are in [engineering.md](engineering.md).
