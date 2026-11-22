import { describe, expect, it } from "vitest";
import { formatDateFolder, joinDrivePath, parseDrivePath } from "../src/google/drive-path.js";

describe("drive-path", () => {
  it("normalisiert den Windows-Mount und behandelt 'Meine Ablage' als Root", () => {
    const parsed = parseDrivePath("G:\\Meine Ablage\\DJ Gewerbe");
    expect(parsed.canonical).toBe("G:/Meine Ablage/DJ Gewerbe");
    expect(parsed.mount).toBe("/mnt/g/Meine Ablage/DJ Gewerbe");
    expect(parsed.apiSegments).toEqual(["DJ Gewerbe"]);
  });

  it("erkennt denselben Pfad in WSL-Schreibweise", () => {
    const parsed = parseDrivePath("/mnt/g/Meine Ablage/DJ Gewerbe");
    expect(parsed.canonical).toBe("G:/Meine Ablage/DJ Gewerbe");
    expect(parsed.mount).toBe("/mnt/g/Meine Ablage/DJ Gewerbe");
    expect(parsed.apiSegments).toEqual(["DJ Gewerbe"]);
  });

  it("behält echte Unterordner ohne 'Meine Ablage'", () => {
    expect(parseDrivePath("G:/Projekte/Angebote").apiSegments).toEqual(["Projekte", "Angebote"]);
  });

  it("formatiert den Datumsordner gemäß Konfiguration", () => {
    expect(formatDateFolder("05.12.2026")).toBe("05.12.2026");
    expect(formatDateFolder("05.12.2026", "yyyy-MM-dd")).toBe("2026-12-05");
    expect(() => formatDateFolder("2026-12-05")).toThrow("Ungültiges Datum");
  });

  it("hängt den Datumsordner an den Drive-Pfad an", () => {
    expect(joinDrivePath("G:\\Meine Ablage\\DJ Gewerbe", "05.12.2026")).toBe("G:/Meine Ablage/DJ Gewerbe/05.12.2026");
  });
});
