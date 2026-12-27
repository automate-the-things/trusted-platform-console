'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, RefreshCw, RotateCcw, Trash2, AlertCircle, Loader2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ServiceUnavailableState } from '@/components/features/platform';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Gated } from '@/components/features/capabilities/gated';
import { isServiceNotConfigured } from 'trusted-platform-sdk';
import { useApi, useCompute, useMutation, useToast } from '@/hooks';
import { useCapabilities } from '@/hooks/use-capabilities';
import type { Snapshot, VM } from 'trusted-platform-sdk';
import { vmStateName } from '@/lib/compute-state';
import { errorMessage } from '@/lib/backend-unavailable';

// Extended snapshot type with source name
interface SnapshotWithSource extends Snapshot {
  sourceName: string;
  sourceType: 'vm';
  // The VM whose list held the snapshot.
  sourceVmId: string;
}

// A VM whose snapshot list could not be read.
interface SnapshotReadFailure {
  vmId: string;
  vmName: string;
  error: string;
}

// restoreQuestion says what a restore replaces, from the snapshot's own
// memory and disk flags; with neither flag it makes no claim.
function restoreQuestion(snapshot: Snapshot, name: string): string {
  const memory = snapshot.config?.memorySnapshot === true;
  const disk = snapshot.config?.diskSnapshot === true;
  if (memory && disk) {
    return `Restoring snapshot ${name} replaces the VM's memory and disk contents with the snapshot's.`;
  }
  if (memory) {
    return `Restoring snapshot ${name} replaces the VM's memory with the snapshot's.`;
  }
  if (disk) {
    return `Restoring snapshot ${name} replaces the VM's disk contents with the snapshot's.`;
  }
  return `The VM will be restored from snapshot ${name}.`;
}

const sourceTypeColors = {
  vm: 'bg-purple-500/10 text-purple-500 border-purple-500/20',
};

const LIST_VMS_OP = 'GET /api/v1/compute/vms';
const LIST_SNAPSHOTS_OP = 'GET /api/v1/compute/vms/{id}/snapshots';

export default function SnapshotsPage() {
  const { toast } = useToast();
  const compute = useCompute();
  const [createOpen, setCreateOpen] = useState(false);
  const [createVmId, setCreateVmId] = useState('');
  const [createName, setCreateName] = useState('');
  // The row action waiting for the operator's confirm.
  const [pending, setPending] = useState<{ kind: 'restore' | 'delete'; snapshot: SnapshotWithSource } | null>(null);

  // The server's capabilities listing says whether each read is offered;
  // an off read is never sent and its reason is shown instead.
  const { loading: capsLoading, capability } = useCapabilities();
  const vmsCap = capability(LIST_VMS_OP);
  const snapsCap = capability(LIST_SNAPSHOTS_OP);
  const vmsOff = !capsLoading && !vmsCap.enabled;
  const snapsOff = !capsLoading && !snapsCap.enabled;

  // Fetch all VMs to get their snapshots
  const {
    data: vmsData,
    isLoading: vmsLoading,
    error: vmsError,
    refetch: refetchVMs,
  } = useApi(
    () => compute.listVMs(),
    [],
    {
      enabled: !capsLoading && vmsCap.enabled,
      onError: (err) => {
        // A structured 503 means compute is not wired on this node —
        // rendered as an informational state below, not an error toast.
        if (isServiceNotConfigured(err)) {
          return;
        }
        toast({
          title: 'Error loading VMs',
          description: err.message,
          variant: 'destructive',
        });
      },
    }
  );

  // Extract VMs from response
  const vms = useMemo(() => vmsData?.vms || [], [vmsData]);

  // Fetch snapshots for all VMs
  const {
    data: snapshotsData,
    isLoading: snapshotsLoading,
    error: snapshotsError,
    refetch: refetchSnapshots,
  } = useApi(
    async () => {
      const none = { snapshots: [] as SnapshotWithSource[], failures: [] as SnapshotReadFailure[] };
      if (!vms.length) {
        return { success: true, data: none };
      }

      // Fetch snapshots for all VMs in parallel. A refused or thrown read
      // for one VM is kept as that VM's failure, so the other VMs' snapshots
      // still show.
      const snapshotPromises = vms.map(async (vm: VM) => {
        const vmName = vm.config?.name || vm.id;
        try {
          const response = await compute.listSnapshots(vm.id);
          if (response.success === false) {
            return {
              vmId: vm.id,
              vmName,
              snapshots: [] as Snapshot[],
              error: errorMessage(response.error, 'the control plane refused the read'),
            };
          }
          return { vmId: vm.id, vmName, snapshots: response.data?.snapshots || [], error: undefined };
        } catch (err) {
          return {
            vmId: vm.id,
            vmName,
            snapshots: [] as Snapshot[],
            error: errorMessage(err, 'the connection to the control plane failed'),
          };
        }
      });

      const results = await Promise.all(snapshotPromises);
      const failures: SnapshotReadFailure[] = results.flatMap((result) =>
        result.error === undefined ? [] : [{ vmId: result.vmId, vmName: result.vmName, error: result.error }]
      );

      // Flatten and enrich snapshots with VM name
      const allSnapshots: SnapshotWithSource[] = results.flatMap((result) =>
        result.snapshots.map((snapshot: Snapshot) => ({
          ...snapshot,
          sourceName: result.vmName,
          sourceType: 'vm' as const,
          sourceVmId: result.vmId,
        }))
      );

      return { success: true, data: { snapshots: allSnapshots, failures } };
    },
    [vms],
    {
      enabled: !capsLoading && vmsCap.enabled && snapsCap.enabled && vms.length > 0,
      onError: (err) => {
        toast({
          title: 'Error loading snapshots',
          description: err.message,
          variant: 'destructive',
        });
      },
    }
  );

  // useApi keeps its last answer when the read is switched off (no VMs) or
  // fails, so only rows and failures of VMs still listed are shown.
  const vmIds = useMemo(() => new Set(vms.map((vm: VM) => vm.id)), [vms]);
  const snapshots = useMemo(
    () => (snapshotsData?.snapshots || []).filter((s) => vmIds.has(s.sourceVmId)),
    [snapshotsData, vmIds]
  );
  const readFailures = useMemo(
    () => (snapshotsData?.failures || []).filter((f) => vmIds.has(f.vmId)),
    [snapshotsData, vmIds]
  );

  // Filter snapshots based on status
  const filteredSnapshots = useMemo(() => {
    const filtered = snapshots;

    // Note: SDK snapshots don't have a status field, so we can't filter by status
    // All snapshots are considered 'available' once created

    return filtered;
  }, [snapshots]);

  // Delete snapshot mutation
  const deleteSnapshotMutation = useMutation(
    async ({ vmId, snapshotId }: { vmId: string; snapshotId: string }) => {
      return compute.deleteSnapshot({ vmId, snapshotId });
    },
    {
      onSuccess: () => {
        toast({
          title: 'Snapshot deleted',
          description: 'The snapshot has been deleted successfully',
          variant: 'success',
        });
        refetchSnapshots();
      },
      onError: (error) => {
        toast({
          title: 'Error deleting snapshot',
          description: error.message,
          variant: 'destructive',
        });
      },
    }
  );

  const resetCreate = () => {
    setCreateVmId('');
    setCreateName('');
  };

  // Create snapshot mutation
  const createSnapshotMutation = useMutation(
    // The server refuses unequal memory and disk flags: an internal snapshot
    // always captures both.
    async ({ vmId, name }: { vmId: string; name: string }) => {
      return compute.createSnapshot({ vmId, config: { name: name.trim(), memorySnapshot: true, diskSnapshot: true } });
    },
    {
      onSuccess: () => {
        toast({
          title: 'Snapshot created',
          description: 'The snapshot has been created successfully',
          variant: 'success',
        });
        setCreateOpen(false);
        resetCreate();
        refetchSnapshots();
      },
      onError: (error) => {
        toast({
          title: 'Error creating snapshot',
          description: error.message,
          variant: 'destructive',
        });
      },
    }
  );

  const handleCreate = () => {
    if (!createVmId || !createName.trim()) {
      return;
    }
    createSnapshotMutation.mutate({ vmId: createVmId, name: createName });
  };

  // Restore snapshot mutation
  const restoreSnapshotMutation = useMutation(
    async ({ vmId, snapshotId }: { vmId: string; snapshotId: string }) => {
      return compute.restoreSnapshot({ vmId, snapshotId });
    },
    {
      onSuccess: () => {
        toast({
          title: 'Restore initiated',
          description: 'The VM is being restored from the snapshot',
          variant: 'success',
        });
        refetchVMs();
      },
      onError: (error) => {
        toast({
          title: 'Error restoring snapshot',
          description: error.message,
          variant: 'destructive',
        });
      },
    }
  );

  const handleRestore = (snapshot: SnapshotWithSource) => {
    setPending({ kind: 'restore', snapshot });
  };

  const handleDelete = (snapshot: SnapshotWithSource) => {
    setPending({ kind: 'delete', snapshot });
  };

  const confirmPending = () => {
    if (!pending) {
      return;
    }
    const { kind, snapshot } = pending;
    const target = { vmId: snapshot.vmId, snapshotId: snapshot.id };
    if (kind === 'restore') {
      restoreSnapshotMutation.mutate(target);
    } else {
      deleteSnapshotMutation.mutate(target);
    }
    setPending(null);
  };

  const pendingName = pending ? pending.snapshot.config?.name || pending.snapshot.id : '';

  const handleRefresh = () => {
    refetchVMs();
    refetchSnapshots();
  };

  const formatSize = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(1)} GB`;
    }
    return `${mb.toFixed(0)} MB`;
  };

  const stats = useMemo(
    () => ({
      total: snapshots.length,
      vmSnapshots: snapshots.length, // All snapshots are VM snapshots
    }),
    [snapshots]
  );

  const totalSize = useMemo(
    () => snapshots.reduce((acc, s) => acc + (s.sizeBytes || 0), 0),
    [snapshots]
  );

  const isLoading = vmsLoading || snapshotsLoading;

  // Compute not wired on this node (structured 503) — informational
  // state, not an error.
  if (isServiceNotConfigured(vmsError)) {
    return (
      <div className="container mx-auto py-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Snapshots</h1>
          <p className="text-muted-foreground mt-1">
            Manage VM snapshots for backup and recovery
          </p>
        </div>
        <ServiceUnavailableState
          service="Compute"
          description="The compute service is not configured on this node. In this topology, VMs and containers run on compute nodes; this node does not host workloads."
        />
      </div>
    );
  }

  // Show error state
  if (vmsError || snapshotsError) {
    return (
      <div className="container mx-auto py-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error Loading Snapshots</AlertTitle>
          <AlertDescription>
            {vmsError?.message || snapshotsError?.message}
            <Button variant="outline" size="sm" className="ml-4" onClick={handleRefresh}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Snapshots</h1>
          <p className="text-muted-foreground mt-1">
            Manage VM snapshots for backup and recovery
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" aria-label="Refresh" onClick={handleRefresh} disabled={isLoading}>
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          <Gated op="POST /api/v1/compute/vms/{id}/snapshots">
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create Snapshot
            </Button>
          </Gated>
        </div>
      </div>

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            resetCreate();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create snapshot</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="create-snapshot-vm">Source VM</Label>
              <select
                id="create-snapshot-vm"
                aria-label="Source VM"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={createVmId}
                onChange={(e) => setCreateVmId(e.target.value)}
              >
                <option value="">Choose a VM</option>
                {vms.map((vm: VM) => (
                  <option key={vm.id} value={vm.id}>
                    {vm.config?.name || vm.id}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-snapshot-name">Snapshot name</Label>
              <Input
                id="create-snapshot-name"
                aria-label="Snapshot name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
              />
            </div>
            <p className="text-sm text-muted-foreground">Snapshots capture memory and disk.</p>
          </div>
          <DialogFooter>
            <Button
              onClick={handleCreate}
              disabled={!createVmId || !createName.trim() || createSnapshotMutation.isLoading}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pending?.kind === 'delete' ? 'Delete snapshot?' : 'Restore snapshot?'}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {pending?.kind === 'delete'
              ? `Snapshot ${pendingName} will be deleted. This cannot be undone.`
              : pending
                ? restoreQuestion(pending.snapshot, pendingName)
                : ''}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button variant={pending?.kind === 'delete' ? 'destructive' : 'default'} onClick={confirmPending}>
              {pending?.kind === 'delete' ? 'Delete' : 'Restore'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="text-sm font-medium text-muted-foreground">Total Snapshots</div>
          <div className="text-3xl font-bold mt-2">{stats.total}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="text-sm font-medium text-muted-foreground">VM Snapshots</div>
          <div className="text-3xl font-bold mt-2 text-purple-500">{stats.vmSnapshots}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="text-sm font-medium text-muted-foreground">Total Size</div>
          <div className="text-3xl font-bold mt-2">{formatSize(totalSize)}</div>
        </div>
      </div>

      {!vmsOff && !snapsOff && readFailures.length > 0 ? (
        <Alert variant="destructive" data-testid="snapshots-vm-errors">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error loading snapshots</AlertTitle>
          <AlertDescription>
            {readFailures.map((failure) => (
              <div key={failure.vmId}>{`${failure.vmName}: ${failure.error}`}</div>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}

      {vmsOff ? (
        <div className="rounded-lg border border-border bg-card p-6" data-testid="snapshots-vms-off">
          <p className="font-medium">Listing VMs is not enabled on this server</p>
          <p className="text-sm text-muted-foreground mt-1">{vmsCap.reason}</p>
        </div>
      ) : snapsOff ? (
        <div className="rounded-lg border border-border bg-card p-6" data-testid="snapshots-list-off">
          <p className="font-medium">Listing snapshots is not enabled on this server</p>
          <p className="text-sm text-muted-foreground mt-1">{snapsCap.reason}</p>
        </div>
      ) : capsLoading || isLoading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : filteredSnapshots.length === 0 && readFailures.length > 0 ? null : filteredSnapshots.length === 0 ? (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No Snapshots Found</AlertTitle>
          <AlertDescription>
            {vms.length === 0
              ? 'There are no virtual machines. Create a VM first to take snapshots.'
              : 'No snapshots have been created yet. Use Create Snapshot to take one.'}
          </AlertDescription>
        </Alert>
      ) : (
        <div className="rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Source VM</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>VM State</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredSnapshots.map((snapshot) => (
                <TableRow key={`${snapshot.vmId}-${snapshot.id}`}>
                  <TableCell>
                    <div>
                      <Link
                        href={`/compute/snapshots/${encodeURIComponent(snapshot.id)}?vm=${encodeURIComponent(snapshot.vmId)}`}
                        className="font-medium hover:underline"
                      >
                        {snapshot.config?.name || snapshot.id}
                      </Link>
                      {snapshot.config?.description && (
                        <div className="text-sm text-muted-foreground">{snapshot.config.description}</div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">{snapshot.sourceName}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={sourceTypeColors.vm}>
                      VM
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-xs">
                      {vmStateName(snapshot.vmState) || 'UNKNOWN'}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatSize(snapshot.sizeBytes || 0)}</TableCell>
                  <TableCell>
                    {snapshot.createdAt
                      ? formatDistanceToNow(new Date(snapshot.createdAt), { addSuffix: true })
                      : 'Unknown'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Gated op="POST /api/v1/compute/vms/{id}/snapshots/{snapshotId}/restore">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Restore ${snapshot.config?.name || snapshot.id}`}
                          onClick={() => handleRestore(snapshot)}
                          disabled={restoreSnapshotMutation.isLoading || deleteSnapshotMutation.isLoading}
                        >
                          <RotateCcw className="mr-2 h-4 w-4" />
                          Restore
                        </Button>
                      </Gated>
                      <Gated op="DELETE /api/v1/compute/vms/{id}/snapshots/{snapshotId}">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          aria-label={`Delete ${snapshot.config?.name || snapshot.id}`}
                          onClick={() => handleDelete(snapshot)}
                          disabled={restoreSnapshotMutation.isLoading || deleteSnapshotMutation.isLoading}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </Button>
                      </Gated>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
