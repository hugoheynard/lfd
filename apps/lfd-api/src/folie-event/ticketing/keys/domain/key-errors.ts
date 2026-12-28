import {
  BusinessError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Aucune clé de la billetterie ne peut signer : la base n'a pas répondu, ou
 * aucune clé rangée ne s'ouvre (`plan-cles-des-billets.md`, § 4). Rien n'est
 * écrit, et la route répond 503 en le disant.
 */
export class TicketingKeysMissingError extends TechnicalError {
  constructor() {
    super(
      "folie_event.ticketing.keys_missing",
      "Les clés de la billetterie sont momentanément indisponibles : inscriptions, achats, billets et porte sont suspendus, et rien n'a été enregistré. Réessayez dans quelques minutes ; si cela dure, prévenez l'équipe technique.",
    );
  }
}

/**
 * Le geste est en base, mais ce serveur signe et vérifie encore comme avant : la
 * relecture a échoué. Recommencer relit, sans refaire le geste.
 */
export class TicketingKeysNotAppliedError extends TechnicalError {
  constructor(cause: unknown) {
    super(
      "folie_event.ticketing_key.not_applied",
      "C'est enregistré, mais pas encore appliqué : le serveur n'a pas pu relire les clés. Recommencez : rien ne sera fait deux fois.",
      cause,
    );
  }
}

/** Deux clés en attente ne diraient plus laquelle servira. */
export class TicketingKeyAlreadyWaitingError extends BusinessError {
  constructor(readonly signsFrom: Date) {
    super(
      "folie_event.ticketing_key.already_waiting",
      `Une clé neuve attend déjà : elle servira le ${parisDateTime(signsFrom)}. Attendez cette date avant de changer de nouveau, ou retirez-la.`,
    );
  }
}

export class TicketingKeyAlreadyWithdrawnError extends BusinessError {
  constructor() {
    super(
      "folie_event.ticketing_key.already_withdrawn",
      "Cette clé est déjà retirée, et une clé retirée ne revient pas. Rechargez l'écran pour voir celle qui sert.",
    );
  }
}

export class TicketingKeyNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_event.ticketing_key.not_found",
      `Aucune clé de la billetterie ne porte l'identifiant « ${id} ». Rechargez l'écran.`,
    );
  }
}

function parisDateTime(at: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(at);
}
