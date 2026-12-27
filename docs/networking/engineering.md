# Networking: engineering

> **Status: NORMATIVE** · Scope: the networking routes, their calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/networking/`. Components are in `web/src/components/features/networking/`, `web/src/components/features/pxe/` and `web/src/components/features/switches/`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1`.

### SDN

| Route | Call | Gate |
|---|---|---|
| `/networking/sdn` | `listBridges`, `createBridge`, `listFlows` | `POST /sdn/bridges` |
| | `getBridge`, `deleteBridge` | `GET`, `DELETE /sdn/bridges/{name}` |
| `/networking/ports` | `listBridges`, `listPorts`, `addPort` | `GET /sdn/bridges`; `GET`, `POST /sdn/bridges/{name}/ports` |
| | `deletePort`, `getPortStats` | `DELETE /sdn/bridges/{name}/ports/{port}`, `GET` on its `/stats` |
| | `getPort`, `setPortState` from `use-sdn-port-state.ts`, through the SDK API client | `GET`, `PUT /sdn/bridges/{name}/ports/{port}/state` |
| | `authenticatePort`, `revokePortAuth` | `POST`, `DELETE /sdn/bridges/{name}/ports/{port}/auth` |
| `/networking/flows` | `listBridges`, `listFlows`, `addFlow`, `deleteFlow` | `POST /sdn/bridges/{name}/flows` for add; none for the others |
| `/networking/vlans` | `listBridges`, `listVLANs`, `createVLAN`, `deleteVLAN` | `POST /sdn/bridges/{bridge_id}/vlans` for create; none for the others |
| `/networking/policies` | `listPolicies`, `getPolicy` | `GET /sdn/policies`, `/sdn/policies/{id}` |
| | `createPolicy`, `deletePolicy` | `POST /sdn/policies/create`, `DELETE /sdn/policies/{id}` |
| `/networking/zones` | `listNetworkZones`, `createNetworkZone` | `GET`, `POST /sdn/zones` |
| | `updateNetworkZone`, `deleteNetworkZone` | `PUT`, `DELETE /sdn/zones/{name}` |
| `/networking/ipam` | raw requests | `GET`, `POST /sdn/gateway/ipam/pools`; `PUT`, `DELETE` on its `/{id}`; `GET /sdn/gateway/ipam/allocations` |
| `/networking/overlays` | `listVNIs`, `createVNI` | `GET`, `POST /overlay/vnis` |
| `/networking/overlays/vteps` | `listVTEPs`, `listVNIs`, `listTunnels`, `listRemoteMACs`, `getStatus` | none |
| | `getVTEP`, `getTunnelStats`, `deleteVNI`, `forgetMAC` | `GET /overlay/vteps/{nodeId}`, `GET /overlay/tunnels/stats`, `DELETE /overlay/vnis/{vni:[0-9]+}`, `DELETE /overlay/macs` |

### Network services

| Route | Call | Gate |
|---|---|---|
| `/networking/dns` | `listZones`, `createZone` | `GET`, `POST /dns/zones` |
| | `deleteZone` | none |
| | `resolve`, `register` | `GET /dns/resolve`, `POST /dns/register` |
| `/networking/dns/[zone]` | `getZone` | none |
| | `listRecords`, `addRecord` | `GET`, `POST /dns/zones/{zone}/records` |
| | `updateRecord`, `deleteRecord` | `PUT /dns/zones/{zone}/records`, `DELETE` on its `/{type}/{name}` |
| | `getDNSSECStatus`, `signZone` | `GET /dns/zones/{zone}/dnssec`, `POST /dns/zones/{zone}/sign` |
| `/networking/ntp` | `getStatus`, `listSources`, `step` | `GET /ntp/status`, `GET /ntp/sources`, `POST /ntp/step` |
| `/networking/gateway` | raw request to `/api/v1/gateway/state` | none |
| | `getStatus`, `getBGPStatus`, `listAnnouncedPrefixes`, `listIPAMPools` | none |
| | `listBGPPeers`, `announcePrefix`, `withdrawPrefix` | `GET /gateway/bgp/peers`; `POST`, `DELETE /gateway/bgp/prefixes` |
| | `listAllocations`, `allocateIP`, `releaseIP` | `GET`, `POST`, `DELETE /gateway/ipam/allocations` |
| `/networking/proxy` | `getStatus`, `listRoutes`, `getRoute`, `createRoute` | `GET /proxy/status`; `GET`, `POST /proxy/routes` |
| | `updateRoute`, `deleteRoute`, `reloadConfig` | `PUT`, `DELETE /proxy/routes/{id}`; `POST /proxy/reload` |
| `/networking/proxy/pools` | `listPools`, `getPool`, `createPool`, `updatePool`, `deletePool` | `GET`, `POST /proxy/pools`; `PUT`, `DELETE /proxy/pools/{id}` |
| | `getConfig`, `getZoneMatrix` | `GET /proxy/config`, `GET /proxy/zone-matrix` |
| `/networking/vpn` | `getStatus`, `listPeers`, `enrolPeer`, `revokePeer` | `POST /vpn/peers`, `DELETE /vpn/peers/{device_id}` |
| | `listPosturePolicies`, `getPosturePolicy`, `setPosturePolicy`, `deletePosturePolicy` | `GET`, `PUT`, `DELETE /vpn/posture-policies/{name}` |
| `/networking/pxe` | `listDevices`, `getStatus` | `GET /pxe/devices`, `GET /pxe/status` |
| | `startService`, `stopService`, `registerDevice`, `authorizeDevice`, `quarantineDevice`, `retryDevice`, `removeDevice` | `PXE_OPS` |
| | device dialog: `getDevice`, `getDeviceByMAC`, `getEvents`, `setDeviceEnrolled`, `updateState` | `PXE_OPS` |
| `/networking/pxe/devices/[mac]` | `getDeviceByMAC`, `getEvents`, `startService`, `stopService`, `setEnrolled`, `updateState` | `PXE_OPS` |
| `/networking/switches` | `listPorts`, `getPortStatus` | `GET /switches/{switch}/ports/{port}` for one port |
| | `enablePort`, `disablePort`, `setPortVLAN` | `POST /switches/{switch}/ports/{port}/` followed by `enable`, `disable`, `vlan` |

`PXE_OPS` in `web/src/components/features/pxe/ops.ts` lists the PXE operations.

## Invariants

- An SDN policy is created as an inactive draft. `deletePolicy` is called with `exactId: true`.
- An owner-defined zone has an offset from 9 to 99 and at least one port class. Built-in zones keep their identity; the required ones have no delete.
- The CIDR of an address pool is never part of an update.
- `/networking/ntp` keeps the last values after a failed refresh and marks them as stale.
- `/networking/vpn` shows peers and policies only for the tenant filter that answered.
- `/networking/pxe/devices/[mac]` acts only on a record whose latest lookup succeeded for the requested address.
- The ports, policies, gateway, VPN and PXE pages show a 503 as a state ("not configured"), not as an error. The flows and VLANs pages show it as a loading error.

## Error semantics

The SDK reports a refusal as `success: false`; it does not throw. A handler must check `success` before it reports a result. The hooks in `use-switches.ts` and `use-overlay-vteps.ts` turn a refusal into a rejected promise.

## Known limits

- `/networking/ports`, `/networking/flows` and `/networking/vlans` use the first bridge returned by `listBridges`. There is no bridge selector.
- There is no bridge detail route; the bridge shows in a dialog on `/networking/sdn`. The topology has no links.
- **Add Flow Rule** sends only a priority, an input port and an output action without a port.
- These actions only show a message: view and edit on a port, a flow and a VLAN; toggle and duplicate on a flow; toggle and **Manage Ports** on a VLAN.
- **Export** and **Import** on `/networking/dns/[zone]` have no handler. If `getZone` fails, the page keeps its loading state.
- `/networking/vlans` shows fixed values for status, MTU, layer and routing. `/networking/overlays` shows every overlay as active with no nodes.
- `/networking/switches` needs the switch name typed in.

## Tests

Unit tests sit beside the pages and components. Browser tests are `web/e2e/networking.spec.ts`, `web/e2e/dns.spec.ts` and `web/e2e/vpn.spec.ts`. See [web/docs/testing.md](../../web/docs/testing.md).
