import { google } from "googleapis";
import type { GoogleAuth } from "./auth.js";
import { withRetry } from "./retry.js";

type Gmail = ReturnType<typeof google.gmail>;

export function gmailClient(auth: GoogleAuth): Gmail {
  return google.gmail({ version: "v1", auth });
}

export interface MailHit {
  id: string;
  threadId: string;
  subject: string;
  sender: string;
  date: string;
  snippet: string;
}

function header(headers: Array<{ name?: string | null; value?: string | null }>, name: string): string {
  return headers.find((entry) => entry.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export async function searchInquiries(gmail: Gmail, query: string, maxResults = 20): Promise<MailHit[]> {
  return withRetry(async () => {
    const list = await gmail.users.messages.list({ userId: "me", q: query, maxResults });
    const ids = (list.data.messages ?? []).map((message) => message.id).filter((id): id is string => Boolean(id));
    const hits: MailHit[] = [];
    for (const id of ids) {
      const message = await gmail.users.messages.get({ userId: "me", id, format: "metadata" });
      const headers = message.data.payload?.headers ?? [];
      hits.push({
        id,
        threadId: message.data.threadId ?? "",
        subject: header(headers, "subject"),
        sender: header(headers, "from"),
        date: header(headers, "date"),
        snippet: message.data.snippet ?? ""
      });
    }
    return hits;
  }, undefined, { retries: 3 });
}

export interface MailBody {
  subject: string;
  sender: string;
  date: string;
  body: string;
}

export async function readMessage(gmail: Gmail, id: string): Promise<MailBody> {
  return withRetry(async () => {
    const response = await gmail.users.messages.get({ userId: "me", id, format: "full" });
    const payload = response.data.payload;
    const headers = payload?.headers ?? [];
    let body = payload?.body?.data ?? "";
    if (!body && payload?.parts) {
      const part = payload.parts.find((candidate) => candidate.mimeType === "text/html")
        ?? payload.parts.find((candidate) => candidate.mimeType === "text/plain");
      body = part?.body?.data ?? "";
    }
    return {
      subject: header(headers, "subject"),
      sender: header(headers, "from"),
      date: header(headers, "date"),
      body: Buffer.from(body, "base64url").toString("utf8")
    };
  }, undefined, { retries: 3 });
}

function base64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function encodeHeader(value: string): string {
  return /[^\x20-\x7e]/.test(value)
    ? `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`
    : value;
}

export interface ThreadMessage {
  id: string;
  sender: string;
  date: string;
  body: string;
  subject: string;
  isFromMe: boolean;
}

export async function getThreadMessages(gmail: Gmail, threadId: string): Promise<ThreadMessage[]> {
  return withRetry(async () => {
    const response = await gmail.users.threads.get({ userId: "me", id: threadId, format: "full" });
    const messages = response.data.messages ?? [];
    const profile = await gmail.users.getProfile({ userId: "me" });
    const myEmail = profile.data.emailAddress?.toLowerCase() ?? "";
    return messages.map((message) => {
      const payload = message.payload;
      const headers = payload?.headers ?? [];
      let body = payload?.body?.data ?? "";
      if (!body && payload?.parts) {
        const part = payload.parts.find((candidate) => candidate.mimeType === "text/html")
          ?? payload.parts.find((candidate) => candidate.mimeType === "text/plain");
        body = part?.body?.data ?? "";
      }
      const sender = header(headers, "from").toLowerCase();
      return {
        id: message.id ?? "",
        sender: header(headers, "from"),
        date: header(headers, "date"),
        subject: header(headers, "subject"),
        body: Buffer.from(body, "base64url").toString("utf8"),
        isFromMe: sender.includes(myEmail)
      };
    }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, undefined, { retries: 3 });
}

export interface DraftInput {
  from: string;
  to: string;
  subject: string;
  body: string;
  attachmentName: string;
  attachment: Buffer;
}

/** Baut den MIME-Rohinhalt (Text + PDF-Anhang) für einen Entwurf. */
export function buildDraftMessage(input: DraftInput): string {
  const boundary = `----offer${Date.now().toString(16)}`;
  const lines = [
    `From: ${input.from}`,
    `To: ${input.to}`,
    `Subject: ${encodeHeader(input.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    input.body,
    "",
    `--${boundary}`,
    `Content-Type: application/pdf; name="${input.attachmentName}"`,
    `Content-Disposition: attachment; filename="${input.attachmentName}"`,
    `Content-Transfer-Encoding: base64`,
    "",
    input.attachment.toString("base64"),
    "",
    `--${boundary}--`
  ];
  return base64Url(lines.join("\r\n"));
}

export async function createDraftWithPdf(gmail: Gmail, input: DraftInput): Promise<string> {
  return withRetry(async () => {
    const draft = await gmail.users.drafts.create({
      userId: "me",
      requestBody: { message: { raw: buildDraftMessage(input) } }
    });
    if (!draft.data.id) {
      throw new Error("Gmail-Entwurf konnte nicht angelegt werden");
    }
    return draft.data.id;
  }, undefined, { retries: 3 });
}

/** Aktualisiert einen vorhandenen Entwurf, statt einen neuen anzulegen. */
export async function updateDraftWithPdf(gmail: Gmail, draftId: string, input: DraftInput): Promise<string> {
  return withRetry(async () => {
    const draft = await gmail.users.drafts.update({
      userId: "me",
      id: draftId,
      requestBody: { message: { raw: buildDraftMessage(input) } }
    });
    return draft.data.id ?? draftId;
  }, undefined, { retries: 3 });
}

/** Update bei vorhandener ID, sonst neu anlegen. */
export async function upsertDraftWithPdf(
  gmail: Gmail,
  draftId: string | undefined,
  input: DraftInput
): Promise<string> {
  return draftId ? updateDraftWithPdf(gmail, draftId, input) : createDraftWithPdf(gmail, input);
}
