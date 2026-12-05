import { google } from "googleapis";
import type { docs_v1 } from "googleapis";
import type { GoogleAuth } from "./auth.js";
import { withRetry } from "./retry.js";

type Docs = ReturnType<typeof google.docs>;

export interface DocParagraph {
  text: string;
  startIndex: number;
  endIndex: number;
}

export interface ParagraphRange {
  startIndex: number;
  endIndex: number;
}

export function docsClient(auth: GoogleAuth): Docs {
  return google.docs({ version: "v1", auth });
}

function paragraphs(document: docs_v1.Schema$Document): DocParagraph[] {
  return (document.body?.content ?? [])
    .filter((element) => element.paragraph)
    .map((element) => ({
      text: (element.paragraph?.elements ?? [])
        .map((part) => part.textRun?.content ?? "")
        .join(""),
      startIndex: element.startIndex ?? 1,
      endIndex: element.endIndex ?? 1
    }));
}

export async function readDocument(docs: Docs, documentId: string): Promise<docs_v1.Schema$Document> {
  return withRetry(async () => {
    const response = await docs.documents.get({ documentId });
    return response.data;
  }, undefined, { retries: 3 });
}

export function documentText(document: docs_v1.Schema$Document): string {
  return paragraphs(document).map((paragraph) => paragraph.text).join("");
}

/** Findet den zusammenhängenden Bereich zwischen Start- und Endmarker. */
export function findParagraphRange(
  all: DocParagraph[],
  startMarker: string,
  endMarker: string
): ParagraphRange | null {
  const start = all.find((paragraph) => paragraph.text.trim() === startMarker);
  const end = all.find((paragraph) => paragraph.text.trim() === endMarker);
  if (!start || !end || end.endIndex <= start.startIndex) {
    return null;
  }
  return { startIndex: start.startIndex, endIndex: end.endIndex };
}

export async function insertTextAtStart(docs: Docs, documentId: string, text: string): Promise<string | undefined> {
  return withRetry(async () => {
    await docs.documents.batchUpdate({
      documentId,
      requestBody: { requests: [{ insertText: { location: { index: 1 }, text: `${text}\n` } }] }
    });
    return (await readDocument(docs, documentId)).revisionId ?? undefined;
  }, undefined, { retries: 3 });
}

/** Ersetzt ausschließlich den Datenblock; alle anderen Doc-Inhalte bleiben erhalten. */
export async function replaceTextRange(
  docs: Docs,
  documentId: string,
  startMarker: string,
  endMarker: string,
  text: string
): Promise<string | undefined> {
  return withRetry(async () => {
    const document = await readDocument(docs, documentId);
    const range = findParagraphRange(paragraphs(document), startMarker, endMarker);
    if (!range) {
      throw new Error(`Datenblock-Marker nicht gefunden: "${startMarker}" … "${endMarker}"`);
    }

    await docs.documents.batchUpdate({
      documentId,
      requestBody: {
        requests: [
          {
            deleteContentRange: {
              range: { startIndex: range.startIndex, endIndex: range.endIndex }
            }
          },
          { insertText: { location: { index: range.startIndex }, text: `${text}\n` } }
        ]
      }
    });
    return (await readDocument(docs, documentId)).revisionId ?? undefined;
  }, undefined, { retries: 3 });
}
