import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import type { CliArgs } from "../cli.js";
import { isDryRun, optionString, hasFlag } from "../cli.js";
import type { AppConfig } from "../config.js";
import { loadOffers, upsertOffer } from "../state.js";
import type { OfferStatus } from "../domain.js";

interface ParsedOffer {
  number: string;
  gmailId: string;
  inquiry: {
    gmailId: string;
    source: "pdf";
    sender: string;
    subject: string;
    receivedAt: string;
    name: string;
    email: string;
    address: string;
    occasion: string;
    technique: string;
    pickupDate: string;
    pickupTime: string;
    returnDate: string;
    returnTime: string;
  };
  positions: Array<{
    description: string;
    quantity: number;
    unit: string;
    vatRate: number;
    unitPriceNet: number;
  }>;
  status: OfferStatus;
  createdAt: string;
  originalAngebotNr?: string;
  subItems?: string[];
  offerData: {
    fields: {
      ANGEBOTSNUMMER: string;
      DATUM: string;
      KUNDE_NAME: string;
      KUNDE_ADRESSE: string;
      ABHOL_DATUM: string;
      ABHOL_UHRZEIT: string;
      RUECKGABE_DATUM: string;
      RUECKGABE_UHRZEIT: string;
      ABHOLORT: string;
      KAUTION: string;
      TECHNIK: string;
      BETREFF: string;
      ANLASS: string;
    };
    positionen: Array<{
      description: string;
      quantity: number;
      unit: string;
      vatBasisPoints: number;
      netCents: number;
      grossCents: number;
      priceInput: "net" | "gross";
      subItems?: string[];
    }>;
    totals: {
      nettoCents: number;
      mwstCents: number;
      bruttoCents: number;
      gesamtCents: number;
    };
  };
  dataBlock: string;
  completedSteps: string[];
  driveFolderId: string;
  driveFolderPath: string;
  docId: string;
  docRevisionId: string;
  pdfId: string;
  calendarAllDayEventId: string;
  calendarPickupReturnEventId: string;
  draftId: string;
  finalizedAt: string;
  invoiceNumber?: string;
}

function parsePdfText(text: string): Partial<ParsedOffer> | null {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l);

  // Angebotnummer extrahieren (z.B. "Angebot Ang-2026110902")
  const angebotMatch = text.match(/Angebot\s+(Ang-\d+)/i);
  const angebotNr = angebotMatch ? angebotMatch[1] : `Ang-${Date.now()}`;

  // Kunde extrahieren (zwischen "An:" und "Angebot")
  const kundeBlockMatch = text.match(/An:\s*([\s\S]*?)\s*Angebot/);
  let kundeName = "";
  let kundeEmail = "";
  let kundeAddress = "";
  if (kundeBlockMatch) {
    const block = kundeBlockMatch[1];
    const nameMatch = block.match(/^([^\n]+)/);
    kundeName = nameMatch ? nameMatch[1].trim() : "";
    const emailMatch = block.match(/([\w.-]+@[\w.-]+\.\w+)/);
    kundeEmail = emailMatch ? emailMatch[1] : "";
    // Adresse = Zeilen zwischen Name und Email
    const addrLines = block.split("\n").slice(1).filter((l) => l && !l.includes("@"));
    kundeAddress = addrLines.join(", ");
  }

  // Technik/Position extrahieren
  const technikMatch = text.match(/Angebot\s+Verleih\s+([^\n]+)/i);
  const technik = technikMatch ? technikMatch[1].trim() : "Unbekannt";

  // Abholung/Rückgabe
  const abholMatch = text.match(/Abholung\s+am\s+(\d{2}\.\d{2}\.\d{4})\s+ab\s+(\d{2}:\d{2})/i);
  const rueckMatch = text.match(/Rückgabe\s+bis\s+(\d{2}\.\d{2}\.\d{4})\s+(\d{2}\.\d{2})/i);
  const pickupDate = abholMatch ? abholMatch[1] : "";
  const pickupTime = abholMatch ? abholMatch[2] : "";
  const returnDate = rueckMatch ? rueckMatch[1] : "";
  const returnTime = rueckMatch ? rueckMatch[2] : "";

  // Preise
  const gesamtMatch = text.match(/Gesamtpreis:\s*([\d.,]+)€/i);
  const nettoMatch = text.match(/Nettopreis:\s*([\d.,]+)€/i);
  const mwstMatch = text.match(/Mehrwertsteuer\s+\d+%\s*:\s*([\d.,]+)€/i);
  const brutto = gesamtMatch ? parseFloat(gesamtMatch[1].replace(",", ".")) : 0;
  const netto = nettoMatch ? parseFloat(nettoMatch[1].replace(",", ".")) : 0;
  const mwst = mwstMatch ? parseFloat(mwstMatch[1].replace(",", ".")) : 0;

  // Kaution
  const kautionMatch = text.match(/Kaution.*?(\d+[.,]?\d*)\s*[€€]/i);
  const kaution = kautionMatch ? parseFloat(kautionMatch[1].replace(",", ".")) : 200;

  // Unterpositionen aus Mietvertrag extrahieren – robust & konfigurierbar
  const subItems: string[] = [];
  const mietobjektMatch = text.match(/Mietobjekt[\s\S]*?Bezeichnung([\s\S]*?)(?:Mietzeit|Miete)/i);
  if (mietobjektMatch) {
    const itemsText = mietobjektMatch[1];
    const rawLines = itemsText.split("\n")
      .map((l) => l.trim().replace(/^[-•]\s*/, ""))
      .filter((l) => l && !l.includes("Einweisung"));

    // Heuristik: Equipment-Zeilen enthalten meist Stückzahlen, "x", "Stück", "Kabel", "Mischpult", "Mikrofon", "Lautsprecher", "Licht", "Laser", "Nebel", "Stativ", "Fernbedienung", "Adapter", "Klinke", "XLR"
    const equipmentKeywords = [
      "x ", "× ", "Stück", "Stk", "Kabel", "Mischpult", "Mikrofon", "Lautsprecher",
      "Licht", "Laser", "Nebel", "Stativ", "Fernbedienung", "Adapter", "Klinke",
      "XLR", "Par ", "LED", "Subwoofer", "Fullrange", "Bassreflex", "Partybox",
      "JBL", "LD ", "Maui", "Yamaha", "Eurolite", "KLS", "Showlight", "Stage Bar",
      "Akku", "Funk", "Drahtlos", "Verbinder", "Stecker", "Verlängerung",
      "Mietgebühr", "Partypaket", "DJ-Paket", "Lichtpaket"
    ];
    const noisePatterns = [
      /^[\d.,]+\s*€$/,                    // nur Preis
      /^Gesamtpreis:/i,
      /^Nettopreis:/i,
      /Mehrwertsteuer/i,
      /Zahlungskonditionen/i,
      /Barzahlung|Überweisung|Paypal|IBAN/i,
      /freundlichen Grüße/i,
      /^Holger Kampffmeyer$/i,
      /^-\s*\d+\s+of\s+\d+/i,
      /Mietvertrag|Musikanlage|Zubehör/i,
      /^Preis$/i,
      /^Anlage$/i,
      /^Zubehör$/i,
      /^Angebot\s+\w+/i,
      /^Pos\.\s*\d+/i,
      /^An:/i,
      /^Zwischen\s+dem/i,
      /^Der\s+(Vermieter|Mieter)/i,
      /^das\s+/i,                          // Fortsetzungen wie "das Mischpult..."
      /^für\s+den\s+/i,                    // "für den Anschluss..."
      /^mit\s+/i,                          // "mit..."
      /^inkl\./i,                          // "inkl. ..."
      /^\(.*\)$/,                          // nur Klammern
      /^\d+\s*[-–]\s*$/,                   // "1 -" ohne Inhalt
    ];

    for (const line of rawLines) {
      const isNoise = noisePatterns.some((rx) => rx.test(line));
      const looksLikeEquipment = equipmentKeywords.some((kw) => line.toLowerCase().includes(kw.toLowerCase()));
      // Heuristik: Zeile ist Equipment wenn sie Equipment-Keywords enthält UND kein Noise ist
      // ODER wenn sie mit Zahl + "x" oder "Stück" beginnt (typisch für Positionen)
      const startsWithQty = /^\d+\s*[x×]\s/.test(line) || /^\d+\s*Stück\b/i.test(line) || /^\d+\s*Stk\b/i.test(line);
      if (!isNoise && (looksLikeEquipment || startsWithQty)) {
        subItems.push(line);
      }
    }
  }

  // Original-Angebotsnummer als A-... für unser System
  const ourNumber = angebotNr.replace(/^Ang-/, "A-");

  return {
    number: ourNumber,
    gmailId: `pdf-import-${angebotNr.toLowerCase()}`,
    inquiry: {
      gmailId: `pdf-import-${angebotNr.toLowerCase()}`,
      source: "pdf",
      sender: kundeEmail ? `${kundeName} <${kundeEmail}>` : kundeName,
      subject: `Angebot Verleih ${technik}`,
      receivedAt: new Date().toISOString(),
      name: kundeName,
      email: kundeEmail,
      address: kundeAddress,
      occasion: `Verleih ${technik}`,
      technique: technik,
      pickupDate,
      pickupTime,
      returnDate,
      returnTime,
    },
    positions: [
      {
        description: `Mietgebühr ${technik}`,
        quantity: 1,
        unit: "pauschal",
        vatRate: 0.19,
        unitPriceNet: netto,
      },
    ],
    status: "bestätigt",
    createdAt: new Date().toISOString(),
    // Original-Angebotsnummer für Referenz speichern
    originalAngebotNr: angebotNr,
    subItems,
  };
}

function buildOfferData(parsed: Partial<ParsedOffer>): ParsedOffer["offerData"] {
  const technik = parsed.inquiry?.technique ?? "Unbekannt";
  const nettoCents = Math.round((parsed.positions?.[0]?.unitPriceNet ?? 0) * 100);
  const vatBasisPoints = 1900;
  const mwstCents = Math.round(nettoCents * 0.19);
  const bruttoCents = nettoCents + mwstCents;
  const gesamtCents = bruttoCents; // keine Kaution in Rechnung

  // SubItems aus dem PDF verwenden
  const subItems = parsed.subItems?.length ? parsed.subItems : [
    "2x LD Maui 28 G3, 2x 5m XLR Kabel",
    "1x Yamaha Mischpult",
    "2x Mikrofon, 2x 10m XLR Kabel",
    "1x Anschlusskabel, 2x 6,3 auf 3,5 Klinke für Laptop-Anschluss",
  ];

  const today = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\./g, ".").replace(/\s/g, "");
  const angebotsNummer = parsed.number ?? `A-${today.replace(/\./g, "")}-01`;

  return {
    fields: {
      ANGEBOTSNUMMER: angebotsNummer,
      DATUM: today,
      KUNDE_NAME: parsed.inquiry?.name ?? "Unbekannt",
      KUNDE_ADRESSE: parsed.inquiry?.address ?? "",
      ABHOL_DATUM: parsed.inquiry?.pickupDate ?? "",
      ABHOL_UHRZEIT: parsed.inquiry?.pickupTime ?? "",
      RUECKGABE_DATUM: parsed.inquiry?.returnDate ?? "",
      RUECKGABE_UHRZEIT: parsed.inquiry?.returnTime ?? "",
      ABHOLORT: "Magellanstraße 4, 70771 Leinfelden-Echterdingen",
      KAUTION: "200,00 €",
      TECHNIK: technik,
      BETREFF: `Angebot für ${technik}`,
      ANLASS: parsed.inquiry?.occasion ?? "",
    },
    positionen: [
      {
        description: `Mietgebühr ${technik}`,
        quantity: 1,
        unit: "pauschal",
        vatBasisPoints,
        netCents: nettoCents,
        grossCents: bruttoCents,
        priceInput: "gross" as const,
        subItems,
      },
    ],
    totals: {
      nettoCents,
      mwstCents,
      bruttoCents,
      gesamtCents,
    },
  };
}

function buildDataBlock(offerData: ParsedOffer["offerData"]): string {
  const { fields, positionen, totals } = offerData;
  const posRows = positionen.map((p) => {
    const sub = p.subItems?.join("; ") ?? "";
    const subCol = sub ? ` | ${sub}` : "";
    return `Beschreibung | Menge | Einheit | MwSt % | Netto | Brutto${subCol}\n${p.description} | ${p.quantity.toFixed(2)} | ${p.unit} | 19 % | [ber] ${(p.netCents / 100).toFixed(2)} € | ${(p.grossCents / 100).toFixed(2)} €${subCol}`;
  }).join("\n");

  return `DATEN (vom Tool gelesen)

== EINGABE – bitte prüfen/ergänzen ==
Angebotsnummer: ${fields.ANGEBOTSNUMMER}
Datum: ${fields.DATUM}
Kunde: ${fields.KUNDE_NAME}
Kunde Adresse: ${fields.KUNDE_ADRESSE}
Abholdatum: ${fields.ABHOL_DATUM}
Abholuhrzeit: ${fields.ABHOL_UHRZEIT}
Rückgabedatum: ${fields.RUECKGABE_DATUM}
Rückgabuhrzeit: ${fields.RUECKGABE_UHRZEIT}
Abholort: ${fields.ABHOLORT}
Kaution: ${fields.KAUTION}

== POSITIONEN – Netto ODER Brutto eintragen ==
Positionen
${posRows}

== BERECHNET – [ber] nicht ändern ==
Netto: [ber] ${(totals.nettoCents / 100).toFixed(2)} €
MwSt Betrag: [ber] ${(totals.mwstCents / 100).toFixed(2)} €
Mietpreis brutto: [ber] ${(totals.bruttoCents / 100).toFixed(2)} €
Bei Übergabe zu zahlen: [ber] ${((totals.gesamtCents + 20000) / 100).toFixed(2)} €

ENDE DATEN`;
}

export async function commandImportPdf(args: CliArgs, config: AppConfig): Promise<void> {
  const pdfPath = args.positionals[0];
  if (!pdfPath) {
    throw new Error("Verwendung: import-pdf <pdf-datei> [--invoice] [--dry-run]");
  }

  const doInvoice = hasFlag(args, "invoice");
  const dryRun = isDryRun(args);

  console.log(`Lese PDF: ${pdfPath}`);
  // Use pdf-parse CLI to extract text
  const cliPath = resolve(config.root, "node_modules/.pnpm/pdf-parse@2.4.5/node_modules/pdf-parse/bin/cli.mjs");
  const result = spawnSync("node", [cliPath, "text", pdfPath], { encoding: "utf8", timeout: 30000 });
  if (result.error || result.status !== 0) {
    throw new Error(`PDF-Extraktion fehlgeschlagen: ${result.stderr || result.error?.message}`);
  }
  const text = result.stdout;

  const parsed = parsePdfText(text);
  if (!parsed) {
    throw new Error("Konnte Angebotsdaten aus PDF nicht extrahieren");
  }

  const offerData = buildOfferData(parsed);
  const dataBlock = buildDataBlock(offerData);

  const offer: ParsedOffer = {
    ...parsed,
    offerData,
    dataBlock,
    completedSteps: [
      "state",
      "folder",
      "doc",
      "dataBlock",
      "docData",
      "docWriteBack",
      "pdf",
      "pdfUpload",
      "calendarBlock",
      "calendarPickupReturn",
      "draft",
    ],
    driveFolderId: `pdf-import-folder-${parsed.number}`,
    driveFolderPath: `Vermietungs-Anfragen/${parsed.inquiry?.pickupDate?.replace(/\./g, ".") ?? "unbekannt"}`,
    docId: `pdf-import-doc-${parsed.number}`,
    docRevisionId: `pdf-import-revision-${parsed.number}`,
    pdfId: `pdf-import-pdf-${parsed.number}`,
    calendarAllDayEventId: `pdf-import-cal1-${parsed.number}`,
    calendarPickupReturnEventId: `pdf-import-cal2-${parsed.number}`,
    draftId: `pdf-import-draft-${parsed.number}`,
    finalizedAt: new Date().toISOString(),
  } as ParsedOffer;

  console.log(`\nErkanntes Angebot:`);
  console.log(`  Nummer: ${offer.number}`);
  console.log(`  Kunde: ${offer.inquiry.name} (${offer.inquiry.email})`);
  console.log(`  Technik: ${offer.inquiry.technique}`);
  console.log(`  Abholung: ${offer.inquiry.pickupDate} ${offer.inquiry.pickupTime}`);
  console.log(`  Rückgabe: ${offer.inquiry.returnDate} ${offer.inquiry.returnTime}`);
  console.log(`  Netto: ${(offerData.totals.nettoCents / 100).toFixed(2)} €`);
  console.log(`  Brutto: ${(offerData.totals.bruttoCents / 100).toFixed(2)} €`);

  if (dryRun) {
    console.log("\nDry-Run: State-Eintrag wird nicht gespeichert.");
    return;
  }

  const offers = await loadOffers(config.paths.state);
  const existingIndex = offers.findIndex((e) => e.number === offer.number);
  if (existingIndex >= 0) {
    offers[existingIndex] = offer;
    console.log(`\nAngebot ${offer.number} aktualisiert.`);
  } else {
    offers.push(offer);
    console.log(`\nAngebot ${offer.number} neu angelegt.`);
  }
  writeFileSync(config.paths.state, JSON.stringify(offers, null, 2) + "\n", "utf8");

  if (doInvoice) {
    console.log("\nErzeuge Rechnung...");
    // Hier könnte man commandInvoice aufrufen, aber der braucht OAuth etc.
    // Für jetzt nur Hinweis:
    console.log(`Führe aus: pnpm start invoice ${offer.number} [--dry-run]`);
  }
}