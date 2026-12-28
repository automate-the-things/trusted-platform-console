'use client';

/**
 * Role Detail Page
 *
 * Displays detailed role information with permission management and assigned users.
 * The pinned SDK lists no permission catalogue, so the edit form takes the
 * permissions as comma-separated text, as the new-role page does.
 */

import React, { useMemo, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { resolveDynamicId } from '@/utils/dynamic-route';
import { useAuth } from '@/contexts/AuthContext';
import { useIAM, useApi, useMutation, useToast } from '@/hooks';
import { errorMessage } from '@/lib/backend-unavailable';
import { useCapabilities } from '@/hooks/use-capabilities';
import { Gated } from '@/components/features/capabilities/gated';
import { LegacyRole, UpdateRoleInput, Permission } from '@/types/iam';

// Role record as the REST API sends it: camelCase or snake_case keys (#445).
interface RoleWire {
  id?: string;
  name?: string;
  description?: string;
  permissions?: string[];
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
  updated_at?: string;
}
import { formatPermissions, parsePermissions } from '../permissions-text';
import { LIST_USERS_OP, listAllUsers, roleUsersState, usersWithRole } from '../role-users';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, Edit, Save, X, Shield, Users } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';

/**
 * Role detail page component
 */
export default function RoleDetailPage() {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const { tenantId } = useAuth();
  const iam = useIAM();
  const roleId = resolveDynamicId(params, pathname, 'roles');
  const { loading: capsLoading, capability } = useCapabilities();
  const getCap = capability('GET /api/v1/iam/tenants/{tenant}/roles/{id}');
  const usersCap = capability(LIST_USERS_OP);

  const [isEditing, setIsEditing] = useState(false);
  // Edit state is an overlay: null means "unchanged, show the fetched value".
  // Deriving the shown value avoids copying server data into state from an
  // effect, and Cancel is just clearing the overlay.
  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedDescription, setEditedDescription] = useState<string | null>(null);
  const [editedPermissions, setEditedPermissions] = useState<string | null>(null);
  // True from a press of Retry until the read it starts has answered.
  const [retrying, setRetrying] = useState(false);

  // Fetch role using SDK
  const {
    data: role,
    isLoading: roleLoading,
    error: roleError,
    refetch: refetchRole,
    mutate: setRole,
  } = useApi(
    () => {
      if (!tenantId) return Promise.reject(new Error('No tenant ID'));
      return iam.getRole(tenantId, roleId);
    },
    [tenantId, roleId],
    { enabled: !capsLoading && getCap.enabled }
  );

  // The role carries no users: read every user, and keep those whose role
  // IDs hold this role.
  const usersEnabled = getCap.enabled && usersCap.enabled;
  const { data: usersData, isLoading: usersLoading, error: usersError } = useApi(
    () => tenantId && usersEnabled
      ? listAllUsers((request) => iam.listUsers(request), tenantId)
      : Promise.resolve({ success: true, data: null }),
    [tenantId, usersEnabled],
    { enabled: !capsLoading && usersEnabled }
  );
  const roleUsers = useMemo(() => {
    const state = roleUsersState({
      capsLoading,
      listCap: { enabled: usersCap.enabled, reason: usersCap.reason },
      isLoading: usersLoading,
      error: usersError,
      data: usersData,
    });
    return state.status === 'ready'
      ? { ...state, users: usersWithRole(state.users, roleId) }
      : state;
  }, [capsLoading, usersCap.enabled, usersCap.reason, usersLoading, usersError, usersData, roleId]);
  const userCountText =
    roleUsers.status === 'ready' ? String(roleUsers.users.length)
      : roleUsers.status === 'loading' ? '…'
        : 'Unknown';

  // Tolerate both the legacy {role: …} envelope and the current direct
  // payload shape; also accept snake_case timestamps from the server.
  // Reads the REST wire shape, which differs from the SDK/proto declaration — #445; typed once that contract is decided.
  const rawRole = role as unknown as (RoleWire & { role?: RoleWire }) | null | undefined;
  const roleRecord: RoleWire | null = rawRole?.role ?? rawRole ?? null;
  // The user count is not part of the role; see roleUsers.
  const legacyRole: Omit<LegacyRole, 'userCount'> | null = roleRecord ? {
    id: roleRecord.id ?? '',
    name: roleRecord.name ?? '',
    description: roleRecord.description || '',
    permissions: ((roleRecord.permissions || []) as string[]).map((p: string) => ({
      id: p,
      name: p,
      resource: p.split(':')[0] || p,
      action: p.split(':')[1] || '*',
      description: `Permission: ${p}`
    })),
    createdAt: roleRecord.createdAt ?? roleRecord.created_at,
    updatedAt: roleRecord.updatedAt ?? roleRecord.updated_at
  } : null;

  const nameValue = editedName ?? legacyRole?.name ?? '';
  const descriptionValue = editedDescription ?? legacyRole?.description ?? '';
  const permissionsValue =
    editedPermissions ?? formatPermissions(legacyRole?.permissions.map((p) => p.id) ?? []);

  // Update role mutation using SDK
  const updateRoleMutation = useMutation(
    (data: UpdateRoleInput) => {
      if (!tenantId) throw new Error('No tenant ID');
      return iam.updateRole({
        tenantId,
        roleId,
        name: data.name,
        description: data.description,
        permissions: data.permissionIds
      });
    },
    {
      onSuccess: (_answer, saved) => {
        toast({
          title: 'Role updated',
          description: 'The role has been updated successfully',
          variant: 'success',
        });
        // Show the saved values at once; the refetch below then replaces
        // them with the role the server holds, and the next edit starts
        // from that, not from the text of this edit.
        setRole((prev) => {
          const values = {
            name: saved.name,
            description: saved.description,
            permissions: saved.permissionIds,
          };
          const raw = prev as unknown as (RoleWire & { role?: RoleWire }) | undefined;
          const next = raw?.role ? { ...raw, role: { ...raw.role, ...values } } : { ...raw, ...values };
          return next as unknown as NonNullable<typeof prev>;
        });
        setEditedName(null);
        setEditedDescription(null);
        setEditedPermissions(null);
        void refetchRole();
        setIsEditing(false);
      },
      onError: (error) => {
        toast({
          title: 'Error updating role',
          description: error.message,
          variant: 'destructive',
        });
      },
    }
  );

  const handleSave = () => {
    if (!nameValue.trim()) {
      toast({
        title: 'Validation error',
        description: 'Role name is required',
        variant: 'destructive',
      });
      return;
    }

    updateRoleMutation.mutate({
      name: nameValue,
      description: descriptionValue,
      permissionIds: parsePermissions(permissionsValue),
    });
  };

  const handleCancel = () => {
    setEditedName(null);
    setEditedDescription(null);
    setEditedPermissions(null);
    setIsEditing(false);
  };

  if (!capsLoading && !getCap.enabled) {
    return (
      <div className="container mx-auto py-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Role Details</h1>
          <p className="text-muted-foreground">
            View and manage role permissions
          </p>
        </div>
        <Card data-testid="role-not-enabled">
          <CardHeader>
            <CardTitle>Roles are not enabled on this server</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{getCap.reason}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // The SDK answers a refused read with a plain { code, message } object,
  // not an Error, so the reason is read from its message field.
  const roleErrorReason = roleError ? errorMessage(roleError, 'Failed to load role') : undefined;
  const retryRole = async () => {
    setRetrying(true);
    try {
      await refetchRole();
    } finally {
      setRetrying(false);
    }
  };
  const loadError = (roleErrorReason !== undefined || retrying) && (
    <div className="space-y-4" role="alert">
      <p className="text-destructive">
        {retrying ? 'Reading the role again…' : `Error loading role: ${roleErrorReason}`}
      </p>
      <Button variant="outline" size="sm" onClick={() => void retryRole()} disabled={retrying}>
        {retrying ? 'Retrying…' : 'Retry'}
      </Button>
    </div>
  );

  // A first read that failed leaves no record to show. A later read that
  // fails (after a save) keeps the record: useApi keeps its data, and the
  // reason shows above it.
  if (loadError && !legacyRole) {
    return (
      <div className="container mx-auto py-6 space-y-4">
        <Button variant="ghost" size="sm" onClick={() => router.push('/iam/roles')}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Roles
        </Button>
        <Card data-testid="role-load-error">
          <CardContent className="py-6">{loadError}</CardContent>
        </Card>
      </div>
    );
  }

  if (roleLoading || !legacyRole) {
    return (
      <div className="container mx-auto py-6">
        <Card>
          <CardContent className="py-6">
            <p className="text-muted-foreground">Loading role details...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/iam/roles')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight">Role Details</h1>
            <p className="text-muted-foreground">
              View and manage role permissions
            </p>
          </div>
        </div>
        {isEditing ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleCancel}>
              <X className="mr-2 h-4 w-4" />
              Cancel
            </Button>
            <Gated op="PUT /api/v1/iam/tenants/{tenant}/roles/{id}">
              <Button
                onClick={handleSave}
                disabled={updateRoleMutation.isLoading}
              >
                <Save className="mr-2 h-4 w-4" />
                Save Changes
              </Button>
            </Gated>
          </div>
        ) : (
          <Gated op="PUT /api/v1/iam/tenants/{tenant}/roles/{id}">
            <Button onClick={() => setIsEditing(true)}>
              <Edit className="mr-2 h-4 w-4" />
              Edit Role
            </Button>
          </Gated>
        )}
      </div>

      {loadError && (
        <Card data-testid="role-load-error">
          <CardContent className="py-4">{loadError}</CardContent>
        </Card>
      )}

      {/* Role Info Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Role Information
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isEditing ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Role Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  value={nameValue}
                  onChange={(e) => setEditedName(e.target.value)}
                  placeholder="Administrator"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Input
                  id="description"
                  value={descriptionValue}
                  onChange={(e) => setEditedDescription(e.target.value)}
                  placeholder="Full system access"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Role Name
                </p>
                <p className="text-lg font-medium">{legacyRole.name}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Description
                </p>
                <p className="text-sm">{legacyRole.description}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    Users with this role
                  </p>
                  <p
                    className="text-2xl font-bold"
                    data-testid="role-user-count"
                    title={roleUsers.status === 'unavailable' ? roleUsers.reason : undefined}
                  >
                    {userCountText}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    Permissions
                  </p>
                  <p className="text-2xl font-bold">
                    {legacyRole.permissions.length}
                  </p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue="permissions" className="space-y-4">
        <TabsList>
          <TabsTrigger value="permissions">
            <Shield className="mr-2 h-4 w-4" />
            Permissions
          </TabsTrigger>
          <TabsTrigger value="users">
            <Users className="mr-2 h-4 w-4" />
            Users ({userCountText})
          </TabsTrigger>
        </TabsList>

        {/* Permissions Tab */}
        <TabsContent value="permissions">
          <Card>
            <CardHeader>
              <CardTitle>Permissions</CardTitle>
              <CardDescription>
                {isEditing
                  ? 'Permissions granted by this role, separated by commas'
                  : 'Permissions granted by this role'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isEditing ? (
                <div className="space-y-2">
                  <Label htmlFor="permissions">Permissions (comma-separated)</Label>
                  <Input
                    id="permissions"
                    value={permissionsValue}
                    onChange={(e) => setEditedPermissions(e.target.value)}
                    placeholder="read, write, *"
                  />
                </div>
              ) : (
                <div>
                  {legacyRole.permissions.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      No permissions assigned
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {Object.entries(
                        legacyRole.permissions.reduce((acc, permission) => {
                          if (!acc[permission.resource]) {
                            acc[permission.resource] = [];
                          }
                          acc[permission.resource].push(permission);
                          return acc;
                        }, {} as Record<string, Permission[]>)
                      ).map(([resource, permissions]) => (
                        <div key={resource} className="space-y-2">
                          <p className="font-medium text-sm">{resource}</p>
                          <div className="flex flex-wrap gap-2 ml-4">
                            {permissions.map((permission) => (
                              <Badge key={permission.id} variant="outline">
                                {permission.action}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Users Tab */}
        <TabsContent value="users">
          <Card>
            <CardHeader>
              <CardTitle>Users with this role</CardTitle>
              <CardDescription>
                Users who have been assigned this role
              </CardDescription>
            </CardHeader>
            <CardContent>
              {roleUsers.status === 'loading' ? (
                <p className="text-sm text-muted-foreground text-center py-4" data-testid="role-users-loading">
                  Loading users...
                </p>
              ) : roleUsers.status === 'unavailable' ? (
                <p className="text-sm text-destructive text-center py-4" data-testid="role-users-unavailable">
                  The users could not be read: {roleUsers.reason}
                </p>
              ) : roleUsers.users.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No users assigned
                </p>
              ) : (
                <div className="space-y-2" data-testid="role-users">
                  {roleUsers.users.map((user) => {
                    const name = user.name || user.email || user.id;
                    return (
                      <div
                        key={user.id}
                        className="flex items-center gap-3 p-3 border rounded-md hover:bg-accent cursor-pointer"
                        onClick={() => router.push(`/iam/users/${user.id}`)}
                      >
                        <Avatar className="h-8 w-8">
                          <div className="flex h-full w-full items-center justify-center bg-primary text-primary-foreground text-sm font-medium">
                            {name.charAt(0).toUpperCase()}
                          </div>
                        </Avatar>
                        <div className="flex-1">
                          <p className="font-medium">{name}</p>
                          <p className="text-sm text-muted-foreground">
                            {user.email}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
