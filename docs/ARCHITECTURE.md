# Architecture Overview

High-level Struktur für Forker, die den Code verstehen wollen.

---

## Module & Datenfluss

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLI (index.ts)                           │
│  Commands: auth, doctor, setup, inquiries, inspect, offer,     │
│            finalize, confirm, storno, invoice, protocol,       │
│            expire, status, resume, template                     │
└──────────────────────────┬──────────────────────────────────────┘
                           │
         ┌─────────────────┼─────────────────┐
         ▼                 ▼                 ▼
┌──────────────────┐ ┌───────────────┐ ┌──────────────────┐
│  Google APIs     │ │  State        │ │  Templates       │
│  (src/google/)   │ │  (src/state/) │ │  (template/)     │
└────────┬─────────┘ └───────┬───────┘ └────────┬─────────┘
         │                   │                   │
         │         ┌─────────┴─────────┐        │
         │         ▼                   ▼        │
         │  ┌──────────┐          ┌──────────┐   │
         │  │ offers.json│          │ counter.json│   │
         │  └──────────┘          └──────────┘   │
         │                                       │
         ▼                                       ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Offer Pipeline                                │
│                                                                 │
│  parse/website.ts  ──►  offer/pricing.ts  ──►  offer/data.ts   │
│  (Parser + Freitext-     │                    │              │
│   Sicherheitsnetz)       │                    │              │
│       ▲                  ▼                    ▼              │
│  Agent/LLM liefert     cents/Euro,           OfferData         │
│  strukturierte         VAT, totals           (fields,          │
│  Positionen optional                        positionen,        │
│  via --positions-file                        totals)          │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ▼
              ┌────────────────────────┐
              │  offer/render.ts       │
              │  renderOfferHtml()     │
              │  - Token Replace       │
              │  - POSITIONEN Rows     │
              └───────────┬────────────┘
                          │
              ┌───────────┴────────────┐
              ▼                        ▼
        HTML (output/)           Google Doc
        (Template + Data)        (via Drive API)
                          │
              ┌───────────┴────────────┐
              ▼                        ▼
        PDF (Playwright)         Calendar Events
        (A4, 2/1/1 pages)        (2 Events)
                          │
                          ▼
                   Gmail Draft
                   (PDF Attachment)
```

---

## Core Types (`src/domain.ts`)

```typescript
// Eingehende Anfrage
interface Inquiry { gmailId, source, sender, subject, name, email, address, ... }

// Preiskalkulation (alles in Cent, VAT in Basispunkten)
interface PricedPosition { description, quantity, unit, vatBasisPoints, netCents, grossCents, priceInput }

// Summen
interface OfferTotals { nettoCents, mwstCents, bruttoCents, gesamtCents }

// Der EINE Datensatz für beide PDF-Seiten
interface OfferData { fields: OfferFieldValues, positionen: PricedPosition[], totals: OfferTotals }

// Persistierter State pro Angebot
interface OfferState {
  number, gmailId, inquiry, positions[], status,
  docId?, driveFolderId?, pdfId?, draftId?,
  calendarAllDayEventId?, calendarPickupReturnEventId?,
  offerData?, dataBlock?, completedSteps[]
}
```

---

## Commands — Verantwortlichkeiten

| Command | Phase | Schreibt | Liest |
|---------|-------|----------|-------|
| `auth` | Setup | Token/Secret (lokal) | OAuth Client |
| `doctor` | Setup | — | Config/Env/Tokens (read-only) |
| `setup` | Setup | Drive-App-Ordner-ID in config | Drive |
| `inquiries` | Search | — | Gmail (read-only) |
| `inspect` | Search | — | Gmail (raw) |
| `offer` | Prepare | State, Drive Folder, Doc, DataBlock | Gmail, Catalog, optional `--positions-file` |
| `finalize` | Finalize | Doc ([ber]), PDF, Drive, Calendar, Draft, State | Doc, State |
| `confirm` | Lifecycle | Calendar (rename), State | State |
| `storno` | Lifecycle | Invoice PDF, Drive, Draft, State | State |
| `invoice` | Lifecycle | Invoice PDF, Drive, Draft, State | State |
| `protocol` | Lifecycle | Protocol PDF, Drive, State | State |
| `expire` | Lifecycle | — | State (read-only) |
| `status` | Info | — | State |
| `resume` | Info | — | State (zeigt fehlende Schritte) |
| `template` | Info | — | Template/Schema |

**Prinzip:** Jeder Command ist eigenständig, nutzt gemeinsame Utils (`state.ts`, `google/*`, `offer/*`). Der Agent liest den Mailverlauf und liefert strukturierte Positionen; die Commands bleiben deterministisch.

---

## Google API Wrapper (`src/google/`)

Alle Calls laufen über `withRetry()` (exponential backoff, 401 auto-refresh).

| Modul | Haupt-Exports |
|-------|---------------|
| `auth.ts` | `createOAuthClient()`, `refreshAndPersistToken()`, `SCOPES` |
| `gmail.ts` | `searchInquiries()`, `readMessage()`, `createDraftWithPdf()` |
| `drive.ts` | `createDocFromHtml()`, `uploadPdf()`, `ensureDateFolder()` |
| `docs.ts` | `readDocument()`, `insertTextAtStart()`, `replaceTextRange()` |
| `calendar.ts` | `createBlockEvent()`, `createPickupReturnEvent()`, `patchEventSummary()` |
| `folder.ts` | `ensureOfferFolder()`, `mirrorPdfLocally()` |
| `retry.ts` | `withRetry(fn, auth, options)` |

**Austausch:** Neue Datei mit gleichen Exports → Imports in Commands ändern.

---

## Offer Pipeline Details

### 1. Parsing (`src/parse/website.ts`)
- `stripHtml()` → Plain Text
- `parseWebsiteMail()` → `ParsedInquiry` (Label-basiert, Web3Forms-spezifisch)
- `parseWishlistPositions()` → Katalog-Items mit Preisen

### 2. Pricing (`src/offer/pricing.ts`)
- **Alles in Cent** (Integer), VAT in **Basispunkten** (1900 = 19%)
- `eurosToCents()`, `centsToEuros()` — `Result<number, string>`
- `netFromGross()`, `grossFromNet()` — kaufmännisch gerundet
- `priceFromInput(net, gross, vat, label)` — prüft Konsistenz (max 1 Cent Diff)
- `totalsFor()` — Summen aus Zeilen, MwSt = Differenz

### 3. Data Block (`src/offer/data.ts`)
- `parseDataBlock(docText, schema, vatBp)` → `ParseResult { data?, errors[] }`
- Liest: `EINGABE` (Felder), `POSITIONEN` (Tabelle), ignoriert `BERECHNET`
- `[ber]` Prefix = berechnete Zelle (wird überschrieben)
- `serializeDataBlock(data, schema)` → neuer Block für Doc
- `updateCalculatedInBlock(text, data, schema)` — **nur** `[ber]` Zellen ersetzen

### 4. Rendering (`src/offer/render.ts`)
- `renderOfferHtml(template, data)` → String-Replace aller `{{TOKEN}}`
- `{{POSITIONEN}}` → `<tr>` via `positionRows()` (inkl. Kaution-Zeile)
- `escapeHtml()` für alle Werte außer `POSITIONEN`

---

## State Persistence (`src/state.ts`)

- `state/offers.json` — Array `OfferState[]`, Key = `number`
- `state/counter.json` — `{ date: "YYMMDD", last: N }` für `A-YYMMDD-NN`
- **Async** via `fs.promises` (`readJson`, `writeJson`)
- `upsertOffer()` — ersetzt oder fügt hinzu
- `markStep()` — `completedSteps.push(step)` (idempotent)
- `nextOfferNumber()` — inkrementiert Counter pro Tag

---

## PDF Generation (`src/pdf.ts`)

- Playwright (Chromium) via **Website-Projekt** (`createRequire`)
- `renderPdf(htmlPath, pdfPath, playwrightProjectPath)` → `Buffer`
- `@page { size: A4; margin: 15mm }`, `preferCSSPageSize: true`
- `copyAssets(src, dest)` → `output/assets/` (CSS, Logo, Fonts)

---

## Error Handling (`src/result.ts`)

```typescript
type Result<T, E> = { ok: true, value: T } | { ok: false, error: E };
```
- Parsing/Validation → `Result` (keine Exceptions für erwartbare Fehler)
- Programmer Errors / Unerwartet → `throw Error`
- `map`, `flatMap`, `combine`, `fromPromise`, `fromThrowable` Helpers

---

## Workflow Steps (`src/steps.ts`)

```typescript
const Step = {
  STATE, FOLDER, DOC, DATA_BLOCK,
  DOC_DATA, DOC_WRITE_BACK,
  PDF, PDF_UPLOAD,
  CALENDAR_BLOCK, CALENDAR_PICKUP_RETURN,
  DRAFT
} as const;

const STEP_ORDER = [STATE, FOLDER, DOC, DATA_BLOCK, ...];
```
- Type-safe Enum (keine Magic Strings)
- `resume` nutzt `STEP_ORDER` für Missing-Steps

---

## Config System (`src/config.ts`)

- `EnvSchema` (Zod) → `.env` Validierung + Defaults
- `ConfigSchema` (Zod) → `config.json` Validierung + Defaults
- `loadConfig()` merged beide → `AppConfig` mit `paths` (aufgelöste Pfade)

---

## Testing

| Test | Fokus |
|------|-------|
| `pricing.test.ts` | Cent-Parsing, Netto/Brutto, VAT, Summen |
| `doc-data.test.ts` | Datenblock Parse/Serialize/Update |
| `parse-website.test.ts` | Web3Forms HTML → ParsedInquiry |
| `catalog.test.ts` | Produkt-Suche, Preis-Vorschläge |
| `state.test.ts` | Counter, Upsert, Steps |
| `drive-path.test.ts` | WSL/Windows Pfade, Datumsordner |
| `finalize.test.ts` | Full Flow (Mock Google APIs) |
| `render-offer.test.ts` | Token Replace, Page Count (Playwright) |
| `template.test.ts` | Token/Asset Check |

---

## Extension Points (für Forker)

| Was | Wie |
|-----|-----|
| **Neuer Parser** | `src/parse/mein.ts` → `ParsedInquiry` zurückgeben |
| **Andere Mail-API** | `src/google/meinMail.ts` → `createDraftWithPdf()` |
| **Anderer Kalender** | `src/google/meinCal.ts` → `createBlockEvent()` |
| **Anderer Cloud Storage** | `src/google/meinDrive.ts` → `uploadPdf()`, `createDocFromHtml()` |
| **Zusätzliche Felder** | `template-map.json` + `domain.ts` `OfferFieldKey` |
| **Neuer Workflow-Schritt** | `steps.ts` + `markStep()` in Command |
| **Andere Währung/Format** | `pricing.ts` `centsToEuros()` + Template Tokens |
| **i18n Templates** | `template/angebot-EN.html` + `renderOfferHtml` Locale-Param |

---

## Nicht-Ziele (Out of Scope)

- Plugin-System / Runtime-Extension
- Web-UI / Dashboard
- Multi-Tenancy
- Automated Scheduler (nutze systemd/cron)
- Real-time Collaboration

---

*Für Customization-Guide siehe [`CUSTOMIZATION.md`](CUSTOMIZATION.md).*