import { FIRST_SHIPMENT_RANK, ShipmentRef } from "../../../production/channels/handover/index.js";
import { HandoverRefusedError } from "../errors/handover-errors.js";
import type { HandoverSubject } from "../../channels/commerce/handover-subject.reader.js";
import {
  counterHandoverBlocker,
  handoverBlocker,
  AWAITING_SHORTFALL_DECISION_REASON,
  type HandoverCandidate,
  type HandoverVia,
} from "../services/handover.js";
import { shipmentPrepared, shipmentReference } from "../services/handover-shipments.js";
import {
  HandoverAfterTheFact,
  type AfterTheFactDeclaration,
} from "../value-objects/handover-after-the-fact.js";

/** Ce que la règle lit d'une commande et que le commerce ne porte pas. */
export interface HandoverStanding {
  /** L'attestation déjà gravée, ou `null`. */
  readonly handedOverAt: Date | null;
  /** Retenue par un contrôle qualité, selon la production. */
  readonly qualityHold: boolean;
}

/**
 * **L'attestation de retrait** — le fait que le fournil grave, et son gardien.
 *
 * ## Pourquoi un agrégat, alors que c'est une ligne à cinq colonnes
 *
 * Parce qu'une règle peut refuser cette écriture : la commande est annulée, elle
 * n'est pas passée, elle a déjà été retirée, elle est retenue au contrôle. Le critère de tri du dossier est
 * exactement celui-là — « existe-t-il une règle qui peut refuser cette
 * écriture ? » —, et il dit agrégat.
 *
 * L'alternative aurait été un `repo.attest(orderId, at, by, via)` prenant des
 * primitives, avec les trois refus dans le handler. Ils y seraient invisibles au
 * prochain handler qui touche le même fait — et il y en a déjà **deux**, le scan
 * et la saisie.
 *
 * ## Ce que la factory garantit, et ce que la base garantit
 *
 * Elle refuse un état qui interdit le geste, et une identité vide — « une preuve
 * sans auteur n'est pas une preuve ». Elle ne peut pas garantir l'unicité : deux
 * postes qui scannent au même instant construisent chacun leur attestation, et
 * seule la base peut trancher. C'est son travail, et elle l'a par contrainte
 * plutôt que par condition — cf. `order_handover`.
 */
export class OrderHandover {
  private constructor(
    readonly orderId: string,
    /**
     * Le rang de l'envoi retiré — 1 = la commande ; la colonne garde le rang
     * des retraits passés.
     */
    readonly rank: number,
    readonly reference: string,
    readonly handedOverAt: Date,
    readonly handedOverBy: string,
    readonly via: HandoverVia,
    /** La marque d'un retrait enregistré après coup ; `null` = gravé à l'instant du geste. */
    readonly afterTheFact: HandoverAfterTheFact | null,
  ) {}

  /**
   * Atteste le retrait de l'envoi `(commande, rang)`, ou **refuse en nommant
   * l'empêchement**.
   *
   * Par envoi depuis le lot L4b (plan E7 reliquat) : `standing.handedOverAt`
   * est celui de CET envoi, donc « déjà retiré » se juge envoi par envoi, et
   * la référence gravée porte `-<rang>` au-delà du rang 1 — le rang 1 garde le
   * numéro de commande, à l'identique.
   *
   * `standing` porte ce que le sujet ne sait pas : `handedOverAt` vient de la
   * table du retrait — le commerce n'est plus l'autorité sur ce fait, et le lui
   * demander rouvrirait la porte aux deux vérités —, `qualityHold` de la
   * production (`le-controle-qualite.md`, D4). Les deux passent par la même
   * règle, dans l'ordre qu'elle fixe.
   *
   * @throws {HandoverRefusedError} l'état interdit le retrait, ou l'auteur manque.
   */
  static attest(
    subject: HandoverSubject,
    rank: number,
    standing: HandoverStanding,
    at: Date,
    by: string,
    via: HandoverVia,
  ): OrderHandover {
    // Refuse un rang hors forme avant toute règle : un envoi de rang 0 n'existe pas.
    const shipment = ShipmentRef.of(subject.orderId, rank);
    const blocker = OrderHandover.refusalOf(subject, shipment.rank, standing);
    if (blocker !== null) {
      throw new HandoverRefusedError(blocker);
    }
    if (by === "") {
      // Le contrôleur refuse déjà une session sans sujet. On le refuse ici
      // aussi : le jour où un second appelant existera, il ne pourra pas graver
      // une attestation anonyme en ayant simplement oublié cette garde-là.
      throw new HandoverRefusedError("Un retrait sans auteur n'est pas une attestation.");
    }
    return new OrderHandover(
      shipment.orderId,
      shipment.rank,
      shipmentReference(subject.orderNumber, shipment.rank),
      at,
      by,
      via,
      null,
    );
  }

  /**
   * **Le retrait enregistré après coup** par la comptabilité — la commande
   * (rang 1) est partie sans que personne l'enregistre. La règle est celle du
   * comptoir, avec sa propre phrase pour le manque : la comptabilité ne remet
   * pas, elle constate, et le départ incomplet se décide d'abord. Saisi par
   * une seule partie, donc `manual`.
   *
   * Une livraison est refusée : son jour de réception est celui de sa
   * tournée, et seul le rattrapage de l'arrêt le connaît. Enregistrée ici,
   * elle prendrait le jour de l'heure déclarée.
   *
   * L'instant gravé est l'heure déclarée, ou celui de l'enregistrement quand
   * personne ne la connaît (`HandoverAfterTheFact`).
   *
   * @throws {HandoverRefusedError} l'état interdit le retrait, ou l'auteur manque.
   * @throws {AfterTheFactDeclarationError} l'heure ou le motif sont hors bornes.
   */
  static attestAfterTheFact(
    subject: HandoverSubject,
    standing: HandoverStanding,
    declaration: AfterTheFactDeclaration,
    by: string,
    recordedAt: Date,
  ): OrderHandover {
    const blocker = OrderHandover.refusalOf(subject, FIRST_SHIPMENT_RANK, standing);
    if (blocker !== null) {
      throw new HandoverRefusedError(blocker);
    }
    if (subject.fulfillmentMethod === DELIVERY) {
      throw new HandoverRefusedError(DELIVERY_AFTER_THE_FACT);
    }
    if (subject.awaitingShortfallDecision) {
      throw new HandoverRefusedError(AWAITING_DECISION_AFTER_THE_FACT);
    }
    const { handedOverAt, afterTheFact } = HandoverAfterTheFact.declare(
      declaration,
      recordedAt,
      subject.placedAt,
    );
    const attested = OrderHandover.attest(
      subject,
      FIRST_SHIPMENT_RANK,
      standing,
      handedOverAt,
      by,
      AFTER_THE_FACT_VIA,
    );
    return new OrderHandover(
      attested.orderId,
      attested.rank,
      attested.reference,
      attested.handedOverAt,
      attested.handedOverBy,
      attested.via,
      afterTheFact,
    );
  }

  /**
   * **La règle de {@link attest}, sans attester** — la phrase du refus, ou
   * `null` : l'aperçu du départ incomplet au comptoir la dit AVANT le geste
   * (lot C1b, Hugo, 2026-11-03). Une seule règle, deux lecteurs.
   */
  static refusalOf(
    subject: HandoverSubject,
    rank: number,
    standing: HandoverStanding,
  ): string | null {
    return handoverBlocker(candidateOf(subject, rank, standing));
  }

  /**
   * **La remise normale au comptoir** — le scan et la saisie : {@link attest},
   * précédé de la règle du comptoir (un manque qui attend la décision du
   * superviseur refuse, `counterHandoverBlocker`). Le départ incomplet et la
   * remise à la porte passent par {@link attest} seul.
   *
   * @throws {HandoverRefusedError} l'état interdit le retrait, ou l'auteur manque.
   */
  static attestAtCounter(
    subject: HandoverSubject,
    rank: number,
    standing: HandoverStanding,
    at: Date,
    by: string,
    via: HandoverVia,
  ): OrderHandover {
    const blocker = OrderHandover.counterRefusalOf(
      subject,
      ShipmentRef.of(subject.orderId, rank).rank,
      standing,
    );
    if (blocker !== null) {
      throw new HandoverRefusedError(blocker);
    }
    return OrderHandover.attest(subject, rank, standing, at, by, via);
  }

  /** La règle de {@link attestAtCounter}, sans attester — la vue du comptoir la dit avant le geste. */
  static counterRefusalOf(
    subject: HandoverSubject,
    rank: number,
    standing: HandoverStanding,
  ): string | null {
    return counterHandoverBlocker({
      ...candidateOf(subject, rank, standing),
      awaitingShortfallDecision: subject.awaitingShortfallDecision,
    });
  }

  /**
   * Réhydrate une attestation **déjà gravée**, sans repasser par la règle.
   *
   * Elle ne la repasse pas volontairement : la règle dit ce qu'on a le droit de
   * FAIRE, pas ce qui a eu lieu. Une commande annulée après son retrait ne doit
   * pas rendre illisible l'attestation qui prouve qu'elle est partie — c'est
   * précisément le jour où on va la relire.
   */
  static rehydrate(
    orderId: string,
    reference: string,
    handedOverAt: Date,
    handedOverBy: string,
    via: HandoverVia,
    rank: number = FIRST_SHIPMENT_RANK,
    afterTheFact: HandoverAfterTheFact | null = null,
  ): OrderHandover {
    return new OrderHandover(
      orderId,
      rank,
      reference,
      handedOverAt,
      handedOverBy,
      via,
      afterTheFact,
    );
  }

  /** L'envoi retiré. */
  get shipment(): ShipmentRef {
    return ShipmentRef.of(this.orderId, this.rank);
  }
}

/** Le mode d'une commande livrée : son retrait se rattrape par l'arrêt de sa tournée. */
const DELIVERY: HandoverSubject["fulfillmentMethod"] = "delivery";

/** Une livraison ne s'enregistre pas au comptoir après coup : son jour est celui de la tournée. */
const DELIVERY_AFTER_THE_FACT =
  "Cette commande est en livraison : son retrait se rattrape par l'arrêt de sa tournée, onglet Arrêts ouverts. Le jour de réception doit être celui de la tournée.";

/** Un retrait enregistré après coup n'a eu qu'une partie : la comptabilité. */
const AFTER_THE_FACT_VIA: HandoverVia = "manual";

/**
 * Le manque qui attend sa décision, dit à la comptabilité : elle n'enregistre
 * pas une remise dont le contenu n'est pas encore décidé.
 */
const AWAITING_DECISION_AFTER_THE_FACT = `${AWAITING_SHORTFALL_DECISION_REASON} Décidez d'abord le départ incomplet de la commande, puis enregistrez le retrait.`;

/** Ce que la règle du retrait lit d'un envoi : le sujet du commerce, et ce que le retrait sait. */
function candidateOf(
  subject: HandoverSubject,
  rank: number,
  standing: HandoverStanding,
): HandoverCandidate {
  return {
    status: subject.status,
    rank,
    handedOverAt: standing.handedOverAt,
    // Le rang 1 se tend toujours ; un rang > 1 n'a plus rien à tendre.
    prepared: shipmentPrepared(rank),
    qualityHold: standing.qualityHold,
    settled: subject.settled,
  };
}
