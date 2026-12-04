import type { ParsedInquiry, ParsedPosition } from "./website.js";

export interface LLMParseResult {
  inquiry: ParsedInquiry;
  subItems: string[];
  agreedPrice?: number; // brutto cents
  correctedAddress?: string;
  correctedPickupDate?: string;
  correctedPickupTime?: string;
  correctedReturnDate?: string;
  correctedReturnTime?: string;
}

interface OpenAIResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

const SYSTEM_PROMPT = `Du bist ein Parser für Vermietungsanfragen von Sound & Licht Stuttgart. 
Analysiere den vollständigen Email-Verlauf (chronologisch) und extrahiere strukturiert:

1. BASIS-DATEN aus der Formular-Mail (Web3Forms):
   - name, email, telefon, adresse (straße, hausnummer, plz, stadt)
   - anlass, musikwiedergabe, gewünschte technik, miettermin, merkliste

2. VEREINBARUNGEN aus dem VERLAUF (letzte Aussage gewinnt):
   - Korrigierte Adresse (falls Kunde nachträglich angibt)
   - Abholdatum & Abholuhrzeit
   - Rückgabedatum & Rückgabetuhrzeit
   - Endgültige Technik/Paket (was tatsächlich angeboten/vereinbart wurde)
   - Teilpositionen (Einzelnen Geräte aus dem Paket)
   - Vereinbarter Mietpreis (Brutto in Eurocent)

3. REGELN:
   - Preise: Ignoriere Kaution, Aufpreise, "pro Tag". Nimm den finalen Mietpreis.
   - "ohne Nebelmaschine" → Preis reduziert (meist 140€ statt 160€)
   - Zeiten: Format TT.MM.JJJJ und HH:MM
   - Adresse: Vollständig mit Straße, Nr, PLZ, Ort
   - Teilpositionen: Nur echte Equipment-Zeilen, keine Fließtext-Sätze

Antworte NUR als valides JSON ohne Markdown.`;

const USER_PROMPT_TEMPLATE = `Email-Verlauf (älteste zuerst):

{{THREAD}}

Extrahiere und antworte als JSON:
{
  "inquiry": {
    "source": "website",
    "sender": "...",
    "subject": "...",
    "name": "...",
    "email": "...",
    "phone": "...",
    "address": "...",
    "occasion": "...",
    "technique": "...",
    "miettermin": "TT.MM.JJJJ",
    "notes": "...",
    "positions": []
  },
  "subItems": ["...", "..."],
  "agreedPrice": 14000,
  "correctedAddress": "...",
  "correctedPickupDate": "10.12.2026",
  "correctedPickupTime": "17:00",
  "correctedReturnDate": "12.12.2026",
  "correctedReturnTime": "18:00"
}`;

function formatThreadForLLM(messages: Array<{ sender: string; date: string; subject: string; body: string; isFromMe: boolean }>): string {
  return messages.map((m, i) => {
    const role = m.isFromMe ? "ANBIETER (Holger)" : "KUNDE";
    const stripped = m.body
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(tr|div|p|table|li|blockquote)>/gi, "\n")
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
      .join("\n")
      .slice(0, 3000); // limit per message
    return `--- Mail ${i+1} (${role}) ---\nVon: ${m.sender}\nDatum: ${m.date}\nBetreff: ${m.subject}\nInhalt:\n${stripped}`;
  }).join("\n\n");
}

export async function parseWithLLM(
  messages: Array<{ sender: string; date: string; subject: string; body: string; isFromMe: boolean }>,
  apiKey: string
): Promise<LLMParseResult> {
  const threadText = formatThreadForLLM(messages);
  const prompt = USER_PROMPT_TEMPLATE.replace("{{THREAD}}", threadText);
  
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: prompt }
      ],
      temperature: 0,
      max_tokens: 2000
    })
  });
  
  if (!response.ok) {
    const err = await response.text();
    throw new Error(`LLM API error: ${response.status} ${err}`);
  }
  
  const data = (await response.json()) as OpenAIResponse;
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("LLM returned empty response");
  
  // Parse JSON (handle potential markdown code fences)
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  const jsonStr = jsonMatch ? jsonMatch[0] : content;
  const result = JSON.parse(jsonStr) as LLMParseResult;
  
  // Convert agreedPrice from Euro to cents if needed
  if (result.agreedPrice && result.agreedPrice < 1000) {
    result.agreedPrice = Math.round(result.agreedPrice * 100);
  }
  
  return result;
}