import type { SetCreditorAccountPayload } from "@lfd/contracts";

/**
 * Les intentions d'écriture sur le créancier de l'entité : l'ICS, le compte
 * où l'argent arrive, et sa confirmation aux quatre yeux.
 */
/** L'attribution de l'ICS — **sans retour**, et l'agrégat le fera respecter. */
export class AssignCreditorIdentifierCommand {
  constructor(
    readonly legalEntityId: string,
    readonly ics: string,
  ) {}
}

/**
 * Le compte où l'argent arrive.
 *
 * L'IBAN traverse cette commande en clair, et c'est le seul endroit du système
 * où il le fait. Il ne redescend jamais : la vue n'en rend que quatre
 * caractères, et le journal non plus.
 */
export class SetCreditorAccountCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: SetCreditorAccountPayload,
    /** La fiche staff de qui saisit — l'auteur d'une proposition en attente. */
    readonly staffId: string,
  ) {}
}

/**
 * La confirmation d'une modification du compte en attente, par un AUTRE
 * membre que son auteur, qui ressaisit l'IBAN depuis le RIB de la banque.
 */
export class ConfirmCreditorAccountCommand {
  constructor(
    readonly legalEntityId: string,
    readonly pendingId: string,
    readonly iban: string,
    readonly staffId: string,
  ) {}
}

/** L'annulation d'une modification du compte en attente. */
export class CancelPendingCreditorAccountCommand {
  constructor(
    readonly legalEntityId: string,
    readonly pendingId: string,
  ) {}
}
