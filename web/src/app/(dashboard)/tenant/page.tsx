"use client";

/**
 * Tenant Dashboard Page
 *
 * Displays tenant information, members, and invitations.
 * Uses the trusted-platform-sdk for API interactions.
 */

import * as React from "react";
import { Building2, Mail, Settings, Users, AlertCircle, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/contexts/AuthContext";
import { useTenant, useIAM, useApi, useInvitation, useToast } from "@/hooks";
import type { Tenant, TenantSettings } from "@/types/tenant";
import type {
  ApiResponse,
  Invitation,
  ListInvitationsRequest,
  ListInvitationsResponse,
} from "trusted-platform-sdk";
import { InitialAdminInvitationForm } from "@/components/features/tenant/initial-admin-invitation-form";
import { NotEnabled } from "@/components/features/capabilities/not-enabled";
import { useCapabilities } from "@/hooks/use-capabilities";
import { LIST_USERS_OP, listAllUsers, roleUsersState, type RoleUsersState } from "../iam/roles/role-users";

/**
 * The member count: shown only when every user was read, the ellipsis while
 * they load, and Unknown with the reason when the list cannot be shown to be
 * complete.
 */
function MemberCount({ members, testId }: { members: RoleUsersState; testId: string }) {
  if (members.status === "unavailable") {
    return (
      <span className="text-muted-foreground" title={members.reason} data-testid={`${testId}-unknown`}>
        Unknown
      </span>
    );
  }
  if (members.status === "loading") {
    return (
      <span className="text-muted-foreground" aria-label="Loading members" data-testid={`${testId}-loading`}>
        …
      </span>
    );
  }
  return <span data-testid={testId}>{members.users.length}</span>;
}

/** The capability the invitations page checks for the same list call. */
const LIST_INVITATIONS_OP = "GET /api/v1/invitations";
const INVITATIONS_PAGE_SIZE = 100;
const INVITATIONS_MAX_PAGES = 100;

type ListInvitations = (request: ListInvitationsRequest) => Promise<ApiResponse<ListInvitationsResponse>>;

type PendingInvitationsState =
  | { status: "loading" }
  | { status: "unavailable"; reason: string }
  | { status: "ready"; count: number };

// The list route writes the status by its protojson enum name
// (INVITATION_STATUS_PENDING); the SDK's own type says "pending".
function isPending(status: unknown): boolean {
  const s = String(status ?? "").toUpperCase();
  return s === "PENDING" || s === "INVITATION_STATUS_PENDING";
}

// A count from the answer: protojson may write a 64-bit count as a string.
function knownCount(value: unknown): number | undefined {
  const n = typeof value === "string" && /^[0-9]+$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

/**
 * Reads every page of the invitation list and counts the pending ones. It
 * answers a count only when the answers show the list is complete: the
 * server's total is reached, or, without a total, an empty page ends it.
 */
async function countPendingInvitations(list: ListInvitations): Promise<ApiResponse<{ pending: number }>> {
  const fail = (message: string, error?: ApiResponse<unknown>["error"]): ApiResponse<{ pending: number }> => ({
    success: false,
    error: error ?? { code: "INVITATIONS_INCOMPLETE", message },
  });
  const byId = new Map<string, Invitation>();
  const count = () => [...byId.values()].filter((inv) => isPending(inv.status)).length;
  for (let page = 1; page <= INVITATIONS_MAX_PAGES; page++) {
    let answer: ApiResponse<ListInvitationsResponse>;
    try {
      answer = await list({ page, pageSize: INVITATIONS_PAGE_SIZE });
    } catch (err) {
      return fail(err instanceof Error ? err.message : "The invitations could not be read");
    }
    if (!answer?.success) {
      return fail(answer?.error?.message || "The invitations could not be read", answer?.error);
    }
    const invitations = answer.data?.invitations;
    if (!Array.isArray(invitations)) {
      return fail("The server sent no invitation list");
    }
    const before = byId.size;
    for (const inv of invitations) {
      if (inv && (typeof inv.id === "string" || typeof inv.id === "number")) byId.set(String(inv.id), inv);
    }
    const total = knownCount(answer.data?.pagination?.totalItems) ?? knownCount(answer.data?.total);
    if (total !== undefined && byId.size >= total) {
      return { success: true, data: { pending: count() } };
    }
    if (byId.size === before) {
      // A page with nothing new ends the list. Without a total only an empty
      // page shows the end; with a total, the list fell short of it.
      if (total === undefined && invitations.length === 0) {
        return { success: true, data: { pending: count() } };
      }
      return fail("The invitation list ended before every invitation was read");
    }
  }
  return fail("The invitation list is longer than the console reads");
}

function PendingInvitationsCount({ state, testId }: { state: PendingInvitationsState; testId: string }) {
  if (state.status === "unavailable") {
    return (
      <span className="text-muted-foreground" title={state.reason} data-testid={`${testId}-unknown`}>
        Unknown
      </span>
    );
  }
  if (state.status === "loading") {
    return (
      <span className="text-muted-foreground" aria-label="Loading invitations" data-testid={`${testId}-loading`}>
        …
      </span>
    );
  }
  return <span data-testid={testId}>{state.count}</span>;
}

// Extended tenant type for UI with computed settings
interface UITenant extends Tenant {
  plan: 'free' | 'pro' | 'enterprise';
  settings: TenantSettings;
}

// SDK Tenant type
interface SDKTenant {
  id: string;
  name: string;
  displayName?: string;
  state?: string;
  computeQuota?: { maxVms?: number; maxVcpus?: number; maxMemoryMb?: number; maxDiskGb?: number; maxContainers?: number };
  networkQuota?: { maxBridges?: number; maxPorts?: number; maxBandwidthMbps?: number };
  storageQuota?: { maxVolumesGb?: number; maxSnapshots?: number };
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  createdAt?: string;
  updatedAt?: string;
}

// Convert backend tenant to UI format
function toUITenant(tenant: SDKTenant): UITenant {
  let plan: 'free' | 'pro' | 'enterprise' = 'free';
  if (tenant.labels?.plan) {
    plan = tenant.labels.plan as 'free' | 'pro' | 'enterprise';
  } else if (tenant.computeQuota && (tenant.computeQuota.maxVms || 0) > 10) {
    plan = 'enterprise';
  } else if (tenant.computeQuota && (tenant.computeQuota.maxVms || 0) > 5) {
    plan = 'pro';
  }

  const settings: TenantSettings = {
    allowedDomains: tenant.labels?.allowed_domains?.split(',').filter(Boolean) || [],
    maxMembers: tenant.computeQuota?.maxVcpus || 10,
    features: tenant.annotations?.features?.split(',').filter(Boolean) || [],
  };

  return {
    id: tenant.id,
    name: tenant.name,
    display_name: tenant.displayName || tenant.name,
    state: (tenant.state as 'created' | 'active' | 'suspended' | 'deleted') || 'active',
    compute_quota: tenant.computeQuota ? {
      max_vms: tenant.computeQuota.maxVms || 0,
      max_containers: tenant.computeQuota.maxContainers || 0,
      max_vcpus: tenant.computeQuota.maxVcpus || 0,
      max_memory_mb: tenant.computeQuota.maxMemoryMb || 0,
      max_disk_gb: tenant.computeQuota.maxDiskGb || 0,
    } : undefined,
    network_quota: tenant.networkQuota ? {
      max_bridges: tenant.networkQuota.maxBridges || 0,
      max_ports: tenant.networkQuota.maxPorts || 0,
      max_bandwidth_mbps: tenant.networkQuota.maxBandwidthMbps || 0,
    } : undefined,
    storage_quota: tenant.storageQuota ? {
      max_volumes_gb: tenant.storageQuota.maxVolumesGb || 0,
      max_snapshots: tenant.storageQuota.maxSnapshots || 0,
    } : undefined,
    labels: tenant.labels,
    annotations: tenant.annotations,
    created_at: tenant.createdAt || new Date().toISOString(),
    updated_at: tenant.updatedAt || new Date().toISOString(),
    plan,
    settings,
  };
}

export default function TenantPage() {
  const { tenantId, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const tenantService = useTenant();
  const iam = useIAM();

  // #301: the server decides who may invite a tenant's first owner (the
  // system tenant only); a refusal is thrown so the form shows it.
  const createOwnerInvitation = React.useCallback(
    async (targetTenantId: string, email: string): Promise<Invitation> => {
      const response = await tenantService.createInitialAdminInvitation(targetTenantId, email);
      if (!response.success || !response.data) {
        throw new Error(response.error?.message || "Could not create the owner invitation");
      }
      return response.data.invitation;
    },
    [tenantService],
  );

  // #2033: the page reads the tenant only while the server serves it.
  const { loading: capsLoading, capability } = useCapabilities();
  const getCap = capability("GET /api/v1/tenants/{id}");
  const canRead = !capsLoading && getCap.enabled;

  // Fetch tenant data using SDK
  const {
    data: tenantData,
    isLoading: tenantLoading,
    error: tenantError,
    refetch: refetchTenant,
  } = useApi(
    () => tenantId ? tenantService.getTenant(tenantId) : Promise.resolve({ success: true, data: null }),
    [tenantId, canRead],
    {
      enabled: canRead,
      onError: (err) => {
        toast({
          title: "Error loading tenant",
          description: err.message,
          variant: "destructive",
        });
      },
    }
  );

  // The members are the tenant's users: read every page of the list, so the
  // count is known only when the list is complete.
  const listCap = capability(LIST_USERS_OP);
  const canList = canRead && listCap.enabled;
  const {
    data: usersData,
    isLoading: usersLoading,
    error: usersError,
  } = useApi(
    () => tenantId && canList
      ? listAllUsers((request) => iam.listUsers(request), tenantId)
      : Promise.resolve({ success: true, data: null }),
    [tenantId, canList],
    { enabled: canList }
  );
  const members = React.useMemo(
    () => roleUsersState({
      capsLoading,
      listCap: { enabled: listCap.enabled, reason: listCap.reason },
      isLoading: usersLoading,
      error: usersError,
      data: usersData,
    }),
    [capsLoading, listCap.enabled, listCap.reason, usersLoading, usersError, usersData]
  );

  // Transform data
  const tenant = React.useMemo(() => {
    if (!tenantData?.tenant) return null;
    return toUITenant(tenantData.tenant);
  }, [tenantData]);

  // The pending invitations: read every page of the invitation list, so the
  // count is known only when the list is complete.
  const { service: invitationService } = useInvitation();
  const invitationsCap = capability(LIST_INVITATIONS_OP);
  const canListInvitations = canRead && invitationsCap.enabled;
  const {
    data: invitationsData,
    isLoading: invitationsLoading,
    error: invitationsError,
  } = useApi(
    () => canListInvitations
      ? countPendingInvitations((request) => invitationService.list(request))
      : Promise.resolve({ success: true, data: null }),
    [canListInvitations],
    { enabled: canListInvitations }
  );
  const pendingInvitations = React.useMemo<PendingInvitationsState>(() => {
    if (capsLoading) return { status: "loading" };
    if (!invitationsCap.enabled) {
      return { status: "unavailable", reason: invitationsCap.reason || "This session may not list invitations" };
    }
    if (invitationsError) {
      return { status: "unavailable", reason: invitationsError.message || "The invitations could not be read" };
    }
    if (invitationsLoading || typeof invitationsData?.pending !== "number") return { status: "loading" };
    return { status: "ready", count: invitationsData.pending };
  }, [capsLoading, invitationsCap.enabled, invitationsCap.reason, invitationsError, invitationsLoading, invitationsData]);

  const isLoading = authLoading || capsLoading || tenantLoading;

  const fetchData = () => {
    refetchTenant();
  };

  if (!capsLoading && !getCap.enabled) {
    return <NotEnabled testId="tenant-not-enabled" title="Tenant" reason={getCap.reason} />;
  }

  if (tenantError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Tenant"
          description="Manage your organization settings"
        />
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center text-center space-y-4">
              <AlertCircle className="h-12 w-12 text-destructive" />
              <div>
                <p className="font-medium text-destructive">Error loading tenant</p>
                <p className="text-sm text-muted-foreground mt-1">{tenantError.message}</p>
              </div>
              <Button onClick={fetchData} variant="outline">
                <RefreshCw className="h-4 w-4 mr-2" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!tenantId) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Tenant"
          description="Manage your organization settings"
        />
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center text-center space-y-4">
              <Building2 className="h-12 w-12 text-muted-foreground" />
              <div>
                <p className="font-medium">No tenant selected</p>
                <p className="text-sm text-muted-foreground mt-1">
                  You are not currently associated with a tenant. Contact your administrator or create a new organization.
                </p>
              </div>
              <Button onClick={() => window.location.href = '/admin/tenant'}>
                Create Organization
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenant"
        description="Manage your organization settings and members"
      />

      {isLoading || !tenant ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-4 w-48 mt-2" />
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4">
                <Skeleton className="h-20" />
                <Skeleton className="h-20" />
                <Skeleton className="h-20" />
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          {/* Tenant Info Card */}
          <Card>
            <CardHeader className="flex flex-row items-start justify-between space-y-0">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5" />
                  {tenant.display_name || tenant.name}
                </CardTitle>
                {/* The Badge renders a div, which a p (CardDescription) may not hold. */}
                <div className="flex items-center">
                  {tenant.state && (
                    <Badge
                      variant={tenant.state === "active" ? "default" : "secondary"}
                      className="mr-2"
                    >
                      {tenant.state}
                    </Badge>
                  )}
                  <CardDescription>
                    Created{" "}
                    {new Date(tenant.created_at).toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </CardDescription>
                </div>
              </div>
              <Badge variant="outline">{tenant.plan}</Badge>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Total Members</p>
                  <p className="text-2xl font-bold">
                    <MemberCount members={members} testId="tenant-member-count" />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Max: {tenant.settings.maxMembers}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Pending Invitations</p>
                  <p className="text-2xl font-bold">
                    <PendingInvitationsCount state={pendingInvitations} testId="tenant-pending-invitations" />
                  </p>
                  <p className="text-xs text-muted-foreground">Awaiting acceptance</p>
                </div>
              </div>

              {tenant.settings.features.length > 0 && (
                <>
                  <Separator className="my-4" />
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Enabled Features</p>
                    <div className="flex flex-wrap gap-2">
                      {tenant.settings.features.map((feature) => (
                        <Badge key={feature} variant="outline">
                          {feature}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {tenant.settings.allowedDomains && tenant.settings.allowedDomains.length > 0 && (
                <>
                  <Separator className="my-4" />
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Allowed Domains</p>
                    <div className="flex flex-wrap gap-2">
                      {tenant.settings.allowedDomains.map((domain) => (
                        <Badge key={domain} variant="secondary">
                          {domain}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Members
                </CardTitle>
                <CardDescription>
                  Manage team members and their roles
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-2xl font-bold">
                        <MemberCount members={members} testId="tenant-members-card-count" />
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Total members
                      </p>
                    </div>
                    <Button asChild>
                      <a href="/tenant/members">View All Members</a>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Mail className="h-5 w-5" />
                  Invitations
                </CardTitle>
                <CardDescription>Pending invitations to join</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-2xl font-bold">
                        <PendingInvitationsCount state={pendingInvitations} testId="tenant-invitations-card-count" />
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Awaiting acceptance
                      </p>
                    </div>
                    <Button asChild variant="outline">
                      <a href="/tenant/invitations">Manage Invitations</a>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Tenant owner invitation
              </CardTitle>
              <CardDescription>
                Invite the first owner of another tenant. Only the system tenant
                can invite another tenant&apos;s first owner; the server refuses
                anyone else.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InitialAdminInvitationForm onSubmit={createOwnerInvitation} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Quick Settings
              </CardTitle>
              <CardDescription>Common configuration options</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <Button variant="outline" className="h-auto justify-start p-4">
                  <div className="text-left">
                    <p className="font-medium">Domain Settings</p>
                    <p className="text-sm text-muted-foreground">
                      Configure allowed email domains
                    </p>
                  </div>
                </Button>
                <Button variant="outline" className="h-auto justify-start p-4" asChild>
                  <a href="/tenant/quotas">
                    <div className="text-left">
                      <p className="font-medium">Resource Quotas</p>
                      <p className="text-sm text-muted-foreground">
                        View compute, network, storage limits
                      </p>
                    </div>
                  </a>
                </Button>
                <Button variant="outline" className="h-auto justify-start p-4">
                  <div className="text-left">
                    <p className="font-medium">Feature Access</p>
                    <p className="text-sm text-muted-foreground">
                      Enable or disable features
                    </p>
                  </div>
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
