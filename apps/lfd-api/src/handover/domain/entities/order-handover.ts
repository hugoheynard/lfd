import { FIRST_SHIPMENT_RANK, ShipmentRef } from "../../../production/channels/handover/index.js";
import { HandoverRefusedError } from "../errors/handover-errors.js";
import type { HandoverSubject } from "../../channels/commerce/handover-subject.reader.js";
import { counterHandoverBlocker, handoverBlocker, type HandoverVia } from "../services/handover.js";
import { shipmentReference } from "../services/handover-shipments.js";
import {
  AFTER_THE_FACT_VIA,
  candidateOf,
  counterAfterTheFactRefusal,
  type HandoverStanding,
} from "../services/order-handover-rules.js";
import {
  HandoverAfterTheFact,
  type AfterTheFactDeclaration,
  type DeclaredHandover,
} from "../value-objects/handover-after-the-fact.js";

export type { HandoverStanding } from "../services/order-handover-rules.js";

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
   * Une livraison qui a été sur une tournée est refusée : son jour de
   * réception est celui de sa tournée, et seul le rattrapage de l'arrêt le
   * connaît. Une livraison qui n'a jamais eu d'arrêt (aucune tournée faite)
   * s'enregistre ici, au jour déclaré : rien d'autre ne le connaît.
   *
   * L'instant gravé est l'heure déclarée, ou le jour prévu de la commande
   * quand personne ne la connaît (`HandoverAfterTheFact`).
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
    everOnRound: boolean,
  ): OrderHandover {
    const refusal = counterAfterTheFactRefusal(subject, FIRST_SHIPMENT_RANK, standing, everOnRound);
    if (refusal !== null) {
      throw new HandoverRefusedError(refusal);
    }
    return OrderHandover.attestDeclared(
      subject,
      standing,
      HandoverAfterTheFact.declare(
        declaration,
        recordedAt,
        subject.placedAt,
        subject.requestedDeliveryDate,
      ),
      by,
    );
  }

  /**
   * **La remise à la porte constatée après coup**, depuis l'arrêt resté
   * ouvert d'une tournée partie (§ 13.2, R2). La règle est celle de la PORTE
   * ({@link attest}) : une livraison est admise, le manque à décider ne se
   * relit pas. Aucune preuve n'est inventée (`manual`) ; sans heure, la
   * remise est datée du départ de la tournée (`declareAtStop`).
   *
   * @throws {HandoverRefusedError} @throws {AfterTheFactDeclarationError}
   */
  static attestAfterTheFactAtStop(
    subject: HandoverSubject,
    standing: HandoverStanding,
    declaration: AfterTheFactDeclaration,
    by: string,
    recordedAt: Date,
    departedAt: Date,
  ): OrderHandover {
    const blocker = OrderHandover.refusalOf(subject, FIRST_SHIPMENT_RANK, standing);
    if (blocker !== null) {
      throw new HandoverRefusedError(blocker);
    }
    return OrderHandover.attestDeclared(
      subject,
      standing,
      HandoverAfterTheFact.declareAtStop(declaration, recordedAt, subject.placedAt, departedAt),
      by,
    );
  }

  /** Un retrait déclaré après coup : la règle de {@link attest}, puis sa marque. */
  private static attestDeclared(
    subject: HandoverSubject,
    standing: HandoverStanding,
    declared: DeclaredHandover,
    by: string,
  ): OrderHandover {
    const { orderId, rank, reference, handedOverAt, handedOverBy, via } = OrderHandover.attest(
      subject,
      FIRST_SHIPMENT_RANK,
      standing,
      declared.handedOverAt,
      by,
      AFTER_THE_FACT_VIA,
    );
    return new OrderHandover(
      orderId,
      rank,
      reference,
      handedOverAt,
      handedOverBy,
      via,
      declared.afterTheFact,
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
