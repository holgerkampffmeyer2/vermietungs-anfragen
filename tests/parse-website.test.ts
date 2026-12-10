import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultTimes } from "../src/offer/times.js";
import { parseWebsiteMail } from "../src/parse/website.js";

const html = `
<div>
  <div><div style="font-weight:bold">Miettermin</div><div>2026-11-28</div></div>
  <div><div style="font-weight:bold">Anlass</div><div>Hochzeit</div></div>
  <div><div style="font-weight:bold">Gewünschte Technik</div><div>Benötige eine Empfehlung</div></div>
  <div><div style="font-weight:bold">Straße</div><div>Magellanstraße</div></div>
  <div><div style="font-weight:bold">Hausnummer</div><div>4</div></div>
  <div><div style="font-weight:bold">PLZ</div><div>70771</div></div>
  <div><div style="font-weight:bold">Stadt</div><div>Leinfelden-Echterdingen</div></div>
  <div><div style="font-weight:bold">Name</div><div>Tatjana Kampffmeyer</div></div>
  <div><div style="font-weight:bold">Email</div><div>holger.kampffmeyer@googlemail.com</div></div>
  <div><div style="font-weight:bold">Merkliste</div><div>2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL) (ab 130&#x20AC; &#x2F; Tag)</div></div>
</div>`;

describe("Website-Anfragen", () => {
  it("liest Label-Wert-Paare ohne Doppelpunkt und setzt Adresse/Merkliste zusammen", () => {
    const parsed = parseWebsiteMail(html, "notify@web3forms.com", "Neue Anfrage");
    expect(parsed.name).toBe("Tatjana Kampffmeyer");
    expect(parsed.email).toBe("holger.kampffmeyer@googlemail.com");
    expect(parsed.address).toBe("Magellanstraße 4 70771 Leinfelden-Echterdingen");
    expect(parsed.occasion).toBe("Hochzeit");
    expect(parsed.technique).toBe("2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)");
    expect(parsed.miettermin).toBe("2026-11-28");
    expect(parsed.positions).toEqual([
      { description: "2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)", grossCents: 13000 }
    ]);
  });

  it("liest Merkliste mit mehreren Positionen und Preisen", () => {
    const multi = `<div>
      <div><div style="font-weight:bold">Miettermin</div><div>2026-11-29</div></div>
      <div><div style="font-weight:bold">Gewünschte Technik</div><div>Benötige eine Empfehlung</div></div>
      <div><div style="font-weight:bold">Name</div><div>Test</div></div>
      <div><div style="font-weight:bold">Email</div><div>t@example.com</div></div>
      <div><div style="font-weight:bold">Merkliste</div><div>2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL) (ab 130€ &#x2F; Tag)<br>DJ-Paket (ab 200€ &#x2F; Tag)<br>4 Stück LED Par Lichter (ab 20€ &#x2F; Tag)</div></div>
    </div>`;
    const parsed = parseWebsiteMail(multi, "notify@web3forms.com", "Neue Anfrage");
    expect(parsed.technique).toBe("2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)");
    expect(parsed.positions).toEqual([
      { description: "2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)", grossCents: 13000 },
      { description: "DJ-Paket", grossCents: 20000 },
      { description: "4 Stück LED Par Lichter", grossCents: 2000 }
    ]);
  });

  it("rechnet ISO- und deutsche Miettermine auf Abholung/Rückgabe um", () => {
    expect(defaultTimes("2026-11-28", "17:00", "12:00")).toEqual({
      pickupDate: "28.11.2026",
      pickupTime: "17:00",
      returnDate: "29.11.2026",
      returnTime: "12:00"
    });
    expect(defaultTimes("28.11.2026", "17:00", "12:00")?.returnDate).toBe("29.11.2026");
  });

  it("erkennt mehrere Positionen aus Freitext-Notizen (Merkliste leer)", () => {
    const html = `<div>
      <div><div style="font-weight:bold">Miettermin</div><div>2027-07-17</div></div>
      <div><div style="font-weight:bold">Anlass</div><div>Hochzeit</div></div>
      <div><div style="font-weight:bold">Gewünschte Technik</div><div>Lautsprecher und Licht</div></div>
      <div><div style="font-weight:bold">Name</div><div>Matthias Dengler</div></div>
      <div><div style="font-weight:bold">Email</div><div>mat.dengler@gmail.com</div></div>
      <div><div style="font-weight:bold">Merkliste</div><div></div></div>
      <div><div style="font-weight:bold">Weitere Informationen</div><div>Hi, für unsere Hochzeit möchten wir gerne das Partypaket für 160€/Tag buchen. Gerne zusätzlich auch noch ein Showlight LED StageBar 216x LEDS für 15€/Tag. Ist das verfügbar?</div></div>
    </div>`;
    const parsed = parseWebsiteMail(html, "notify@web3forms.com", "Neue Anfrage");
    expect(parsed.positions).toEqual([
      { description: "Partypaket", grossCents: 16000 },
      { description: "Showlight LED StageBar 216x LEDS", grossCents: 1500 }
    ]);
  });

  it("parst echte Web3Forms-Mail (anonymisierte Fixture) korrekt", () => {
    const html = readFileSync("tests/fixtures/web3forms-tatjana-anonymized.html", "utf8");
    const parsed = parseWebsiteMail(html, '"Sound & Licht Stuttgart Kontaktformular" <notify@web3forms.com>', "Neue Anfrage von soundundlicht-stuttgart.de");
    expect(parsed.name).toBe("Max Mustermann");
    expect(parsed.email).toBe("max.mustermann@example.com");
    expect(parsed.phone).toBe("+491701234567");
    expect(parsed.address).toBe("Musterstraße 4 12345 Musterstadt");
    expect(parsed.occasion).toBe("Firmenfeier · Musikwiedergabe: DJ-Equipment");
    expect(parsed.miettermin).toBe("2026-11-29");
    expect(parsed.technique).toBe("2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)");
    expect(parsed.positions).toHaveLength(6);
    expect(parsed.positions[0]).toEqual({ description: "2x ICOA Fullrange-Lautsprecher + 1x Bassreflex-PA-Subwoofer (Partypaket XL)", grossCents: 13000 });
    expect(parsed.positions[5]).toEqual({ description: "Eurolite KLS Laser Bar", grossCents: 5000 });
    expect(parsed.positions.some((p) => /web3forms|visitor ip|report spam/i.test(p.description))).toBe(false);
  });
});
