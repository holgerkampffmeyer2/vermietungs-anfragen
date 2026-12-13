export type InquirySource = "website" | "kleinanzeigen" | "direct" | "pdf";

export interface Inquiry {
  gmailId: string;
  source: InquirySource;
  sender: string;
  subject: string;
  receivedAt: string;
  name: string;
  email: string;
  phone?: string;
  address: string;
  occasion?: string;
  technique: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  notes?: string;
}

export interface Position {
  description: string;
  quantity: number;
  unit: string;
  vatRate: number;
  unitPriceNet: number;
}

export type OfferFieldKey =
  | "ANGEBOTSNUMMER"
  | "BETREFF"
  | "DATUM"
  | "KUNDE_NAME"
  | "KUNDE_ADRESSE"
  | "TECHNIK"
  | "ANLASS"
  | "ABHOL_DATUM"
  | "ABHOL_UHRZEIT"
  | "RUECKGABE_DATUM"
  | "RUECKGABE_UHRZEIT"
  | "ABHOLORT"
  | "KAUTION";

export type OfferFieldValues = Record<OfferFieldKey, string>;

/** Alle Beträge in Cent, MwSt-Satz in Basispunkten (1900 = 19 %). */
export interface PricedPosition {
  description: string;
  quantity: number;
  unit: string;
  vatBasisPoints: number;
  netCents: number;
  grossCents: number;
  priceInput: "net" | "gross" | "both";
  /** Optionale Unterpositionen für die Detail-Anzeige in der Tabelle */
  subItems?: string[];
}

export interface OfferTotals {
  nettoCents: number;
  mwstCents: number;
  bruttoCents: number;
  gesamtCents: number;
}

/** Der einzige Datensatz, aus dem beide PDF-Seiten erzeugt werden. */
export interface OfferData {
  fields: OfferFieldValues;
  positionen: PricedPosition[];
  totals: OfferTotals;
}

export type OfferStatus =
  | "vorbereitet"
  | "angebot"
  | "blockiert"
  | "bestätigt"
  | "storniert"
  | "rechnung"
  | "archiviert";

export interface OfferState {
  number: string;
  gmailId: string;
  inquiry: Inquiry;
  positions: Position[];
  status: OfferStatus;
  createdAt: string;
  reservedUntil?: string;
  docId?: string;
  docRevisionId?: string;
  driveFolderId?: string;
  driveFolderPath?: string;
  pdfId?: string;
  pdfLocalPath?: string;
  draftId?: string;
  calendarAllDayEventId?: string;
  calendarPickupReturnEventId?: string;
  invoiceNumber?: string;
  protocolPdfId?: string;
  /** Zeitpunkt der letzten PDF-Erzeugung (auch bei Teil-Läufen). */
  pdfGeneratedAt?: string;
  /** Zeitpunkt der letzten Kalender-Aktualisierung. */
  calendarUpdatedAt?: string;
  /** Zeitpunkt der letzten Entwurfs-Aktualisierung. */
  draftUpdatedAt?: string;
  /** Datenstand, mit dem das jeweilige Artefakt erzeugt wurde. */
  pdfDataHash?: string;
  calendarDataHash?: string;
  draftDataHash?: string;
  offerData?: OfferData;
  dataBlock?: string;
  completedSteps: string[];
  finalizedAt?: string;
}
