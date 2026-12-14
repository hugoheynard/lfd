import type { SupplementLine } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type { DeliveredCorrectionLine } from "../services/delivered-correction-outcome.js";
import type { DeliveredReviewFigures } from "../services/delivered-review-figures.js";
import type { DeliveredReviewSaid } from "../services/delivered-review-lines.js";
import type { DeliveredReviewSeen } from "../services/delivered-review-outcome.js";
import type { WithoutMoneyValueChange } from "../services/without-money-value.js";

/** L'aperçu : ce que la revue ferait du bon et du complément, ou le refus qu'elle dirait. */
export type DeliveredReviewPreview =
  | {
      readonly kind: "possible";
      readonly seen: DeliveredReviewSeen;
      readonly noteNumber: string;
      /** Le bon remis ligne à ligne ; vide quand le bon ne change pas. */
      readonly correctionLines: readonly DeliveredCorrectionLine[];
      /** `AAAA-MM-JJ` : le jour de réception de la commande, celui du complément ; `null` s'il n'est pas lu. */
      readonly receivedOn: string | null;
      /** L'instant du prix du complément ; `null` sans complément. */
      readonly pricedAsOf: Date | null;
      readonly pricedToday: boolean;
      readonly supplementLines: readonly SupplementLine[];
      /** Les remises du complément, plafond compris, HT. */
      readonly discountCents: number;
      readonly totalBeforeCents: number;
      readonly totalAfterCents: number;
      /** Une commande offerte ou interne dont le bon change ; `null` sinon. */
      readonly withoutMoney: WithoutMoneyValueChange | null;
      /**
       * Les chiffres HT : avant, après, l'écart, et ce que chaque ligne y fait ;
       * `null` : un bon sans en-tête, que la facture ne lit pas.
       */
      readonly figures: DeliveredReviewFigures | null;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * L'intention qui scelle le geste (`OncePerIntent.runSealed`) : la validation
 * à deux passe `proposal:<id>` comme acteur ET comme clé.
 */
export interface DeliveredReviewIntent {
  readonly actorId: string;
  readonly key: string;
}

/** Ce que l'appelant demande — `seen` tiré de l'aperçu qu'il a montré. */
export interface DeliveredReviewDeskRequest {
  readonly orderId: string;
  readonly review: DeliveredReviewSaid;
  /** Le code du motif commun, dans la liste du geste. */
  readonly reasonCode: string;
  /** Le motif commun en toutes lettres : la correction et le lien l'écrivent. */
  readonly reason: string;
  /** La fiche staff de qui a CONSTATÉ — l'auteur de la proposition. */
  readonly staffUserId: string;
  readonly proposalId: string;
  readonly seen: DeliveredReviewSeen;
  readonly intent: DeliveredReviewIntent;
}

/** Ce que la revue a écrit : le complément, s'il y en a un. */
export interface DeliveredReviewClosed {
  readonly supplementOrderId: string | null;
  readonly supplementOrderNumber: string | null;
}

/**
 * **Le guichet de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`,
 * § 2.7) — le port que les bons de livraison PUBLIENT pour la validation à
 * deux de la comptabilité, à côté de ceux du livré corrigé et du
 * remplacement, qu'il n'élargit pas : il en compose les écritures.
 *
 * En UNE unité de travail, scellée UNE fois : le bon remis prend UNE nouvelle
 * version (le livré corrigé et les remplacés retirés ensemble), puis UN
 * complément porte les remplaçants et les articles en plus. D'abord la
 * correction du livré, puis les remplacements mesurés sur le bon déjà
 * corrigé ; aucun état intermédiaire n'est écrit. Au compte (ou offerte, ou
 * interne), avant tout engagement ; aucun appel réseau, aucun e-mail.
 */
export abstract class DeliveredReviewDesk {
  /**
   * Ce que la revue ferait, sans verrou ni écriture. Une indication, pas une
   * promesse : le geste relit tout sous verrou.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {DeliveredReviewInputInvalidError} la saisie se contredit.
   * @throws les refus de la porte du prix sur la saisie d'un article.
   */
  abstract preview(orderId: string, review: DeliveredReviewSaid): Promise<DeliveredReviewPreview>;

  /**
   * Revoit le bon, ou refuse sans rien écrire. Scellé par l'intention : un
   * rejeu rend le même complément sans le refaire.
   *
   * @throws {DeliveredReviewSeenChangedError} ce que l'auteur a vu n'est plus vrai.
   * @throws {OriginalPriceLockedError} et les refus de la correction, du
   *   remplacement et du complément.
   */
  abstract close(request: DeliveredReviewDeskRequest): Promise<DeliveredReviewClosed>;
}
