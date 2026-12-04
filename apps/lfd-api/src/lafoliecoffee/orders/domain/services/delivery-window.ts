import {
  type FulfillmentMethod,
  type FulfillmentWindow,
  type OrderFulfillment,
  resolveWindowMode,
  type WindowMode,
} from "@lfd/contracts";

import {
  DeadlineNotRegisteredError,
  DeadlineWindowHasStartError,
  FulfillmentWindowRequiredError,
  SlotNotRegisteredError,
} from "../errors/order-errors.js";
import type { DeliveryDefaults } from "../ports/delivery-defaults.reader.js";
import { COMMERCIAL_ZONE_WINDOWS, type ZoneWindowsOfDay } from "../ports/zone-windows.reader.js";
import { agreeFulfillment, type FulfillmentRequest } from "./agreed-fulfillment.js";

/**
 * **La fenêtre d'une livraison** — créneau ou échéance (plan composition
 * automatique, CA-D2 et CA1b). Règles pures, hors du service de passation :
 * la saisie staff et la boutique les appliquent par le même chemin.
 */

/**
 * La fenêtre que l'adresse **propose** dans son mode.
 *
 * En créneau : son créneau préféré, comme avant. En échéance : l'échéance
 * préférée si elle est **seule** ce jour-là. Quand l'adresse en porte
 * plusieurs (le pain à 06:00, le déjeuner à 11:00), choisir à la place du
 * client serait inventer : rien n'est proposé, et la commande doit dire laquelle.
 */
export function preferredWindowOf(
  mode: WindowMode,
  slot: FulfillmentWindow | null,
  deadlines: readonly string[],
): FulfillmentWindow | null {
  if (mode === "slot") {
    return slot;
  }
  const only = deadlines.length === 1 ? deadlines[0] : undefined;
  return only === undefined ? null : { start: null, end: only };
}

/**
 * Qui demande la fenêtre. Un client **pro** (`pro`) ne demande qu'une fenêtre
 * (échéance ou créneau) inscrite sur son adresse : elle a été définie avec le
 * commercial (Hugo, 2026-10-12) — y compris quand l'équipe saisit pour lui
 * ou révise sa commande (E1 et É12, Hugo, 2026-11-03 : {@link windowRequesterOf}).
 * Un particulier (`individual`) n'a ni carnet ni commercial. `staff`, libre
 * de l'heure, ne reste qu'à l'équipe sur une commande sans société.
 */
export type WindowRequester = "pro" | "individual" | "staff" | "subscription";

/**
 * L'échéance d'un panier récurrent : le créneau a été choisi à l'ouverture du
 * panier, et il est **honoré** même si l'adresse ne le propose plus le jour
 * servi (décidé par Hugo le 2026-11-24 — une commande générée une semaine à
 * l'avance tient l'engagement pris, pas le réglage du moment). Le client
 * n'est pas non plus responsable du remplissage du créneau par le reste de
 * l'activité : une capacité de créneau, si elle vient un jour, ne refuse pas
 * cette commande-là (même décision).
 */
export const SUBSCRIPTION_WINDOW: WindowRequester = "subscription";

/**
 * **Qui demande la fenêtre**, pour la passation comme pour la révision — UNE
 * règle, que les deux appellent : deux fonctions qui se ressemblaient ont
 * laissé la révision par l'équipe échapper à E1 (É12 de
 * `documentation/pricing/centime-et-tva/inventaire-c0-assemblages.md`).
 *
 * Le pro ne demande qu'une fenêtre inscrite, **aussi quand l'équipe agit pour
 * lui** (Hugo, 2026-11-03 : « ça ferait un endroit pour échapper aux règles
 * de livraison et de point de retrait »). Sans société, le particulier reste
 * libre de l'heure, et l'équipe aussi.
 *
 * @param companyId la société de la commande, `null` sans société.
 * @param byStaff l'équipe agit (saisie ou révision), et non le client.
 */
export function windowRequesterOf(companyId: string | null, byStaff: boolean): WindowRequester {
  if (companyId !== null) {
    return "pro";
  }
  return byStaff ? "staff" : "individual";
}

/**
 * Refuse la fenêtre d'une livraison qui ne tient pas son mode.
 *
 * `requested` est ce que la commande a envoyé (`undefined` = rien) ; `agreed`
 * la fenêtre finalement convenue. Seul un début **fourni** est refusé en
 * échéance : un préréglage n'est pas un choix du client.
 *
 * @throws {DeadlineWindowHasStartError} un début fourni en mode échéance.
 * @throws {DeadlineNotRegisteredError} une échéance demandée par un client pro
 *   — ou par quiconque en zone générée — qui n'est pas dans la liste du jour.
 * @throws {SlotNotRegisteredError} un créneau demandé par un client pro — ou
 *   par quiconque en zone générée — qui n'est pas dans la liste du jour.
 * @throws {FulfillmentWindowRequiredError} une livraison sans fenêtre.
 */
export function ensureDeliveryWindow(input: {
  readonly method: FulfillmentMethod;
  readonly mode: WindowMode;
  readonly requested: FulfillmentWindow | null | undefined;
  readonly agreed: FulfillmentWindow | null;
  /** Les échéances inscrites de l'adresse pour le jour servi. */
  readonly deadlines: readonly string[];
  /** Les créneaux inscrits de l'adresse pour le jour servi. */
  readonly slots: readonly FulfillmentWindow[];
  readonly requestedBy: WindowRequester;
  /**
   * La zone livrée génère ses fenêtres : `deadlines` et `slots` sont alors les
   * siens, et tout requérant y est jugé (D2). Absent = zone commerciale.
   */
  readonly zoneGenerated?: boolean;
}): void {
  if (input.method !== "delivery") {
    return;
  }
  if (input.requestedBy === SUBSCRIPTION_WINDOW) {
    // Le créneau du panier est honoré tel qu'il a été choisi (cf. SUBSCRIPTION_WINDOW).
    if (input.agreed === null) {
      throw new FulfillmentWindowRequiredError("delivery");
    }
    return;
  }
  if (input.mode === "deadline" && input.requested?.start != null) {
    throw new DeadlineWindowHasStartError();
  }
  ensureRegisteredWindow(input);
  if (input.agreed === null) {
    throw new FulfillmentWindowRequiredError("delivery");
  }
}

/** `06:00–08:00`, la forme lue par le client dans un refus. */
function slotLabel(slot: FulfillmentWindow): string {
  return `${slot.start ?? ""}–${slot.end}`;
}

/**
 * Un client pro ne demande qu'une fenêtre inscrite sur l'adresse ce jour-là
 * (décision Hugo du 2026-10-12, étendue à la saisie et à la révision de
 * l'équipe le 2026-11-03) ; le particulier reste libre. Dans une zone qui
 * génère ses fenêtres, chacun — pro, particulier, équipe — choisit parmi
 * celles de la zone (D2, Hugo, 2026-12-02) ; le panier récurrent n'arrive pas
 * jusqu'ici (D6). Rien de demandé = rien à juger : la préférence reprise vient
 * de la liste.
 */
function ensureRegisteredWindow(input: {
  readonly mode: WindowMode;
  readonly requested: FulfillmentWindow | null | undefined;
  readonly deadlines: readonly string[];
  readonly slots: readonly FulfillmentWindow[];
  readonly requestedBy: WindowRequester;
  readonly zoneGenerated?: boolean;
}): void {
  const requested = input.requested;
  const judged = input.requestedBy === "pro" || input.zoneGenerated === true;
  if (!judged || requested == null) {
    return;
  }
  if (input.mode === "deadline") {
    if (!input.deadlines.includes(requested.end)) {
      throw new DeadlineNotRegisteredError(requested.end, input.deadlines);
    }
    return;
  }
  const registered = input.slots.some(
    (slot) => slot.start === requested.start && slot.end === requested.end,
  );
  if (!registered) {
    throw new SlotNotRegisteredError(slotLabel(requested), input.slots.map(slotLabel));
  }
}

/**
 * La commande a-t-elle CHOISI son créneau ? Décision de Hugo du 2026-10-14 :
 * « pas de commande sans créneau » — retrait comme livraison, client, invité
 * comme équipe. `undefined` (« ne se prononce pas ») et `null` (« aucun »)
 * sont refusés pareil : le réglage propose, il ne choisit plus à la place.
 *
 * @throws {FulfillmentWindowRequiredError} aucun créneau dans la demande.
 */
export function ensureWindowChosen(
  method: FulfillmentMethod,
  requested: FulfillmentWindow | null | undefined,
): FulfillmentWindow {
  if (requested === undefined || requested === null) {
    throw new FulfillmentWindowRequiredError(method);
  }
  return requested;
}

/**
 * L'acheminement convenu, **créneau compris** : la commande doit l'avoir
 * choisi ({@link ensureWindowChosen}) ; en livraison, le mode est celui de
 * l'adresse, sinon le global, et un début en échéance est refusé. La
 * provenance reste déduite : un créneau égal à la proposition du réglage est
 * un `default` CHOISI, jamais un défaut appliqué en silence. Les commandes
 * déjà passées ne sont jamais relues : seule la passation juge.
 *
 * `globalMode` vaut `null` en retrait, qui n'a pas de mode. `zone` : les
 * fenêtres de la zone livrée ce jour-là ; générées, elles remplacent celles de
 * l'adresse ({@link windowsOfDay}), le mode restant celui de l'adresse, sinon
 * le global.
 */
export function agreeWithWindow(
  request: FulfillmentRequest & { readonly method: FulfillmentMethod },
  addressDefaults: DeliveryDefaults,
  globalMode: WindowMode | null,
  requestedBy: WindowRequester,
  zone: ZoneWindowsOfDay = COMMERCIAL_ZONE_WINDOWS,
): OrderFulfillment {
  const window = ensureWindowChosen(request.method, request.window);
  const defaults = windowsOfDay(addressDefaults, zone);
  const mode = resolveWindowMode(defaults.windowMode, globalMode ?? "deadline");
  const agreed = agreeFulfillment(
    { ...request, window },
    {
      contact: defaults.contact,
      signatureRequired: defaults.signatureRequired,
      window: preferredWindowOf(mode, defaults.window, defaults.deadlines),
      // Les échéances ne valent reprise qu'en mode échéance.
      deadlines: mode === "deadline" ? defaults.deadlines : [],
    },
  );
  ensureDeliveryWindow({
    method: request.method,
    mode,
    requested: window,
    agreed: agreed.window.value,
    deadlines: defaults.deadlines,
    slots: defaults.slots,
    requestedBy,
    zoneGenerated: zone.source === "generated",
  });
  return agreed;
}

/**
 * Les réglages de l'adresse, fenêtres **remplacées** par celles de la zone
 * quand elle les génère (D2) : ses créneaux, ses échéances, et le créneau
 * préféré quand il est seul ce jour-là — la règle même qu'une adresse suit
 * pour ses créneaux inscrits. Le contact, la signature et le mode restent
 * ceux de l'adresse ; ses fenêtres inscrites ne sont ni lues ni touchées (D3).
 */
export function windowsOfDay(defaults: DeliveryDefaults, zone: ZoneWindowsOfDay): DeliveryDefaults {
  if (zone.source === "commercial") {
    return defaults;
  }
  return {
    ...defaults,
    window: zone.slots.length === 1 ? (zone.slots[0] ?? null) : null,
    deadlines: zone.deadlines,
    slots: zone.slots,
  };
}
