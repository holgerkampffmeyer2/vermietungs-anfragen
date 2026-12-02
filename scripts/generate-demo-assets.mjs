#!/usr/bin/env node
/** Demo Asset Generator — erzeugt Screenshots/PDFs mit Mock-Daten (keine echten Kundendaten) */

import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadConfig } from "../src/config.js";
import { renderOfferHtml } from "../src/offer/render.js";
import { copyAssets, readTemplate, renderPdf, writeHtml } from "../src/pdf.js";
import { centsToEuros, totalsFor } from "../src/offer/pricing.js";

const DEMO_NUMBER = "A-261202-01";
const DEMO_DATE = "02.12.2026";
const DEMO_PICKUP = "05.12.2026";
const DEMO_RETURN = "06.12.2026";

function createDemoData() {
  const positionen = [
    {
      description: "Mietgebühr LD Systems MAUI 28 G3 (2x Top + 1x Sub)",
      quantity: 1,
      unit: "pauschal",
      vatBasisPoints: 1900,
      netCents: 10924,
      grossCents: 13000,
      priceInput: "gross"
    },
    {
      description: "Mietgebühr 2x Stativ + Kabel-Set",
      quantity: 1,
      unit: "pauschal",
      vatBasisPoints: 1900,
      netCents: 2521,
      grossCents: 3000,
      priceInput: "gross"
    }
  ];

  const totals = totalsFor(positionen, 15000);

  return {
    fields: {
      ANGEBOTSNUMMER: DEMO_NUMBER,
      BETREFF: "Angebot für LD Systems MAUI 28 G3 + Zubehör",
      DATUM: DEMO_DATE,
      KUNDE_NAME: "Max Mustervermieter",
      KUNDE_ADRESSE: "Musterstraße 12, 12345 Musterstadt",
      TECHNIK: "LD Systems MAUI 28 G3 + Zubehör",
      ANLASS: "Hochzeit / Firmenfeier",
      ABHOL_DATUM: DEMO_PICKUP,
      ABHOL_UHRZEIT: "17:00",
      RUECKGABE_DATUM: DEMO_RETURN,
      RUECKGABE_UHRZEIT: "12:00",
      ABHOLORT: "Lagerstraße 5, 67890 Beispielort",
      KAUTION: centsToEuros(15000),
      RECHNUNGSNUMMER: "R-261202-01",
      RECHNUNGSTYP: "Rechnung",
      RECHNUNG_LEAD: "anbei erhalten Sie die Rechnung für die Vermietung.",
      RECHNUNGSDATUM: DEMO_DATE,
      LEISTUNGSDATUM: DEMO_PICKUP,
      GESAMT: centsToEuros(totals.bruttoCents),
      ZAHLUNGSFRIST: "14 Tagen",
      VERWENDUNGSZWECK: `Rechnung R-261202-01`,
      BANK: "Musterbank AG",
      IBAN: "DE12 3456 7890 1234 5678 90",
      BIC: "MUSTDEFF",
      MWST_BETRAG: centsToEuros(totals.mwstCents),
      NETTO: centsToEuros(totals.nettoCents),
      BRUTTO: centsToEuros(totals.bruttoCents)
    },
    positionen,
    totals
  };
}

function sanitizeHtmlForDemo(html) {
  return html
    .replace(/Holger Kampffmeyer/g, "Max Mustervermieter")
    .replace(/Sound & Licht Stuttgart/g, "Mustervermietung")
    .replace(/soundundlicht-stuttgart\.de/g, "mustervermietung.de")
    .replace(/holger\.kampffmeyer@gmail\.com/g, "max@mustervermietung.de")
    .replace(/holger\.kampffmeyer\+dj@gmail\.com/g, "max@mustervermietung.de")
    .replace(/USt-ID DE362410581/g, "USt-ID DE123456789")
    .replace(/Magellanstraße 4 · 70771 Leinfelden-Echterdingen/g, "Musterweg 99, 11111 Musterstadt")
    .replace(/Magellanstraße 4, 70771 Leinfelden-Echterdingen/g, "Musterweg 99, 11111 Musterstadt")
    .replace(/01711467491/g, "0170 1234567")
    .replace(/DJ Dienstleistungen/g, "Mustervermietung")
    .replace(/Leinfelden-Echterdingen/g, "Musterstadt")
    .replace(/Magellanstraße/g, "Musterweg")
    .replace(/Holger/g, "Max");
}

async function generateDemoAssets() {
  const config = loadConfig();
  const data = createDemoData();

  const demoDir = join(config.root, "docs/assets");
  mkdirSync(demoDir, { recursive: true });

  // 1. HTML + PDF für alle 3 Templates
  const templates = [
    { name: "angebot-mietvertrag", file: "angebot-mietvertrag.html" },
    { name: "rechnung", file: "rechnung.html" },
    { name: "uebergabeprotokoll", file: "uebergabeprotokoll.html" }
  ];

  for (const t of templates) {
    const htmlPath = join(demoDir, `demo-${t.name}.html`);
    const pdfPath = join(demoDir, `demo-${t.name}.pdf`);

    const templateHtml = readTemplate(join(config.root, "template", t.file));
    let html = renderOfferHtml(templateHtml, data);
    // Replace real business data with mock for demo
    html = sanitizeHtmlForDemo(html);
    writeHtml(htmlPath, html);
    copyAssets(join(config.root, "template/assets"), demoDir);

    await renderPdf(htmlPath, pdfPath, config.paths.playwrightProject);
    console.log(`✓ ${t.name}: ${pdfPath}`);
  }

  // Sanitize text content for demo
  function sanitizeText(text) {
    return text
      .replace(/Holger Kampffmeyer/g, "Max Mustervermieter")
      .replace(/Sound & Licht Stuttgart/g, "Mustervermietung")
      .replace(/soundundlicht-stuttgart\.de/g, "mustervermietung.de")
      .replace(/holger\.kampffmeyer@gmail\.com/g, "max@mustervermietung.de")
      .replace(/holger\.kampffmeyer\+dj@gmail\.com/g, "max@mustervermietung.de")
      .replace(/USt-ID DE362410581/g, "USt-ID DE123456789")
      .replace(/Magellanstraße 4 · 70771 Leinfelden-Echterdingen/g, "Musterweg 99, 11111 Musterstadt")
      .replace(/Magellanstraße 4, 70771 Leinfelden-Echterdingen/g, "Musterweg 99, 11111 Musterstadt")
      .replace(/01711467491/g, "0170 1234567")
      .replace(/DJ Dienstleistungen/g, "Mustervermietung")
      .replace(/Leinfelden-Echterdingen/g, "Musterstadt")
      .replace(/Magellanstraße/g, "Musterweg")
      .replace(/Holger/g, "Max");
  }

  // 2. CLI Output Examples (als Text-Dateien für Screenshots)
  const rawCliOutputs = {
    "inquiries.txt": `pnpm start inquiries
1. 1a237fa23054a8ad | 02.12.2026 | Neue Anfrage von soundundlicht-stuttgart.de | "Sound & Licht Stuttgart Kontaktformular" <notify@web3forms.com>
2. 1a2381194a32698c | 02.12.2026 | Re: Neue Anfrage von soundundlicht-stuttgart.de | Aliya Löffler <aliya051208@gmx.de>
3. 1a2380c9ead9985f | 02.12.2026 | Re: Neue Anfrage von soundundlicht-stuttgart.de | Holger Kampffmeyer <holger.kampffmeyer@gmail.com>`,

    "offer-dryrun.txt": `pnpm start offer --dry-run
1. 1a237fa23054a8ad | 02.12.2026 | Neue Anfrage von soundundlicht-stuttgart.de | "Sound & Licht Stuttgart Kontaktformular" <notify@web3forms.com>
Treffer wählen (0 = Abbruch) 1

Geparste Anfrage:
{
  "source": "website",
  "sender": "notify@web3forms.com",
  "name": "Max Mustermann",
  "email": "max@example.com",
  "address": "Musterstraße 12, 12345 Musterstadt",
  "technique": "LD Systems MAUI 28 G3",
  "miettermin": "05.12.2026",
  "positions": [{ "description": "LD Systems MAUI 28 G3", "grossCents": 13000 }]
}

Kundenname (Max Mustermann): Max Mustermann
E-Mail (max@example.com): max@example.com
Adresse (Musterstraße 12, 12345 Musterstadt): Musterstraße 12, 12345 Musterstadt
Technik (LD Systems MAUI 28 G3): LD Systems MAUI 28 G3 + Zubehör
Abholdatum (05.12.2026): 05.12.2026
Abholuhrzeit (17:00): 17:00
Rückgabedatum (06.12.2026): 06.12.2026
Rückgabuhrzeit (12:00): 12:00

Position 1 Beschreibung (Mietgebühr LD Systems MAUI 28 G3): Mietgebühr LD Systems MAUI 28 G3 (2x Top + 1x Sub)
Position 1 brutto (Vorschlag 130,00 €): 130,00
Position 2 Beschreibung (Mietgebühr 2x Stativ + Kabel-Set): Mietgebühr 2x Stativ + Kabel-Set
Position 2 brutto: 30,00

Review:
{
  "number": "A-261202-01",
  "name": "Max Mustermann",
  "address": "Musterstraße 12, 12345 Musterstadt",
  "pickupDate": "05.12.2026",
  "pickupTime": "17:00",
  "returnDate": "06.12.2026",
  "returnTime": "12:00",
  "totals": { "nettoCents": 13445, "mwstCents": 2555, "bruttoCents": 16000, "gesamtCents": 31000 }
}

Geplante Schritte: Drive-Ordner, Google Doc mit Datenblock, State. Keine PDF, kein Entwurf, keine Termine.

Dry-Run: es wurde nichts geschrieben.`,

    "finalize-dryrun.txt": `pnpm start finalize A-261202-01 --dry-run

Änderungen aus dem Google Doc:
 - ABHOLORT: "Lagerstraße 5, 67890 Beispielort" → "Lagerstraße 5, 67890 Beispielort"

Berechnete Summen:
{
  "nettoCents": 13445,
  "mwstCents": 2555,
  "bruttoCents": 16000,
  "gesamtCents": 31000
}

Geplante Schritte: [ber]-Zellen im Doc, HTML/PDF, PDF-Upload, zwei Kalendertermine, Gmail-Entwurf.

Dry-Run: es wurde nichts geschrieben.`
  };

  // Apply sanitization to all text outputs
  const cliOutputs = {};
  for (const [name, content] of Object.entries(rawCliOutputs)) {
    cliOutputs[name] = sanitizeText(content);
  }

  for (const [name, content] of Object.entries(rawCliOutputs)) {
    writeFileSync(join(demoDir, name), sanitizeText(content));
  }

  // 3. Google Doc Datenblock Example
  const docBlock = sanitizeText(`DATEN (vom Tool gelesen)

== EINGABE – bitte prüfen/ergänzen ==
Angebotsnummer: ${DEMO_NUMBER}
Datum: ${DEMO_DATE}
Kunde: Max Mustermann
Kunde Adresse: Musterstraße 12, 12345 Musterstadt
Abholdatum: ${DEMO_PICKUP}
Abholuhrzeit: 17:00
Rückgabedatum: ${DEMO_RETURN}
Rückgabuhrzeit: 12:00
Abholort: Lagerstraße 5, 67890 Beispielort
Kaution: 150,00 €

== POSITIONEN – Netto ODER Brutto eintragen ==
Positionen
Beschreibung | Menge | Einheit | MwSt % | Netto | Brutto
Mietgebühr LD Systems MAUI 28 G3 (2x Top + 1x Sub) | 1,00 | pauschal | 19 % | [ber] 109,24 € | 130,00 €
Mietgebühr 2x Stativ + Kabel-Set | 1,00 | pauschal | 19 % | [ber] 25,21 € | 30,00 €

== BERECHNET – [ber] nicht ändern ==
Netto: [ber] 134,45 €
MwSt Betrag: [ber] 25,55 €
Mietpreis brutto: [ber] 160,00 €
Bei Übergabe zu zahlen: [ber] 310,00 €

ENDE DATEN`);

  writeFileSync(join(demoDir, "doc-datablock.txt"), sanitizeText(docBlock));

  // 4. Calendar Events Example
  const calEvents = sanitizeText(`Kalender-Termine für ${DEMO_NUMBER}:

1. GANZTÄGIGER BLOCK
   Titel: Block Max Mustermann LD Systems MAUI 28 G3 + Zubehör
   Datum: ${DEMO_PICKUP} (ganztägig)
   Beschreibung: Angebot ${DEMO_NUMBER}

2. ABHOLUNG / RÜCKGABE
   Titel: Abholung/Rückgabe Max Mustermann LD Systems MAUI 28 G3 + Zubehör
   Start: ${DEMO_PICKUP}T17:00:00+01:00
   Ende: ${DEMO_RETURN}T12:00:00+01:00
   Zeitzone: Europe/Berlin
   Beschreibung: Angebot ${DEMO_NUMBER} · Abholung und Rückgabe in Lagerstraße 5, 67890 Beispielort`);

  writeFileSync(join(demoDir, "calendar-events.txt"), sanitizeText(calEvents));

  // 5. Gmail Draft Example
  const gmailDraft = sanitizeText(`From: holger.kampffmeyer+dj@gmail.com
To: max@example.com
Subject: Angebot für LD Systems MAUI 28 G3 + Zubehör
Content-Type: multipart/mixed; boundary="----offer..."

------offer...
Content-Type: text/plain; charset="UTF-8"

Hallo Max Mustermann,

anbei das Angebot ${DEMO_NUMBER} für LD Systems MAUI 28 G3 + Zubehör.
Abholung: ${DEMO_PICKUP} 17:00 Uhr, Rückgabe: ${DEMO_RETURN} 12:00 Uhr.

Wenn das so passt, gib mir kurz Bescheid. Bezahlung und Einweisung machen wir dann am Abholtag – Barzahlung, PayPal oder Echtzeitüberweisung sind möglich.

Viele Grüße
Holger

------offer...
Content-Type: application/pdf; name="${DEMO_NUMBER}.pdf"
Content-Disposition: attachment; filename="${DEMO_NUMBER}.pdf"
Content-Transfer-Encoding: base64

[PDF BASE64 DATA...]
------offer...--`);

  writeFileSync(join(demoDir, "gmail-draft.txt"), sanitizeText(gmailDraft));

  console.log("\n✓ Alle Demo-Assets erzeugt in docs/assets/");
  console.log("  - demo-angebot-mietvertrag.pdf (2 Seiten)");
  console.log("  - demo-rechnung.pdf (1 Seite)");
  console.log("  - demo-uebergabeprotokoll.pdf (1 Seite)");
  console.log("  - inquiries.txt, offer-dryrun.txt, finalize-dryrun.txt");
  console.log("  - doc-datablock.txt, calendar-events.txt, gmail-draft.txt");
}

generateDemoAssets().catch(console.error);