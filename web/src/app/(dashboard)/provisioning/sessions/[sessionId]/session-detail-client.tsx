'use client';

/**
 * Provisioning Session Detail Page
 * QR code landing page for operators to assign a profile to a device
 *
 * This page is accessed when an operator scans the QR code displayed on a
 * device's initial boot screen. The operator can assign a template to
 * create a profile or create a fully custom profile directly.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter, useParams, usePathname } from 'next/navigation';
import { resolveDynamicId } from '@/utils/dynamic-route';
import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Cpu,
  Network,
  Clock,
  XCircle,
  LayoutTemplate,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast, useApi, useDevice, useMutation, useDeviceTemplates } from '@/hooks';
import { Gated } from '@/components/features/capabilities/gated';
import { useCapabilities } from '@/hooks/use-capabilities';
import type {
  DeviceRole,
  CreateProfileFromTemplateRequest,
  CreateProfileRequest,
} from 'trusted-platform-sdk';
import { profileOverrides } from '@/lib/device-profile-networks';
import { ASSIGNABLE_DEVICE_ROLES, deviceRoleLabel, toDeviceRole } from '@/lib/device-role';
import { ReadErrorAlert } from '@/components/features/read-error-alert';
import { errorMessage } from '@/lib/backend-unavailable';
import { isNotFound } from '@/lib/not-found';

const TEMPLATES_OP = 'GET /api/v1/device/templates';
const FULFIL_OP = 'POST /api/v1/provisioning/sessions/{sessionID}/fulfill';
// #14: the page re-reads the session so a change appears without a reload.
const POLL_INTERVAL_MS = 10_000;

// ============================================================================
// Helper Functions
// ============================================================================

type SessionStatus = 'pending' | 'fulfilled' | 'expired';

function getSessionStatus(fulfilled: boolean, expiresAt: string): SessionStatus {
  if (fulfilled) return 'fulfilled';
  if (new Date(expiresAt) < new Date()) return 'expired';
  return 'pending';
}

function getStatusBadge(status: SessionStatus) {
  switch (status) {
    case 'pending':
      return (
        <Badge variant="outline" className="border-yellow-500 text-yellow-600 dark:text-yellow-400">
          <Clock className="mr-1 h-3 w-3" />
          Pending
        </Badge>
      );
    case 'fulfilled':
      return (
        <Badge variant="outline" className="border-green-500 text-green-600 dark:text-green-400">
          <CheckCircle2 className="mr-1 h-3 w-3" />
          Fulfilled
        </Badge>
      );
    case 'expired':
      return (
        <Badge variant="outline" className="border-red-500 text-red-600 dark:text-red-400">
          <XCircle className="mr-1 h-3 w-3" />
          Expired
        </Badge>
      );
  }
}

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * fulfilSession links the created profile to the waiting session. The SDK
 * reports a refusal in the response, not by throwing, so the mutation would
 * otherwise report a device provisioned that the server never bound.
 */
async function fulfilSession(
  deviceService: ReturnType<typeof useDevice>,
  sessionId: string,
  profileId: string | undefined
): Promise<void> {
  if (!profileId) {
    throw new Error('The server returned no profile id, so the session was not fulfilled.');
  }
  const response = await deviceService.fulfillProvisioningSession({
    session_id: sessionId,
    profile_id: profileId,
  });
  if (response.error !== undefined) {
    throw new Error(
      `Profile ${profileId} was created, but the session was not fulfilled: ${response.error.message}`
    );
  }
}

// ============================================================================
// Main Component
// ============================================================================

export default function SessionDetailClient() {
  const params = useParams<{ sessionId: string }>();
  const pathname = usePathname();
  const sessionId = resolveDynamicId(params, pathname, 'sessions', 'sessionId');
  const router = useRouter();
  const { toast } = useToast();
  const deviceService = useDevice();

  const [activeTab, setActiveTab] = useState<'template' | 'custom'>('template');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [isFulfilled, setIsFulfilled] = useState(false);
  const [createdProfileId, setCreatedProfileId] = useState<string | null>(null);

  // Template form state
  const [templateEkSerial, setTemplateEkSerial] = useState('');
  const [templateMacAddress, setTemplateMacAddress] = useState('');
  const [templateStaticIp, setTemplateStaticIp] = useState('');

  // Custom profile form state
  const [profileName, setProfileName] = useState('');
  const [profileRole, setProfileRole] = useState<DeviceRole>('server');
  const [profileEkSerial, setProfileEkSerial] = useState('');
  const [profileMacAddress, setProfileMacAddress] = useState('');

  // #2046: the page reads the session only when the server offers GetSession.
  const { loading: capsLoading, capability } = useCapabilities();
  const readCap = capability('GET /api/v1/provisioning/sessions/{sessionID}');
  const readOn = !capsLoading && readCap.enabled;

  // #14: templates are read only when the server offers the list, and a failed
  // read is shown as one, not as "no templates".
  const templatesCap = capability(TEMPLATES_OP);
  const templatesOn = !capsLoading && templatesCap.enabled;
  const {
    templates,
    isLoading: templatesLoading,
    error: templatesError,
    refetch: refetchTemplates,
  } = useDeviceTemplates(undefined, undefined, { enabled: templatesOn });

  // #14: the form takes the device's identifiers from the first read only, so
  // a later refresh does not overwrite what the operator typed.
  const formSeeded = useRef(false);
  // #14: a profile created for this session whose fulfilment was refused; a
  // retry fulfils with it instead of creating a second profile.
  const templateCreated = useRef<Awaited<ReturnType<typeof deviceService.createProfileFromTemplate>> | null>(null);
  const customCreated = useRef<Awaited<ReturnType<typeof deviceService.createProfile>> | null>(null);

  const {
    data: session,
    isLoading: sessionLoading,
    error: sessionError,
    refetch,
  } = useApi(
    () => deviceService.getProvisioningSession(sessionId),
    [sessionId],
    {
      enabled: readOn,
      onSuccess: (data) => {
        if (data) {
          if (!formSeeded.current) {
            formSeeded.current = true;
            setTemplateEkSerial(data.ek_serial ?? '');
            setTemplateMacAddress(data.mac_address ?? '');
            setProfileEkSerial(data.ek_serial ?? '');
            setProfileMacAddress(data.mac_address ?? '');
          }
          if (data.fulfilled) {
            setIsFulfilled(true);
          }
        }
      },
      onError: (err) => {
        toast({
          title: 'Error loading session',
          description: errorMessage(err, 'The session could not be read.'),
          variant: 'destructive',
        });
      },
    }
  );

  // Mutation: create the profile from the template, then fulfil the session
  // with it; a refused fulfilment fails the mutation.
  const createFromTemplateMutation = useMutation(
    async (request: CreateProfileFromTemplateRequest) => {
      const profileResponse =
        templateCreated.current ?? (await deviceService.createProfileFromTemplate(request));
      if (profileResponse.error !== undefined) return profileResponse;
      if (profileResponse.data?.id) templateCreated.current = profileResponse;
      await fulfilSession(deviceService, sessionId, profileResponse.data?.id);
      templateCreated.current = null;
      return profileResponse;
    },
    {
      onSuccess: (profileResponse) => {
        const profileId = profileResponse?.id ?? null;
        setCreatedProfileId(profileId);
        setIsFulfilled(true);
        toast({
          title: 'Device provisioned',
          description: 'Profile created and session fulfilled. The device will resume installation.',
          variant: 'success',
        });
      },
      onError: (err) => {
        toast({
          title: 'Error provisioning device',
          description: errorMessage(err, 'The device was not provisioned.'),
          variant: 'destructive',
        });
      },
    }
  );

  // Mutation: create the custom profile, then fulfil the session with it; a
  // refused fulfilment fails the mutation.
  const createCustomProfileMutation = useMutation(
    async (request: CreateProfileRequest) => {
      const profileResponse = customCreated.current ?? (await deviceService.createProfile(request));
      if (profileResponse.error !== undefined) return profileResponse;
      if (profileResponse.data?.profile?.id) customCreated.current = profileResponse;
      await fulfilSession(deviceService, sessionId, profileResponse.data?.profile?.id);
      customCreated.current = null;
      return profileResponse;
    },
    {
      onSuccess: (profileResponse) => {
        const profileId = profileResponse?.profile?.id ?? null;
        setCreatedProfileId(profileId);
        setIsFulfilled(true);
        toast({
          title: 'Device provisioned',
          description: 'Profile created and session fulfilled. The device will resume installation.',
          variant: 'success',
        });
      },
      onError: (err) => {
        toast({
          title: 'Error creating profile',
          description: errorMessage(err, 'The profile was not created.'),
          variant: 'destructive',
        });
      },
    }
  );

  // Success state after provisioning: re-read the session once so the page
  // shows what the server recorded. A refetch in render looped forever.
  const sessionFulfilled = session?.fulfilled;
  useEffect(() => {
    if (isFulfilled && sessionFulfilled === false) {
      refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFulfilled, sessionFulfilled]);

  // #14: re-read the session every 10 seconds while it is offered and not yet
  // provisioned; the interval stops when the page closes.
  useEffect(() => {
    if (!readOn || isFulfilled) return;
    const interval = setInterval(() => {
      refetch();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [readOn, isFulfilled, refetch]);

  const fulfilOn = capability(FULFIL_OP).enabled;

  const handleCreateFromTemplate = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A disabled button can still submit the form, so check the capability too.
    if (!fulfilOn) return;
    if (!selectedTemplateId) {
      toast({
        title: 'No template selected',
        description: 'Please select a template to continue',
        variant: 'destructive',
      });
      return;
    }

    createFromTemplateMutation.mutate({
      templateId: selectedTemplateId,
      overrides: profileOverrides({
        staticIp: templateStaticIp,
        ekSerial: templateEkSerial,
        macAddress: templateMacAddress,
      }),
    });
  };

  const handleCreateCustomProfile = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fulfilOn) return;
    createCustomProfileMutation.mutate({
      profile: {
        name: profileName,
        role: profileRole,
        ek_serial: profileEkSerial || undefined,
        mac_address: profileMacAddress || undefined,
      },
    });
  };

  if (!capsLoading && !readCap.enabled) {
    return (
      <div className="flex flex-col gap-6">
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => router.push('/provisioning/sessions')}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Sessions
        </Button>
        <Card data-testid="session-not-enabled">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            Session reads are not enabled on this server: {readCap.reason ?? 'not offered'}
          </CardContent>
        </Card>
      </div>
    );
  }

  // #14: a provisioned device stays provisioned even if a later read fails.
  if (isFulfilled) {
    return (
      <div className="flex flex-col gap-6 max-w-lg mx-auto">
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => router.push('/provisioning/sessions')}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Sessions
        </Button>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 pt-8 pb-8 text-center">
            <CheckCircle2 className="h-16 w-16 text-green-500" />
            <h2 className="text-2xl font-bold">Device Provisioned</h2>
            <p className="text-muted-foreground">
              The device profile has been created and the provisioning session has been
              fulfilled. The device will automatically resume its installation process.
            </p>
            <div className="flex gap-3 flex-wrap justify-center">
              <Button variant="outline" onClick={() => router.push('/provisioning/sessions')}>
                View All Sessions
              </Button>
              {createdProfileId && (
                <Button onClick={() => router.push(`/devices/profiles/${createdProfileId}`)}>
                  View Profile
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // A refresh keeps the page (and what was typed) on screen; only the first
  // read shows the loader.
  if (capsLoading || (sessionLoading && !session)) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto" />
          <p className="mt-2 text-sm text-muted-foreground">Loading session...</p>
        </div>
      </div>
    );
  }

  // #14: "Session Not Found" only for a not-found answer; any other failure
  // shows the server's message with Retry.
  if (!session && sessionError && !isNotFound(sessionError)) {
    return (
      <div className="flex flex-col gap-6">
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => router.push('/provisioning/sessions')}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Sessions
        </Button>
        <ReadErrorAlert
          testId="session-error"
          title="Error Loading Session"
          error={sessionError}
          fallback="The provisioning session could not be read."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-col gap-6">
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => router.push('/provisioning/sessions')}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Sessions
        </Button>
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Session Not Found</AlertTitle>
          <AlertDescription>
            This provisioning session could not be found or has expired.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const status = getSessionStatus(session.fulfilled, session.expires_at);

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      {/* Back navigation */}
      <Button
        variant="ghost"
        className="w-fit"
        onClick={() => router.push('/provisioning/sessions')}
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back to Sessions
      </Button>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Provisioning Session</h1>
          <p className="text-muted-foreground font-mono text-sm mt-1">{sessionId}</p>
        </div>
        {getStatusBadge(status)}
      </div>

      {/* #14: a failed refresh keeps the session already read, with the error above it. */}
      {sessionError && (
        <ReadErrorAlert
          testId="session-error"
          title="Error Refreshing Session"
          error={sessionError}
          fallback="The provisioning session could not be read."
          onRetry={() => refetch()}
        />
      )}

      {/* Session Info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Device Information</CardTitle>
          <CardDescription>Reported by the device during boot</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Cpu className="h-4 w-4" />
              EK Serial
            </span>
            <span className="font-mono text-sm">{session.ek_serial || 'Not reported'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Network className="h-4 w-4" />
              MAC Address
            </span>
            <span className="font-mono text-sm">{session.mac_address || 'Not reported'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              Created
            </span>
            <span className="text-sm">{formatDate(session.created_at)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              Expires
            </span>
            <span className="text-sm">{formatDate(session.expires_at)}</span>
          </div>
        </CardContent>
      </Card>

      {status === 'expired' && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Session Expired</AlertTitle>
          <AlertDescription>
            This provisioning session has expired and can no longer be fulfilled.
            The device will need to restart its provisioning process.
          </AlertDescription>
        </Alert>
      )}

      {status === 'pending' && (
        <>
          <Separator />

          {/* Provisioning Options */}
          <div>
            <h2 className="text-lg font-semibold mb-1">Assign a Profile</h2>
            <p className="text-sm text-muted-foreground">
              Choose how to provision this device. Once a profile is assigned, the device
              will automatically continue its installation.
            </p>
          </div>

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'template' | 'custom')}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="template" className="flex items-center gap-2">
                <LayoutTemplate className="h-4 w-4" />
                From Template
              </TabsTrigger>
              <TabsTrigger value="custom" className="flex items-center gap-2">
                <Plus className="h-4 w-4" />
                Custom Profile
              </TabsTrigger>
            </TabsList>

            {/* Template Option */}
            <TabsContent value="template">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Create Profile from Template</CardTitle>
                  <CardDescription>
                    Select a predefined template and optionally customize device-specific settings
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateFromTemplate} className="grid gap-4">
                    <div className="grid gap-2">
                      <Label>Template</Label>
                      {!capsLoading && !templatesCap.enabled ? (
                        <p
                          className="text-sm text-muted-foreground"
                          data-testid="session-templates-not-enabled"
                        >
                          Templates are not offered on this server: {templatesCap.reason ?? 'not offered'}
                        </p>
                      ) : templatesError ? (
                        <ReadErrorAlert
                          testId="session-templates-error"
                          title="Error Loading Templates"
                          error={templatesError}
                          fallback="The templates could not be read."
                          onRetry={() => refetchTemplates()}
                        />
                      ) : capsLoading || templatesLoading ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Loading templates...
                        </div>
                      ) : templates.length === 0 ? (
                        <Alert>
                          <AlertCircle className="h-4 w-4" />
                          <AlertDescription>
                            No templates available.{' '}
                            <Button
                              variant="link"
                              className="h-auto p-0"
                              onClick={() => router.push('/devices/templates')}
                            >
                              Create a template first
                            </Button>
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                          <SelectTrigger>
                            <SelectValue placeholder="Choose a device template..." />
                          </SelectTrigger>
                          <SelectContent>
                            {templates
                              .filter((t) => t.id != null && String(t.id) !== '')
                              .map((t) => (
                                <SelectItem key={t.id} value={String(t.id)}>
                                  {t.name} — {t.role}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    <Separator />
                    <p className="text-sm font-medium">Device-Specific Overrides (optional)</p>

                    <div className="grid gap-2">
                      <Label htmlFor="t-ekserial">EK Serial</Label>
                      <Input
                        id="t-ekserial"
                        value={templateEkSerial}
                        onChange={(e) => setTemplateEkSerial(e.target.value)}
                        placeholder="TPM EK serial number"
                        className="font-mono"
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="t-mac">MAC Address</Label>
                      <Input
                        id="t-mac"
                        value={templateMacAddress}
                        onChange={(e) => setTemplateMacAddress(e.target.value)}
                        placeholder="00:11:22:33:44:55"
                        className="font-mono"
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="t-staticip">Static IP (optional)</Label>
                      <Input
                        id="t-staticip"
                        value={templateStaticIp}
                        onChange={(e) => setTemplateStaticIp(e.target.value)}
                        placeholder="Leave blank to use DHCP from template"
                        className="font-mono"
                      />
                    </div>

                    <Gated op="POST /api/v1/provisioning/sessions/{sessionID}/fulfill">
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={
                        !selectedTemplateId ||
                        createFromTemplateMutation.isLoading ||
                        templatesLoading
                      }
                    >
                      {createFromTemplateMutation.isLoading && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      Create Profile and Provision Device
                    </Button>
                    </Gated>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Custom Profile Option */}
            <TabsContent value="custom">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Create Custom Profile</CardTitle>
                  <CardDescription>
                    Define a completely custom profile for this device
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateCustomProfile} className="grid gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="p-name">Profile Name</Label>
                      <Input
                        id="p-name"
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        placeholder="e.g., prod-server-01"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="p-role">Device Role</Label>
                      <Select
                        value={profileRole}
                        onValueChange={(v) => setProfileRole(toDeviceRole(v))}
                      >
                        <SelectTrigger id="p-role">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ASSIGNABLE_DEVICE_ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {deviceRoleLabel(role)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="p-ekserial">EK Serial</Label>
                      <Input
                        id="p-ekserial"
                        value={profileEkSerial}
                        onChange={(e) => setProfileEkSerial(e.target.value)}
                        placeholder="TPM EK serial number"
                        className="font-mono"
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="p-mac">MAC Address</Label>
                      <Input
                        id="p-mac"
                        value={profileMacAddress}
                        onChange={(e) => setProfileMacAddress(e.target.value)}
                        placeholder="00:11:22:33:44:55"
                        className="font-mono"
                      />
                    </div>

                    <Gated op="POST /api/v1/provisioning/sessions/{sessionID}/fulfill">
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={!profileName || createCustomProfileMutation.isLoading}
                    >
                      {createCustomProfileMutation.isLoading && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      Create Profile and Provision Device
                    </Button>
                    </Gated>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
