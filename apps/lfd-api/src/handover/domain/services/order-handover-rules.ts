import type { HandoverSubject } from "../../channels/commerce/handover-subject.reader.js";
import {
  AWAITING_SHORTFALL_DECISION_REASON,
  handoverBlocker,
  type HandoverCandidate,
  type HandoverVia,
} from "./handover.js";
import { shipmentPrepared } from "./handover-shipments.js";

/**
 * **Les règles pures de `OrderHandover`** — ce que l'attestation lit d'un
 * envoi, et les refus propres au retrait enregistré après coup au comptoir.
 * Sans port ni état : l'agrégat les applique.
 */

/** Ce que la règle lit d'une commande et que le commerce ne porte pas. */
export interface HandoverStanding {
  /** L'attestation déjà gravée, ou `null`. */
  readonly handedOverAt: Date | null;
  /** Retenue par un contrôle qualité, selon la production. */
  readonly qualityHold: boolean;
}

/** Un retrait enregistré après coup n'a eu qu'une partie : la comptabilité. */
export const AFTER_THE_FACT_VIA: HandoverVia = "manual";

/** Le mode d'une commande livrée : son retrait se rattrape par l'arrêt de sa tournée. */
const DELIVERY: HandoverSubject["fulfillmentMethod"] = "delivery";

/**
 * Une livraison qui a été sur une tournée ne s'enregistre pas au comptoir
 * après coup : son jour est celui de la tournée.
 */
const DELIVERY_AFTER_THE_FACT =
  "Cette commande est en livraison : son retrait se rattrape par l'arrêt de sa tournée, onglet Arrêts ouverts. Le jour de réception doit être celui de la tournée.";

/**
 * Le manque qui attend sa décision, dit à la comptabilité : elle n'enregistre
 * pas une remise dont le contenu n'est pas encore décidé.
 */
const AWAITING_DECISION_AFTER_THE_FACT = `${AWAITING_SHORTFALL_DECISION_REASON} Décidez d'abord le départ incomplet de la commande, puis enregistrez le retrait.`;

/** Ce que la règle du retrait lit d'un envoi : le sujet du commerce, et ce que le retrait sait. */
export function candidateOf(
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

/**
 * Le refus d'un retrait enregistré après coup **au comptoir** (rang 1), ou
 * `null` : l'état d'abord (la règle de tout retrait), puis la livraison qui a
 * été sur une tournée — elle se rattrape par l'arrêt de sa tournée —, puis le
 * manque à décider. Une livraison qui n'a jamais été sur une tournée (aucune
 * tournée faite) n'a pas d'arrêt : elle s'enregistre ici, au jour déclaré.
 *
 * @param everOnRound la commande a eu au moins un arrêt, quel qu'il soit.
 */
export function counterAfterTheFactRefusal(
  subject: HandoverSubject,
  rank: number,
  standing: HandoverStanding,
  everOnRound: boolean,
): string | null {
  const blocker = handoverBlocker(candidateOf(subject, rank, standing));
  if (blocker !== null) {
    return blocker;
  }
  if (subject.fulfillmentMethod === DELIVERY && everOnRound) {
    return DELIVERY_AFTER_THE_FACT;
  }
  return subject.awaitingShortfallDecision ? AWAITING_DECISION_AFTER_THE_FACT : null;
}
