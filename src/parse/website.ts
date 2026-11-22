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

export function parseWishlistPositions(value: string | undefined): ParsedPosition[] {
  if (!value) return [];
  return value.split(/\n+/).map((line) => line.trim()).filter(Boolean).flatMap((line) => {
    if (/^gewünschte geräte|^visitor ip:|^don't want these emails|^manage notifications|^this e-mail was sent from|^powered by$|^web3forms$|^report spam|^https?:\/\//i.test(line)) return [];
    const m = line.match(/^(.+?)\s*\(ab\s*(\d+[\.,]?\d*)\s*€\s*\/\s*Tag\)$/i);
    if (m) {
      const grossCents = parseEuroCents(m[2] ?? "");
      if (grossCents && grossCents > 0) return [{ description: m[1].trim(), grossCents }];
    }
    const cleaned = line.replace(/\s*\(ab\s+[^)]*\)\s*$/i, "").trim();
    return cleaned ? [{ description: cleaned, grossCents: 0 }] : [];
  });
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
    positions: merklistePositions
  };
}
