import type { PartnerLogo } from "../value-objects/partner-logos.js";
import { DEFAULT_RESALE_SETTINGS, type ResaleSettings } from "../value-objects/resale-settings.js";
import { DEFAULT_TRANSFER_RULES } from "../value-objects/transfer-rules.js";
import type { EventContent } from "./event-content.js";
import { DRAFT, type Standing } from "./event-lifecycle.js";
import type { EventOrigin } from "./event-origin.js";

/** Tout ce qui change dans un événement ; chaque écriture fait avancer la version. */
export interface EventState {
  readonly content: EventContent;
  readonly standing: Standing;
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
  /** Il prend la grande affiche de « La semaine ». */
  readonly featured: boolean;
  /** Déclaré complet par l'équipe, même s'il reste des places. */
  readonly soldOut: boolean;
  /** Les partenaires affichés, dans l'ordre. */
  readonly partnerLogos: readonly PartnerLogo[];
  readonly version: number;
}

export function newState(content: EventContent, origin: EventOrigin | null = null): EventState {
  return {
    content,
    standing: DRAFT,
    origin,
    offerQuota: null,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    ...DEFAULT_TRANSFER_RULES,
    resale: DEFAULT_RESALE_SETTINGS,
    reportsToSibil: false,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    version: 1,
  };
}
