import { join } from "node:path";
import type { CliArgs } from "../cli.js";
import { hasFlag, isDryRun, optionString } from "../cli.js";
import type { AppConfig } from "../config.js";
import type { OfferData, OfferState } from "../domain.js";
import { createOAuthClient } from "../google/auth.js";
import { createDocFromHtml, driveClient } from "../google/drive.js";
import { ensureOfferFolder } from "../google/folder.js";
import { docsClient, insertTextAtStart } from "../google/docs.js";
import { gmailClient, readMessage, searchInquiries } from "../google/gmail.js";
import { readFileSync } from "node:fs";
import { findProduct, loadCatalog } from "../offer/catalog.js";
import { parseDataBlock, serializeDataBlock } from "../offer/data.js";
import { centsToEuros, eurosToCents, netFromGross, totalsFor } from "../offer/pricing.js";
import { renderOfferHtml } from "../offer/render.js";
import { defaultTimes } from "../offer/times.js";
import { parseWebsiteMail } from "../parse/website.js";
import { parseConversation } from "../parse/conversation.js";
import { getThreadMessages } from "../google/gmail.js";
import { copyAssets, readTemplate, writeHtml } from "../pdf.js";
import { ask, confirm } from "../prompt.js";
import { markStep, nextOfferNumber, upsertOffer } from "../state.js";
import { Step } from "../steps.js";
import { addDays, formatGermanDate, gmailDate, germanToIso, isValidGermanDate, isValidTime } from "../util/date.js";

function buildQuery(args: CliArgs, config: AppConfig): string {
  const parts: string[] = [];
  const date = optionString(args, "date");
  if (date) {
    parts.push(`after:${gmailDate(date)}`, `before:${gmailDate(addDays(date, 1))}`);
  }
  const source = optionString(args, "source");
  if (source === "website") {
    parts.push(`subject:"${config.env.GMAIL_WEBSITE_SUBJECT}"`);
  }
  const query = optionString(args, "q");
  if (query) {
    parts.push(`"${query.replace(/"/g, "")}"`);
  }
  if (parts.length === 0) {
    parts.push(`newer_than:${config.env.GMAIL_DEFAULT_LOOKBACK_DAYS}d`);
  }
  return parts.join(" ");
}

function fileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9äöüÄÖÜß.-]+/g, "-").replace(/^-+|-+$/g, "");
}

interface PositionSuggestion {
  description: string;
  grossCents: number;
  subItems?: string[];
}

function readFilePositions(args: CliArgs): PositionSuggestion[] | undefined {
  const positionsFile = optionString(args, "positions-file");
  if (!positionsFile) {
    return undefined;
  }
  return (JSON.parse(readFileSync(positionsFile, "utf8")) as Array<{
    description: string;
    grossCents?: number;
    grossEuro?: number;
    subItems?: string[] | string;
  }>)
    .map((p) => ({
      description: String(p.description ?? "").trim(),
      grossCents: typeof p.grossCents === "number"
        ? p.grossCents
        : typeof p.grossEuro === "number"
          ? Math.round(p.grossEuro * 100)
          : 0,
      subItems: Array.isArray(p.subItems)
        ? p.subItems
        : typeof p.subItems === "string"
          ? p.subItems.split(";").map((item) => item.trim()).filter(Boolean)
          : undefined
    }))
    .filter((p) => p.description.length > 0);
}

async function collectPositions(
  args: CliArgs,
  config: AppConfig,
  suggestions: PositionSuggestion[],
  conversationSubItems: string[] = []
): Promise<OfferData["positionen"]> {
  const catalog = loadCatalog(config.paths.catalog);
  const positionen: OfferData["positionen"] = [];
  const collectPosition = async (index: number, suggestion: PositionSuggestion): Promise<void> => {
    const desc = await ask(`Position ${index + 1} Beschreibung (leer = überspringen)`, suggestion.description);
    if (!desc.trim()) {
      console.log(`  Position ${index + 1} übersprungen.`);
      return;
    }
    const product = findProduct(catalog, desc);
    const suggestionCents = suggestion.grossCents > 0 ? suggestion.grossCents : product ? Math.round(product.priceValue * 100) : 0;
    const grossSuggestion = suggestionCents > 0 ? centsToEuros(suggestionCents) : "";
    const grossText = await ask(`Position ${index + 1} brutto${grossSuggestion ? ` (Vorschlag ${grossSuggestion})` : ""}`, grossSuggestion);
    const grossCentsResult = eurosToCents(grossText);
    if (!grossCentsResult.ok || grossCentsResult.value <= 0) {
      throw new Error(`Ungültiger Mietpreis für Position ${index + 1}: ${grossText}`);
    }
    const grossCents = grossCentsResult.value;
    const explicitSuggestion = (suggestion.subItems ?? []).join("; ");
    const conversationSuggestion = index === 0 && positionen.length === 0 ? conversationSubItems.join("; ") : "";
    const productFeatures = product?.features?.filter((item) => item.trim().length > 0) ?? [];
    const isPackage = product?.category === "Paket" || /paket/i.test(product?.title ?? "") || /paket/i.test(desc);
    const subItemsSuggestion = explicitSuggestion || conversationSuggestion || (isPackage && productFeatures.length > 0 ? productFeatures.join("; ") : "");
    const subItemsText = await ask(
      `Position ${index + 1} Unterpositionen (mit ; getrennt${isPackage ? ", Paket-Inhalt" : ""})`,
      subItemsSuggestion
    );
    const subItems = subItemsText.split(";").map((item) => item.trim()).filter(Boolean);
    positionen.push({
      description: `Mietgebühr ${desc}`,
      quantity: 1,
      unit: "pauschal",
      vatBasisPoints: config.vatBasisPoints,
      netCents: netFromGross(grossCents, config.vatBasisPoints),
      grossCents,
      priceInput: "gross" as const,
      subItems: subItems.length > 0 ? subItems : undefined
    });
  };

  for (let index = 0; index < suggestions.length; index += 1) {
    await collectPosition(index, suggestions[index] as PositionSuggestion);
  }
  while (await confirm(positionen.length === 0 ? "Position hinzufügen? (mindestens 1 nötig)" : "Weitere Position hinzufügen?")) {
    await collectPosition(positionen.length, { description: "", grossCents: 0 });
  }
  if (positionen.length === 0) {
    throw new Error("Keine Positionen erfasst. Angebot abgebrochen.");
  }
  return positionen;
}

async function writeOfferPreparation(
  auth: ReturnType<typeof createOAuthClient>,
  config: AppConfig,
  offer: OfferState,
  data: OfferData,
  technique: string
): Promise<void> {
  await upsertOffer(config.paths.state, offer);
  markStep(offer, Step.STATE);

  const drive = driveClient(auth);
  const folder = await ensureOfferFolder(drive, config, offer.inquiry.pickupDate);
  offer.driveFolderId = folder.id;
  offer.driveFolderPath = folder.path;
  markStep(offer, Step.FOLDER);
  await upsertOffer(config.paths.state, offer);

  const html = renderOfferHtml(readTemplate(config.paths.template), data);
  writeHtml(join(config.paths.output, `${offer.number}.html`), html);
  copyAssets(join(config.root, "template/assets"), config.paths.output);

  const docName = `Ang-${fileName(offer.inquiry.name)}-${fileName(technique)}-${offer.inquiry.pickupDate}`;
  offer.docId = await createDocFromHtml(drive, folder.id, docName, html);
  markStep(offer, Step.DOC);
  await upsertOffer(config.paths.state, offer);

  const docs = docsClient(auth);
  offer.docRevisionId = await insertTextAtStart(docs, offer.docId, offer.dataBlock ?? "");
  markStep(offer, Step.DATA_BLOCK);
  await upsertOffer(config.paths.state, offer);

  console.log(`\nOrdner: ${folder.path}${folder.localPath ? ` (lokal: ${folder.localPath})` : " (lokaler Spiegel deaktiviert)"}`);
  console.log(`Bereit: https://docs.google.com/document/d/${offer.docId}/edit`);
  console.log(`Datenblock oben ergänzen/korrigieren, dann: pnpm start finalize ${offer.number}`);
}

export async function commandOffer(args: CliArgs, config: AppConfig): Promise<void> {
  if (hasFlag(args, "manual")) {
    await commandOfferManual(args, config);
    return;
  }
  const auth = createOAuthClient(config.paths.clientSecret);
  const gmail = gmailClient(auth);
  const hits = await searchInquiries(gmail, buildQuery(args, config));
  if (hits.length === 0) {
    console.log("Keine Anfragen gefunden.");
    return;
  }

  hits.forEach((hit, index) => {
    console.log(`${index + 1}. ${hit.date} | ${hit.subject} | ${hit.sender}`);
  });
  const byId = optionString(args, "id");
  const selected = byId
    ? hits.find((hit) => hit.id === byId)
    : hits[Number(await ask("Treffer wählen (0 = Abbruch)", "1")) - 1];
  if (!selected) {
    console.log("Abgebrochen.");
    return;
  }

  // Vollständigen Thread laden und parsen
  const threadMessages = selected.threadId
    ? await getThreadMessages(gmail, selected.threadId)
    : [{ sender: selected.sender, date: selected.date, subject: selected.subject, body: (await readMessage(gmail, selected.id)).body, isFromMe: false }];
  
  const conversation = parseConversation(threadMessages);
  const parsed = conversation.inquiry;
  
  console.log("\nGeparste Anfrage (Basis-Formular):", JSON.stringify(parsed, null, 2));
  if (conversation.subItems.length > 0) {
    console.log("\nGefundene Teilpositionen aus Verlauf:");
    conversation.subItems.forEach((item, i) => console.log(`  ${i + 1}. ${item}`));
  }
  if (conversation.agreedPrice) {
    console.log(`\nVereinbarter Preis aus Verlauf: ${centsToEuros(conversation.agreedPrice)} (Brutto)`);
  }

  const name = await ask("Kundenname", parsed.name);
  const email = await ask("E-Mail", parsed.email);
  const address = await ask("Adresse", conversation.inquiry.address || parsed.address);
  const technique = await ask("Technik", parsed.technique);
  const occasion = parsed.occasion ?? "";
  
  // Zeiten aus Korrekturen im Verlauf bevorzugen
  const initialPickupDate = conversation.correctedPickupDate ?? parsed.miettermin;
  const initialPickupTime = conversation.correctedPickupTime ?? config.env.DEFAULT_PICKUP_TIME;
  const initialReturnDate = conversation.correctedReturnDate ?? (parsed.miettermin ? addDays(parsed.miettermin, 1) : "");
  const initialReturnTime = conversation.correctedReturnTime ?? config.env.DEFAULT_RETURN_TIME;
  
  const times = defaultTimes(initialPickupDate, initialPickupTime, initialReturnTime)
    ?? defaultTimes(await ask("Miettermin (TT.MM.JJJJ)"), config.env.DEFAULT_PICKUP_TIME, config.env.DEFAULT_RETURN_TIME);
  if (!times) {
    throw new Error("Kein gültiger Miettermin angegeben");
  }

  const pickupDate = await ask("Abholdatum", times.pickupDate);
  const pickupTime = await ask("Abholuhrzeit", times.pickupTime);
  const returnDate = await ask("Rückgabedatum", times.returnDate);
  const returnTime = await ask("Rückgabuhrzeit", times.returnTime);

  const filePositions = readFilePositions(args);
  const parsedPositions = filePositions && filePositions.length > 0
    ? filePositions
    : parsed.positions.length > 0
      ? [...parsed.positions]
      : [{ description: technique, grossCents: conversation.agreedPrice ?? 0 }];

  console.log(`\nErkannte Positionen (${parsedPositions.length}):`);
  parsedPositions.forEach((p, i) => {
    const price = p.grossCents > 0 ? ` (${centsToEuros(p.grossCents)} € brutto)` : "";
    console.log(`  ${i + 1}. ${p.description}${price}`);
  });
  if (parsedPositions.length <= 1 && (parsed.notes ?? "").length > 40) {
    console.log("  Hinweis: Freitext enthält Details – bitte prüfen, ob weitere Positionen fehlen.");
  }

  const positionen = await collectPositions(args, config, parsedPositions, conversation.subItems);

  const number = await nextOfferNumber(config.paths.counter, new Date(), !isDryRun(args));
  const data: OfferData = {
    fields: {
      ANGEBOTSNUMMER: number,
      BETREFF: `Angebot für ${technique}`,
      DATUM: formatGermanDate(new Date()),
      KUNDE_NAME: name,
      KUNDE_ADRESSE: address,
      TECHNIK: technique,
      ANLASS: "",
      ABHOL_DATUM: pickupDate,
      ABHOL_UHRZEIT: pickupTime,
      RUECKGABE_DATUM: returnDate,
      RUECKGABE_UHRZEIT: returnTime,
      ABHOLORT: config.paths.defaultPickupLocation,
      KAUTION: centsToEuros(config.env.DEFAULT_DEPOSIT_EUR * 100)
    },
    positionen,
    totals: totalsFor(positionen, config.env.DEFAULT_DEPOSIT_EUR * 100)
  };

  // Roundtrip-Guard: Ein Doc, dessen Datenblock nicht wieder parsbar ist,
  // darf gar nicht erst entstehen. Das verhindert den 6/7-Spalten-Fehler.
  const dataBlock = serializeDataBlock(data, config.schema);
  const roundtrip = parseDataBlock(dataBlock, config.schema, config.vatBasisPoints);
  if (!roundtrip.data || roundtrip.errors.length > 0) {
    throw new Error(
      "Der erzeugte Datenblock ist ungültig:\n" +
        roundtrip.errors.map((error) => ` - ${error}`).join("\n")
    );
  }

  const firstMsg = threadMessages[0];
  const offer: OfferState = {
    number,
    gmailId: selected.id,
    inquiry: {
      gmailId: selected.id,
      source: "website",
      sender: firstMsg.sender,
      subject: selected.subject,
      receivedAt: firstMsg.date,
      name,
      email,
      address,
      occasion,
      technique,
      pickupDate,
      pickupTime,
      returnDate,
      returnTime
    },
    positions: [{
      description: positionen[0]?.description ?? technique,
      quantity: 1,
      unit: "pauschal",
      vatRate: config.vatBasisPoints / 10_000,
      unitPriceNet: positionen[0].netCents / 100
    }],
    status: "vorbereitet",
    createdAt: new Date().toISOString(),
    offerData: data,
    dataBlock,
    completedSteps: []
  };

  console.log("\nReview:", JSON.stringify({ number, name, address, pickupDate, pickupTime, returnDate, returnTime, totals: data.totals }, null, 2));
  console.log("\nGeplante Schritte: Drive-Ordner, Google Doc mit Datenblock, State. Keine PDF, kein Entwurf, keine Termine.");
  console.log("\nDatenblock:\n" + dataBlock);

  if (isDryRun(args)) {
    console.log("\nDry-Run: es wurde nichts geschrieben.");
    return;
  }
  if (!await confirm("Vorbereitung ausführen?")) {
    console.log("Abgebrochen.");
    return;
  }

  await writeOfferPreparation(auth, config, offer, data, technique);
}

/**
 * Manueller Modus für Anfragen ohne Gmail-Thread (z. B. mündlich oder aus einem Prompt).
 * Es wird keine Gmail-Suche und keine Mail gelesen; alle Angaben kommen aus CLI-Optionen
 * oder den üblichen Prompts. Danach läuft genau dieselbe Pipeline wie im Gmail-Modus.
 */
async function commandOfferManual(args: CliArgs, config: AppConfig): Promise<void> {
  const optionOrAsk = async (key: string, label: string): Promise<string> => {
    const fromOption = optionString(args, key);
    const value = (fromOption !== undefined ? fromOption : await ask(label)).trim();
    if (!value) {
      throw new Error(`${label} darf nicht leer sein`);
    }
    return value;
  };

  console.log("\nManueller Modus: keine Gmail-Suche, Angaben aus CLI/Prompt.");
  const name = await optionOrAsk("name", "Kundenname");
  const email = await optionOrAsk("email", "E-Mail");
  const address = await optionOrAsk("address", "Adresse");

  const filePositions = readFilePositions(args);
  if (!filePositions || filePositions.length === 0) {
    throw new Error("Manueller Modus benötigt --positions-file <datei.json> mit mindestens einer Position.");
  }
  console.log(`\nPositionen aus Datei (${filePositions.length}):`);
  filePositions.forEach((position, index) => {
    console.log(`  ${index + 1}. ${position.description} (${centsToEuros(position.grossCents)} brutto)`);
  });
  const positionen = await collectPositions(args, config, filePositions);

  const technique = optionString(args, "technique")?.trim()
    || positionen[0].description.replace(/^Mietgebühr\s+/i, "").trim();
  const occasion = optionString(args, "occasion")?.trim() ?? "";

  const pickupDate = await optionOrAsk("pickup-date", "Abholdatum");
  const pickupTime = await optionOrAsk("pickup-time", "Abholuhrzeit");
  const returnDate = await optionOrAsk("return-date", "Rückgabedatum");
  const returnTime = await optionOrAsk("return-time", "Rückgabuhrzeit");
  for (const [label, value] of [["Abholdatum", pickupDate], ["Rückgabedatum", returnDate]] as const) {
    if (!isValidGermanDate(value)) {
      throw new Error(`${label} muss im Format TT.MM.JJJJ sein: ${value}`);
    }
  }
  for (const [label, value] of [["Abholuhrzeit", pickupTime], ["Rückgabuhrzeit", returnTime]] as const) {
    if (!isValidTime(value)) {
      throw new Error(`${label} muss im Format HH:MM sein: ${value}`);
    }
  }

  const depositText = optionString(args, "deposit")?.trim()
    ?? centsToEuros(config.env.DEFAULT_DEPOSIT_EUR * 100);
  const depositResult = eurosToCents(depositText);
  if (!depositResult.ok || depositResult.value < 0) {
    throw new Error(`Ungültige Kaution: ${depositText}`);
  }
  const depositCents = depositResult.value;

  const number = await nextOfferNumber(config.paths.counter, new Date(), !isDryRun(args));
  const data: OfferData = {
    fields: {
      ANGEBOTSNUMMER: number,
      BETREFF: `Angebot für ${technique}`,
      DATUM: formatGermanDate(new Date()),
      KUNDE_NAME: name,
      KUNDE_ADRESSE: address,
      TECHNIK: technique,
      ANLASS: occasion,
      ABHOL_DATUM: pickupDate,
      ABHOL_UHRZEIT: pickupTime,
      RUECKGABE_DATUM: returnDate,
      RUECKGABE_UHRZEIT: returnTime,
      ABHOLORT: config.paths.defaultPickupLocation,
      KAUTION: centsToEuros(depositCents)
    },
    positionen,
    totals: totalsFor(positionen, depositCents)
  };

  const dataBlock = serializeDataBlock(data, config.schema);
  const roundtrip = parseDataBlock(dataBlock, config.schema, config.vatBasisPoints);
  if (!roundtrip.data || roundtrip.errors.length > 0) {
    throw new Error(
      "Der erzeugte Datenblock ist ungültig:\n" +
        roundtrip.errors.map((error) => ` - ${error}`).join("\n")
    );
  }

  const manualId = `manual-${formatGermanDate(new Date()).replaceAll(".", "")}-${number}`;
  const offer: OfferState = {
    number,
    gmailId: manualId,
    inquiry: {
      gmailId: manualId,
      source: "direct",
      sender: email,
      subject: `Manuelle Anfrage: ${technique}`,
      receivedAt: new Date().toISOString(),
      name,
      email,
      address,
      occasion,
      technique,
      pickupDate,
      pickupTime,
      returnDate,
      returnTime,
      notes: "Anfrage aus Prompt/CLI ohne Gmail-Thread"
    },
    positions: [{
      description: positionen[0].description,
      quantity: 1,
      unit: "pauschal",
      vatRate: config.vatBasisPoints / 10_000,
      unitPriceNet: positionen[0].netCents / 100
    }],
    status: "vorbereitet",
    createdAt: new Date().toISOString(),
    offerData: data,
    dataBlock,
    completedSteps: []
  };

  console.log("\nReview:", JSON.stringify({
    number, name, email, address, technique, occasion,
    pickupDate, pickupTime, returnDate, returnTime,
    kaution: centsToEuros(depositCents), totals: data.totals
  }, null, 2));
  console.log("\nGeplante Schritte: Drive-Ordner, Google Doc mit Datenblock, State. Keine PDF, kein Entwurf, keine Termine.");
  console.log("\nDatenblock:\n" + dataBlock);

  if (isDryRun(args)) {
    console.log("\nDry-Run: es wurde nichts geschrieben.");
    return;
  }
  if (!await confirm("Vorbereitung ausführen?")) {
    console.log("Abgebrochen.");
    return;
  }

  const auth = createOAuthClient(config.paths.clientSecret);
  await writeOfferPreparation(auth, config, offer, data, technique);
}
