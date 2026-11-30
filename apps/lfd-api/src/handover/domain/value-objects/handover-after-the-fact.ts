import { localToInstant } from "@lfd/contracts";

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

/** L'instant à graver, et la marque qui dit qu'il a été déclaré après coup. */
export interface DeclaredHandover {
  readonly handedOverAt: Date;
  readonly afterTheFact: HandoverAfterTheFact;
}

/** Ce qui borne une heure déclarée, et l'instant retenu quand personne ne la connaît. */
interface DeclarationBounds {
  readonly unknownTimeAt: Date;
  readonly notBefore: readonly { readonly at: Date; readonly refusal: string }[];
}

const IN_THE_FUTURE =
  "L'heure du retrait est dans le futur : on n'enregistre qu'un retrait déjà fait. Corrigez l'heure, ou laissez-la vide si personne ne la connaît.";
const BEFORE_PLACEMENT =
  "L'heure du retrait est antérieure à la passation de la commande : corrigez l'heure, ou laissez-la vide si personne ne la connaît.";
const BEFORE_DEPARTURE =
  "L'heure de la remise est antérieure au départ de la tournée : la commande était encore au dépôt. Corrigez l'heure, ou laissez-la vide si personne ne la connaît — la remise sera datée du départ.";

/**
 * **La marque d'un retrait enregistré après coup** — quand il l'a été,
 * pourquoi, et si l'heure du retrait est connue.
 *
 * Un retrait rattrapé ne se présente jamais comme un geste fait à l'heure :
 * la frise du dossier de facturation et le taux de commandes sans rattrapage
 * lisent cette marque. On n'invente pas d'heure : sans heure déclarée, le
 * retrait est daté du jour prévu de la commande au comptoir (décidé par Hugo
 * le 2026-11-30), du départ de la tournée à l'arrêt, et dit « heure non
 * connue ».
 */
export class HandoverAfterTheFact {
  private constructor(
    readonly recordedAt: Date,
    readonly reason: string,
    readonly timeKnown: boolean,
  ) {}

  /**
   * Juge la déclaration **du comptoir** et rend l'instant à graver avec sa
   * marque.
   *
   * L'heure déclarée ne tombe ni après l'enregistrement — un retrait pas
   * encore fait ne s'enregistre pas —, ni avant la passation : un retrait fait
   * en avance de son jour demandé reste possible. Sans heure, le retrait est
   * daté du **jour prévu** ({@link plannedInstant}) : la commande est reçue le
   * jour où elle devait l'être, et facturée pour ce jour.
   *
   * @param plannedDay le jour demandé (`@db.Date`, minuit UTC), ou `null`.
   * @throws {AfterTheFactDeclarationError} une heure hors bornes, un motif vide ou trop long.
   */
  static declare(
    declaration: AfterTheFactDeclaration,
    recordedAt: Date,
    placedAt: Date,
    plannedDay: Date | null,
  ): DeclaredHandover {
    return HandoverAfterTheFact.judge(declaration, recordedAt, {
      unknownTimeAt: plannedInstant(plannedDay, placedAt, recordedAt),
      notBefore: [{ at: placedAt, refusal: BEFORE_PLACEMENT }],
    });
  }

  /**
   * Juge la déclaration **d'un arrêt de tournée** resté ouvert
   * (`le-pointage-et-les-rattrapages.md`) : sans heure, la remise est
   * datée du **départ de la tournée** — un fait vrai, déjà écrit —, pour que
   * le jour de réception soit celui de la tournée par la règle ordinaire,
   * sans preuve de porte inventée. L'heure déclarée ne précède ni la
   * passation, ni ce départ : on ne remet pas à la porte ce qui est encore
   * au dépôt.
   *
   * @throws {AfterTheFactDeclarationError} une heure hors bornes, un motif vide ou trop long.
   */
  static declareAtStop(
    declaration: AfterTheFactDeclaration,
    recordedAt: Date,
    placedAt: Date,
    departedAt: Date,
  ): DeclaredHandover {
    return HandoverAfterTheFact.judge(declaration, recordedAt, {
      unknownTimeAt: departedAt,
      notBefore: [
        { at: placedAt, refusal: BEFORE_PLACEMENT },
        { at: departedAt, refusal: BEFORE_DEPARTURE },
      ],
    });
  }

  /** La règle commune : le motif, puis l'heure dans ses bornes, ou l'instant d'une heure inconnue. */
  private static judge(
    declaration: AfterTheFactDeclaration,
    recordedAt: Date,
    bounds: DeclarationBounds,
  ): DeclaredHandover {
    const reason = reasonOf(declaration.reason);
    const declared = declaration.handedOverAt;
    if (declared === null) {
      return {
        handedOverAt: bounds.unknownTimeAt,
        afterTheFact: new HandoverAfterTheFact(recordedAt, reason, false),
      };
    }
    if (declared.getTime() > recordedAt.getTime()) {
      throw new AfterTheFactDeclarationError(IN_THE_FUTURE);
    }
    const crossed = bounds.notBefore.find((bound) => declared.getTime() < bound.at.getTime());
    if (crossed !== undefined) {
      throw new AfterTheFactDeclarationError(crossed.refusal);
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

/** Minuit de Paris, le début d'un jour. */
const MIDNIGHT = "00:00";

/**
 * L'instant d'un retrait sans heure : le jour prévu, à son début à Paris — la
 * commande ne porte pas d'heure, seulement son jour. Jamais avant la
 * passation (une commande passée le jour même), jamais après l'enregistrement
 * (un jour prévu à venir). Sans jour prévu : l'enregistrement.
 */
export function plannedInstant(plannedDay: Date | null, placedAt: Date, recordedAt: Date): Date {
  if (plannedDay === null) {
    return recordedAt;
  }
  const start = localToInstant(plannedDay.toISOString().slice(0, DAY_LENGTH), MIDNIGHT);
  if (start === null) {
    return recordedAt;
  }
  const notBefore = Math.max(start.getTime(), placedAt.getTime());
  return new Date(Math.min(notBefore, recordedAt.getTime()));
}

/** `AAAA-MM-JJ` : la date ISO d'une colonne `@db.Date` est le jour. */
const DAY_LENGTH = 10;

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
