import {
  AuthorizationError,
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../platform/shared/errors/app-error.js";

/**
 * Les refus propres au **retrait**.
 *
 * ⚠️ **Les trois codes portaient le préfixe `production.` jusqu'au 2026-09-10.**
 * Ils l'ont perdu avec l'URL, dans la même tranche et pour la même raison : les
 * deux sont de la **surface publique**, et les faire diverger aurait laissé une
 * route `admin/handover` répondre `production.handover.refused`.
 *
 * 🔴 Un code d'erreur est un contrat servi, et celui-ci a été renommé sans
 * dépréciation — contrairement à l'URL. C'est justifié par une vérification, pas
 * par une préférence : **rien ne les lit**. Le front de retrait matche sur le
 * chemin, jamais sur le code (vérifié le 2026-09-10, `grep` sur les deux fronts
 * et sur `packages/`). Le jour où un client s'y accrocherait, la même
 * dépréciation que l'URL s'appliquerait.
 */

/**
 * **Ce code de retrait n'ouvre rien.**
 *
 * Un `ResourceNotFoundError` : la question « quelle commande derrière ce
 * jeton ? » a une réponse vide. Le message ne dit PAS si le jeton n'a jamais
 * existé ou s'il a expiré — un secret dont l'échec se raconte se devine.
 */
export class HandoverTokenNotFoundError extends ResourceNotFoundError {
  constructor() {
    super("handover.not_found", "Ce code de retrait ne correspond à aucune commande.");
  }
}

/** Aucune commande sous ce **numéro** — le chemin du retrait saisi. */
export class HandoverReferenceNotFoundError extends ResourceNotFoundError {
  constructor(reference: string) {
    super("handover.reference_not_found", `Aucune commande au numéro ${reference}.`);
  }
}

/**
 * **L'état interdit le retrait**, et le refus porte la phrase à lire au comptoir.
 *
 * La raison est construite par `handoverBlocker` et traverse telle quelle :
 * quelqu'un attend en face, et « conflit » ne lui dit pas quoi faire.
 */
export class HandoverRefusedError extends BusinessError {
  constructor(reason: string) {
    super("handover.refused", reason);
  }
}

/**
 * **La marchandise n'est pas encore au site** (plan du transfert interne, §6.2,
 * Q-T2, lot T2) : la commande part par un transfert interne qui n'a pas été
 * reçu. Le refus protège d'une remise sans sac ; le geste de sortie existe
 * toujours — « Réceptionner », manuel avec motif quand aucune tournée ne l'a
 * emporté.
 */
export class TransferNotReceivedError extends BusinessError {
  constructor(siteLabel: string) {
    super(
      "handover.transfer_not_received",
      `Cette commande n'est pas encore arrivée à « ${siteLabel} » : son transfert n'a pas été ` +
        "reçu. Réceptionnez le transfert (bouton « Réceptionner » de la file du comptoir), " +
        "puis remettez-la.",
    );
  }
}

/**
 * **Aucun transfert ne la porte encore** (plan du transfert interne, lot T3,
 * faille F4) : un retrait d'un site servi par transfert, passé avant la
 * clôture de sa journée. La marchandise n'est ni faite ni partie ; la
 * remettre, ce serait attester un sac qui n'existe pas. Le transfert la
 * prendra à la clôture (ou à sa passation, si la journée est déjà close).
 */
export class TransferNotYetComposedError extends BusinessError {
  constructor(siteLabel: string) {
    super(
      "handover.transfer_not_yet_composed",
      `Cette commande part par transfert interne vers « ${siteLabel} », et aucun transfert ne ` +
        "la porte encore : sa journée de production n'est pas clôturée. Attendez la clôture, " +
        "puis l'arrivée du transfert au site, avant de la remettre.",
    );
  }
}

/**
 * **La commande est hors de portée du comptoir** (plan
 * `documentation/commandes/reliquat/reliquat.md`, §2.2.3 —
 * Hugo, 2026-11-03) : une livraison, ou une commande d'un autre jour. Un
 * 403 : le vendeur a le droit du poste, pas celui de décider pour cette
 * commande-là. La phrase vient de `counterReachBlocker`.
 */
export class CounterOutOfReachError extends AuthorizationError {
  constructor(reason: string) {
    super("handover.counter.out_of_reach", reason);
  }
}

/**
 * **Le QR scanné est celui d'une autre commande** (départ incomplet au
 * comptoir, Hugo, 2026-11-03) : le vendeur a scanné le mauvais code. Rien
 * n'est écrit — ni signal, ni décision, ni remise.
 */
export class CounterTokenMismatchError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "handover.counter.token_mismatch",
      `Ce code de retrait est celui de la commande ${orderNumber}, pas de celle-ci : rien n'a été remis. Scannez le code du client présent, ou remettez sans scan.`,
    );
  }
}

/**
 * **Aucune commande sous cet identifiant** — le retrait enregistré après coup
 * vise une commande par son id, depuis la page des rattrapages.
 */
export class HandoverOrderNotFoundError extends ResourceNotFoundError {
  constructor(orderId: string) {
    super(
      "handover.order_not_found",
      `Aucune commande ne porte l'identifiant ${orderId} : rechargez la page des rattrapages.`,
    );
  }
}

/**
 * **La déclaration d'un retrait après coup est mal formée** : une heure dans
 * le futur ou avant la passation, un motif vide ou trop long. Un 400 : rien
 * n'est enregistré, et la phrase dit quoi corriger dans le dialogue.
 */
export class AfterTheFactDeclarationError extends DomainError {
  constructor(reason: string) {
    super("handover.after_the_fact.invalid", reason);
  }
}
