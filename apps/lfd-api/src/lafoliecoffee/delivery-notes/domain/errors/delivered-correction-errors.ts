import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du **livré corrigé** (`plan-pointage-avant-facture.md`, §§ 33 et
 * 34). Lus par la comptabilité dans l'aperçu, puis par le validateur quand une
 * proposition échoue : chacun nomme le cas réel et, quand il y en a un, le
 * geste de sortie. « Aucun geste ne corrige ce cas aujourd'hui » est vrai :
 * l'avoir émis par l'équipe (P8) n'existe pas encore.
 */

/** La sortie des cas qu'aucun geste ne couvre encore. */
const NO_GESTURE_YET = "Aucun geste ne corrige ce cas aujourd'hui : voyez avec la comptabilité.";

/** Pourquoi le livré de cette commande ne se corrige pas, sans dépendre de la saisie. */
export type DeliveredCorrectionRefusal =
  | { readonly kind: "not_handed_over" }
  | { readonly kind: "no_handed_over_note" }
  | { readonly kind: "not_account"; readonly regime: string }
  | { readonly kind: "quoted"; readonly quoteNumber: string }
  | { readonly kind: "departure_decided" }
  | { readonly kind: "remainder" }
  | { readonly kind: "nothing_departed" }
  | { readonly kind: "engaged" }
  | { readonly kind: "voucher" }
  | { readonly kind: "terms_too_old" }
  | { readonly kind: "received_on_mismatch"; readonly order: string; readonly note: string };

function refusalMessage(reference: string, refusal: DeliveredCorrectionRefusal): string {
  switch (refusal.kind) {
    case "not_handed_over":
      return `La commande ${reference} n'est pas remise : le livré ne se corrige qu'après la remise. Avant, un manque se déclare au colisage.`;
    case "no_handed_over_note":
      return `La commande ${reference} est remise mais n'a pas de bon de livraison remis : il n'y a rien à corriger. Lancez le rapprochement des bons de livraison, puis réessayez.`;
    case "not_account":
      return `La commande ${reference} n'est pas réglée au compte (${refusal.regime}) : seul le livré d'une commande au compte se corrige ici. ${NO_GESTURE_YET}`;
    case "quoted":
      return `La commande ${reference} est dans le devis de période ${refusal.quoteNumber}, qui attend l'engagement du client : la corriger changerait un montant que le client a reçu. ${NO_GESTURE_YET}`;
    case "departure_decided":
      return `La commande ${reference} porte une décision de départ incomplet : son bon suit déjà ce qui est parti. ${NO_GESTURE_YET}`;
    case "remainder":
      return `La commande ${reference} est partie en plusieurs envois (un reliquat) : son livré ne se corrige pas ici. ${NO_GESTURE_YET}`;
    case "nothing_departed":
      return `Rien ne serait parti de la commande ${reference}, qui a pourtant été remise. ${NO_GESTURE_YET}`;
    case "engaged":
      return `La commande ${reference} est déjà facturée, relevée ou prélevée : l'avoir émis par l'équipe n'existe pas encore. Rien n'a été corrigé.`;
    case "voucher":
      return `La commande ${reference} porte un bon de fidélité : ses montants ne se recomposent pas sur le livré. ${NO_GESTURE_YET}`;
    case "terms_too_old":
      return `Les montants de la commande ${reference} ont été figés sans la règle qui les a produits : ils ne se recomposent pas sur le livré. ${NO_GESTURE_YET}`;
    case "received_on_mismatch":
      return `Le jour de réception de la commande ${reference} (${refusal.order}) n'est pas celui de son bon (${refusal.note}) : la corriger déplacerait sa période de facturation. Rien n'a été corrigé ; signalez-le à l'équipe technique.`;
  }
}

/** Le livré de cette commande ne se corrige pas — le cas est dans le code et la phrase. */
export class DeliveredCorrectionRefusedError extends BusinessError {
  constructor(reference: string, refusal: DeliveredCorrectionRefusal) {
    super(`delivery_notes.correction.${refusal.kind}`, refusalMessage(reference, refusal));
  }
}

/** Le livré saisi est déjà celui du bon remis. */
export class DeliveredCorrectionUnchangedError extends BusinessError {
  constructor(noteNumber: string) {
    super(
      "delivery_notes.correction.unchanged",
      `Le livré saisi est déjà celui du bon ${noteNumber} : rien ne change. Corrigez les quantités, ou ne proposez rien.`,
    );
  }
}

/** Ce que l'auteur a vu n'est plus ce que le bon dirait. */
export class DeliveredCorrectionSeenChangedError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery_notes.correction.seen_changed",
      `Le bon de la commande ${reference} a changé depuis l'aperçu de la correction : rien n'a été corrigé. Refaites l'aperçu, puis proposez de nouveau.`,
    );
  }
}

/** Pourquoi la saisie du livré ne tient pas, rapportée à la commande. */
export type DeliveredInputProblem =
  | { readonly kind: "article_missing"; readonly sku: string }
  | { readonly kind: "article_unknown"; readonly sku: string }
  | { readonly kind: "article_twice"; readonly sku: string }
  | { readonly kind: "quantity_invalid"; readonly sku: string }
  | { readonly kind: "beyond_order"; readonly sku: string; readonly ordered: number };

function inputMessage(reference: string, problem: DeliveredInputProblem): string {
  switch (problem.kind) {
    case "article_missing":
      return `Le livré de la commande ${reference} ne dit pas « ${problem.sku} » : chaque article de la commande se saisit une fois, à zéro s'il n'est pas parti.`;
    case "article_unknown":
      return `« ${problem.sku} » n'est pas un article de la commande ${reference} : le livré ne porte que ses articles. Un article en plus se corrige par un complément.`;
    case "article_twice":
      return `« ${problem.sku} » est saisi deux fois dans le livré de la commande ${reference} : chaque article se saisit une fois.`;
    case "quantity_invalid":
      return `La quantité livrée de « ${problem.sku} » doit être un entier positif ou nul.`;
    case "beyond_order":
      return `Le livré de « ${problem.sku} » dépasse ce que la commande ${reference} porte (${String(problem.ordered)}) : un article en plus se corrige par un complément, pas ici.`;
  }
}

/** La saisie du livré ne tient pas : rien n'est calculé. */
export class DeliveredInputInvalidError extends DomainError {
  constructor(reference: string, problem: DeliveredInputProblem) {
    super(`delivery_notes.correction.${problem.kind}`, inputMessage(reference, problem));
  }
}

/** Une correction déjà remplacée ne se remplace pas une seconde fois. */
export class DeliveredCorrectionAlreadyReplacedError extends BusinessError {
  constructor(orderId: string) {
    super(
      "delivery_notes.correction.already_replaced",
      `La correction du livré de la commande ${orderId} a déjà été remplacée : rien n'a été écrit. Rechargez la commande, puis réessayez.`,
    );
  }
}
