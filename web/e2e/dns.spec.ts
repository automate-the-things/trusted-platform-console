import { test, expect, type Page, type Request } from "@playwright/test";
import { createTenantOwnerSession } from "./fixtures/auth-setup";
import { mockTenantApi } from "./fixtures/api-mock";
import { mockDNSApi, wireZone, type DNSMockState } from "./fixtures/dns-api-mock";
import { openDetailPage, serveAllPlaceholderPages } from "./fixtures/static-export";

/**
 * The DNS pages against a mocked DNS service (fixtures/dns-api-mock.ts) that
 * answers in the SDK's wire shape. Each write asserts the method, path and
 * body of the request the page sent and what the page shows afterwards.
 */

const ZONE = "example.test";

/** Waits for the page's request `method` to exactly `path`. */
function sent(page: Page, method: string, path: string): Promise<Request> {
  return page.waitForRequest((r) => r.method() === method && new URL(r.url()).pathname === path);
}

/** Accepts the next window.confirm and returns its message. */
function acceptConfirm(page: Page): Promise<string> {
  return new Promise((resolve) => {
    page.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe("confirm");
      const message = dialog.message();
      await dialog.accept();
      resolve(message);
    });
  });
}

/** Opens the zone detail page of ZONE the way the static export serves it. */
async function openZone(page: Page): Promise<void> {
  await openDetailPage(page, "/networking/dns", ZONE);
  await expect(page.getByRole("heading", { level: 1, name: ZONE })).toBeVisible();
}

async function setup(page: Page, state: DNSMockState): Promise<DNSMockState> {
  await mockTenantApi(page);
  return mockDNSApi(page, state);
}

test.describe("DNS zone, records and DNSSEC", () => {
  test.beforeEach(async ({ page }) => {
    await createTenantOwnerSession(page.context());
  });

  test("GetZone shows the zone", async ({ page }) => {
    await setup(page, { zones: [wireZone(ZONE)], dnssec: {} });
    await serveAllPlaceholderPages(page);
    await page.goto("/networking/dns");

    await page.getByRole("button", { name: `Actions for ${ZONE}` }).click();
    const getZone = sent(page, "GET", `/api/v1/dns/zones/${ZONE}`);
    await page.getByRole("menuitem", { name: "View Records" }).click();
    await getZone;

    await expect(page).toHaveURL(new RegExp(`/networking/dns/${ZONE.replace(".", "\\.")}/?$`));
    await expect(page.getByRole("heading", { level: 1, name: ZONE })).toBeVisible();
    const field = (label: string) => page.getByText(label, { exact: true }).locator("..");
    await expect(field("Serial")).toContainText("2026122701");
    await expect(field("Refresh")).toContainText("7200s");
    await expect(field("Admin Email")).toContainText(`hostmaster.${ZONE}`);
    await expect(field("Total Records")).toContainText("2");
    await expect(field("Nameservers")).toContainText(`ns1.${ZONE}`);
  });

  // The DNS pages have no control that sends PUT /api/v1/dns/zones/{zone}:
  // neither the zone table nor the zone detail page offers an Edit zone or
  // zone settings form (TTL, description).
  test.fixme("UpdateZone saves zone settings", async () => {});

  test("ListRecords fills the records table", async ({ page }) => {
    await setup(page, {
      zones: [
        wireZone(ZONE, {
          aRecords: [{ name: "www", value: "192.0.2.10", ttl: 300 }],
          mxRecords: [{ name: "@", value: `mail.${ZONE}`, priority: 10, ttl: 600 }],
        }),
      ],
      dnssec: {},
    });

    const list = sent(page, "GET", `/api/v1/dns/zones/${ZONE}/records`);
    await openZone(page);
    await list;

    const card = page.getByTestId("dns-records-card");
    const rows = card.getByTestId("dns-record-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "www" })).toContainText("192.0.2.10");
    await expect(rows.filter({ hasText: "www" })).toContainText("300s");
    await expect(rows.filter({ hasText: `mail.${ZONE}` })).toContainText(`MX@10 mail.${ZONE}600s`);

    const filtered = page.waitForRequest(
      (r) =>
        r.method() === "GET" &&
        new URL(r.url()).pathname === `/api/v1/dns/zones/${ZONE}/records` &&
        new URL(r.url()).searchParams.get("type") === "RECORD_TYPE_MX",
    );
    await card.getByLabel("Record type").selectOption("MX");
    await filtered;
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(`mail.${ZONE}`);
  });

  test("AddRecord adds a record", async ({ page }) => {
    await setup(page, { zones: [wireZone(ZONE)], dnssec: {} });
    await openZone(page);

    await page.getByRole("button", { name: "Add Record" }).click();
    const dialog = page.getByRole("dialog", { name: "Add DNS Record" });
    await dialog.getByLabel("Name", { exact: true }).fill("www");
    await dialog.getByLabel("Value", { exact: true }).fill("192.0.2.10");
    await dialog.getByLabel("TTL (seconds)").fill("300");

    const add = sent(page, "POST", `/api/v1/dns/zones/${ZONE}/records`);
    await dialog.getByRole("button", { name: "Create" }).click();
    expect((await add).postDataJSON()).toEqual({
      record: { type: "RECORD_TYPE_A", a: { name: "www", value: "192.0.2.10", ttl: 300 } },
    });

    await expect(dialog).toBeHidden();
    const row = page.getByRole("table").getByRole("row").filter({ hasText: "192.0.2.10" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("www");
    await expect(row).toContainText("300s");
    await expect(page.getByTestId("dns-records-card").getByTestId("dns-record-row").filter({ hasText: "www" })).toContainText(
      "192.0.2.10",
    );
  });

  test("UpdateRecord edits a record", async ({ page }) => {
    await setup(page, {
      zones: [wireZone(ZONE, { aRecords: [{ name: "www", value: "192.0.2.10", ttl: 3600 }] })],
      dnssec: {},
    });
    await openZone(page);

    await page.getByRole("button", { name: "Actions for www" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit DNS Record" });
    await expect(dialog.getByLabel("Value", { exact: true })).toHaveValue("192.0.2.10");
    await dialog.getByLabel("Value", { exact: true }).fill("192.0.2.11");

    const update = sent(page, "PUT", `/api/v1/dns/zones/${ZONE}/records`);
    await dialog.getByRole("button", { name: "Update" }).click();
    expect((await update).postDataJSON()).toEqual({
      oldRecord: { type: "RECORD_TYPE_A", a: { name: "www", value: "192.0.2.10", ttl: 3600 } },
      newRecord: { type: "RECORD_TYPE_A", a: { name: "www", value: "192.0.2.11", ttl: 3600 } },
    });

    await expect(dialog).toBeHidden();
    const table = page.getByRole("table");
    await expect(table.getByRole("row").filter({ hasText: "www" })).toContainText("192.0.2.11");
    await expect(table.getByText("192.0.2.10")).toHaveCount(0);
  });

  test("DeleteRecord removes a record", async ({ page }) => {
    await setup(page, {
      zones: [wireZone(ZONE, { aRecords: [{ name: "www", value: "192.0.2.10", ttl: 3600 }] })],
      dnssec: {},
    });
    await openZone(page);
    const table = page.getByRole("table");
    await expect(table.getByRole("row").filter({ hasText: "192.0.2.10" })).toHaveCount(1);

    await page.getByRole("button", { name: "Actions for www" }).click();
    const confirm = acceptConfirm(page);
    const del = sent(page, "DELETE", `/api/v1/dns/zones/${ZONE}/records/A/www`);
    await page.getByRole("menuitem", { name: "Delete" }).click();
    expect(await confirm).toBe("Delete A record www?");
    await del;

    await expect(table.getByRole("row").filter({ hasText: "192.0.2.10" })).toHaveCount(0);
    await expect(page.getByTestId("dns-records-card").getByTestId("dns-record-row").filter({ hasText: "www" })).toHaveCount(0);
  });

  test("SignZone signs the zone", async ({ page }) => {
    await setup(page, { zones: [wireZone(ZONE)], dnssec: {} });
    await openZone(page);
    const card = page.getByTestId("dns-dnssec-card");
    await expect(card.getByText("State").locator("..")).toContainText("Unsigned");

    const confirm = acceptConfirm(page);
    const sign = sent(page, "POST", `/api/v1/dns/zones/${ZONE}/sign`);
    const reread = sent(page, "GET", `/api/v1/dns/zones/${ZONE}/dnssec`);
    await card.getByRole("button", { name: "Sign zone" }).click();
    expect(await confirm).toBe(`Sign zone ${ZONE}? This publishes DNSSEC keys and signatures.`);
    expect((await sign).postDataJSON()).toEqual({});
    await reread;

    await expect(card.getByText("State").locator("..")).toContainText("Signed");
    await expect(card.getByText("State").locator("..")).not.toContainText("Unsigned");
    await expect(card.getByText("Algorithm").locator("..")).toContainText("ECDSAP256SHA256");
  });

  test("GetDNSSECStatus shows the DNSSEC card", async ({ page }) => {
    await setup(page, {
      zones: [wireZone(ZONE)],
      dnssec: { [ZONE]: { enabled: true, zoneSigned: true, algorithm: "RSASHA256", keySize: "2048" } },
    });
    const status = sent(page, "GET", `/api/v1/dns/zones/${ZONE}/dnssec`);
    await openZone(page);
    await status;

    const card = page.getByTestId("dns-dnssec-card");
    await expect(card.getByText("State").locator("..")).toContainText("Signed");
    await expect(card.getByText("State").locator("..")).not.toContainText("Unsigned");
    await expect(card.getByText("Algorithm").locator("..")).toContainText("RSASHA256");
  });

  test("Resolve answers a query", async ({ page }) => {
    await setup(page, {
      zones: [
        wireZone(ZONE, {
          aRecords: [{ name: "@", value: "192.0.2.1", ttl: 300 }],
          mxRecords: [{ name: "@", value: `mail.${ZONE}`, priority: 10, ttl: 300 }],
        }),
      ],
      dnssec: {},
    });
    await page.goto("/networking/dns");

    const card = page.getByTestId("dns-resolve-card");
    await card.getByLabel("Name to resolve").fill(ZONE);
    await card.getByLabel("Query type").selectOption("MX");
    const resolve = sent(page, "GET", "/api/v1/dns/resolve");
    await card.getByRole("button", { name: "Resolve" }).click();
    const query = new URL((await resolve).url()).searchParams;
    expect(query.get("fqdn")).toBe(ZONE);
    expect(query.get("type")).toBe("RECORD_TYPE_MX");

    const answers = card.getByTestId("dns-resolve-answer");
    await expect(answers).toHaveCount(1);
    await expect(answers.first()).toContainText("MX");
    await expect(answers.first()).toContainText(`10 mail.${ZONE}`);
  });

  test("Register registers a name", async ({ page }) => {
    const state = await setup(page, { zones: [wireZone(ZONE)], dnssec: {} });
    await page.goto("/networking/dns");
    const zoneRow = page.getByRole("row").filter({ hasText: ZONE });
    await expect(zoneRow.getByRole("cell").nth(2)).toHaveText("2");

    const card = page.getByTestId("dns-register-card");
    await card.getByLabel("FQDN").fill(`host1.${ZONE}`);
    await card.getByLabel("IP address").fill("192.0.2.20");
    const register = sent(page, "POST", "/api/v1/dns/register");
    await card.getByRole("button", { name: "Register" }).click();
    expect((await register).postDataJSON()).toEqual({ fqdn: `host1.${ZONE}`, ip: "192.0.2.20" });

    await expect(page.getByText("Name registered").first()).toBeVisible();
    await expect(card.getByLabel("FQDN")).toHaveValue("");
    await expect(zoneRow.getByRole("cell").nth(2)).toHaveText("3");
    expect(state.zones[0].records?.aRecords).toEqual([{ name: "host1", value: "192.0.2.20", ttl: 3600 }]);
  });

  test("CreateZone adds a zone", async ({ page }) => {
    const state = await setup(page, { zones: [wireZone(ZONE)], dnssec: {} });
    await page.goto("/networking/dns");
    await expect(page.getByRole("row").filter({ hasText: ZONE })).toBeVisible();

    await page.getByRole("button", { name: "Add Zone" }).click();
    const dialog = page.getByRole("dialog", { name: "Add DNS Zone" });
    await dialog.getByLabel("Zone Name *").fill("new.test");
    await dialog.getByLabel("Default TTL (seconds)").fill("600");
    const create = sent(page, "POST", "/api/v1/dns/zones");
    await dialog.getByRole("button", { name: "Create" }).click();
    expect((await create).postDataJSON()).toEqual({ name: "new.test.", ttl: 600, internal: true });

    await expect(page.getByText("Zone created").first()).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("row").filter({ hasText: "new.test." })).toBeVisible();
    expect(state.zones.map((z) => z.name)).toEqual([ZONE, "new.test."]);
  });

  test("CreateZone shows the server's refusal", async ({ page }) => {
    const state = await setup(page, { zones: [wireZone(`${ZONE}.`)], dnssec: {} });
    await page.goto("/networking/dns");
    await expect(page.getByRole("row").filter({ hasText: ZONE })).toBeVisible();

    await page.getByRole("button", { name: "Add Zone" }).click();
    const dialog = page.getByRole("dialog", { name: "Add DNS Zone" });
    await dialog.getByLabel("Zone Name *").fill(ZONE);
    await dialog.getByLabel("Default TTL (seconds)").fill("600");
    const create = sent(page, "POST", "/api/v1/dns/zones");
    await dialog.getByRole("button", { name: "Create" }).click();
    expect((await create).postDataJSON()).toEqual({ name: `${ZONE}.`, ttl: 600, internal: true });

    await expect(page.getByText("Failed to create zone").first()).toBeVisible();
    await expect(page.getByText(`zone ${ZONE}. already exists`).first()).toBeVisible();
    await expect(page.getByText("Zone created")).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Zone Name *")).toHaveValue(ZONE);
    await expect(dialog.getByLabel("Default TTL (seconds)")).toHaveValue("600");
    expect(state.zones).toHaveLength(1);
  });
});
