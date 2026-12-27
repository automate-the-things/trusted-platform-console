import { describe, expect, it } from "vitest";

import { type ComputeQuota, type Tenant, toUITenant } from "./tenant";

function tenant(extra: Partial<Tenant> = {}): Tenant {
  return {
    id: "t-1",
    name: "acme",
    display_name: "Acme",
    state: "active",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...extra,
  };
}

function quota(maxVMs: number): ComputeQuota {
  return { max_vms: maxVMs, max_containers: 1, max_vcpus: 4, max_memory_mb: 1024, max_disk_gb: 10 };
}

describe("toUITenant", () => {
  it("keeps the tenant fields", () => {
    const ui = toUITenant(tenant());
    expect(ui.id).toBe("t-1");
    expect(ui.display_name).toBe("Acme");
    expect(ui.state).toBe("active");
  });

  it("takes the plan from the plan label first", () => {
    expect(toUITenant(tenant({ labels: { plan: "pro" }, compute_quota: quota(50) })).plan).toBe("pro");
  });

  it("derives the plan from the VM quota when no label is set", () => {
    expect(toUITenant(tenant({ compute_quota: quota(11) })).plan).toBe("enterprise");
    expect(toUITenant(tenant({ compute_quota: quota(10) })).plan).toBe("pro");
    expect(toUITenant(tenant({ compute_quota: quota(6) })).plan).toBe("pro");
    expect(toUITenant(tenant({ compute_quota: quota(5) })).plan).toBe("free");
  });

  it("falls back to the free plan without labels or quota", () => {
    expect(toUITenant(tenant()).plan).toBe("free");
  });

  it("splits allowed domains and features and drops empty entries", () => {
    const ui = toUITenant(
      tenant({
        labels: { allowed_domains: "acme.test,,example.test" },
        annotations: { features: "vtpm,pxe," },
      }),
    );
    expect(ui.settings.allowedDomains).toEqual(["acme.test", "example.test"]);
    expect(ui.settings.features).toEqual(["vtpm", "pxe"]);
  });

  it("gives empty domain and feature lists when none are set", () => {
    const ui = toUITenant(tenant());
    expect(ui.settings.allowedDomains).toEqual([]);
    expect(ui.settings.features).toEqual([]);
  });
});
