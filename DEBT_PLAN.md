# Technical Debt Implementation Plan

## Priorität 1 — Critical (zuverlässigkeit)

### 1.1 Retry Wrapper für Google APIs
- **Ziel**: Exponential backoff + 401 Token-Refresh für alle Google API Calls
- **Dateien**: `src/google/*.ts` (gmail, drive, docs, calendar)
- **Ansatz**: `withRetry(fn, { retries: 3, baseDelay: 500, maxDelay: 5000, on401: refreshToken })` Utility
- **Tests**: Unit test für Retry-Logik, Integration test mit Mock-Server

### 1.2 Step Enum / Const Object
- **Ziel**: 11 Magic Strings (`"state"`, `"folder"`, `"doc"`, `"dataBlock"`, `"docData"`, `"docWriteBack"`, `"pdf"`, `"pdfUpload"`, `"calendarBlock"`, `"calendarPickupReturn"`, `"draft"`) durch Type-safe Enum ersetzen
- **Dateien**: `src/commands/*.ts`, `src/state.ts`, `src/index.ts` (resume)
- **Ansatz**: `export const Step = { STATE: "state", FOLDER: "folder", ... } as const`

---

## Priorität 2 — Architecture (wartbarkeit)

### 2.1 Date Utilities zentralisieren
- **Ziel**: Alle Datums-Parsing/Formatierung in `src/util/date.ts`
- **Funktionen**: `germanDate`, `addDays`, `gmailDate`, `isoDate`, `nextDay`, `validDate`, `parseGermanDate`, `formatDateFolder`
- **Dateien**: `offer.ts`, `finalize.ts`, `calendar.ts`, `data.ts`, `expire.ts`, `storno.ts`, `drive-path.ts`

### 2.2 commandOffer aufsplitten
- **Ziel**: Reine Funktionen extrahieren → Unit-testbar
- **Extraktion**:
  - `buildOfferQuery(args, config)` → string (bereits vorhanden als `buildQuery`)
  - `parseInquiryMail(mail)` → ParsedInquiry (nutzt `parseWebsiteMail`)
  - `collectOfferInput(parsed, config)` → Promise<OfferInput> (interaktive Prompts)
  - `createOfferData(input, config)` → OfferData (reine Berechnung)
  - `persistOfferState(offer, steps)` → void (State + Drive + Doc)
- **Dateien**: Neue `src/commands/offer-steps.ts` oder `src/offer/builder.ts`

### 2.3 commandFinalize aufsplitten
- **Ziel**: Schritte isoliert testbar
- **Extraktion**:
  - `parseAndValidateDoc(docId, config)` → OfferData
  - `calculateTotals(data)` → OfferTotals
  - `renderAndUploadPdf(data, config, folderId)` → { pdfId, pdfLocalPath }
  - `createCalendarEvents(data, config)` → { blockEventId, pickupReturnEventId }
  - `createGmailDraft(data, pdf, config)` → draftId
  - `finalizeOffer(number, data, config)` → orchestriert alles

---

## Priorität 3 — Code Quality

### 3.1 Hardcoded Values in Config
- `ABHOLORT` → `config.json` / `.env` (`DEFAULT_PICKUP_LOCATION`)
- Playwright-Pfad → `config.json` / `.env` (`PLAYWRIGHT_PROJECT_PATH`)

### 3.2 Sync File I/O → Async
- `src/state.ts`: `readJson`/`writeJson` auf `fs.promises` umstellen

### 3.3 Error Handling vereinheitlichen
- `Result<T, E>` Type einführen (`type Result<T, E> = { ok: true, value: T } | { ok: false, error: E }`)
- `parseDataBlock`, `validateFields`, `eurosToCents` etc. auf Result umstellen

### 3.4 Dead Code entfernen
- `htmlAssetDir` in `pdf.ts` (ungenutzt)
- Kommentar `// (drive-path import removed...)` in `offer.ts`

### 3.5 Template Token Validation automatisieren
- `check-templates.mjs` erweitert: Tokens aus HTML extrahieren → mit `placeholders.json` + `template-map.json` abgleichen

---

## Priorität 4 — Testing

### 4.1 Integration Test: Happy Path
- `offer` (dry-run) → Doc manuell editieren (simuliert) → `finalize` (dry-run) → PDF/Calendar/Draft prüfen
- Mock Google APIs mit `nock` oder MSW

### 4.2 Error Path Tests
- `confirm`, `storno`, `invoice`, `protocol`, `expire` Commands
- Ungültige Datenblöcke, fehlende Tokens, API-Fehler

---

## Umsetzung Reihenfolge

1. **Step Enum** (schnell, hohes Nutzen/Risiko-Verhältnis)
2. **Retry Wrapper** (kritisch für Produktion)
3. **Date Utils** (Fundament für weitere Refactorings)
4. **Hardcoded Values** (einfach, sofortige Verbesserung)
5. **commandOffer/commandFinalize Split** (größere Refactorings)
6. **Async State I/O**
7. **Error Handling / Result Type**
8. **Tests erweitern**

---

## Definition of Done pro Task
- [ ] Code implementiert
- [ ] `pnpm test:templates && pnpm test && pnpm typecheck && pnpm lint` grün
- [ ] Bei Template-Änderungen: Render-Check 2/1/1 Seiten
- [ ] Commit mit conventional message (`refactor:`, `feat:`, `fix:`)