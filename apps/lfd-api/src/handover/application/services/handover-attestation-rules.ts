import type { HandoverSubject } from "../../channels/commerce/handover-subject.reader.js";
import { OrderHandedOverEvent } from "../../channels/commerce/order-handed-over.event.js";
import { OrderHandover, type HandoverStanding } from "../../domain/entities/order-handover.js";
import type { DurableFact } from "../../../platform/outbox/durable-event.js";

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
