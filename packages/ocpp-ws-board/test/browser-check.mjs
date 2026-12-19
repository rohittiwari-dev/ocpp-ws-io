import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { startFixture } from "./fixture.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
    : "playwright"
);
const waitUntil = async (predicate) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Condition did not become true");
};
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
  // Later checks route commands across the cluster.
  await fixture.core.setAdapter(fixture.cluster);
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
        rows.map((row) =>
          [...row.cells].map((cell) => cell.textContent.trim()),
        ),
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
        items.map((item) => item.textContent.replace(/\s+/g, " ")),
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
  await page.goto(`${fixture.url}/integrations`);
  await page
    .getByRole("heading", { name: "Chargers through the proxy" })
    .waitFor();
  const bridgeRow = page.getByRole("row").filter({ hasText: "Bridge-16" });
  assert.match(
    (await bridgeRow.innerText()).replace(/\s+/g, " "),
    /Bridge-16 ocpp1\.6 to ocpp2\.1 \d+ 1 1 /,
    "charger, translation, translations, 1 error, 1 open transaction",
  );
  await page
    .getByRole("button", {
      name: "Show proxy details for Bridge-16",
      exact: true,
    })
    .click();
  const detail = page.locator(".proxy-session-detail");
  await detail.waitFor();
  const transactionRows = (
    await detail.locator("tbody tr").allInnerTexts()
  ).map((row) => row.replace(/\s+/g, " ").trim());
  assert.equal(transactionRows.length, 2);
  assert.match(
    transactionRows[0],
    /^[0-9a-f-]{36} \d+ 1 Updated /,
    "running transaction, newest first",
  );
  assert.match(
    transactionRows[1],
    /^[0-9a-f-]{36} \d+ 2 Ended /,
    "finished transaction",
  );
  await detail
    .getByText("No mapper for ocpp1.6:DataTransfer vendor Acme", {
      exact: true,
    })
    .waitFor();
  const proxyPanel = await page
    .getByRole("heading", { name: "Chargers through the proxy" })
    .boundingBox();
  await page.screenshot({
    path: new URL("proxy-sessions.png", directory).pathname.slice(1),
    clip: {
      x: 240,
      y: Math.max(0, proxyPanel.y - 24),
      width: 1200,
      height: 560,
    },
  });
  console.log("check", checks.length + 1);
  checks.push(
    "Proxy sessions: per charger 1.6 to 2.x transaction pairs, last seqNo, state and translation errors from real proxy traffic",
  );
  await page.goto(`${fixture.url}/commands`);
  const batchForm = page.locator("form.batch-composer");
  await batchForm
    .getByRole("button", { name: "Emergency message", exact: true })
    .click();
  const depotBox = batchForm
    .getByRole("list", { name: "Chargers to send to" })
    .getByRole("checkbox", { name: /Depot-21/ });
  assert.equal(await depotBox.isChecked(), true);
  assert.equal(
    await batchForm.getByRole("checkbox", { name: /^ocpp1\.6/ }).isChecked(),
    false,
    "1.6 has no display messages",
  );
  await batchForm
    .getByRole("checkbox", { name: /Safety Confirmation/ })
    .check();
  await batchForm
    .getByRole("button", { name: /^Send to \d+ chargers$/ })
    .click();
  const batchRow = page
    .getByRole("list", { name: "Batches" })
    .locator("li.batch-row")
    .filter({ hasText: "SetDisplayMessage" })
    .first();
  await batchRow.getByText("done", { exact: true }).waitFor();
  await batchRow.getByRole("button", { expanded: false }).click();
  const depotResult = page
    .locator("li.batch-detail tr")
    .filter({ hasText: "Depot-21" });
  assert.match(
    (await depotResult.innerText()).replace(/\s+/g, " "),
    /Depot-21 edge-2 succeeded .*Accepted/,
  );
  assert.deepEqual(fixture.displays[0]?.message.priority, "AlwaysFront");
  assert.equal(fixture.displays[0].message.id, 9001);
  await page.screenshot({
    path: new URL("commands-batch.png", directory).pathname.slice(1),
    fullPage: true,
  });
  console.log("check", checks.length + 1);
  checks.push(
    "Batch: the emergency preset picks 2.0.1 and 2.1 chargers, the batch reaches Depot-21 on edge-2 through its node, and the display got an AlwaysFront message",
  );
  await page.goto(`${fixture.url}/settings`);
  const shared = page.locator("form.shared-settings");
  await shared.getByLabel("Workspace name").fill("North depots");
  await shared.getByLabel("Default command timeout").selectOption("60000");
  await shared.getByRole("radio", { name: "UTC" }).check();
  await shared.getByRole("button", { name: "Save for everyone" }).click();
  await page.getByText("Saved for everyone", { exact: true }).waitFor();
  await page
    .locator(".rail-header .brand-text")
    .getByText("North depots")
    .waitFor();
  await page.goto(`${fixture.url}/connections`);
  await page
    .getByRole("button", { name: "Pin Riverside-02 for everyone", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Unpin Riverside-02 for everyone",
      exact: true,
    })
    .waitFor();
  await page.goto(`${fixture.url}/connections?view=pinned`);
  await page.getByRole("heading", { name: "Pinned for everyone" }).waitFor();
  assert.deepEqual(
    await page.locator("tbody tr .station-cell strong").allInnerTexts(),
    ["Riverside-02"],
  );
  await page.goto(`${fixture.url}/commands`);
  await page.locator(".timeout-pill-btn.active").getByText("60s").waitFor();
  assert.match(
    await page
      .getByRole("list", { name: "Batches" })
      .locator("li.batch-row")
      .first()
      .innerText(),
    /UTC/,
    "a page rendered right after loading uses the workspace time zone",
  );
  assert.match(
    await page.locator("tbody tr").first().innerText(),
    /UTC/,
    "times show in UTC",
  );
  const sharedViewer = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  sharedViewer.on("pageerror", (error) => errors.push(error.message));
  await sharedViewer.goto(`${fixture.url}/settings`);
  await sharedViewer.getByLabel("Username", { exact: true }).fill("viewer");
  await sharedViewer.getByLabel("Password", { exact: true }).fill("viewer");
  await sharedViewer
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await sharedViewer
    .getByRole("link", { name: "Inspect Harbor-01", exact: true })
    .waitFor();
  await sharedViewer.goto(`${fixture.url}/settings`);
  await sharedViewer
    .getByRole("heading", { name: "Shared settings" })
    .waitFor();
  const viewerName = sharedViewer
    .locator("form.shared-settings")
    .getByLabel("Workspace name");
  assert.equal(await viewerName.inputValue(), "North depots");
  assert.equal(await viewerName.isDisabled(), true);
  await sharedViewer.close();
  await page.screenshot({
    path: new URL("commands-utc.png", directory).pathname.slice(1),
    fullPage: true,
  });
  const reset = await page.request.put(`${fixture.url}/api/workspace`, {
    data: {
      name: "OCPP WS IO",
      commandTimeoutMs: 30000,
      timeZone: "local",
      pinnedChargers: [],
    },
  });
  assert.equal(reset.status(), 200);
  console.log("check", checks.length + 1);
  checks.push(
    "Shared settings: an operator saves the name, timeout, UTC and a pinned charger for everyone; the sidebar, Chargers, Command Center and a viewer see them; viewers cannot edit",
  );
  await page.goto(`${fixture.url}/commands`);
  const replay = page.getByRole("list", { name: "Queued commands" });
  await replay.waitFor();
  assert.deepEqual(
    await replay.locator(".replay-charger-head a").allInnerTexts(),
    ["Riverside-02", "Meridian-07"],
  );
  const riverside = page.getByRole("table", {
    name: "Commands waiting for Riverside-02",
  });
  assert.deepEqual(
    await riverside.locator("tbody td:first-child").allInnerTexts(),
    ["UnlockConnector", "TriggerMessage"],
  );
  assert.match(
    await riverside.locator("tbody tr").first().innerText(),
    /"connectorId":1/,
  );
  await page
    .getByRole("button", {
      name: "Discard UnlockConnector for Riverside-02",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Discard UnlockConnector", exact: true })
    .click();
  await page.waitForFunction(
    () =>
      [
        ...document.querySelectorAll(
          'table[aria-label="Commands waiting for Riverside-02"] tbody td:first-child',
        ),
      ]
        .map((cell) => cell.textContent)
        .join() === "TriggerMessage",
  );
  await page
    .getByRole("heading", { name: "Waiting to replay" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: new URL("commands-replay.png", directory).pathname.slice(1),
    fullPage: true,
  });
  console.log("check", checks.length + 1);
  checks.push(
    "Replay queue: the Command Center lists the commands queued for offline chargers, newest outage first, and an operator discards one after confirming",
  );
  await page.goto(`${fixture.url}/connections`);
  await page.getByRole("columnheader", { name: "Node", exact: true }).waitFor();
  await page.getByLabel("Search chargers or IP address...").fill("Depot-21");
  const depotRow = page.locator("tbody tr").filter({ hasText: "Depot-21" });
  assert.match(
    (await depotRow.innerText()).replace(/\s+/g, " "),
    /Depot-21 .*Online ocpp2\.0\.1 edge-2 /,
    "a charger on another node is listed online with its node",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Disconnect Depot-21", exact: true })
      .count(),
    1,
    "a charger on another node has Disconnect",
  );
  await page.getByLabel("Search chargers or IP address...").fill("Harbor-01");
  assert.match(
    await page.locator("tbody tr").filter({ hasText: "Harbor-01" }).innerText(),
    /core-1/,
  );
  await page.goto(`${fixture.url}/connection/view/Depot-21`);
  assert.match(
    await page.getByRole("note").innerText(),
    /Connected to node edge-2\. Its messages and meters come from that node's board\./,
  );
  await page.getByRole("tab", { name: /Message Traffic/ }).click();
  await page
    .locator(".page-content")
    .getByText("SetDisplayMessage", { exact: true })
    .first()
    .waitFor();
  await page.goto(`${fixture.url}/connection/view/Depot-21?tab=meters`);
  await page
    .getByText(/No meter data yet\. The board of node edge-2 fills this tab/)
    .waitFor();
  await page.goto(`${fixture.url}/connection/view/Depot-21`);
  await page.getByRole("note").waitFor();
  await page.screenshot({
    path: new URL("cluster-charger.png", directory).pathname.slice(1),
    clip: { x: 240, y: 0, width: 1200, height: 360 },
  });
  await page.goto(`${fixture.url}/commands?identity=Depot-21`);
  await page.getByRole("heading", { name: "Command center" }).waitFor();
  await page
    .getByText("I reviewed the target charger and parameters.", {
      exact: false,
    })
    .check();
  await page.getByRole("button", { name: "Send command", exact: true }).click();
  await waitUntil(async () => {
    const [latest] = await (
      await page.request.get(`${fixture.url}/api/commands`)
    ).json();
    return latest?.identity === "Depot-21" && latest.status !== "pending";
  });
  const [crossNode] = await (
    await page.request.get(`${fixture.url}/api/commands`)
  ).json();
  assert.equal(crossNode.status, "succeeded", crossNode.error);
  assert.deepEqual(crossNode.result, { status: "Accepted" });
  await page.goto(`${fixture.url}/settings`);
  await page.getByText("Cluster node", { exact: true }).waitFor();
  const clusterCard = page
    .locator(".workspace-env-card")
    .filter({ hasText: "Cluster node" });
  assert.match(
    (await clusterCard.innerText()).replace(/\s+/g, " "),
    /core-1 Hears from edge-2 \(1 charger\)/,
  );
  await page.goto(`${fixture.url}/connections`);
  await page.locator("tbody tr").filter({ hasText: "Depot-21" }).waitFor();
  await page.screenshot({
    path: new URL("cluster-chargers.png", directory).pathname.slice(1),
    clip: { x: 240, y: 0, width: 1200, height: 520 },
  });
  await waitUntil(async () => {
    const graph = await (
      await page.request.get(`${fixture.url}/api/cluster`)
    ).json();
    const edgeNode = graph.nodes.find((entry) => entry.node === "edge-2");
    const depotEntry = edgeNode?.chargers.find(
      (entry) => entry.identity === "Depot-21",
    );
    return (depotEntry?.activity.recentMessages ?? 0) >= 1;
  });
  await page.goto(`${fixture.url}/cluster`);
  await page
    .getByRole("heading", { name: "Cluster graph", exact: true })
    .waitFor();
  await page.locator('[data-cluster-node="core-1"]').waitFor();
  await page.locator('[data-cluster-node="edge-2"]').waitFor();
  await page.locator('[data-cluster-charger="Harbor-01"]').waitFor();
  await page.locator('[data-cluster-charger="Depot-21"]').waitFor();
  await page.locator('[data-roster-edge="core-1->edge-2"]').waitFor();
  await page.locator('svg[data-motion="reduced"]').waitFor();
  assert.equal(
    await page
      .locator('[data-charger-edge="Harbor-01"] .cluster-beam')
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
    "reduced motion renders static lines",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator('svg[data-motion="animated"]').waitFor();
  assert.equal(
    await page
      .locator('[data-charger-edge="Harbor-01"] .cluster-beam')
      .evaluate((el) => getComputedStyle(el).animationName),
    "cluster-beam-flow",
    "animated beams run when motion is allowed",
  );
  assert.equal(
    await page
      .locator('[data-roster-edge="core-1->edge-2"] .cluster-beam')
      .evaluate((el) => getComputedStyle(el).animationName),
    "cluster-beam-flow",
    "roster channel animates between boards",
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    "cluster graph fits viewport width",
  );
  await page.screenshot({
    path: new URL("cluster-graph.png", directory).pathname.slice(1),
    fullPage: true,
  });
  await page.locator('[data-cluster-node="edge-2"]').click();
  assert.equal(
    await page.locator('[data-cluster-charger="Harbor-01"]').count(),
    0,
    "clicking a node focuses its chargers",
  );
  await page.getByRole("button", { name: /^All nodes/ }).click();
  await page.locator('[data-cluster-charger="Harbor-01"]').waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  console.log("check", checks.length + 1);
  checks.push(
    "Cluster graph: draws every node, its chargers, charger-node traffic and roster links; animates beams and renders static lines under reduced motion",
  );
  await page.goto(`${fixture.url}/connections`);
  await page.locator("tbody tr").filter({ hasText: "Depot-21" }).waitFor();
  const depotClosed = new Promise((resolve) =>
    fixture.depot.once("close", resolve),
  );
  await page
    .getByRole("button", { name: "Disconnect Depot-21", exact: true })
    .click();
  await page
    .getByText("Charger Depot-21 disconnected successfully.", { exact: true })
    .waitFor();
  assert.deepEqual(await depotClosed, {
    code: 1000,
    reason: "Board operator disconnect",
  });
  await waitUntil(
    async () =>
      (await page
        .locator("tbody tr")
        .filter({ hasText: "Depot-21" })
        .count()) === 0,
  );
  console.log("check", checks.length + 1);
  checks.push(
    "Cluster: a charger on another node is listed with its node, shows the node note, its messages and meters from that node's board, takes a command and a Disconnect from this board, and Settings names the nodes",
  );
  await page.goto(`${fixture.url}/overview`);
  const overviewCommand = page.getByTitle("Send command to charger").first();
  assert.match(
    (await overviewCommand.getAttribute("href")) ?? "",
    /\/commands\?identity=/,
    "the overview's Command link names the charger the Command Center reads",
  );
  const viewer = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  viewer.on("pageerror", (error) => errors.push(error.message));
  await viewer.goto(`${fixture.url}/connections`);
  await viewer.getByLabel("Username", { exact: true }).fill("viewer");
  await viewer.getByLabel("Password", { exact: true }).fill("viewer");
  await viewer.getByRole("button", { name: "Sign in", exact: true }).click();
  await viewer
    .getByRole("link", { name: "Inspect Harbor-01", exact: true })
    .waitFor();
  const absent = async (locator, what) =>
    assert.equal(await locator.count(), 0, `a viewer sees no ${what}`);
  await absent(
    viewer.getByRole("link", { name: "Send command", exact: true }),
    "Send command button",
  );
  await absent(
    viewer.getByLabel("Send command to Harbor-01", { exact: true }),
    "row command link",
  );
  await absent(
    viewer.getByLabel("Disconnect Harbor-01", { exact: true }),
    "row disconnect button",
  );
  await viewer
    .getByLabel("More actions for Harbor-01", { exact: true })
    .click();
  await viewer.getByRole("menuitem", { name: "Live messages" }).waitFor();
  await absent(
    viewer.getByRole("menuitem", {
      name: /Send command|Disconnect charger|Remove charger records/,
    }),
    "operator menu items",
  );
  await viewer.keyboard.press("Escape");

  await viewer.goto(`${fixture.url}/connection/view/Harbor-01?tab=commands`);
  await viewer.getByRole("tab", { name: "Overview & Specs" }).waitFor();
  assert.equal(
    await viewer
      .getByRole("tab", { name: "Overview & Specs" })
      .getAttribute("aria-selected"),
    "true",
    "the Quick Commands tab falls back to the overview for a viewer",
  );
  await absent(
    viewer.getByRole("tab", { name: "Quick Commands" }),
    "Quick Commands tab",
  );
  await absent(
    viewer.getByRole("link", { name: "Command center" }),
    "Command center link",
  );
  await absent(
    viewer.getByRole("button", { name: "Disconnect active socket" }),
    "disconnect control",
  );
  await viewer.getByLabel("Charger actions menu", { exact: true }).click();
  await viewer
    .getByRole("menuitem", { name: "Open live message traffic" })
    .waitFor();
  await absent(
    viewer.getByRole("menuitem", {
      name: /quick command|Disconnect charger|Remove charger records/,
    }),
    "operator menu items",
  );
  await viewer.keyboard.press("Escape");
  const refused = await viewer.evaluate(async (base) => {
    const response = await fetch(
      `${base}/api/connections/Harbor-01/disconnect`,
      { method: "POST" },
    );
    return { status: response.status, body: await response.json() };
  }, new URL(fixture.url).pathname);
  assert.deepEqual(refused, {
    status: 403,
    body: {
      error: "Viewers can only read. Sign in as an operator to do this.",
    },
  });

  await viewer.goto(`${fixture.url}/commands`);
  await viewer
    .getByText("You are signed in as a viewer.", { exact: false })
    .waitFor();
  await viewer.getByRole("heading", { name: "Command history" }).waitFor();
  await absent(
    viewer.getByText("Command Composer", { exact: true }),
    "command composer",
  );
  await viewer.getByRole("cell", { name: "TriggerMessage" }).first().waitFor();
  await absent(
    viewer.getByRole("button", { name: "Load into composer" }),
    "Load into composer",
  );
  await viewer
    .getByRole("table", { name: "Commands waiting for Riverside-02" })
    .waitFor();
  await absent(
    viewer.getByRole("button", {
      name: "Discard TriggerMessage for Riverside-02",
    }),
    "Discard button on the replay queue",
  );
  await viewer.screenshot({
    path: new URL("viewer-commands.png", directory).pathname.slice(1),
    fullPage: true,
  });
  await viewer.goto(`${fixture.url}/settings`);
  await viewer
    .getByText("Viewer session, read only", { exact: true })
    .waitFor();
  await viewer
    .getByText("Viewer: reads pages and exports, changes nothing", {
      exact: true,
    })
    .waitFor();
  await viewer.close();
  console.log("check", checks.length + 1);
  checks.push(
    "Viewer role: no command, disconnect or remove controls anywhere, read-only Command Center, 403 from the API; operator overview link names the charger",
  );
  await fixture.client.close();
  await waitUntil(async () =>
    (
      await (await page.request.get(`${fixture.url}/api/alerts`)).json()
    ).open.some((alert) => alert.subject === "Harbor-01"),
  );
  await page.goto(`${fixture.url}/alerts`);
  await page.getByRole("heading", { name: "Alerts", exact: true }).waitFor();
  await page
    .locator("tbody tr")
    .filter({ hasText: "Harbor-01" })
    .first()
    .waitFor();
  assert.match(
    (
      await page
        .locator("tbody tr")
        .filter({ hasText: "Harbor-01" })
        .first()
        .innerText()
    ).replace(/\s+/g, " "),
    /Charger offline Harbor-01 .* 1 s /,
  );
  await page
    .getByRole("link", { name: /^Alerts/ })
    .getByText("1")
    .waitFor();
  await page
    .getByRole("button", { name: "Send test webhook", exact: true })
    .click();
  await page
    .getByRole("list", { name: "Webhook test results" })
    .getByText("answered 204", { exact: false })
    .waitFor();
  const fired = fixture.hook.received.find(
    (entry) => entry.payload.type === "alert.fired",
  );
  assert.equal(fired?.payload.alert.subject, "Harbor-01");
  assert.equal(fired.payload.node, "core-1");
  assert.match(fired.headers["x-board-signature"], /^sha256=[0-9a-f]{64}$/);
  assert.ok(
    fixture.hook.received.some((entry) => entry.payload.type === "alert.test"),
  );
  await page.screenshot({
    path: new URL("alerts.png", directory).pathname.slice(1),
    fullPage: true,
  });
  console.log("check", checks.length + 1);
  checks.push(
    "Alerts: an offline charger is listed with its rule and threshold, the nav shows the count, a webhook got the signed alert, and the test webhook answers",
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
