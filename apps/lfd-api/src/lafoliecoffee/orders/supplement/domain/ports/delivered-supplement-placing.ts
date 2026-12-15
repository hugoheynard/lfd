import type { SubstitutionReadPricing } from "@lfd/contracts";

import type { OrderPricingRequest } from "../../../domain/entities/order-priced-draft.js";
import type { LineGesture } from "../../../domain/services/price-line.js";
import type {
  SupplementDraftInput,
  SupplementOrigin,
} from "../../../domain/entities/order-supplement.js";
import type { SupplementSubstitution } from "../entities/supplement-link.js";
import type { SupplementRequestLine } from "../services/supplement-basis.js";
import type { SupplementOutcome } from "../services/supplement-outcome.js";
import type { DeliveredSupplementPlaced } from "./delivered-supplement.desk.js";
import type { SupplementOriginRecord } from "./supplement-origin.reader.js";

/** Ce que l'écriture du complément lit de son origine : qui, quel instant de prix, quel jour. */
export interface SupplementOriginFacts {
  readonly record: Pick<SupplementOriginRecord, "orderId" | "orderNumber" | "placedAt">;
  readonly handedOverAt: Date;
  /** `AAAA-MM-JJ` : le jour de réception de l'origine, celui du complément. */
  readonly receivedOn: string;
  /** L'instant dont le prix est tiré : l'origine, ou le geste (tarif inconnu ce jour-là). */
  readonly pricedAsOf: Date;
  readonly pricedToday?: boolean;
}

/**
 * **Le panier du complément, chiffré hors de tout verrou** : la porte du prix
 * peut lire le réseau du cache des matériaux, et une lecture datée ne bouge
 * pas. `basis` dit ce sur quoi le prix a été chiffré ; le geste sous verrou
 * le compare, et refuse s'il a bougé.
 */
export interface SupplementQuote {
  readonly originOrderId: string;
  readonly lines: readonly SupplementRequestLine[];
  readonly staffUserId: string;
  readonly pricing: OrderPricingRequest;
  readonly basis: string;
  /** L'instant dont le prix est tiré : l'origine, ou le geste (tarif inconnu ce jour-là). */
  readonly pricedAsOf: Date;
  readonly pricedToday: boolean;
  /** Par SKU, le geste d'un complément « geste » ; vide pour tout autre. */
  readonly gestures: ReadonlyMap<string, LineGesture>;
}

/**
 * **Le complément prêt à composer** : l'origine relue (sous le verrou de
 * l'appelant), ce qu'il en recopie, et le panier chiffré. La composition est
 * pure (`supplementOutcomeOf`) : l'appelant y ajoute son verdict — le plafond
 * d'un remplacement — sans relire personne.
 */
export interface PreparedSupplement extends SupplementOriginFacts {
  readonly origin: SupplementOrigin;
  readonly draft: SupplementDraftInput;
}

/** Ce que l'écriture tient de l'appelant : qui a constaté, la proposition, le motif. */
export interface SupplementPlacingRequest {
  readonly staffUserId: string;
  readonly proposalId: string;
  readonly reasonCode: string;
  readonly reason: string;
  /** `gesture` : le complément des gestes commerciaux d'une revue, son lien est un `gesture`. */
  readonly kind?: "gesture" | undefined;
  /**
   * Un remplacement : ce qu'il remplace, la remise de plafond du complément
   * (HT), le prix choisi. Absent : le complément ne porte que des articles en
   * plus (une revue du bon remis qui ne remplace rien), son lien est un
   * `supplement`.
   */
  readonly substitution?:
    | (SupplementSubstitution & {
        readonly ceilingCents: number;
        readonly pricing: SubstitutionReadPricing;
      })
    | undefined;
}

/**
 * **Les deux moitiés du complément, sous le verrou de l'appelant**
 * (`le-pointage-et-les-rattrapages.md`, partie 7) — le port que les
 * commandes PUBLIENT pour le remplacement d'un article, qui vit dans les bons
 * de livraison et écrit, dans UNE unité de travail et sous UNE intention, la
 * correction du bon d'origine et le complément. On n'imbrique pas deux
 * `runSealed` : le remplacement scelle, et appelle ces moitiés-ci.
 *
 * Les règles sont celles du complément (`DeliveredSupplementJudge`), et
 * l'écriture la sienne (`DeliveredSupplementWriting`) : aucune n'est recopiée.
 */
export abstract class DeliveredSupplementPlacing {
  /**
   * Hors verrou : l'origine jugée, puis le panier chiffré au jour de sa
   * passation. `gestures` non vide : le complément « geste » d'une revue,
   * au palier de ce qui est remis, chaque ligne réduite par son geste.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {DeliveredSupplementRefusedError} l'origine ne reçoit pas de complément,
   *   prix public, article sans trace de prix.
   * @throws les refus de la porte du prix sur la saisie.
   */
  abstract quote(
    originOrderId: string,
    lines: readonly SupplementRequestLine[],
    staffUserId: string,
    gestures?: ReadonlyMap<string, LineGesture>,
  ): Promise<SupplementQuote>;

  /**
   * L'origine relue et rejugée — sous le verrou de la ligne `orders` de
   * l'origine que l'appelant tient, dans son unité —, la base du chiffrage
   * comparée, le taux de TVA d'un article déjà sur l'origine vérifié.
   *
   * @throws {DeliveredSupplementRefusedError} @throws {DeliveredSupplementSeenChangedError}
   */
  abstract prepareLocked(quote: SupplementQuote): Promise<PreparedSupplement>;

  /**
   * Écrit le complément composé — commande, lien, remise, bon né remis,
   * solde, fait —, dans l'unité de l'appelant. Ne scelle rien.
   */
  abstract placeLocked(
    prepared: PreparedSupplement,
    outcome: SupplementOutcome,
    request: SupplementPlacingRequest,
  ): Promise<DeliveredSupplementPlaced>;
}
