'use client';

/**
 * IDevID Detail Page
 * Display detailed information about a specific IDevID certificate
 */

import { useState, useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { resolveDynamicId } from '@/utils/dynamic-route';
import {
  ArrowLeft,
  FileText,
  RefreshCw,
  XCircle,
  Download,
  CheckCircle,
  AlertCircle,
  Key,
  Shield,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { useIDevID, useMutation } from '@/hooks';
import { useCapabilities } from '@/hooks/use-capabilities';
import { Gated } from '@/components/features/capabilities/gated';
import { NotEnabled } from '@/components/features/capabilities/not-enabled';

// #2033 slice 3: the ops this page's reads and controls request.
const infoOp = 'GET /api/v1/idevid/info';
const generateOp = 'POST /api/v1/idevid/generate';
const deleteOp = 'DELETE /api/v1/idevid';
const revokeOp = 'DELETE /api/v1/idevid/certificate';
const downloadOp = 'GET /api/v1/idevid/certificate';
import type { DeviceKeyInfo } from 'trusted-platform-sdk';

// The certificate's validity from its expiry: no status when the expiry is
// absent or not a date.
function certificateStatus(expiresAt?: string): 'active' | 'expired' | undefined {
  const t = expiresAt ? Date.parse(expiresAt) : NaN;
  if (Number.isNaN(t)) return undefined;
  return t < Date.now() ? 'expired' : 'active';
}

// An answer the server refused: the SDK's error, or the operation status the
// server reports as failed. Nothing for an answer that succeeded.
interface IDevIDAnswer {
  success?: boolean;
  error?: { message?: string };
  data?: { status?: { success?: boolean; message?: string; error?: { message?: string } } };
}

function refusalOf(response: IDevIDAnswer, fallback: string): Error | undefined {
  if (response.error || response.success === false) {
    return new Error(response.error?.message || fallback);
  }
  const status = response.data?.status;
  if (!status?.success) {
    return new Error(status?.error?.message || status?.message || fallback);
  }
  return undefined;
}

export default function IDevIDDetailPage() {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const idevidService = useIDevID();
  const idevIdId = resolveDynamicId(params, pathname, 'idevid');
  const { loading: capsLoading, capability } = useCapabilities();
  const infoCap = capability(infoOp);
  const infoEnabled = !capsLoading && infoCap.enabled;
  // Renew deletes the key then generates a new one: it needs both ops.
  // Each gated element names one op: the button carries the delete the click
  // sends first, a wrapper carries the generate that follows it.
  const renewDelete = capability(deleteOp);
  const renewGenerate = capability(generateOp);
  const renewOff = [renewDelete, renewGenerate].find((c) => !c.enabled);

  const [idevid, setIDevID] = useState<DeviceKeyInfo | null>(null);
  // The certificate installed for the key, when the server reports one.
  const cert = idevid?.hasCertificate ? idevid.certificateInfo : undefined;
  const status = certificateStatus(cert?.expiresAt);
  const title = cert?.subjectCn || 'IDevID';
  const [isLoading, setIsLoading] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{
    valid: boolean;
    errors?: string[];
  } | null>(null);

  // A new IDevID, or the read turning on, starts a read: loading from the
  // render that changes them.
  const [readFor, setReadFor] = useState({ idevIdId, infoEnabled });
  if (readFor.idevIdId !== idevIdId || readFor.infoEnabled !== infoEnabled) {
    setReadFor({ idevIdId, infoEnabled });
    if (idevIdId && infoEnabled) setIsLoading(true);
  }

  // The read sets state only in its promise callbacks, once it answers.
  const readIDevID = () => {
    const ask = async () => idevidService.getIDevIDInfo();
    return ask()
      .then((response) => {
        // GET /api/v1/idevid/info answers the node's own IDevID key.
        if (response.data?.keyInfo) {
          setIDevID(response.data.keyInfo);
        } else {
          throw new Error(response.error?.message || 'Failed to fetch certificate');
        }
      })
      .catch((error: unknown) => {
        toast({
          title: 'Error',
          description: error instanceof Error ? error.message : 'Failed to fetch certificate',
          variant: 'destructive',
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  const fetchIDevID = () => {
    setIsLoading(true);
    return readIDevID();
  };

  useEffect(() => {
    if (idevIdId && infoEnabled) {
      readIDevID();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idevIdId, infoEnabled]);

  const renewMutation = useMutation(
    async (_: void) => {
      const deleteRefusal = refusalOf(await idevidService.deleteIDevID(), 'Failed to delete IDevID');
      if (deleteRefusal) throw deleteRefusal;
      const generateResponse = await idevidService.generateIDevID();
      const generateRefusal = refusalOf(generateResponse, 'Failed to generate IDevID');
      if (generateRefusal) throw generateRefusal;
      return generateResponse;
    },
    {
      onSuccess: () => {
        toast({
          title: 'Success',
          description: 'Certificate renewed successfully',
        });
        fetchIDevID();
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
    async (_: void) => {
      const response = await idevidService.deleteIDevIDCertificate();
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
        fetchIDevID();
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

  const handleRenew = async () => {
    if (!idevid) return;
    renewMutation.mutate(undefined);
  };

  const handleRevoke = async () => {
    if (!idevid) return;

    if (!confirm(`Are you sure you want to revoke the IDevID certificate${cert?.subjectCn ? ` for ${cert.subjectCn}` : ''}? This action cannot be undone.`)) {
      return;
    }

    revokeMutation.mutate(undefined);
  };

  const handleDownload = async () => {
    if (!idevid) return;

    try {
      const response = await idevidService.getIDevIDCertificate();

      if (response.data?.certificate?.pem) {
        // DeviceIdentityCertificate has a pem property that contains the PEM string
        const blob = new Blob([response.data.certificate.pem], { type: 'application/x-pem-file' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'idevid.pem';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        toast({
          title: 'Success',
          description: 'Certificate downloaded successfully',
        });
      } else {
        throw new Error('Certificate PEM not available');
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to download certificate',
        variant: 'destructive',
      });
    }
  };

  const handleVerify = async () => {
    setIsVerifying(true);
    try {
      // Note: SDK doesn't have certificate chain verification, using placeholder
      toast({
        title: 'Info',
        description: 'Certificate verification not yet implemented in SDK',
        variant: 'default',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const formatDate = (date?: string) => {
    const d = date ? new Date(date) : undefined;
    if (!d || Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getStatusBadge = (status: ReturnType<typeof certificateStatus>) => {
    if (status === 'active') return <Badge variant="default">Active</Badge>;
    if (status === 'expired') return <Badge variant="secondary">Expired</Badge>;
    return <Badge variant="outline">Unknown</Badge>;
  };

  const isExpiringSoon = (expiresAt?: string): boolean => {
    if (!expiresAt) return false;
    const expiryDate = new Date(expiresAt);
    const now = new Date();
    const daysUntilExpiry = Math.floor((expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return daysUntilExpiry <= 30 && daysUntilExpiry > 0;
  };

  if (!capsLoading && !infoCap.enabled) {
    return <NotEnabled testId="idevid-detail-not-enabled" title="IDevID" reason={infoCap.reason} />;
  }

  if (capsLoading || isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent motion-reduce:animate-[spin_1.5s_linear_infinite]" />
          <p className="mt-2 text-sm text-muted-foreground">Loading certificate details...</p>
        </div>
      </div>
    );
  }

  if (!idevid) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <p className="text-lg font-medium">Certificate not found</p>
        <Button className="mt-4" onClick={() => router.push('/devices/idevid')}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Certificates
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            <p className="text-muted-foreground">IDevID key and certificate details</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cert && (
            <Gated op={downloadOp}>
              <Button variant="outline" onClick={handleDownload}>
                <Download className="mr-2 h-4 w-4" />
                Download
              </Button>
            </Gated>
          )}
          {status === 'active' && (
            <>
              <span
                className="inline-flex"
                title={renewGenerate.enabled ? undefined : renewGenerate.reason}
                aria-disabled={renewGenerate.enabled ? undefined : 'true'}
                data-capability-op={generateOp}
                data-capability-enabled={renewGenerate.enabled ? 'true' : 'false'}
              >
                <Button
                  variant="outline"
                  onClick={handleRenew}
                  disabled={renewOff !== undefined}
                  title={renewOff?.reason}
                  data-capability-op={deleteOp}
                  data-capability-enabled={renewDelete.enabled ? 'true' : 'false'}
                >
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Renew
                </Button>
              </span>
              <Gated op={revokeOp}>
                <Button variant="destructive" onClick={handleRevoke}>
                  <XCircle className="mr-2 h-4 w-4" />
                  Revoke
                </Button>
              </Gated>
            </>
          )}
        </div>
      </div>

      {cert && status === 'active' && isExpiringSoon(cert.expiresAt) && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Certificate Expiring Soon</AlertTitle>
          <AlertDescription>
            This certificate will expire on {formatDate(cert.expiresAt)}.
            Consider renewing it to avoid service interruption.
          </AlertDescription>
        </Alert>
      )}

      {verificationResult && (
        <Alert variant={verificationResult.valid ? 'default' : 'destructive'}>
          {verificationResult.valid ? (
            <>
              <CheckCircle className="h-4 w-4" />
              <AlertTitle>Certificate Chain Valid</AlertTitle>
              <AlertDescription>
                The certificate chain has been successfully verified.
              </AlertDescription>
            </>
          ) : (
            <>
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Certificate Chain Invalid</AlertTitle>
              <AlertDescription>
                {verificationResult.errors && verificationResult.errors.length > 0 ? (
                  <ul className="mt-2 list-inside list-disc">
                    {verificationResult.errors.map((error, index) => (
                      <li key={index}>{error}</li>
                    ))}
                  </ul>
                ) : (
                  'Certificate chain validation failed.'
                )}
              </AlertDescription>
            </>
          )}
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Certificate Information
              </CardTitle>
              <CardDescription>The certificate installed for the IDevID key</CardDescription>
            </div>
            {cert && (
              <Button variant="outline" onClick={handleVerify} disabled={isVerifying}>
                <Shield className="mr-2 h-4 w-4" />
                {isVerifying ? 'Verifying...' : 'Verify Chain'}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {cert ? (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Subject</dt>
                <dd className="mt-1 text-sm font-mono">{cert.subjectCn || '—'}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Status</dt>
                <dd className="mt-1">{getStatusBadge(status)}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Issuer</dt>
                <dd className="mt-1 text-sm font-mono">{cert.issuerCn || '—'}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Serial Number</dt>
                <dd className="mt-1">
                  <code className="text-xs font-mono">{cert.serialNumber || '—'}</code>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Signature Algorithm</dt>
                <dd className="mt-1 text-sm">{cert.signatureAlgorithm || '—'}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Fingerprint (SHA-256)</dt>
                <dd className="mt-1">
                  <code className="text-xs font-mono break-all">{cert.fingerprint || '—'}</code>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Issued</dt>
                <dd className="mt-1 text-sm">{formatDate(cert.issuedAt)}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Expires</dt>
                <dd className="mt-1 text-sm">{formatDate(cert.expiresAt)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No certificate is installed for this key.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Key className="h-5 w-5" />
            Key Information
          </CardTitle>
          <CardDescription>The IDevID key in the TPM</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Algorithm</dt>
              <dd className="mt-1">
                {idevid.algorithm ? <Badge variant="outline">{idevid.algorithm}</Badge> : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-muted-foreground">TPM Handle</dt>
              <dd className="mt-1">
                <code className="text-xs font-mono">
                  {typeof idevid.handle === 'number'
                    ? `0x${idevid.handle.toString(16).padStart(8, '0')}`
                    : '—'}
                </code>
              </dd>
            </div>
            {cert?.keySize ? (
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Key Size</dt>
                <dd className="mt-1 text-sm">{cert.keySize} bits</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Created</dt>
              <dd className="mt-1 text-sm">{formatDate(idevid.createdAt)}</dd>
            </div>
            {idevid.publicKeyPem ? (
              <div className="sm:col-span-2">
                <dt className="text-sm font-medium text-muted-foreground">Public Key</dt>
                <dd className="mt-1">
                  <code className="block rounded bg-muted p-2 text-xs font-mono break-all whitespace-pre-wrap">
                    {idevid.publicKeyPem}
                  </code>
                </dd>
              </div>
            ) : null}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
