import type { StaffUserPayload, UpdateStaffUserPayload } from "@lfd/backoffice-contracts";

/**
 * Commandes **staff** de gestion de l'annuaire des users staff.
 *
 * Chacune porte l'`actorId` — l'id de la **fiche** d'annuaire du staff qui
 * agit, jamais son `sub` Auth0 (plan `plan-journal-de-l-annuaire.md` D1). Il
 * sert deux fois : attribuer les dérogations posées, et reconnaître qu'on se
 * vise **soi-même** (on ne se retire pas ses propres droits d'administration).
 */

export class CreateStaffUserCommand {
  constructor(
    readonly payload: StaffUserPayload,
    readonly actorId: string,
    /**
     * La clé d'intention fabriquée par l'écran (en-tête `Idempotency-Key`,
     * plan `plan-service-e-mails.md`, revue, cas 4) : un second clic de même
     * clé ne réexécute rien ; un vrai renvoi en porte une neuve.
     */
    readonly intentKey: string,
  ) {}
}

/**
 * `payload` peut porter la précondition `expectedUpdatedAt` ; `agentTool` est
 * l'outil agent qui a écrit (en-tête `x-lfd-agent-tool`), ou `null` depuis
 * l'écran — une trace pour le journal, jamais une autorisation.
 */
export class UpdateStaffUserCommand {
  constructor(
    readonly id: string,
    readonly payload: UpdateStaffUserPayload,
    readonly actorId: string,
    readonly agentTool: string | null = null,
  ) {}
}

export class RemoveStaffUserCommand {
  constructor(
    readonly id: string,
    readonly actorId: string,
  ) {}
}

/**
 * Invite une personne, ou lui **renvoie** un lien : c'est le même geste, et le
 * serveur sait déjà lequel des deux s'applique. Deux commandes obligeraient
 * l'écran à deviner, et il se tromperait au premier second onglet ouvert.
 */
export class InviteStaffUserCommand {
  constructor(
    readonly id: string,
    readonly actorId: string,
    /**
     * La clé d'intention fabriquée par l'écran (en-tête `Idempotency-Key`,
     * plan `plan-service-e-mails.md`, revue, cas 4) : un second clic de même
     * clé ne réexécute rien ; un vrai renvoi en porte une neuve.
     */
    readonly intentKey: string,
  ) {}
}
