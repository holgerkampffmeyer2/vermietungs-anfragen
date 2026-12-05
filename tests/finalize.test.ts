import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config.js";
import type { OfferState } from "../src/domain.js";

const calls = vi.hoisted(() => ({
  writtenBlock: "",
  docReads: 0,
  drafts: 0,
  draftCreates: 0,
  draftUpdates: 0,
  events: 0,
  pdfUploads: 0,
  pdfUpdates: 0,
  uploadFolder: "",
  upserts: 0,
  writes: [] as string[]
}));

vi.mock("../src/google/auth.js", () => ({ createOAuthClient: () => ({}) }));
vi.mock("../src/google/docs.js", () => ({
  docsClient: () => ({}),
  readDocument: async () => {
    calls.docReads += 1;
    return {};
  },
  documentText: () => `Kopf\n${globalThis.__testBlock}\nFuß`,
  replaceTextRange: async (
    _docs: unknown,
    _id: string,
    _start: string,
    _end: string,
    text: string
  ) => {
    calls.writtenBlock = text;
    calls.writes.push("doc");
    return "rev2";
  }
}));
vi.mock("../src/google/drive.js", () => ({
  driveClient: () => ({}),
  uploadPdf: async (_drive: unknown, folderId: string) => {
    calls.pdfUploads += 1;
    calls.uploadFolder = folderId;
    calls.writes.push("pdf");
    return "pdf-id";
  },
  updatePdf: async (_drive: unknown, fileId: string) => {
    calls.pdfUpdates += 1;
    calls.writes.push("pdf");
    return fileId;
  }
}));
vi.mock("../src/google/folder.js", () => ({
  ensureOfferFolder: async () => ({
    id: "fallback-folder",
    name: "05.12.2026",
    path: "Vermietungs-Anfragen/05.12.2026",
    localPath: globalThis.__testMirrorDir
  }),
  mirrorPdfLocally: (dir: string | undefined) => dir ? `${dir}/A-261122-01.pdf` : undefined
}));
vi.mock("../src/google/calendar.js", () => ({
  calendarClient: () => ({}),
  createBlockEvent: async () => {
    calls.events += 1;
    calls.writes.push("calendar");
    return "event-a";
  },
  createPickupReturnEvent: async () => {
    calls.events += 1;
    calls.writes.push("calendar");
    return "event-b";
  }
}));
vi.mock("../src/google/gmail.js", () => ({
  gmailClient: () => ({}),
  upsertDraftWithPdf: async (_gmail: unknown, draftId: string | undefined) => {
    calls.drafts += 1;
    calls.writes.push("draft");
    if (draftId) {
      calls.draftUpdates += 1;
      return draftId;
    }
    calls.draftCreates += 1;
    return "draft-id";
  }
}));
vi.mock("../src/pdf.js", () => ({
  readTemplate: () => globalThis.__testTemplate,
  writeHtml: () => { calls.writes.push("html"); },
  copyAssets: () => undefined,
  renderPdf: async () => Buffer.from("pdf")
}));
vi.mock("../src/prompt.js", () => ({ confirm: async () => true }));
vi.mock("../src/state.js", () => ({
  loadOffers: () => globalThis.__testOffers,
  upsertOffer: (_path: string, offer: OfferState) => {
    calls.upserts += 1;
    const index = globalThis.__testOffers.findIndex((entry: OfferState) => entry.number === offer.number);
    if (index >= 0) {
      globalThis.__testOffers[index] = offer;
    } else {
      globalThis.__testOffers.push(offer);
    }
  },
  markStep: (offer: OfferState, step: string) => {
    if (!offer.completedSteps.includes(step)) {
      offer.completedSteps.push(step);
    }
  }
}));

declare global {
  var __testBlock: string;
  var __testTemplate: string;
  var __testOffers: OfferState[];
  var __testMirrorDir: string | undefined;
}

import { parseArgs } from "../src/cli.js";
import { commandFinalize } from "../src/commands/finalize.js";
import { serializeDataBlock } from "../src/offer/data.js";
import { loadSchema, offerTemplate, sampleData } from "./support.js";

const schema = loadSchema();

function config(): AppConfig {
  return {
    root: "/tmp/project",
    env: {
      GOOGLE_CLIENT_SECRET_PATH: "./.secrets/client_secret.json",
      GMAIL_USER: "test@example.com",
      CALENDAR_ID: "primary"
    } as AppConfig["env"],
    config: {
      drive: { appFolderId: "root-id", appFolderName: "Vermietungs-Anfragen", dateFolderFormat: "dd.MM.yyyy" },
      calendar: {
        timezone: "Europe/Berlin",
        blockTitleTemplate: "Block {mieter} {technik}",
        pickupReturnTitleTemplate: "Abholung/Rückgabe {mieter} {technik}"
      }
    } as AppConfig["config"],
    schema,
    vatBasisPoints: 1900,
    paths: {
      state: "/tmp/offers.json",
      counter: "/tmp/counter.json",
      template: "/tmp/angebot.html",
      catalog: "/tmp/marketplace.json",
      clientSecret: "/tmp/client_secret",
      output: "/tmp/output",
      playwrightProject: "/tmp/playwright",
      defaultPickupLocation: "Teststraße 1, 12345 Testort"
    }
  };
}

function offer(overrides: Partial<OfferState> = {}): OfferState {
  const data = sampleData();
  return {
    number: "A-261122-01",
    gmailId: "mail-1",
    inquiry: {
      gmailId: "mail-1",
      source: "website",
      sender: "max@example.com",
      subject: "Anfrage",
      receivedAt: "2026-11-22",
      name: "Max Mustermann",
      email: "max@example.com",
      address: "Hauptstraße 1, Stuttgart",
      technique: "LD Maui 28 G3",
      pickupDate: "05.12.2026",
      pickupTime: "17:00",
      returnDate: "06.12.2026",
      returnTime: "12:00"
    },
    positions: [],
    status: "vorbereitet",
    createdAt: "2026-11-22",
    docId: "doc-1",
    driveFolderId: "folder-1",
    driveFolderPath: "Vermietungs-Anfragen/05.12.2026",
    offerData: data,
    completedSteps: [],
    ...overrides
  };
}

describe("finalize", () => {
  beforeEach(() => {
    calls.writtenBlock = "";
    calls.docReads = 0;
    calls.drafts = 0;
    calls.draftCreates = 0;
    calls.draftUpdates = 0;
    calls.events = 0;
    calls.pdfUploads = 0;
    calls.pdfUpdates = 0;
    calls.uploadFolder = "";
    calls.upserts = 0;
    calls.writes = [];
    globalThis.__testBlock = serializeDataBlock(sampleData(), schema);
    globalThis.__testTemplate = offerTemplate();
    globalThis.__testOffers = [];
    globalThis.__testMirrorDir = undefined;
  });

  it("Dry-Run liest das Doc, schreibt aber nichts", async () => {
    globalThis.__testOffers = [offer()];
    await commandFinalize(parseArgs(["finalize", "A-261122-01", "--dry-run"]), config());
    expect(calls.writes).toEqual([]);
    expect(calls.upserts).toBe(0);
    expect(calls.docReads).toBe(1);
    expect(globalThis.__testOffers[0]?.status).toBe("vorbereitet");
  });

  it("erzeugt PDF, zwei Termine und genau einen Entwurf ohne Versand", async () => {
    globalThis.__testOffers = [offer()];
    await commandFinalize(parseArgs(["finalize", "A-261122-01"]), config());
    const finalized = globalThis.__testOffers[0];

    expect(finalized?.status).toBe("angebot");
    expect(finalized?.completedSteps).toContain("draft");
    expect(calls.writtenBlock).toContain("[ber]");
    expect(calls.pdfUploads).toBe(1);
    expect(calls.events).toBe(2);
    expect(calls.drafts).toBe(1);
    expect(calls.draftCreates).toBe(1);
    expect(calls.writes.filter((write) => write === "draft")).toHaveLength(1);
    expect(calls.uploadFolder).toBe("folder-1");
    expect(finalized?.pdfLocalPath).toBeUndefined();
    expect(finalized?.pdfDataHash).toBeTruthy();
    expect(finalized?.calendarDataHash).toBeTruthy();
    expect(finalized?.draftDataHash).toBeTruthy();
    expect(finalized?.finalizedAt).toBeTruthy();
  });

  it("verwendet den gespeicherten Ordner auch nach einer Datumskorrektur im Doc", async () => {
    globalThis.__testBlock = globalThis.__testBlock.replace("Abholdatum: 05.12.2026", "Abholdatum: 20.12.2026");
    globalThis.__testOffers = [offer()];

    await commandFinalize(parseArgs(["finalize", "A-261122-01"]), config());

    expect(calls.uploadFolder).toBe("folder-1");
    expect(globalThis.__testOffers[0]?.driveFolderPath).toBe("Vermietungs-Anfragen/05.12.2026");
  });

  it("spiegelt das PDF in den lokalen Spiegel, wenn konfiguriert", async () => {
    globalThis.__testMirrorDir = "/tmp/mirror/05.12.2026";
    globalThis.__testOffers = [offer()];
    const cfg = config();
    cfg.paths.localMirror = "/tmp/mirror";

    await commandFinalize(parseArgs(["finalize", "A-261122-01"]), cfg);

    expect(globalThis.__testOffers[0]?.pdfLocalPath).toBe("/tmp/mirror/05.12.2026/A-261122-01.pdf");
  });

  it("--pdf-only erzeugt PDF, aber weder Kalendertermine noch Entwurf", async () => {
    globalThis.__testOffers = [offer()];
    await commandFinalize(parseArgs(["finalize", "A-261122-01", "--pdf-only"]), config());
    const finalized = globalThis.__testOffers[0];

    expect(calls.pdfUploads).toBe(1);
    expect(calls.events).toBe(0);
    expect(calls.drafts).toBe(0);
    expect(finalized?.calendarAllDayEventId).toBeUndefined();
    expect(finalized?.draftId).toBeUndefined();
    expect(finalized?.finalizedAt).toBeUndefined();
    expect(finalized?.pdfDataHash).toBeTruthy();
  });

  it("aktualisiert vorhandene PDF und vorhandenen Entwurf statt Duplikate anzulegen", async () => {
    globalThis.__testOffers = [offer({ pdfId: "pdf-existing", draftId: "draft-existing" })];
    await commandFinalize(parseArgs(["finalize", "A-261122-01", "--yes"]), config());
    const finalized = globalThis.__testOffers[0];

    expect(calls.pdfUpdates).toBe(1);
    expect(calls.pdfUploads).toBe(0);
    expect(finalized?.pdfId).toBe("pdf-existing");
    expect(calls.draftUpdates).toBe(1);
    expect(calls.draftCreates).toBe(0);
    expect(finalized?.draftId).toBe("draft-existing");
  });

  it("--new-pdf und --new-draft erzwingen neue Objekte", async () => {
    globalThis.__testOffers = [offer({ pdfId: "pdf-existing", draftId: "draft-existing" })];
    await commandFinalize(parseArgs(["finalize", "A-261122-01", "--new-pdf", "--new-draft"]), config());
    const finalized = globalThis.__testOffers[0];

    expect(calls.pdfUploads).toBe(1);
    expect(calls.pdfUpdates).toBe(0);
    expect(finalized?.pdfId).toBe("pdf-id");
    expect(calls.draftCreates).toBe(1);
    expect(calls.draftUpdates).toBe(0);
  });

  it("--from-state liest den Datenblock nicht aus dem Doc", async () => {
    globalThis.__testOffers = [offer()];
    await commandFinalize(parseArgs(["finalize", "A-261122-01", "--from-state", "--pdf-only"]), config());

    expect(calls.docReads).toBe(0);
    expect(calls.writtenBlock).toContain("Angebotsnummer: A-261122-01");
    expect(calls.writtenBlock).toContain("Mietgebühr LD Maui 28 G3 (Paar)");
  });

  it("bricht bei abweichender Angebotsnummer im Datenblock ab", async () => {
    globalThis.__testBlock = globalThis.__testBlock.replace("Angebotsnummer: A-261122-01", "Angebotsnummer: A-261122-02");
    globalThis.__testOffers = [offer()];

    await expect(commandFinalize(parseArgs(["finalize", "A-261122-01"]), config()))
      .rejects.toThrow(/Angebotsnummer/);
    expect(calls.writes).toEqual([]);
  });

  it("bricht bei storniertem Angebot ab", async () => {
    globalThis.__testOffers = [offer({ status: "storniert" })];

    await expect(commandFinalize(parseArgs(["finalize", "A-261122-01"]), config()))
      .rejects.toThrow(/storniert/);
    expect(calls.writes).toEqual([]);
  });
});
