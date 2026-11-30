import type { HandoverSubject } from "../../channels/commerce/handover-subject.reader.js";
import { OrderHandedOverEvent } from "../../channels/commerce/order-handed-over.event.js";
import { OrderHandover, type HandoverStanding } from "../../domain/entities/order-handover.js";
import { HandoverRefusedError } from "../../domain/errors/handover-errors.js";
import type { HandoverVia } from "../../domain/services/handover.js";
import type { AfterTheFactDeclaration } from "../../domain/value-objects/handover-after-the-fact.js";
import type { DurableFact } from "../../../platform/outbox/durable-event.js";
import {
  FIRST_SHIPMENT_RANK,
  type ShipmentRef,
} from "../../../production/channels/handover/index.js";

/**
 * Les règles et le fait de `HandoverAttestation`, à part du service qui les
 * applique sous le verrou de la commande.
 *
 * La règle qui construit l'attestation : `OrderHandover.attestAtCounter` pour
 * le scan et la saisie au comptoir, `OrderHandover.attest` pour le départ
 * incomplet et la remise à la porte, qui ne lisent pas le manque.
 */
export type AttestingRule = (...args: Parameters<typeof OrderHandover.attest>) => OrderHandover;

/** L'attestation que la règle accepte, construite sous le verrou, sur l'état relu. */
export type BuildAttestation = (
  subject: HandoverSubject,
  rank: number,
  standing: HandoverStanding,
) => OrderHandover;

export const AT_COUNTER: AttestingRule = (...args) => OrderHandover.attestAtCounter(...args);
export const ANYWHERE: AttestingRule = (...args) => OrderHandover.attest(...args);

/**
 * La règle d'un geste fait maintenant, par cet auteur, par cette voie.
 * `now` est lu à la construction, sous le verrou.
 */
export function ruleAt(
  rule: AttestingRule,
  now: () => Date,
  by: string,
  via: HandoverVia,
): BuildAttestation {
  return (subject, rank, standing) => rule(subject, rank, standing, now(), by, via);
}

/** Le retrait enregistré après coup au comptoir (`OrderHandover.attestAfterTheFact`). */
export function afterTheFactAtCounter(
  declaration: AfterTheFactDeclaration,
  by: string,
  now: () => Date,
  everOnRound: boolean,
): BuildAttestation {
  return (subject, _rank, standing) =>
    OrderHandover.attestAfterTheFact(subject, standing, declaration, by, now(), everOnRound);
}

/** La remise constatée après coup à l'arrêt (`OrderHandover.attestAfterTheFactAtStop`). */
export function afterTheFactAtStop(
  declaration: AfterTheFactDeclaration,
  by: string,
  now: () => Date,
  departedAt: Date,
): BuildAttestation {
  return (subject, _rank, standing) =>
    OrderHandover.attestAfterTheFactAtStop(subject, standing, declaration, by, now(), departedAt);
}

/**
 * Perdu la course : un autre poste a scanné, ou saisi, entre la lecture et
 * l'écriture. L'attestation de l'autre est la seule vraie.
 */
export function lostRaceRefusal(shipment: ShipmentRef): HandoverRefusedError {
  return new HandoverRefusedError(
    shipment.rank === FIRST_SHIPMENT_RANK
      ? "Cette commande vient d'être retirée à un autre poste."
      : "Le reste de cette commande vient d'être retiré à un autre poste.",
  );
}

/** La commande a été annulée pendant que le comptoir la tenait à l'écran. */
export const CANCELLED_JUST_NOW =
  "Cette commande vient d'être annulée : ne la donnez pas. Rechargez la file du comptoir.";

/** Le fait d'une attestation — son heure et son auteur, jamais ceux d'un rescan. */
export function factOf(handover: OrderHandover, reannouncedAt: Date | null): DurableFact {
  return new OrderHandedOverEvent(
    handover.orderId,
    // Le rang de SA ligne (L3d) — jamais un rang supposé.
    handover.rank,
    handover.reference,
    handover.handedOverAt,
    handover.handedOverBy,
    handover.via,
    reannouncedAt,
  ).durableFact();
}
