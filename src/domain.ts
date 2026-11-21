export type InquirySource = "website" | "kleinanzeigen" | "direct";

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

export type OfferStatus =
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
  pdfId?: string;
  draftId?: string;
  calendarAllDayEventId?: string;
  calendarPickupReturnEventId?: string;
  invoiceNumber?: string;
  protocolPdfId?: string;
}
