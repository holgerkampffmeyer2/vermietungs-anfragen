import { existsSync, readFileSync } from "node:fs";
import { google } from "googleapis";
import {
  REDIRECT_URI,
  clientSecretPathFromEnv,
  loadDotenv,
  readClient,
  tokenPathFor
} from "./google-client.mjs";

loadDotenv();

const mask = (value = "") => value.replace(/^(.).*(@.*)$/, "$1***$2");

try {
  const clientSecretPath = clientSecretPathFromEnv();
  if (!clientSecretPath) throw new Error("GOOGLE_CLIENT_SECRET_PATH fehlt");

  const client = readClient(clientSecretPath);
  if (!client.clientId || !client.clientSecret) {
    throw new Error("Client-Secret-Datei unvollständig");
  }

  console.log("Client-Secret: OK");
  console.log("Redirect-URI vorhanden:", client.redirectUris.includes(REDIRECT_URI));

  const tokenPath = tokenPathFor(clientSecretPath);
  if (!existsSync(tokenPath)) {
    console.log("Token: fehlt – einmaliger OAuth-Consent nötig");
    process.exit(2);
  }

  const tokens = JSON.parse(readFileSync(tokenPath, "utf8"));
  const auth = new google.auth.OAuth2(client.clientId, client.clientSecret, client.redirectUris[0]);
  auth.setCredentials(tokens);

  const gmail = google.gmail({ version: "v1", auth });
  const profile = await gmail.users.getProfile({ userId: "me" });
  console.log("Gmail: OK");
  console.log("Konto:", mask(profile.data.emailAddress));

  const drive = google.drive({ version: "v3", auth });
  await drive.about.get({ fields: "user(emailAddress)" });
  console.log("Drive: OK");
} catch (error) {
  const code = error?.code ?? error?.response?.status ?? "FEHLER";
  console.log(`OAuth-Test fehlgeschlagen: ${code}`);
  process.exit(1);
}
