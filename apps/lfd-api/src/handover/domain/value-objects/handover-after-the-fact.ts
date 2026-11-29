import { AfterTheFactDeclarationError } from "../errors/handover-errors.js";

/** Le motif d'un retrait enregistré après coup tient dans cette longueur. */
export const AFTER_THE_FACT_REASON_MAX = 500;

/** Ce que la comptabilité déclare d'un retrait que personne n'a enregistré. */
export interface AfterTheFactDeclaration {
  /** L'heure du retrait, si quelqu'un la connaît ; `null` sinon. */
  readonly handedOverAt: Date | null;
  /** Le motif en toutes lettres. */
  readonly reason: string;
}

/**
 * **La marque d'un retrait enregistré après coup** — quand il l'a été,
 * pourquoi, et si l'heure du retrait est connue.
 *
 * Un retrait rattrapé ne se présente jamais comme un geste fait à l'heure :
 * la frise du dossier de facturation et le taux de commandes sans rattrapage
 * lisent cette marque. On n'invente pas d'heure : sans heure déclarée, le
 * retrait est daté de l'enregistrement et dit « heure non connue ».
 */
export class HandoverAfterTheFact {
  private constructor(
    readonly recordedAt: Date,
    readonly reason: string,
    readonly timeKnown: boolean,
  ) {}

  /**
   * Juge la déclaration et rend l'instant à graver avec sa marque.
   *
   * L'heure déclarée ne tombe ni après l'enregistrement — un retrait pas
   * encore fait ne s'enregistre pas —, ni avant la passation : un retrait fait
   * en avance de son jour demandé reste possible.
   *
   * @throws {AfterTheFactDeclarationError} une heure hors bornes, un motif vide ou trop long.
   */
  static declare(
    declaration: AfterTheFactDeclaration,
    recordedAt: Date,
    placedAt: Date,
  ): { readonly handedOverAt: Date; readonly afterTheFact: HandoverAfterTheFact } {
    const reason = reasonOf(declaration.reason);
    const declared = declaration.handedOverAt;
    if (declared === null) {
      return {
        handedOverAt: recordedAt,
        afterTheFact: new HandoverAfterTheFact(recordedAt, reason, false),
      };
    }
    if (declared.getTime() > recordedAt.getTime()) {
      throw new AfterTheFactDeclarationError(
        "L'heure du retrait est dans le futur : on n'enregistre qu'un retrait déjà fait. Corrigez l'heure, ou laissez-la vide si personne ne la connaît.",
      );
    }
    if (declared.getTime() < placedAt.getTime()) {
      throw new AfterTheFactDeclarationError(
        "L'heure du retrait est antérieure à la passation de la commande : corrigez l'heure, ou laissez-la vide si personne ne la connaît.",
      );
    }
    return {
      handedOverAt: declared,
      afterTheFact: new HandoverAfterTheFact(recordedAt, reason, true),
    };
  }

  /** Réhydrate une marque déjà gravée, sans repasser par les bornes. */
  static rehydrate(recordedAt: Date, reason: string, timeKnown: boolean): HandoverAfterTheFact {
    return new HandoverAfterTheFact(recordedAt, reason, timeKnown);
  }
}

function reasonOf(raw: string): string {
  const reason = raw.trim();
  if (reason === "") {
    throw new AfterTheFactDeclarationError(
      "Un retrait enregistré après coup demande son motif : dites pourquoi il n'a pas été enregistré à l'heure.",
    );
  }
  if (reason.length > AFTER_THE_FACT_REASON_MAX) {
    throw new AfterTheFactDeclarationError(
      `Le motif dépasse ${String(AFTER_THE_FACT_REASON_MAX)} caractères : raccourcissez-le.`,
    );
  }
  return reason;
}
