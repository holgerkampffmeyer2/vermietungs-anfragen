import type { OfferData } from "../domain.js";
import { centsToEuros, formatQuantity, formatVatPercent } from "./pricing.js";

export function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char] as string);
}

function positionRows(data: OfferData): string {
  const rows = data.positionen.map((position, index) => {
    const subItemsHtml = position.subItems && position.subItems.length > 0
      ? `<ul class="sub-items">${position.subItems.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "";
    return `
        <tr>
          <td class="pos-nr">${index + 1}.</td>
          <td><strong>${escapeHtml(position.description)}</strong>${subItemsHtml}</td>
          <td class="qty">${formatQuantity(position.quantity)}</td>
          <td class="unit">${escapeHtml(position.unit)}</td>
          <td class="vat">${formatVatPercent(position.vatBasisPoints)}</td>
          <td class="num">${centsToEuros(position.netCents)}</td>
          <td class="num">${centsToEuros(position.grossCents)}</td>
        </tr>`;
  });

  const kaution = centsToEuros(data.totals.gesamtCents - data.totals.bruttoCents);
  rows.push(`
        <tr>
          <td class="pos-nr">${rows.length + 1}.</td>
          <td><strong>Kaution</strong><span class="pos-detail">0 % MwSt., Rückzahlung nach ordnungsgemäßer Rückgabe</span></td>
          <td class="qty">1,00</td>
          <td class="unit">pauschal</td>
          <td class="vat">0 %</td>
          <td class="num">${kaution}</td>
          <td class="num">${kaution}</td>
        </tr>`);
  return rows.join("\n");
}

/** Aus genau einem Datensatz werden beide Seiten des Angebots erzeugt. */
export function renderOfferHtml(templateHtml: string, data: OfferData): string {
  const values: Record<string, string> = {
    ...data.fields,
    NETTO: centsToEuros(data.totals.nettoCents),
    MWST_BETRAG: centsToEuros(data.totals.mwstCents),
    MIETPREIS_BRUTTO: centsToEuros(data.totals.bruttoCents),
    GESAMTBETRAG: centsToEuros(data.totals.gesamtCents),
    POSITIONEN: positionRows(data)
  };

  let html = templateHtml;
  for (const [key, value] of Object.entries(values)) {
    html = html.replaceAll(`{{${key}}}`, key === "POSITIONEN" ? value : escapeHtml(value));
  }
  const unresolved = [...new Set(html.match(/\{\{[A-Z_]+\}\}/g) ?? [])];
  if (unresolved.length > 0) {
    throw new Error(`Unaufgelöste Tokens: ${unresolved.join(", ")}`);
  }
  return html;
}
