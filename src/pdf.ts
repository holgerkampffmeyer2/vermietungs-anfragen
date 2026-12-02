import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire("/mnt/c/work/soundundlicht-stuttgart.de/package.json");

export async function renderPdf(htmlPath: string, pdfPath: string): Promise<Buffer> {
  const { chromium } = require("playwright") as {
    chromium: { launch(options: { headless: boolean }): Promise<{
      newPage(): Promise<{
        goto(url: string, options: { waitUntil: "load" }): Promise<void>;
        pdf(options: { path: string; format: string; printBackground: boolean; preferCSSPageSize: boolean }): Promise<Buffer>;
      }>;
      close(): Promise<void>;
    }> };
  };
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
    return await page.pdf({ path: pdfPath, format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

export function writeHtml(path: string, html: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, html, "utf8");
}

export function htmlAssetDir(htmlPath: string): string {
  return dirname(htmlPath);
}

export function copyAssets(assetsDir: string, outputDir: string): void {
  cpSync(assetsDir, join(outputDir, "assets"), { recursive: true, force: true });
}

export function readTemplate(path: string): string {
  return readFileSync(path, "utf8");
}
