"use client";

/**
 * TPM Status Page
 *
 * Features:
 * - Display TPM availability and status
 * - Show TPM manufacturer and version information
 * - Display capability flags
 * - Show lockout and authentication status
 *
 * Uses the trusted-platform-sdk for API interactions.
 */

import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  RefreshCw,
  Shield,
  ShieldCheck,
  Cpu,
  HardDrive,
  Key,
  AlertCircle,
} from "lucide-react";
import { useTPM, useIDevID, useApi, useToast } from "@/hooks";
import { useCapabilities } from "@/hooks/use-capabilities";
import { Gated } from "@/components/features/capabilities/gated";
import { NotEnabled } from "@/components/features/capabilities/not-enabled";
import type {
  TPMCapability,
  TPMVersion,
} from "trusted-platform-sdk";

/** Display form of the server's TPMVersion enum; unspecified has none. */
const SPEC_VERSION: Record<TPMVersion, string | undefined> = {
  TPM_VERSION_UNSPECIFIED: undefined,
  TPM_VERSION_1_2: "1.2",
  TPM_VERSION_2_0: "2.0",
};

/**
 * TPM Status and Information types
 */
interface TPMInfo {
  manufacturer: string;
  manufacturerId: string;
  vendorString: string;
  specVersion: string;
  specLevel: number;
  specRevision: number;
  firmwareVersion: string;
  familyIndicator: string;
  lockoutCounter: number;
  lockoutRecovery: number;
  /** Undefined when the server sent none. */
  maxAuthFail: number | undefined;
}

/** What the reads show of a key; a read that failed or was not made shows nothing. */
type KeyState = "present" | "absent" | "unknown";

interface TPMCapabilities {
  ek: KeyState;
  srk: KeyState;
  iak: KeyState;
  idevid: KeyState;
  owner: KeyState;
  ownerAuthSet: boolean;
  endorsementAuthSet: boolean;
  lockoutAuthSet: boolean;
  isPhysicalPresenceEnabled: boolean;
  isPlatformHierarchyEnabled: boolean;
  isStorageHierarchyEnabled: boolean;
  isEndorsementHierarchyEnabled: boolean;
}

interface TPMStatus {
  available: boolean;
  enabled: boolean;
  activated: boolean;
  /** Undefined when the reads do not show it. */
  owned: boolean | undefined;
  info: TPMInfo;
  capabilities: TPMCapabilities;
}

const INFO_OP = "GET /api/v1/tpm/info";

/**
 * keyState reads one key probe. Only an answer without the key, or a 404,
 * shows that the key is absent. The status decides, never the message text.
 * An error counts before the data, which useApi keeps from the read before.
 */
function keyState<T>(
  data: T | null | undefined,
  error: { status?: number; code?: string } | undefined,
  hasKey: (data: T) => boolean,
): KeyState {
  if (error) {
    const missing = error.status !== undefined ? error.status === 404 : error.code === "NOT_FOUND";
    return missing ? "absent" : "unknown";
  }
  if (data === undefined || data === null) return "unknown";
  return hasKey(data) ? "present" : "absent";
}

function KeyBadge({ name, state, present = `${name} Present` }: { name: string; state: KeyState; present?: string }) {
  if (state === "present") return <Badge>{present}</Badge>;
  if (state === "absent") return <Badge variant="secondary">{`No ${name}`}</Badge>;
  return <Badge variant="outline">{`${name} unknown`}</Badge>;
}

export default function TPMStatusPage() {
  const { toast } = useToast();
  const tpm = useTPM();
  const idevid = useIDevID();
  // #2033: read the info and each key probe only when the server offers it.
  const { loading: capsLoading, capability } = useCapabilities();
  const infoCap = capability(INFO_OP);
  const ekOn = !capsLoading && capability("GET /api/v1/tpm/ek").enabled;
  const srkOn = !capsLoading && capability("GET /api/v1/tpm/srk").enabled;
  const iakOn = !capsLoading && capability("GET /api/v1/idevid/iak").enabled;
  const idevidOn = !capsLoading && capability("GET /api/v1/idevid/info").enabled;

  // Fetch TPM info using SDK
  const {
    data: infoData,
    isLoading: infoLoading,
    error,
    refetch: loadStatus,
  } = useApi(
    () => tpm.getInfo(),
    [],
    {
      enabled: !capsLoading && infoCap.enabled,
      onError: (err) => {
        toast({
          title: "Error loading TPM status",
          description: err.message,
          variant: "destructive",
        });
      },
    }
  );

  // Drive Capabilities-panel flags off real handle presence rather
  // than the server-reported `capabilities` array, which currently
  // ships as `[]` from /api/v1/tpm/info — the previous `findCapability(caps, 'hasEK')`
  // path always evaluated to `false` and rendered "No EK / No SRK /
  // No Owner" badges on a fully-provisioned TPM. A 404 / empty body
  // means the corresponding key isn't yet provisioned; any other
  // failure leaves the key unknown (see keyState). We keep the four
  // lookups parallel so a single slow endpoint doesn't stall the page.
  const { data: ekProbe, error: ekError, refetch: refetchEK } = useApi(
    () => tpm.getEK(),
    [],
    { enabled: ekOn, onError: () => {} }
  );
  const { data: srkProbe, error: srkError, refetch: refetchSRK } = useApi(
    () => tpm.getSRK(),
    [],
    { enabled: srkOn, onError: () => {} }
  );
  const { data: iakProbe, error: iakError, refetch: refetchIAK } = useApi(
    () => idevid.getIAKInfo(),
    [],
    { enabled: iakOn, onError: () => {} }
  );
  const { data: idevidProbe, error: idevidError, refetch: refetchIDevID } = useApi(
    () => idevid.getIDevIDInfo(),
    [],
    { enabled: idevidOn, onError: () => {} }
  );

  const loading = capsLoading || infoLoading;

  const refetchAll = React.useCallback(() => {
    loadStatus();
    if (ekOn) refetchEK();
    if (srkOn) refetchSRK();
    if (iakOn) refetchIAK();
    if (idevidOn) refetchIDevID();
  }, [loadStatus, refetchEK, refetchSRK, refetchIAK, refetchIDevID, ekOn, srkOn, iakOn, idevidOn]);

  // Helper to find capability by name
  const findCapability = (caps: TPMCapability[] | undefined, name: string) => {
    return caps?.find(c => c.name === name);
  };

  // The platformd `/api/v1/tpm/info` endpoint emits structured fields
  // for `version`, `capabilities`, `pcrBanks` and `manufacturer`, plus
  // the free-form tpm2-tools `properties-fixed` text in `properties.info`.
  // `manufacturer` is null when the TPM's fixed properties cannot be
  // read, so parse the text blob as a fallback for the display fields.
  const parsePropertyBlob = (blob: string): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!blob) return out;
    blob.split('\n').forEach((line) => {
      const m = line.match(/^\s*([A-Za-z0-9 .\-]+?):\s*(.+?)\s*$/);
      if (m) out[m[1].trim()] = m[2].trim();
    });
    return out;
  };

  // Transform SDK data to local TPMStatus type
  const status: TPMStatus | null = React.useMemo(() => {
    if (!infoData) return null;
    const info = infoData;
    const caps = info.capabilities;
    const props = parsePropertyBlob(info.properties?.info || '');
    // The legacy `findCapability(caps, 'hasEK')` path stays as a fallback
    // for hypothetical future server builds that DO populate the
    // capabilities array; the primary signal is the dedicated endpoint.
    const orCapability = (state: KeyState, name: string): KeyState =>
      findCapability(caps, name)?.supported ? "present" : state;
    const ek = orCapability(keyState(ekProbe, ekError, (d) => !!d.publicKey), 'hasEK');
    const srk = orCapability(keyState(srkProbe, srkError, (d) => !!d.publicKey), 'hasSRK');
    const iak = keyState(iakProbe, iakError, (d) => !!d.keyInfo);
    const idevidState = keyState(idevidProbe, idevidError, (d) => !!d.keyInfo);
    const ownerKeys = [ek, srk, iak];
    const maxAuthFail = parseInt(props['Max Auth Failures'] || findCapability(caps, 'maxAuthFail')?.value || '', 10);
    let owned: boolean | undefined;
    if ((ek === "present" && srk === "present") || findCapability(caps, 'ownershipEstablished')?.supported) owned = true;
    else if (ek === "absent" || srk === "absent") owned = false;
    return {
      available: true,
      enabled: true,
      activated: true,
      // Treat "owned" as "platform has minimum-viable provisioning":
      // EK + a storage hierarchy SRK both present. The capabilities
      // array is currently empty from the server, so the previous
      // `findCapability(caps, 'ownershipEstablished')` always
      // resolved false on a fully-provisioned TPM — the badge said
      // "Not Owned / TPM needs provisioning" while EK + SRK + IAK
      // were all resident at their TCG handles. Driving off real
      // probe data fixes that. A failed probe shows neither.
      owned,
      info: {
        manufacturer: info.manufacturer?.name || props['Manufacturer'] || 'Unknown',
        manufacturerId: info.manufacturer?.id?.toString?.(16) || props['Vendor ID'] || '—',
        vendorString: info.manufacturer?.model || props['Model'] || props['Vendor ID'] || '',
        specVersion: props['Family'] || SPEC_VERSION[info.version] || '2.0',
        specLevel: parseInt(props['Level'] || '0', 10),
        specRevision: parseFloat(props['Revision'] || '0') || 0,
        firmwareVersion: info.manufacturer?.firmwareVersion || props['Firmware'] || '',
        familyIndicator: props['Family'] || SPEC_VERSION[info.version] || '2.0',
        lockoutCounter: parseInt(props['Lockout Counter'] || findCapability(caps, 'lockoutCounter')?.value || '0', 10),
        lockoutRecovery: parseInt(props['Lockout Recovery'] || findCapability(caps, 'lockoutRecovery')?.value || '0', 10),
        maxAuthFail: Number.isNaN(maxAuthFail) ? undefined : maxAuthFail,
      },
      capabilities: {
        // Real handle presence — see the parallel fetches in the
        // component body.
        ek,
        srk,
        iak,
        idevid: idevidState,
        // "Owner" in TPM 2.0 means the OWNER hierarchy has an auth
        // value set; an EK + SRK + IAK trio always implies an
        // owner-equivalent provisioning event. Any of those keys
        // existing satisfies the "ownership established" predicate
        // for display purposes; only all three absent shows there is none.
        owner: orCapability(
          ownerKeys.includes("present") ? "present" : ownerKeys.includes("unknown") ? "unknown" : "absent",
          'hasOwner'
        ),
        ownerAuthSet: findCapability(caps, 'ownerAuthSet')?.supported ?? srk === "present",
        endorsementAuthSet: findCapability(caps, 'endorsementAuthSet')?.supported ?? ek === "present",
        lockoutAuthSet: findCapability(caps, 'lockoutAuthSet')?.supported ?? false,
        isPhysicalPresenceEnabled: findCapability(caps, 'physicalPresence')?.supported ?? false,
        isPlatformHierarchyEnabled: findCapability(caps, 'platformHierarchy')?.supported ?? true,
        isStorageHierarchyEnabled: findCapability(caps, 'storageHierarchy')?.supported ?? true,
        isEndorsementHierarchyEnabled: findCapability(caps, 'endorsementHierarchy')?.supported ?? true,
      },
    };
  }, [infoData, ekProbe, ekError, srkProbe, srkError, iakProbe, iakError, idevidProbe, idevidError]);

  const getStatusBadge = (enabled: boolean, label: string) => (
    <Badge variant={enabled ? "default" : "secondary"}>
      {enabled ? label : `Not ${label}`}
    </Badge>
  );

  if (!capsLoading && !infoCap.enabled) {
    return <NotEnabled testId="tpm-status-not-enabled" title="TPM status" reason={infoCap.reason} />;
  }

  if (loading && !status) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">TPM Status</h1>
            <p className="text-muted-foreground">
              View TPM module status and information
            </p>
          </div>
        </div>
        <div className="flex items-center justify-center h-64">
          <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">TPM Status</h1>
          <p className="text-muted-foreground">
            View TPM module status and information
          </p>
        </div>
        <Gated op={INFO_OP}>
          <Button variant="outline" onClick={() => refetchAll()} disabled={loading}>
            <RefreshCw
              className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </Gated>
      </div>

      {/* Error Message */}
      {error && (
        <div className="flex items-center gap-2 p-4 bg-destructive/10 border border-destructive rounded-lg">
          <AlertCircle className="h-4 w-4 text-destructive" />
          <div>
            <p className="font-medium text-destructive">Error</p>
            <p className="text-sm text-destructive">{error.message}</p>
          </div>
        </div>
      )}

      {status && (
        <>
          {/* Overall Status Cards */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">TPM Status</CardTitle>
                <Shield className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  {status.available ? (
                    <ShieldCheck className="h-5 w-5 text-green-500" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-destructive" />
                  )}
                  <span className="text-2xl font-bold">
                    {status.available ? "Available" : "Unavailable"}
                  </span>
                </div>
                <div className="flex gap-2 mt-2">
                  {getStatusBadge(status.enabled, "Enabled")}
                  {getStatusBadge(status.activated, "Activated")}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Manufacturer</CardTitle>
                <Cpu className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{status.info.manufacturer}</div>
                <p className="text-xs text-muted-foreground">
                  ID: {status.info.manufacturerId}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">TPM Version</CardTitle>
                <HardDrive className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">TPM {status.info.specVersion}</div>
                <p className="text-xs text-muted-foreground">
                  Firmware: {status.info.firmwareVersion}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Ownership</CardTitle>
                <Key className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  {status.owned ? (
                    <ShieldCheck className="h-5 w-5 text-green-500" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-orange-500" />
                  )}
                  <span className="text-2xl font-bold">
                    {status.owned === undefined ? "Unknown" : status.owned ? "Owned" : "Not Owned"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {status.owned === undefined
                    ? "The key reads did not show whether the TPM is provisioned"
                    : status.owned ? "TPM is provisioned" : "TPM needs provisioning"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Detailed Information */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>TPM Information</CardTitle>
                <CardDescription>
                  Detailed TPM module specifications
                </CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="space-y-3">
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Vendor String</dt>
                    <dd className="text-sm font-medium">{status.info.vendorString}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Spec Level</dt>
                    <dd className="text-sm font-medium">{status.info.specLevel}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Spec Revision</dt>
                    <dd className="text-sm font-medium">{status.info.specRevision}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Family Indicator</dt>
                    <dd className="text-sm font-medium">{status.info.familyIndicator}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Lockout Counter</dt>
                    <dd className="text-sm font-medium">{status.info.lockoutCounter}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Lockout Recovery (sec)</dt>
                    <dd className="text-sm font-medium">{status.info.lockoutRecovery}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sm text-muted-foreground">Max Auth Failures</dt>
                    <dd className="text-sm font-medium">{status.info.maxAuthFail ?? "Unknown"}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Capabilities</CardTitle>
                <CardDescription>
                  TPM capability and hierarchy status
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-medium mb-2">Key Presence</h4>
                    <div className="flex flex-wrap gap-2">
                      <KeyBadge name="EK" state={status.capabilities.ek} />
                      <KeyBadge name="SRK" state={status.capabilities.srk} />
                      <KeyBadge name="IAK" state={status.capabilities.iak} />
                      <KeyBadge name="IDevID" state={status.capabilities.idevid} />
                      <KeyBadge name="Owner" state={status.capabilities.owner} present="Owner Set" />
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-medium mb-2">Authorization</h4>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant={status.capabilities.ownerAuthSet ? "default" : "outline"}>
                        Owner Auth
                      </Badge>
                      <Badge variant={status.capabilities.endorsementAuthSet ? "default" : "outline"}>
                        Endorsement Auth
                      </Badge>
                      <Badge variant={status.capabilities.lockoutAuthSet ? "default" : "outline"}>
                        Lockout Auth
                      </Badge>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-medium mb-2">Hierarchies</h4>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant={status.capabilities.isPlatformHierarchyEnabled ? "default" : "outline"}>
                        Platform
                      </Badge>
                      <Badge variant={status.capabilities.isStorageHierarchyEnabled ? "default" : "outline"}>
                        Storage
                      </Badge>
                      <Badge variant={status.capabilities.isEndorsementHierarchyEnabled ? "default" : "outline"}>
                        Endorsement
                      </Badge>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-medium mb-2">Physical Presence</h4>
                    <Badge variant={status.capabilities.isPhysicalPresenceEnabled ? "default" : "outline"}>
                      {status.capabilities.isPhysicalPresenceEnabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
