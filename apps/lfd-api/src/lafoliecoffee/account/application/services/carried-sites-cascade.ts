import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { PendingCarriedSitesReader } from "../../domain/ports/pending-carried-sites.reader.js";
import type { StaffTrace } from "../../domain/value-objects/staff-trace.js";
import { CarriedSiteActivation } from "./carried-site-activation.js";

/**
 * **Un principal qui devient actif porte ses sites en attente** : ceux qui
 * suivent sa facturation s'activent dans la même transaction, site par site,
 * par {@link CarriedSiteActivation}. Sans elle, un site créé sous un principal
 * en attente ou suspendu le resterait.
 *
 * Un niveau seulement : un sous-compte ne peut pas être principal (l'agrégat
 * le refuse). Un principal compte quelques sites, pas des centaines — la
 * cascade se fait donc dans le geste, sans abonné durable.
 *
 * L'appelant tient la transaction et le verrou de la hiérarchie.
 */
@Injectable()
export class CarriedSitesCascade {
  constructor(
    private readonly sites: PendingCarriedSitesReader,
    private readonly activation: CarriedSiteActivation,
    private readonly clock: Clock,
  ) {}

  /** @returns les sites qui viennent de passer actifs. */
  async activateSitesOf(principalId: string, by: StaffTrace): Promise<readonly string[]> {
    const candidates = await this.sites.pendingBillingFollowersOf(principalId, this.clock.now());
    const activated: string[] = [];
    for (const siteId of candidates) {
      if (await this.activation.tryActivate(siteId, by)) {
        activated.push(siteId);
      }
    }
    return activated;
  }
}
