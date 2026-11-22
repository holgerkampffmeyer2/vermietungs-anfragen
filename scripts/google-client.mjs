import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { config as loadEnv } from "dotenv";

export const REDIRECT_URI = "http://localhost:3000/oauth2callback";

export const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/calendar.events"
];

export function loadDotenv() {
  loadEnv();
}

export function clientSecretPathFromEnv() {
  return process.env.GOOGLE_CLIENT_SECRET_PATH;
}

export function tokenPathFor(clientSecretPath) {
  return join(dirname(clientSecretPath), "token.json");
}

function readPairs(path) {
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const [key, ...rest] = line.split("=");
        return [key.trim(), rest.join("=").trim().replace(/^["']|["']$/g, "")];
      })
  );
}

export function readClient(path) {
  const raw = readFileSync(path, "utf8");
  if (raw.trimStart().startsWith("{")) {
    const secret = JSON.parse(raw);
    const client = secret.installed ?? secret.web ?? secret;
    return {
      clientId: client.client_id,
      clientSecret: client.client_secret,
      redirectUris: client.redirect_uris ?? [REDIRECT_URI]
    };
  }

  const pairs = readPairs(path);
  return {
    clientId: pairs.GOOGLE_CLIENT_ID ?? pairs.CLIENT_ID,
    clientSecret: pairs.GOOGLE_CLIENT_SECRET ?? pairs.CLIENT_SECRET,
    redirectUris: [REDIRECT_URI]
  };
}
