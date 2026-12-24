import type { PartnerLogo } from "../value-objects/partner-logos.js";
import type { ResaleSettings } from "../value-objects/resale-settings.js";
import type { EventDetails } from "./event-details.js";
import type { Standing } from "./event-lifecycle.js";
import type { EventOrigin } from "./event-origin.js";
import type { PaymentSettings } from "./event-payment.js";
import type { EventState } from "./event-state.js";
import type { Session } from "./session-list.js";
import type { TicketType } from "./ticket-type-list.js";

/** Ce qui ne change jamais dans un événement : son identifiant, son numéro, sa société. */
export interface EventIdentity {
  readonly id: string;
  /** `EV-2026-0042`, donné à la création et jamais changé. */
  readonly number: string;
  readonly legalEntityId: string;
}

/** L'événement à plat, tel que le dépôt l'écrit et le relit. */
export interface EventSnapshot extends EventIdentity, EventDetails, Standing {
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
  readonly payment: PaymentSettings;
  /** `null` : un événement isolé. */
  readonly origin: EventOrigin | null;
  /** Le nombre de billets offerts au plus ; `null` : sans quota. */
  readonly offerQuota: number | null;
  /** Le nombre de billets que chaque personne de l'équipe peut offrir ; `null` : sans limite. */
  readonly offerQuotaPerStaff: number | null;
  /** Les heures avant la séance où l'acheteur peut demander un remboursement ; `null` : jamais. */
  readonly buyerRefundHoursBefore: number | null;
  /** Les billets payés et gratuits se cèdent à quelqu'un d'autre. */
  readonly transferAllowed: boolean;
  /** Les invitations aussi ; jamais vrai quand rien ne se cède. */
  readonly transferInvitations: boolean;
  /** Comment les billets payés se revendent ; fermée par défaut. */
  readonly resale: ResaleSettings;
  /** L'événement relève de SIBIL, la déclaration de billetterie au ministère de la Culture. */
  readonly reportsToSibil: boolean;
  readonly featured: boolean;
  readonly soldOut: boolean;
  /** Les partenaires affichés, dans l'ordre. */
  readonly partnerLogos: readonly PartnerLogo[];
  readonly version: number;
}

/** Sépare une ligne relue en ce qui ne bouge pas et ce qui avance avec la version. */
export function fromSnapshot(row: EventSnapshot): {
  readonly identity: EventIdentity;
  readonly state: EventState;
} {
  const { id, number, legalEntityId, sessions, ticketTypes, payment, version, origin, ...rest } =
    row;
  const { offerQuota, offerQuotaPerStaff, buyerRefundHoursBefore, reportsToSibil, ...others } =
    rest;
  const {
    transferAllowed,
    transferInvitations,
    resale,
    partnerLogos,
    featured,
    soldOut,
    ...described
  } = others;
  const { status, cancellationReason, archiveReason, ...details } = described;
  return {
    identity: { id, number, legalEntityId },
    state: {
      content: { details, sessions, ticketTypes, payment },
      standing: { status, cancellationReason, archiveReason },
      origin,
      offerQuota,
      offerQuotaPerStaff,
      buyerRefundHoursBefore,
      transferAllowed,
      transferInvitations,
      resale,
      reportsToSibil,
      featured,
      soldOut,
      partnerLogos,
      version,
    },
  };
}

/** L'inverse de `fromSnapshot` : la ligne que le dépôt écrit. */
export function toSnapshot(identity: EventIdentity, state: EventState): EventSnapshot {
  const { details, sessions, ticketTypes, payment } = state.content;
  return {
    ...identity,
    ...details,
    sessions,
    ticketTypes,
    payment,
    ...state.standing,
    origin: state.origin,
    offerQuota: state.offerQuota,
    offerQuotaPerStaff: state.offerQuotaPerStaff,
    buyerRefundHoursBefore: state.buyerRefundHoursBefore,
    transferAllowed: state.transferAllowed,
    transferInvitations: state.transferInvitations,
    resale: state.resale,
    reportsToSibil: state.reportsToSibil,
    featured: state.featured,
    soldOut: state.soldOut,
    partnerLogos: state.partnerLogos,
    version: state.version,
  };
}
