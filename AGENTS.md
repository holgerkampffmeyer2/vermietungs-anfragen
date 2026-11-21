# Agent Instructions – Vermietungs-Anfragen

## Projektübersicht

Interaktives CLI (geplant) für Holger Kampffmeyer / Sound & Licht Stuttgart. Es findet Vermietungsanfragen in Gmail, erstellt daraus kontrolliert Angebot + Mietvertrag als PDF/Google Doc, legt Kalendereinträge an und bereitet Gmail-Entwürfe vor. Kein Scheduler, kein Versand ohne manuellen Trigger.

**Wichtig:** Die Angebotsmail ist eine **Reservierung**. Der verbindliche Vertrag und die Zahlung von Miete + Kaution erfolgen **ausschließlich bei Abholung vor Ort**. Eine Überweisung vorab ist nur Vorauszahlung, nie Annahme.

## Environment

- Workspace: `/mnt/c/work/vermietungs-anfragen` (= `C:\work\vermietungs-anfragen`).
- Website: `/mnt/c/work/soundundlicht-stuttgart.de`; Katalog-Feed: `dist/marketplace.json`.
- Google Drive: `G:\Meine Ablage\DJ Gewerbe` ist in WSL **nicht** als `/mnt/g` gemountet → immer Drive-API nutzen.
- Node >= 22, pnpm 12, TypeScript 7, ESM (`"type": "module"`, `NodeNext`), Vitest, ESLint (Flat Config).
- Playwright ist **nicht** hier installiert; PDF-Renderchecks nutzen das Playwright der Website via `createRequire("/mnt/c/work/soundundlicht-stuttgart.de/package.json")`.

## Erste Schritte für Agenten

1. `PLAN.md` lesen – dort stehen alle getroffenen Entscheidungen.
2. Diese Datei lesen.
3. `git status --short` prüfen; nie fremde Änderungen überschreiben.
4. Bei Template-Änderungen: `template/placeholders.json` immer mitziehen.
5. Nach Änderungen die unter „Definition of Done“ genannten Checks ausführen.

## Aktueller Stand

- [x] Plan, Config/Env-Vorlagen, `.gitignore`, Git-Initialisierung
- [x] Templates: `angebot-mietvertrag.html` (2 A4, Angebot farbig + Vertrag s/w), `rechnung.html` (1 A4, farbig), `uebergabeprotokoll.html` (1 A4, s/w)
- [x] `placeholders.json`, Token-Check, Vitest-Template-Test, ESLint, Typecheck
- [x] PDF-Render geprüft: 2 / 1 / 1 Seiten, Vertragsseite s/w
- [ ] Google-Cloud-Projekt/OAuth (`docs/oauth-setup.md`)
- [ ] CLI-Implementierung; `src/` enthält bisher nur `src/domain.ts`
- [ ] Mail-Suche, Parser, Renderer, Google-APIs, Befehle
- [ ] Dry-Run mit echter Mail

## Befehle

Installiert und lauffähig:

```text
pnpm install
pnpm test:templates   # Token-/Asset-Check
pnpm test             # Vitest
pnpm typecheck        # tsc --noEmit
pnpm lint             # ESLint (JS/MJS; TS wird via typecheck geprüft)
```

In `package.json` definiert, aber noch **nicht implementiert** (`src/index.ts` fehlt):

```text
pnpm start auth
pnpm start doctor
pnpm start setup
pnpm start inquiries [--date TT.MM.JJJJ] [--q "Begriff"] [--source website|kleinanzeigen|direct]
pnpm start inspect <nr>
pnpm start offer [--date ...] [--q ...] [--source ...] [--id <gmailId>] [--dry-run]
pnpm start confirm <angebotsnummer>
pnpm start storno <angebotsnummer> [--grund]
pnpm start invoice <angebotsnummer> [--dry-run]
pnpm start protocol <angebotsnummer>
pnpm start status [<angebotsnummer>]
pnpm start resume <angebotsnummer>
pnpm start template inspect
pnpm start expire
```

## Prozess (nach Implementierung)

1. `inquiries --date …` oder `--q …` → nummerierte Trefferliste (rein lesend).
2. `inspect <nr>` → Rohinhalt prüfen, besonders bei Kleinanzeigen.
3. `offer … --dry-run` → Review-Screen: Kundendaten, Anmiet-/Rückgabezeit, Positionen, Preise, Nummer, geplante Schritte.
4. Erst nach Bestätigung: Dateien, zwei Kalendertermine, Gmail-Entwurf.
5. `confirm <nr>` → `Block …` → `Vermietung …`, zweiter Termin entsprechend umbenennen.
6. `storno <nr>` nur bei Absage → Storno-Rechnung (80 % / No-Show 100 %) + Entwurf.
7. `invoice <nr>` nur auf ausdrücklichen Kundenwunsch.
8. `protocol <nr>` bei Übergabe vor Ort.

## Harte Regeln

### Immer

- Gmail-Suche rein lesend: nichts als gelesen markieren, verschieben oder löschen.
- Jede schreibende Aktion vorher anzeigen und bestätigen; `--dry-run` schreibt nichts.
- Status in `state/offers.json` nach jedem Schritt aktualisieren; Teilfehler mit `resume` fortsetzen.
- Werte für HTML-Tokens escapen, besonders Kundenname und Adresse.
- Uhrzeiten als `HH:MM`, Daten als `TT.MM.JJJJ`, Zeitzone `Europe/Berlin`.
- `template/placeholders.json` und HTML-Templates synchron halten.

### Vorher fragen

- Änderungen an Vertragsklauseln, Stornoregeln oder Zahlungsbedingungen.
- Neue Dependencies.
- Neue Google-APIs oder Scopes.
- Separate Archiv-PDF oder Aufteilung in mehrere PDFs (aktuell bewusst nicht gewünscht).

### Nie

- Mails senden – nur Entwürfe (`drafts.create`).
- Automatisch ohne Bestätigung schreiben.
- Secrets, Token, `.env`, Bankdaten oder `state/` committen.
- Den Satz „Vorkasse gilt als Annahme“ wieder einbauen.
- Die Klasse `page--mono` vom Mietvertrag entfernen.
- Rechnung unaufgefordert erzeugen.
- `rg` verwenden (nicht installiert); Suche mit Serena oder Grep-Tool.

## Dateien und Verantwortlichkeiten

| Datei | Zweck |
| --- | --- |
| `PLAN.md` | Source of truth für Entscheidungen und Umsetzungsreihenfolge |
| `config.json` | Nicht-geheime Einstellungen (Reservierung, Zeiten, Zahlung, Storno, IDs) |
| `.env.example` / `.env` | Vorlage / lokale Werte inkl. Bankdaten; `.env` gitignored |
| `pnpm-workspace.yaml` | `allowBuilds: esbuild: true` für pnpm 12 |
| `template/*.html` | Dokumente; ⚠️ Tokens müssen zu `placeholders.json` passen |
| `template/assets/document.css` | Design-Tokens, A4-Druck, `.page--mono` |
| `template/placeholders.json` | Maschinenlesbare Token-Doku |
| `src/domain.ts` | Geteilte Typen (`Inquiry`, `Position`, `OfferState`, …) |
| `state/` | `counter.json`, `offers.json`, `prices.json` – gitignored |
| `.secrets/` | OAuth-Client und Token – gitignored |

## Definition of Done

Nach Code- oder Template-Änderungen:

```text
pnpm test:templates && pnpm test && pnpm typecheck && pnpm lint
```

Zusätzlich bei Template-Änderungen: alle drei Templates mit Chromium rendern und prüfen:

- `angebot-mietvertrag.html` → 2 Seiten, Seite 2 `page--mono`, 8 Klauseln, Unterschriftenblock
- `rechnung.html` → 1 Seite, farbig
- `uebergabeprotokoll.html` → 1 Seite, s/w

Nach reinen `.md`-Änderungen genügt `git status`. Keine Commits ohne explizite Anfrage; falls doch: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`).
