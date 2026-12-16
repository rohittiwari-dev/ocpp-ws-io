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
