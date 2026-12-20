// Renders the PNG icons in public/ from public/favicon.svg. Run it after the
// logo changes: PLAYWRIGHT_MODULE (and BOARD_BROWSER_PATH, for a browser
// Playwright did not download) work as they do for test/browser-check.mjs.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
    : "playwright"
);

const publicDir = new URL("../public/", import.meta.url);
const svg = await readFile(new URL("favicon.svg", publicDir), "utf8");
// The dark theme's --background in src/index.css.
const background = "#121314";

// Home-screen and install icons sit on a solid background: iOS fills
// transparency with black, and Android crops "maskable" icons to a circle
// whose diameter is 80% of the icon, so the logo stays inside that.
const icons = [
  { file: "favicon-32.png", size: 32, logo: 1, fill: null },
  { file: "apple-touch-icon.png", size: 180, logo: 0.7, fill: background },
  { file: "icon-192.png", size: 192, logo: 0.62, fill: background },
  { file: "icon-512.png", size: 512, logo: 0.62, fill: background },
];

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.BOARD_BROWSER_PATH || undefined,
});
try {
  for (const icon of icons) {
    const page = await browser.newPage({
      viewport: { width: icon.size, height: icon.size },
    });
    const logo = Math.round(icon.size * icon.logo);
    await page.setContent(
      `<body style="margin:0;display:grid;place-items:center;width:${icon.size}px;height:${icon.size}px;background:${icon.fill ?? "transparent"}">
        <div style="width:${logo}px;height:${logo}px">${svg.replace("<svg ", '<svg style="width:100%;height:100%" ')}</div>
      </body>`,
    );
    await page.screenshot({
      path: new URL(icon.file, publicDir).pathname.slice(1),
      omitBackground: icon.fill === null,
    });
    await page.close();
    console.log(`public/${icon.file} ${icon.size}x${icon.size}`);
  }
} finally {
  await browser.close();
}
