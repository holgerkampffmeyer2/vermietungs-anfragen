# Contributing / Fork & Customize

Dieses Projekt ist ein **Starter Kit** für Vermietungs-Workflows. Es ist bewusst **nicht** als Framework mit Plugin-API konzipiert — der empfohlene Weg ist: **Forken, anpassen, nutzen**.

## Fork Workflow

1. Repository forken
2. `cp .env.example .env` und Werte anpassen
3. Business Rules in `config.json` / `config/template-map.json` ändern
4. Templates in `template/` ersetzen
5. Parser in `src/parse/` für eigene Datenquellen anpassen
6. Google APIs in `src/google/` bei Bedarf durch andere Provider ersetzen

## Was du wahrscheinlich anpassen willst

| Bereich | Dateien |
|---------|---------|
| **Preise / MwSt / Kaution** | `config.json` (`pricing`, `booking`), `config/template-map.json` |
| **Storno-Regeln** | `config.json` (`cancellation`) |
| **Vertragstexte / Klauseln** | `template/angebot-mietvertrag.html` (Seite 2) |
| **Template-Layout / Design** | `template/assets/document.css` (CSS Custom Properties) |
| **Datenblock-Schema** | `config/template-map.json` (Fields, Positions, Calculated) |
| **Eigene Parser** | `src/parse/` (Interface: `ParsedInquiry`) |
| **Workflow-Schritte** | `src/steps.ts` + Commands in `src/commands/` |
| **Andere Kalender/Drive/Mail** | `src/google/` austauschen (Interface: `createDraftWithPdf`, `createBlockEvent`, etc.) |

## Development

```bash
pnpm install
pnpm test:templates   # Token/Asset Check
pnpm test             # Unit Tests
pnpm typecheck        # TypeScript
pnpm lint             # ESLint
```

### Template-Änderungen prüfen

```bash
pnpm render template/angebot-mietvertrag.html /tmp/values.json /tmp/angebot.html /tmp/angebot.pdf
# Erwartung: 2 Seiten, s/w, Header-Gradient sichtbar
```

## Pull Requests

PRs werden **nur** für folgende Änderungen akzeptiert:
- Bugfixes im Core (Parsing, Pricing, State, Rendering)
- Verbesserte Developer Experience (Logs, Errors, CLI)
- Dokumentation / Typos

**Keine PRs für:** Business Logic Changes (Storno-Regeln, Vertragstexte, etc.) — diese gehören in deinen Fork.

## Issues

Bug Reports gerne mit:
- Node/pnpm Version
- Minimal Repro (Input Daten, erwartetes vs. tatsächliches Verhalten)
- Log Output (`DEBUG=1 pnpm start ...`)

## Lizenz

MIT — siehe [LICENSE](LICENSE). Forks dürfen closed-source bleiben.