import { BusinessError, TechnicalError } from "../../../../../platform/shared/errors/app-error.js";

/** La phrase de sortie d'un cas qu'aucun geste ne corrige encore (§ 34). */
const NO_GESTURE = "Aucun geste ne corrige ce cas aujourd'hui : voyez avec la comptabilité.";

/**
 * Pourquoi un complément constaté après coup est refusé
 * (`le-pointage-et-les-rattrapages.md`, « Les refus », révisé par le
 * § 36). Chaque cas a sa phrase, qui nomme le cas réel et le geste de sortie.
 */
export type DeliveredSupplementRefusal =
  | { readonly kind: "is_supplement" }
  | { readonly kind: "not_handed_over" }
  | { readonly kind: "remainder" }
  | { readonly kind: "no_handed_over_note" }
  | { readonly kind: "regime_refused"; readonly regime: string }
  | { readonly kind: "no_payer" }
  | { readonly kind: "no_sales_terms" }
  | { readonly kind: "unsettled" }
  | { readonly kind: "settled_elsewhere" }
  | { readonly kind: "quoted"; readonly quoteNumber: string }
  | { readonly kind: "engaged" }
  | { readonly kind: "public_price"; readonly day: string }
  | { readonly kind: "unknown_price"; readonly product: string; readonly day: string }
  | {
      readonly kind: "gesture_no_price_on_order_day";
      readonly product: string;
      readonly day: string;
    }
  | {
      readonly kind: "vat_rate_changed";
      readonly product: string;
      readonly originRate: number;
      readonly currentRate: number;
    };

/** La phrase d'un refus, pour la commande d'origine `reference`. */
function refusalMessage(reference: string, refusal: DeliveredSupplementRefusal): string {
  switch (refusal.kind) {
    case "is_supplement":
      return `La commande ${reference} est elle-même un complément constaté après coup. Hors v1 : complétez la commande d'origine.`;
    case "not_handed_over":
      return `La commande ${reference} n'a pas été remise : enregistrez d'abord son retrait ou constatez son arrêt (Rattrapages).`;
    case "remainder":
      return `La commande ${reference} est partie en plusieurs envois (un reliquat) : un complément n'irait pas sûrement sur la même facture. ${NO_GESTURE}`;
    case "no_handed_over_note":
      return `La commande ${reference} n'a pas de bon de livraison remis. ${NO_GESTURE}`;
    case "regime_refused":
      return `La commande ${reference} est ${refusal.regime} : seule une commande au compte, offerte ou interne reçoit un complément. ${NO_GESTURE}`;
    case "no_payer":
      return `La commande ${reference} a été passée avant que son payeur ne soit figé : le complément ne saurait pas qui paie. ${NO_GESTURE}`;
    case "no_sales_terms":
      return `La commande ${reference} a été passée avant que ses CGV ne soient figées : le complément ne saurait pas sous lesquelles il est vendu. ${NO_GESTURE}`;
    default:
      return moneyRefusalMessage(reference, refusal);
  }
}

/** Les refus du solde, de la facture et du prix. */
function moneyRefusalMessage(
  reference: string,
  refusal: Exclude<
    DeliveredSupplementRefusal,
    {
      readonly kind:
        | "is_supplement"
        | "not_handed_over"
        | "remainder"
        | "no_handed_over_note"
        | "regime_refused"
        | "no_payer"
        | "no_sales_terms";
    }
  >,
): string {
  switch (refusal.kind) {
    case "unsettled":
      return `Le solde de la commande d'origine ${reference} n'est pas posé : lancez la réconciliation des bons, puis recommencez.`;
    case "settled_elsewhere":
      return `Le solde de la commande ${reference} n'est pas daté de son jour de réception : le complément ne partirait pas sûrement sur la même facture. ${NO_GESTURE}`;
    case "quoted":
      return `La commande ${reference} est rangée dans le devis de période ${refusal.quoteNumber}, qui attend la réponse du client : faites-le accepter ou refuser d'abord, puis recommencez.`;
    case "engaged":
      return (
        `La commande ${reference} est déjà facturée, relevée ou prélevée : un complément partirait seul sur une autre facture, ` +
        "et la facture partie ne se touche pas. La sortie est l'avoir ou la contestation, après coup — " +
        "l'avoir de l'équipe n'existe pas encore : voyez avec la comptabilité. Rien n'a été fait."
      );
    case "public_price":
      return `Le prix de ce client au ${refusal.day} ne peut pas être reconstitué : l'historique ne garde que le prix professionnel. Voyez avec la comptabilité.`;
    case "unknown_price":
      return (
        `${refusal.product} n'a de tarif ni au ${refusal.day}, jour de la commande d'origine, ni aujourd'hui : ` +
        "donnez-lui un prix dans la tarification, puis recommencez."
      );
    case "gesture_no_price_on_order_day":
      return (
        `${refusal.product} n'avait pas de tarif au ${refusal.day}, jour de la commande ${reference} : ` +
        "un geste commercial ne se chiffre pas sur un prix deviné. Retirez le geste, ou corrigez le livré à la place."
      );
    case "vat_rate_changed":
      return (
        `Le taux de TVA de ${refusal.product} n'est plus celui de la commande ${reference} ` +
        `(${String(refusal.originRate)} % alors, ${String(refusal.currentRate)} % aujourd'hui) : ` +
        "un complément ne met pas un même article à deux taux sur une facture. Voyez avec la comptabilité."
      );
  }
}

/** Un complément refusé : rien n'a été écrit. Le code dit le cas (`orders.supplement.<cas>`). */
export class DeliveredSupplementRefusedError extends BusinessError {
  constructor(
    readonly reference: string,
    readonly refusal: DeliveredSupplementRefusal,
  ) {
    super(`orders.supplement.${refusal.kind}`, refusalMessage(reference, refusal));
  }
}

/**
 * Le complément n'est plus celui que l'auteur a vu : une fenêtre de
 * mercuriale corrigée depuis, ou une origine qui a changé (§ 36, mineurs).
 */
export class DeliveredSupplementSeenChangedError extends BusinessError {
  constructor(reference: string) {
    super(
      "orders.supplement.seen_changed",
      `Le prix ou la commande d'origine ${reference} ont changé depuis la proposition : rien n'a été écrit. Proposez de nouveau.`,
    );
  }
}

/** La remise du complément n'a rien écrit : la commande venait d'être placée sous le même verrou. */
export class SupplementHandoverNotWrittenError extends TechnicalError {
  constructor(reference: string) {
    super(
      "orders.supplement.handover_not_written",
      `Le complément ${reference} n'a pas pu être marqué remis : rien n'a été écrit. Signalez ce cas à l'équipe technique avec ce numéro.`,
    );
  }
}
