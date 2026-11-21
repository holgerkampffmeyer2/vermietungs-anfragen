import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { URL } from "node:url";
import { google } from "googleapis";
import {
  REDIRECT_URI,
  SCOPES,
  clientSecretPathFromEnv,
  loadDotenv,
  readClient,
  tokenPathFor
} from "./google-client.mjs";

loadDotenv();

const clientSecretPath = clientSecretPathFromEnv();
if (!clientSecretPath) {
  console.log("AUTH_ERROR=GOOGLE_CLIENT_SECRET_PATH fehlt");
  process.exit(1);
}

const client = readClient(clientSecretPath);
if (!client.clientId || !client.clientSecret) {
  console.log("AUTH_ERROR=Client-Secret unvollständig");
  process.exit(1);
}

const state = randomBytes(16).toString("hex");
const oauth = new google.auth.OAuth2(client.clientId, client.clientSecret, REDIRECT_URI);
const { codeVerifier, codeChallenge } = await oauth.generateCodeVerifierAsync();
const url = oauth.generateAuthUrl({
  access_type: "offline",
  scope: SCOPES,
  prompt: "consent",
  state,
  code_challenge_method: "S256",
  code_challenge: codeChallenge
});

console.log("AUTH_URL=" + url);

const server = createServer(async (req, res) => {
  const requestUrl = new URL(req.url ?? "/", REDIRECT_URI);
  if (requestUrl.pathname !== "/oauth2callback") {
    res.writeHead(404).end();
    return;
  }

  const code = requestUrl.searchParams.get("code");
  const returnedState = requestUrl.searchParams.get("state");
  const error = requestUrl.searchParams.get("error");

  if (error || !code || returnedState !== state) {
    console.log("AUTH_ERROR=" + (error ?? "state mismatch"));
    res.writeHead(400).end("OAuth fehlgeschlagen");
    server.close();
    process.exitCode = 1;
    return;
  }

  try {
    const { tokens } = await oauth.getToken({
      code,
      codeVerifier,
      redirect_uri: REDIRECT_URI,
      client_id: client.clientId
    });
    writeFileSync(tokenPathFor(clientSecretPath), JSON.stringify(tokens, null, 2), { mode: 0o600 });
    console.log("TOKEN_GESPEICHERT=ja");
    res.writeHead(200).end("OAuth abgeschlossen. Fenster kann geschlossen werden.");
  } catch (caught) {
    console.log("AUTH_ERROR=" + (caught?.code ?? caught?.response?.status ?? "FEHLER"));
    res.writeHead(500).end("Token-Austausch fehlgeschlagen");
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.listen(3000, "127.0.0.1", () => {
  console.log("SERVER_BEREIT=ja");
});
