'use client';

/**
 * Platform daemon services hook: ListServices, GetServiceStatus and the
 * StartService, StopService and RestartService actions (#2047).
 *
 * The hook lists and reads through the SDK PlatformService. The SDK
 * (v0.2.99-alpha) has no method for the three actions, so they go through the
 * mounted client's ApiClient, on the routes the card's gates name.
 */

import { useMemo } from 'react';
import { usePlatform, usePlatformClient } from 'trusted-platform-sdk';

export type ServiceAction = 'start' | 'stop' | 'restart';

/** One daemon service as the server reports it (snake_case JSON). */
export interface PlatformServiceInfo {
  name: string;
  status?: string;
  started_at?: string;
  uptime?: string;
  start_count?: number;
  stop_count?: number;
  last_error?: string;
}

export interface PlatformServiceList {
  services?: PlatformServiceInfo[];
  count?: number;
  timestamp?: number;
}

export interface ServiceActionResult {
  service?: string;
  action?: string;
  success?: boolean;
  message?: string;
}

export function usePlatformServices() {
  const platform = usePlatform();
  const client = usePlatformClient();
  return useMemo(
    () => ({
      listServices: () => platform.listServices(),
      getService: (name: string) => platform.getServiceStatus(name),
      act: (name: string, action: ServiceAction) =>
        client
          .getApiClient()
          .post<ServiceActionResult>(`/v1/platform/services/${encodeURIComponent(name)}/${action}`, {}),
    }),
    [platform, client]
  );
}
