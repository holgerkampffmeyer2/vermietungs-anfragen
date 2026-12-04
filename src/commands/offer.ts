import { join } from "node:path";
import type { CliArgs } from "../cli.js";
import { isDryRun, optionString } from "../cli.js";
import type { AppConfig } from "../config.js";
import type { OfferData, OfferState } from "../domain.js";
import { createOAuthClient } from "../google/auth.js";
import { createDocFromHtml, driveClient } from "../google/drive.js";
import { ensureOfferFolder } from "../google/folder.js";
import { docsClient, insertTextAtStart } from "../google/docs.js";
import { gmailClient, readMessage, searchInquiries } from "../google/gmail.js";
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
import { addDays, formatGermanDate, gmailDate, germanToIso } from "../util/date.js";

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

export async function commandOffer(args: CliArgs, config: AppConfig): Promise<void> {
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

  const catalog = loadCatalog(config.paths.catalog);
  const parsedPositions = parsed.positions.length > 0
    ? parsed.positions
    : [{ description: technique, grossCents: conversation.agreedPrice ?? 0 }];

  const positionen = [];
  for (const [index, pos] of parsedPositions.entries()) {
    const desc = await ask(`Position ${index + 1} Beschreibung`, pos.description);
    const product = findProduct(catalog, desc);
    const suggestionCents = pos.grossCents > 0 ? pos.grossCents : product ? Math.round(product.priceValue * 100) : 0;
    const grossSuggestion = suggestionCents > 0 ? centsToEuros(suggestionCents) : "";
    const grossText = await ask(`Position ${index + 1} brutto${grossSuggestion ? ` (Vorschlag ${grossSuggestion})` : ""}`, grossSuggestion);
    const grossCentsResult = eurosToCents(grossText);
    if (!grossCentsResult.ok || grossCentsResult.value <= 0) {
      throw new Error(`Ungültiger Mietpreis für Position ${index + 1}: ${grossText}`);
    }
    const grossCents = grossCentsResult.value;
    const subItemsSuggestion = index === 0 ? conversation.subItems.join("; ") : "";
    const subItemsText = await ask(
      `Position ${index + 1} Unterpositionen (mit ; getrennt)`,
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
  }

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

  await upsertOffer(config.paths.state, offer);
  markStep(offer, Step.STATE);

  const drive = driveClient(auth);
  const folder = await ensureOfferFolder(drive, config, pickupDate);
  offer.driveFolderId = folder.id;
  offer.driveFolderPath = folder.path;
  markStep(offer, Step.FOLDER);
  await upsertOffer(config.paths.state, offer);

  const html = renderOfferHtml(readTemplate(config.paths.template), data);
  writeHtml(join(config.paths.output, `${number}.html`), html);
  copyAssets(join(config.root, "template/assets"), config.paths.output);

  const docName = `Ang-${fileName(name)}-${fileName(technique)}-${pickupDate}`;
  offer.docId = await createDocFromHtml(drive, folder.id, docName, html);
  markStep(offer, Step.DOC);
  await upsertOffer(config.paths.state, offer);

  const docs = docsClient(auth);
  offer.docRevisionId = await insertTextAtStart(docs, offer.docId, offer.dataBlock ?? "");
  markStep(offer, Step.DATA_BLOCK);
  await upsertOffer(config.paths.state, offer);

  console.log(`\nOrdner: ${folder.path}${folder.localPath ? ` (lokal: ${folder.localPath})` : " (lokaler Spiegel deaktiviert)"}`);
  console.log(`Bereit: https://docs.google.com/document/d/${offer.docId}/edit`);
  console.log(`Datenblock oben ergänzen/korrigieren, dann: pnpm start finalize ${number}`);
}
