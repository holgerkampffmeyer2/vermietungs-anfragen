import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config.js";
import type { Drive } from "../src/google/drive.js";
import { ensureDateFolder } from "../src/google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally, resolveDriveRoot } from "../src/google/folder.js";

vi.mock("../src/google/drive.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/google/drive.js")>();
  return { ...actual, ensureDateFolder: vi.fn(async () => "date-id") };
});

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function config(): AppConfig {
  return {
    env: { GOOGLE_DRIVE_PATH: "G:\\Meine Ablage\\DJ Gewerbe" },
    config: { drive: { dateFolderFormat: "dd.MM.yyyy" } }
  } as unknown as AppConfig;
}

function driveWithFolder(id = "root-id"): Drive {
  return {
    files: {
      list: vi.fn(async () => ({ data: { files: [{ id, name: "DJ Gewerbe" }] } }))
    }
  } as unknown as Drive;
}

describe("drive-folder", () => {
  it("löst den Root pfadgenau unter root auf", async () => {
    const drive = driveWithFolder();
    const id = await resolveDriveRoot(drive, config());
    expect(id).toBe("root-id");
    expect(drive.files.list).toHaveBeenCalledWith(expect.objectContaining({
      q: "mimeType='application/vnd.google-apps.folder' and name='DJ Gewerbe' and 'root' in parents and trashed=false"
    }));
  });

  it("verwendet den formatierten Abholdatum-Ordner", async () => {
    const folder = await ensureOfferFolder(driveWithFolder(), config(), "05.12.2026");
    expect(ensureDateFolder).toHaveBeenCalledWith(expect.anything(), "root-id", "05.12.2026");
    expect(folder.id).toBe("date-id");
    expect(folder.path).toBe("G:/Meine Ablage/DJ Gewerbe/05.12.2026");
  });

  it("spiegelt das PDF nur in einen erreichbaren lokalen Ordner", () => {
    const base = mkdtempSync(join(tmpdir(), "va-mirror-"));
    dirs.push(base);
    const target = join(base, "DJ Gewerbe", "05.12.2026");
    mkdirSync(target, { recursive: true });
    const source = join(base, "A-261122-01.pdf");
    writeFileSync(source, "pdf");

    const result = mirrorPdfLocally(`${target}`, source, "A-261122-01.pdf");
    expect(result).toBe(join(target, "A-261122-01.pdf"));
    expect(mirrorPdfLocally("G:/Meine Ablage/DJ Gewerbe/05.12.2026", source, "A.pdf")).toBeUndefined();
  });
});
