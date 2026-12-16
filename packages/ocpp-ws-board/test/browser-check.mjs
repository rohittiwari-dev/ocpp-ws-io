import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { startFixture } from "./fixture.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
    : "playwright"
);
const fixture = await startFixture();
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BOARD_BROWSER_PATH
    ? { executablePath: process.env.BOARD_BROWSER_PATH }
    : {}),
});
const directory = new URL("../.impeccable/review/", import.meta.url);
await mkdir(directory, { recursive: true });
const checks = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const missingAssets = new Set();
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (response.status() >= 400 && !path.includes("/api/"))
      missingAssets.add(`${response.status()} ${path}`);
  });
  await page.goto(`${fixture.url}/connections`);
  await page.getByLabel("Username", { exact: true }).fill("preview");
  await page.getByLabel("Password", { exact: true }).fill("preview");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: "All chargers", exact: true })
    .waitFor();
  await page
    .getByRole("link", { name: "Inspect Harbor-01", exact: true })
    .waitFor();
  await page.getByText("Live updates connected", { exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: new URL("desktop.png", directory).pathname.slice(1),
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  console.log("check", checks.length + 1);
  checks.push(
    "Authenticated desktop render at 1440px, prefixed assets/API/SSE, no document overflow",
  );
  await page
    .getByRole("button", { name: "Star Harbor-01", exact: true })
    .click();
  await page.getByRole("link", { name: "Starred", exact: true }).click();
  await page.getByRole("heading", { name: "Starred chargers" }).waitFor();
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.reload();
  await page
    .getByRole("button", { name: "Unstar Harbor-01", exact: true })
    .waitFor();
  console.log("check", checks.length + 1);
  checks.push("Favorite toggle, favorite view, and persistence across reload");
  await page.goto(`${fixture.url}/connections`);
  await page.getByRole("button", { name: "Next page" }).click();
  // 16 fixture stations at 6 per page: page 2 holds the next 6.
  assert.equal(await page.locator("tbody tr").count(), 6);
  await page.getByLabel("Search chargers or IP address...").fill("Harbor");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page
    .getByLabel("Search chargers or IP address...")
    .fill("nothing-matches");
  await page.getByRole("heading", { name: "No chargers match" }).waitFor();
  console.log("check", checks.length + 1);
  checks.push("Charger search, no-result state, pagination, and page reset");
  await page.goto(`${fixture.url}/commands?identity=Harbor-01`);
  await page.getByRole("heading", { name: "Command center" }).waitFor();
  await page
    .getByText("I reviewed the target charger and parameters.", {
      exact: false,
    })
    .check();
  await page.getByRole("button", { name: "Send command", exact: true }).click();
  await page.locator("pre").filter({ hasText: "Accepted" }).first().waitFor();
  assert.ok(await page.getByText("Succeeded", { exact: true }).count());
  await page.screenshot({
    path: new URL("commands.png", directory).pathname.slice(1),
    fullPage: true,
  });
  console.log("check", checks.length + 1);
  checks.push(
    "Real authenticated command from browser to core client; accepted response and audit history",
  );
  await page.getByLabel("Request payload", { exact: true }).fill("{invalid");
  await page.getByText("Invalid JSON", { exact: false }).first().waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Send command", exact: true })
      .isDisabled(),
    true,
    "Send stays disabled while the payload is not JSON",
  );
  console.log("check", checks.length + 1);
  checks.push("Malformed command JSON blocked before sending");
  for (const [route, heading] of [
    ["overview", "Network overview"],
    ["messages", "Message traffic"],
    ["telemetry", "Server telemetry & observability"],
    ["security", "Security events & audit"],
    ["diagnostics", "Diagnostics & system trace"],
    ["integrations", "Subsystems & integrations"],
    ["settings", "Workspace Preferences"],
  ]) {
    await page.goto(`${fixture.url}/${route}`);
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
      `${route} overflows`,
    );
  }
  console.log("check", checks.length + 1);
  checks.push(
    "All 8 workspace sections render without runtime errors or document overflow",
  );
  await page.goto(`${fixture.url}/integrations`);
  await page
    .locator(".top-breadcrumb")
    .getByText("Integrations", { exact: true })
    .waitFor();
  await page.getByText("Not reported", { exact: true }).waitFor();
  await fixture.core.setAdapter({
    publish: async () => {},
    subscribe: async () => {},
    unsubscribe: async () => {},
    disconnect: async () => {},
    metrics: async () => ({
      pendingMessages: 12,
      activeStreams: 2,
      streamDetails: { "ocpp:node:a": 12 },
      pollErrors: 3,
      lastPollError: "ECONNRESET",
      streamOverruns: 0,
    }),
  });
  await page.reload();
  await page.getByText("Degraded", { exact: true }).waitFor();
  await page
    .getByRole("alert")
    .filter({ hasText: "3 stream read failures" })
    .waitFor();
  await page.getByRole("alert").filter({ hasText: "ECONNRESET" }).waitFor();
  await page.goto(`${fixture.url}/settings`);
  await page.getByText("10,000 frames", { exact: true }).waitFor();
  await page.getByText("200 commands", { exact: true }).waitFor();
  await page.goto(`${fixture.url}/messages`);
  for (const [name, label] of [
    ["Message direction", "Both directions"],
    ["Message type", "All types"],
    ["OCPP protocol", "All protocols"],
    ["Latency filter", "Any latency"],
  ]) {
    assert.equal(
      (
        await page.getByRole("combobox", { name, exact: true }).innerText()
      ).trim(),
      label,
      `${name} shows its label, not the raw value`,
    );
  }
  console.log("check", checks.length + 1);
  checks.push(
    "Breadcrumb names secondary pages; adapter health shows Not reported, then Degraded with warnings; Workspace shows the store's real limits; filters show labels",
  );
  await page.goto(`${fixture.url}/messages`);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByText("Stream paused", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByLabel("Message direction", { exact: true }).click();
  await page.getByRole("option", { name: "Sent (OUT)", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("menuitem", { name: "CSV, for spreadsheets", exact: true })
    .click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^messages-.*\.csv$/);
  const csvLines = (await readFile(await download.path(), "utf8"))
    .replace(/^\uFEFF/, "")
    .trim()
    .split("\r\n");
  assert.ok(csvLines[0].startsWith("timestamp,identity,direction,type,action"));
  assert.ok(csvLines.length > 1, "the export holds rows");
  assert.ok(
    csvLines.slice(1).every((line) => line.split(",")[2] === "OUT"),
    "the export applies the page's direction filter",
  );
  console.log("check", checks.length + 1);
  checks.push("Message pause/resume and filtered CSV export");
  await page.goto(`${fixture.url}/messages`);
  await page
    .getByPlaceholder("Search action, charger, ID or payload content...")
    .fill("SetChargingProfile");
  await page
    .getByRole("button", {
      name: "Compare SetChargingProfile profile-0",
      exact: true,
    })
    .click();
  await page
    .getByText("Pick one more frame to compare", { exact: true })
    .waitFor();
  await page
    .getByRole("button", {
      name: "Compare SetChargingProfile profile-1",
      exact: true,
    })
    .click();
  await page.getByText("Comparing two frames", { exact: true }).waitFor();
  assert.deepEqual(
    await page
      .locator(".message-compare-table tbody tr")
      .evaluateAll((rows) =>
        rows.map((row) => [...row.cells].map((cell) => cell.innerText.trim())),
      ),
    [
      ["connectorId", "Changed", "1", "2"],
      [
        "csChargingProfiles.chargingSchedule.chargingSchedulePeriod[0].limit",
        "Changed",
        "16",
        "32",
      ],
      [
        "csChargingProfiles.chargingSchedule.chargingSchedulePeriod[1]",
        "Added",
        "",
        '{"startPeriod":3600,"limit":10}',
      ],
    ],
    "the diff lists the innermost changes, keys sorted, array items by position",
  );
  await page
    .locator("tr", { hasText: "profile-1" })
    .getByRole("button", { name: "Actions for SetChargingProfile" })
    .click();
  await page.getByRole("menuitem", { name: "Open in Command Center" }).click();
  await page.getByRole("heading", { name: "Command center" }).waitFor();
  assert.equal(
    await page.getByLabel("OCPP Action").inputValue(),
    "SetChargingProfile",
  );
  const prefilled = JSON.parse(
    await page.getByLabel("Request payload").inputValue(),
  );
  assert.equal(prefilled.connectorId, 2);
  assert.equal(
    prefilled.csChargingProfiles.chargingSchedule.chargingSchedulePeriod[0]
      .limit,
    32,
  );
  await page
    .getByText("Prefilled from the SetChargingProfile sent to Harbor-01", {
      exact: false,
    })
    .waitFor();
  assert.equal(
    await page
      .getByLabel("I reviewed the target charger and parameters.")
      .isChecked(),
    false,
    "a prefilled command still needs the review checkbox",
  );
  console.log("check", checks.length + 1);
  checks.push(
    "Compare two frames as a JSON diff; open a sent CALL in the Command Center, prefilled",
  );
  const schemaStatus = page.locator(".schema-status");
  await schemaStatus
    .getByText("Matches the ocpp1.6 schema for SetChargingProfile.", {
      exact: true,
    })
    .waitFor();
  const broken = structuredClone(prefilled);
  broken.connectorId = "two";
  delete broken.csChargingProfiles.stackLevel;
  await page
    .getByLabel("Request payload")
    .fill(JSON.stringify(broken, null, 2));
  await schemaStatus
    .getByText("2 problems against the ocpp1.6 schema", { exact: false })
    .waitFor();
  assert.deepEqual(
    await schemaStatus
      .locator("li")
      .evaluateAll((items) =>
        items.map((item) => item.innerText.replace(/\s+/g, " ")),
      ),
    [
      "connectorId must be integer",
      "csChargingProfiles.stackLevel must have required property 'stackLevel'",
    ],
    "each problem is listed at its field",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Send command", exact: true })
      .isDisabled(),
    true,
    "the review checkbox, not the schema, gates sending",
  );
  await page
    .getByRole("button", { name: "Required fields", exact: true })
    .click();
  await schemaStatus
    .getByText("Matches the ocpp1.6 schema for SetChargingProfile.", {
      exact: true,
    })
    .waitFor();
  const template = JSON.parse(
    await page.getByLabel("Request payload").inputValue(),
  );
  assert.deepEqual(Object.keys(template), [
    "connectorId",
    "csChargingProfiles",
  ]);
  assert.equal(
    template.csChargingProfiles.chargingSchedule.chargingSchedulePeriod.length,
    1,
  );
  console.log("check", checks.length + 1);
  checks.push(
    "Command Center checks the payload against the charger's OCA schema, field by field, and fills the required fields",
  );
  await page.goto(`${fixture.url}/connection/view/Harbor-01?tab=meters`);
  await page.getByRole("heading", { name: "Power, last 24 hours" }).waitFor();
  const tile = (name) => page.getByRole("article", { name, exact: true });
  assert.match(
    await tile("Connector 1").innerText(),
    /Charging[\s\S]*7\.2 kW[\s\S]*Transaction\s+1002/,
  );
  assert.match(
    await tile("Connector 2").innerText(),
    /Available[\s\S]*No reading in the last hour\.[\s\S]*Energy register\s+[\d.]+ kWh/,
    "an ended session's old power reading is not shown as current",
  );
  assert.match(
    await page.locator(".meters-station").innerText(),
    /Harbor Charging[\s\S]*HC-22 Duo[\s\S]*4\.2\.1/,
  );
  assert.deepEqual(await page.locator(".meters-legend li").allInnerTexts(), [
    "Connector 1",
    "Connector 2",
  ]);
  const heatCell = page
    .locator(".meters-heatmap-grid td:not(.is-empty)")
    .first();
  await heatCell.focus();
  assert.match(
    await page.locator(".meters-readout-line").innerText(),
    /^[\d.]+ kWh\s+Connector \d, .+ to .+$/,
    "a heatmap cell shows its value on keyboard focus",
  );
  const sessionsText = await page.locator(".meters-sessions tbody").innerText();
  assert.match(sessionsText, /1002\s+1\s+.+\s+Charging/);
  assert.match(
    sessionsText,
    /1001\s+2\s+.+180 min\s+[\d.]+ kWh\s+EVDisconnected/,
  );
  await page.getByText("Table view", { exact: true }).click();
  assert.ok((await page.locator(".meters-table-view tbody tr").count()) > 10);
  await page.setViewportSize({ width: 390, height: 900 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    "the Meters tab does not overflow a phone screen",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  console.log("check", checks.length + 1);
  checks.push(
    "Meters tab: connector power and status, power chart, energy heatmap and sessions from a charger's stored messages",
  );
  await page.goto(`${fixture.url}/connection/view/Harbor-01`);
  await page
    .getByRole("button", { name: "Charger actions menu", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Disconnect charger", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Disconnect charger Harbor-01?" })
    .waitFor();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(
    await page
      .getByRole("heading", { name: "Disconnect charger Harbor-01?" })
      .count(),
    0,
  );
  await page.getByRole("tab", { name: /Message Traffic/ }).click();
  const retainedPromise = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download all retained (CSV)", exact: true })
    .click();
  const retained = await retainedPromise;
  const retainedLines = (await readFile(await retained.path(), "utf8"))
    .replace(/^\uFEFF/, "")
    .trim()
    .split("\r\n")
    .slice(1);
  assert.ok(retainedLines.length > 0, "the charger has retained frames");
  assert.ok(
    retainedLines.every((line) => line.split(",")[1] === "Harbor-01"),
    "the server export holds only this charger's frames",
  );
  console.log("check", checks.length + 1);
  checks.push(
    "Station detail, cancelable destructive-action confirmation, and full retained CSV for one charger",
  );
  await page.goto(`${fixture.url}/connections`);
  await page.getByRole("switch", { name: "Dark mode" }).click();
  await page.screenshot({
    path: new URL("light.png", directory).pathname.slice(1),
    fullPage: true,
  });
  await page.getByRole("switch", { name: "Dark mode" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: new URL("mobile.png", directory).pathname.slice(1),
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Commands", exact: true }).click();
  await page.getByRole("heading", { name: "Command center" }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.screenshot({
    path: new URL("mobile-commands.png", directory).pathname.slice(1),
    fullPage: true,
  });
  console.log("check", checks.length + 1);
  checks.push(
    "Light theme, 390px station and command layouts, mobile navigation",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${fixture.url}/connections`);
  await page
    .getByRole("heading", { name: "All chargers", exact: true })
    .waitFor();
  assert.deepEqual([...missingAssets], [], "no board asset answers 4xx");
  const icons = await page.evaluate(async () => {
    const urls = [
      ...document.querySelectorAll(
        'link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]',
      ),
    ].map((link) => link.href);
    const manifest = urls.find((url) => url.endsWith(".webmanifest"));
    if (manifest) {
      const { icons } = await (await fetch(manifest)).json();
      for (const icon of icons) urls.push(new URL(icon.src, manifest).href);
    }
    return Promise.all(
      [...new Set(urls)].map(async (url) => ({
        path: new URL(url).pathname,
        status: (await fetch(url)).status,
      })),
    );
  });
  const logos = await page.evaluate(() =>
    [...document.querySelectorAll(".brand-logo")].map((logo) =>
      getComputedStyle(logo).backgroundImage.slice(0, 26),
    ),
  );
  assert.ok(logos.length > 0, "the sidebar shows the logo");
  assert.deepEqual(
    [...new Set(logos)],
    ['url("data:image/svg+xml,%3'],
    "the logo is bundled into the page, so no mount path can break it",
  );
  assert.deepEqual(
    icons.map((icon) => icon.path).sort(),
    [
      "/ops/board/apple-touch-icon.png",
      "/ops/board/favicon-32.png",
      "/ops/board/favicon.svg",
      "/ops/board/icon-192.png",
      "/ops/board/icon-512.png",
      "/ops/board/manifest.webmanifest",
    ],
    "every icon and the manifest load from under the mount path",
  );
  assert.deepEqual(
    icons.filter((icon) => icon.status !== 200),
    [],
    "every icon answers 200",
  );
  console.log("check", checks.length + 1);
  checks.push(
    "Favicon, app icons, manifest and logo load from under the mount path; no asset 404s",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    new URL("browser-results.json", directory),
    JSON.stringify(
      {
        passed: checks,
        pageErrors: errors,
        fixture:
          "Synthetic station records; real core RPC client and authenticated board HTTP adapter",
        timestamp: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ passed: checks, pageErrors: errors }, null, 2));
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser.close();
  await fixture.close();
}
