# Customization Guide

Dieses Dokument beschreibt, wie du das Starter Kit für deinen eigenen Vermietungs-Workflow anpasst. Der empfohlene Weg: **Repository forken, dann Änderungen committen**.

---

## 1. Business Rules — `config.json`

Alle workflow-relevanten Regeln liegen zentral in `config.json`. Keine Code-Änderungen nötig.

### 1.1 Buchungs-Defaults (`booking`)

```json
"booking": {
  "reservationDays": 7,           // Wie lange ein Angebot reserviert ist
  "defaultPickupTime": "17:00",   // Standard-Abholzeit
  "defaultReturnTime": "12:00",   // Standard-Rückgabezeit
  "defaultPickupLocation": "Deine Adresse, PLZ Ort",
  "paymentMethods": [             // Nur Dokumentation, keine Logik
    "bar",
    "paypalVorOrt",
    "ueberweisungVorab"
  ],
  "contractFormation": "bei Abholung vor Ort",
  "prepaymentIsAcceptance": false
}
```

### 1.2 Storno-Regeln (`cancellation`)

```json
"cancellation": {
  "freeHoursBeforePickup": 48,    // Kostenfrei bis X Stunden vor Abholung
  "lateFeeRate": 0.8,             // 80% des Mietpreises bei später Absage
  "noShowRate": 1,                // 100% bei Nichterscheinen
  "chargeByInvoice": true,        // Storno per Rechnung (true) oder Gutschrift
  "acceptLowerDamageProof": true, // Kunde darf geringeren Schaden nachweisen
  "creditReletting": true         // Weitervermietung wird angerechnet
}
```

**Logik (in `src/commands/storno.ts`):**
- `hoursBeforePickup < 0` (No-Show) → `noShowRate` (100%)
- `hoursBeforePickup < freeHoursBeforePickup` → `lateFeeRate` (80%)
- Sonst → 0% (kostenfrei)

### 1.3 Preise (`pricing`)

```json
"pricing": {
  "askForPrices": true,           // Interaktive Preis-Abfrage bei `offer`
  "catalogPriceIsSuggestion": true, // Katalogpreise sind nur Vorschläge
  "depositEur": 150,              // Kaution in EUR
  "depositVatRate": 0             // Kaution MwSt (0 = steuerfrei)
}
```

### 1.4 Kalender (`calendar`)

```json
"calendar": {
  "timezone": "Europe/Berlin",
  "blockTitleTemplate": "Block {mieter} {technik}",
  "rentalTitleTemplate": "Vermietung {mieter} {technik}",
  "pickupReturnTitleTemplate": "Abholung/Rückgabe {mieter} {technik}",
  "pickupReturnRentalTitleTemplate": "Vermietung {mieter} {technik} (Abholung/Rückgabe)"
}
```

Platzhalter: `{mieter}` = Kunde, `{technik}` = erste Position.

### 1.5 Drive (`drive`)

```json
"drive": {
  "appFolderId": "AUTO_GENERIERT",  // Wird von `pnpm start setup` gesetzt
  "appFolderName": "Vermietungs-Anfragen",
  "dateFolderFormat": "dd.MM.yyyy"
}
```

### 1.6 Angebotsnummer (`offerNumber`)

```json
"offerNumber": {
  "format": "A-{JJMMTT}-{NN}",     // A-YYMMDD-NN
  "invoiceFormat": "R-{JJMMTT}-{NN}",
  "counterPath": "./state/counter.json"
}
```

---

## 2. Datenblock-Schema — `config/template-map.json`

Definiert den maschinenlesbaren Datenblock im Google Doc. **Nur hier ändern**, nicht im Code.

### 2.1 Felder (`fields[]`)

Jedes Feld hat:
- `key` — Interner Key (muss zu `OfferFieldKey` in `src/domain.ts` passen)
- `label` — Beschriftung im Doc (exakt so schreiben)
- `token` — HTML-Template Token `{{TOKEN}}`
- `editable` — `true` = Mensch darf editieren, `false` = nur Tool
- `format` — `"text" | "date" | "time" | "euro"` (Validierung)
- `required` — Pflichtfeld

```json
{ "key": "KUNDE_NAME", "label": "Kunde", "token": "{{KUNDE_NAME}}", "editable": true, "format": "text", "required": true }
```

**Achtung:** Neue Keys erfordern Update in `src/domain.ts` (`OfferFieldKey` Union Type).

### 2.2 Positionen-Tabelle (`positionsTable`)

```json
"positionsTable": {
  "heading": "Positionen",
  "columns": ["Beschreibung", "Menge", "Einheit", "MwSt %", "Netto", "Brutto", "Unterpositionen"],
  "inputColumns": ["Beschreibung", "Menge", "Einheit", "MwSt %", "Netto", "Brutto", "Unterpositionen"],
  "calculatedColumns": ["Netto", "Brutto"],
  "emptyRowsAllowed": 3
}
```

- `inputColumns` — Welche Spalten Mensch editieren darf
- `calculatedColumns` — Werden vom Tool mit `[ber]` überschrieben
- Genau **eine** Preisspalte pro Zeile ausfüllen (Netto **oder** Brutto)
- `Unterpositionen` — Paket-Bestandteile als `;`-getrennte Liste (z. B. `2x JBL Partyboxen; Laserbar; Mikrofon`). Im PDF als Unterpunkte unter der Position gerendert. **Bei Paketen immer befüllen**, keine Paket-Position ohne sichtbare Bestandteile.

### 2.3 Berechnete Werte (`calculated[]`)

```json
{ "key": "NETTO", "label": "Netto", "token": "{{NETTO}}" }
```

Keys: `NETTO`, `MWST_BETRAG`, `MIETPREIS_BRUTTO`, `GESAMTBETRAG`.
Im Doc als `[ber] Wert` markiert → nur Tool schreibt zurück.

### 2.4 Marker & Sektionen

```json
"blockStart": "DATEN (vom Tool gelesen)",
"blockEnd": "ENDE DATEN",
"sectionInput": "== EINGABE – bitte prüfen/ergänzen ==",
"sectionPositions": "== POSITIONEN – Netto ODER Brutto eintragen ==",
"sectionCalculated": "== BERECHNET – [ber] nicht ändern ==",
"calculatedPrefix": "[ber]"
```

---

## 3. Templates — `template/*.html`

Drei Templates, alle nutzen dieselben Tokens (via `renderOfferHtml`).

### 3.1 Token-Ersetzung

- `{{TOKEN}}` → HTML-escaped Wert (via `escapeHtml`)
- `{{POSITIONEN}}` → **Raw** `<tr>...</tr>` Zeilen (nicht escaped)
- `renderOfferHtml` in `src/offer/render.ts`

### 3.2 Wichtige Tokens

| Token | Quelle | Seite |
|-------|--------|-------|
| `{{ANGEBOTSNUMMER}}`, `{{DATUM}}`, `{{BETREFF}}` | `OfferData.fields` | Beide |
| `{{KUNDE_NAME}}`, `{{KUNDE_ADRESSE}}` | `OfferData.fields` | Beide |
| `{{ABHOL_DATUM}}`, `{{ABHOL_UHRZEIT}}` | `OfferData.fields` | Beide |
| `{{RUECKGABE_DATUM}}`, `{{RUECKGABE_UHRZEIT}}` | `OfferData.fields` | Beide |
| `{{ABHOLORT}}` | `OfferData.fields` | Beide |
| `{{TECHNIK}}` | Aus 1. Position abgeleitet | Beide |
| `{{POSITIONEN}}` | `positionRows()` generiert | Angebot |
| `{{NETTO}}`, `{{MWST_BETRAG}}`, `{{MIETPREIS_BRUTTO}}`, `{{GESAMTBETRAG}}` | `totalsFor()` | Beide |
| `{{KAUTION}}` | `OfferData.fields` | Beide |
| `{{RECHNUNGSNUMMER}}`, `{{GESAMT}}`, `{{BANK}}`, `{{IBAN}}`, `{{BIC}}` | Rechnung-spezifisch | Rechnung |

### 3.3 CSS — `template/assets/document.css`

Design Tokens (Custom Properties):

```css
:root {
  --text: #111;
  --muted: #666;
  --border: #ddd;
  --secondary: #2563eb;    /* Primärfarbe (Header-Gradient) */
  --surface: #fafafa;
}
```

**Wichtige Klassen:**
- `.page` — Eine A4-Seite (`@page { margin: 15mm }`)
- `.page--mono` — Schwarz/Weiß Druck (Angebot + Mietvertrag)
- `.meta-grid` — 3-Spalten Grid für Kundendaten
- `.clauses` — Mietvertrag Klauseln (nummeriert via CSS Counter)
- `.signatures` — Unterschriftenblock (`margin-top: auto`)

**A4 Rendering:** `pnpm render` nutzt Playwright mit `preferCSSPageSize: true`.

---

## 4. Eigene Datenquellen — Parser

Interface in `src/parse/website.ts`:

```typescript
interface ParsedInquiry {
  source: "website" | "kleinanzeigen" | "direct";
  sender: string;
  subject: string;
  name: string;
  email: string;
  phone?: string;
  address: string;
  occasion?: string;
  technique: string;
  miettermin: string;
  notes?: string;
  positions: ParsedPosition[];
}
```

### Neuen Parser hinzufügen

1. Datei erstellen: `src/parse/meinequelle.ts`
2. Exportiere `parseMeineQuelleMail(body, sender, subject): ParsedInquiry`
3. In `src/commands/offer.ts` importieren und aufrufen (statt `parseWebsiteMail`)
4. Optional: `--source meinequelle` in `buildQuery` hinzufügen

**Tipp:** Parser sollen **nur** strukturieren. Validierung/Interaktion passiert in `offer.ts`.

---

## 5. Workflow-Schritte anpassen — `src/steps.ts`

```typescript
export const Step = {
  STATE: "state",
  FOLDER: "folder",
  DOC: "doc",
  DATA_BLOCK: "dataBlock",
  DOC_DATA: "docData",
  DOC_WRITE_BACK: "docWriteBack",
  PDF: "pdf",
  PDF_UPLOAD: "pdfUpload",
  CALENDAR_BLOCK: "calendarBlock",
  CALENDAR_PICKUP_RETURN: "calendarPickupReturn",
  DRAFT: "draft",
} as const;

export const STEP_ORDER: StepValue[] = [
  Step.STATE, Step.FOLDER, Step.DOC, Step.DATA_BLOCK,
  Step.DOC_DATA, Step.DOC_WRITE_BACK,
  Step.PDF, Step.PDF_UPLOAD,
  Step.CALENDAR_BLOCK, Step.CALENDAR_PICKUP_RETURN,
  Step.DRAFT
];
```

### Schritt entfernen/hinzufügen

1. In `Step` Enum ergänzen/entfernen
2. `STEP_ORDER` anpassen
3. In Commands (`offer.ts`, `finalize.ts`) `markStep(offer, Step.NEU)` aufrufen
4. `resume` in `index.ts` nutzt `STEP_ORDER` automatisch

---

## 6. Andere Provider (Google APIs ersetzen)

Alle Google-Calls sind in `src/google/` gekapselt. Interfaces:

| Modul | Export | Zweck |
|-------|--------|-------|
| `gmail.ts` | `createDraftWithPdf(gmail, input)` | Gmail Draft mit PDF |
| `drive.ts` | `createDocFromHtml`, `uploadPdf`, `ensureDateFolder` | Doc/PDF in Drive |
| `docs.ts` | `readDocument`, `insertTextAtStart`, `replaceTextRange` | Doc lesen/schreiben |
| `calendar.ts` | `createBlockEvent`, `createPickupReturnEvent` | Kalender-Termine |
| `folder.ts` | `ensureOfferFolder`, `mirrorPdfLocally` | Ordnerstruktur |
| `auth.ts` | `createOAuthClient`, `refreshAndPersistToken` | OAuth |

### Austausch-Strategie

1. Neue Datei `src/google/meinProvider.ts` mit gleichen Exports
2. In Commands Import ändern: `import { createDraftWithPdf } from "../google/meinProvider.js"`
3. Config für Credentials in `.env` / `config.json` ergänzen

---

## 7. Deployment

### Systemd Service (Linux)

```ini
# /etc/systemd/system/vermietung.service
[Unit]
Description=Vermietungs-Anfragen CLI
After=network-online.target

[Service]
Type=oneshot
User=vermietung
WorkingDirectory=/opt/vermietungs-anfragen
ExecStart=/usr/bin/pnpm start inquiries --q "Trigger"
Environment=PATH=/usr/bin:/usr/local/bin
EnvironmentFile=/opt/vermietungs-anfragen/.env

[Install]
WantedBy=multi-user.target
```

Timer für periodische Checks:

```ini
# /etc/systemd/system/vermietung.timer
[Unit]
Description=Check for new inquiries every 30min

[Timer]
OnBootSec=5min
OnUnitActiveSec=30min
Persistent=true

[Install]
WantedBy=timers.target
```

### Docker

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable pnpm && pnpm install --frozen-lockfile
COPY . .
RUN pnpm typecheck && pnpm test
ENTRYPOINT ["pnpm", "start"]
```

```bash
docker build -t vermietung .
docker run --env-file .env -v $(pwd)/state:/app/state -v $(pwd)/output:/app/output vermietung inquiries --q "Begriff"
```

### Fly.io / Railway / Render

- `fly.toml` / `railway.toml` mit `cmd: ["pnpm", "start", "inquiries", "--q", "..."]`
- Secrets via Dashboard setzen (`.env` Werte)
- Persistent Volume für `state/` und `output/`

---

## 8. Häufige Anpassungen — Quick Reference

| Was | Wo |
|-----|----|
| Andere MwSt (z.B. 7%) | `.env`: `DEFAULT_VAT_RATE=0.07` + `config.json` `pricing.depositVatRate` |
| Andere Währung | `template/assets/document.css` (Token `€` in Templates), `centsToEuros` in `pricing.ts` |
| Englische Templates | `template/*.html` kopieren → `angebot-mietvertrag-en.html`, Tokens anpassen |
| Mehrere Positionen Default | `config.json` `positionsTable.emptyRowsAllowed` erhöhen |
| Andere Datumsformat | `src/util/date.ts` + `template-map.json` `fields[].format="date"` |
| E-Mail Text ändern | `src/commands/finalize.ts` (Body-Array) |
| PDF Dateiname | `src/commands/finalize.ts` `attachmentName` |

---

## 9. Testing deiner Änderungen

```bash
# 1. Template-Check (Tokens, Assets)
pnpm test:templates

# 2. Unit Tests
pnpm test

# 3. TypeCheck
pnpm typecheck

# 4. Lint
pnpm lint

# 5. Render-Check (bei Template-Änderungen)
pnpm render template/angebot-mietvertrag.html /tmp/values.json /tmp/angebot.html /tmp/angebot.pdf
# Erwartung: 2 Seiten, s/w, Header-Gradient

# 6. Dry-Run durchlaufen
pnpm start offer --dry-run
pnpm start finalize A-261202-01 --dry-run
```

---

## 10. Troubleshooting

| Problem | Lösung |
|---------|--------|
| `Template token mismatch` | `pnpm test:templates` zeigt fehlende/überflüssige Tokens |
| `PDF 3 Seiten statt 2` | `.clauses li margin-bottom` in `document.css` reduzieren (1mm) |
| `OAuth 401 invalid_grant` | `.secrets/token.json` löschen, `pnpm auth:oauth` neu |
| `Drive 404` | `config.json` `drive.appFolderId` prüfen, `pnpm start setup` |
| `Calendar 403` | Calendar API enabled? `CALENDAR_ID` in `.env` korrekt? |
| `Gmail Draft nicht sichtbar` | `gmail.compose` Scope? `GMAIL_USER` = eigenes Konto? |

---

*Für grundlegende Architektur siehe [`ARCHITECTURE.md`](ARCHITECTURE.md).*