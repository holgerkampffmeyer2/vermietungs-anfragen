/** Alle Workflow-Schritte als Konstante — verhindert Typos und ermöglicht Refactoring. */
export const Step = {
  /** OfferState initial angelegt */
  STATE: "state",
  /** Drive-Datumsordner erstellt/gefunden */
  FOLDER: "folder",
  /** Google Doc angelegt */
  DOC: "doc",
  /** Datenblock in Doc eingefügt */
  DATA_BLOCK: "dataBlock",
  /** Doc-Daten geparst und validiert (finalize) */
  DOC_DATA: "docData",
  /** [ber]-Zellen im Doc aktualisiert */
  DOC_WRITE_BACK: "docWriteBack",
  /** HTML→PDF gerendert */
  PDF: "pdf",
  /** PDF nach Drive hochgeladen */
  PDF_UPLOAD: "pdfUpload",
  /** Kalender-Ganztages-Event (Block) */
  CALENDAR_BLOCK: "calendarBlock",
  /** Kalender-Termin Abholung/Rückgabe */
  CALENDAR_PICKUP_RETURN: "calendarPickupReturn",
  /** Gmail-Entwurf erstellt */
  DRAFT: "draft",
} as const;

export type StepKey = keyof typeof Step;
export type StepValue = (typeof Step)[StepKey];

/** Lesbare Bezeichnungen für Status- und Resume-Ausgaben. */
export const STEP_LABELS: Record<StepValue, string> = {
  state: "State",
  folder: "Ordner",
  doc: "Google Doc",
  dataBlock: "Datenblock",
  docData: "Doc-Daten",
  docWriteBack: "Doc-Rückschreiben",
  pdf: "PDF",
  pdfUpload: "PDF-Upload",
  calendarBlock: "Kalender-Block",
  calendarPickupReturn: "Kalender Abholung/Rückgabe",
  draft: "Gmail-Entwurf"
};

/** Alle Schritte in Ausführungsreihenfolge (für resume/status) */
export const STEP_ORDER: StepValue[] = [
  Step.STATE,
  Step.FOLDER,
  Step.DOC,
  Step.DATA_BLOCK,
  Step.DOC_DATA,
  Step.DOC_WRITE_BACK,
  Step.PDF,
  Step.PDF_UPLOAD,
  Step.CALENDAR_BLOCK,
  Step.CALENDAR_PICKUP_RETURN,
  Step.DRAFT,
];

/** Prüft ob ein String ein gültiger Step ist */
export function isStep(value: string): value is StepValue {
  return Object.values(Step).includes(value as StepValue);
}