import type { ProcedureMode } from "../../domain/value-objects/collection-procedure-mode.js";
import type { SetMandateDefaultsPayload } from "@lfd/contracts";
import type {
  DeclareLegalEntityPayload,
  SetBankCollectionLimitsPayload,
  SetCollectionSchedulePayload,
} from "@lfd/contracts";

/**
 * Les intentions d'écriture sur une entité émettrice.
 *
 * Groupées dans un fichier, leurs handlers séparés : une commande est une
 * structure de données de trois lignes, et six fichiers de trois lignes cachent
 * l'ensemble plus qu'ils ne le rangent. Les handlers, eux, portent chacun une
 * règle — c'est là que l'unité par fichier paie.
 */
export class DeclareLegalEntityCommand {
  constructor(
    readonly payload: DeclareLegalEntityPayload,
    /** La fiche staff de qui déclare — l'acteur de l'intention. */
    readonly staffUserId: string,
    /** La clé d'intention de l'écran : un second envoi rend la même entité. */
    readonly intentKey: string,
  ) {}
}

/**
 * Les réglages de mandat de l'entité — zones 20 et 12 du modèle EPC.
 *
 * Sur l'entité et non sur le compte d'un client : ils décrivent ce que NOUS
 * vendons, et la même phrase part sur tous les mandats qu'elle émet.
 */
export class SetMandateDefaultsCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: SetMandateDefaultsPayload,
  ) {}
}

export class SetPreNotificationCommand {
  constructor(
    readonly legalEntityId: string,
    readonly days: number,
  ) {}
}

/**
 * Le calendrier de prélèvement : délai de constitution, échéance N, date
 * limite de dépôt (plan `prelevement-automatique.md`, PA1).
 */
export class SetCollectionScheduleCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: SetCollectionSchedulePayload,
  ) {}
}

/**
 * Les plafonds de la convention d'émission, pour un schéma SEPA — unitaire,
 * par remise, mensuel (plan `plan-plafonds-de-la-banque.md`, PL1).
 */
export class SetBankCollectionLimitsCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: SetBankCollectionLimitsPayload,
  ) {}
}

/** Choisir la procédure de prélèvement, complète ou simplifiée — un geste à part. */
export class SetCollectionProcedureCommand {
  constructor(
    readonly legalEntityId: string,
    readonly mode: ProcedureMode,
  ) {}
}

/** Activer ou désactiver la constitution automatique — un geste à part. */
export class SetAutoCollectionCommand {
  constructor(
    readonly legalEntityId: string,
    readonly enabled: boolean,
  ) {}
}
