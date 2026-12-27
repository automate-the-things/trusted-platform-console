'use client';

/**
 * BMCProvisionCard shows and starts bare-metal provisioning of a BMC host (#2039).
 *
 * It reads BMCService.ProvisionStatus (`GET /bmc/{profileID}/provision`)
 * through useBMCStatus on mount and on Refresh, and runs Provision
 * (`POST /bmc/{profileID}/provision`, an optional ISO URL). Provision reboots
 * the host into the installer, so the card asks in a dialog first. Refusals
 * from the control plane are shown verbatim, and so is a call that throws.
 *
 * "No provision" is shown only when the status read answers not found; any
 * other failed read says the status could not be read, with the reason. When
 * the server does not offer the status read the card shows its reason and
 * sends nothing. A status read that answers after a Provision reply does not
 * replace that reply.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Gated } from '@/components/features/capabilities/gated';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks';
import { isProvisionDone, useBMCStatus, type BMCProvisionResult } from '@/hooks/use-bmc-status';
import { useCapabilities } from '@/hooks/use-capabilities';
import { NotEnabled } from '@/components/features/capabilities/not-enabled';
import { errorMessage } from '@/lib/backend-unavailable';
import { isNotFound } from '@/lib/not-found';
import { settled } from '@/lib/settled';

// The server's op for Provision (pkg/webservice/v1/bmc/routes.go).
const BMC_PROVISION_OP = 'POST /api/v1/bmc/{profileID:[0-9]+}/provision';
const BMC_PROVISION_STATUS_OP = 'GET /api/v1/bmc/{profileID:[0-9]+}/provision';

export interface BMCProvisionCardProps {
  profileID: string;
}

export function BMCProvisionCard({ profileID }: BMCProvisionCardProps) {
  const { loading, capability } = useCapabilities();
  const cap = capability(BMC_PROVISION_STATUS_OP);
  if (loading) return null;
  if (!cap.enabled) {
    return <NotEnabled testId="bmc-provision-not-enabled" title="BMC provisioning" reason={cap.reason} />;
  }
  return <BMCProvisionCardBody profileID={profileID} />;
}

// What the status line shows when there is no provision to show.
type StatusNote = { kind: 'none' | 'unreadable'; message: string };

function BMCProvisionCardBody({ profileID }: BMCProvisionCardProps) {
  const { getProvisionStatus, provision } = useBMCStatus(profileID);
  const { toast } = useToast();
  const [result, setResult] = useState<BMCProvisionResult | null>(null);
  const [statusNote, setStatusNote] = useState<StatusNote | null>(null);
  const [isoURL, setISOURL] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Each status read and each Provision reply takes the next generation; an
  // answer for an older generation is dropped, so a status read sent before
  // Provision cannot replace its reply.
  const generation = useRef(0);

  // Reads the status; the state is set once the answer is in, and only when
  // no newer read or Provision reply came first.
  const reload = useCallback(() => {
    generation.current += 1;
    const mine = generation.current;
    return settled(getProvisionStatus()).then((res) => {
      if (generation.current !== mine) return;
      if (res.success && res.data) {
        setResult(res.data);
        setStatusNote(null);
      } else {
        setResult(null);
        setStatusNote({
          kind: isNotFound(res.error) ? 'none' : 'unreadable',
          message: res.error?.message ?? 'request failed',
        });
      }
    });
  }, [getProvisionStatus]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const confirm = async () => {
    setBusy(true);
    setConfirmOpen(false);
    try {
      const res = await provision(isoURL);
      if (res.success && res.data) {
        generation.current += 1;
        setResult(res.data);
        setStatusNote(null);
        toast({ title: 'Provision started', description: res.data.provision_id, variant: 'success' });
      } else {
        toast({
          title: 'Provision refused',
          description: res.error?.message ?? 'request failed',
          variant: 'destructive',
        });
      }
    } catch (err) {
      toast({ title: 'Provision failed', description: errorMessage(err, 'request failed'), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const running = result !== null && !isProvisionDone(result.status);
  const iso = isoURL.trim();
  return (
    <Card>
      <CardHeader>
        <CardTitle>BMC provisioning</CardTitle>
        <CardDescription>BMC profile {profileID}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div data-testid="bmc-provision-status" className="space-y-1 text-sm">
          {result ? (
            <>
              <div className="flex items-center gap-2">
                <Badge variant={result.status === 'failed' ? 'destructive' : 'secondary'}>{result.status}</Badge>
                <span>{isProvisionDone(result.status) ? 'Finished' : 'In progress'}</span>
              </div>
              {result.message && <p>{result.message}</p>}
              <p>Provision {result.provision_id}</p>
            </>
          ) : statusNote?.kind === 'none' ? (
            <p>No provision: {statusNote.message}</p>
          ) : statusNote !== null ? (
            <p role="alert" className="text-destructive">
              Provision status could not be read: {statusNote.message}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="bmc-provision-iso">ISO URL (optional)</Label>
          <Input
            id="bmc-provision-iso"
            placeholder="https://images.example/installer.iso"
            value={isoURL}
            onChange={(e) => setISOURL(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Gated op={BMC_PROVISION_OP}>
            <Button variant="destructive" disabled={busy || running} onClick={() => setConfirmOpen(true)}>
              Provision
            </Button>
          </Gated>
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            Refresh
          </Button>
        </div>
      </CardContent>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Provision this host?</DialogTitle>
            <DialogDescription>
              This reboots the host of BMC profile {profileID} into the installer.
              {iso && ` ISO: ${iso}`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void confirm()}>
              Confirm provision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
