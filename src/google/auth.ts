import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { google } from "googleapis";

/** Docs-API läuft über drive.file; Zugriff nur auf von der App erstellte/freigegebene Dateien. */
export const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/calendar.events"
];

interface ClientSecret {
  client_id: string;
  client_secret: string;
}

function parseClientSecret(raw: string): ClientSecret {
  if (raw.trimStart().startsWith("{")) {
    const parsed = JSON.parse(raw) as { installed?: ClientSecret; web?: ClientSecret } & ClientSecret;
    const jsonClient = parsed.installed ?? parsed.web ?? parsed;
    if (!jsonClient.client_id || !jsonClient.client_secret) {
      throw new Error("OAuth-Client-Secret unvollständig");
    }
    return jsonClient;
  }

  const pairs: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }
    const [key, ...rest] = trimmed.split("=");
    pairs[key.trim()] = rest.join("=").trim().replace(/^["']|["']$/g, "");
  }
  const client = {
    client_id: pairs.GOOGLE_CLIENT_ID ?? pairs.CLIENT_ID,
    client_secret: pairs.GOOGLE_CLIENT_SECRET ?? pairs.CLIENT_SECRET
  };
  if (!client.client_id || !client.client_secret) {
    throw new Error("OAuth-Client-Secret unvollständig");
  }
  return client;
}

export function createOAuthClient(clientSecretPath: string): InstanceType<typeof google.auth.OAuth2> {
  const absolute = resolve(clientSecretPath);
  const raw = readFileSync(absolute, "utf8");
  const client = parseClientSecret(raw);
  const oauth = new google.auth.OAuth2(
    client.client_id,
    client.client_secret,
    "http://localhost:3000/oauth2callback"
  );
  const tokenPath = join(dirname(absolute), "token.json");
  if (!existsSyncSafe(tokenPath)) {
    throw new Error("Kein Token vorhanden – zuerst `pnpm start auth` ausführen");
  }
  oauth.setCredentials(JSON.parse(readFileSync(tokenPath, "utf8")));
  return oauth;
}

function existsSyncSafe(path: string): boolean {
  try {
    readFileSync(path);
    return true;
  } catch {
    return false;
  }
}

export type GoogleAuth = ReturnType<typeof createOAuthClient>;
