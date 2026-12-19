# Vermietungs-Anfragen — Starter Kit

> **Interaktives CLI für Vermietungs-Workflows** — aus Gmail-Anfragen → Google Doc mit Datenblock → finales PDF + Kalender + Gmail-Entwurf.
>
> **Dies ist ein Starter Kit (Boilerplate), kein Framework.** Forken, Business Rules anpassen, nutzen.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node >=22](https://img.shields.io/badge/Node-%3E%3D22-green.svg)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-12+-orange.svg)](https://pnpm.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-blue.svg)](https://www.typescriptlang.org/)

---

## ⚠️ Rechtlicher Hinweis

**Dieses Repository enthält Code und Beispiel-Dokumente (Templates, Demo-PDFs) zu Demonstrations- und Ausbildungszwecken.**

- Die enthaltenen Vertragsklauseln (Mietvertrag, Storno-Regeln, Haftung, etc.) sind **Beispieltexte** und **keine Rechtsberatung**.
- Sie ersetzen **nicht** die Prüfung durch einen Rechtsanwalt oder Fachanwalt für Mietrecht.
- Passe **alle Klauseln** zwingend an deine lokale Gesetzgebung (BGB, GewO, etc.) und dein Geschäftsmodell an.
- Die Demo-Dokumente (`docs/assets/demo-*.pdf`) enthalten **Mock-Daten** (`Max Mustermann`, `Musterstraße 12`) und sind **keine echten Angebote oder Verträge**.
- Nutzung auf **eigene Verantwortung**. Der Autor übernimmt **keine Haftung** für Schäden aus der Nutzung der Templates oder des Codes.

[Mehr zu Anpassung & Rechtliches → `docs/CUSTOMIZATION.md`](docs/CUSTOMIZATION.md)

---

## Was es tut

**Bedienung per Coding-Agent (empfohlen, z. B. OpenCode):** Der Agent liest den kompletten Mailverlauf, identifiziert Positionen/Unterpositionen/Preise strukturiert und steuert die CLI. Die CLI führt deterministisch aus (Berechnung, Datenblock, PDF/Drive/Kalender/Entwurf); der Regex-Parser ist nur Sicherheitsnetz.

1. **`inquiries` / `inspect`** — Sucht Gmail-Anfragen (letzte 7 Tage, Filter `--q`) und zeigt den kompletten Mailverlauf/Thread zur Prüfung.
2. **`offer`** — Erstellt aus Anfrage + Verlauf ein Google Doc mit Datenblock im Datumsordner (Drive). Der Agent übergibt erkannte Positionen bevorzugt strukturiert per `--positions-file <pfad.json>`; fehlende Details werden interaktiv geprüft.
3. **`import-pdf`** — Importiert bestehende PDF-Angebote (z. B. manuell erstellte PDFs), extrahiert Kundendaten, Positionen, Preise und Unterpositionen (Equipment) per konfigurierbarem Parser und legt einen State-Eintrag an.
4. **Manuelle Prüfung** — Datenblock im Doc korrigieren/ergänzen (Kundendaten, Zeiten, Positionen, Preise).
5. **`finalize`** — Liest Doc, schreibt `[ber]`-Summen zurück, rendert PDF, lädt hoch, legt 2 Kalendertermine an, erstellt Gmail-Entwurf mit PDF. Vorhandene PDF/Entwurf werden aktualisiert statt dupliziert. Teilläufe: `--pdf-only`, `--no-calendar`, `--no-draft`, `--from-state`, `--new-pdf`, `--new-draft`, `--yes`.
6. **`confirm`** — Bei Kundenzusage Termine auf „Vermietung“ umbenennen, Status `bestätigt`.
7. **Abholung** — Vor Ort; danach den Scan des unterzeichneten Mietvertrags manuell in denselben Drive-Ordner legen.

**Optional, nur auf Aufforderung:** `protocol` (Übergabeprotokoll), `invoice` (Rechnung, wahlweise mit `--paid-at-pickup` für „Betrag bei Abholung bezahlt“), `storno` (Absage). Diese Schritte laufen nie automatisch im Standard-Workflow.

**Standard:** Anfrage → Angebot raus → Kunde bestätigt → Kunde holt ab → Vertragsscan im Ordner.

**Kein Mailversand** — nur Gmail-Entwürfe (`drafts.create`/`update`). Mensch schickt ab.

### Anfrage ohne Gmail (Prompt / mündlich)

Kommt die Anfrage nicht aus Gmail (z. B. direkt vom Agenten-Prompt oder mündlich), gibt es `--manual`. Es wird **keine** Gmail-Suche durchgeführt; alle Angaben kommen aus CLI-Optionen (fehlende Werte werden interaktiv erfragt). Danach läuft dieselbe Pipeline wie im Gmail-Modus: Roundtrip-Guard, Datenblock, Drive-Ordner, Google Doc, State.

```bash
cat > /tmp/positionen.json <<'JSON'
[
  { "description": "Säulensystem 2x LD Maui 28 G3 (Paar)", "grossEuro": 120,
    "subItems": ["2x XLR Kabel", "2x Netzkabel"] }
]
JSON

pnpm start offer --manual \
  --name "Fallou Dieng" --email "falloudieng992@gmail.com" \
  --address "Abtgasse 17, 71063 Sindelfingen" \
  --positions-file /tmp/positionen.json \
  --pickup-date 19.12.2026 --pickup-time 11:00 \
  --return-date 20.12.2026 --return-time 18:00 \
  --deposit 200 --dry-run
```

Optionen: `--name`, `--email`, `--address`, `--positions-file` (Pflicht), `--pickup-date`, `--pickup-time`, `--return-date`, `--return-time` (Pflicht, Formate `TT.MM.JJJJ` / `HH:MM`), optional `--technique`, `--occasion`, `--deposit` (Default aus `DEFAULT_DEPOSIT_EUR`). Ohne `--dry-run` folgt die Bestätigungsabfrage „Vorbereitung ausführen?“; erst dann werden State, Ordner und Doc geschrieben. `finalize` läuft danach wie gewohnt.

> Bei `--manual` werden `TECHNIK` und `BETREFF` wie immer aus der ersten Position abgeleitet; `--technique` bestimmt nur den Dateinamen des Google Docs.

---

## Quick Start (Demo / Mock-Mode)

```bash
# 1. Klonen & Installieren
git clone https://github.com/holgerkampffmeyer2/vermietungs-anfragen.git
cd vermietungs-anfragen
pnpm install

# 2. Config anpassen (keine Google APIs nötig für Demo)
cp .env.example .env
# .env editieren: DEFAULT_PICKUP_LOCATION, CATALOG_PATH, etc.

# 3. Demo-Daten erzeugen & trocken durchlaufen
pnpm start offer --dry-run
pnpm start finalize A-261202-01 --dry-run
# Nur PDF/Doc neu erzeugen, ohne Termine/Entwurf:
pnpm start finalize A-261202-01 --from-state --pdf-only --yes
```

> **Hinweis:** Ohne Google OAuth / `config.json` (`drive.appFolderId`) laufen Befehle im `--dry-run` oder Fehler. Für echte Läufe siehe [Setup](#echtbetrieb-setup).

---

## Echtbetrieb Setup

### Voraussetzungen
- Node.js `>=22`, pnpm
- **Coding-Agent (empfohlen: [OpenCode](https://opencode.ai))** für den eigentlichen Workflow: Agent liest Anfrage/Verlauf, extrahiert Positionen strukturiert (`--positions-file`) und führt die CLI-Schritte kontrolliert aus
- Google Cloud Projekt mit APIs: **Gmail, Drive, Docs, Calendar**
- OAuth Consent Screen (External, Test-User hinzufügen)
- `drive.file` Scope (App-Ordner only)

### OAuth & Config

```bash
# 1. Client Secret herunterladen → .secrets/client_secret.json
# 2. OAuth Consent & Token holen
pnpm auth:oauth

# 3. Drive App-Ordner anlegen (einmalig)
pnpm start setup

# 4. Prüfung
pnpm start doctor

# 5. (Optional) PDF-Angebote importieren
pnpm start import-pdf input/dein-angebot.pdf
pnpm start invoice A-XXXXXXXXXX --paid-at-pickup  # Rechnung mit "Bei Abholung bezahlt"
```

Details: [`docs/oauth-setup.md`](docs/oauth-setup.md)

---

## Projektstruktur

```
├── config.json              # Nicht-Geheime Einstellungen (Workflow, Preise, Kalender)
├── config/template-map.json # Datenblock-Schema, [ber]-Regeln, Summen
├── .env.example             # Vorlage für .env (lokal, gitignored)
├── template/
│   ├── angebot-mietvertrag.html   # 2 Seiten: Angebot + Mietvertrag
│   ├── rechnung.html              # 1 Seite
│   ├── uebergabeprotokoll.html    # 1 Seite
│   ├── assets/document.css        # Design Tokens, A4, .page--mono
│   └── placeholders.json          # Token-Doku (Maschinenlesbar)
├── src/
│   ├── index.ts             # CLI Dispatcher
│   ├── cli.ts / config.ts / state.ts / prompt.ts / pdf.ts
│   ├── steps.ts             # Workflow-Schritte (Type-safe Enum)
│   ├── result.ts            # Result<T,E> Type für Error Handling
│   ├── google/              # Gmail, Drive, Docs, Calendar (mit Retry/Backoff)
│   ├── parse/               # website.ts + conversation.ts (Anfrage/Thread-Parsing)
│   ├── offer/               # Catalog, Pricing, Data Block, Render
│   └── commands/            # auth, doctor, setup, inquiries, inspect, offer, finalize, confirm, storno, invoice, protocol, expire, status, resume, template
├── state/                   # counter.json, offers.json (gitignored)
├── .secrets/                # client_secret.json, token.json (gitignored)
└── output/                  # Generierte HTML/PDF (gitignored)
```

---

## Anpassung (Fork & Customize)

### Business Rules → `config.json`
```json
{
  "booking": { "reservationDays": 7, "defaultPickupTime": "17:00" },
  "cancellation": { "freeHoursBeforePickup": 48, "lateFeeRate": 0.8, "noShowRate": 1 },
  "pricing": { "depositEur": 150, "depositVatRate": 0 }
}
```

### Datenblock-Schema → `config/template-map.json`
- `fields[]` — Editierbare Felder (Label, Token, Format, Required)
- `positionsTable` — Spalten, Input/Calculated Columns (inkl. `Unterpositionen` für Paket-Bestandteile, `;`-getrennt)
- `calculated[]` — `[ber]`-Summen (Netto, MwSt, Brutto, Gesamt)

### Templates → `template/*.html`
- Tokens: `{{TOKEN_NAME}}` (werden escaped), `{{POSITIONEN}}` (RAW `<tr>`)
- CSS: `template/assets/document.css` (Custom Properties: `--text`, `--muted`, `--border`, `--secondary`, `--surface`)

### Eigene Datenquelle → `src/parse/`
Interface implementieren: `parseXxxMail(body, sender, subject) → ParsedInquiry`

### Andere Provider → `src/google/`
Interfaces: `createDraftWithPdf`, `createBlockEvent`, `uploadPdf`, `createDocFromHtml`

---

## Entwicklung

```bash
pnpm install
pnpm test:templates   # Token/Asset Check
pnpm test             # Vitest Unit Tests
pnpm typecheck        # tsc --noEmit
pnpm lint             # ESLint
```

### Template Render-Check
```bash
pnpm render template/angebot-mietvertrag.html /tmp/values.json /tmp/angebot.html /tmp/angebot.pdf
# Erwartung: 2 Seiten (Angebot + Mietvertrag), s/w, Header-Gradient
```

---

## Wichtige Regeln

- **Angebot = Reservierung** — Vertrag + Zahlung nur bei Abholung vor Ort
- **Kein Auto-Send** — nur Gmail-Entwürfe
- **Google Doc ist Master** — `finalize` schreibt nur `[ber]` zurück
- **Alles in Cent** — interne Währung, MwSt in Basispunkten (1900 = 19%)
- **Keine Secrets committen** — `.env`, `.secrets/`, `state/`, `output/` gitignored

---

## Lizenz

MIT — siehe [LICENSE](LICENSE). Forks dürfen closed-source bleiben.

[Contributing Guide](CONTRIBUTING.md) — Fork Workflow, was du anpassen willst, PR-Regeln.

---

## Autor

**Holger Kampffmeyer** — Sound & Licht Stuttgart  
🌐 [holger-kampffmeyer.de/work](https://holger-kampffmeyer.de/work)  
📧 [holger.kampffmeyer@googlemail.com](mailto:holger.kampffmeyer@googlemail.com)

---

*Starter Kit für Vermietungs-Workflows — Fork it, customize it, ship it.*
