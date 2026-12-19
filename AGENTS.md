# Agent Instructions – Vermietungs-Anfragen

## Projektübersicht

Interaktives CLI für Holger Kampffmeyer / Sound & Licht Stuttgart. Zweiphasig: `offer` findet die Anfrage in Gmail und bereitet ein Google Doc mit Datenblock vor; `finalize` liest diesen Doc als Master, erzeugt das PDF, legt zwei Kalendertermine an und bereitet einen Gmail-Entwurf vor. Kein Scheduler, kein Versand ohne manuellen Trigger.

**Wichtig:** Die Angebotsmail ist eine **Reservierung**. Der verbindliche Vertrag und die Zahlung von Miete + Kaution erfolgen **ausschließlich bei Abholung vor Ort**. Eine Überweisung vorab ist nur Vorauszahlung, nie Annahme. Das Angebot ist unverbindlich.

## Environment

- Workspace: `/mnt/c/work/vermietungs-anfragen` (= `C:\work\vermietungs-anfragen`).
- Website: `/mnt/c/work/soundundlicht-stuttgart.de`; Katalog-Feed: `dist/marketplace.json`.
- Google Drive: App arbeitet mit `drive.file`-Scope nur im exklusiven App-Ordner (`config.json: drive.appFolderId`, angelegt via `pnpm start setup`). Datumsordner/Dateien werden unterhalb dieses Ordners erstellt. Optionaler lokaler PDF-Spiegel über `LOCAL_MIRROR_PATH`; Standard ist nur `output/`.
- Node >= 22, pnpm 12, TypeScript 7, ESM (`"type": "module"`, `NodeNext`), Vitest, ESLint (Flat Config).
- Playwright ist **nicht** hier installiert; PDF-Renderchecks nutzen das Playwright der Website via `createRequire("/mnt/c/work/soundundlicht-stuttgart.de/package.json")`.
- Git-Remote: <https://github.com/holgerkampffmeyer2/vermietungs-anfragen> (privates Repo, Branch `master`, Push via `gh`/HTTPS).

## Erste Schritte für Agenten

1. Diese Datei (`AGENTS.md`) und `README.md` lesen (Workflow, Regeln, Befehle).
2. `git status --short` prüfen; nie fremde Änderungen überschreiben.
3. Bei Anfragen zuerst den vollständigen Verlauf lesen (`inquiries`/`inspect`); bei Agent-Nutzung Positionen/Unterpositionen strukturiert ermitteln und als `--positions-file` an `offer` übergeben (siehe unten).
4. Bei Template-Änderungen: `template/placeholders.json` immer mitziehen.
5. Nach Code-/Template-Änderungen die unter „Definition of Done“ genannten Checks ausführen.

> `docs/archive/PLAN.md` ist nur historischer Kontext, keine verbindliche Arbeitsanweisung. Verbindlich sind Code, Tests, `AGENTS.md` und `README.md`.

## Aktueller Stand (kurz)

- Workflow produktiv nutzbar: `inquiries/inspect/import-pdf/offer/finalize/confirm/storno/invoice/protocol/expire/status/resume`.
- Google Doc ist Master; `finalize` schreibt nur `[ber]`-Werte zurück.
- Angebote: Multi-Positionen + Paket-Unterpositionen; Agent extrahiert Positionen bevorzugt strukturiert (`--positions-file`), Parser dient als Sicherheitsnetz. Anfragen ohne Gmail-Thread laufen über `offer --manual` (Prompt-Daten → gleiche Pipeline).
- **PDF-Import:** `import-pdf` liest existierende PDFs, extrahiert Daten (Kunde, Positionen, Preise, Equipment-Unterpositionen) per konfigurierbarem Parser (Equipment-Keywords / Noise-Patterns) und legt State-Eintrag an.
- **Rechnung:** `invoice` unterstützt `--paid-at-pickup` → Text „Der Betrag wurde bei Abholung bezahlt.“ statt Überweisungsaufforderung.
- Tests/Checks: `pnpm test`, `pnpm test:templates`, `pnpm typecheck`, `pnpm lint`.

## Befehle

Installiert und lauffähig:

```text
pnpm install
pnpm test:templates   # Token-/Asset-Check
pnpm test             # Vitest
pnpm typecheck        # tsc --noEmit
pnpm lint             # ESLint (JS/MJS; TS wird via typecheck geprüft)
pnpm render <template> <values.json> <out.html> [out.pdf]   # Rendercheck
```

CLI (`pnpm start …`, zusätzlich als `pnpm offer` / `pnpm finalize` abgekürzt):

```text
pnpm start auth                 # Hinweis auf pnpm auth:oauth
pnpm start doctor               # Konfiguration/Tokens prüfen (read-only)
pnpm start setup [--folder-id <id>] # App-Ordner anlegen/prüfen
pnpm start inquiries [--q "Begriff"] # letzte 7 Tage, rein lesend
pnpm start inspect <gmailId>    # Rohinhalt einer Mail
pnpm start import-pdf <pdf-datei> [--invoice] [--dry-run]   # PDF-Angebot importieren, State anlegen, optional Rechnung
pnpm start offer [--date ...] [--q ...] [--source ...] [--id <gmailId>] [--positions-file <pfad.json>] [--dry-run]
pnpm start offer --manual --name "..." --email "..." --address "..." --positions-file <pfad.json>
  --pickup-date TT.MM.JJJJ --pickup-time HH:MM --return-date TT.MM.JJJJ --return-time HH:MM
  [--technique "..."] [--occasion "..."] [--deposit 200] [--dry-run]
pnpm start finalize <angebotsnummer> [--dry-run] [--pdf-only] [--no-calendar] [--no-draft] [--from-state] [--new-pdf] [--new-draft] [--yes]
pnpm start confirm <angebotsnummer> [--dry-run]
pnpm start storno <angebotsnummer> [--grund ...] [--dry-run]
pnpm start invoice <angebotsnummer> [--dry-run] [--paid-at-pickup]
pnpm start protocol <angebotsnummer> [--dry-run]
pnpm start expire               # abgelaufene Reservierungen (read-only)
pnpm start status [<angebotsnummer>]
pnpm start resume <angebotsnummer>
pnpm start template inspect
```

## Prozess (nach Implementierung)

1. `inquiries` (letzte 7 Tage) oder `inquiries --q …` → nummerierte Trefferliste (rein lesend). Bei Verläufen alle Mails der Konversation einbeziehen, nicht nur die Formular-Mail.
2. `inspect <nr>` → Rohinhalt prüfen, besonders bei Kleinanzeigen und bei Antworten mit Korrekturen (Adresse, Zeiten, Umfang, Preis).
3. `offer … --dry-run` → Review-Screen: Kundendaten, Anmiet-/Rückgabezeit, Positionen, Preise, Nummer, geplante Schritte. Vorgeschlagene Werte mit den Vereinbarungen aus dem Verlauf abgleichen und bei Bedarf überschreiben. Ohne Gmail-Thread stattdessen `offer --manual … --dry-run` (siehe unten), ebenfalls zuerst nur anzeigen.
4. Erst nach Bestätigung: Google Doc mit Datenblock im Datumsordner; **keine PDF, kein Termin, kein Entwurf**.
5. Datenblock im Doc von Hand prüfen/ergänzen: Bereiche `EINGABE`, `POSITIONEN` (Netto oder Brutto) und `BERECHNET` (`[ber]`). `TECHNIK`/`BETREFF` entfallen als Eingabe und entstehen aus der ersten Position. Bei Paketen die Bestandteile als Unterpositionen in der Spalte `Unterpositionen` pflegen (`;`-getrennt); sie erscheinen im Angebot als Unterpunkte.
6. `finalize <nr> --dry-run` → Diff und geplante Schritte prüfen; erst nach Bestätigung PDF, `[ber]`-Rückschreiben, zwei Termine, Entwurf.
   - Reissue ohne Termine/Entwurf: `finalize <nr> --from-state --pdf-only --yes`.
   - Vorhandene `pdfId`/`draftId` werden standardmäßig aktualisiert (`files.update`/`drafts.update`), nicht dupliziert. `--new-pdf`/`--new-draft` erzwingen neue Objekte.
7. `confirm <nr>` bei Kundenzusage → `Block …` → `Vermietung …`, zweiter Termin entsprechend umbenennen, Status `bestätigt`.
8. Abholung vor Ort: Übergabe der Technik, Zahlung von Miete + Kaution, Unterschrift unter den Mietvertrag. Danach den **Scan des unterzeichneten Mietvertrags manuell in denselben Drive-Ordner** legen (`Vermietungs-Anfragen/<Abholdatum>`, siehe `driveFolderPath` im State). Das Tool erzeugt oder überträgt diesen Scan nicht.
9. Nach der Abholung bleibt der Status `bestätigt`; einen separaten Status `abgeholt` gibt es nicht.
10. **Optional, ausschließlich auf ausdrückliche Aufforderung:** `protocol <nr>` (Übergabeprotokoll) und `invoice <nr> [--paid-at-pickup]` (Rechnung; Flag für „Betrag bei Abholung bezahlt“). Nie automatisch im Standardlauf erzeugen.
11. `storno <nr>` nur bei Absage → Storno-Rechnung (0 % / 80 % / No-Show 100 %) + Entwurf.
12. `expire` listet abgelaufene Reservierungen (read-only); `resume` zeigt fehlende Schritte, wiederholt sie aber nicht automatisch.

**Standard-Workflow:** Anfrage → Angebot raus → Kunde bestätigt (`confirm`) → Kunde holt ab (manueller Vertragsscan in den Ordner) → fertig. Alles darüber hinaus (Protokoll, Rechnung, Storno) ist ein Sonderfall auf Aufforderung.

## Anfragequellen und Emailverläufe

Anfragen kommen selten als einzelne Formular-Mail. Häufig folgt auf die Web3Forms-Einsendung ein freier Email-Verlauf, in dem der Kunde Details korrigiert oder ergänzt (Adresse, Zeiten, Umfang, Preis). Auch reine Freitext-Mails ohne Formular sind möglich.

**Anfrage nur aus Prompt/CHAT (keine Gmail-Mail):** Keine Gmail-Suche machen, sondern `offer --manual` mit den vom Nutzer genannten Werten verwenden. `--positions-file` ist Pflicht; fehlende Optionen werden interaktiv erfragt. Es wird kein Gmail-Thread gelesen und kein `gmailId` aus einer fremden Mail übernommen (`source: "direct"`, `gmailId: manual-…`). Danach identisch zum Gmail-Flow: Datenblock, Roundtrip-Guard, State, Ordner, Google Doc. `--dry-run` zuerst anzeigen und erst nach Freigabe ohne Dry-Run schreiben. `TECHNIK`/`BETREFF` werden auch hier aus der ersten Position abgeleitet; `--deposit` überschreibt den Default nur für diesen Lauf.

### Verlauf vollständig lesen

- Die gesamte Konversation finden: `pnpm start inquiries --q "<Name, Email oder Stichwort>"` durchsucht auch Antworten und Freitext-Mails (Standard: letzte 7 Tage).
- Jede relevante Mail einzeln mit `inspect <gmailId>` öffnen; `Re:`-Betreffzeilen und zitierte Verläufe beachten.
- Die Formular-Mail liefert die Basis (Technik, Merkliste, Anlass), die Antworten die tatsächlichen Vereinbarungen. Eine Angabe aus dem Formular nicht übernehmen, wenn eine spätere Kundenaussage sie ersetzt.
- Widersprüche auflösen: Es gilt die letzte ausdrückliche Aussage des Kunden. Bleibt es unklar, nachfragen statt raten.

### Details und Vereinbarungen zusammenführen

- `offer` mit `--q` (und bei Bedarf `--id <gmailId>`) auf die passende Mail ansetzen. `--id` muss in den Suchtreffern enthalten sein, sonst bricht der Befehl ab; im Zweifel dieselbe Suche zusätzlich als `--q` mitgeben.
- `--source website` filtert nur auf den Formular-Betreff und findet keine Antworten. Für Verläufe `--q` verwenden; `--source kleinanzeigen|direct` hat aktuell keinen eigenen Filter.
- Die vom Parser vorgeschlagenen Werte sind nur Vorschläge. Jedes Feld im interaktiven Lauf bewusst prüfen und mit den Aussagen aus dem Verlauf überschreiben: Name, Email, Adresse, Technik/Umfang, Abhol- und Rückgabezeit, Positionen, Preis.
- Bei Agent-Nutzung (bevorzugt): Positionen/Unterpositionen aus Formular + komplettem Verlauf mit dem LLM strukturiert ermitteln und als `--positions-file <pfad.json>` übergeben (Format: `[{ "description": "...", "grossEuro": 160, "subItems": ["..."] }]`). Der Regex-Parser ist nur Sicherheitsnetz für offensichtliche Freitext-Fälle.
- Freitext-Mails werden nicht automatisch vollständig geparst; Details werden im `offer`-Lauf manuell geprüft/ergänzt. Katalogpreise und `DEFAULT_*`-Werte sind Vorschläge, keine Vereinbarung.
- Bei Paket-Anfragen (z. B. Partypaket, Akku-Party-Paket) die Paket-Inhalte immer als Unterpositionen einzeln aufführen – im Angebot als Unterpunkte unter der Paket-Position, im Datenblock in der Spalte `Unterpositionen` mit `;` getrennt. Keine Paket-Position ohne sichtbare Bestandteile; zusätzliche Einzelgeräte als eigene Positionen ergänzen.
- Vereinbarte Preise, Sonderleistungen, Rabatte oder abweichende Zeiten aus der Mail im Review-Screen explizit nennen und vor dem Schreiben bestätigen lassen.
- Kontaktdaten aus der Signatur (Telefon) und Anlass/Zweck aus dem Freitext übernehmen, sofern sie für Angebot oder Übergabe relevant sind.
- Nichts erfinden: Fehlt eine Angabe im Verlauf, gezielt nachfragen.

### Dokumentieren

- In der Vorschau und der Rückmeldung an Holger festhalten, welche Angaben aus welcher Mail stammen und wo der Verlauf das Formular korrigiert hat.
- Der Google Doc-Datenblock bleibt Master; Korrekturen aus dem Verlauf werden dort eingetragen, bevor `finalize` läuft.
- Weicht der Kunde nach dem Angebot erneut ab, ist das ein neuer Stand: Datenblock anpassen und `finalize` erneut ausführen. Vorhandene PDF/Entwurf werden dabei standardmäßig aktualisiert; `--new-pdf`/`--new-draft` erzwingen neue Objekte.

## Harte Regeln

### Immer

- Gmail-Suche rein lesend: nichts als gelesen markieren, verschieben oder löschen.
- Details und Vereinbarungen aus dem gesamten Emailverlauf sammeln (Formular-Mail, Antworten, Freitext-Mails); bei Widersprüchen gilt die letzte ausdrückliche Kundenaussage.
- **Mündliche/Chat-Vereinbarungen, die Holger dem Agenten mitteilt, schlagen schriftliche Email-Inhalte.** Der Agent muss diese expliziten Anweisungen priorisieren (z. B. Preisabweichungen, Zeitänderungen, Adresskorrekturen).
- Jede schreibende Aktion vorher anzeigen und bestätigen; `--dry-run` schreibt nichts.
- Status in `state/offers.json` nach jedem Schritt aktualisieren; `resume` zeigt fehlende Schritte (read-only), kein automatischer Retry.
- Assets immer nach `output/assets/` kopieren; die HTML-Templates referenzieren `assets/…`. Ein erneutes `finalize` aktualisiert vorhandene PDF/Entwurf; `--new-pdf`/`--new-draft` erzwingen neue Objekte.
- Werte für HTML-Tokens escapen, besonders Kundenname und Adresse.
- Uhrzeiten als `HH:MM`, Daten als `TT.MM.JJJJ`, Zeitzone `Europe/Berlin`.
- `template/placeholders.json` und HTML-Templates synchron halten.
- Der Google Doc-Datenblock ist Master; `finalize` schreibt ausschließlich `[ber]`-markierte Zellen zurück.
- Jede Information wird nur einmal eingegeben; abgeleitete Werte (`TECHNIK`, `BETREFF`) entstehen aus der ersten Position.
- Katalogpreis ist Brutto-Vorschlag; `DEFAULT_VAT_RATE` aus `.env` ist einzige MwSt-Quelle.
- Docs API läuft über den vorhandenen `drive.file`-Scope; keine neuen Google-Scopes.
- Neue Angebote liegen im Datumsordner `dd.MM.yyyy` (Abholdatum) unter dem App-Ordner (`drive.appFolderId`); `finalize` verwendet die im State gespeicherte Ordner-ID, nicht das editierte Datum.

### Vorher fragen

- Änderungen an Vertragsklauseln, Stornoregeln oder Zahlungsbedingungen.
- Änderungen an Preisberechnung oder Datenblock-Schema (`config/template-map.json`).
- Neue Dependencies.
- Neue Google-APIs oder Scopes.
- Separate Archiv-PDF oder Aufteilung in mehrere PDFs (aktuell bewusst nicht gewünscht).

### Nie

- Mails senden – nur Entwürfe (`drafts.create` / `drafts.update`).
- Automatisch ohne Bestätigung schreiben.
- Secrets, Token, `.env`, Bankdaten oder `state/` committen.
- Den Satz „Vorkasse gilt als Annahme“ wieder einbauen.
- Die Klasse `page--mono` vom Mietvertrag entfernen.
- Rechnung oder Übergabeprotokoll unaufgefordert erzeugen.
- Den Scan des unterzeichneten Mietvertrags automatisch erzeugen/übertragen; das macht Holger manuell.
- `rg` verwenden (nicht installiert); Suche mit Serena oder Grep-Tool.

## Dateien und Verantwortlichkeiten

| Datei | Zweck |
| --- | --- |
| `docs/archive/PLAN.md` | Archivierter Umsetzungsplan/Entscheidungen |
| `config.json` | Nicht-geheime Einstellungen (Reservierung, Zeiten, Zahlung, Storno, IDs) |
| `config/template-map.json` | Datenblock-Schema, `[ber]`-Regeln, berechnete Summen |
| `.env.example` / `.env` | Vorlage / lokale Werte inkl. Bankdaten, Katalogpfad, optionalem `LOCAL_MIRROR_PATH` und `DEFAULT_VAT_RATE`; `.env` gitignored |
| `pnpm-workspace.yaml` | `allowBuilds: esbuild: true` für pnpm 12 |
| `template/*.html` | Dokumente; ⚠️ Tokens müssen zu `placeholders.json` passen |
| `template/assets/document.css` | Design-Tokens, A4-Druck, `.page--mono` |
| `template/placeholders.json` | Maschinenlesbare Token-Doku |
| `src/domain.ts` | Geteilte Typen (`Inquiry`, `Position`, `OfferState`, …) |
| `src/config.ts` / `src/state.ts` | Konfiguration laden; `state/offers.json` und Zähler lesen/schreiben |
| `src/pdf.ts` | HTML schreiben, Assets nach `output/assets/` kopieren, PDF via Playwright rendern |
| `src/google/{drive-path,folder}.ts` | Pfad aus `.env`, Root-Auflösung, Datumsordner, lokale PDF-Spiegel |
| `src/offer/{pricing,data,render}.ts` | Preisberechnung, Datenblock, HTML-Render aus einem Datensatz |
| `src/commands/{offer,finalize}.ts` | Die zwei Hauptphasen des Workflows |
| `src/commands/import-pdf.ts` | PDF-Import: existierende PDFs parsen, State anlegen |
| `src/commands/{confirm,storno,invoice,protocol,expire}.ts` | Lifecycle: Zusage, Storno, Rechnung/Protokoll (optional), Ablauf |
| `state/` | `counter.json`, `offers.json`, `prices.json` – gitignored |
| `.secrets/` | OAuth-Client und Token – gitignored |

## Definition of Done

Nach Code- oder Template-Änderungen:

```text
pnpm test:templates && pnpm test && pnpm typecheck && pnpm lint
```

Zusätzlich bei Template-Änderungen: alle drei Templates mit Chromium rendern und prüfen:

- `angebot-mietvertrag.html` → 2 Seiten, beide `page--mono`, 8 Klauseln, Unterschriftenblock
- `rechnung.html` → 1 Seite, s/w
- `uebergabeprotokoll.html` → 1 Seite, s/w
- alle Seiten: Header-Trennbalken mit sichtbarem Farbverlauf, Text unverändert s/w

Nach reinen `.md`-Änderungen genügt `git status`. Keine Commits ohne explizite Anfrage; falls doch: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`).
