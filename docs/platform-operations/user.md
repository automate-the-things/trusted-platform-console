# Platform operations: user guide

> **Status: NORMATIVE** · Scope: the dashboard, health, services, configuration, events, metrics and logs pages of the web console · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

These pages show how the server is doing and let you operate it.

## Prerequisites

- You are signed in.
- Most controls that the server does not offer are greyed out, and the tooltip gives the reason. The snapshot controls on **Configuration** are an exception: they are not greyed out for this reason.

## First run: check the platform

1. Open **Dashboard**. It shows counts of users, devices, certificates and services, the platform's health, its load and the current tenant.
2. If the health is not "Healthy", open **Platform > Health** to see which service is degraded and why.
3. Open **Platform > Logs** and filter by that service.

## Pages

| Page | Address | What you can do |
|---|---|---|
| Dashboard | `/dashboard` | See a summary; open the common pages |
| Health | `/platform/health` | See health, load, version, probes and entity types; shut the platform daemon down |
| Services | `/platform/services` | See, start, stop and restart services |
| Configuration | `/platform/config` | Read, reload, download and change settings; manage snapshots |
| Events | `/platform/events` | See the health of each service as a list; export it |
| Metrics | `/platform/metrics` | See current load, request rate and the latency of each service |
| Logs | `/platform/logs` | Filter, stream and export logs |

## Common tasks

### Restart a service

Open **Services**. In the **Daemon services** card, choose **Restart** on the service's row. Stop and restart ask first, because requests to the service fail until it runs again. If the server refuses, the page shows its reason.

### Shut the platform daemon down

Open **Health**, choose **Shut down** and confirm with **Shut down the daemon**. The control plane goes offline until the daemon is started again. The console has no control to start it.

### Change and reload the configuration

1. Open **Configuration**. Secret values are shown as `••••`.
2. Choose **Snapshot** to capture one, so that you can go back. The page asks for an optional reason. **Cancel** captures nothing.
3. Under **Update a section**, enter the section, key and value and choose **Apply**. **Persist** is off by default. If you edited the configuration file on the server instead, choose **Reload**.
4. To go back, choose the roll-back control on a snapshot's row and confirm. The rollback first captures the current state as a new snapshot, so you can undo it.

A reload can also create a snapshot. Its ID appears in the message.

### Read the logs

Filter by lowest level, service, time range or message text. The default time range is the last hour. The page loads up to 200 entries. With live streaming it keeps the newest 500. **Export** downloads JSON.

## Troubleshooting

| What you see | What it means |
|---|---|
| The time range on **Metrics** changes nothing | The page always shows current values |
| **Events** has no user or security events | The page lists only the present health of each service. Live streaming reads it again every 5 seconds |
| **Network** on the dashboard is degraded | The card repeats the overall platform health. It does not test the network |
| Disk use is shown out of 100 GB on **Health** | The server reports a percentage. Read the number as percent |
| **Snapshots** on **Configuration** stays empty | The page does not show an error when the server cannot list snapshots. **Snapshot** shows the server's error if it cannot capture one |
