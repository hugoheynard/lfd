import type { PromotionBuyerKind } from "../../../../promotions/domain/promotion-targeting.js";
import type { ReplayableOrder } from "../../../domain/services/basket-discount-replay.js";
import type { ExternalOrderNumber } from "../../../domain/value-objects/external-order-number.js";
import type { OrderGiftLine } from "../../../domain/value-objects/gift-line.js";
import type { OrderLineSnapshot } from "../../../domain/value-objects/order-line.js";
import type { SettlementVenue } from "../../../domain/value-objects/settlement-venue.js";

/**
 * **Ce que la commande d'origine porte pour rejouer son prix** (`documentation/commandes/reliquat/reliquat.md`, § 6.3) : ses
 * lignes figées et ses remises actives, colonnes `discount_*` comprises. Les
 * lignes ne bougent plus après la décision du départ : la révision est
 * refusée dès qu'une décision existe.
 */
export interface BackorderOriginReplay {
  /** Le numéro de la commande d'origine : le libellé du fait au journal. */
  readonly originOrderNumber: string;
  /** Où l'origine se règle hors de chez nous ; `null` : chez nous. Il borne le règlement du reliquat. */
  readonly settlementVenue: SettlementVenue | null;
  readonly lines: readonly OrderLineSnapshot[];
  /** Le cadeau rangé à part ; absent : aucun, ou une ligne marquée de `lines`. */
  readonly gift?: OrderGiftLine;
  readonly replayable: ReplayableOrder;
  /**
   * La référence de commande du client, `null` sans référence : la commande
   * née du reliquat la reprend telle quelle (§ 2).
   */
  readonly externalOrderNumber: ExternalOrderNumber | null;
  /**
   * La commande dont la facture à part porte l'origine : la commande née du
   * reliquat reprend la même marque. Absente : la facture habituelle.
   */
  readonly separateInvoiceOrderId?: string;
  /**
   * Le public des promotions de l'origine (`promotionBuyerKindOf`) : le
   * reliquat le prolonge, jamais le réglage du jour (§ 7, S3 du plan des
   * fiches du comptoir).
   */
  readonly promotionBuyerKind: PromotionBuyerKind;
}

/**
 * Port de **lecture** du prix d'origine d'un reliquat, que la transformation
 * et son estimation lisent. Séparé de `BackorderOriginReader` (la naissance,
 * sous le verrou de la décision) : aucun des deux consommateurs n'appelle
 * l'autre question.
 */
export abstract class BackorderReplayReader {
  /** `null` : commande d'origine inconnue. Sans verrou. */
  abstract replayOf(originOrderId: string): Promise<BackorderOriginReplay | null>;
}
