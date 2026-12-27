import {
  FunctionSheetDayOutsideError,
  FunctionSheetNotFoundError,
  FunctionSheetRetiredError,
} from "../errors/event-errors.js";
import type { EventDate } from "../value-objects/event-date.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import type { FunctionSheetPdf } from "../value-objects/function-sheet-pdf.js";
import { FunctionSheet, type FunctionSheetState } from "./function-sheet.js";

/** Ce que le dépôt d'une fiche demande. */
export interface SheetDeposit {
  readonly sheetId: string;
  readonly pdf: FunctionSheetPdf;
  /** Un jour de l'événement ; `null` : le premier. Un remplacement garde celui de l'ancienne. */
  readonly day: EventDate | null;
  readonly uploadedBy: string;
  readonly at: Date;
}

/**
 * **Les fiches de fonction d'un événement** : leur rang, leur jour et leur
 * retrait. Un rang ne se réattribue jamais, sauf à la version qui remplace.
 */
export class FunctionSheetBook {
  private readonly redated = new Set<string>();

  private constructor(
    private readonly eventId: string,
    private readonly sheets: FunctionSheet[],
  ) {}

  static of(eventId: string, states: readonly FunctionSheetState[]): FunctionSheetBook {
    return new FunctionSheetBook(
      eventId,
      states.map((state) => FunctionSheet.rehydrate(state)),
    );
  }

  /** Toutes, retirées comprises, par rang (une version remplacée partage le sien). */
  get all(): readonly FunctionSheet[] {
    return [...this.sheets].sort((a, b) => a.position - b.position);
  }

  /** Celles dont le jour a changé depuis le chargement : lui seul se réécrit alors. */
  isRedated(sheetId: string): boolean {
    return this.redated.has(sheetId);
  }

  /** Le rang suit le plus haut déjà donné, retirées comprises. */
  deposit(deposit: SheetDeposit, period: EventPeriod): FunctionSheet {
    const day = deposit.day ?? period.start;
    assertInside(day, period);
    const position = this.sheets.reduce((top, sheet) => Math.max(top, sheet.position + 1), 0);
    return this.add(deposit, day, position, null);
  }

  replace(replacedId: string, deposit: SheetDeposit): FunctionSheet {
    const replaced = this.inForce(replacedId);
    replaced.archive(deposit.at);
    return this.add(deposit, replaced.day, replaced.position, replaced.id);
  }

  setDay(sheetId: string, day: EventDate, period: EventPeriod): void {
    const sheet = this.inForce(sheetId);
    assertInside(day, period);
    sheet.moveTo(day);
    this.redated.add(sheetId);
  }

  /** Rend `false` quand la fiche était déjà retirée : rien n'a bougé. */
  archive(sheetId: string, at: Date): boolean {
    const sheet = this.find(sheetId);
    if (!sheet.isActive) {
      return false;
    }
    sheet.archive(at);
    return true;
  }

  shift(days: number): void {
    for (const sheet of this.sheets) {
      sheet.moveTo(sheet.day.plusDays(days));
    }
  }

  private add(
    deposit: SheetDeposit,
    day: EventDate,
    position: number,
    replacesSheetId: string | null,
  ): FunctionSheet {
    const sheet = FunctionSheet.rehydrate({
      id: deposit.sheetId,
      fileName: deposit.pdf.fileName,
      storageKey: FunctionSheet.storageKeyOf(this.eventId, deposit.sheetId),
      contentType: deposit.pdf.contentType,
      sizeBytes: deposit.pdf.sizeBytes,
      position,
      day,
      uploadedBy: deposit.uploadedBy,
      uploadedAt: deposit.at,
      archivedAt: null,
      replacesSheetId,
    });
    this.sheets.push(sheet);
    return sheet;
  }

  private find(sheetId: string): FunctionSheet {
    const sheet = this.sheets.find((candidate) => candidate.id === sheetId);
    if (sheet === undefined) {
      throw new FunctionSheetNotFoundError(sheetId);
    }
    return sheet;
  }

  private inForce(sheetId: string): FunctionSheet {
    const sheet = this.find(sheetId);
    if (!sheet.isActive) {
      throw new FunctionSheetRetiredError(sheet.fileName);
    }
    return sheet;
  }
}

function assertInside(day: EventDate, period: EventPeriod): void {
  if (!period.includes(day)) {
    throw new FunctionSheetDayOutsideError(day.value, period.start.value, period.end.value);
  }
}
