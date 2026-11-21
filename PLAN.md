# Vermietungs-Anfragen – Umsetzungsplan

Stand: 21.11.2026 · Ziel: Aus eingehenden Anfragen (Gmail: Website-Formular, Kleinanzeigen, direkte Kundenmails) kontrolliert Angebote erstellen – niemals unbeaufsichtigt.

## 1. Ziel

Ein interaktives CLI-Tool, das auf meinen Trigger hin:

1. die passende Anfrage in Gmail findet (ich bestätige die Auswahl),
2. die Anfrage in strukturierte Angebotsdaten überführt (ich korrigiere),
3. **Anmiet- und Rückgabezeit (Datum + Uhrzeit)** erfragt und in Angebot + Vertrag schreibt,
4. eine Angebotsnummer nach `A-JJMMTT-NN` vergibt (lokaler Zähler),
5. in Google Drive einen Ordner mit dem Abholdatum anlegt und ein Google Doc + PDF nach `Ang-<Kunde>-<Technik>-<dd.MM.yyyy>` erzeugt,
6. **zwei Kalendertermine** anlegt: ganztägiger `Block …` und zeitlicher `Abholung/Rückgabe …`,
7. einen **Gmail-Entwurf** mit PDF-Anhang erstellt (kein Versand),
8. auf expliziten Befehl die Termine bei Zusage umbenennt,
9. Storno- und Norm-Rechnungen nur auf expliziten Befehl erzeugt.

Es gibt keinen Scheduler. Das Angebot ist eine **Reservierung**; der **verbindliche Vertrag und die Zahlung von Miete + Kaution erfolgen bei Abholung vor Ort**. Eine Überweisung vorab ist möglich, gilt aber ausdrücklich nur als Vorauszahlung, nicht als Annahme.

## 2. Ist-Analyse

| Bereich | Befund |
| --- | --- |
| Anfragequelle Website | `ContactForm.astro:8` setzt den Betreff `Neue Anfrage von soundundlicht-stuttgart.de`; Versand über Web3Forms an `holger.kampffmeyer+dj@gmail.com`. Felder u. a. `Miettermin`, `Anlass`, `Straße`, `Hausnummer`, `PLZ`, `Stadt`, `Gewünschte Technik`, `name`, `email`, `Telefonnummer`, `Weitere Informationen`, `Merkliste` – **keine Uhrzeiten**. |
| Anfragequelle Kleinanzeigen | Unstrukturierte Mail; Absender-/Betreffmuster wird an einer echten Mail verifiziert (`inspect`). |
| Vermietungskatalog | 27 YAML-Dateien in `soundundlicht-stuttgart.de/src/content/products/`; Feed `dist/marketplace.json` mit `slug`, `title`, `price`, `priceValue`. Preise sind „ab …“ → Vorschlag, manuelle Bestätigung. |
| Google Drive | `G:\Meine Ablage\DJ Gewerbe` ist eine Drive-for-Desktop-Freigabe, in WSL nicht unter `/mnt/g` erreichbar → Drive-API. Ordner `dd.MM.yyyy` = Abholdatum. |
| Vorlagen | Frühere Angebote in `PA Vermietung`; Bedingungen aus `Text-Vermietung.txt`, `Vermietung-LD Maui 28 G3.txt`, `Vermietung-JBL-Partybox.txt`. Neu: HTML-Templates in `template/`. |
| Kalender | Bisher manuell: `Block <Mieter> <Technik>` → `Vermietung …`. Neu zusätzlich mit Uhrzeiten. |
| Authentifizierung | Keine Google-Credentials vorhanden; Anleitung in `docs/oauth-setup.md`. |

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
| PDF | Eine Kunden-PDF: Angebot farbig, Mietvertrag s/w (`.page--mono`). Rechnung farbig. Keine separate Archiv-PDF; Vertragsseite ist s/w druckbar. |
| Vertrag | Schlanke 8 Klauseln + Unterschriftenzeilen + optionales s/w-Übergabeprotokoll. Keine externe Rechtsprüfung; Widerrufsbelehrung entfällt bei Ortsschluss. |
| Kalender | Zwei Termine: ganztägig `Block …` und zeitlich `Abholung/Rückgabe …` von Anmiet- bis Rückgabezeit. |
| Preise | Katalogpreis als Vorschlag, manuelle Bestätigung; Kaution 150 €, MwSt 19 %, Kaution 0 %. |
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
│   ├── angebot-mietvertrag.html   Angebot (farbig) + Mietvertrag (s/w), 2 A4-Seiten
│   ├── rechnung.html              Rechnung, farbig, 1 Seite
│   ├── uebergabeprotokoll.html    optional, s/w, 1 Seite
│   ├── placeholders.json          Token-Dokumentation
│   └── assets/                    CSS, Logo, Schriften
├── .secrets/                      client_secret.json, token.json (gitignored)
├── state/                         counter.json, offers.json, prices.json (gitignored)
└── src/                           CLI (folgt)
    ├── index.ts
    ├── config.ts
    ├── state.ts
    ├── google/{auth,gmail,drive,docs,calendar}.ts
    ├── parse/{website,kleinanzeigen}.ts
    ├── offer/{number,catalog,document,times}.ts
    └── commands/{inquiries,offer,confirm,storno,invoice,protocol,expire}.ts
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

### 6.2 Angebot erstellen

```text
offer [--date ...] [--q ...] [--source ...] [--id <gmailId>] [--dry-run]
```

1. Mail auswählen und bestätigen (bekannte Gmail-IDs aus State werden übersprungen).
2. Parser: Struktur für Website, Heuristik + Korrektur für Kleinanzeigen. Anzeige als JSON.
3. **Zeiten:** `Abholdatum`, `Abholuhrzeit`, `Rückgabedatum`, `Rückgabuhrzeit` abfragen; Default aus `{{MIETTERMIN}}` 17:00 / Folgetag 12:00.
4. Katalogabgleich, Preisvorschläge, manuelle Bestätigung; Zustandsdatei `state/prices.json` merkt Abweichungen.
5. Ein Review-Screen zeigt alles inkl. geplanter API-Calls; erst danach schreiben.
6. Nummer vergeben, State-Status `angebot`, `state/offers.json` nach jedem Schritt aktualisieren.
7. HTML füllen (escapen), PDF rendern, Doc per Drive-HTML-Import erzeugen, in Datumsordner hochladen.
8. Zwei Kalendertermine anlegen (§6.3).
9. Gmail-Entwurf mit PDF; Text ohne „Vorkasse gilt als Annahme“, stattdessen Hinweis auf Reservierung und Ortsschluss.
10. Zusammenfassung; bei Teilfehlern `resume <nr>`.

`--dry-run` zeigt alle Schritte ohne Writes.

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
| Hintergrund | `#050510` |
| Karten/Oberflächen | `#0a1628` → `#0f1f3a` |
| Primär / Sekundär | `#2563eb` / `#1e40af` |
| Akzent | `#22c55e` |
| Text / gedämpft | `#f8fafc` / `#94a3b8` |
| Rahmen | `#1e293b` |
| Schriften | Josefin Sans (Überschriften), Inter (Fließtext) |
| Akzentlinie | Verlauf Sekundär → Akzent (nur farbige Seiten) |

`.page--mono` überschreibt Farben auf s/w, invertiert das Logo und entfernt den Gradient bei `h1`. Druck: Chromium, A4, `print-color-adjust: exact`. `{{POSITIONEN}}` wird durch `<tr>`-Zeilen ersetzt.

## 7. Konfiguration

- `.env`/`.env.example`: Credentials-Pfade, Gmail-Filter, Zeitzone, Katalogpfad, Template-Pfade, Bankdaten (nur lokal), Defaultzeiten.
- `config.json`: Drive-IDs, Terminvorlagen, `reservationDays: 7`, `defaultPickupTime: "17:00"`, `defaultReturnTime: "12:00"`, `paymentMethods`, `invoiceOnlyOnRequest: true`.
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
- Genaues Web3Forms-HTML anhand einer Fixture validieren.
- Bankverbindung einmalig lokal in `.env` pflegen.
- Gerichtsstand Stuttgart und Reservierungsdauer 7 Tage sind Annahmen.

## 10. Teststrategie

| Testdatei | Inhalte |
| --- | --- |
| `tests/mail-query.test.ts` | `after:/before:` Europe/Berlin, `--q`-Maskierung, nie `in:sent`. |
| `tests/parse-inquiry.test.ts` | Anonymisierte Fixtures, Pflichtfelder, Zeit-Default 17:00/Folgetag 12:00. |
| `tests/numbering.test.ts` | `A-JJMMTT-NN`, `R-JJMMTT-NN`, Tageswechsel, Idempotenz. |
| `tests/catalog.test.ts` | `priceValue`, Vorschlag vs.Override, unbekannter Slug. |
| `tests/template.test.ts` | Alle Tokens inkl. Zeitfelder, HTML-Escaping, `.page--mono`, Unterschriftenblock, keine unaufgelösten `{{…}}`. |
| `tests/naming.test.ts` | Dateiname, Termintitel A/B, Zeichenbereinigung. |
| `tests/config.test.ts` | Zod-Schema, Defaults, keine Secrets in Config. |
| `tests/safety.test.ts` | Nur `drafts.create`, Dry-Run ohne Writes, Bestätigung erforderlich. |
| `tests/state.test.ts` | Lifecycle, `resume`, `expire`, Storno-Rechnung, zwei Event-IDs. |

Zusätzlich `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm test:pdf` (Seitenzahl 2/1/1, Vertragsseite s/w, Protokoll 1 Seite), CI ohne Credentials, abschließend Dry-Run mit echter Mail.

## 11. Umsetzungsreihenfolge

- [x] Plan, Env-/Config-Vorlagen, `.gitignore`, Git-Initialisierung
- [x] Template-Ordner mit Angebot+Mietvertrag, Rechnung, Design-Assets und Token-Doku
- [x] Finale Entscheidungen: Ortsschluss, Zeiten, Storno, PDF-Mix, Kalender-Doppeltermin
- [x] HTML-Templates und CSS auf finale Tokens/8 Klauseln/s/w umbauen
- [x] Übergabeprotokoll-Template ergänzen
- [x] Config/Env um Defaults, Zahlungsarten, Reservierungstage ergänzen
- [x] Token-Check, Vitest-Template-Test, ESLint und Typecheck eingerichtet (grün)
- [x] PDF-Render geprüft: Angebot+Mietvertrag 2 Seiten (Vertrag s/w), Rechnung 1 Seite, Protokoll 1 Seite
- [ ] Google-Cloud-Projekt und OAuth nach Anleitung einrichten
- [ ] Grundgerüst CLI + Auth + `setup` + `inspect` + `doctor`
- [ ] Mail-Suche und Parser inkl. Fixtures
- [ ] Nummerierung, Katalogabgleich, Preis-Eingabe, Zeiten
- [ ] Renderer, PDF, Google Doc, zwei Kalendertermine, Entwurf
- [ ] `confirm`, `storno`, `invoice`, `protocol`, `status`, `resume`, `expire`
- [ ] Tests, Lint, Typecheck, `test:pdf`, Dry-Run mit echter Mail
