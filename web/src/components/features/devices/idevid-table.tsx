'use client';

/**
 * IDevIDTable Component
 * DataTable for displaying and managing IDevID certificates
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  MoreHorizontal,
  Eye,
  RefreshCw,
  XCircle,
  Download,
  AlertCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { useIDevID, useMutation } from '@/hooks';
import type { IDevID } from '@/types/device';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days before expiry from which a certificate is shown as expiring soon. */
export const EXPIRY_WARNING_DAYS = 30;

/**
 * True while a certificate has not yet expired and expires within `days`
 * days of `now`, counted to the millisecond: a certificate that expires in
 * one hour is within any number of days. A missing or unreadable expiry
 * never is.
 */
export function expiresWithin(expiresAt: string | undefined, days: number, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry)) return false;
  const left = expiry - now;
  return left > 0 && left <= days * DAY_MS;
}

/** The expiry warning of the IDevID list and detail pages. */
export function isExpiringSoon(expiresAt: string | undefined, now: number = Date.now()): boolean {
  return expiresWithin(expiresAt, EXPIRY_WARNING_DAYS, now);
}

// An answer the server refused: the SDK's error, or the operation status the
// server reports as failed. Nothing for an answer that succeeded.
export interface IDevIDAnswer {
  success?: boolean;
  error?: { message?: string };
  data?: { status?: { success?: boolean; message?: string; error?: { message?: string } } };
}

/** The refusal in an IDevID answer, with the server's reason, or undefined. */
export function refusalOf(response: IDevIDAnswer, fallback: string): Error | undefined {
  if (response.error || response.success === false) {
    return new Error(response.error?.message || fallback);
  }
  const status = response.data?.status;
  if (!status?.success) {
    return new Error(status?.error?.message || status?.message || fallback);
  }
  return undefined;
}

interface IDevIDTableProps {
  idevids: IDevID[];
  onIDevIDChange?: () => void;
  /** The line an empty table shows; a filtered list says that none matches. */
  emptyMessage?: string;
}

export function IDevIDTable({ idevids, onIDevIDChange, emptyMessage }: IDevIDTableProps) {
  const router = useRouter();
  const { toast } = useToast();
  const idevid = useIDevID();
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const renewMutation = useMutation(
    async (deviceName: string) => {
      // Renew by regenerating IDevID
      const deleteRefusal = refusalOf(await idevid.deleteIDevID(), 'Failed to delete IDevID');
      if (deleteRefusal) throw deleteRefusal;
      const generateResponse = await idevid.generateIDevID({});
      const generateRefusal = refusalOf(generateResponse, 'Failed to generate IDevID');
      if (generateRefusal) throw generateRefusal;
      return generateResponse;
    },
    {
      onSuccess: (data, deviceName) => {
        toast({
          title: 'Success',
          description: `IDevID certificate for ${deviceName} renewed`,
        });
        onIDevIDChange?.();
      },
      onError: (error) => {
        toast({
          title: 'Error',
          description: error.message || 'Failed to renew certificate',
          variant: 'destructive',
        });
      },
    }
  );

  const revokeMutation = useMutation(
    async () => {
      const response = await idevid.deleteIDevIDCertificate();
      const refusal = refusalOf(response, 'Failed to revoke certificate');
      if (refusal) throw refusal;
      return response;
    },
    {
      onSuccess: () => {
        toast({
          title: 'Success',
          description: 'Certificate revoked successfully',
        });
        onIDevIDChange?.();
      },
      onError: (error) => {
        toast({
          title: 'Error',
          description: error.message || 'Failed to revoke certificate',
          variant: 'destructive',
        });
      },
    }
  );

  const handleRenew = async (cert: IDevID) => {
    setLoadingId(cert.id);
    try {
      await renewMutation.mutateAsync(cert.deviceName);
    } catch {
      // The mutation's onError has shown the message; nothing more to do.
    } finally {
      setLoadingId(null);
    }
  };

  const handleRevoke = async (cert: IDevID) => {
    if (!confirm(`Are you sure you want to revoke the certificate for ${cert.deviceName}? This action cannot be undone.`)) {
      return;
    }

    setLoadingId(cert.id);
    try {
      await revokeMutation.mutateAsync(undefined);
    } catch {
      // The mutation's onError has shown the message; nothing more to do.
    } finally {
      setLoadingId(null);
    }
  };

  const handleDownload = async (cert: IDevID) => {
    setLoadingId(cert.id);
    try {
      const response = await idevid.getIDevIDCertificate();

      // A refusal can come without an error field; success false is a refusal
      // whatever else the answer carries, so no file is saved.
      if (response.error || !response.success) {
        toast({
          title: 'Error',
          description: response.error?.message || 'Failed to download certificate: the server refused the request',
          variant: 'destructive',
        });
        return;
      }

      if (response.data?.certificate?.pem) {
        const blob = new Blob([response.data.certificate.pem], { type: 'application/x-pem-file' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${cert.deviceName}-idevid.pem`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        toast({
          title: 'Success',
          description: 'Certificate downloaded successfully',
        });
      } else {
        toast({
          title: 'Error',
          description: 'Failed to download certificate: No certificate data',
          variant: 'destructive',
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to download certificate',
        variant: 'destructive',
      });
    } finally {
      setLoadingId(null);
    }
  };

  const getStatusBadge = (status: IDevID['status']) => {
    const variants: Record<IDevID['status'], { variant: 'default' | 'secondary' | 'destructive' | 'outline'; label: string }> = {
      active: { variant: 'default', label: 'Active' },
      revoked: { variant: 'destructive', label: 'Revoked' },
      expired: { variant: 'secondary', label: 'Expired' },
      pending: { variant: 'outline', label: 'Pending' },
    };

    // A row whose status is not known claims none.
    const { variant, label } = variants[status] ?? { variant: 'outline', label: 'Unknown' };
    return <Badge variant={variant}>{label}</Badge>;
  };

  const formatDate = (date: string) => {
    const d = new Date(date);
    if (!date || Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="rounded-md border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Device</TableHead>
            <TableHead>Subject</TableHead>
            <TableHead>Serial Number</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Issued</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {idevids.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-muted-foreground">
                {emptyMessage ?? 'No IDevID certificates found'}
              </TableCell>
            </TableRow>
          ) : (
            idevids.map((idevid) => (
              <TableRow key={idevid.id}>
                <TableCell className="font-medium">{idevid.deviceName}</TableCell>
                <TableCell className="text-sm">{idevid.subject}</TableCell>
                <TableCell>
                  <code className="text-xs font-mono">{idevid.serialNumber}</code>
                </TableCell>
                <TableCell>{getStatusBadge(idevid.status)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {formatDate(idevid.issuedAt)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      {formatDate(idevid.expiresAt)}
                    </span>
                    {isExpiringSoon(idevid.expiresAt) && (
                      <AlertCircle className="h-4 w-4 text-orange-500" aria-label="Expiring soon" />
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={loadingId === idevid.id}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">Actions for {idevid.deviceName || idevid.serialNumber}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => router.push(`/devices/idevid/${idevid.id}`)}
                      >
                        <Eye className="mr-2 h-4 w-4" />
                        View Details
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleDownload(idevid)}>
                        <Download className="mr-2 h-4 w-4" />
                        Download Certificate
                      </DropdownMenuItem>
                      {idevid.status === 'active' && (
                        <>
                          <DropdownMenuItem onClick={() => handleRenew(idevid)}>
                            <RefreshCw className="mr-2 h-4 w-4" />
                            Renew Certificate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleRevoke(idevid)}
                            className="text-destructive"
                          >
                            <XCircle className="mr-2 h-4 w-4" />
                            Revoke Certificate
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
