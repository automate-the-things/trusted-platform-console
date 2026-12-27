import { test, expect, Page, Route, Request } from '@playwright/test';
import {
  createTenantOwnerSession,
  createTenantMemberSession,
} from './fixtures/auth-setup';
import { mockTenantApi, ApiError, errorEnvelope } from './fixtures/api-mock';
import { SERVED_OPS, STORAGE_OPS, mockCapabilities } from './fixtures/capabilities-mock';

/**
 * Storage E2E Tests
 *
 * Tests for all storage management pages including:
 * - Key-Value Store (/storage/kv)
 * - Object Storage (/storage/objects)
 * - Vector Database (/storage/vector)
 * - Time Series (/storage/timeseries)
 * - Backup Management (/storage/backup)
 *
 * Types are aligned with the trusted-platform-sdk QuicBaaS types.
 */

// ============================================================================
// Type Definitions - Aligned with SDK types from trusted-platform-sdk
// ============================================================================

// QuicBaaS Status type used in SDK responses
export interface QuicBaaSStatus {
  success: boolean;
  message: string;
  error?: {
    code: string;
    message: string;
    details?: Record<string, string>;
  };
}

// KV Types - from quicbaas/core-data.d.ts
export interface KeyValue {
  key: string;
  value: string;
  version: number;
  createdAt: number; // unix epoch ms
  modifiedAt: number; // unix epoch ms
  expiresAt?: number; // unix epoch ms
  metadata?: Record<string, string>;
}

export interface KVListResponse {
  status: QuicBaaSStatus;
  kvs: KeyValue[];
  nextCursor?: string;
  hasMore: boolean;
  totalCount?: number;
  timestamp: number;
}

export interface KVPutResponse {
  status: QuicBaaSStatus;
  key: string;
  version: number;
  prevKv?: KeyValue;
  timestamp: number;
}

export interface KVDeleteResponse {
  status: QuicBaaSStatus;
  key: string;
  deleted: boolean;
  prevKv?: KeyValue;
  timestamp: number;
}

// Storage Class type - from quicbaas/infrastructure-part2.d.ts
export type StorageClass = 'standard' | 'infrequent_access' | 'archive' | 'deep_archive';
export type VersioningStatus = 'disabled' | 'enabled' | 'suspended';

// Bucket Config - from quicbaas/infrastructure-part2.d.ts
export interface BucketConfig {
  defaultStorageClass?: StorageClass;
  versioning?: VersioningStatus;
  objectLockEnabled?: boolean;
  encryptionEnabled?: boolean;
  kmsKeyId?: string;
}

// Object Storage Types - from quicbaas/infrastructure-part2.d.ts
export interface StorageBucket {
  name: string;
  region?: string;
  config: BucketConfig;
  objectCount: number;
  totalSizeBytes: number;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface ObjectMetadata {
  contentType?: string;
  contentEncoding?: string;
  contentLanguage?: string;
  cacheControl?: string;
  contentDisposition?: string;
  custom?: Record<string, string>;
}

export interface StoredObject {
  key: string;
  bucket: string;
  size: number;
  etag: string;
  contentType?: string;
  storageClass: StorageClass;
  metadata?: ObjectMetadata;
  versionId?: string;
  lastModified: string; // ISO 8601
  expiresAt?: string;
}

export interface ListBucketsResponse {
  buckets: StorageBucket[];
  pagination?: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    nextCursor?: string;
  };
  total: number;
  timestamp: string;
}

export interface CreateBucketResponse {
  bucket: StorageBucket;
  timestamp: string;
}

export interface DeleteBucketResponse {
  status: {
    success: boolean;
    message: string;
    error?: { code: string; message: string; metadata?: Record<string, string> };
  };
  timestamp: string;
}

export interface ListObjectsResponse {
  objects: StoredObject[];
  commonPrefixes?: string[];
  pagination?: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    nextCursor?: string;
  };
  isTruncated: boolean;
  nextContinuationToken?: string;
  timestamp: string;
}

export interface PutObjectResponse {
  key: string;
  bucket: string;
  etag: string;
  versionId?: string;
  timestamp: string;
}

export interface DeleteObjectResponse {
  status: {
    success: boolean;
    message: string;
    error?: { code: string; message: string; metadata?: Record<string, string> };
  };
  versionId?: string;
  deleteMarker?: boolean;
  timestamp: string;
}

export interface GetObjectResponse {
  object: StoredObject;
  content: string; // base64 encoded
  contentRange?: string;
  timestamp: string;
}

// Vector Types - from quicbaas/ai-ml.d.ts
export type DistanceMetric = 'COSINE' | 'EUCLIDEAN' | 'DOT_PRODUCT' | 'MANHATTAN';

export interface AIMLStatus {
  success: boolean;
  message: string;
  error?: {
    code: string;
    message: string;
    metadata?: Record<string, string>;
  };
}

export interface VectorNamespace {
  name: string;
  vectorCount: number;
  dimension: number;
  metric: DistanceMetric;
  createdAt: number; // unix epoch
  updatedAt: number; // unix epoch
}

export interface VectorSearchResult {
  id: string;
  score: number;
  values?: number[];
  metadata?: Record<string, unknown>;
}

export interface ListNamespacesResponse {
  status: AIMLStatus;
  namespaces: VectorNamespace[];
  nextCursor?: string;
  hasMore: boolean;
  totalCount: number;
  timestamp: number;
}

export interface CreateNamespaceResponse {
  status: AIMLStatus;
  namespace: VectorNamespace;
  timestamp: number;
}

export interface DeleteNamespaceResponse {
  status: AIMLStatus;
  name: string;
  timestamp: number;
}

export interface VectorSearchResponse {
  status: AIMLStatus;
  results: VectorSearchResult[];
  queryTimeMs: number;
  timestamp: number;
}

// Time Series Types - from quicbaas/core-data.d.ts
export interface TimeSeriesDataPoint {
  timestamp: number; // unix epoch ms
  value: number;
  tags?: Record<string, string>;
}

export interface TimeSeriesQueryResponse {
  status: QuicBaaSStatus;
  metric: string;
  dataPoints: TimeSeriesDataPoint[];
  hasMore: boolean;
  timestamp: number;
}

export interface AggregationResult {
  bucketStart: number;
  bucketEnd: number;
  values: Record<string, number | null>;
  groupTags?: Record<string, string>;
}

export interface TimeSeriesAggregateResponse {
  status: QuicBaaSStatus;
  metric: string;
  results: AggregationResult[];
  executionTimeMs: number;
  timestamp: number;
}

export interface TimeSeriesDeleteRangeResponse {
  status: QuicBaaSStatus;
  metric: string;
  deletedCount: number;
  timestamp: number;
}

// Backup Types - from quicbaas/core-data.d.ts
export type BackupState = 'UNSPECIFIED' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type BackupType = 'UNSPECIFIED' | 'FULL' | 'INCREMENTAL' | 'DIFFERENTIAL';

export interface BackupMetadata {
  backupId: string;
  name: string;
  type: BackupType;
  state: BackupState;
  sizeBytes: number;
  keyCount: number;
  startedAt: number; // unix epoch ms
  completedAt?: number; // unix epoch ms
  baseBackupId?: string;
  location: string;
  checksum?: string;
  tags?: Record<string, string>;
  error?: string;
}

export interface ListBackupsResponse {
  status: QuicBaaSStatus;
  backups: BackupMetadata[];
  nextCursor?: string;
  hasMore: boolean;
  timestamp: number;
}

export interface CreateBackupResponse {
  status: QuicBaaSStatus;
  backup: BackupMetadata;
  timestamp: number;
}

export interface DeleteBackupResponse {
  status: QuicBaaSStatus;
  backupId: string;
  timestamp: number;
}

export interface RestoreBackupResponse {
  status: QuicBaaSStatus;
  restoreId: string;
  backupId: string;
  progress: {
    state: BackupState;
    totalKeys: number;
    restoredKeys: number;
    percentComplete: number;
    estimatedTimeRemaining?: number;
  };
  timestamp: number;
}

// ============================================================================
// Mock Data Generators - Aligned with SDK types
// ============================================================================

let idCounter = 1;

// KV Mock Data
export function createMockKVEntry(overrides: Partial<KeyValue> = {}): KeyValue {
  const id = idCounter++;
  const now = Date.now();
  return {
    key: `namespace/key-${id}`,
    value: btoa(`value-${id}`), // Base64 encoded
    version: 1,
    createdAt: now,
    modifiedAt: now,
    ...overrides,
  };
}

// Object Storage Mock Data
export function createMockBucket(overrides: Partial<StorageBucket> = {}): StorageBucket {
  const id = idCounter++;
  const now = new Date().toISOString();
  return {
    name: `bucket-${id}`,
    region: 'us-east-1',
    objectCount: Math.floor(Math.random() * 100),
    totalSizeBytes: Math.floor(Math.random() * 1024 * 1024 * 100),
    config: {
      versioning: 'enabled',
      encryptionEnabled: true,
      defaultStorageClass: 'standard',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function createMockObject(bucket: string, overrides: Partial<StoredObject> = {}): StoredObject {
  const id = idCounter++;
  return {
    bucket,
    key: `path/to/file-${id}.txt`,
    size: Math.floor(Math.random() * 1024 * 1024),
    contentType: 'text/plain',
    storageClass: 'standard',
    lastModified: new Date().toISOString(),
    etag: `"etag-${id}"`,
    ...overrides,
  };
}

// Vector Mock Data
export function createMockVectorNamespace(overrides: Partial<VectorNamespace> = {}): VectorNamespace {
  const id = idCounter++;
  const now = Math.floor(Date.now() / 1000);
  return {
    name: `embeddings-${id}`,
    dimension: 384,
    metric: 'COSINE',
    vectorCount: Math.floor(Math.random() * 10000),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

// Backup Mock Data
export function createMockBackup(overrides: Partial<BackupMetadata> = {}): BackupMetadata {
  const id = idCounter++;
  const now = Date.now();
  return {
    backupId: `backup-${id}`,
    name: `Backup-${id}`,
    type: 'FULL',
    state: 'COMPLETED',
    location: `s3://backups/backup-${id}`,
    sizeBytes: Math.floor(Math.random() * 1024 * 1024 * 1024),
    keyCount: Math.floor(Math.random() * 100000),
    startedAt: now - 3600000,
    completedAt: now,
    ...overrides,
  };
}

// ============================================================================
// API Mock Functions - Aligned with SDK response types
// ============================================================================

export interface KVApiRequest {
  method: string;
  /** Path of the request URL, as sent (percent-encoding kept) */
  path: string;
  search: string;
  body: Record<string, unknown> | null;
}

export interface KVApiMockConfig {
  initialEntries?: KeyValue[];
  fetchError?: ApiError | null;
  putError?: ApiError | null;
  deleteError?: ApiError | null;
}

export async function mockKVApi(
  page: Page,
  config: KVApiMockConfig = {}
): Promise<{
  getEntries: () => KeyValue[];
  addEntry: (entry: KeyValue) => void;
  clearEntries: () => void;
  setError: (endpoint: 'fetch' | 'put' | 'delete', error: ApiError | null) => void;
  /** Every KV API request the page sent, in order */
  getRequests: () => KVApiRequest[];
}> {
  // The storage pages gate on GET /api/v1/capabilities and fail closed (#2033).
  await mockCapabilities(page, STORAGE_OPS);
  const state = {
    entries: config.initialEntries || [],
    config: {
      fetchError: config.fetchError || null,
      putError: config.putError || null,
      deleteError: config.deleteError || null,
    },
  };
  const requests: KVApiRequest[] = [];
  const record = (request: Request) => {
    const url = new URL(request.url());
    let body: Record<string, unknown> | null = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = null;
    }
    requests.push({ method: request.method(), path: url.pathname, search: url.search, body });
  };

  // QuicBaaS KV API routes - /api/v1/quicbaas/kv with or without a query
  // (the list request carries ?limit=100&includeValues=true)
  await page.route(/\/api\/v1\/quicbaas\/kv(\?.*)?$/, async (route: Route, request: Request) => {
    record(request);
    // Handle GET (list) requests
    if (request.method() === 'GET') {
      if (state.config.fetchError) {
        await route.fulfill({
          status: state.config.fetchError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.fetchError),
        });
        return;
      }
      // The server lists only the keys under the requested prefix
      const prefix = new URL(request.url()).searchParams.get('prefix') || '';
      const kvs = state.entries.filter((e) => e.key.startsWith(prefix));
      const response: KVListResponse = {
        status: { success: true, message: 'OK' },
        kvs,
        hasMore: false,
        totalCount: kvs.length,
        timestamp: Date.now(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    // Handle POST (put) requests
    if (request.method() === 'POST') {
      if (state.config.putError) {
        await route.fulfill({
          status: state.config.putError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.putError),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const now = Date.now();
        const existingIndex = state.entries.findIndex((e) => e.key === body.key);
        let newVersion = 1;
        if (existingIndex !== -1) {
          newVersion = state.entries[existingIndex].version + 1;
          state.entries[existingIndex] = {
            ...state.entries[existingIndex],
            value: body.value,
            modifiedAt: now,
            version: newVersion,
            expiresAt: body.ttl ? now + body.ttl * 1000 : undefined,
          };
        } else {
          const newEntry: KeyValue = {
            key: body.key,
            value: body.value,
            version: 1,
            createdAt: now,
            modifiedAt: now,
            expiresAt: body.ttl ? now + body.ttl * 1000 : undefined,
            metadata: body.metadata,
          };
          state.entries.unshift(newEntry);
        }
        const response: KVPutResponse = {
          status: { success: true, message: 'OK' },
          key: body.key,
          version: newVersion,
          timestamp: now,
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({
          status: 400,
          body: JSON.stringify({
            status: { success: false, message: 'Invalid request', error: { code: 'HTTP_400', message: 'Invalid request' } },
            key: '',
            version: 0,
            timestamp: Date.now(),
          }),
        });
      }
      return;
    }
    await route.continue();
  });

  // Handle DELETE requests - /api/v1/quicbaas/kv/{key}
  await page.route('**/api/v1/quicbaas/kv/**', async (route: Route) => {
    const request = route.request();
    record(request);
    if (request.method() === 'DELETE') {
      if (state.config.deleteError) {
        await route.fulfill({
          status: state.config.deleteError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.deleteError),
        });
        return;
      }
      try {
        // Extract key from URL path (everything after /kv/)
        const url = new URL(request.url());
        const pathParts = url.pathname.split('/api/v1/quicbaas/kv/');
        const key = pathParts[1] ? decodeURIComponent(pathParts[1]) : '';
        const index = state.entries.findIndex((e) => e.key === key);
        let deleted = false;
        if (index !== -1) {
          state.entries.splice(index, 1);
          deleted = true;
        }
        const response: KVDeleteResponse = {
          status: { success: true, message: 'OK' },
          key,
          deleted,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({
          status: 400,
          body: JSON.stringify({
            status: { success: false, message: 'Invalid request', error: { code: 'HTTP_400', message: 'Invalid request' } },
            key: '',
            deleted: false,
            timestamp: Date.now(),
          }),
        });
      }
    } else {
      await route.continue();
    }
  });

  return {
    getEntries: () => [...state.entries],
    addEntry: (entry: KeyValue) => state.entries.unshift(entry),
    clearEntries: () => { state.entries = []; },
    getRequests: () => [...requests],
    setError: (endpoint, error) => {
      if (endpoint === 'fetch') state.config.fetchError = error;
      else if (endpoint === 'put') state.config.putError = error;
      else if (endpoint === 'delete') state.config.deleteError = error;
    },
  };
}

export interface ObjectStorageApiMockConfig {
  initialBuckets?: StorageBucket[];
  initialObjects?: Record<string, StoredObject[]>;
  listBucketsError?: ApiError | null;
  listObjectsError?: ApiError | null;
  createBucketError?: ApiError | null;
  deleteBucketError?: ApiError | null;
  putObjectError?: ApiError | null;
  deleteObjectError?: ApiError | null;
}

export async function mockObjectStorageApi(
  page: Page,
  config: ObjectStorageApiMockConfig = {}
): Promise<{
  getBuckets: () => StorageBucket[];
  getObjects: (bucket: string) => StoredObject[];
  addBucket: (bucket: StorageBucket) => void;
  addObject: (bucket: string, object: StoredObject) => void;
}> {
  // The storage pages gate on GET /api/v1/capabilities and fail closed (#2033).
  await mockCapabilities(page, STORAGE_OPS);
  const state = {
    buckets: config.initialBuckets || [],
    objects: config.initialObjects || {},
    config: {
      listBucketsError: config.listBucketsError || null,
      listObjectsError: config.listObjectsError || null,
      createBucketError: config.createBucketError || null,
      deleteBucketError: config.deleteBucketError || null,
      putObjectError: config.putObjectError || null,
      deleteObjectError: config.deleteObjectError || null,
    },
  };

  // List buckets - GET /api/v1/quicbaas/storage/buckets, with or without a query
  await page.route(/\/api\/v1\/quicbaas\/storage\/buckets(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      if (state.config.listBucketsError) {
        await route.fulfill({
          status: state.config.listBucketsError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.listBucketsError),
        });
        return;
      }
      const response: ListBucketsResponse = {
        buckets: state.buckets,
        total: state.buckets.length,
        timestamp: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    // Create bucket - POST /api/v1/quicbaas/storage/buckets
    if (request.method() === 'POST') {
      if (state.config.createBucketError) {
        await route.fulfill({
          status: state.config.createBucketError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.createBucketError),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const newBucket = createMockBucket({ name: body.name, region: body.region, config: body.config });
        state.buckets.push(newBucket);
        state.objects[body.name] = [];
        const response: CreateBucketResponse = {
          bucket: newBucket,
          timestamp: new Date().toISOString(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  // Delete bucket - DELETE /api/v1/quicbaas/storage/buckets/{name}?force=...
  await page.route(/\/api\/v1\/quicbaas\/storage\/buckets\/[^/?]+(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;

    if (request.method() === 'DELETE') {
      if (state.config.deleteBucketError) {
        await route.fulfill({
          status: state.config.deleteBucketError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.deleteBucketError),
        });
        return;
      }
      const match = url.match(/\/buckets\/([^/]+)$/);
      const bucketName = match ? decodeURIComponent(match[1]) : null;
      if (bucketName) {
        const index = state.buckets.findIndex((b) => b.name === bucketName);
        if (index !== -1) {
          state.buckets.splice(index, 1);
          delete state.objects[bucketName];
        }
      }
      const response: DeleteBucketResponse = {
        status: { success: true, message: 'Bucket deleted' },
        timestamp: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    await route.continue();
  });

  // List objects - GET /api/v1/quicbaas/storage/buckets/{bucket}/objects?maxKeys=...
  await page.route(/\/api\/v1\/quicbaas\/storage\/buckets\/[^/?]+\/objects(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      if (state.config.listObjectsError) {
        await route.fulfill({
          status: state.config.listObjectsError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.listObjectsError),
        });
        return;
      }
      const match = new URL(request.url()).pathname.match(/\/buckets\/([^/]+)\/objects$/);
      const bucketName = match ? decodeURIComponent(match[1]) : '';
      const bucketObjects = state.objects[bucketName] || [];
      const response: ListObjectsResponse = {
        objects: bucketObjects,
        isTruncated: false,
        timestamp: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    // Put object - POST /api/v1/quicbaas/storage/buckets/{bucket}/objects
    if (request.method() === 'POST') {
      if (state.config.putObjectError) {
        await route.fulfill({
          status: state.config.putObjectError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.putObjectError),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const match = new URL(request.url()).pathname.match(/\/buckets\/([^/]+)\/objects$/);
        const bucketName = match ? decodeURIComponent(match[1]) : body.bucket;
        const newObject = createMockObject(bucketName, {
          key: body.key,
          contentType: body.contentType,
          storageClass: body.storageClass || 'standard',
        });
        if (!state.objects[bucketName]) {
          state.objects[bucketName] = [];
        }
        state.objects[bucketName].push(newObject);
        const response: PutObjectResponse = {
          key: newObject.key,
          bucket: bucketName,
          etag: newObject.etag,
          timestamp: new Date().toISOString(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  // Get object (for download) and delete object -
  // GET and DELETE /api/v1/quicbaas/storage/buckets/{bucket}/objects/{key},
  // the key one encoded path segment
  await page.route(/\/api\/v1\/quicbaas\/storage\/buckets\/[^/?]+\/objects\/[^/?]+(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    const match = new URL(request.url()).pathname.match(/\/buckets\/([^/]+)\/objects\/([^/]+)$/);
    const bucketName = match ? decodeURIComponent(match[1]) : '';
    const objectKey = match ? decodeURIComponent(match[2]) : '';
    if (request.method() === 'GET') {
      const obj = (state.objects[bucketName] || []).find((o) => o.key === objectKey);
      if (obj) {
        const response: GetObjectResponse = {
          object: obj,
          content: btoa('file content'),
          timestamp: new Date().toISOString(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
        return;
      }
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: errorEnvelope({ error: 'Object not found', status: 404 }),
      });
      return;
    }
    if (request.method() === 'DELETE') {
      if (state.config.deleteObjectError) {
        await route.fulfill({
          status: state.config.deleteObjectError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.deleteObjectError),
        });
        return;
      }
      const bucketObjects = state.objects[bucketName] || [];
      const index = bucketObjects.findIndex((o) => o.key === objectKey);
      if (index !== -1) {
        bucketObjects.splice(index, 1);
      }
      const response: DeleteObjectResponse = {
        status: { success: true, message: 'Object deleted' },
        timestamp: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    await route.continue();
  });

  return {
    getBuckets: () => [...state.buckets],
    getObjects: (bucket: string) => [...(state.objects[bucket] || [])],
    addBucket: (bucket: StorageBucket) => {
      state.buckets.push(bucket);
      if (!state.objects[bucket.name]) {
        state.objects[bucket.name] = [];
      }
    },
    addObject: (bucket: string, object: StoredObject) => {
      if (!state.objects[bucket]) {
        state.objects[bucket] = [];
      }
      state.objects[bucket].push(object);
    },
  };
}

export interface VectorApiMockConfig {
  initialNamespaces?: VectorNamespace[];
  fetchError?: ApiError | null;
  createError?: ApiError | null;
  deleteError?: ApiError | null;
  searchError?: ApiError | null;
}

export async function mockVectorApi(
  page: Page,
  config: VectorApiMockConfig = {}
): Promise<{
  getNamespaces: () => VectorNamespace[];
  addNamespace: (ns: VectorNamespace) => void;
}> {
  // The storage pages gate on GET /api/v1/capabilities and fail closed (#2033).
  await mockCapabilities(page, STORAGE_OPS);
  const state = {
    namespaces: config.initialNamespaces || [],
    config: {
      fetchError: config.fetchError || null,
      createError: config.createError || null,
      deleteError: config.deleteError || null,
      searchError: config.searchError || null,
    },
  };

  // List and create namespaces - GET /api/v1/quicbaas/vector/namespaces?limit=...
  // and POST /api/v1/quicbaas/vector/namespaces
  await page.route(/\/api\/v1\/quicbaas\/vector\/namespaces(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      if (state.config.fetchError) {
        await route.fulfill({
          status: state.config.fetchError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.fetchError),
        });
        return;
      }
      const response: ListNamespacesResponse = {
        status: { success: true, message: 'OK' },
        namespaces: state.namespaces,
        hasMore: false,
        totalCount: state.namespaces.length,
        timestamp: Date.now(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    if (request.method() === 'POST') {
      if (state.config.createError) {
        await route.fulfill({
          status: state.config.createError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.createError),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const newNs = createMockVectorNamespace({
          name: body.name,
          dimension: body.dimension,
          metric: body.metric || 'COSINE',
          vectorCount: 0,
        });
        state.namespaces.push(newNs);
        const response: CreateNamespaceResponse = {
          status: { success: true, message: 'OK' },
          namespace: newNs,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  // Delete namespace - DELETE /api/v1/quicbaas/vector/namespaces/{name}?force=...
  await page.route(/\/api\/v1\/quicbaas\/vector\/namespaces\/[^/?]+(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'DELETE') {
      if (state.config.deleteError) {
        await route.fulfill({
          status: state.config.deleteError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.deleteError),
        });
        return;
      }
      const match = new URL(request.url()).pathname.match(/\/namespaces\/([^/]+)$/);
      const name = match ? decodeURIComponent(match[1]) : '';
      const index = state.namespaces.findIndex((ns) => ns.name === name);
      if (index !== -1) {
        state.namespaces.splice(index, 1);
      }
      const response: DeleteNamespaceResponse = {
        status: { success: true, message: 'OK' },
        name,
        timestamp: Date.now(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    await route.continue();
  });

  // Search - POST /api/v1/quicbaas/vector/search
  await page.route('**/api/v1/quicbaas/vector/search', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      if (state.config.searchError) {
        await route.fulfill({
          status: state.config.searchError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.searchError),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const topK = body.topK || 10;
        const results: VectorSearchResult[] = Array.from({ length: Math.min(topK, 5) }, (_, i) => ({
          id: `result-${i + 1}`,
          score: 1 - (i * 0.1),
          metadata: { label: `Item ${i + 1}` },
        }));
        const response: VectorSearchResponse = {
          status: { success: true, message: 'OK' },
          results,
          queryTimeMs: 15,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  return {
    getNamespaces: () => [...state.namespaces],
    addNamespace: (ns: VectorNamespace) => state.namespaces.push(ns),
  };
}

export interface TimeSeriesApiMockConfig {
  queryError?: ApiError | null;
  aggregateError?: ApiError | null;
  deleteError?: ApiError | null;
}

export async function mockTimeSeriesApi(
  page: Page,
  config: TimeSeriesApiMockConfig = {}
): Promise<void> {
  // The storage pages gate on GET /api/v1/capabilities and fail closed (#2033).
  await mockCapabilities(page, STORAGE_OPS);
  // Query time series - POST /api/v1/quicbaas/timeseries/query
  await page.route('**/api/v1/quicbaas/timeseries/query', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      if (config.queryError) {
        await route.fulfill({
          status: config.queryError.status,
          contentType: 'application/json',
          body: JSON.stringify({
            status: { success: false, message: config.queryError.error, error: { code: config.queryError.errorCode || 'HTTP_' + config.queryError.status, message: config.queryError.error } },
            metric: '',
            dataPoints: [],
            hasMore: false,
            timestamp: Date.now(),
          }),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        // Generate sample data points
        const dataPoints: TimeSeriesDataPoint[] = Array.from({ length: 24 }, (_, i) => ({
          timestamp: Date.now() - (23 - i) * 3600000,
          value: Math.random() * 100,
        }));
        const response: TimeSeriesQueryResponse = {
          status: { success: true, message: 'OK' },
          metric: body.metric || 'cpu.usage',
          dataPoints,
          hasMore: false,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  // Aggregate time series - POST /api/v1/quicbaas/timeseries/aggregate
  await page.route('**/api/v1/quicbaas/timeseries/aggregate', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      if (config.aggregateError) {
        await route.fulfill({
          status: config.aggregateError.status,
          contentType: 'application/json',
          body: JSON.stringify({
            status: { success: false, message: config.aggregateError.error, error: { code: config.aggregateError.errorCode || 'HTTP_' + config.aggregateError.status, message: config.aggregateError.error } },
            metric: '',
            results: [],
            executionTimeMs: 0,
            timestamp: Date.now(),
          }),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const results: AggregationResult[] = Array.from({ length: 24 }, (_, i) => ({
          bucketStart: Date.now() - (23 - i) * 3600000,
          bucketEnd: Date.now() - (22 - i) * 3600000,
          values: { AVG: Math.random() * 100 },
        }));
        const response: TimeSeriesAggregateResponse = {
          status: { success: true, message: 'OK' },
          metric: body.metric || 'cpu.usage',
          results,
          executionTimeMs: 15,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  // Delete range - POST /api/v1/quicbaas/timeseries/delete
  await page.route('**/api/v1/quicbaas/timeseries/delete', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      if (config.deleteError) {
        await route.fulfill({
          status: config.deleteError.status,
          contentType: 'application/json',
          body: JSON.stringify({
            status: { success: false, message: config.deleteError.error, error: { code: config.deleteError.errorCode || 'HTTP_' + config.deleteError.status, message: config.deleteError.error } },
            metric: '',
            deletedCount: 0,
            timestamp: Date.now(),
          }),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const response: TimeSeriesDeleteRangeResponse = {
          status: { success: true, message: 'OK' },
          metric: body.metric || 'cpu.usage',
          deletedCount: 1000,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });
}

export interface BackupApiMockConfig {
  initialBackups?: BackupMetadata[];
  listError?: ApiError | null;
  createError?: ApiError | null;
  deleteError?: ApiError | null;
  restoreError?: ApiError | null;
}

export async function mockBackupApi(
  page: Page,
  config: BackupApiMockConfig = {}
): Promise<{
  getBackups: () => BackupMetadata[];
  addBackup: (backup: BackupMetadata) => void;
}> {
  // The storage pages gate on GET /api/v1/capabilities and fail closed (#2033).
  await mockCapabilities(page, STORAGE_OPS);
  const state = {
    backups: config.initialBackups || [],
    config: {
      listError: config.listError || null,
      createError: config.createError || null,
      deleteError: config.deleteError || null,
      restoreError: config.restoreError || null,
    },
  };

  // List backups - GET /api/v1/quicbaas/backups
  await page.route('**/api/v1/quicbaas/backups', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      if (state.config.listError) {
        await route.fulfill({
          status: state.config.listError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.listError),
        });
        return;
      }
      const response: ListBackupsResponse = {
        status: { success: true, message: 'OK' },
        backups: state.backups,
        hasMore: false,
        timestamp: Date.now(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    // Create backup - POST /api/v1/quicbaas/backups
    if (request.method() === 'POST') {
      if (state.config.createError) {
        await route.fulfill({
          status: state.config.createError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.createError),
        });
        return;
      }
      try {
        const body = request.postDataJSON();
        const newBackup = createMockBackup({
          name: body.name,
          type: body.type || 'FULL',
          location: body.location,
          state: 'PENDING',
        });
        state.backups.unshift(newBackup);
        const response: CreateBackupResponse = {
          status: { success: true, message: 'OK' },
          backup: newBackup,
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
      } catch {
        await route.fulfill({ status: 400, body: JSON.stringify({ message: 'Invalid request', code: 'HTTP_400' }) });
      }
      return;
    }
    await route.continue();
  });

  // Delete backup - DELETE /api/v1/quicbaas/backups/{backupId}
  await page.route('**/api/v1/quicbaas/backups/*', async (route: Route) => {
    const request = route.request();
    const url = request.url();

    // Handle restore endpoint separately
    if (url.includes('/restore')) {
      if (request.method() === 'POST') {
        if (state.config.restoreError) {
          await route.fulfill({
            status: state.config.restoreError.status,
            contentType: 'application/json',
            body: errorEnvelope(state.config.restoreError),
          });
          return;
        }
        const match = url.match(/\/backups\/([^/]+)\/restore/);
        const backupId = match ? match[1] : '';
        const response: RestoreBackupResponse = {
          status: { success: true, message: 'OK' },
          restoreId: `restore-${Date.now()}`,
          backupId,
          progress: {
            state: 'IN_PROGRESS',
            totalKeys: 50000,
            restoredKeys: 0,
            percentComplete: 0,
          },
          timestamp: Date.now(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(response),
        });
        return;
      }
      await route.continue();
      return;
    }

    if (request.method() === 'DELETE') {
      if (state.config.deleteError) {
        await route.fulfill({
          status: state.config.deleteError.status,
          contentType: 'application/json',
          body: errorEnvelope(state.config.deleteError),
        });
        return;
      }
      const match = url.match(/\/backups\/([^/?]+)$/);
      const backupId = match ? match[1] : null;
      if (backupId) {
        const index = state.backups.findIndex((b) => b.backupId === backupId);
        if (index !== -1) {
          state.backups.splice(index, 1);
        }
      }
      const response: DeleteBackupResponse = {
        status: { success: true, message: 'OK' },
        backupId: backupId || '',
        timestamp: Date.now(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }
    await route.continue();
  });

  return {
    getBackups: () => [...state.backups],
    addBackup: (backup: BackupMetadata) => state.backups.unshift(backup),
  };
}

// ============================================================================
// Test Suites
// ============================================================================

const KV_PATH = '/api/v1/quicbaas/kv';

/** The UTF-8 bytes of a text, base64 encoded: what the page must send */
function utf8Base64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/** Opens the actions menu of the table row that holds the given key */
async function openRowActions(page: Page, key: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${key}`, exact: true }).click();
}

/**
 * Offers the page what the released server serves (routes.golden), in place
 * of the mocked server's STORAGE_OPS: the storage writes it does not serve
 * are off. Call it after the page's mock, whose listing it overrides.
 */
async function offerReleasedServer(page: Page): Promise<void> {
  await mockCapabilities(page, SERVED_OPS);
}

/** The reason a page gives for a control whose op the server does not offer */
const NOT_OFFERED = 'not offered by this server';

test.describe('Storage - Key-Value Store', () => {
  test.beforeEach(async ({ page }) => {
    await createTenantOwnerSession(page.context());
  });

  test.describe('KV List', () => {
    test('should display KV entries table', async ({ page }) => {
      const entries = [
        createMockKVEntry({ key: 'config/app-settings', value: utf8Base64('dark-mode') }),
        createMockKVEntry({ key: 'cache/user-123' }),
      ];

      const mockApi = await mockKVApi(page, { initialEntries: entries });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      await expect(page.getByRole('heading', { name: /key-value store/i })).toBeVisible();
      await expect(page.getByText('config/app-settings')).toBeVisible();
      await expect(page.getByText('cache/user-123')).toBeVisible();
      // The stored base64 is shown decoded.
      await expect(page.getByRole('row').filter({ hasText: 'config/app-settings' })).toContainText('dark-mode');

      const list = mockApi.getRequests().find((r) => r.method === 'GET' && r.path === KV_PATH);
      expect(list).toBeDefined();
      const params = new URLSearchParams(list!.search);
      expect(params.get('limit')).toBe('100');
      expect(params.get('includeValues')).toBe('true');
    });

    test('should display empty state when no entries', async ({ page }) => {
      await mockKVApi(page, { initialEntries: [] });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      await expect(page.getByText(/no entries found/i)).toBeVisible();
      await expect(page.getByRole('button', { name: /add your first entry/i })).toBeVisible();
    });

    test('should filter entries by prefix', async ({ page }) => {
      const entries = [
        createMockKVEntry({ key: 'config/setting-1' }),
        createMockKVEntry({ key: 'cache/user-1' }),
        createMockKVEntry({ key: 'config/setting-2' }),
      ];

      const mockApi = await mockKVApi(page, { initialEntries: entries });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Wait for entries to load
      await expect(page.getByText('cache/user-1')).toBeVisible();

      // Enter prefix filter
      await page.fill('input[placeholder*="prefix"]', 'config/');

      // The list is fetched again with the prefix, and the server's answer is shown
      await expect(page.getByText('cache/user-1')).toBeHidden();
      await expect(page.getByText('config/setting-1')).toBeVisible();
      await expect(page.getByText('config/setting-2')).toBeVisible();
      const prefixed = mockApi
        .getRequests()
        .filter((r) => r.method === 'GET' && r.path === KV_PATH)
        .map((r) => new URLSearchParams(r.search).get('prefix'));
      expect(prefixed).toContain('config/');
    });

    test('should show loading state', async ({ page }) => {
      await mockCapabilities(page, STORAGE_OPS);
      await page.route(/\/api\/v1\/quicbaas\/kv(\?.*)?$/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: { success: true, message: 'OK' },
            kvs: [],
            hasMore: false,
            timestamp: Date.now(),
          }),
        });
      });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // The refresh button spins while the list loads
      await expect(page.locator('.animate-spin').first()).toBeVisible();
      await expect(page.getByText(/no entries found/i)).toBeVisible();
    });
  });

  test.describe('KV CRUD Operations', () => {
    test('should open add entry dialog', async ({ page }) => {
      await mockKVApi(page, { initialEntries: [] });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      await page.getByRole('button', { name: /add entry/i }).click();

      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('heading', { name: /add new entry/i })).toBeVisible();
    });

    test('should create new KV entry', async ({ page }) => {
      const mockApi = await mockKVApi(page, { initialEntries: [] });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Open dialog
      await page.getByRole('button', { name: /add entry/i }).click();

      // Fill form
      await page.fill('input#key', 'test/my-key');
      await page.fill('textarea#value', 'my-value');

      // Submit
      await page.getByRole('button', { name: /save entry/i }).click();

      // Should show success
      await expect(page.getByText('Entry created', { exact: true })).toBeVisible();
      await expect(page.getByText('Key "test/my-key" saved successfully')).toBeVisible();
      await expect(page.getByRole('dialog')).toBeHidden();
      await expect(page.getByRole('row').filter({ hasText: 'test/my-key' })).toContainText('my-value');

      // The value is sent as the base64 of its UTF-8 bytes
      const puts = mockApi.getRequests().filter((r) => r.method === 'POST');
      expect(puts).toHaveLength(1);
      expect(puts[0].path).toBe(KV_PATH);
      expect(puts[0].body).toMatchObject({ key: 'test/my-key', value: utf8Base64('my-value') });
      expect(mockApi.getEntries()).toHaveLength(1);
    });

    test('should validate key is required', async ({ page }) => {
      const mockApi = await mockKVApi(page, { initialEntries: [] });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Open dialog
      await page.getByRole('button', { name: /add entry/i }).click();

      // Try to submit without key
      await page.getByRole('button', { name: /save entry/i }).click();

      // Should show validation error, and nothing is sent
      await expect(page.getByText(/key is required/i)).toBeVisible();
      expect(mockApi.getRequests().filter((r) => r.method === 'POST')).toHaveLength(0);
    });

    test('should edit existing entry', async ({ page }) => {
      const entries = [createMockKVEntry({ key: 'test/edit-me', value: utf8Base64('old-value') })];

      const mockApi = await mockKVApi(page, { initialEntries: entries });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      await openRowActions(page, 'test/edit-me');
      await page.getByRole('menuitem', { name: /edit/i }).click();

      // Dialog should show edit mode, with the key fixed and the value decoded
      await expect(page.getByRole('heading', { name: /edit entry/i })).toBeVisible();
      await expect(page.locator('input#key')).toBeDisabled();
      await expect(page.locator('input#key')).toHaveValue('test/edit-me');
      await expect(page.locator('textarea#value')).toHaveValue('old-value');

      await page.fill('textarea#value', 'new-value');
      await page.getByRole('button', { name: /save entry/i }).click();

      await expect(page.getByText('Entry updated', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toBeHidden();
      const row = page.getByRole('row').filter({ hasText: 'test/edit-me' });
      await expect(row).toContainText('new-value');
      await expect(row).toContainText('v2');

      const puts = mockApi.getRequests().filter((r) => r.method === 'POST');
      expect(puts).toHaveLength(1);
      expect(puts[0].path).toBe(KV_PATH);
      expect(puts[0].body).toMatchObject({ key: 'test/edit-me', value: utf8Base64('new-value') });
    });

    test('should edit an entry holding non-Latin text', async ({ page }) => {
      const oldText = 'Grüße aus Zürich – 東京';
      const newText = 'Привет, мир — 你好 🌍';
      const entries = [createMockKVEntry({ key: 'i18n/greeting', value: utf8Base64(oldText) })];

      const mockApi = await mockKVApi(page, { initialEntries: entries });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      const row = page.getByRole('row').filter({ hasText: 'i18n/greeting' });
      await expect(row).toContainText(oldText);

      await openRowActions(page, 'i18n/greeting');
      await page.getByRole('menuitem', { name: /edit/i }).click();
      await expect(page.locator('textarea#value')).toHaveValue(oldText);

      await page.fill('textarea#value', newText);
      await page.getByRole('button', { name: /save entry/i }).click();

      await expect(page.getByText('Entry updated', { exact: true })).toBeVisible();
      await expect(row).toContainText(newText);

      const puts = mockApi.getRequests().filter((r) => r.method === 'POST');
      expect(puts).toHaveLength(1);
      expect(puts[0].path).toBe(KV_PATH);
      expect(puts[0].body).toMatchObject({ key: 'i18n/greeting', value: utf8Base64(newText) });
      expect(Buffer.from(String(puts[0].body?.value), 'base64').toString('utf8')).toBe(newText);
    });

    test('should delete entry with confirmation', async ({ page }) => {
      const entries = [createMockKVEntry({ key: 'test/delete-me' })];

      const mockApi = await mockKVApi(page, { initialEntries: entries });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Set up dialog handler
      page.on('dialog', (dialog) => dialog.accept());

      await openRowActions(page, 'test/delete-me');
      await page.getByRole('menuitem', { name: /delete/i }).click();

      // Should show success, and the list is fetched again without the entry
      await expect(page.getByText('Key "test/delete-me" deleted successfully')).toBeVisible();
      await expect(page.getByText(/no entries found/i)).toBeVisible();

      const deletes = mockApi.getRequests().filter((r) => r.method === 'DELETE');
      expect(deletes).toHaveLength(1);
      expect(decodeURIComponent(deletes[0].path)).toBe(`${KV_PATH}/test/delete-me`);
      expect(mockApi.getEntries()).toHaveLength(0);
    });

    test('should set TTL on entry', async ({ page }) => {
      const mockApi = await mockKVApi(page, { initialEntries: [] });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Open dialog
      await page.getByRole('button', { name: /add entry/i }).click();

      // Fill form with TTL
      await page.fill('input#key', 'test/expiring-key');
      await page.fill('textarea#value', 'temp-value');
      await page.fill('input#ttl', '3600');

      // Submit
      await page.getByRole('button', { name: /save entry/i }).click();

      // Should show success
      await expect(page.getByText('Key "test/expiring-key" saved successfully')).toBeVisible();

      const puts = mockApi.getRequests().filter((r) => r.method === 'POST');
      expect(puts).toHaveLength(1);
      expect(puts[0].body).toMatchObject({
        key: 'test/expiring-key',
        value: utf8Base64('temp-value'),
        ttl: 3600,
      });
    });

    test('should select value type', async ({ page }) => {
      await mockKVApi(page, { initialEntries: [] });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Open dialog
      await page.getByRole('button', { name: /add entry/i }).click();

      // Select JSON type
      await page.locator('[role="combobox"]').filter({ hasText: /string/i }).click();
      await page.getByRole('option', { name: /json/i }).click();

      // Placeholder should change
      await expect(page.locator('textarea#value')).toHaveAttribute('placeholder', /key.*value/i);
    });
  });

  test.describe('KV Error States', () => {
    test('should handle fetch error', async ({ page }) => {
      // A refusal the SDK does not retry: a 5xx read is retried with backoff
      // for about 9 s before the page sees it.
      const mockApi = await mockKVApi(page, {
        fetchError: { error: 'Listing keys is not allowed', status: 403 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      await expect(page.getByText(/error loading entries/i)).toBeVisible();
      await expect(page.getByText('Listing keys is not allowed').first()).toBeVisible();
      const lists = mockApi.getRequests().filter((r) => r.method === 'GET' && r.path === KV_PATH);
      expect(lists).toHaveLength(1);
    });

    test('should handle create error', async ({ page }) => {
      const mockApi = await mockKVApi(page, {
        initialEntries: [],
        putError: { error: 'Key already exists', status: 409 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      // Open dialog and submit
      await page.getByRole('button', { name: /add entry/i }).click();
      await page.fill('input#key', 'existing/key');
      await page.fill('textarea#value', 'value');
      await page.getByRole('button', { name: /save entry/i }).click();

      await expect(page.getByText('Error saving entry', { exact: true })).toBeVisible();
      await expect(page.getByText('Key already exists')).toBeVisible();
      await expect(page.getByText('Entry created', { exact: true })).toHaveCount(0);
      await expect(page.getByText(/saved successfully/i)).toHaveCount(0);
      expect(mockApi.getRequests().filter((r) => r.method === 'POST')).toHaveLength(1);
      expect(mockApi.getEntries()).toHaveLength(0);
    });

    test('should show a refused edit and keep the stored value', async ({ page }) => {
      const oldText = 'Grüße – 東京';
      const newText = 'Привет 🌍';
      const entries = [createMockKVEntry({ key: 'i18n/locked', value: utf8Base64(oldText) })];

      const mockApi = await mockKVApi(page, {
        initialEntries: entries,
        putError: { error: 'Version conflict', status: 409 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      await openRowActions(page, 'i18n/locked');
      await page.getByRole('menuitem', { name: /edit/i }).click();
      await page.fill('textarea#value', newText);
      await page.getByRole('button', { name: /save entry/i }).click();

      await expect(page.getByText('Error saving entry', { exact: true })).toBeVisible();
      await expect(page.getByText('Version conflict')).toBeVisible();
      await expect(page.getByText('Entry updated', { exact: true })).toHaveCount(0);
      await expect(page.getByText(/saved successfully/i)).toHaveCount(0);

      // The dialog stays open with the typed value, and the row is unchanged
      await expect(page.getByRole('heading', { name: /edit entry/i })).toBeVisible();
      await expect(page.locator('textarea#value')).toHaveValue(newText);
      await expect(page.getByRole('button', { name: /save entry/i })).toBeEnabled();

      const puts = mockApi.getRequests().filter((r) => r.method === 'POST');
      expect(puts).toHaveLength(1);
      expect(puts[0].body).toMatchObject({ key: 'i18n/locked', value: utf8Base64(newText) });
      expect(mockApi.getEntries()[0].value).toBe(utf8Base64(oldText));
    });

    test('should handle delete error', async ({ page }) => {
      const entries = [createMockKVEntry({ key: 'test/protected-key' })];

      const mockApi = await mockKVApi(page, {
        initialEntries: entries,
        deleteError: { error: 'Cannot delete protected key', status: 403 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/kv');

      page.on('dialog', (dialog) => dialog.accept());

      await openRowActions(page, 'test/protected-key');
      await page.getByRole('menuitem', { name: /delete/i }).click();

      await expect(page.getByText('Error deleting entry', { exact: true })).toBeVisible();
      await expect(page.getByText(/deleted successfully/i)).toHaveCount(0);
      await expect(page.getByText('test/protected-key')).toBeVisible();
      expect(mockApi.getRequests().filter((r) => r.method === 'DELETE')).toHaveLength(1);
      expect(mockApi.getEntries()).toHaveLength(1);
    });
  });
});

test.describe('Storage - Object Storage', () => {
  test.beforeEach(async ({ page }) => {
    await createTenantOwnerSession(page.context());
  });

  /** The chip of a bucket in the bucket list: the element around its delete button */
  const bucketChip = (page: Page, name: string) =>
    page.getByRole('button', { name: `Delete bucket ${name}`, exact: true }).locator('..');

  test.describe('Buckets', () => {
    test('should display buckets list', async ({ page }) => {
      const buckets = [
        createMockBucket({ name: 'production-assets' }),
        createMockBucket({ name: 'backup-data' }),
      ];

      await mockObjectStorageApi(page, { initialBuckets: buckets });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await expect(page.getByRole('heading', { name: 'Object Storage', exact: true })).toBeVisible();
      await expect(bucketChip(page, 'production-assets')).toContainText('production-assets');
      await expect(bucketChip(page, 'backup-data')).toContainText('backup-data');
    });

    test('should create new bucket', async ({ page }) => {
      const mockApi = await mockObjectStorageApi(page, { initialBuckets: [] });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await page.getByRole('button', { name: 'Create Bucket', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('input#bucketName').fill('my-new-bucket');
      await dialog.locator('input#region').fill('us-west-2');
      await dialog.getByRole('button', { name: 'Create Bucket', exact: true }).click();

      await expect(page.getByText('Bucket created', { exact: true })).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(bucketChip(page, 'my-new-bucket')).toBeVisible();
      expect(mockApi.getBuckets().map((b) => [b.name, b.region])).toEqual([['my-new-bucket', 'us-west-2']]);
    });

    test('should validate bucket name is required', async ({ page }) => {
      const mockApi = await mockObjectStorageApi(page, { initialBuckets: [] });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await page.getByRole('button', { name: 'Create Bucket', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Create Bucket', exact: true }).click();

      await expect(page.getByText('Bucket name is required', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(mockApi.getBuckets()).toHaveLength(0);
    });

    test('should delete bucket with confirmation', async ({ page }) => {
      const buckets = [createMockBucket({ name: 'delete-me-bucket' }), createMockBucket({ name: 'keep-me-bucket' })];

      const mockApi = await mockObjectStorageApi(page, { initialBuckets: buckets });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      const confirms: string[] = [];
      page.on('dialog', (dialog) => {
        confirms.push(dialog.message());
        void dialog.accept();
      });

      await page.getByRole('button', { name: 'Delete bucket delete-me-bucket', exact: true }).click();

      await expect(page.getByText('Bucket deleted', { exact: true })).toBeVisible();
      expect(confirms).toEqual(['Delete bucket "delete-me-bucket"? This action cannot be undone.']);
      expect(mockApi.getBuckets().map((b) => b.name)).toEqual(['keep-me-bucket']);
    });

    test('should select bucket to view objects', async ({ page }) => {
      const buckets = [
        createMockBucket({ name: 'bucket-1' }),
        createMockBucket({ name: 'bucket-2' }),
      ];
      const objects: Record<string, StoredObject[]> = {
        'bucket-1': [createMockObject('bucket-1', { key: 'first.txt' })],
        'bucket-2': [createMockObject('bucket-2', { key: 'second.txt' })],
      };

      await mockObjectStorageApi(page, { initialBuckets: buckets, initialObjects: objects });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      // The first bucket is selected on load
      await expect(page.getByText('Browse objects in "bucket-1"', { exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'first.txt', exact: true })).toBeVisible();

      await bucketChip(page, 'bucket-2').getByText('bucket-2', { exact: true }).click();

      await expect(page.getByText('Browse objects in "bucket-2"', { exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'second.txt', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'first.txt', exact: true })).toHaveCount(0);
    });
  });

  test.describe('Objects', () => {
    test('should display objects in selected bucket', async ({ page }) => {
      const buckets = [createMockBucket({ name: 'my-bucket' })];
      const objects: Record<string, StoredObject[]> = {
        'my-bucket': [
          createMockObject('my-bucket', { key: 'file1.txt' }),
          createMockObject('my-bucket', { key: 'folder/file2.pdf' }),
        ],
      };

      await mockObjectStorageApi(page, { initialBuckets: buckets, initialObjects: objects });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      // The only bucket is selected on load
      await expect(page.getByRole('cell', { name: 'file1.txt', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'folder/file2.pdf', exact: true })).toBeVisible();
    });

    test('should show empty state when bucket has no objects', async ({ page }) => {
      const buckets = [createMockBucket({ name: 'empty-bucket' })];

      await mockObjectStorageApi(page, { initialBuckets: buckets, initialObjects: { 'empty-bucket': [] } });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await expect(page.getByText('No objects found in this bucket', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Upload your first object', exact: true })).toBeVisible();
    });

    test('should open upload dialog', async ({ page }) => {
      const buckets = [createMockBucket({ name: 'upload-bucket' })];

      await mockObjectStorageApi(page, { initialBuckets: buckets });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await page.getByRole('button', { name: 'Upload Object', exact: true }).click();

      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Upload Object', exact: true })).toBeVisible();
    });

    test('should delete object with confirmation', async ({ page }) => {
      const buckets = [createMockBucket({ name: 'my-bucket' })];
      const objects: Record<string, StoredObject[]> = {
        'my-bucket': [
          createMockObject('my-bucket', { key: 'keep-me.txt' }),
          createMockObject('my-bucket', { key: 'delete-me.txt' }),
        ],
      };

      const mockApi = await mockObjectStorageApi(page, { initialBuckets: buckets, initialObjects: objects });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      const confirms: string[] = [];
      page.on('dialog', (dialog) => {
        confirms.push(dialog.message());
        void dialog.accept();
      });

      await openRowActions(page, 'delete-me.txt');
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();

      await expect(page.getByText('Object deleted', { exact: true })).toBeVisible();
      expect(confirms).toEqual(['Delete object "delete-me.txt"? This action cannot be undone.']);
      expect(mockApi.getObjects('my-bucket').map((o) => o.key)).toEqual(['keep-me.txt']);
    });

    test('should download object', async ({ page }) => {
      const buckets = [createMockBucket({ name: 'my-bucket' })];
      const objects: Record<string, StoredObject[]> = {
        'my-bucket': [createMockObject('my-bucket', { key: 'download-me.txt' })],
      };

      await mockObjectStorageApi(page, { initialBuckets: buckets, initialObjects: objects });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      const download = page.waitForEvent('download');
      await openRowActions(page, 'download-me.txt');
      await page.getByRole('menuitem', { name: 'Download', exact: true }).click();

      await expect(page.getByText('Download started', { exact: true })).toBeVisible();
      expect((await download).suggestedFilename()).toBe('download-me.txt');
    });
  });

  test.describe('Object Storage Error States', () => {
    test('should handle list buckets error', async ({ page }) => {
      // A refusal the SDK does not retry: a 5xx read is retried with backoff
      // for about 9 s before the page sees it.
      await mockObjectStorageApi(page, {
        listBucketsError: { error: 'Listing buckets is not allowed', status: 403 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await expect(page.getByText('Error loading buckets', { exact: true })).toBeVisible();
      await expect(page.getByText('Listing buckets is not allowed').first()).toBeVisible();
    });

    test('should handle create bucket error', async ({ page }) => {
      const mockApi = await mockObjectStorageApi(page, {
        initialBuckets: [],
        createBucketError: { error: 'Bucket name already exists', status: 409 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/objects');

      await page.getByRole('button', { name: 'Create Bucket', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('input#bucketName').fill('existing-bucket');
      await dialog.getByRole('button', { name: 'Create Bucket', exact: true }).click();

      await expect(page.getByText('Error creating bucket', { exact: true })).toBeVisible();
      await expect(page.getByText('Bucket name already exists', { exact: true })).toBeVisible();
      await expect(page.getByText('Bucket created', { exact: true })).toHaveCount(0);
      await expect(dialog).toBeVisible();
      expect(mockApi.getBuckets()).toHaveLength(0);
    });
  });
});

test.describe('Storage - Vector Database', () => {
  test.beforeEach(async ({ page }) => {
    await createTenantOwnerSession(page.context());
  });

  test.describe('Collections', () => {
    test('should display collections list', async ({ page }) => {
      const namespaces = [
        createMockVectorNamespace({ name: 'documents', dimension: 768, metric: 'COSINE' }),
        createMockVectorNamespace({ name: 'images', dimension: 512, metric: 'EUCLIDEAN' }),
      ];

      await mockVectorApi(page, { initialNamespaces: namespaces });
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await expect(page.getByRole('heading', { name: 'Vector Database', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'documents', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'images', exact: true })).toBeVisible();
    });

    test('should display empty state when no collections', async ({ page }) => {
      await mockVectorApi(page, { initialNamespaces: [] });
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await expect(page.getByText('No collections found', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Create your first collection', exact: true })).toBeVisible();
    });

    test('should create new collection', async ({ page }) => {
      const mockApi = await mockVectorApi(page, { initialNamespaces: [] });
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await page.getByRole('button', { name: 'Create Collection', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('input#name').fill('my-embeddings');

      await dialog.getByRole('combobox').filter({ hasText: '384 (MiniLM)' }).click();
      await page.getByRole('option', { name: '768 (BERT)', exact: true }).click();
      await dialog.getByRole('combobox').filter({ hasText: 'Cosine' }).click();
      await page.getByRole('option', { name: 'Euclidean', exact: true }).click();

      await dialog.getByRole('button', { name: 'Create Collection', exact: true }).click();

      await expect(page.getByText('Collection created', { exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'my-embeddings', exact: true })).toBeVisible();
      expect(mockApi.getNamespaces().map((ns) => [ns.name, ns.dimension, ns.metric])).toEqual([
        ['my-embeddings', 768, 'EUCLIDEAN'],
      ]);
    });

    test('should validate collection name is required', async ({ page }) => {
      const mockApi = await mockVectorApi(page, { initialNamespaces: [] });
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await page.getByRole('button', { name: 'Create Collection', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Create Collection', exact: true }).click();

      await expect(page.getByText('Collection name is required', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(mockApi.getNamespaces()).toHaveLength(0);
    });

    test('should hold search and delete of a collection off while the server does not offer them', async ({ page }) => {
      // docs/SPEC.md: vector search and collection delete stay disabled until
      // the server offers them.
      const namespaces = [createMockVectorNamespace({ name: 'delete-me' })];

      const mockApi = await mockVectorApi(page, { initialNamespaces: namespaces });
      await offerReleasedServer(page);
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await openRowActions(page, 'delete-me');
      for (const name of ['Search Vectors', 'Delete']) {
        const item = page.getByRole('menuitem', { name, exact: true });
        await expect(item).toHaveAttribute('aria-disabled', 'true');
        await expect(item).toHaveAttribute('title', NOT_OFFERED);
      }
      expect(mockApi.getNamespaces().map((ns) => ns.name)).toEqual(['delete-me']);
    });
  });

  test.describe('Vector Search', () => {
    test('should hold the search dialog off while the server does not offer search', async ({ page }) => {
      const namespaces = [createMockVectorNamespace({ name: 'searchable' })];

      await mockVectorApi(page, { initialNamespaces: namespaces });
      await offerReleasedServer(page);
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await expect(page.getByRole('cell', { name: 'searchable', exact: true })).toBeVisible();
      const search = page.getByRole('button', { name: 'Search Vectors', exact: true });
      await expect(search).toBeDisabled();
      await expect(search).toHaveAttribute('title', NOT_OFFERED);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  });

  test.describe('Vector Database Error States', () => {
    test('should handle fetch error', async ({ page }) => {
      // A refusal the SDK does not retry: a 5xx read is retried with backoff
      // for about 9 s before the page sees it.
      await mockVectorApi(page, {
        fetchError: { error: 'Listing collections is not allowed', status: 403 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await expect(page.getByText('Error loading collections', { exact: true })).toBeVisible();
      await expect(page.getByText('Listing collections is not allowed').first()).toBeVisible();
    });

    test('should handle create error', async ({ page }) => {
      const mockApi = await mockVectorApi(page, {
        initialNamespaces: [],
        createError: { error: 'Collection already exists', status: 409 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/vector');

      await page.getByRole('button', { name: 'Create Collection', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('input#name').fill('existing-collection');
      await dialog.getByRole('button', { name: 'Create Collection', exact: true }).click();

      await expect(page.getByText('Error creating collection', { exact: true })).toBeVisible();
      await expect(page.getByText('Collection already exists', { exact: true })).toBeVisible();
      await expect(page.getByText('Collection created', { exact: true })).toHaveCount(0);
      await expect(dialog).toBeVisible();
      expect(mockApi.getNamespaces()).toHaveLength(0);
    });
  });
});

test.describe('Storage - Time Series', () => {
  test.beforeEach(async ({ page }) => {
    await createTenantOwnerSession(page.context());
  });

  test('should show that time series are not enabled while the server does not offer them', async ({ page }) => {
    // docs/SPEC.md: time series stay disabled until the server offers them.
    await mockTimeSeriesApi(page);
    await offerReleasedServer(page);
    await mockTenantApi(page);

    await page.goto('/storage/timeseries');

    const notEnabled = page.getByTestId('timeseries-not-enabled');
    await expect(notEnabled.getByText('Time series queries is not enabled on this server', { exact: true })).toBeVisible();
    await expect(notEnabled.getByText(NOT_OFFERED, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /query data/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /create metric/i })).toHaveCount(0);
  });
});

test.describe('Storage - Backup Management', () => {
  test.beforeEach(async ({ page }) => {
    await createTenantOwnerSession(page.context());
  });

  function backupRow(page: Page, name: string) {
    return page.getByRole('row').filter({ has: page.getByRole('button', { name: `Actions for ${name}`, exact: true }) });
  }

  test.describe('Backup List', () => {
    test('should display backups list', async ({ page }) => {
      const backups = [
        createMockBackup({ name: 'Daily Backup', type: 'FULL', state: 'COMPLETED' }),
        createMockBackup({ name: 'Weekly Backup', type: 'INCREMENTAL', state: 'COMPLETED' }),
      ];

      await mockBackupApi(page, { initialBackups: backups });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await expect(page.getByRole('heading', { name: /backup & restore/i })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'Daily Backup', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'Weekly Backup', exact: true })).toBeVisible();
    });

    test('should display empty state when no backups', async ({ page }) => {
      await mockBackupApi(page, { initialBackups: [] });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await expect(page.getByText('No backups found', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /create your first backup/i })).toBeVisible();
    });

    test('should display backup status badges', async ({ page }) => {
      const backups = [
        createMockBackup({ name: 'Nightly', state: 'COMPLETED' }),
        createMockBackup({ name: 'Hourly', state: 'IN_PROGRESS' }),
        createMockBackup({ name: 'Broken', state: 'FAILED' }),
      ];

      await mockBackupApi(page, { initialBackups: backups });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await expect(backupRow(page, 'Nightly').getByText('completed', { exact: true })).toBeVisible();
      await expect(backupRow(page, 'Hourly').getByText('running', { exact: true })).toBeVisible();
      await expect(backupRow(page, 'Broken').getByText('failed', { exact: true })).toBeVisible();
    });

    test('should display backup type badges', async ({ page }) => {
      const backups = [
        createMockBackup({ name: 'Monday', type: 'FULL' }),
        createMockBackup({ name: 'Tuesday', type: 'INCREMENTAL' }),
        createMockBackup({ name: 'Wednesday', type: 'DIFFERENTIAL' }),
      ];

      await mockBackupApi(page, { initialBackups: backups });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await expect(backupRow(page, 'Monday').getByText('full', { exact: true })).toBeVisible();
      await expect(backupRow(page, 'Tuesday').getByText('incremental', { exact: true })).toBeVisible();
      await expect(backupRow(page, 'Wednesday').getByText('differential', { exact: true })).toBeVisible();
    });

    test('should display statistics cards', async ({ page }) => {
      const backups = [
        createMockBackup({ state: 'COMPLETED' }),
        createMockBackup({ state: 'COMPLETED' }),
        createMockBackup({ state: 'FAILED' }),
        createMockBackup({ state: 'IN_PROGRESS' }),
      ];

      await mockBackupApi(page, { initialBackups: backups });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await expect(page.getByText('Total Backups', { exact: true })).toBeVisible();
      await expect(page.getByText('Completed', { exact: true })).toBeVisible();
      await expect(page.getByText('Failed', { exact: true })).toBeVisible();
      await expect(page.getByText('In Progress', { exact: true })).toBeVisible();
    });
  });

  test.describe('Create Backup', () => {
    test('should open create backup dialog', async ({ page }) => {
      await mockBackupApi(page, { initialBackups: [] });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await page.getByRole('button', { name: 'Create Backup', exact: true }).click();

      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('heading', { name: /create new backup/i })).toBeVisible();
    });

    test('should create new backup', async ({ page }) => {
      const mockApi = await mockBackupApi(page, { initialBackups: [] });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await page.getByRole('button', { name: 'Create Backup', exact: true }).click();
      const dialog = page.getByRole('dialog');

      await dialog.locator('input#backupName').fill('My Test Backup');
      await dialog.locator('input#backupDescription').fill('Test backup description');

      await dialog.getByRole('combobox').filter({ hasText: 'Full' }).click();
      await page.getByRole('option', { name: 'Incremental', exact: true }).click();

      await dialog.getByRole('button', { name: /start backup/i }).click();

      await expect(page.getByText('Backup started', { exact: true })).toBeVisible();
      await expect(dialog).toBeHidden();

      const backups = mockApi.getBackups();
      expect(backups.map((b) => [b.name, b.type])).toEqual([['My Test Backup', 'INCREMENTAL']]);
    });

    test('should validate backup name is required', async ({ page }) => {
      const mockApi = await mockBackupApi(page, { initialBackups: [] });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await page.getByRole('button', { name: 'Create Backup', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: /start backup/i }).click();

      await expect(page.getByText('Backup name is required', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(mockApi.getBackups()).toHaveLength(0);
    });
  });

  test.describe('Restore and Delete Backup', () => {
    test('should hold restore and delete off while the server does not offer them', async ({ page }) => {
      // docs/SPEC.md: backup restore and delete stay disabled until the server offers them.
      const backups = [createMockBackup({ name: 'Restorable', state: 'COMPLETED' })];

      const mockApi = await mockBackupApi(page, { initialBackups: backups });
      await offerReleasedServer(page);
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await openRowActions(page, 'Restorable');

      const restoreItem = page.getByRole('menuitem', { name: 'Restore', exact: true });
      await expect(restoreItem).toHaveAttribute('aria-disabled', 'true');
      await expect(restoreItem).toHaveAttribute('title', NOT_OFFERED);
      const deleteItem = page.getByRole('menuitem', { name: 'Delete', exact: true });
      await expect(deleteItem).toHaveAttribute('aria-disabled', 'true');
      await expect(deleteItem).toHaveAttribute('title', NOT_OFFERED);

      expect(mockApi.getBackups()).toHaveLength(1);
    });

    test('should disable restore for non-completed backups', async ({ page }) => {
      const backups = [createMockBackup({ name: 'Still Running', state: 'IN_PROGRESS' })];

      await mockBackupApi(page, { initialBackups: backups });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await openRowActions(page, 'Still Running');

      const restoreItem = page.getByRole('menuitem', { name: 'Restore', exact: true });
      await expect(restoreItem).toHaveAttribute('aria-disabled', 'true');
    });
  });

  test.describe('Backup Error States', () => {
    test('should handle list error', async ({ page }) => {
      // 403: the SDK does not retry it, so the page reports it at once.
      await mockBackupApi(page, {
        listError: { error: 'Listing backups is not allowed', status: 403 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      const toast = page.getByRole('region', { name: 'Notifications' });
      await expect(toast.getByText('Error loading backups', { exact: true })).toBeVisible();
      await expect(toast.getByText('Listing backups is not allowed', { exact: true })).toBeVisible();
    });

    test('should handle create error', async ({ page }) => {
      const mockApi = await mockBackupApi(page, {
        initialBackups: [],
        createError: { error: 'Storage limit exceeded', status: 507 },
      });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await page.getByRole('button', { name: 'Create Backup', exact: true }).click();
      await page.getByRole('dialog').locator('input#backupName').fill('Test Backup');
      await page.getByRole('dialog').getByRole('button', { name: /start backup/i }).click();

      await expect(page.getByText('Error creating backup', { exact: true })).toBeVisible();
      await expect(page.getByText('Storage limit exceeded', { exact: true })).toBeVisible();
      await expect(page.getByText('Backup started', { exact: true })).toHaveCount(0);
      expect(mockApi.getBackups()).toHaveLength(0);
    });
  });

  test.describe('Backup Schedules Tab', () => {
    test('should display schedules tab', async ({ page }) => {
      await mockBackupApi(page, { initialBackups: [] });
      await mockTenantApi(page);

      await page.goto('/storage/backup');

      await page.getByRole('tab', { name: /schedules/i }).click();

      await expect(page.getByRole('heading', { name: 'Coming Soon' })).toBeVisible();
    });
  });
});

test.describe('Storage - Access Control', () => {
  test('should allow tenant members to view storage pages', async ({ page }) => {
    await createTenantMemberSession(page.context());

    await mockKVApi(page, { initialEntries: [] });
    await mockTenantApi(page);

    await page.goto('/storage/kv');

    await expect(page.getByRole('heading', { name: /key-value store/i })).toBeVisible();
  });

  test('should redirect unauthenticated users to login', async ({ page }) => {
    await page.goto('/storage/kv');

    await expect(page).toHaveURL(/\/auth\/webauthn/);
  });
});
