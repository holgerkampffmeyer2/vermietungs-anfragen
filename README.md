# Vermietungs-Anfragen

Interaktives CLI für Holger Kampffmeyer / Sound & Licht Stuttgart. Das Tool erstellt aus Gmail-Anfragen vorbereitete Angebotsdokumente und nach Prüfung ein finales PDF inkl. Kalenderterminen und Gmail-Entwurf.

**Wichtig:** Das Angebot ist eine **Reservierung**. Der verbindliche Vertrag und die Zahlung von Miete + Kaution erfolgen **ausschließlich bei Abholung vor Ort**. Eine Überweisung vorab ist nur Vorauszahlung, nie Annahme. Das Tool versendet **keine** Mails automatisch; es erstellt nur Gmail-Entwürfe.

## Voraussetzungen

- Node.js `>=22`
- pnpm
- Google-Cloud-Projekt mit Gmail, Drive, Docs und Calendar API
- Google Drive App-Ordner-ID (`drive.appFolderId` in `config.json`, wird von `pnpm start setup` angelegt)
- Katalog-Feed: `/mnt/c/work/soundundlicht-stuttgart.de/dist/marketplace.json`

## Setup

```bash
cd /mnt/c/work/vermietungs-anfragen
cp .env.example .env        # lokal ausfüllen, nicht committen
pnpm install
```

1. Google OAuth einrichten: [`docs/oauth-setup.md`](docs/oauth-setup.md)
2. OAuth-Consent ausführen:

```bash
pnpm auth:oauth
```

3. App-Ordner anlegen/prüfen und Konfiguration prüfen:

```bash
pnpm start setup          # legt Vermietungs-Anfragen-Ordner an, speichert appFolderId
pnpm start doctor
pnpm start template inspect
```

## Wichtige Dateien

| Datei | Zweck |
| --- | --- |
| `.env` | lokale Secrets/Pfade/Bankdaten, **gitignored** |
| `.env.example` | Vorlage für lokale Konfiguration |
| `config.json` | nicht-geheime Einstellungen |
| `config/template-map.json` | Datenblock-Schema, `[ber]`-Regeln, Summen |
| `template/*.html` | Angebots-, Rechnungs-, Übergabeprotokoll-Template |
| `template/placeholders.json` | Maschinenlesbare Token-Doku; synchron zu den HTML-Templates halten |
| `state/` | `counter.json`, `offers.json` – **gitignored** |
| `.secrets/` | OAuth-Client/Token – **gitignored** |

## Projektstruktur

```text
src/
├── index.ts                 Command-Dispatcher
├── cli.ts / config.ts / state.ts / prompt.ts / pdf.ts
├── google/
│   ├── auth.ts / gmail.ts / drive.ts / docs.ts / calendar.ts
│   └── folder.ts            Datumsordner im App-Ordner, lokaler PDF-Spiegel
├── parse/website.ts         Web3Forms-Anfragen parsen
├── offer/
│   ├── catalog.ts / times.ts / pricing.ts
│   ├── data.ts              Datenblock lesen/schreiben, `[ber]`-Regeln
│   └── render.ts            HTML aus einem Datensatz rendern
└── commands/
    ├── offer.ts / finalize.ts
    └── confirm.ts / storno.ts / invoice.ts / protocol.ts / expire.ts
```

Assets werden nach `output/assets/` kopiert; die HTML-Templates referenzieren `assets/document.css`.

## Workflow

### 1. Anfrage finden

```bash
pnpm start inquiries                 # letzte 7 Tage (GMAIL_DEFAULT_LOOKBACK_DAYS)
pnpm start inquiries --q "Kampffmeyer"
pnpm start inspect <gmailId>
```

`inquiries` filtert über `--q`; Datum (`--date`), Quelle (`--source`) und Gmail-ID (`--id`) stehen bei `offer` zur Verfügung. Die Suche ist rein lesend: Mails werden nicht als gelesen markiert, verschoben oder gelöscht.

### 2. Angebot vorbereiten (`offer`)

```bash
pnpm start offer --date 22.11.2026 --dry-run
pnpm start offer --id <gmailId>
```

`offer` macht:

- Anfrage parsen und Review-Daten abfragen
- Angebotsnummer vergeben (`A-JJMMTT-NN`)
- Datumsordner `dd.MM.yyyy` (Abholdatum) im App-Drive-Ordner anlegen
- Google Doc mit Datenblock anlegen
- Status in `state/offers.json` speichern

`offer` macht **nicht**: kein PDF, kein Kalendertermin, kein Gmail-Entwurf. Mit `--dry-run` wird nichts geschrieben.

### 3. Datenblock im Google Doc prüfen

Der Doc-Datenblock ist Master. Bereiche:

- `== EINGABE – bitte prüfen/ergänzen ==` – Kundendaten, Zeiten, Kaution
- `== POSITIONEN – Netto ODER Brutto eintragen ==` – pro Position genau Netto **oder** Brutto eintragen
- `== BERECHNET – [ber] nicht ändern ==` – vom Tool berechnete Summen

`TECHNIK` und `BETREFF` werden aus der ersten Position abgeleitet und nicht doppelt eingegeben. `[ber]`-Zellen werden bei `finalize` vom Tool zurückgeschrieben.

### 4. Angebot finalisieren (`finalize`)

```bash
pnpm start finalize <angebotsnummer> --dry-run
pnpm start finalize <angebotsnummer>
```

Vor dem Schreiben zeigt `finalize` Änderungen/Summen und fragt nach Bestätigung. Nach Bestätigung:

- liest Datenblock aus dem Doc
- schreibt `[ber]`-Werte zurück
- rendert HTML/PDF und lädt das PDF hoch
- legt zwei Kalendertermine an (ganztägig Block + Abholung/Rückgabe)
- erstellt Gmail-Entwurf mit PDF-Anhang

`finalize` sendet keine Mail. Mit `--dry-run` wird nichts geschrieben.

### 5. Status / Resume

```bash
pnpm start status
pnpm start status <angebotsnummer>
pnpm start resume <angebotsnummer>
```

`state/offers.json` enthält den Fortschritt (`completedSteps`). `resume` ist read-only und zeigt nur, welche Schritte fehlen. Ein erneutes `finalize` legt PDF und Entwurf neu an; es aktualisiert keine vorhandenen Duplikate.

### 6. Zusage, Storno, Rechnung, Protokoll

```bash
pnpm start confirm <angebotsnummer> [--dry-run]   # Termine auf "Vermietung …" umbenennen
pnpm start storno <angebotsnummer> [--grund ...] [--dry-run]
pnpm start invoice <angebotsnummer> [--dry-run]   # nur auf ausdrücklichen Kundenwunsch
pnpm start protocol <angebotsnummer> [--dry-run]  # Übergabeprotokoll bei Abholung
pnpm start expire                                  # abgelaufene Reservierungen anzeigen
```

- `confirm` benennt beide Kalendertermine um und setzt den Status auf `bestätigt`.
- `storno` erzeugt bei Absage eine Storno-Rechnung (0 % kostenfrei, 80 % spät, 100 % No-Show) und einen Entwurf.
- `invoice` erzeugt eine normale Rechnung mit den Bankdaten aus `.env`.
- `protocol` erzeugt das Übergabeprotokoll und lädt es in den Datumsordner.
- `expire` ist read-only und listet Reservierungen, deren Reservierungsfenster abgelaufen ist.

Alle schreibenden Befehle fragen vorher nach Bestätigung; `--dry-run` schreibt nichts.

## Befehle

```text
pnpm start auth                 # Hinweis auf pnpm auth:oauth
pnpm auth:oauth                 # Browser-OAuth, Token lokal speichern
pnpm start doctor               # Konfiguration/Tokens prüfen (read-only)
pnpm start setup [--folder-id <id>] # App-Ordner anlegen/prüfen
pnpm start inquiries [--q ...]  # letzte 7 Tage, rein lesend
pnpm start inspect <gmailId>
pnpm start offer [--date ...] [--q ...] [--source ...] [--id <gmailId>] [--dry-run]
pnpm start finalize <angebotsnummer> [--dry-run]
pnpm start confirm <angebotsnummer> [--dry-run]
pnpm start storno <angebotsnummer> [--grund ...] [--dry-run]
pnpm start invoice <angebotsnummer> [--dry-run]
pnpm start protocol <angebotsnummer> [--dry-run]
pnpm start expire
pnpm start status [<angebotsnummer>]
pnpm start resume <angebotsnummer>
pnpm start template inspect
```

Alle Lifecycle-Befehle sind implementiert. `expire`, `status`, `resume`, `doctor` und `inquiries` sind read-only.

## Entwicklung / Checks

```bash
pnpm test:templates
pnpm test
pnpm typecheck
pnpm lint
```

Bei Template-Änderungen zusätzlich PDF-Render prüfen:

```bash
pnpm render template/angebot-mietvertrag.html /tmp/opencode/values.json /tmp/opencode/angebot.html /tmp/opencode/angebot.pdf
pnpm render template/rechnung.html /tmp/opencode/values.json /tmp/opencode/rechnung.html /tmp/opencode/rechnung.pdf
pnpm render template/uebergabeprotokoll.html /tmp/opencode/values.json /tmp/opencode/protokoll.html /tmp/opencode/protokoll.pdf
```

Erwartung: Angebot/Mietvertrag 2 Seiten, Rechnung 1, Protokoll 1; Inhalte s/w, Header-Trennbalken mit sichtbarem Verlauf.

## Sicherheit / Regeln

- Keine Secrets committen: `.env`, `.secrets/`, `state/`, `output/` sind gitignored.
- Keine Mail automatisch senden; nur Entwürfe (`drafts.create` / `drafts.update`).
- Jede schreibende Aktion vor Ausführung anzeigen/bestätigen; `--dry-run` für sichere Vorschau.
- Keine neuen Google-Scopes ohne explizite Entscheidung.
- `rg` ist auf dieser Maschine nicht installiert; Suche über Serena/Grep-Tool.
- Remote: <https://github.com/holgerkampffmeyer2/vermietungs-anfragen> (Branch `master`).

## Weitere Doku

- [`AGENTS.md`](AGENTS.md) – Arbeitsregeln für Agenten
- [`docs/archive/PLAN.md`](docs/archive/PLAN.md) – Entscheidungen und Umsetzungsstand
- [`docs/oauth-setup.md`](docs/oauth-setup.md) – Google OAuth Setup
