import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de **la conversion des pièces v1** (`plan-conversion-au-back-office.md`,
 * § 4) : chacun en 409, qui nomme le cas et le geste de sortie. Lus par
 * Hugo sur la page Conversion des factures, sans le code sous les yeux.
 */

/** L'interrupteur est fermé : jamais ouvert, ou ses deux heures sont passées. */
export class V1ConversionClosedError extends BusinessError {
  constructor() {
    super(
      "accounting.invoice.v1_conversion_closed",
      "La conversion des factures v1 est fermée : l'ouvrir (deux heures), lancer l'essai à sec, puis convertir.",
    );
  }
}

/** Une émission, ou la préparation de son lot, est en cours ou imminente. */
export class V1ConversionForbiddenWindowError extends BusinessError {
  constructor(readonly until: Date) {
    super(
      "accounting.invoice.v1_conversion_forbidden_window",
      `Une émission de factures est en cours ou imminente : la conversion rouvre le ${parisLabel(until)} (heure de Paris). Relancer après.`,
    );
  }
}

/** Le commerce n'a pas dit quand il émet : la conversion reste fermée. */
export class V1ConversionCalendarUnreachableError extends BusinessError {
  constructor() {
    super(
      "accounting.invoice.v1_conversion_calendar_unreachable",
      "Le calendrier des émissions n'a pas répondu : rien n'est converti, faute de savoir si une émission est en cours. Réessayer dans quelques minutes ; si cela dure, prévenir l'équipe technique.",
    );
  }
}

/** Pas d'essai propre depuis l'ouverture, ou le nombre de pièces v1 a changé depuis. */
export class V1ConversionNoCleanDryRunError extends BusinessError {
  constructor(readonly reason: string) {
    super(
      "accounting.invoice.v1_conversion_no_clean_dry_run",
      `Aucun essai à sec propre ne précède la conversion (${reason}) : relancer l'essai, puis convertir.`,
    );
  }
}

/** Plus de pièces v1 que le plafond d'un essai. */
export class V1ConversionTooLargeError extends BusinessError {
  constructor(
    readonly pieces: number,
    readonly max: number,
  ) {
    super(
      "accounting.invoice.v1_conversion_too_large",
      `${String(pieces)} factures v1 restent à convertir, au-delà du plafond de ${String(max)} : rien n'est relu. Prévenir l'équipe technique, qui relèvera le plafond ou découpera la conversion.`,
    );
  }
}

/** Une pièce au moins n'est pas prouvée : rien n'est converti, l'essai est effacé. */
export class V1ConversionUnprovenError extends BusinessError {
  constructor(
    readonly unproven: readonly { readonly number: string; readonly firstDifference: string }[],
  ) {
    super(
      "accounting.invoice.v1_conversion_unproven",
      `Rien n'est converti : ${String(unproven.length)} facture(s) ne sont plus prouvées — ` +
        unproven.map((piece) => `${piece.number} (${piece.firstDifference})`).join(" ; ") +
        ". L'essai est effacé : corriger la cause (le logo d'origine, par exemple), relancer l'essai, puis convertir.",
    );
  }
}

/** Une pièce a été convertie entre-temps (une autre conversion) : tout est annulé. */
export class V1ConversionRacedError extends BusinessError {
  constructor(readonly number: string) {
    super(
      "accounting.invoice.v1_conversion_raced",
      `La facture ${number} a été convertie par une autre conversion pendant celle-ci : rien n'est écrit par celle-ci. Relire la page, et relancer l'essai s'il reste des factures v1.`,
    );
  }
}

/** La transaction de la conversion a dépassé son délai : rien n'est converti. */
export class V1ConversionTimedOutError extends BusinessError {
  constructor(readonly timeoutMs: number) {
    super(
      "accounting.invoice.v1_conversion_timed_out",
      `La conversion a dépassé ${String(timeoutMs / 1000)} s : rien n'est converti. Prévenir l'équipe technique, qui découpera la conversion.`,
    );
  }
}

/** La pièce demandée n'existe pas, ou n'a pas de document archivé. */
export class ArchivedV1DocumentNotFoundError extends ResourceNotFoundError {
  constructor(readonly invoiceId: string) {
    super(
      "accounting.invoice.v1_archived_document_not_found",
      `La facture ${invoiceId} n'a pas de document archivé : il n'y a pas de logo d'origine à ressortir.`,
    );
  }
}

/** Le PDF archivé ne porte pas de logo lisible : la raison, et le geste de sortie. */
export class ArchivedV1LogoUnavailableError extends BusinessError {
  constructor(
    readonly invoiceId: string,
    readonly reason: string,
  ) {
    super("accounting.invoice.v1_archived_logo_unavailable", `${reason}.`);
  }
}

function parisLabel(instant: Date): string {
  return instant.toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
}
