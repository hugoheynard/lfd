import type { DeliveryAddressPayload, DeliverySpecs } from "@lfd/contracts";

import { ExactDeliveryTimeReservedError } from "../errors/exact-delivery-time-errors.js";
import { withSlotList } from "../services/delivery-slot-list.js";
import { deliveryStopMinutesOf } from "../value-objects/delivery-stop-minutes.js";

/**
 * Les lignes postales d'une adresse. La **forme** est déjà garantie à la
 * frontière par `postalFieldsSchema` (ligne1, code postal, ville et pays non
 * vides) : l'agrégat ne la revalide pas, il ne porte que les règles que Zod ne
 * peut pas voir — celles qui parlent du carnet, pas d'une ligne isolée.
 */
export interface PostalLines {
  readonly label: string;
  readonly ligne1: string;
  readonly ligne2: string;
  readonly codePostal: string;
  readonly ville: string;
  readonly pays: string;
}

/**
 * Les consignes à écrire : la charge, son temps de livraison sur place passé
 * par le carnet (L7b-C4). Non saisi, il n'est pas écrit — le `jsonb` garde sa
 * forme d'avant pour toutes les adresses qui suivent le réglage. Les créneaux
 * suivent {@link withSlotList} : une liste rangée survit à une charge qui
 * l'ignore, et une adresse neuve sans liste reçoit la liste vide.
 */
export function specsOf(
  payload: DeliveryAddressPayload,
  stored: DeliverySpecs | null,
): DeliverySpecs {
  const { stopMinutes, ...rest } = withSlotList(payload.specs, stored);
  const checked = deliveryStopMinutesOf(stopMinutes);
  return checked === null ? rest : { ...rest, stopMinutes: checked };
}

/** Les seules colonnes postales, extraites d'une charge validée. */
export function linesOf(payload: DeliveryAddressPayload): PostalLines {
  return {
    label: payload.label,
    ligne1: payload.ligne1,
    ligne2: payload.ligne2,
    codePostal: payload.codePostal,
    ville: payload.ville,
    pays: payload.pays,
  };
}

/**
 * **L'heure précise se règle avec l'équipe** (décidé par Hugo le 2026-12-11) :
 * le client ne la choisit pas, n'en sort pas, et n'en change pas les heures.
 * Le reste de son adresse lui reste ouvert.
 *
 * @param stored les consignes rangées ; `null` : une adresse neuve.
 * @throws {ExactDeliveryTimeReservedError} la charge touche à l'heure précise.
 */
export function ensureCustomerKeepsExactTime(
  payload: DeliveryAddressPayload,
  stored: DeliverySpecs | null,
): void {
  const before = stored?.windowMode === "exact";
  const after = payload.specs.windowMode === "exact";
  if (!before && !after) {
    return;
  }
  const sameTimes =
    canonical(payload.specs.deadlines ?? null) === canonical(stored?.deadlines ?? null);
  if (!before || !after || !sameTimes) {
    throw new ExactDeliveryTimeReservedError();
  }
}

/**
 * Une valeur en JSON aux clés triées : deux objets égaux champ par champ
 * donnent la même chaîne, quel que soit l'ordre où leurs clés ont été posées.
 */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([left], [right]) => left.localeCompare(right)),
        )
      : inner,
  );
}
