import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { AppConfig } from "../config.js";
import { ensureDateFolder, type Drive } from "./drive.js";
import { formatDateFolder } from "./drive-path.js";

export interface OfferFolder {
  id: string;
  name: string;
  path: string;
  localPath?: string;
}

export async function resolveAppFolder(drive: Drive, config: AppConfig): Promise<{ id: string; name: string }> {
  const id = config.config.drive.appFolderId;
  if (!id) {
    throw new Error("drive.appFolderId fehlt – zuerst `pnpm start setup` ausführen");
  }
  try {
    const response = await drive.files.get({ fileId: id, fields: "id,name,trashed,mimeType" });
    if (response.data.trashed || response.data.mimeType !== "application/vnd.google-apps.folder") {
      throw new Error("kein aktiver Ordner");
    }
    return { id: response.data.id ?? id, name: response.data.name ?? config.config.drive.appFolderName };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Drive-App-Ordner ${id} nicht zugreifbar (${message}). Mit drive.file muss der Ordner von der App erstellt oder per OAuth freigegeben sein.`);
  }
}

export async function createAppFolder(drive: Drive, name: string): Promise<string> {
  const created = await drive.files.create({
    requestBody: { name, mimeType: "application/vnd.google-apps.folder" },
    fields: "id"
  });
  if (!created.data.id) throw new Error("Drive-App-Ordner konnte nicht angelegt werden");
  return created.data.id;
}

export async function ensureOfferFolder(drive: Drive, config: AppConfig, date: string): Promise<OfferFolder> {
  const root = await resolveAppFolder(drive, config);
  const name = formatDateFolder(date, config.config.drive.dateFolderFormat);
  const id = await ensureDateFolder(drive, root.id, name);
  const path = `${root.name}/${name}`;
  const localPath = config.paths.localMirror ? join(config.paths.localMirror, name) : undefined;
  if (localPath && existsSync(config.paths.localMirror!)) mkdirSync(localPath, { recursive: true });
  return { id, name, path, localPath };
}

export function mirrorPdfLocally(targetDir: string | undefined, sourcePdfPath: string, fileName: string): string | undefined {
  if (!targetDir || !existsSync(targetDir)) return undefined;
  mkdirSync(targetDir, { recursive: true });
  const target = join(targetDir, fileName);
  copyFileSync(sourcePdfPath, target);
  return target;
}
