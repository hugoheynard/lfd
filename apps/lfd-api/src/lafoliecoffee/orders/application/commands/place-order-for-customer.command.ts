import type { AdminPlaceOrderPayload, StaffSettlement } from "@lfd/contracts";

/**
 * Passe une commande **au nom d'un client**, depuis le back-office.
 *
 * Deux identités et elles ne se confondent pas : `staffUserId` est celui qui
 * saisit (posé par la porte staff, jamais par le corps de la requête), et
 * `payload.buyerUserId` celui au nom de qui la commande est portée. La seconde
 * vient du corps parce que le commercial la choisit ; c'est pour cela que le
 * handler la vérifie contre la société, plutôt que de lui faire confiance.
 */
export class PlaceOrderForCustomerCommand {
  constructor(
    readonly staffUserId: string,
    readonly payload: AdminPlaceOrderPayload,
    /**
     * La clé d'intention de l'écran (en-tête `Idempotency-Key`) : un second
     * envoi de même clé rend la commande déjà passée sans rien réécrire.
     */
    readonly intentKey: string,
    /**
     * Celui qui saisit a le droit `lfc_product_limit_override:write`, lu en
     * base par la porte staff : il peut passer outre la limite d'un produit
     * qui le permet, avec un motif.
     */
    readonly exceedItemLimits: boolean,
    /**
     * Celui qui saisit a le droit `b2b_offer_order:write`, lu en base par la
     * porte staff : lui seul peut offrir la commande, ou sa livraison.
     */
    readonly mayOffer: boolean,
    /**
     * Le droit `b2b_counter_accounts:write` de celui qui saisit, lu en base
     * par la porte staff : au comptoir, il règle au compte d'un compte ouvert
     * au comptoir (`plan-comptes-du-comptoir.md`, § 3.2). Sans lui, refusé.
     */
    readonly chargesCounterAccounts: boolean = false,
  ) {}
}

/**
 * Résultat de la passation staff. `paymentUrl` n'est présent qu'en `link` : le
 * commercial le transmet au client, et il s'affiche à l'écran plutôt que de
 * partir seulement par e-mail — le canal e-mail n'a pas encore fait ses preuves
 * en production, et une commande prise au téléphone se conclut au téléphone.
 */
export interface PlaceOrderForCustomerResult {
  readonly id: string;
  readonly orderNumber: string;
  readonly settlement: StaffSettlement;
  readonly totalCents: number;
  readonly paymentUrl?: string;
}
