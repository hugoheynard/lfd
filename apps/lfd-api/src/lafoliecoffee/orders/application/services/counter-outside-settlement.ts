import type { CounterParticularSettlement } from "@lfd/backoffice-contracts";

import type { ThirdPartyAppChoices } from "../../../third-party-apps/index.js";
import {
  ThirdPartyAppListedError,
  ThirdPartyAppNotProposedError,
} from "../../domain/errors/third-party-settlement-errors.js";
import {
  SHOP_TILL_SETTLEMENT,
  type OutsideSettlement,
} from "../../domain/value-objects/outside-settlement.js";
import { ThirdPartySettlement } from "../../domain/value-objects/third-party-settlement.js";

type ThirdPartyEntry = Extract<CounterParticularSettlement, { venue: "third_party_app" }>;

/**
 * **Le règlement de la saisie du comptoir**, lu sur la forme du contrat
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2) : un champ absent vaut la
 * caisse de la boutique au retrait — l'écran qui ne connaît pas encore les
 * modes l'envoie ainsi.
 *
 * Une application tierce est soit **choisie dans la liste** (`appId`) — son
 * nom du moment est copié sur la commande, le nom envoyé est ignoré —, soit
 * **« Autre »**, un nom libre refusé s'il est celui d'une application
 * proposée : le rapport par application lirait sinon la même sur deux
 * lignes. Le value object juge ensuite nom et référence.
 *
 * `billed_outside` ne rend que son lieu : le bon de l'événement se juge et se rattache
 * à part (`event-supply-binding.ts`).
 *
 * @throws {ThirdPartyAppNotProposedError} l'application choisie est archivée ou inconnue.
 * @throws {ThirdPartyAppListedError} le nom d'« Autre » est dans la liste.
 * @throws {InvalidThirdPartyAppNameError} @throws {InvalidThirdPartyOrderReferenceError}
 */
export async function counterOutsideSettlementOf(
  settlement: CounterParticularSettlement | undefined,
  apps: ThirdPartyAppChoices,
): Promise<OutsideSettlement> {
  if (settlement === undefined) {
    return SHOP_TILL_SETTLEMENT;
  }
  switch (settlement.venue) {
    case "shop_till":
    case "shop_till_prepaid":
    case "billed_outside":
      return { venue: settlement.venue };
    case "third_party_app":
      return { venue: settlement.venue, app: await thirdPartySettlementOf(settlement, apps) };
  }
}

async function thirdPartySettlementOf(
  entry: ThirdPartyEntry,
  apps: ThirdPartyAppChoices,
): Promise<ThirdPartySettlement> {
  const orderReference = entry.orderReference ?? null;
  if (entry.appId !== undefined) {
    const chosen = await apps.proposed(entry.appId);
    if (chosen === null) {
      throw new ThirdPartyAppNotProposedError(entry.appId);
    }
    return ThirdPartySettlement.of({ appId: chosen.id, appName: chosen.name, orderReference });
  }
  // Jugé d'abord par le value object : un nom vide se refuse comme tel, sans lecture.
  const other = ThirdPartySettlement.of({
    appId: null,
    appName: entry.appName ?? "",
    orderReference,
  });
  const listed = await apps.proposedNamed(other.appName);
  if (listed !== null) {
    throw new ThirdPartyAppListedError(listed.name);
  }
  return other;
}
