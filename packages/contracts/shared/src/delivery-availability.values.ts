import type { CustomerAudience } from "./customer-audience.js";

/**
 * **Les valeurs de la disponibilité de la livraison**, sans zod.
 *
 * ⚠️ Séparées de `delivery-availability.ts` pour une raison de POIDS, comme
 * `feature-access.levels.ts` : la boutique les lit dès le démarrage (le magasin
 * des points de service, le contexte de commande, le devis), et les prendre au
 * baril embarquait zod et tous les schémas dans son bundle initial — 1,52 Mo
 * pour un budget d'erreur de 1,30 Mo en configuration `cloudflare`, déploiement
 * de la boutique échoué le 2026-09-15 (run `35024864106`).
 *
 * `delivery-availability.ts` les réexporte : le backend et le baril n'y voient
 * aucune différence. Un front les importe par `@lfd/contracts/shop-values`.
 */

/**
 * **Créneau ou échéance** — la façon dont une livraison se demande (plan
 * composition automatique, CA-D2). `slot` : un début et une fin ; `deadline` :
 * une heure limite seule, la fenêtre demandée n'a pas de début.
 */
export const WINDOW_MODES = ["slot", "deadline"] as const;
export type WindowMode = (typeof WINDOW_MODES)[number];

/**
 * Les modes d'une ADRESSE : les deux du réglage global, et **l'heure précise**
 * (`exact`, décidé par Hugo le 2026-12-11) — ni avant, ni après. Posé par
 * l'équipe seulement, et jamais un défaut général : c'est pourquoi le global
 * garde sa propre liste.
 */
export const ADDRESS_WINDOW_MODES = [...WINDOW_MODES, "exact"] as const;
export type AddressWindowMode = (typeof ADDRESS_WINDOW_MODES)[number];

/** Les bornes d'une fenêtre, quel que soit le contrat qui la porte. */
interface WindowBounds {
  readonly start: string | null;
  readonly end: string;
}

/** La fenêtre d'une heure précise : sans largeur, elle commence et finit à la même heure. */
export function exactWindowOf(time: string): { readonly start: string; readonly end: string } {
  return { start: time, end: time };
}

/** Cette fenêtre est-elle une heure précise ? */
export function isExactWindow(window: WindowBounds): boolean {
  return window.start !== null && window.start === window.end;
}

/**
 * Le mode qui s'applique à une livraison : celui de l'adresse s'il est posé,
 * sinon le réglage global. `null`/absent = l'adresse hérite — même motif que
 * `stopMinutes` et la signature.
 */
export function resolveWindowMode(
  addressMode: AddressWindowMode | null | undefined,
  globalMode: WindowMode,
): AddressWindowMode {
  return addressMode ?? globalMode;
}

/**
 * Contrat de fil du **réglage de livraison** : à quelles clientèles la livraison
 * est proposée. Un réglage global, posé dans « E-commerce LFC → Réglages →
 * Livraison ». Cf. `documentation/livraisons/clientele/livraison-par-clientele.md`, « Le réglage ».
 */
export interface DeliveryAvailabilityView {
  readonly openToB2b: boolean;
  readonly openToB2c: boolean;
  /**
   * L'équipe peut-elle livrer un particulier (Hugo, 2026-12-29) ? Absent ou
   * `null` = jamais réglé : elle suit `openToB2c`. Réservé au back-office : la
   * route publique ne le sert pas.
   */
  readonly openToB2cStaff?: boolean | null | undefined;
  /**
   * Comment une livraison se demande par défaut — créneau ou échéance (CA-D2).
   * Une adresse peut le surcharger (`DeliverySpecs.windowMode`).
   */
  readonly windowMode: WindowMode;
  /**
   * **Marge de livraison**, en minutes : colisage + chargement, retranchée de
   * l'échéance d'une livraison pour dire au fournil avant quelle heure sortir
   * (plan production par vagues, §7.3). `null` = non réglée — aucune valeur
   * n'est inventée. Toujours servie depuis le 2026-10-04 ; facultative au TYPE
   * pour qu'un front qui construit sa propre vue compile encore.
   */
  readonly deliveryMarginMinutes?: number | null | undefined;
  /** **Marge de retrait**, en minutes : colisage seul. Même contrat que la précédente. */
  readonly pickupMarginMinutes?: number | null | undefined;
  /** Instant du dernier geste ; `null` tant que personne n'a rien réglé (ouvert aux deux). */
  readonly updatedAt: string | null;
  /** Le nom de qui l'a posé, figé au geste ; `null` tant que personne n'a rien réglé. */
  readonly updatedBy: string | null;
}

/**
 * Ce que la route **publique** sert : les deux clientèles, sans l'instant ni
 * l'auteur. Le nom d'un agent du back-office n'a rien à faire devant un
 * visiteur anonyme ; la vue complète reste celle de l'admin.
 */
export type PublicDeliveryAvailabilityView = Pick<
  DeliveryAvailabilityView,
  "openToB2b" | "openToB2c"
> & {
  /**
   * Toujours servi depuis le 2026-10-03 (CA-D2) ; facultatif au TYPE pour
   * qu'un front qui pose son propre défaut sans lui compile encore.
   */
  readonly windowMode?: WindowMode | undefined;
};

/** Ce que vaut le réglage tant que personne ne l'a posé : ouvert aux deux, en échéance (§14.2, Hugo 2026-10-04). */
export const DEFAULT_DELIVERY_AVAILABILITY: DeliveryAvailabilityView = {
  openToB2b: true,
  openToB2c: true,
  windowMode: "deadline",
  deliveryMarginMinutes: null,
  pickupMarginMinutes: null,
  updatedAt: null,
  updatedBy: null,
};

/** Qui demande la livraison : le client lui-même, ou l'équipe pour lui. */
export type DeliveryRequester = "customer" | "staff";

/**
 * La livraison est-elle proposée à cette clientèle, par celui qui la demande ?
 * L'équipe a son propre réglage pour un particulier (Hugo, 2026-12-29) ; sans
 * lui, et pour un pro, elle suit celui du client. Le demandeur par défaut est
 * le client : un appelant qui l'oublie n'ouvre rien.
 */
export function deliveryOpenTo(
  settings: Pick<DeliveryAvailabilityView, "openToB2b" | "openToB2c" | "openToB2cStaff">,
  audience: CustomerAudience,
  requester: DeliveryRequester = "customer",
): boolean {
  if (audience === "b2b") {
    return settings.openToB2b;
  }
  return requester === "staff"
    ? (settings.openToB2cStaff ?? settings.openToB2c)
    : settings.openToB2c;
}

/**
 * Le code du refus quand la livraison est fermée à la clientèle (409). Partagé :
 * la boutique le reconnaît pour montrer le refus au lieu de garder un ancien
 * décompte.
 */
export const DELIVERY_CLOSED_FOR_AUDIENCE = "orders.delivery.closed_for_audience";
