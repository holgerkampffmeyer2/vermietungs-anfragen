import type { InquirySource } from "../domain.js";

export interface ParsedPosition {
  description: string;
  grossCents: number;
}

export interface ParsedInquiry {
  source: InquirySource;
  sender: string;
  subject: string;
  name: string;
  email: string;
  phone?: string;
  address: string;
  occasion?: string;
  technique: string;
  miettermin: string;
  notes?: string;
  positions: ParsedPosition[];
}

export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(tr|div|p|table)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const LABELS: Record<string, string[]> = {
  name: ["name", "vorname nachname"],
  email: ["email", "e-mail"],
  phone: ["telefonnummer", "telefon", "phone"],
  address: ["straße hausnummer plz stadt", "straße", "adresse", "street"],
  houseNumber: ["hausnummer", "housenumber"],
  zip: ["plz", "postleitzahl", "zip"],
  city: ["stadt", "ort", "address city"],
  occasion: ["anlass", "event type"],
  music: ["musikwiedergabe", "music source"],
  technique: ["gewünschte technik", "technik", "equipment"],
  merkliste: ["merkliste", "merkliste items", "cart"],
  miettermin: ["miettermin", "rental start"],
  notes: ["weitere informationen", "weitere infos", "message"]
};

function isKnownLabel(line: string): boolean {
  const nextNorm = line.toLowerCase().replace(/:$/, "").trim();
  return Object.values(LABELS).some((ls) => ls.includes(nextNorm) || ls.some((l) => new RegExp(`^${l}\\s*:`, "i").test(line)));
}

function field(lines: string[], labels: string[]): string | undefined {
  let emptyMatch = false;
  for (const [index, line] of lines.entries()) {
    const normalized = line.toLowerCase().replace(/:$/, "").trim();
    if (labels.includes(normalized)) {
      const colon = line.indexOf(":");
      const inline = colon >= 0 ? line.slice(colon + 1).trim() : "";
      if (inline) return inline;
      for (let j = index + 1; j < lines.length; j++) {
        const next = lines[j]?.trim() ?? "";
        if (!next) continue;
        if (isKnownLabel(next)) { emptyMatch = true; break; }
        const block = collectBlock(lines, j);
        if (block) return block;
        emptyMatch = true;
        break;
      }
      if (!emptyMatch) emptyMatch = true;
      continue;
    }
    for (const label of labels) {
      const match = new RegExp(`^${label}\\s*:\\s*(.+)$`, "i").exec(line);
      if (match) return match[1]?.trim();
    }
  }
  return emptyMatch ? "" : undefined;
}

function collectBlock(lines: string[], start: number): string {
  const out: string[] = [];
  for (let j = start; j < lines.length; j++) {
    const next = lines[j]?.trim() ?? "";
    if (!next) { if (out.length) break; continue; }
    if (isKnownLabel(next)) break;
    out.push(next);
  }
  return out.join("\n");
}

function parseEuroCents(value: string): number | null {
  const m = value.replace(/\s+/g, " ").match(/(\d{1,3}(?:[.\s]\d{3})*|\d+)(?:[.,](\d{1,2}))?/);
  if (!m) return null;
  const whole = Number((m[1] ?? "0").replace(/[.\s]/g, ""));
  const frac = (m[2] ?? "").padEnd(2, "0").slice(0, 2);
  if (!Number.isFinite(whole)) return null;
  return whole * 100 + Number(frac || "0");
}

function normalizePositionDescription(value: string): string {
  return value
    .replace(/^[-*•]+\s*/, "")
    .replace(/^\d+[.)]\s+/, "")
    .replace(/^(?:gerne\s+)?(?:zusätzlich(?:\s+auch)?(?:\s+noch)?|plus|und|auch)\s+(?=\S)/i, "")
    .replace(/^(?:noch\s+)?(?:ein|eine|einen|einem|einer|das|die|der|den|dem)\s+(?=\S)/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:!?]+$/, "");
}

function pushPosition(positions: ParsedPosition[], description: string, grossCents: number): void {
  const cleaned = normalizePositionDescription(description);
  if (!cleaned || cleaned.length < 3) return;
  if (/^(?:hi|hallo|hey|guten tag|moin|viele grüße|viele gruesse|danke|ist das|wäre das|waere das)$/i.test(cleaned)) return;
  if (/\b(verfügbar|verfuegbar|anfrage|buchen|reservier|fragen)\b/i.test(cleaned) && !/\b(paket|lautsprecher|box|mikrofon|licht|stagebar|nebel|mischpult|subwoofer|partybox|led)\b/i.test(cleaned)) return;
  const key = cleaned.toLowerCase();
  const existing = positions.find((p) => p.description.toLowerCase() === key);
  if (existing) {
    if (existing.grossCents === 0 && grossCents > 0) existing.grossCents = grossCents;
    return;
  }
  positions.push({ description: cleaned, grossCents });
}

export function parseWishlistPositions(value: string | undefined): ParsedPosition[] {
  if (!value) return [];
  const positions: ParsedPosition[] = [];
  for (const line of value.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    if (/^gewünschte geräte|^visitor ip:|^don't want these emails|^manage notifications|^this e-mail was sent from|^powered by$|^web3forms$|^report spam\b|^https?:\/\//i.test(line)) continue;
    const m = line.match(/^(.+?)\s*\(ab\s*(\d+[\.,]?\d*)\s*€\s*\/\s*Tag\)$/i);
    if (m) {
      const grossCents = parseEuroCents(m[2] ?? "");
      if (grossCents && grossCents > 0) pushPosition(positions, m[1] ?? "", grossCents);
      continue;
    }
    const cleaned = line.replace(/\s*\(ab\s+[^)]*\)\s*$/i, "").trim();
    pushPosition(positions, cleaned, 0);
  }
  return positions;
}

/**
 * Extrahiert Positionen aus Freitext (z. B. "Partypaket für 160€/Tag ... zusätzlich LED Stage Bar für 15€/Tag").
 * Konservativ: nur Segmente mit erkennbarem Preis und Technik-Begriff.
 */
export function parsePositionsFromText(value: string | undefined): ParsedPosition[] {
  if (!value) return [];
  const positions: ParsedPosition[] = [];
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return [];
  const segments = text.split(/(?:\n+|[.!?]+\s+|\s+(?:und\s+)?(?:zusätzlich|zusaetzlich)(?:\s+auch)?(?:\s+noch)?\s+|\s+plus\s+|\s*;\s*)/i);
  for (const segment of segments) {
    const s = segment.trim();
    if (!s) continue;
    const hasTech = /\b(paket|partypaket|lautsprecher|box(?:en)?|partybox|mikrofon|licht|stagebar|led|laser|nebel|mischpult|subwoofer|monitor|beamer|moving head|powerstation|kabel|stativ|dj)\b/i.test(s);
    const priceRe = /(\d{1,3}(?:[.\s]\d{3})*|\d+)(?:[.,](\d{1,2}))?\s*€(?:\s*\/\s*tag)?/ig;
    let match: RegExpExecArray | null;
    let picked = false;
    while ((match = priceRe.exec(s)) !== null) {
      if (!hasTech) continue;
      const grossCents = parseEuroCents(match[0]);
      if (!grossCents || grossCents <= 0) continue;
      let desc = s.slice(0, match.index);
      desc = desc.replace(/.*?\b(?:buchen|mieten|anfragen|nehmen|hätten|haetten|brauchen|würden|wuerden|möchten|moechten|gerne)\b[^A-Za-zÄÖÜäöüß0-9]*/i, "");
      desc = desc.replace(/\b(?:für|fuer|zu|je|preis|kosten|kostet|à|a)\b\s*$/i, "");
      desc = normalizePositionDescription(desc);
      // häufige Einleitung vor erstem Produkt entfernen
      desc = desc.replace(/^.*?\b(?:gerne|noch)\b\s+/i, (m0) => /paket|lautsprecher|box|mikrofon|licht|stagebar|led|laser|nebel|mischpult|subwoofer|beamer|dj/i.test(desc.slice(m0.length)) ? "" : m0);
      if (desc.length < 3) continue;
      pushPosition(positions, desc, grossCents);
      picked = true;
    }
    if (picked) continue;
    // Ohne Preis nur übernehmen, wenn Segment wie eine klare Produktzeile aussieht
    if (hasTech && /^(?:[-*•]|\d+\.|(?:zusätzlich|zusaetzlich|plus)\b)/i.test(s)) {
      pushPosition(positions, s, 0);
    }
  }
  return positions;
}

export function parseWebsiteMail(body: string, sender: string, subject: string): ParsedInquiry {
  const lines = stripHtml(body).split("\n");
  const get = (key: keyof typeof LABELS) => field(lines, LABELS[key] ?? [])?.trim();
  const street = get("address") ?? "";
  const address = [street, get("houseNumber"), get("zip"), get("city")].filter(Boolean).join(" ");
  const wanted = get("technique") ?? "";
  const merklisteRaw = get("merkliste") ?? "";
  const merklistePositions = parseWishlistPositions(merklisteRaw);
  const merkliste = merklistePositions.map((p) => p.description).join(", ").trim();
  const recommendation = /empfehlung|beratung|brauchen|keine technik/i.test(wanted);
  const normalizedWanted = wanted.trim();
  const technique = recommendation && merkliste
    ? merklistePositions[0]?.description ?? merkliste
    : merkliste && !normalizedWanted
      ? merklistePositions[0]?.description ?? merkliste
      : normalizedWanted || merklistePositions[0]?.description || merkliste;
  const occasionParts = [get("occasion"), get("music") ? `Musikwiedergabe: ${get("music")}` : ""].filter(Boolean);
  const notesRaw = get("notes") ?? "";
  const notes = notesRaw.replace(/^Gewünschte Geräte aus der Merkliste:?[\s\S]*$/i, "").trim() || undefined;
  const notePositions = parsePositionsFromText(notes);
  const positions = [...merklistePositions];
  for (const pos of notePositions) {
    const key = pos.description.toLowerCase();
    const existing = positions.find((p) => p.description.toLowerCase() === key);
    if (existing) {
      if (existing.grossCents === 0 && pos.grossCents > 0) existing.grossCents = pos.grossCents;
      continue;
    }
    positions.push(pos);
  }
  return {
    source: "website",
    sender,
    subject,
    name: get("name") ?? "",
    email: get("email") ?? sender.replace(/^.*<(.+)>$/, "$1"),
    phone: get("phone"),
    address,
    occasion: occasionParts.join(" · ") || undefined,
    technique,
    miettermin: get("miettermin") ?? "",
    notes,
    positions
  };
}
