import { Readable } from "node:stream";
import { google } from "googleapis";
import type { GoogleAuth } from "./auth.js";
import { withRetry } from "./retry.js";

export type Drive = ReturnType<typeof google.drive>;

export function driveClient(auth: GoogleAuth): Drive {
  return google.drive({ version: "v3", auth });
}

export async function ensureRootFolder(drive: Drive, name: string, knownId?: string | null): Promise<string> {
  if (knownId) {
    return knownId;
  }
  return withRetry(async () => {
    const response = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.folder' and name='${name.replace(/'/g, "\\'")}' and trashed=false`,
      fields: "files(id,name)",
      pageSize: 10
    });
    const folder = response.data.files?.[0];
    if (!folder?.id) {
      throw new Error(`Drive-Ordner "${name}" nicht gefunden`);
    }
    return folder.id;
  }, undefined, { retries: 3 });
}

export async function ensureDateFolder(drive: Drive, parentId: string, name: string): Promise<string> {
  return withRetry(async () => {
    const response = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.folder' and name='${name.replace(/'/g, "\\'")}' and '${parentId}' in parents and trashed=false`,
      fields: "files(id,name)",
      pageSize: 10
    });
    const existing = response.data.files?.[0]?.id;
    if (existing) {
      return existing;
    }
    const created = await drive.files.create({
      requestBody: {
        name,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId]
      },
      fields: "id"
    });
    if (!created.data.id) {
      throw new Error("Datumsordner konnte nicht angelegt werden");
    }
    return created.data.id;
  }, undefined, { retries: 3 });
}

export async function createDocFromHtml(drive: Drive, folderId: string, name: string, html: string): Promise<string> {
  return withRetry(async () => {
    const created = await drive.files.create({
      requestBody: {
        name,
        mimeType: "application/vnd.google-apps.document",
        parents: [folderId]
      },
      media: { mimeType: "text/html", body: html },
      fields: "id"
    });
    if (!created.data.id) {
      throw new Error("Google Doc konnte nicht angelegt werden");
    }
    return created.data.id;
  }, undefined, { retries: 3 });
}

export async function uploadPdf(drive: Drive, folderId: string, name: string, pdf: Buffer): Promise<string> {
  return withRetry(async () => {
    const created = await drive.files.create({
      requestBody: { name, parents: [folderId] },
      media: { mimeType: "application/pdf", body: Readable.from(pdf) },
      fields: "id"
    });
    if (!created.data.id) {
      throw new Error("PDF konnte nicht hochgeladen werden");
    }
    return created.data.id;
  }, undefined, { retries: 3 });
}

/** Ersetzt den Inhalt einer vorhandenen PDF-Datei und behält ihre ID/Links. */
export async function updatePdf(drive: Drive, fileId: string, pdf: Buffer): Promise<string> {
  return withRetry(async () => {
    const updated = await drive.files.update({
      fileId,
      media: { mimeType: "application/pdf", body: Readable.from(pdf) },
      fields: "id"
    });
    return updated.data.id ?? fileId;
  }, undefined, { retries: 3 });
}
