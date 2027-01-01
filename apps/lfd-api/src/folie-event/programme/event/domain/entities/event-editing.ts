import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  DraftRequiredError,
  EventMustStayPublishableError,
  EventNotEditableError,
} from "../errors/event-errors.js";
import { checkedBuyerRefundHours } from "../value-objects/buyer-refund-window.js";
import { checkedOfferQuota, type OfferQuotaInput } from "../value-objects/offer-quota.js";
import {
  checkedPartnerLogos,
  samePartnerLogos,
  type PartnerLogo,
} from "../value-objects/partner-logos.js";
import {
  checkedResaleSettings,
  sameResaleSettings,
  type ResaleSettings,
} from "../value-objects/resale-settings.js";
import { checkedTransferRules, type TransferRules } from "../value-objects/transfer-rules.js";
import { assertSelectable, idsOf, type EventChoices } from "./event-choices.js";
import { assertQuotasHold, type EventContent } from "./event-content.js";
import {
  checkedDetails,
  detailsChanges,
  type EventDetailsChanges,
  type EventDetailsInput,
} from "./event-details.js";
import type { LinesEdit } from "./event-edits.js";
import { isOnline } from "./event-lifecycle.js";
import type { EventState } from "./event-state.js";
import { missingToStayOnline, type SaleReadiness } from "./publishability.js";

/** Jusqu'où une saisie peut aller : certaines ne se font qu'en brouillon. */
export interface EditScope {
  readonly draftOnly: boolean;
}

export const DRAFT_ONLY: EditScope = { draftOnly: true };
export const DRAFT_OR_ONLINE: EditScope = { draftOnly: false };

/** Applique un changement et fait avancer la version d'un cran. */
export function advanced(
  state: EventState,
  change: Partial<Omit<EventState, "version">>,
): EventState {
  return { ...state, ...change, version: state.version + 1 };
}

/**
 * Une saisie de l'équipe se fait sur la version vue, en brouillon ou en ligne ;
 * jamais sur un événement annulé ou archivé.
 *
 * @throws {EventNotEditableError} l'événement n'est ni en brouillon ni en ligne.
 * @throws {DraftRequiredError} la saisie demande un brouillon.
 */
export function assertEditable(
  state: EventState,
  seenVersion: number,
  title: string,
  { draftOnly }: EditScope,
): void {
  assertSeenVersion(state.version, seenVersion, title);
  const { status } = state.standing;
  if (status !== "draft" && !isOnline(status)) {
    throw new EventNotEditableError(title, status);
  }
  if (draftOnly && status !== "draft") {
    throw new DraftRequiredError(title);
  }
}

/** Comment une saisie s'écrit. */
export interface WriteChecks {
  readonly byHand: boolean;
  /**
   * Les comptes de carte prêts de la société, relus chez `payment` pour un
   * geste qui touche aux prix ou au paiement ; `null` pour les autres.
   */
  readonly saleReadiness: SaleReadiness | null;
}

/**
 * Le contenu saisi par l'équipe. En ligne, l'événement doit rester publiable
 * ({@link missingToStayOnline}) ; une date de rendez-vous retient qu'elle a été
 * retouchée à la main.
 *
 * @throws {EventMustStayPublishableError} en ligne, il manquerait de quoi publier.
 */
export function written(
  state: EventState,
  content: EventContent,
  title: string,
  { byHand, saleReadiness }: WriteChecks,
): EventState {
  const online = isOnline(state.standing.status);
  const missing = online ? missingToStayOnline(content, saleReadiness) : [];
  if (missing.length > 0) {
    throw new EventMustStayPublishableError(title, missing);
  }
  const { origin } = state;
  return advanced(state, {
    content,
    origin: origin === null ? null : { ...origin, handEdited: byHand || origin.handEdited },
  });
}

/**
 * L'état après une liste de séances ou de tarifs remplacée ; `null` : rien ne
 * change, ou c'est un envoi rejoué sur une version déjà dépassée. `holdTaken`
 * refuse ce qui retirerait des places prises ; `saleReadiness` : voir
 * {@link WriteChecks}.
 */
export function linesReplaced(
  state: EventState,
  seenVersion: number,
  title: string,
  scope: EditScope,
  { next, changes, replayed }: LinesEdit,
  holdTaken: (before: EventContent, next: EventContent) => void,
  saleReadiness: SaleReadiness | null,
): EventState | null {
  if (changes === null || (replayed && seenVersion < state.version)) {
    return null;
  }
  assertEditable(state, seenVersion, title, scope);
  holdTaken(state.content, next);
  assertQuotasHold(next);
  return written(state, next, title, { byHand: true, saleReadiness });
}

/** Des réglages corrigés par l'équipe, et ce qui a changé. */
export interface DetailsCorrection {
  readonly state: EventState;
  readonly changes: EventDetailsChanges;
}

/** Ce qu'une date ne recopie pas de son rendez-vous : y toucher ne l'en détache pas. */
const NOT_COPIED: ReadonlySet<string> = new Set(["slug", "posterColor"]);

/**
 * L'état après une correction des réglages ; `null` : rien ne change. Le lieu
 * ne change qu'en brouillon ; l'adresse ou la couleur seules ne comptent pas comme
 * une retouche à la main, ce ne sont pas des réglages copiés d'un rendez-vous.
 */
export function detailsCorrected(
  state: EventState,
  { title, legalEntityId }: { readonly title: string; readonly legalEntityId: string },
  input: EventDetailsInput,
  choices: EventChoices,
  seenVersion: number,
): DetailsCorrection | null {
  const before = state.content.details;
  const details = checkedDetails(input, idsOf(choices), state.content.details);
  const changes = detailsChanges(before, details);
  if (changes === null) {
    return null;
  }
  assertEditable(state, seenVersion, title, { draftOnly: changes.venueId !== undefined });
  assertSelectable(legalEntityId, choices, before);
  const byHand = Object.keys(changes).some((key) => !NOT_COPIED.has(key));
  return {
    state: written(state, { ...state.content, details }, title, {
      byHand,
      saleReadiness: null,
    }),
    changes,
  };
}

/** L'état après le quota d'offerts réglé ; `null` : c'était déjà ce quota. */
export function offerQuotaSet(
  state: EventState,
  { offerQuota, offerQuotaPerStaff }: OfferQuotaInput,
  seenVersion: number,
  title: string,
): EventState | null {
  const next = {
    offerQuota: checkedOfferQuota(offerQuota),
    offerQuotaPerStaff:
      offerQuotaPerStaff === undefined
        ? state.offerQuotaPerStaff
        : checkedOfferQuota(offerQuotaPerStaff),
  };
  if (
    next.offerQuota === state.offerQuota &&
    next.offerQuotaPerStaff === state.offerQuotaPerStaff
  ) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, next);
}

/** L'état après le délai de remboursement par l'acheteur réglé ; `null` : c'était déjà ce délai. */
export function buyerRefundSet(
  state: EventState,
  value: number | null,
  seenVersion: number,
  title: string,
): EventState | null {
  const hours = checkedBuyerRefundHours(value);
  if (hours === state.buyerRefundHoursBefore) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { buyerRefundHoursBefore: hours });
}

/** L'état après les règles de cession des billets ; `null` : c'étaient déjà celles-là. */
export function transferRulesSet(
  state: EventState,
  value: TransferRules,
  seenVersion: number,
  title: string,
): EventState | null {
  const { transferAllowed, transferInvitations } = checkedTransferRules(value);
  if (
    transferAllowed === state.transferAllowed &&
    transferInvitations === state.transferInvitations
  ) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { transferAllowed, transferInvitations });
}

/** L'état après les réglages de la revente ; `null` : c'étaient déjà ceux-là. */
export function resaleSettingsSet(
  state: EventState,
  value: ResaleSettings,
  seenVersion: number,
  title: string,
): EventState | null {
  const resale = checkedResaleSettings(value);
  if (sameResaleSettings(resale, state.resale)) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { resale });
}

/**
 * L'état après le réglage SIBIL ; `null` : c'était déjà ce réglage. Mêmes
 * conditions que le quota d'offerts : ni annulé, ni archivé, sur la version vue.
 */
export function sibilSet(
  state: EventState,
  value: boolean,
  seenVersion: number,
  title: string,
): EventState | null {
  if (value === state.reportsToSibil) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { reportsToSibil: value });
}

/** L'état après la mise en avant ; `null` : c'était déjà ce réglage. Mêmes conditions. */
export function featuredSet(
  state: EventState,
  value: boolean,
  seenVersion: number,
  title: string,
): EventState | null {
  if (value === state.featured) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { featured: value });
}

/** L'état après avoir déclaré complet, ou rouvert ; `null` : c'était déjà ce réglage. Mêmes conditions. */
export function soldOutSet(
  state: EventState,
  value: boolean,
  seenVersion: number,
  title: string,
): EventState | null {
  if (value === state.soldOut) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { soldOut: value });
}

/**
 * L'état après la liste des partenaires affichés ; `null` : c'était déjà
 * celle-là. Mêmes conditions que le quota d'offerts.
 *
 * @throws {InvalidPartnerLogosError} trop de partenaires, un nom ou un site refusé.
 */
export function partnerLogosSet(
  state: EventState,
  value: readonly PartnerLogo[],
  seenVersion: number,
  title: string,
): EventState | null {
  const partnerLogos = checkedPartnerLogos(value);
  if (samePartnerLogos(partnerLogos, state.partnerLogos)) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return advanced(state, { partnerLogos });
}

/** L'état après une image remplacée à la médiathèque, affiche ou logo ; `null` : il ne la montrait pas. */
export function imageRepointed(state: EventState, from: string, to: string): EventState | null {
  const { content, partnerLogos } = state;
  const poster = content.details.posterUrl === from;
  if (!poster && !partnerLogos.some(({ logoUrl }) => logoUrl === from)) {
    return null;
  }
  return advanced(state, {
    content: poster ? { ...content, details: { ...content.details, posterUrl: to } } : content,
    partnerLogos: partnerLogos.map((logo) =>
      logo.logoUrl === from ? { ...logo, logoUrl: to } : logo,
    ),
  });
}
