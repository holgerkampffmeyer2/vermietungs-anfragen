import type { InquirySource } from "../domain.js";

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
  address: ["straße hausnummer plz stadt", "straße", "adresse"],
  houseNumber: ["hausnummer"],
  zip: ["plz", "postleitzahl"],
  city: ["stadt", "ort"],
  occasion: ["anlass"],
  technique: ["gewünschte technik", "technik"],
  merkliste: ["merkliste"],
  miettermin: ["miettermin"],
  notes: ["weitere informationen", "weitere infos"]
};

function field(lines: string[], labels: string[]): string | undefined {
  for (const [index, line] of lines.entries()) {
    const normalized = line.toLowerCase().replace(/:$/, "").trim();
    if (labels.includes(normalized)) {
      const colon = line.indexOf(":");
      const inline = colon >= 0 ? line.slice(colon + 1).trim() : "";
      return inline || lines[index + 1]?.trim() || "";
    }
    for (const label of labels) {
      const match = new RegExp(`^${label}\\s*:\\s*(.+)$`, "i").exec(line);
      if (match) {
        return match[1]?.trim();
      }
    }
  }
  return undefined;
}

export function parseWebsiteMail(body: string, sender: string, subject: string): ParsedInquiry {
  const lines = stripHtml(body).split("\n");
  const get = (key: keyof typeof LABELS) => field(lines, LABELS[key] ?? [])?.trim();
  const street = get("address") ?? "";
  const address = [street, get("houseNumber"), get("zip"), get("city")].filter(Boolean).join(" ");
  const wanted = get("technique") ?? "";
  const merklisteRaw = get("merkliste") ?? "";
  const merkliste = merklisteRaw.replace(/\s*\(ab\s+[^)]*\)\s*$/i, "").trim();
  const recommendation = /empfehlung|beratung|brauchen|keine technik/i.test(wanted);
  const normalizedWanted = wanted.trim();
  const technique = recommendation && merkliste
    ? merkliste
    : merkliste && !normalizedWanted
      ? merkliste
      : normalizedWanted || merkliste;
  return {
    source: "website",
    sender,
    subject,
    name: get("name") ?? "",
    email: get("email") ?? sender.replace(/^.*<(.+)>$/, "$1"),
    phone: get("phone"),
    address,
    occasion: get("occasion"),
    technique,
    miettermin: get("miettermin") ?? "",
    notes: get("notes")
  };
}
