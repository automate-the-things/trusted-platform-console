'use client';

/**
 * vTPM List Page
 *
 * Display all vTPM instances with filtering and management capabilities.
 * Uses the trusted-platform-sdk for API interactions.
 */

import { useState, useMemo } from 'react';
import { Plus, Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { VTPMTable } from '@/components/features/devices/vtpm-table';
import { VTPMForm } from '@/components/features/devices/vtpm-form';
import { useVTPM, useApi, useToast } from '@/hooks';
import { Gated } from '@/components/features/capabilities/gated';
import { useCapabilities } from '@/hooks/use-capabilities';
import type { VTPM, VTPMFilters } from '@/types/device';
import { errorMessage } from '@/lib/backend-unavailable';
import { VTPMImportDialog } from './vtpm-import-dialog';

const IMPORT_OP = 'POST /api/v1/vtpm/bundles/import';

const PAGE_SIZE = 100;

type VTPMService = ReturnType<typeof useVTPM>;
type ListAnswer = Awaited<ReturnType<VTPMService['listBundles']>>;
type Bundle = NonNullable<ListAnswer['data']>['bundles'][number];

/**
 * listAllBundles reads the list a page at a time, with the request's limit
 * and offset, until a short page, the answer's total, or a page that brings
 * no new bundle (a server that ignores the offset). A refused page is the
 * answer; a thrown page throws.
 */
async function listAllBundles(service: VTPMService): Promise<ListAnswer> {
  const bundles: Bundle[] = [];
  const seen = new Set<string>();
  let offset = 0;
  for (;;) {
    const answer = await service.listBundles({ options: { limit: PAGE_SIZE, offset } });
    if (answer.error !== undefined || answer.data === undefined) return answer;
    const page = answer.data.bundles ?? [];
    const fresh = page.filter((b) => !seen.has(b.id));
    for (const b of fresh) {
      seen.add(b.id);
      bundles.push(b);
    }
    offset += page.length;
    const total = answer.data.total;
    const done =
      page.length < PAGE_SIZE ||
      fresh.length === 0 ||
      (typeof total === 'number' && total > 0 && offset >= total);
    if (done) {
      return { ...answer, data: { ...answer.data, bundles, total: bundles.length } };
    }
  }
}

function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 rounded-lg border border-destructive/50 bg-destructive/10 p-4"
    >
      <div>
        <div className="font-medium">Could not load vTPM instances</div>
        <p className="text-sm text-muted-foreground mt-1">
          {errorMessage(error, 'The server did not answer')}
        </p>
      </div>
      <Button variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export default function VTPMPage() {
  const { toast } = useToast();
  const vtpm = useVTPM();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [filters, setFilters] = useState<VTPMFilters>({});
  // #2033 item 5: the list and every control follow the server's capabilities.
  const { loading: capsLoading, capability } = useCapabilities();
  const listCap = capability('GET /api/v1/vtpm/bundles');
  // #2071: the import control is rendered only when the server enables it.
  const importCap = capability(IMPORT_OP);

  // Every page of the list, read with the SDK's limit and offset. A refusal
  // comes back as the answer's error and a lost connection throws: both
  // reach useApi's error.
  const {
    data: bundlesData,
    error: listError,
    isLoading,
    refetch: fetchVTPMs,
  } = useApi(
    () => listAllBundles(vtpm),
    [filters.state, filters.vmId, filters.search],
    {
      enabled: !capsLoading && listCap.enabled,
      onError: (err) => {
        toast({
          title: 'Error',
          description: errorMessage(err, 'Failed to load vTPM instances'),
          variant: 'destructive',
        });
      },
    }
  );

  // Transform SDK bundles to local VTPM type for UI compatibility
  const vtpms: VTPM[] = useMemo(() => {
    if (!bundlesData?.bundles) return [];
    let result = bundlesData.bundles.map((bundle) => {
      // The REST BundleResponse sends hostname at the top level and no
      // manifest; a manifest's hostname is the fallback.
      const hostname = bundle.hostname || bundle.manifest?.hostname || '';
      return {
        id: bundle.id,
        name: hostname || bundle.id,
        state: 'active' as VTPM['state'],
        vmId: bundle.id,
        vmName: hostname,
        tpmVersion: '2.0',
        // A bundle without a creation date shows it as unknown (the table
        // renders an empty date so), never as the time of the read.
        createdAt: bundle.createdAt || '',
        updatedAt: bundle.createdAt,
        ekCertificate: bundle.manifest?.ekCertificate ? JSON.stringify(bundle.manifest.ekCertificate) : undefined,
        aikCertificate: undefined,
        pcrBanks: undefined,
        pcrProfile: '',
      };
    });

    // Apply client-side search filter
    if (filters.search) {
      const search = filters.search.toLowerCase();
      result = result.filter((v) =>
        v.name.toLowerCase().includes(search) ||
        v.id.toLowerCase().includes(search)
      );
    }

    // Apply client-side vmId filter
    if (filters.vmId) {
      result = result.filter((v) => v.vmId?.includes(filters.vmId!));
    }

    // Apply client-side state filter: the list route takes no state, so the
    // page keeps only the rows in the chosen state.
    if (filters.state) {
      result = result.filter((v) => v.state === filters.state);
    }

    return result;
  }, [bundlesData, filters.search, filters.vmId, filters.state]);

  const handleSuccess = () => {
    setIsDialogOpen(false);
    fetchVTPMs();
  };

  const handleImported = (bundle: { id: string }) => {
    toast({
      title: 'vTPM imported',
      description: `Bundle ${bundle.id} was imported.`,
    });
    fetchVTPMs();
  };

  const handleFilterChange = (key: keyof VTPMFilters, value: string) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value || undefined,
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Virtual TPM (vTPM)</h1>
          <p className="text-muted-foreground">
            Manage virtual TPM instances for VMs and containers
          </p>
        </div>
        <div className="flex items-center gap-2">
          {importCap.enabled && (
            <Gated op={IMPORT_OP}>
              <VTPMImportDialog onImported={handleImported} />
            </Gated>
          )}
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <Gated op="POST /api/v1/vtpm/bundles">
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Create vTPM
                </Button>
              </DialogTrigger>
            </Gated>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Create New vTPM Instance</DialogTitle>
                <DialogDescription>
                  Create a virtual TPM for a VM or container
                </DialogDescription>
              </DialogHeader>
              <VTPMForm
                onSuccess={handleSuccess}
                onCancel={() => setIsDialogOpen(false)}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex items-center gap-4 rounded-lg border border-border bg-card p-4">
        <Filter className="h-5 w-5 text-muted-foreground" />
        <div className="flex flex-1 items-center gap-4">
          <Input
            placeholder="Search vTPM instances..."
            value={filters.search || ''}
            onChange={(e) => handleFilterChange('search', e.target.value)}
            className="max-w-sm"
          />
          <Select
            value={filters.state || 'all'}
            onValueChange={(value) => handleFilterChange('state', value === 'all' ? '' : value)}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="All states" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All states</SelectItem>
              {/* Every row is active: no source says a bundle is sealed,
                  migrating or suspended, so only Active is offered. */}
              <SelectItem value="active">Active</SelectItem>
            </SelectContent>
          </Select>
          <Input
            placeholder="Filter by VM ID..."
            value={filters.vmId || ''}
            onChange={(e) => handleFilterChange('vmId', e.target.value)}
            className="max-w-xs"
          />
          {(filters.state || filters.vmId || filters.search) && (
            <Button
              variant="ghost"
              onClick={() => setFilters({})}
            >
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {capsLoading || isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent motion-reduce:animate-[spin_1.5s_linear_infinite]" />
            <p className="mt-2 text-sm text-muted-foreground">Loading vTPM instances...</p>
          </div>
        </div>
      ) : !listCap.enabled ? (
        <div data-testid="vtpm-not-enabled" className="rounded-lg border border-border bg-card p-6">
          <div className="font-medium">vTPM bundles are not enabled on this server</div>
          <p className="text-sm text-muted-foreground mt-1">{listCap.reason}</p>
        </div>
      ) : listError && !bundlesData ? (
        <ListError error={listError} onRetry={() => void fetchVTPMs()} />
      ) : (
        <>
          {listError && <ListError error={listError} onRetry={() => void fetchVTPMs()} />}
          <VTPMTable vtpms={vtpms} onVTPMChange={() => fetchVTPMs()} />
        </>
      )}
    </div>
  );
}
