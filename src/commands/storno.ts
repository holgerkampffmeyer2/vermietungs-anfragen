import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import type { CliArgs } from "../cli.js";
import { isDryRun, optionString } from "../cli.js";
import type { AppConfig } from "../config.js";
import { createOAuthClient } from "../google/auth.js";
import { driveClient, uploadPdf } from "../google/drive.js";
import { ensureOfferFolder, mirrorPdfLocally } from "../google/folder.js";
import { createDraftWithPdf, gmailClient } from "../google/gmail.js";
import { centsToEuros, formatQuantity, formatVatPercent, netFromGross } from "../offer/pricing.js";
import { escapeHtml } from "../offer/render.js";
import { copyAssets, readTemplate, renderPdf, writeHtml } from "../pdf.js";
import { ask, confirm } from "../prompt.js";
import { loadOffers, markStep, upsertOffer } from "../state.js";

function parseGermanDate(value: string): Date | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
}
function germanNow(): string { const d=new Date(); return [d.getDate(),d.getMonth()+1,d.getFullYear()].map(n=>String(n).padStart(2,"0")).join("."); }

export async function commandStorno(args: CliArgs, config: AppConfig): Promise<void> {
  const number = args.positionals[0];
  if (!number) throw new Error("Verwendung: storno <angebotsnummer> [--grund ...] [--dry-run]");
  const offer = loadOffers(config.paths.state).find((e) => e.number === number);
  if (!offer?.offerData) throw new Error(`Angebot ${number} nicht gefunden oder ohne Angebotsdaten`);
  const missingBank = [config.env.BANK_NAME, config.env.BANK_IBAN, config.env.BANK_BIC].filter((v) => !v);
  if (missingBank.length > 0) throw new Error("Bankdaten fehlen in .env: BANK_NAME/BANK_IBAN/BANK_BIC");

  const data = offer.offerData;
  const pickup = parseGermanDate(data.fields.ABHOL_DATUM);
  const hoursBefore = pickup ? (pickup.getTime() - Date.now()) / 36e5 : 9999;
  const freeH = config.config.cancellation.freeHoursBeforePickup;
  const defaultRate = hoursBefore < 0 ? config.config.cancellation.noShowRate : hoursBefore < freeH ? config.config.cancellation.lateFeeRate : 0;
  const reason = optionString(args, "grund") ?? await ask("Stornogrund", hoursBefore < 0 ? "Nichterscheinen" : "Absage");
  const rateText = await ask(`Stornosatz (0 = kostenfrei, ${config.config.cancellation.lateFeeRate} = spät, ${config.config.cancellation.noShowRate} = No-Show)`, String(defaultRate));
  const rate = Number(rateText.replace(",", "."));
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new Error(`Ungültiger Stornosatz: ${rateText}`);
  if (rate === 0) { console.log("Kostenfreie Stornierung: keine Storno-Rechnung."); if (!isDryRun(args) && await confirm("Status auf storniert setzen?")) { offer.status="storniert"; upsertOffer(config.paths.state, offer); } return; }

  const bruttoCents = Math.round(data.totals.bruttoCents * rate);
  const nettoCents = netFromGross(bruttoCents, config.vatBasisPoints);
  const mwstCents = bruttoCents - nettoCents;
  const invNr = (offer.invoiceNumber ?? number.replace(/^A-/,"R-")).replace(/^R-/, "RS-");
  const rows = `
        <tr>
          <td class="pos-nr">1.</td>
          <td><strong>Stornogebühr ${Math.round(rate*100)} % – ${escapeHtml(data.fields.TECHNIK)}</strong><span class="pos-detail">Angebot ${escapeHtml(number)} · ${escapeHtml(reason)}</span></td>
          <td class="qty">1,00</td><td class="unit">pauschal</td><td class="vat">${formatVatPercent(config.vatBasisPoints)}</td>
          <td class="num">${centsToEuros(nettoCents)}</td><td class="num">${centsToEuros(bruttoCents)}</td>
        </tr>`;
  console.log(`Storno ${number}: ${Math.round(rate*100)}% = ${centsToEuros(bruttoCents)} brutto · ${reason}`);
  if (isDryRun(args)) { console.log("\nDry-Run: es wurde nichts geschrieben."); return; }
  if (!await confirm("Storno-Rechnung erzeugen, hochladen und Entwurf anlegen?")) { console.log("Abgebrochen."); return; }

  const values: Record<string, string> = {
    RECHNUNGSNUMMER: invNr, RECHNUNGSTYP: "Storno-Rechnung",
    RECHNUNG_LEAD: `anbei erhalten Sie die Storno-Rechnung aufgrund von: ${reason}.`,
    RECHNUNGSDATUM: germanNow(), LEISTUNGSDATUM: data.fields.ABHOL_DATUM,
    ANGEBOTSNUMMER: data.fields.ANGEBOTSNUMMER, KUNDE_NAME: data.fields.KUNDE_NAME,
    KUNDE_ADRESSE: data.fields.KUNDE_ADRESSE, TECHNIK: data.fields.TECHNIK, POSITIONEN: rows,
    NETTO: centsToEuros(nettoCents), MWST_BETRAG: centsToEuros(mwstCents), GESAMT: centsToEuros(bruttoCents),
    ZAHLUNGSFRIST: "14 Tagen", VERWENDUNGSZWECK: `Storno ${invNr}`,
    BANK: config.env.BANK_NAME ?? "", IBAN: config.env.BANK_IBAN ?? "", BIC: config.env.BANK_BIC ?? ""
  };
  let tpl = readTemplate(resolve(config.root, "template/rechnung.html"));
  const css = readFileSync(resolve(config.root, "template/assets/document.css"), "utf8");
  tpl = tpl.replace('<link rel="stylesheet" href="assets/document.css">', `<style>\n${css}\n</style>`);
  for (const [k,v] of Object.entries(values)) tpl = tpl.replaceAll(`{{${k}}}`, k==="POSITIONEN"?v:escapeHtml(v));
  const unresolved = [...new Set(tpl.match(/\{\{[A-Z_]+\}\}/g) ?? [])];
  if (unresolved.length) throw new Error(`Unaufgelöste Tokens: ${unresolved.join(", ")}`);

  const htmlPath = join(config.paths.output, `${invNr}.html`);
  const pdfPath = join(config.paths.output, `${invNr}.pdf`);
  writeHtml(htmlPath, tpl); copyAssets(join(config.root,"template/assets"), config.paths.output);
  const pdf = await renderPdf(htmlPath, pdfPath);
  const auth = createOAuthClient(config.paths.clientSecret);
  const drive = driveClient(auth);
  const folder = offer.driveFolderId && offer.driveFolderPath ? {id:offer.driveFolderId,path:offer.driveFolderPath, localPath: config.paths.localMirror ? join(config.paths.localMirror, offer.driveFolderPath.split("/").pop() ?? "") : undefined} : await ensureOfferFolder(drive, config, data.fields.ABHOL_DATUM);
  offer.driveFolderId = folder.id; offer.driveFolderPath = folder.path;
  const fileId = await uploadPdf(drive, folder.id, `${invNr}.pdf`, pdf);
  mirrorPdfLocally(folder.localPath, pdfPath, `${invNr}.pdf`);
  const gmail = gmailClient(auth);
  const draftId = await createDraftWithPdf(gmail, { from: config.env.GMAIL_USER, to: offer.inquiry.email, subject: `Storno-Rechnung ${invNr} – ${data.fields.TECHNIK}`, body: [`Hallo ${data.fields.KUNDE_NAME},`,``,`anbei erhalten Sie die Storno-Rechnung ${invNr} über ${values.GESAMT} (${Math.round(rate*100)} % des Mietpreises).`,`Grund: ${reason}`,``,`Mit freundlichen Grüßen`,`Holger Kampffmeyer`].join("\n"), attachmentName: `${invNr}.pdf`, attachment: pdf });
  offer.invoiceNumber = invNr; offer.status = "storniert"; markStep(offer, "storno"); upsertOffer(config.paths.state, offer);
  console.log(`\nStorno erstellt: ${pdfPath} · Drive ${fileId} · Entwurf ${draftId}`);
}
