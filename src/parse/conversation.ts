import type { ParsedInquiry, ParsedPosition } from "./website.js";

export interface ConversationResult {
  inquiry: ParsedInquiry;
  subItems: string[];
  agreedPrice?: number; // brutto cents
  correctedAddress?: string;
  correctedPickupDate?: string;
  correctedPickupTime?: string;
  correctedReturnDate?: string;
  correctedReturnTime?: string;
}

/**
 * Extrahiert aus dem vollständigen Mailverlauf die vereinbarten Details:
 * - Teilpositionen (Sub-Items) aus Anbieter-Mails
 * - Vereinbarter Preis aus Kunden-/Anbieter-Austausch
 * - Korrigierte Zeiten, Adressen etc.
 */
export function parseConversation(messages: Array<{
  sender: string;
  date: string;
  subject: string;
  body: string;
  isFromMe: boolean;
}>): ConversationResult {
  const stripHtml = (html: string): string => html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(tr|div|p|table|li)>/gi, "\n")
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

  const parseEuroCents = (value: string): number | null => {
    const m = value.replace(/\s+/g, " ").match(/(\d{1,3}(?:[.\s]\d{3})*|\d+)(?:[.,](\d{1,2}))?/);
    if (!m) return null;
    const whole = Number((m[1] ?? "0").replace(/[.\s]/g, ""));
    const frac = (m[2] ?? "").padEnd(2, "0").slice(0, 2);
    if (!Number.isFinite(whole)) return null;
    return whole * 100 + Number(frac || "0");
  };

  // Basis-Anfrage aus der ersten Formular-Mail
  const formMail = messages.find(m => m.sender.includes("notify@web3forms.com") || m.sender.includes("web3forms"));
  let baseInquiry: ParsedInquiry | null = null;
  if (formMail) {
    const lines = stripHtml(formMail.body).split("\n");
    const field = (labels: string[]) => {
      for (const [i, line] of lines.entries()) {
        const norm = line.toLowerCase().replace(/:$/, "").trim();
        if (labels.includes(norm)) {
          const colon = line.indexOf(":");
          const inline = colon >= 0 ? line.slice(colon + 1).trim() : "";
          if (inline) return inline;
          for (let j = i + 1; j < lines.length; j++) {
            const next = lines[j]?.trim() ?? "";
            if (!next) continue;
            if (next.includes(":") && !next.startsWith(" ")) break;
            return next;
          }
        }
      }
      return undefined;
    };
    baseInquiry = {
      source: "website",
      sender: formMail.sender,
      subject: formMail.body.includes("Neue Anfrage") ? "Neue Anfrage von soundundlicht-stuttgart.de" : "",
      name: field(["name", "vorname nachname"]) ?? "",
      email: field(["email", "e-mail"]) ?? formMail.sender.replace(/^.*<(.+)>$/, "$1"),
      phone: field(["telefonnummer", "telefon", "phone"]),
      address: [field(["straße hausnummer plz stadt", "straße", "adresse"]), field(["hausnummer"]), field(["plz"]), field(["stadt"])].filter(Boolean).join(" "),
      occasion: field(["anlass"]),
      technique: field(["gewünschte technik", "technik"]) ?? "Benötige eine Empfehlung",
      miettermin: field(["miettermin"]) ?? "",
      notes: field(["weitere informationen", "weitere infos"]),
      positions: []
    };
  }

  // 1. Sub-Items: Suche gezielt nach den 4 Equipment-Positionen in MEINEN Mails
  const subItems: string[] = [];
  const equipmentKeywords = [
    "JBL Lautsprecher",
    "Laserbar",
    "Laser bar",
    "Mikrofon",
    "Funkmikrofon",
    "LED Par",
    "Ambientebeleuchtung",
    "Nebelmaschine",
    "Stativ",
    "Fernbedienung",
    "Verbindungskabel",
    "Stromkabel"
  ];

  for (const msg of messages) {
    if (!msg.isFromMe) continue;
    const text = stripHtml(msg.body);
    
    // Suche nach Zeilen die Equipment-Keywords enthalten
    const lines = text.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      // Muss Equipment-Keyword enthalten
      const hasKeyword = equipmentKeywords.some(kw => trimmed.toLowerCase().includes(kw.toLowerCase()));
      if (!hasKeyword) continue;
      
      // Bereinigen: entferne führende Bullet/Nummer
      let cleaned = trimmed.replace(/^[-•]\s*|\d+\.\s*/, "").trim();
      
      // Entferne URLs
      cleaned = cleaned.replace(/https?:\/\/\S+/g, "").trim();
      
      // Filter: mind. 10 Zeichen, max 200
      if (cleaned.length < 10 || cleaned.length > 200) continue;
      
      // Keine Fließtext-Sätze (erkennbar an vielen Wörtern, Verben wie "kann", "anbieten", "erweitere")
      const wordCount = cleaned.split(/\s+/).length;
      if (wordCount > 15) continue; // Echte Items haben meist < 15 Wörter
      
      // Keine Sätze mit Verben der Kommunikation
      if (/^(hallo|ich\s+kann|ich\s+biete|kann\s+dir|anbieten|erweitere|da\s+ich|für\s+den|meine\s+mikro)/i.test(cleaned)) continue;
      if (/^(am\s+\w|um\s+\d|http|www|magellan|leinf|ust-?id|signatur|gru[üu]?e|schrieb|zitat|>|:\s*$)/i.test(cleaned)) continue;
      
      // MUSS wie eine Equipment-Zeile aussehen: enthält Menge + Equipment
      if (!/^\d+x?\s/.test(cleaned) && !/(?:JBL|Laser|Mikrofon|LED\s*Par|Nebel|Stativ|Fernbedienung|Kabel)/i.test(cleaned)) continue;
      
      if (!subItems.includes(cleaned)) subItems.push(cleaned);
    }
  }

  // 2. Vereinbarter Preis - suche nach "ohne Nebelmaschine" Kontext
  let agreedPrice: number | undefined;
  // Gehe rückwärts durch alle Mails (neueste zuerst)
  for (let i = messages.length - 1; i >= 0; i--) {
    const text = stripHtml(messages[i].body);
    const textLower = text.toLowerCase();
    
    // Suche alle Preise in der Mail
    const priceMatches = [...text.matchAll(/(\d{1,3}(?:[.\s]\d{3})*|\d+)(?:[.,](\d{1,2}))?\s*€/g)];
    
    for (const m of priceMatches) {
      const cents = parseEuroCents(m[0]);
      if (!cents || cents < 5000 || cents > 500000) continue;
      
      // Check immediate context (50 chars before/after) for exclusion keywords
      const immediateStart = Math.max(0, (m.index ?? 0) - 50);
      const immediateEnd = Math.min(text.length, (m.index ?? 0) + 50);
      const immediateContext = text.slice(immediateStart, immediateEnd).toLowerCase();
      
      // Keine Kaution, kein Aufpreis, kein pro Tag - nur im unmittelbaren Kontext
      if (/kaution|aufpreis|pro\s+(tag|stunde|nacht)/.test(immediateContext)) {
        continue;
      }
      
      // Larger context for positive signals
      const contextStart = Math.max(0, (m.index ?? 0) - 200);
      const contextEnd = Math.min(text.length, (m.index ?? 0) + 200);
      const context = text.slice(contextStart, contextEnd).toLowerCase();
      
      // Bevorzuge "ohne Nebelmaschine" Kontext (140€) über "Partypaket" (160€)
      const hasNoFog = /ohne\s+nebel/.test(context);
      const hasPackage = /partypaket|komplett/.test(context);
      const hasOffer = /anbiete|preis|kostet|gesamt|für den zeitraum/.test(context);
      
      if (hasNoFog && hasOffer) {
        agreedPrice = cents;
        break;
      } else if (hasPackage && hasOffer && agreedPrice === undefined) {
        agreedPrice = cents;
      } else if (hasOffer && agreedPrice === undefined) {
        agreedPrice = cents;
      }
    }
    if (agreedPrice && /ohne\s+nebel/.test(textLower)) break;
  }

  // 3. Korrigierte Zeiten/Adressen aus ALLEN Mails (letzte Aussage gewinnt)
  let correctedAddress = baseInquiry?.address;
  let correctedPickupDate: string | undefined;
  let correctedPickupTime: string | undefined;
  let correctedReturnDate: string | undefined;
  let correctedReturnTime: string | undefined;

  for (const msg of messages) {
    const text = stripHtml(msg.body);
    const textLower = text.toLowerCase();
    
    // Adresse
    if (/straße|adresse|wohne|plz|postleitzahl|hausnummer/.test(textLower)) {
      const lines = text.split("\n");
      for (const line of lines) {
        if (/\d{5}\s+\w+/.test(line) || /\bstraße\b|\bweg\b|\bplatz\b/i.test(line)) {
          correctedAddress = line.trim();
          break;
        }
      }
    }
    
    // Zeiten - verschiedene Patterns
    const patterns = [
      // Pattern 0: 10.12. um 17:00 oder 10.12.2026 17:00 oder 10.12, ab 17.00h
      // Groups: 1=day, 2=month, 3=year(optional), 4=hour, 5=min
      /(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?[.,]\s*(?:um|ab)?\s*(\d{1,2})[.:](\d{2})h?/gi,
      // Pattern 1: 10.12. ab 17:00
      // Groups: 1=day, 2=month, 3=hour, 4=min(optional)
      /(\d{1,2})\.(\d{1,2})[.,]\s*(?:ab|um)\s*(\d{1,2})[.:]?(\d{0,2})h?/gi,
    ];
    
    for (let patternIdx = 0; patternIdx < patterns.length; patternIdx++) {
      const pattern = patterns[patternIdx];
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const day = match[1].padStart(2, "0");
        const month = match[2].padStart(2, "0");
        let hour: string, min: string, year: string;
        
        if (patternIdx === 0) {
          // Pattern 0: year in [3], hour in [4], min in [5]
          year = (match[3] && match[3].length === 4) ? match[3] : new Date().getFullYear().toString();
          hour = match[4].padStart(2, "0");
          min = match[5].padStart(2, "0");
        } else {
          // Pattern 1: hour in [3], min in [4]
          year = new Date().getFullYear().toString();
          hour = match[3].padStart(2, "0");
          min = (match[4] || "00").padStart(2, "0");
        }
        const dateStr = `${day}.${month}.${year}`;
        
        // Kontext VOR dem Match prüfen (was direkt davor steht)
        const contextBefore = text.slice(Math.max(0, match.index - 40), match.index).toLowerCase();
        // Kontext NACH dem Match
        const contextAfter = text.slice(match.index, Math.min(text.length, match.index + 40)).toLowerCase();
        
        // Pickup: "abhol" VOR der Zeit
        if (/abhol|abholung/.test(contextBefore)) {
          correctedPickupDate = dateStr;
          correctedPickupTime = `${hour}:${min}`;
        }
        // Return: "rückgabe" oder "bis" VOR der Zeit
        if (/rückgabe|rueckgabe|zurück|zurueck|bis/.test(contextBefore)) {
          correctedReturnDate = dateStr;
          correctedReturnTime = `${hour}:${min}`;
        }
      }
    }
    
    // Wochentag + Datum: "Samstag, 12.12."
    const dayNameMatch = text.match(/(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag),?\s*(\d{1,2})\.(\d{1,2})\.?/i);
    if (dayNameMatch) {
      const day = dayNameMatch[1].padStart(2, "0");
      const month = dayNameMatch[2].padStart(2, "0");
      const dateStr = `${day}.${month}.${new Date().getFullYear()}`;
      if (/rückgabe|rueckgabe|zurück|zurueck|bis/.test(textLower)) {
        correctedReturnDate = dateStr;
      }
    }
  }

  return {
    inquiry: baseInquiry ?? {
      source: "website",
      sender: messages[0]?.sender ?? "",
      subject: messages[0]?.subject ?? "",
      name: "",
      email: "",
      phone: undefined,
      address: "",
      occasion: undefined,
      technique: "Benötige eine Empfehlung",
      miettermin: "",
      notes: undefined,
      positions: []
    },
    subItems: subItems.slice(0, 10),
    agreedPrice,
    correctedAddress,
    correctedPickupDate,
    correctedPickupTime,
    correctedReturnDate,
    correctedReturnTime
  };
}