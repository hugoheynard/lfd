import { euroLabel, percentLabel } from "../../../pricing/domain/errors/gesture-errors.js";
import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Ce qu'un refus de prix nomme : l'article, sa commande, et l'unité de son prix. */
export interface GesturedArticleSaid {
  readonly reference: string;
  readonly article: string;
  /** « l'unité », ou « le kilo » pour un article au poids. */
  readonly per: string;
}

/** Pourquoi un geste ne peut pas être posé au prix de cet article. */
export type NoteGesturePriceProblem =
  /** La commande ne garde pas la trace de ses prix : sa limite est inconnue. */
  | { readonly kind: "price_limit_unknown" }
  /** Le prix de la commande EST la limite : aucun geste ne passe. */
  | { readonly kind: "at_price_limit"; readonly unitMillicents: number }
  | {
      readonly kind: "below_price_limit";
      readonly maxDiscountBp: number;
      readonly minUnitMillicents: number;
    }
  | { readonly kind: "price_not_lower"; readonly unitMillicents: number }
  | { readonly kind: "price_already_zero" };

function priceMessage(said: GesturedArticleSaid, problem: NoteGesturePriceProblem): string {
  const on = `« ${said.article} » (commande ${said.reference})`;
  const priceOf = (millicents: number) => `${euroLabel(millicents)} € HT ${said.per}`;
  switch (problem.kind) {
    case "price_limit_unknown":
      return `La limite de prix de ${on} n'est pas connue : la commande est trop ancienne pour la garder. Aucun geste commercial ne peut y être posé ; voyez avec la comptabilité.`;
    case "at_price_limit":
      return `Le prix de ${on} est déjà à sa limite (${priceOf(problem.unitMillicents)}) : aucun geste commercial n'y est possible. Retirez le geste de cet article.`;
    case "below_price_limit":
      return `La limite de prix permet au plus −${percentLabel(problem.maxDiscountBp)} % sur ${on}, soit ${priceOf(problem.minUnitMillicents)} : réduisez le geste.`;
    case "price_not_lower":
      return `Le geste sur ${on} ne baisse pas le prix de la commande (${priceOf(problem.unitMillicents)}) : choisissez un prix plus bas, ou retirez le geste.`;
    case "price_already_zero":
      return `${on} est déjà à 0 € : il n'y a rien à offrir ni à réduire. Retirez le geste de cet article.`;
  }
}

/** Le prix de cet article n'admet pas ce geste : rien n'est écrit. */
export class NoteGesturePriceRefusedError extends BusinessError {
  constructor(said: GesturedArticleSaid, problem: NoteGesturePriceProblem) {
    super(`delivery_notes.gesture.${problem.kind}`, priceMessage(said, problem));
  }
}

/** Un pourcentage hors bornes, un prix négatif : la saisie ne tient pas. */
export class NoteGestureValueInvalidError extends DomainError {
  constructor(said: GesturedArticleSaid, reason: string) {
    super(
      "delivery_notes.gesture.value_invalid",
      `Le geste commercial sur « ${said.article} » (commande ${said.reference}) ne tient pas : ${reason}.`,
    );
  }
}

/** Pourquoi un complément « geste commercial » ne se ramène pas sur le bon. */
export type MovedGestureOrderRefusal =
  | { readonly kind: "unknown" }
  | { readonly kind: "not_handed_over" }
  | { readonly kind: "engaged" }
  | { readonly kind: "quoted"; readonly quoteNumber: string }
  | { readonly kind: "proposal_pending" }
  | { readonly kind: "corrected" }
  | { readonly kind: "gesture_unreadable" };

function movedMessage(
  reference: string,
  supplement: string,
  refusal: MovedGestureOrderRefusal,
): string {
  const start = `${supplement} ne peut pas être ramenée sur le bon de ${reference} :`;
  switch (refusal.kind) {
    case "unknown":
      return `${start} ce n'est pas un geste commercial de cette commande, ou il y est déjà. Rechargez la page.`;
    case "not_handed_over":
      return `${start} elle n'est pas remise. Signalez ce cas à l'équipe technique.`;
    case "engaged":
      return `${start} elle est déjà facturée, relevée ou prélevée. Le geste reste sur elle.`;
    case "quoted":
      return `${start} elle est dans le devis de période ${refusal.quoteNumber}, qui attend l'engagement du client. Le geste reste sur elle.`;
    case "proposal_pending":
      return `${start} une proposition attend sur elle. Faites-la valider, refuser ou retirer, puis réessayez.`;
    case "corrected":
      return `${start} son livré a été corrigé depuis, le geste n'y est plus tel qu'il a été fait. Voyez avec la comptabilité.`;
    case "gesture_unreadable":
      return `${start} son geste ne se relit pas. Signalez ce cas à l'équipe technique.`;
  }
}

/** Un complément ne se ramène pas : la phrase dit lequel, et pourquoi. */
export class MovedGestureOrderRefusedError extends BusinessError {
  constructor(reference: string, supplement: string, refusal: MovedGestureOrderRefusal) {
    super(
      `delivery_notes.moved_gesture.${refusal.kind}`,
      movedMessage(reference, supplement, refusal),
    );
  }
}
