import { describe, expect, it } from "vitest";
import { defaultTimes } from "../src/offer/times.js";
import { parseWebsiteMail } from "../src/parse/website.js";

const html = `
<div>
  <div><div style="font-weight:bold">Miettermin</div><div>2026-11-28</div></div>
  <div><div style="font-weight:bold">Anlass</div><div>Hochzeit</div></div>
  <div><div style="font-weight:bold">Gewünschte Technik</div><div>Empfehlung brauchen</div></div>
  <div><div style="font-weight:bold">Name</div><div>Tatjana Kampffmeyer</div></div>
  <div><div style="font-weight:bold">Email</div><div>holger.kampffmeyer@googlemail.com</div></div>
  <div><div style="font-weight:bold">Straße</div><div>Magellanstraße</div></div>
</div>`;

describe("Website-Anfragen", () => {
  it("liest Label-Wert-Paare ohne Doppelpunkt", () => {
    const parsed = parseWebsiteMail(html, "notify@web3forms.com", "Neue Anfrage");
    expect(parsed.name).toBe("Tatjana Kampffmeyer");
    expect(parsed.email).toBe("holger.kampffmeyer@googlemail.com");
    expect(parsed.address).toBe("Magellanstraße");
    expect(parsed.occasion).toBe("Hochzeit");
    expect(parsed.technique).toBe("Empfehlung brauchen");
    expect(parsed.miettermin).toBe("2026-11-28");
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
});
