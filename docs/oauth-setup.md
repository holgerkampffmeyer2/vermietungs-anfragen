# Google-Cloud- und OAuth-Einrichtung

Ziel: Ein OAuth-Client vom Typ „Desktop-App“, der bei der ersten Nutzung den Browser öffnet und danach lokal gespeicherte Tokens verwendet. Das Projekt wird typischerweise per Coding-Agent (z. B. OpenCode) bedient; die OAuth-/Setup-Befehle unten werden einmalig manuell ausgeführt.

## 1. Google-Cloud-Projekt anlegen

1. https://console.cloud.google.com/ öffnen und mit dem Google-Konto anmelden, das auch die Anfragen empfängt (`holger.kampffmeyer+dj@gmail.com`).
2. Projekt auswählen oder **Neues Projekt** anlegen, z. B. `Vermietungs-Anfragen`.
3. Oben im Projekt-Selector prüfen, dass das neue Projekt aktiv ist.

## 2. APIs aktivieren

Im Projekt unter **APIs & Dienste → Bibliothek** diese APIs aktivieren:

- Gmail API
- Google Drive API
- Google Docs API
- Google Calendar API

## 3. OAuth-Zustimmungsbildschirm konfigurieren

**APIs & Dienste → OAuth-Zustimmungsbildschirm**

1. User Type: **Extern** wählen.
2. App-Name: z. B. `Vermietungs-Anfragen (lokal)`.
3. Nutzer-Support-E-Mail und Entwickler-E-Mail: eigene Adresse.
4. Berechtigungen (Scopes) hinzufügen:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/gmail.compose`
   - `https://www.googleapis.com/auth/drive.file`
   - `https://www.googleapis.com/auth/calendar.events`
5. **Testnutzer** die eigene Gmail-Adresse hinzufügen. Solange sich die App im Testmodus befindet, hat nur dieses Konto Zugriff – ein Verifizierungsverfahren ist dann nicht nötig.

## 4. OAuth-Client erstellen

**APIs & Dienste → Anmeldedaten → Anmeldedaten erstellen → OAuth-Client-ID**

1. Anwendungstyp: **Desktop-App**.
2. Name: z. B. `vermietungs-anfragen-local`.
3. Autorisierte Weiterleitungs-URI: `http://localhost:3000/oauth2callback` hinzufügen.
4. Client herunterladen (`client_secret_....json`) und als `.secrets/client_secret.json` in diesem Projekt ablegen.

`client_secret.json` und `token.json` liegen im gitignored Ordner `.secrets/` und werden niemals committet.

## 5. Lokale Einrichtung

```bash
cd /mnt/c/work/vermietungs-anfragen
cp .env.example .env        # falls nicht schon vorhanden; Werte bei Bedarf anpassen
pnpm install
pnpm start auth
pnpm start setup
pnpm start template inspect
```

`auth` startet einen lokalen HTTP-Server auf Port 3000, öffnet den Browser mit der Consent-Seite und tauscht den erhaltenen Code gegen Tokens. Dabei werden `access_type=offline` und PKCE (S256) verwendet; der Refresh-Token wird nur beim ersten Consent ausgestellt und in `.secrets/token.json` gespeichert. Danach erneuert die Bibliothek den Access-Token automatisch.

`setup` legt – falls noch nicht vorhanden – den exklusiven App-Ordner in Google Drive an (default: `Vermietungs-Anfragen`), speichert dessen ID in `config.json` unter `drive.appFolderId` und prüft den Zugriff. Der Ordner darf danach in der Drive-UI verschoben werden (z. B. unter `DJ Gewerbe`); ID und Zugriff der App bleiben erhalten. Bei Scope-Änderung `.secrets/token.json` löschen und `pnpm auth:oauth` erneut ausführen.

## 6. Hinweise und Fehlersuche

| Meldung | Ursache / Lösung |
| --- | --- |
| `redirect_uri_mismatch` | Die Weiterleitungs-URI im OAuth-Client muss exakt `http://localhost:3000/oauth2callback` sein. |
| `insufficient_scope` | Scope fehlt im Consent-Screen oder im Token → `pnpm start auth` erneut ausführen und alle Berechtigungen bestätigen. |
| `invalid_grant` / abgelaufener Token | `.secrets/token.json` löschen und `pnpm start auth` erneut ausführen. |
| Drive-App-Ordner nicht zugreifbar | `pnpm start setup` ausführen. Mit `drive.file` sieht die App nur selbst erstellte/freigegebene Dateien; der App-Ordner muss per `setup` angelegt oder explizit freigegeben sein. Nach Scope-Änderung Token löschen und neu autorisieren. |

Kein Service-Konto verwenden: der Zugriff soll mit dem eigenen Google-Konto und Browser-Consent erfolgen.
