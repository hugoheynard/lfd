import type { OfferQuotaInput } from "../value-objects/offer-quota.js";
import type { PartnerLogo } from "../value-objects/partner-logos.js";
import type { ResaleSettings } from "../value-objects/resale-settings.js";
import type { TransferRules } from "../value-objects/transfer-rules.js";
import {
  buyerRefundSet,
  featuredSet,
  offerQuotaSet,
  partnerLogosSet,
  resaleSettingsSet,
  sibilSet,
  soldOutSet,
  transferRulesSet,
} from "./event-editing.js";
import { EventFacets } from "./event-facets.js";

/**
 * Les réglages d'un événement qui ne touchent ni son contenu ni sa vente :
 * le quota d'offerts, le délai de remboursement par l'acheteur, la cession et
 * la revente des billets, SIBIL, les partenaires affichés. Tous se règlent sur la version vue, ni annulé ni archivé
 * (`event-editing.ts`).
 */
export abstract class EventSettings extends EventFacets {
  /**
   * Règle le quota d'offerts de l'événement et celui de chaque personne ; permis tant que l'événement n'est ni annulé ni
   * archivé. `false` : c'était déjà ce quota.
   *
   * @throws {InvalidOfferQuotaError} zéro, négatif ou non entier.
   */
  setOfferQuota(value: OfferQuotaInput, seenVersion: number): boolean {
    return this.follow(offerQuotaSet(this.state, value, seenVersion, this.title));
  }

  /**
   * Règle jusqu'à quand l'acheteur peut demander un remboursement ; mêmes
   * conditions que le quota d'offerts. `false` : c'était déjà ce délai.
   *
   * @throws {InvalidBuyerRefundHoursError} négatif, non entier ou au-delà de trente jours.
   */
  setBuyerRefundHours(value: number | null, seenVersion: number): boolean {
    return this.follow(buyerRefundSet(this.state, value, seenVersion, this.title));
  }

  /**
   * Règle quels billets se cèdent à quelqu'un d'autre ; mêmes conditions que le
   * quota d'offerts. `false` : c'étaient déjà ces règles.
   *
   * @throws {InvitationsAloneTransferableError} les invitations sans les autres billets.
   */
  setTransferRules(value: TransferRules, seenVersion: number): boolean {
    return this.follow(transferRulesSet(this.state, value, seenVersion, this.title));
  }

  /**
   * Règle comment les billets payés se revendent ; mêmes conditions que le
   * quota d'offerts. `false` : c'étaient déjà ces réglages.
   *
   * @throws {InvalidResaleSettingsError} une fermeture ou des frais hors bornes.
   */
  setResaleSettings(value: ResaleSettings, seenVersion: number): boolean {
    return this.follow(resaleSettingsSet(this.state, value, seenVersion, this.title));
  }

  /**
   * Dit si l'événement relève de SIBIL, la déclaration de billetterie au
   * ministère de la Culture ; mêmes conditions que le quota d'offerts.
   * `false` : c'était déjà ce réglage.
   */
  setReportsToSibil(value: boolean, seenVersion: number): boolean {
    return this.follow(sibilSet(this.state, value, seenVersion, this.title));
  }

  /** Met l'événement en avant ; mêmes conditions. `false` : c'était déjà ce réglage. */
  setFeatured(value: boolean, seenVersion: number): boolean {
    return this.follow(featuredSet(this.state, value, seenVersion, this.title));
  }

  /** Le déclare complet, ou le rouvre ; mêmes conditions. `false` : c'était déjà ce réglage. */
  setSoldOut(value: boolean, seenVersion: number): boolean {
    return this.follow(soldOutSet(this.state, value, seenVersion, this.title));
  }

  /**
   * Pose la liste des partenaires affichés ; mêmes conditions que le quota
   * d'offerts. `false` : c'était déjà celle-là.
   *
   * @throws {InvalidPartnerLogosError} trop de partenaires, un nom ou un site refusé.
   */
  setPartnerLogos(value: readonly PartnerLogo[], seenVersion: number): boolean {
    return this.follow(partnerLogosSet(this.state, value, seenVersion, this.title));
  }

  get offerQuotaPerStaff(): number | null {
    return this.state.offerQuotaPerStaff;
  }

  get partnerLogos(): readonly PartnerLogo[] {
    return this.state.partnerLogos;
  }
}
