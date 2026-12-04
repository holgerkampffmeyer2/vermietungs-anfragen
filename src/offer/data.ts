import type { OfferData, OfferFieldKey, OfferFieldValues, PricedPosition } from "../domain.js";
import {
  centsToEuros,
  eurosToCents,
  formatQuantity,
  formatVatPercent,
  parseQuantity,
  parseVatPercent,
  priceFromInput,
  totalsFor
} from "./pricing.js";
import { Result, isOk, ok } from "../result.js";
import { isValidGermanDate, isValidTime } from "../util/date.js";

export interface FieldRule {
  key: OfferFieldKey;
  label: string;
  token: string;
  editable: boolean;
  format: "text" | "date" | "time" | "euro";
  required: boolean;
}

export interface CalculatedRule {
  key: string;
  label: string;
  token: string;
}

export interface TemplateMap {
  blockStart: string;
  blockEnd: string;
  previewHeading: string;
  sectionInput: string;
  sectionPositions: string;
  sectionCalculated: string;
  calculatedPrefix: string;
  fields: FieldRule[];
  positionsTable: {
    heading: string;
    columns: string[];
    inputColumns: string[];
    calculatedColumns: string[];
    emptyRowsAllowed: number;
  };
  calculated: CalculatedRule[];
}

export interface ParseResult {
  data?: OfferData;
  errors: string[];
}

interface ParsedRow {
  description: string;
  quantity: number;
  unit: string;
  vatText: string;
  netText: string;
  grossText: string;
  subItemsText: string;
}

function emptyFields(schema: TemplateMap): OfferFieldValues {
  return Object.fromEntries(schema.fields.map((field) => [field.key, ""])) as OfferFieldValues;
}

function applyDerivedFields(fields: OfferFieldValues, positionen: PricedPosition[]): void {
  const technik = (positionen[0]?.description ?? "").replace(/^Mietgebühr\s+/i, "").trim();
  fields.TECHNIK = technik;
  fields.BETREFF = technik ? `Angebot für ${technik}` : "";
  fields.ANLASS = "";
}

function validateFields(fields: OfferFieldValues, schema: TemplateMap): string[] {
  const errors: string[] = [];
  for (const rule of schema.fields) {
    const value = (fields[rule.key] ?? "").trim();
    if (rule.required && value === "") {
      errors.push(`${rule.label} darf nicht leer sein`);
      continue;
    }
    if (value === "") {
      continue;
    }
    if (rule.format === "date" && !isValidGermanDate(value)) {
      errors.push(`${rule.label} muss im Format TT.MM.JJJJ sein: "${value}"`);
    }
    if (rule.format === "time" && !isValidTime(value)) {
      errors.push(`${rule.label} muss im Format HH:MM sein: "${value}"`);
    }
    if (rule.format === "euro" && !eurosToCents(value).ok) {
      errors.push(`${rule.label} ist kein gültiger Betrag: "${value}"`);
    }
  }
  return errors;
}

function splitLabel(line: string): { label: string; value: string } | null {
  const index = line.indexOf(":");
  if (index < 0) {
    return null;
  }
  return { label: line.slice(0, index).trim(), value: line.slice(index + 1).trim() };
}

export function extractDataBlock(text: string, schema: TemplateMap): string | null {
  const start = text.indexOf(schema.blockStart);
  const end = text.indexOf(schema.blockEnd, start + schema.blockStart.length);
  if (start < 0 || end < 0) {
    return null;
  }
  return text.slice(start, end + schema.blockEnd.length);
}

/** Liest den Datenblock und leitet daraus den einzigen Datensatz für beide Seiten ab. */
export function parseDataBlock(
  text: string,
  schema: TemplateMap,
  defaultVatBasisPoints: number
): ParseResult {
  const block = extractDataBlock(text, schema);
  if (!block) {
    return { errors: [`Datenblock ${schema.blockStart} … ${schema.blockEnd} fehlt`] };
  }

  const fields = emptyFields(schema);
  const editableLabels = new Map<string, FieldRule>(
    schema.fields.filter((field) => field.editable).map((field) => [field.label, field])
  );
  const calculatedLabels = new Map<string, CalculatedRule>(
    schema.calculated.map((rule) => [rule.label, rule])
  );
  const rows: ParsedRow[] = [];
  const errors: string[] = [];
  let inPositions = false;
  let skipHeader = false;

  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === schema.blockStart || line === schema.blockEnd) {
      continue;
    }
    if (line === schema.sectionInput || line === schema.sectionPositions || line === schema.sectionCalculated) {
      inPositions = false;
      skipHeader = false;
      continue;
    }
    if (line === schema.positionsTable.heading) {
      inPositions = true;
      skipHeader = true;
      continue;
    }

    const pair = splitLabel(line);
    const editable = pair ? editableLabels.get(pair.label) : undefined;
    if (pair && editable) {
      inPositions = false;
      fields[editable.key] = pair.value.replace(schema.calculatedPrefix, "").trim();
      continue;
    }
    if (pair && calculatedLabels.has(pair.label)) {
      inPositions = false;
      continue;
    }

    if (inPositions) {
      if (skipHeader) {
        skipHeader = false;
        continue;
      }
      const cells = line.split("|").map((cell) => cell.trim());
      const columnCount = schema.positionsTable.columns.length;
      // Legacy-Docs (vor der Unterpositionen-Spalte) haben eine Spalte weniger.
      if (cells.length !== columnCount && cells.length !== columnCount - 1) {
        errors.push(`Positionszeile hat ${cells.length} statt ${columnCount} Spalten: "${line}"`);
        continue;
      }
      if (cells.every((cell) => cell === "")) {
        continue;
      }
      const [description, quantityText, unit, vatText, netText, grossText, subItemsText = ""] = cells;
      const quantityResult = parseQuantity(quantityText);
      if (!quantityResult.ok || quantityResult.value <= 0) {
        errors.push(`Position "${description}": ungültige Menge "${quantityText}"`);
      }
      rows.push({
        description,
        quantity: quantityResult.ok ? quantityResult.value : 1,
        unit,
        vatText,
        netText: netText.includes(schema.calculatedPrefix) ? "" : netText.trim(),
        grossText: grossText.includes(schema.calculatedPrefix) ? "" : grossText.trim(),
        subItemsText: subItemsText ?? ""
      });
    }
  }

  errors.push(...validateFields(fields, schema));

  const kautionResult = eurosToCents(fields.KAUTION);
  if (!kautionResult.ok) {
    errors.push("Kaution ist kein gültiger Betrag");
  }
  const kautionCents = kautionResult.ok ? kautionResult.value : 0;
  const positionen: PricedPosition[] = [];
  for (const [index, row] of rows.entries()) {
    const vatBasisPointsResult = row.vatText.trim() === ""
      ? ok(defaultVatBasisPoints)
      : parseVatPercent(row.vatText);
    if (!vatBasisPointsResult.ok || vatBasisPointsResult.value > 10_000) {
      errors.push(`Position ${index + 1}: ungültiger MwSt-Satz "${row.vatText}"`);
      continue;
    }
    const vatBasisPoints = vatBasisPointsResult.value;
    const price = priceFromInput(row.netText, row.grossText, vatBasisPoints, `Position ${index + 1}`);
    if (!price.ok) {
      errors.push(price.error);
      continue;
    }
    const subItems = row.subItemsText ? row.subItemsText.split(";").map(s => s.trim()).filter(s => s) : [];
    positionen.push({
      description: row.description,
      quantity: row.quantity,
      unit: row.unit,
      vatBasisPoints,
      netCents: price.netCents,
      grossCents: price.grossCents,
      priceInput: price.input,
      subItems: subItems.length > 0 ? subItems : undefined
    });
  }

  if (positionen.length === 0 && errors.length === 0) {
    errors.push("Mindestens eine Position muss angegeben werden");
  }
  if (errors.length > 0 || !kautionResult.ok) {
    return { errors };
  }

  applyDerivedFields(fields, positionen);
  return {
    data: { fields, positionen, totals: totalsFor(positionen, kautionCents) },
    errors: []
  };
}

function priceCell(
  value: string,
  isCalculated: boolean,
  calculatedPrefix: string
): string {
  return isCalculated ? `${calculatedPrefix} ${value}` : value;
}

/** Erzeugt den Datenblock für ein neues Google Doc. */
export function serializeDataBlock(data: OfferData, schema: TemplateMap): string {
  applyDerivedFields(data.fields, data.positionen);
  const lines: string[] = [schema.blockStart, "", schema.sectionInput];
  for (const rule of schema.fields) {
    lines.push(`${rule.label}: ${data.fields[rule.key] ?? ""}`);
  }
  lines.push("", schema.sectionPositions, schema.positionsTable.heading, schema.positionsTable.columns.join(" | "));
  for (const position of data.positionen) {
    const netMarked = position.priceInput === "gross";
    const grossMarked = position.priceInput === "net";
    lines.push(
      [
        position.description,
        formatQuantity(position.quantity),
        position.unit,
        formatVatPercent(position.vatBasisPoints),
        priceCell(centsToEuros(position.netCents), netMarked, schema.calculatedPrefix),
        priceCell(centsToEuros(position.grossCents), grossMarked, schema.calculatedPrefix),
        (position.subItems ?? []).join("; ")
      ].join(" | ")
    );
  }
  lines.push("", schema.sectionCalculated, schema.calculated.map((rule) => `${rule.label}: ${schema.calculatedPrefix} ${calculatedValue(rule.key, data)}`).join("\n"), "", schema.blockEnd);
  return lines.join("\n");
}

function calculatedValue(key: string, data: OfferData): string {
  switch (key) {
    case "NETTO": return centsToEuros(data.totals.nettoCents);
    case "MWST_BETRAG": return centsToEuros(data.totals.mwstCents);
    case "MIETPREIS_BRUTTO": return centsToEuros(data.totals.bruttoCents);
    case "GESAMTBETRAG": return centsToEuros(data.totals.gesamtCents);
    default: return "";
  }
}

/**
 * Aktualisiert ausschließlich als `[ber]` markierte Werte. Vom Menschen
 * ausgefüllte Zellen und Felder bleiben unverändert erhalten.
 */
export function updateCalculatedInBlock(text: string, data: OfferData, schema: TemplateMap): string {
  const block = extractDataBlock(text, schema);
  if (!block) {
    return text;
  }

  const calculatedLabels = new Map(schema.calculated.map((rule) => [rule.label, rule.key]));
  let positionIndex = 0;
  let skipHeader = false;
  const updated = block.split(/\r?\n/).map((rawLine) => {
    const line = rawLine.trim();
    if (line === schema.positionsTable.heading) {
      skipHeader = true;
      return rawLine;
    }
    if (skipHeader) {
      skipHeader = false;
      return rawLine;
    }
    const cells = rawLine.split("|");
    const columnCount = schema.positionsTable.columns.length;
    if (cells.length === columnCount || cells.length === columnCount - 1) {
      const position = data.positionen[positionIndex];
      positionIndex += 1;
      if (!position) {
        return rawLine;
      }
      return cells
        .map((cell, columnIndex) => {
          const name = schema.positionsTable.columns[columnIndex];
          if (!schema.positionsTable.calculatedColumns.includes(name) || !cell.includes(schema.calculatedPrefix)) {
            return cell;
          }
          const formatted = name === "Netto"
            ? centsToEuros(position.netCents)
            : centsToEuros(position.grossCents);
          return cell.replace(/\[ber\]\s*[^|]*/, `${schema.calculatedPrefix} ${formatted}`);
        })
        .join("|");
    }
    const pair = splitLabel(line);
    if (!pair) {
      return rawLine;
    }
    const key = calculatedLabels.get(pair.label);
    if (!key) {
      return rawLine;
    }
    return rawLine.replace(/(:\s*).*$/, `$1${schema.calculatedPrefix} ${calculatedValue(key, data)}`);
  });

  return text.replace(block, updated.join("\n"));
}
