import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config.js";
import type { Drive } from "../src/google/drive.js";
import { ensureDateFolder } from "../src/google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally, resolveAppFolder } from "../src/google/folder.js";

vi.mock("../src/google/drive.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/google/drive.js")>();
  return { ...actual, ensureDateFolder: vi.fn(async () => "date-id") };
});

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function config(localMirror?: string): AppConfig {
  return {
    config: { drive: { appFolderId: "root-id", appFolderName: "Vermietungs-Anfragen", dateFolderFormat: "dd.MM.yyyy" } },
    paths: { localMirror }
  } as unknown as AppConfig;
}

function driveWithFolder(id = "root-id", name = "Vermietungs-Anfragen"): Drive {
  return {
    files: {
      get: vi.fn(async () => ({ data: { id, name, trashed: false, mimeType: "application/vnd.google-apps.folder" } }))
    }
  } as unknown as Drive;
}

describe("drive-folder", () => {
  it("löst den App-Ordner per ID auf", async () => {
    const drive = driveWithFolder();
    const folder = await resolveAppFolder(drive, config());
    expect(folder).toEqual({ id: "root-id", name: "Vermietungs-Anfragen" });
    expect(drive.files.get).toHaveBeenCalledWith({ fileId: "root-id", fields: "id,name,trashed,mimeType" });
  });

  it("verwendet den formatierten Abholdatum-Ordner unter dem App-Ordner", async () => {
    const folder = await ensureOfferFolder(driveWithFolder(), config(), "05.12.2026");
    expect(ensureDateFolder).toHaveBeenCalledWith(expect.anything(), "root-id", "05.12.2026");
    expect(folder).toMatchObject({ id: "date-id", name: "05.12.2026", path: "Vermietungs-Anfragen/05.12.2026" });
  });

  it("spiegelt das PDF nur in einen vorhandenen lokalen Spiegelordner", () => {
    const base = mkdtempSync(join(tmpdir(), "va-mirror-"));
    dirs.push(base);
    const target = join(base, "05.12.2026");
    mkdirSync(target, { recursive: true });
    const source = join(base, "A-261122-01.pdf");
    writeFileSync(source, "pdf");

    expect(mirrorPdfLocally(target, source, "A-261122-01.pdf")).toBe(join(target, "A-261122-01.pdf"));
    expect(mirrorPdfLocally(join(base, "missing"), source, "A.pdf")).toBeUndefined();
  });
});
