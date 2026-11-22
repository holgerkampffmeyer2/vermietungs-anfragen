import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { AppConfig } from "../config.js";
import { ensureDateFolder, type Drive } from "./drive.js";
import { formatDateFolder, joinDrivePath, parseDrivePath } from "./drive-path.js";

export interface OfferFolder {
  id: string;
  name: string;
  path: string;
  localPath?: string;
}

export async function resolveDriveRoot(drive: Drive, config: AppConfig): Promise<string> {
  const segments = parseDrivePath(config.env.GOOGLE_DRIVE_PATH).apiSegments;
  if (segments.length === 0) {
    throw new Error(`Kein Drive-Ordner in GOOGLE_DRIVE_PATH: ${config.env.GOOGLE_DRIVE_PATH}`);
  }

  let parent = "root";
  let id = "root";
  for (const segment of segments) {
    const escaped = segment.replace(/'/g, "\\'");
    const response = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.folder' and name='${escaped}' and '${parent}' in parents and trashed=false`,
      fields: "files(id,name)",
      pageSize: 10
    });
    const found = response.data.files?.[0]?.id;
    if (!found) {
      throw new Error(`Drive-Ordner "${segment}" nicht gefunden (Pfad: ${config.env.GOOGLE_DRIVE_PATH})`);
    }
    id = found;
    parent = found;
  }
  return id;
}

export async function ensureOfferFolder(drive: Drive, config: AppConfig, date: string): Promise<OfferFolder> {
  const rootId = await resolveDriveRoot(drive, config);
  const name = formatDateFolder(date, config.config.drive.dateFolderFormat);
  const id = await ensureDateFolder(drive, rootId, name);
  const path = joinDrivePath(config.env.GOOGLE_DRIVE_PATH, name);
  const mount = parseDrivePath(path).mount;
  let localPath: string | undefined;
  if (existsSync(mount)) {
    mkdirSync(mount, { recursive: true });
    localPath = mount;
  }
  return { id, name, path, localPath };
}

export function mirrorPdfLocally(driveFolderPath: string, sourcePdfPath: string, fileName: string): string | undefined {
  const localFolder = parseDrivePath(driveFolderPath).mount;
  if (!existsSync(localFolder)) {
    return undefined;
  }
  mkdirSync(localFolder, { recursive: true });
  const target = join(localFolder, fileName);
  copyFileSync(sourcePdfPath, target);
  return target;
}
