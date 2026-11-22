# Vermietungs-Anfragen – Umsetzungsplan

Stand: 22.11.2026 · Ziel: Aus eingehenden Anfragen (Gmail: Website-Formular, Kleinanzeigen, direkte Kundenmails) kontrolliert Angebote erstellen – niemals unbeaufsichtigt.

## 1. Ziel

Ein interaktives CLI-Tool in zwei Phasen:

**`offer` (Vorbereitung):**

1. die passende Anfrage in Gmail findet (ich bestätige die Auswahl),
2. die Anfrage in strukturierte Angebotsdaten überführt (ich korrigiere),
3. **Anmiet- und Rückgabezeit (Datum + Uhrzeit)** erfragt,
4. eine Angebotsnummer nach `A-JJMMTT-NN` vergibt (lokaler Zähler),
5. im Drive-Ordner mit Abholdatum ein **Google Doc** anlegt, dessen Datenblock ich von Hand ergänze.

**`finalize` (Abschluss):**

6. den Datenblock aus dem Doc liest und daraus **alle** Werte für Angebot und Vertrag ableitet (Doc = Master),
7. HTML/PDF nach `Ang-<Kunde>-<Technik>-<dd.MM.yyyy>` rendert und hochlädt,
8. **zwei Kalendertermine** mit den finalen Zeiten anlegt: ganztägiger `Block …` und zeitlicher `Abholung/Rückgabe …`,
9. einen **Gmail-Entwurf** mit PDF-Anhang erstellt (kein Versand).

Danach: auf expliziten Befehl Termine bei Zusage umbenennen, Storno-/Norm-Rechnungen nur auf Anfrage.

Es gibt keinen Scheduler. Das Angebot ist eine **Reservierung**; der **verbindliche Vertrag und die Zahlung von Miete + Kaution erfolgen bei Abholung vor Ort**. Eine Überweisung vorab ist möglich, gilt aber ausdrücklich nur als Vorauszahlung, nicht als Annahme.

## 2. Ist-Analyse

| Bereich | Befund |
| --- | --- |
| Anfragequelle Website | `ContactForm.astro:8` setzt den Betreff `Neue Anfrage von soundundlicht-stuttgart.de`; Versand über Web3Forms an `holger.kampffmeyer+dj@gmail.com`. Felder u. a. `Miettermin`, `Anlass`, `Straße`, `Hausnummer`, `PLZ`, `Stadt`, `Gewünschte Technik`, `name`, `email`, `Telefonnummer`, `Weitere Informationen`, `Merkliste` – **keine Uhrzeiten**. |
| Anfragequelle Kleinanzeigen | Unstrukturierte Mail; Absender-/Betreffmuster wird an einer echten Mail verifiziert (`inspect`). |
| Vermietungskatalog | 27 YAML-Dateien in `soundundlicht-stuttgart.de/src/content/products/`; Feed `dist/marketplace.json` mit `slug`, `title`, `price`, `priceValue`. Preise sind „ab …“ → Vorschlag, manuelle Bestätigung. |
| Google Drive | `GOOGLE_DRIVE_PATH="G:/Meine Ablage/DJ Gewerbe"` in `.env`; `Meine Ablage` = My Drive/root der API. Root wird pfadgenau unter `root` aufgelöst, nicht global nach Namen. In WSL meist nicht gemountet → lokale PDF-Spiegelung nur bei vorhandenem `/mnt/g/…`. Ordner `dd.MM.yyyy` = Abholdatum. |
| Vorlagen | Frühere Angebote in `PA Vermietung`; Bedingungen aus `Text-Vermietung.txt`, `Vermietung-LD Maui 28 G3.txt`, `Vermietung-JBL-Partybox.txt`. Neu: HTML-Templates in `template/`. |
| Kalender | Bisher manuell: `Block <Mieter> <Technik>` → `Vermietung …`. Neu zusätzlich mit Uhrzeiten. |
| Authentifizierung | OAuth-Client und Token lokal in `.secrets/`; Anleitung in `docs/oauth-setup.md`. Die Docs-API läuft über den bestehenden `drive`-Scope, kein neuer Scope nötig. |

## 3. Getroffene Entscheidungen

| Punkt | Entscheidung |
| --- | --- |
| API-Zugriff | Google-APIs (Gmail, Drive, Docs, Calendar), OAuth-Installed-App, Refresh-Token lokal. |
| Bedienung | Interaktives CLI; ein Review-Screen statt vieler Einzelfragen; jede schreibende Aktion bestätigungspflichtig. |
| Angebotsnummer | `A-JJMMTT-NN`, Zähler in `state/counter.json`; Rechnungen `R-JJMMTT-NN`. |
| Vertragsschluss | Ausschließlich bei Abholung vor Ort durch Übergabe + Zahlung; **kein** Abschluss per E-Mail oder Fernabsatz. Überweisung vorab = Vorauszahlung. |
| Zeiten | CLI fragt Abhol-/Rückgabedatum und -uhrzeit ab; Default `17:00` / Folgetag `12:00`. Rückgabeort = Abholort. |
| Zahlung vor Ort | Bar, PayPal vor Ort, optional Überweisung vorab (als Vorauszahlung). |
| Stornierung | Bis 48 h vor Abholung kostenfrei, danach 80 % des Mietpreises, No-Show 100 %; Einzug per Storno-Rechnung; Gegenbeweis/anderweitige Vermietung angerechnet. |
| PDF | Text/Inhalte durchgehend s/w via `.page--mono` (Angebot + Vertrag, Rechnung, Protokoll); nur der Header-Trennbalken behält einen dezenten, im Graustufendruck kontrastreichen Farbverlauf. Keine separate Archiv-PDF. |
| Doc-Master | Das Google Doc ist Master der Angebotsdaten. Oben ein maschinenlesbarer Datenblock mit klar getrennten Bereichen `EINGABE`, `POSITIONEN` und `BERECHNET`; `TECHNIK`/`BETREFF` werden aus der ersten Position abgeleitet und nicht doppelt eingegeben. `finalize` aktualisiert nur `[ber]`-Zellen. |
| Trigger | `offer` = Vorbereitung ohne PDF/Entwurf/Termine; `finalize <nr>` = Daten übernehmen, PDF, Termine, Entwurf. |
| Vertrag | Schlanke 8 Klauseln + Unterschriftenzeilen + optionales s/w-Übergabeprotokoll. Keine externe Rechtsprüfung; Widerrufsbelehrung entfällt bei Vertragsschluss vor Ort. |
| Kalender | Zwei Termine: ganztägig `Block …` und zeitlich `Abholung/Rückgabe …` von Anmiet- bis Rückgabezeit. |
| Preise | Katalogpreis (`priceValue`, Endkundenpreis) als **Brutto**-Vorschlag. Pro Position ist entweder Netto oder Brutto einzugeben, das andere wird berechnet; MwSt = Brutto − Netto. `DEFAULT_VAT_RATE=0.19` aus `.env` ist einzige MwSt-Quelle, Kaution 0 %. Cent-genaue Integer-Rechnung, keine neue Dependency. |
| Mail-Suche | `--date` = Eingangsdatum (Europe/Berlin), `--q` = Freitext; bei jedem Treffer Bestätigung; Suche rein lesend. |

## 4. Projektstruktur

```text
vermietungs-anfragen/
├── PLAN.md                        dieser Plan
├── docs/oauth-setup.md            Google-Cloud-/OAuth-Anleitung
├── .env.example / .env            Variablen (keine Secrets im Repo)
├── config.json                    nicht-geheime Einstellungen
├── config/template-map.json       Platzhalter → Google-Doc-Regeln
├── template/
│   ├── angebot-mietvertrag.html   Angebot + Mietvertrag, beide s/w, 2 A4-Seiten
│   ├── rechnung.html              Rechnung, s/w, 1 Seite
│   ├── uebergabeprotokoll.html    optional, s/w, 1 Seite
│   ├── placeholders.json          Token-Dokumentation
│   └── assets/                    CSS, Logo, Schriften
├── .secrets/                      client_secret.json, token.json (gitignored)
├── state/                         counter.json, offers.json, prices.json (gitignored)
└── src/
    ├── index.ts                   Command-Dispatcher
    ├── cli.ts / config.ts / state.ts / prompt.ts / pdf.ts
    ├── google/{auth,gmail,drive,drive-path,folder,docs,calendar}.ts
    ├── parse/website.ts
    ├── offer/{catalog,times,data,pricing,render}.ts
    └── commands/{offer,finalize}.ts
```

## 5. Einrichtung

1. `docs/oauth-setup.md` befolgen; `client_secret.json` nach `.secrets/`.
2. `pnpm install`.
3. `pnpm start auth` → Browser-Consent, `token.json` lokal.
4. `pnpm start doctor` → prüft OAuth, Config, Tokens, Assets, Katalog, Drive-Ordner.
5. `pnpm start setup` → Drive-IDs ermitteln und in `config.json` schreiben.
6. `pnpm start template inspect` → Tokens und Assets anzeigen.

## 6. CLI-Spezifikation

### 6.1 Mail finden (rein lesend)

```text
inquiries [--date TT.MM.JJJJ] [--q "Begriff"] [--source website|kleinanzeigen|direct] [--last N]
inspect <nr>
```

`--date` → `after:/before:` in Europe/Berlin; `--q` wird maskiert; `--source website` nutzt den Betrefffilter; Kleinanzeigen nutzt konfigurierbare Absender. Ausgabe: nummerierte Liste. `0` bricht ab. Nichts wird als gelesen markiert.

### 6.2 Angebot vorbereiten (`offer`)

```text
offer [--date ...] [--q ...] [--source ...] [--id <gmailId>] [--dry-run]
```

1. Mail auswählen und bestätigen (bekannte Gmail-IDs aus State werden übersprungen).
2. Parser: Struktur für Website, Heuristik + Korrektur für Kleinanzeigen. Anzeige als JSON.
3. **Zeiten:** `Abholdatum`, `Abholuhrzeit`, `Rückgabedatum`, `Rückgabuhrzeit` abfragen; Default aus `{{MIETTERMIN}}` 17:00 / Folgetag 12:00.
4. Katalogabgleich: `priceValue` als **Brutto**-Vorschlag in die Positionstabelle, manuelle Bestätigung.
5. Review-Screen mit Kundendaten, Zeiten, Positionen, Preisen, Nummer und den geplanten Schritten; erst danach schreiben.
6. Nummer vergeben, Status `vorbereitet`, `state/offers.json` nach jedem Schritt aktualisieren.
7. Datumsordner `dd.MM.yyyy` (Abholdatum) unter dem aus `GOOGLE_DRIVE_PATH` gelösten Root anlegen, ID und Pfad im State speichern; lokalen Ordner nur bei erreichbarem Mount erstellen. HTML füllen (escapen) und per Drive-HTML-Import als Google Doc in diesem Ordner anlegen. Oben den Datenblock mit den Bereichen `EINGABE` (vom Menschen prüfen), `POSITIONEN` (`Beschreibung | Menge | Einheit | MwSt % | Netto | Brutto`, Netto **oder** Brutto) und `BERECHNET` (`[ber]`, nicht ändern) einfügen. `TECHNIK` und `BETREFF` entfallen als Eingabefelder; sie entstehen aus der ersten Position.
8. Doc-Link ausgeben: „Datenblock bearbeiten, dann `finalize <nr>`."

**Keine PDF, kein Gmail-Entwurf, keine Kalendertermine.** `--dry-run` zeigt den geplanten Doc-Inhalt ohne Writes.

### 6.2a Angebot abschließen (`finalize`)

```text
finalize <angebotsnummer> [--dry-run]
```

1. Datenblock aus dem Google Doc lesen (Docs API, bestehender `drive`-Scope), Felder validieren.
2. Preise berechnen: genau eine Preisspalte ist Eingabe; Netto/Brutto und MwSt daraus ableiten (Cent-Integer, MwSt = Brutto − Netto). Kaution 0 %.
3. Diff zum bisherigen Stand anzeigen und bestätigen; Doc ist Master.
4. State aktualisieren; `[ber]`-Zellen und Summen im Doc aktualisieren – niemals vom Menschen ausgefüllte Zellen.
5. Aus **einem** Datensatz HTML/PDF für Angebot + Vertrag rendern, PDF in den **im State gespeicherten** Datumsordner hochladen und bei erreichbarem Mount lokal spiegeln. Eine Datumskorrektur im Doc verschiebt das PDF nicht.
6. Zwei Kalendertermine mit den finalen Zeiten anlegen bzw. per gespeicherter ID aktualisieren (§6.3).
7. Gmail-Entwurf mit PDF; Text ohne „Vorkasse gilt als Annahme", stattdessen Hinweis auf Reservierung und Vertragsschluss vor Ort.
8. Status `angebot`, `finalizedAt`; Teilfehler über `completedSteps` + `resume <nr>`.

`--dry-run` liest das Doc, zeigt Daten/Diff und geplante Calls, schreibt nichts.

### 6.3 Kalender

- Termin A: ganztägig am Abholdatum, `Block {mieter} {technik}`, Beschreibung: Angebotsnummer + `reserviert bis …`.
- Termin B: `Abholung/Rückgabe {mieter} {technik}`, Start = Abholdatum + Uhrzeit, Ende = Rückgabedatum + Uhrzeit (Europe/Berlin).
- Beide IDs im State; `expire` listet Blöcke, deren Reservierung abgelaufen ist.

### 6.4 Zusage / Storno / Rechnung / Protokoll

```text
confirm <angebotsnummer>            # A → Vermietung …; B → Vermietung … (Abholung/Rückgabe)
storno <angebotsnummer> [--grund]   # Storno-Rechnung über 80 %/100 % + Entwurf, Status storniert
invoice <angebotsnummer> [--dry-run] # Norm-Rechnung, nur auf Kundenwunsch, Bankdaten aus .env
protocol <angebotsnummer>           # optionales s/w-Übergabeprotokoll
status [<angebotsnummer>]           # Lifecycle anzeigen
resume <angebotsnummer>             # fehlgeschlagene Schritte wiederholen
expire                              # abgelaufene Reservierungen anzeigen
doctor                              # Vorabprüfung ohne Writes
```

Rechnungspflicht bei Firmenkunden (§ 14 UStG) wird im Parser erkannt und als Hinweis angezeigt; Erzeugung bleibt bestätigungspflichtig.

### 6.5 Dokumentdesign

| Rolle | Wert |
| --- | --- |
| Seitenhintergrund | `#ffffff` (auch im Druck), alle Seiten durchgehend s/w |
| Text / gedämpft | `#111111` / `#475569` |
| Rahmen | `#94a3b8` |
| Schriften | Josefin Sans (Überschriften), Inter (Fließtext) |
| Akzentlinie | dezenter Farbverlauf `#1e40af → #2563eb → #22c55e` im Header-Trennbalken; im s/w Druck durch Helligkeitsunterschied sichtbar |

**Alle** `<main class="page …">` tragen `page--mono` (Angebot, Vertrag, Rechnung, Protokoll). Die CSS-Design-Tokens bleiben zentral in `template/assets/document.css`; `.page--mono` überschreibt Text-/Rahmenfarben, invertiert das Logo und entfernt den Verlauf bei `h1`, behält aber den Farbverlauf im Trennbalken. Die Überschriften sind auf 18 pt reduziert; Anlass und Technik stehen nicht doppelt in der Angebots-Kachel. Druck: Chromium, A4, `print-color-adjust: exact`. `{{POSITIONEN}}` wird durch `<tr>`-Zeilen ersetzt.

## 7. Konfiguration

- `.env`/`.env.example`: Credentials-Pfade, Gmail-Filter, Zeitzone, Katalogpfad, Template-Pfade, Bankdaten (nur lokal), Defaultzeiten, `GOOGLE_DRIVE_PATH="G:/Meine Ablage/DJ Gewerbe"`, `DEFAULT_VAT_RATE=0.19` als einzige MwSt-Quelle.
- `config.json`: Drive-IDs, Terminvorlagen, `reservationDays: 7`, `defaultPickupTime: "17:00"`, `defaultReturnTime: "12:00"`, `paymentMethods`, `prepaymentIsAcceptance: false`, `invoiceOnlyOnRequest: true`. Kein `vatRate`.
- `config/template-map.json`: Eingabefelder, Abschnittsüberschriften, Positionstabelle, `[ber]`-Präfix und berechnete Summen für den Doc-Datenblock.
- `state/`: `counter.json`, `offers.json`, `prices.json` – gitignored.
- `.secrets/`: `client_secret.json`, `token.json` – gitignored.

## 8. Sicherheits- und Qualitätsregeln

- Keine Scheduler/Hintergrundläufe; nie automatischer Mailversand, nur Entwürfe.
- Jede schreibende Aktion mit Rückfrage; `--dry-run` ohne Writes.
- Rechnung nur auf Anfrage; Bankdaten nie im Repo.
- Idempotenz: Nummer/Gmail-ID/Zieldateien werden geprüft; Status nach jedem Schritt speichern.
- Keine Secrets in `config.json` oder Tests.

## 9. Offene Punkte

- Exaktes Kleinanzeigen-Absenderpattern an echter Mail verifizieren.
- [x] Web3Forms-HTML anhand echter anonymisierter Fixture validiert (`tests/fixtures/web3forms-tatjana-anonymized.html`, `tests/parse-website.test.ts`).
- Bankverbindung einmalig lokal in `.env` pflegen.
- Gerichtsstand Stuttgart und Reservierungsdauer 7 Tage sind Annahmen.

## 10. Teststrategie

| Testdatei | Inhalte |
| --- | --- |
| `tests/template.test.ts` | Token-/Asset-Check, alle Seiten `page--mono`, 8 Klauseln, Unterschriften, Formulierung zum Vertragsschluss vor Ort. |
| `tests/pricing.test.ts` | Cent-Integer, Netto/Brutto in beide Richtungen, MwSt = Brutto − Netto, Kaution 0 %, german Format. |
| `tests/doc-data.test.ts` | Datenblock lesen, `[ber]` ignorieren, gezielt zurückschreiben, Validierung. |
| `tests/render-offer.test.ts` | Beide Seiten aus einem Datensatz, HTML-Escaping, Positionen inkl. Kaution, keine offenen Tokens. |
| `tests/finalize.test.ts` | Gemockte Google-Clients: Dry-Run ohne Writes, PDF im gespeicherten Ordner, lokale Spiegelung, zwei Termine, genau ein Entwurf, kein Versand. |
| `tests/drive-path.test.ts` | Windows-/WSL-Pfad, „Meine Ablage“ als Root, Datumsformat, Pfadverkettung. |
| `tests/drive-folder.test.ts` | Root-Auflösung unter `root`, formatierter Datumsordner, lokale PDF-Spiegel nur bei Mount. |

Zusätzlich `pnpm test:templates`, `pnpm test`, `pnpm typecheck`, `pnpm lint` und PDF-Rendercheck via `pnpm render` (Seitenzahl 2/1/1, Text **alle** Seiten s/w, Header-Trennbalken mit sichtbarem Farbverlauf). Abschließend Dry-Run mit echter Mail.

## 11. Umsetzungsreihenfolge

- [x] Plan, Env-/Config-Vorlagen, `.gitignore`, Git-Initialisierung
- [x] Template-Ordner mit Angebot+Mietvertrag, Rechnung, Design-Assets und Token-Doku
- [x] Finale Entscheidungen: Vertragsschluss vor Ort, Zeiten, Storno, durchgehend s/w, Kalender-Doppeltermin
- [x] HTML-Templates und CSS auf finale Tokens/8 Klauseln/s/w umbauen
- [x] Übergabeprotokoll-Template ergänzen
- [x] Config/Env um Defaults, Zahlungsarten, Reservierungstage und `DEFAULT_VAT_RATE` ergänzen
- [x] Token-Check, Vitest-Template-Test, ESLint und Typecheck eingerichtet (grün)
- [x] PDF-Render geprüft: 2 / 1 / 1 Seiten, alle Seiten s/w
- [x] Datenmodell, Preislogik, Datenblock-Parser/Renderer inkl. Tests (43 grün)
- [x] Drive-Pfad aus `.env`, Datumsordner, stabile Ordner-ID im State, lokale PDF-Spiegel optional
- [x] Grundgerüst CLI + Auth + `setup` + `inspect` + `doctor`
- [x] Mail-Suche, Website-Parser, Nummerierung, Katalogabgleich, Zeiten
- [x] `offer`: Review, State, Google Doc mit Datenblock (ohne PDF/Entwurf/Termine)
- [x] `finalize`: Doc lesen, `[ber]` zurückschreiben, PDF, zwei Termine, Entwurf
- [ ] Google-Cloud-Projekt und OAuth nach Anleitung abschließen
- [x] `confirm`, `storno`, `invoice`, `protocol`, `expire` implementiert
- [x] Dry-Run und Reallauf mit echter Mail und echtem Doc
