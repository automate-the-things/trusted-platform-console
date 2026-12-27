import { describe, expect, it } from "vitest";

import { type AuthFactor, resolveVendorBadge, vendorFromAAGUID, vendorFromPIVCert } from "./auth-factors";

function factor(type: AuthFactor["type"], metadata: Record<string, string>): AuthFactor {
  return {
    id: "f-1",
    user_id: "u-1",
    type,
    label: "key",
    metadata,
    registered_at: "2026-01-01T00:00:00Z",
    last_used_at: null,
    revoked_at: null,
    created_by: "self",
  };
}

describe("vendorFromAAGUID", () => {
  it("names a known authenticator, in any letter case", () => {
    expect(vendorFromAAGUID("2fc0579f-8113-47ea-b116-bb5a8db9202a")).toEqual({
      name: "YubiKey 5 Series",
      aaguid: "2fc0579f-8113-47ea-b116-bb5a8db9202a",
    });
    expect(vendorFromAAGUID("2FC0579F-8113-47EA-B116-BB5A8DB9202A")?.name).toBe("YubiKey 5 Series");
  });

  it("gives nothing for an unknown authenticator", () => {
    expect(vendorFromAAGUID("00000000-0000-0000-0000-000000000000")).toBeNull();
  });
});

describe("vendorFromPIVCert", () => {
  it("recognises the card vendor from the subject", () => {
    expect(vendorFromPIVCert("CN=YubiKey PIV Attestation").name).toBe("YubiKey PIV");
    expect(vendorFromPIVCert("CN=Yubico PIV").name).toBe("YubiKey PIV");
    expect(vendorFromPIVCert("CN=Nitrokey").name).toBe("Nitrokey PIV");
    expect(vendorFromPIVCert("CN=GoldKey Card").name).toBe("GoldKey PIV");
  });

  it("shows an unknown subject as it is", () => {
    expect(vendorFromPIVCert("CN=Corp Smartcard", "123456789").name).toBe("CN=Corp Smartcard");
  });

  it("names the card by the end of its serial without a subject", () => {
    expect(vendorFromPIVCert("", "123456789").name).toBe("Card 456789");
  });

  it("falls back to PIV Card without subject or serial", () => {
    expect(vendorFromPIVCert("").name).toBe("PIV Card");
  });
});

describe("resolveVendorBadge", () => {
  it("names a FIDO2 key from its AAGUID", () => {
    expect(resolveVendorBadge(factor("fido2", { aaguid: "12ded745-4bed-47d4-abaa-e713f51d6393" })).name).toBe(
      "Nitrokey 3",
    );
  });

  it("uses the stored vendor for an unknown or missing AAGUID", () => {
    expect(resolveVendorBadge(factor("fido2", { aaguid: "unknown", vendor: "Acme Key" })).name).toBe("Acme Key");
    expect(resolveVendorBadge(factor("fido2", { vendor: "Acme Key" })).name).toBe("Acme Key");
    expect(resolveVendorBadge(factor("fido2", {})).name).toBe("FIDO2 Key");
  });

  it("names a PIV card from its certificate subject or serial", () => {
    expect(resolveVendorBadge(factor("piv", { cert_subject: "CN=YubiKey" })).name).toBe("YubiKey PIV");
    expect(resolveVendorBadge(factor("piv", { card_serial: "99887766" })).name).toBe("Card 887766");
  });

  it("names an mTLS factor by its issuer or as self-issued", () => {
    expect(resolveVendorBadge(factor("mtls", { issuer_cn: "Acme CA" })).name).toBe("Acme CA");
    expect(resolveVendorBadge(factor("mtls", {})).name).toBe("Self-issued (mTLS)");
  });
});
