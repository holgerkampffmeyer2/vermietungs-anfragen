import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import type { CliArgs } from "../cli.js";
import { isDryRun, hasFlag } from "../cli.js";
import type { AppConfig } from "../config.js";
import { createOAuthClient } from "../google/auth.js";
import { driveClient, uploadPdf } from "../google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally } from "../google/folder.js";
import { createDraftWithPdf, gmailClient } from "../google/gmail.js";
import { centsToEuros, formatQuantity, formatVatPercent } from "../offer/pricing.js";
import { escapeHtml } from "../offer/render.js";
import { copyAssets, readTemplate, renderPdf, writeHtml } from "../pdf.js";
import { ask, confirm } from "../prompt.js";
import { loadOffers, markStep, upsertOffer } from "../state.js";

function invoiceNumber(offerNumber: string): string {
  return offerNumber.replace(/^A-/, "R-");
}

export async function commandInvoice(args: CliArgs, config: AppConfig): Promise<void> {
  const number = args.positionals[0];
  if (!number) throw new Error("Verwendung: invoice <angebotsnummer> [--dry-run] [--paid-at-pickup]");
  const offer = (await loadOffers(config.paths.state)).find((e) => e.number === number);
  if (!offer?.offerData) throw new Error(`Angebot ${number} nicht gefunden oder ohne Angebotsdaten`);
  const missingBank = [config.env.BANK_NAME, config.env.BANK_IBAN, config.env.BANK_BIC].filter((v) => !v);
  if (missingBank.length > 0) throw new Error("Bankdaten fehlen in .env: BANK_NAME/BANK_IBAN/BANK_BIC");

  const paidAtPickup = hasFlag(args, "paid-at-pickup");

  const data = offer.offerData;
  const invNr = offer.invoiceNumber ?? invoiceNumber(number);
  const rows = data.positionen.map((p, i) => {
    const subItemsHtml = p.subItems && p.subItems.length > 0
      ? `<div class="pos-subitems">${p.subItems.map((si) => `<div class="subitem">• ${escapeHtml(si)}</div>`).join("")}</div>`
      : "";
    return `
        <tr>
          <td class="pos-nr">${i + 1}.</td>
          <td><strong>${escapeHtml(p.description)}</strong>${subItemsHtml}</td>
          <td class="qty">${formatQuantity(p.quantity)}</td>
          <td class="unit">${escapeHtml(p.unit)}</td>
          <td class="vat">${formatVatPercent(p.vatBasisPoints)}</td>
          <td class="num">${centsToEuros(p.netCents)}</td>
          <td class="num">${centsToEuros(p.grossCents)}</td>
        </tr>`;
  }).join("\n");

  const zahlungshinweis = paidAtPickup
    ? "Der Betrag wurde bei Abholung bezahlt."
    : "Bitte überweisen Sie den Rechnungsbetrag innerhalb von 14 Tagen auf das unten genannte Konto. Als Verwendungszweck geben Sie bitte Rechnung " + invNr + " an.";

  const values: Record<string, string> = {
    RECHNUNGSNUMMER: invNr, RECHNUNGSTYP: "Rechnung",
    RECHNUNG_LEAD: "anbei erhalten Sie die Rechnung für die Vermietung.",
    RECHNUNGSDATUM: data.fields.DATUM, LEISTUNGSDATUM: data.fields.ABHOL_DATUM,
    ANGEBOTSNUMMER: data.fields.ANGEBOTSNUMMER, KUNDE_NAME: data.fields.KUNDE_NAME,
    KUNDE_ADRESSE: data.fields.KUNDE_ADRESSE, TECHNIK: data.fields.TECHNIK, POSITIONEN: rows,
    NETTO: centsToEuros(data.totals.nettoCents), MWST_BETRAG: centsToEuros(data.totals.mwstCents),
    GESAMT: centsToEuros(data.totals.bruttoCents), ZAHLUNGSFRIST: "14 Tagen",
    VERWENDUNGSZWECK: `Rechnung ${invNr}`,
    ZAHLUNGSHINWEIS: zahlungshinweis,
    BANK: config.env.BANK_NAME ?? "", IBAN: config.env.BANK_IBAN ?? "", BIC: config.env.BANK_BIC ?? ""
  };

  console.log(`Rechnung ${invNr} für ${number} · ${values.GESAMT} · nur auf Kundenwunsch`);
  console.log(`Bank: ${values.BANK} / ${values.IBAN}`);
  if (isDryRun(args)) { console.log("\nDry-Run: es wurde nichts geschrieben."); return; }
  if (!await confirm("Rechnung erzeugen, hochladen und Entwurf anlegen?")) { console.log("Abgebrochen."); return; }

  let tpl = readTemplate(resolve(config.root, "template/rechnung.html"));
  const css = readFileSync(resolve(config.root, "template/assets/document.css"), "utf8");
  tpl = tpl.replace('<link rel="stylesheet" href="assets/document.css">', `<style>\n${css}\n</style>`);
  for (const [k, v] of Object.entries(values)) tpl = tpl.replaceAll(`{{${k}}}`, k === "POSITIONEN" ? v : escapeHtml(v));
  const unresolved = [...new Set(tpl.match(/\{\{[A-Z_]+\}\}/g) ?? [])];
  if (unresolved.length) throw new Error(`Unaufgelöste Tokens: ${unresolved.join(", ")}`);

  const htmlPath = join(config.paths.output, `${invNr}.html`);
  const pdfPath = join(config.paths.output, `${invNr}.pdf`);
  writeHtml(htmlPath, tpl);
  copyAssets(join(config.root, "template/assets"), config.paths.output);
  const pdf = await renderPdf(htmlPath, pdfPath, config.paths.playwrightProject);

  const auth = createOAuthClient(config.paths.clientSecret);
  const drive = driveClient(auth);
  const folder = offer.driveFolderId && offer.driveFolderPath
    ? { id: offer.driveFolderId, path: offer.driveFolderPath, localPath: config.paths.localMirror ? join(config.paths.localMirror, offer.driveFolderPath.split("/").pop() ?? "") : undefined }
    : await ensureOfferFolder(drive, config, data.fields.ABHOL_DATUM);
  offer.driveFolderId = folder.id; offer.driveFolderPath = folder.path;
  const fileId = await uploadPdf(drive, folder.id, `${invNr}.pdf`, pdf);
  mirrorPdfLocally(folder.localPath, pdfPath, `${invNr}.pdf`);

  const gmail = gmailClient(auth);
  const draftId = await createDraftWithPdf(gmail, {
    from: config.env.GMAIL_USER, to: offer.inquiry.email,
    subject: `Rechnung ${invNr} – ${data.fields.TECHNIK}`,
    body: [`Hallo ${data.fields.KUNDE_NAME},`,``,`anbei erhalten Sie die Rechnung ${invNr} über ${values.GESAMT}.`,`Zahlungsfrist: ${values.ZAHLUNGSFRIST}. Verwendungszweck: ${values.VERWENDUNGSZWECK}.`,``,`Mit freundlichen Grüßen`,`Holger Kampffmeyer`].join("\n"),
    attachmentName: `${invNr}.pdf`, attachment: pdf
  });
  offer.invoiceNumber = invNr;
  offer.status = "rechnung";
  markStep(offer, "invoice");
  await upsertOffer(config.paths.state, offer);
  console.log(`\nRechnung erstellt: ${pdfPath} · Drive ${fileId} · Entwurf ${draftId}`);
}
