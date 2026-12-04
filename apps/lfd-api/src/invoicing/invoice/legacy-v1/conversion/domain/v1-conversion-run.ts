import {
  V1ConversionCalendarUnreachableError,
  V1ConversionClosedError,
  V1ConversionForbiddenWindowError,
  V1ConversionNoCleanDryRunError,
  V1ConversionTooLargeError,
} from "./v1-conversion-errors.js";

/**
 * Le plafond d'un essai, et donc d'une conversion : au-delà, l'essai refuse
 * (`plan-conversion-au-back-office.md`, § 4). Une constante, relevée dans un
 * déploiement de plus si la mesure de production le demande.
 */
export const V1_CONVERSION_MAX_PIECES = 100;

/** La durée d'ouverture de l'interrupteur : deux heures, puis il se referme seul. */
export const V1_CONVERSION_OPENING_MS = 2 * 60 * 60 * 1000;

/** Le niveau de preuve d'une pièce, tel que l'essai le conclut. */
export type V1ReportLevel = "sha" | "contenu" | "sans_document" | "non_prouvee";

/** Une ligne du rapport d'essai. */
export interface V1ReportRow {
  readonly invoiceId: string;
  readonly number: string;
  readonly level: V1ReportLevel;
  readonly logoChanged: boolean;
  readonly firstDifference: string | null;
  readonly differingImages: number;
}

/** Le dernier essai à sec, fait par le serveur. */
export interface V1DryRun {
  readonly at: Date;
  readonly report: readonly V1ReportRow[];
  /** Aucune pièce non prouvée — posé par le serveur, jamais reçu. */
  readonly clean: boolean;
  /** Le nombre de pièces v1 relues. */
  readonly pieces: number;
  readonly durationMs: number;
}

/** L'état persistant de la ligne unique. */
export interface V1ConversionRunSnapshot {
  readonly openedUntil: Date | null;
  readonly openedBy: string | null;
  readonly dryRun: V1DryRun | null;
}

/** Ce que le commerce a répondu sur son calendrier des émissions. */
export type IssuanceVerdict =
  | { readonly kind: "unreachable" }
  | { readonly kind: "known"; readonly forbiddenUntil: Date | null };

/**
 * **L'état de la conversion des pièces v1** — l'interrupteur et le dernier
 * essai (`plan-conversion-au-back-office.md`, § 2 et § 4). Il porte les
 * règles qui refusent une conversion, dans l'ordre : fermé, émission en
 * cours (ou calendrier muet), pas d'essai propre sur le même nombre de
 * pièces. Ouvrir efface l'essai : un essai ne vaut que depuis l'ouverture.
 */
export class V1ConversionRun {
  private constructor(private state: V1ConversionRunSnapshot) {}

  /** La ligne jamais écrite : fermée, sans essai. */
  static blank(): V1ConversionRun {
    return new V1ConversionRun({ openedUntil: null, openedBy: null, dryRun: null });
  }

  static restore(snapshot: V1ConversionRunSnapshot): V1ConversionRun {
    return new V1ConversionRun(snapshot);
  }

  /**
   * @throws {V1ConversionTooLargeError} plus de pièces que le plafond.
   */
  static assertDryRunSize(pieces: number): void {
    if (pieces > V1_CONVERSION_MAX_PIECES) {
      throw new V1ConversionTooLargeError(pieces, V1_CONVERSION_MAX_PIECES);
    }
  }

  /** Ouvre pour deux heures à partir de `at`, efface l'essai ; rend la fermeture. */
  open(at: Date, staffId: string): Date {
    const until = new Date(at.getTime() + V1_CONVERSION_OPENING_MS);
    this.state = { openedUntil: until, openedBy: staffId, dryRun: null };
    return until;
  }

  isOpenAt(at: Date): boolean {
    return this.state.openedUntil !== null && at < this.state.openedUntil;
  }

  /**
   * Garde le rapport d'un essai complet ; `clean` et `pieces` se déduisent du
   * rapport, jamais d'une donnée reçue.
   *
   * @throws {V1ConversionTooLargeError} plus de pièces que le plafond.
   */
  recordDryRun(at: Date, report: readonly V1ReportRow[], durationMs: number): void {
    V1ConversionRun.assertDryRunSize(report.length);
    const clean = report.every((row) => row.level !== "non_prouvee");
    this.state = {
      ...this.state,
      dryRun: { at, report, clean, pieces: report.length, durationMs },
    };
  }

  /** Une conversion a trouvé une pièce non prouvée : l'essai ne vaut plus. */
  invalidateDryRun(): void {
    if (this.state.dryRun !== null) {
      this.state = { ...this.state, dryRun: { ...this.state.dryRun, clean: false } };
    }
  }

  /**
   * Les refus d'une conversion, dans l'ordre du plan.
   *
   * @throws {V1ConversionClosedError} l'interrupteur est fermé.
   * @throws {V1ConversionCalendarUnreachableError} le commerce n'a pas répondu.
   * @throws {V1ConversionForbiddenWindowError} une émission est en cours ou imminente.
   * @throws {V1ConversionNoCleanDryRunError} pas d'essai propre sur `pieces` pièces.
   */
  assertConvertible(at: Date, calendar: IssuanceVerdict, pieces: number): void {
    if (!this.isOpenAt(at)) {
      throw new V1ConversionClosedError();
    }
    if (calendar.kind === "unreachable") {
      throw new V1ConversionCalendarUnreachableError();
    }
    if (calendar.forbiddenUntil !== null) {
      throw new V1ConversionForbiddenWindowError(calendar.forbiddenUntil);
    }
    const dryRun = this.state.dryRun;
    if (dryRun === null) {
      throw new V1ConversionNoCleanDryRunError("aucun essai depuis l'ouverture");
    }
    if (!dryRun.clean) {
      throw new V1ConversionNoCleanDryRunError("le dernier essai a trouvé une pièce non prouvée");
    }
    if (dryRun.pieces !== pieces) {
      throw new V1ConversionNoCleanDryRunError(
        `l'essai a relu ${String(dryRun.pieces)} pièce(s), il en reste ${String(pieces)}`,
      );
    }
  }

  snapshot(): V1ConversionRunSnapshot {
    return this.state;
  }
}
