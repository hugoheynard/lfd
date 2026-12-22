import {
  type CustomerAudience,
  DELIVERY_CLOSED_FOR_AUDIENCE,
  PICKUP_CLOSED_FOR_AUDIENCE,
} from "@lfd/contracts";

import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * L'entreprise visée n'est pas accessible au demandeur — **404** non-divulguant,
 * comme partout ailleurs : on ne révèle pas son existence à qui n'en est pas membre.
 */
export class OrderCompanyNotFoundError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super("orders.company.not_found", "Entreprise introuvable.");
  }
}

/**
 * La commande visée n'existe pas — **ou** le demandeur n'a pas à la voir. Un seul
 * et même 404 dans les deux cas : distinguer « inexistante » de « pas à vous »
 * confirmerait à un curieux qu'un numéro de commande est bien attribué.
 */
export class OrderNotFoundError extends ResourceNotFoundError {
  constructor(readonly orderId: string) {
    super("orders.not_found", "Commande introuvable.");
  }
}

/** Une commande sans ligne n'a pas de sens (le schéma l'interdit déjà ; défense). */
export class EmptyOrderError extends DomainError {
  constructor() {
    super("orders.empty", "Impossible de passer une commande vide.");
  }
}

/**
 * La tranche demandée tombe hors des heures du point. **Business** et non
 * technique : rien n'est cassé, c'est le client qui demande une heure où la
 * porte est close — et il doit pouvoir en choisir une autre.
 */
export class PickupClosedAtRequestedTimeError extends BusinessError {
  constructor() {
    super(
      "orders.pickup.closed_at_requested_time",
      "Le point de retrait est fermé sur la tranche horaire demandée.",
    );
  }
}

/** Comment une clientèle se nomme dans un refus lu par le client ou l'équipe. */
const AUDIENCE_NAMES: Readonly<Record<CustomerAudience, string>> = {
  b2b: "aux professionnels",
  b2c: "aux particuliers",
};

/**
 * Le geste de sortie quand AUCUN site ne remet à la clientèle : le client
 * prend la livraison ou appelle, l'équipe rouvre un site à l'écran.
 */
const NO_PICKUP_EXIT =
  "Choisissez la livraison, ou appelez-nous ; l'équipe ouvre un site au retrait dans Réglages › Sites.";

/**
 * Le site choisi ne remet pas à cette clientèle (Hugo, 2026-10-15) — la même
 * règle pour le client et pour l'équipe qui saisit. Ce n'est pas une question
 * d'heure : aucun créneau ne l'ouvre.
 *
 * `othersOpen` à `false` (2026-10-16) : aucun site ne remet à la clientèle.
 * « Choisissez un autre point » enverrait alors chercher un point qui
 * n'existe pas ; le message dit que le retrait ne lui est pas proposé. Le code
 * reste le même : c'est le même refus, nommé plus juste.
 */
export class PickupClosedForAudienceError extends BusinessError {
  constructor(
    readonly siteLabel: string,
    readonly audience: CustomerAudience,
    readonly othersOpen = true,
  ) {
    super(
      PICKUP_CLOSED_FOR_AUDIENCE,
      othersOpen
        ? `Le retrait à « ${siteLabel} » n'est pas ouvert ${AUDIENCE_NAMES[audience]}. Choisissez un autre point de retrait, ou la livraison.`
        : `Le retrait n'est pas proposé ${AUDIENCE_NAMES[audience]} : aucun site, « ${siteLabel} » compris, ne leur est ouvert. ${NO_PICKUP_EXIT}`,
    );
  }
}

/**
 * Un **retrait** est demandé mais le point n'existe pas. Refus **métier**
 * (409) : la demande est bien formée, mais l'état de la plateforme ne permet
 * pas ce mode d'acheminement.
 */
export class PickupNotConfiguredError extends BusinessError {
  constructor(
    message = "Le retrait n'est pas disponible : aucun point de retrait n'est configuré.",
  ) {
    super("orders.pickup.not_configured", message);
  }
}

/**
 * Un retrait sans point choisi, alors qu'aucun site ne remet à la clientèle
 * (2026-10-16 — depuis la fin du site par défaut, rien ne garantit qu'il en
 * reste un). Même code que {@link PickupNotConfiguredError}, dont c'est le cas
 * le plus fréquent : seul le message nomme la clientèle et la sortie.
 */
export class PickupNotOfferedToAudienceError extends PickupNotConfiguredError {
  constructor(readonly audience: CustomerAudience) {
    super(
      `Le retrait n'est pas proposé ${AUDIENCE_NAMES[audience]} : aucun site ne leur est ouvert. ${NO_PICKUP_EXIT}`,
    );
  }
}

/** La zone de livraison choisie (coursier) n'existe pas / plus au catalogue. */
export class UnknownDeliveryZoneError extends DomainError {
  constructor(readonly zoneId: string) {
    super("orders.delivery_zone.unknown", `Zone de livraison inconnue : ${zoneId}.`);
  }
}

/**
 * Aucune zone ne couvre le code postal de l'adresse livrée. Refus **métier**
 * (409) : la demande est bien formée, c'est le maillage des zones qui ne dessert
 * pas ce secteur.
 *
 * On refuse plutôt que de livrer à frais nul : un secteur non couvert n'est pas
 * un secteur gratuit, c'est un secteur où la tournée n'a pas de coût connu.
 */
export class NoDeliveryZoneForPostalCodeError extends BusinessError {
  constructor(readonly codePostal: string) {
    super(
      "orders.delivery_zone.not_served",
      `Aucune zone de livraison ne dessert le code postal ${codePostal}. Choisissez le retrait, ou contactez-nous.`,
    );
  }
}

/**
 * La livraison n'est pas proposée à la clientèle de cette requête (**409**) —
 * l'admin l'a fermée dans « Réglages › Livraison ».
 *
 * Un GARDE : la boutique ne propose pas une livraison fermée, et ce refus
 * n'arrive que d'un écran resté ouvert ou d'un appel direct. Un seul message,
 * sans condition : aucun chemin qui le lève ne connaît les rattachements, donc
 * aucun ne pourrait composer « basculez sur votre société » (plan, D5).
 */
export class DeliveryClosedForAudienceError extends BusinessError {
  constructor() {
    super(
      DELIVERY_CLOSED_FOR_AUDIENCE,
      "La livraison n'est pas proposée pour cet espace. Choisissez le retrait.",
    );
  }
}

/** Une ligne de commande mal formée (quantité ≤ 0, prix négatif). */
export class InvalidOrderLineError extends DomainError {
  constructor(
    readonly sku: string,
    readonly reason: string,
  ) {
    super("orders.line.invalid", `Ligne « ${sku} » : ${reason}.`);
  }
}

/** L'acheminement est incohérent (coursier sans zone/adresse, retrait sans point). */
export class InvalidOrderFulfillmentError extends DomainError {
  constructor(readonly reason: string) {
    super("orders.fulfillment.invalid", reason);
  }
}

/** Le règlement est incohérent avec le total (carte demandée sur un total nul). */
export class InvalidOrderPaymentError extends DomainError {
  constructor(readonly reason: string) {
    super("orders.payment.invalid", reason);
  }
}

/** Les deux cas qu'une remise de retrait peut rencontrer hors de sa place. */
export type MisplacedPickupDiscountCase = "not_picked_up" | "with_delivery_fee";

const MISPLACED_PICKUP_DISCOUNT_MESSAGES: Readonly<Record<MisplacedPickupDiscountCase, string>> = {
  not_picked_up:
    "Cette commande est livrée et porte une remise de retrait : la remise du point " +
    "de retrait ne s'applique qu'à une commande retirée. Passer la commande en " +
    "retrait, ou la livrer sans remise de retrait.",
  with_delivery_fee:
    "Cette commande en retrait porte des frais de livraison à côté de sa remise de " +
    "retrait : une commande retirée n'a pas de port. Retirer les frais de livraison.",
};

/**
 * Une remise de retrait hors d'une commande retirée. Elle n'existe que sur une
 * commande retirée, frais ou pas, et une commande retirée n'a pas de port (V5 de l'ancien plan des
 * exclusions, cf. `promotions.md`, § 2.17, Hugo,
 * 2026-10-22). Refus de forme (400) : aucun parcours ne le produit.
 */
export class MisplacedPickupDiscountError extends DomainError {
  constructor(readonly misplacement: MisplacedPickupDiscountCase) {
    super(
      `orders.pickup_discount.${misplacement}`,
      MISPLACED_PICKUP_DISCOUNT_MESSAGES[misplacement],
    );
  }
}

/**
 * On demande à régler une commande qui n'attend aucun règlement — déjà payée,
 * portée au compte, ou annulée. Refus **métier** (409) : la demande est bien
 * formée, c'est l'état de la commande qui s'y oppose.
 *
 * Le message nomme l'état, parce qu'un client qui suit un lien périmé doit
 * comprendre que sa commande va bien, et non qu'elle est cassée.
 */
export class OrderNotPayableError extends BusinessError {
  constructor(readonly paymentStatus: string) {
    super(
      "orders.payment.not_payable",
      paymentStatus === "paid"
        ? "Cette commande est déjà réglée."
        : "Cette commande n'attend aucun règlement en ligne.",
    );
  }
}

/**
 * L'équipe a demandé de porter la commande **au compte** d'une société qui ne
 * règle pas au compte. Refus **métier** (409) : la demande est bien formée,
 * c'est le crédit qui n'existe pas.
 *
 * Ce refus est le mur de cette surface. Sans lui, un écran de back-office
 * suffirait à accorder un délai de paiement qu'aucun commercial n'a négocié — et
 * la plateforme livrerait à crédit sans jamais l'avoir décidé.
 */
export class AccountSettlementNotGrantedError extends BusinessError {
  /**
   * @param directDebitBlocked le crédit est accordé mais la comptabilité a
   * suspendu le prélèvement — le message le dit, pour qu'on ne cherche pas à
   * rouvrir un crédit qui existe.
   */
  constructor(readonly directDebitBlocked = false) {
    super(
      "orders.settlement.account_not_granted",
      directDebitBlocked
        ? "Le prélèvement mensuel de cette société est suspendu par la comptabilité : la commande doit être réglée par lien de paiement (carte)."
        : "Cette société ne règle pas au compte : la commande doit être réglée par lien de paiement.",
    );
  }
}

/**
 * **Une société suspendue ne règle pas au compte** (É18, Hugo, 2026-11-03 —
 * `documentation/pricing/centime-et-tva/le-prix-d-un-panier.md` §6) : la
 * saisie de l'équipe s'aligne sur ce que le client a dans son espace (lot P0,
 * `test/served-company-status.e2e-spec.ts`) — son tarif à elle depuis le
 * 2026-11-03 (`documentation/comptes-client/pros-en-cours-d-inscription.md`),
 * règlement immédiat. Levée aussi quand c'est le PAYEUR qui est suspendu
 * (décision 2 du même plan). Distinct d'{@link AccountSettlementNotGrantedError} : la cause
 * n'est pas un crédit absent, et rouvrir un délai n'y changerait rien.
 */
export class SuspendedCompanyAccountSettlementError extends BusinessError {
  constructor() {
    super(
      "orders.settlement.company_suspended",
      "Le compte de ce client est suspendu : il commande à son tarif, mais réglé immédiatement — pas au compte. Choisissez le lien de paiement, ou réactivez son compte sur sa fiche client.",
    );
  }
}

/**
 * Le jeton de remise scanné ne correspond à aucune commande — **404** comme
 * partout : un jeton inconnu et un jeton qui n'a jamais existé doivent être
 * indiscernables, sans quoi essayer des chaînes au hasard finirait par dire
 * lesquelles sont attribuées.
 */
export class HandoverTokenNotFoundError extends ResourceNotFoundError {
  constructor() {
    super("orders.handover.not_found", "Ce code de retrait ne correspond à aucune commande.");
  }
}

/**
 * La commande existe mais son état interdit la remise (annulée, déjà remise, en
 * livraison). Refus **métier** (409) : la demande est bien formée, c'est l'état
 * du monde qui s'y oppose. Le message vient de `handoverBlocker` — il sera lu
 * tel quel par la personne au comptoir, d'où le refus d'un code générique.
 */
export class HandoverRefusedError extends BusinessError {
  constructor(readonly reason: string) {
    super("orders.handover.refused", reason);
  }
}

/**
 * Le **numéro de commande** scanné au fournil ne correspond à rien — **404**.
 *
 * Contrairement au jeton de remise, il n'y a ici aucun secret à protéger : un
 * numéro de commande est imprimé sur le papier, il se devine et ça n'ouvre rien.
 * Le 404 est donc une simple absence, pas une précaution — mais le message, lui,
 * doit nommer la cause probable : au fournil, un scan qui ne trouve rien est
 * presque toujours une feuille d'une autre journée.
 */
export class OrderReferenceNotFoundError extends ResourceNotFoundError {
  constructor(readonly reference: string) {
    super(
      "orders.packing.not_found",
      `Aucune commande ${reference} — cette feuille est peut-être d'un autre jour.`,
    );
  }
}

/**
 * La commande existe mais son état interdit le colisage (annulée, déjà remise,
 * déjà prête). Refus **métier** (409) : la demande est bien formée, c'est l'état
 * du monde qui s'y oppose.
 *
 * Le message vient de `packingBlocker` — il sera lu tel quel entre deux
 * fournées, d'où le refus d'un code générique.
 */
export class PackingRefusedError extends BusinessError {
  constructor(readonly reason: string) {
    super("orders.packing.refused", reason);
  }
}

/**
 * **L'heure limite est passée, et la grâce aussi.** Refus métier (409) : le
 * panier est valide, c'est le calendrier qui s'y oppose, et le client peut
 * choisir une autre date.
 *
 * Le message nomme le geste de sortie plutôt que la règle. Quelqu'un à qui l'on
 * dit « limite dépassée » ne sait pas quoi faire ; quelqu'un à qui l'on dit
 * « choisissez une autre date » sait quoi faire. **Il ne renvoie PAS vers le
 * téléphone** : après la grâce, personne ne peut ouvrir — promettre un recours
 * qui n'existe pas coûte un appel pour rien, et la confiance qui va avec.
 *
 * La date demandée est portée par l'erreur — pas interpolée dans le message :
 * un écran la reformate à sa façon, un e-mail à la sienne.
 */
export class PastOrderCutoffError extends BusinessError {
  constructor(readonly fulfillmentDate: string) {
    super(
      "orders.cutoff.past",
      "Il est trop tard pour être servi à cette date. Choisissez une autre date.",
    );
  }
}

/**
 * **La limite est passée mais la grâce court encore.** Refus métier (409), et
 * un refus **différent** du précédent : la commande n'est pas perdue, elle
 * demande qu'un humain la reprenne.
 *
 * Deux erreurs plutôt qu'un drapeau sur une seule, parce que ce qui les
 * distingue n'est pas un détail d'affichage mais **ce que le lecteur doit
 * faire** : changer de date, ou décrocher. Un code unique aurait fait dire la
 * même phrase aux deux, et le rattrapage n'aurait servi à personne.
 *
 * ⚠️ Ce refus reste un refus **tant que la dérogation n'existe pas**. Quand elle
 * arrivera, cette même fenêtre deviendra un passage — pour qui l'accorde.
 *
 * `graceEndsAt` est porté brut : c'est l'écran qui décide de dire « jusqu'à
 * 18 h 45 » ou « encore 12 minutes », pas le domaine.
 */
export class OrderCutoffGraceError extends BusinessError {
  constructor(
    readonly fulfillmentDate: string,
    readonly graceEndsAt: Date,
  ) {
    super(
      "orders.cutoff.grace",
      "L'heure limite est passée pour cette date, mais c'est encore rattrapable : appelez-nous.",
    );
  }
}

/**
 * **La dérogation de ce jour a déjà servi à une autre commande.** Refus
 * métier (409).
 *
 * Deux passations qui lisent la même dérogation ouverte avant que l'une ne
 * l'ait dépensée ne peuvent pas passer toutes les deux : une dérogation est
 * UNE décision, pour UNE commande tardive. La seconde est refusée dans la
 * transaction qui l'écrirait, et rien d'elle n'est enregistré.
 *
 * Le geste de sortie est celui du rattrapage : une nouvelle dérogation, ou
 * une autre date.
 */
export class OrderCutoffWaiverSpentError extends BusinessError {
  constructor(readonly waiverId: string) {
    super(
      "orders.cutoff.waiver_spent",
      "La dérogation accordée pour ce jour vient de servir à une autre commande. Accordez-en une nouvelle, ou choisissez une autre date.",
    );
  }
}

/**
 * **Une commande identique est en train de passer.**
 *
 * Levée quand la clé d'idempotence est réclamée, non résolue, et son bail encore
 * valide : un autre appel porte exactement le même panier, en ce moment. Ce
 * n'est pas une panne, et le front ne doit pas l'afficher comme telle — le
 * client dont la commande est en train de partir n'a pas à lire « la commande
 * n'a pas pu être passée ».
 */
export class OrderAlreadyInFlightError extends BusinessError {
  constructor() {
    super(
      "orders.idempotency.in_flight",
      "Cette commande est déjà en train d'être passée. Regardez « Mes commandes » dans un instant.",
    );
  }
}

/**
 * **La clé a déjà servi, pour autre chose.**
 *
 * Une clé d'idempotence désigne UNE tentative. La rejouer avec un panier
 * différent n'est pas une répétition : c'est une nouvelle commande sous une
 * vieille étiquette. L'honorer rendrait l'ancienne commande, et le front
 * viderait le panier corrigé — la correction perdue en silence, l'écran
 * affichant les lignes de l'un sur la commande de l'autre.
 *
 * La clé n'est gardée qu'après une écriture, ou pendant une tentative en
 * vol : le cas réel est presque toujours une première commande passée dont
 * le navigateur n'a pas reçu la réponse, puis un panier modifié. Le message
 * le dit, et le geste : la boutique abandonne la clé sur ce refus, et un
 * nouvel envoi part sous une clé neuve.
 */
export class IdempotencyKeyReusedError extends BusinessError {
  constructor() {
    super(
      "orders.idempotency.reused",
      "Une commande a déjà été passée par cette tentative : retrouvez-la dans « Mes commandes ». " +
        "Si votre panier modifié est bien une nouvelle commande, renvoyez-la.",
    );
  }
}

/**
 * **Le compte a été demandé sans qu'un crédit ait été accordé.**
 *
 * Un 409 : ce n'est pas une saisie mal formée, c'est un état du monde qui
 * s'oppose au geste. Le crédit se négocie avec une société cliente ; il ne se
 * demande pas au moment de valider un panier.
 *
 * Refusé plutôt que rabattu silencieusement sur la carte : un client qui croit
 * commander au compte et à qui l'on prélève 400 € sans le dire a de bonnes
 * raisons d'appeler. Le refus nomme la sortie — payer par carte, ou faire
 * ouvrir les termes.
 */
export class TermsNotGrantedError extends BusinessError {
  /**
   * @param directDebitBlocked le crédit est accordé mais le prélèvement est
   * suspendu : la sortie est la même (la carte), la raison ne l'est pas.
   */
  constructor(
    readonly companyId: string | null,
    readonly directDebitBlocked = false,
  ) {
    super("order.terms_not_granted", termsNotGrantedMessage(companyId, directDebitBlocked));
  }
}

function termsNotGrantedMessage(companyId: string | null, directDebitBlocked: boolean): string {
  if (companyId === null) {
    return "Une commande personnelle se règle par carte : le compte se négocie avec une société.";
  }
  return directDebitBlocked
    ? "Le prélèvement mensuel de cette société est suspendu : réglez cette commande par carte. Contactez-nous pour le rétablir."
    : "Aucun terme de paiement n'a été accordé à cette société : cette commande se règle par carte.";
}

/**
 * **Le rappel de retrait est refusé** — et la phrase dit pourquoi.
 *
 * `BusinessError` (409) et non une validation : la demande est bien formée,
 * c'est l'état du monde qui s'y oppose. Le message part tel quel au back-office,
 * où il est lu par quelqu'un qui n'a pas le code sous les yeux — il nomme donc
 * le cas réel, jamais un code interne.
 */
export class ReminderRefusedError extends BusinessError {
  constructor(reason: string) {
    super("orders.handover.reminder_refused", reason);
  }
}

/**
 * **Le renvoi du lien de règlement est refusé** — et la phrase dit pourquoi
 * (plan liens de paiement §2a). `BusinessError` (409) : la demande est bien
 * formée, c'est l'état de la commande ou de la configuration qui s'y oppose.
 */
export class OrderPaymentLinkRefusedError extends BusinessError {
  constructor(reason: string) {
    super("orders.payment_link.refused", reason);
  }
}

/**
 * Une commande passée **sans créneau choisi** — ni tranche de retrait, ni
 * créneau ou échéance de livraison. Décision de Hugo du 2026-10-14 : « pas de
 * commande sans créneau », pour le client, l'invité et l'équipe. Le réglage
 * (heures du point, fenêtre de l'adresse) ne s'applique plus en silence : il
 * PROPOSE, la commande CHOISIT.
 *
 * Refus de forme (400) : la demande est incomplète, et ni le comptoir ni la
 * tournée ne sauraient quand servir. Le code reste celui de la livraison
 * d'avant (CA1b), que les écrans lisent déjà.
 */
export class FulfillmentWindowRequiredError extends DomainError {
  constructor(method: "pickup" | "delivery") {
    super(
      "orders.fulfillment.window_required",
      method === "pickup"
        ? "Une commande en retrait se passe avec un créneau : choisissez l'heure de retrait, " +
            "puis validez de nouveau la commande."
        : "Une livraison se commande avec un créneau : choisissez le créneau (ou l'heure " +
            "limite) de livraison, puis validez de nouveau la commande.",
    );
  }
}

/**
 * Une fenêtre **avec un début** demandée pour une adresse livrée en mode
 * échéance (CA-D2) : on n'y saisit qu'une heure limite.
 */
export class DeadlineWindowHasStartError extends DomainError {
  constructor() {
    super(
      "orders.fulfillment.deadline_with_start",
      "Cette adresse est livrée à échéance : indiquez seulement l'heure limite " +
        "(« avant HH:MM »), sans heure de début, puis validez de nouveau la commande.",
    );
  }
}

/**
 * La boutique a demandé, en mode échéance, une heure qui n'est pas une
 * échéance inscrite de l'adresse pour ce jour (décision Hugo du 2026-10-12 :
 * « seules les échéances inscrites sont valides »). Le refus nomme celles qui
 * le sont ; une adresse sans échéance ce jour-là se règle dans « Mon compte ».
 */
export class DeadlineNotRegisteredError extends BusinessError {
  constructor(requested: string, admitted: readonly string[]) {
    super(
      "orders.fulfillment.deadline_not_registered",
      admitted.length === 0
        ? `L'échéance « avant ${requested} » n'est pas inscrite sur cette adresse, qui n'en ` +
            "porte aucune pour ce jour : ajoutez-en une dans « Mon compte » (adresses de " +
            "livraison), ou choisissez un autre jour, puis validez de nouveau la commande."
        : `L'échéance « avant ${requested} » n'est pas inscrite sur cette adresse. Échéances ` +
            `admises ce jour-là : ${admitted.join(", ")}. Choisissez-en une, puis validez de ` +
            "nouveau la commande.",
    );
  }
}

/**
 * Une adresse réglée à **heure précise** n'est livrée qu'à ses heures : toute
 * autre fenêtre est refusée, y compris à l'équipe qui saisit pour le client.
 * Le réglage est à la main de l'équipe : la sortie est la commerciale.
 */
export class ExactTimeNotRegisteredError extends BusinessError {
  constructor(admitted: readonly string[]) {
    super(
      "orders.fulfillment.exact_time_not_registered",
      admitted.length === 0
        ? "Cette adresse est livrée à heure précise, et n'a aucune heure pour ce jour : " +
            "voyez avec votre commercial pour en inscrire une, ou choisissez un autre jour."
        : "Cette adresse est livrée à heure précise. Heures admises ce jour-là : " +
            `${admitted.join(", ")}. Choisissez-en une, puis validez de nouveau la commande.`,
    );
  }
}

/** Une heure précise demandée là où elle n'est pas réglée (retrait, créneau, échéance). */
export class ExactWindowNotOfferedError extends DomainError {
  constructor() {
    super(
      "orders.fulfillment.exact_not_offered",
      "La livraison à heure précise se règle sur l'adresse du client, par l'équipe : " +
        "choisissez un créneau ou une heure limite, puis validez de nouveau la commande.",
    );
  }
}

/**
 * La boutique a demandé, en mode créneau, un créneau qui n'est pas inscrit sur
 * l'adresse pour ce jour (décision Hugo du 2026-10-12 : en livraison, on
 * dépend des créneaux définis avec le commercial). Le refus nomme ceux qui le
 * sont.
 */
export class SlotNotRegisteredError extends BusinessError {
  constructor(requested: string, admitted: readonly string[]) {
    super(
      "orders.fulfillment.slot_not_registered",
      admitted.length === 0
        ? `Le créneau ${requested} n'est pas inscrit sur cette adresse, qui n'en porte ` +
            "aucun pour ce jour : voyez avec votre commercial pour en inscrire un (« Mon " +
            "compte », adresses de livraison), ou choisissez un autre jour."
        : `Le créneau ${requested} n'est pas inscrit sur cette adresse. Créneaux admis ce ` +
            `jour-là : ${admitted.join(", ")}. Choisissez-en un, puis validez de nouveau ` +
            "la commande.",
    );
  }
}
