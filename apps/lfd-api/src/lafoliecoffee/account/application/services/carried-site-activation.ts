import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CompanyActivatedEvent } from "../../domain/events/company-activated.event.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import { CompanyFollowsReader } from "../../domain/ports/company-follows.reader.js";
import { CompanyReachability } from "../../domain/ports/company-reachability.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import type { StaffTrace } from "../../domain/value-objects/staff-trace.js";

/**
 * **Active un site porté par son principal**, au geste de l'équipe qui rend
 * possible son activation : créer le site, commencer à suivre `billing`,
 * activer ou réactiver le principal, saisir un numéro sur le site.
 *
 * Un site qui suit la facturation d'un principal actif n'a rien à fournir
 * d'autre qu'un numéro : son identité, son détenteur et son règlement sont
 * ceux du principal. Le laisser en attente ouvrait une fenêtre où il pouvait
 * commander sans pouvoir régler au compte.
 *
 * L'appelant tient la transaction ET le verrou de la hiérarchie
 * (`AccountHierarchyLock`) : le suivi et le statut du principal relus ici sont
 * ceux du moment où l'agrégat tranche, comme pour l'activation manuelle.
 * La condition vit dans l'agrégat (`Company.activateAsCarried`) ; ce service ne
 * fait que lire ce qu'elle demande et persister ce qu'elle décide.
 *
 * Ne lève aucune erreur métier : le geste qui l'appelle ne doit pas échouer
 * parce que le site, lui, ne s'active pas.
 */
@Injectable()
export class CarriedSiteActivation {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly follows: CompanyFollowsReader,
    private readonly reachability: CompanyReachability,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
  ) {}

  /**
   * @param by le membre de l'équipe dont le geste cause l'activation — c'est
   *   lui qu'on retrouve au journal et sur la fiche.
   * @returns `true` si le site vient de passer actif.
   */
  async tryActivate(siteId: string, by: StaffTrace): Promise<boolean> {
    const site = await this.companies.load(siteId);
    if (site === null || site.status !== "pending") {
      return false;
    }
    const now = this.clock.now();
    const period = await this.follows.followsAt(siteId, "billing", now);
    if (period === null) {
      return false;
    }
    const carrier = await this.companies.load(period.parentId);
    const reachable = await this.reachability.isReachable(siteId);
    if (!site.activateAsCarried(now, reachable, carrier, by)) {
      return false;
    }
    await this.companies.save(site);
    await this.events.publishTraced(
      new CompanyActivatedEvent(
        companyNamed(siteId, site),
        now,
        "carried",
        carrier === null ? null : companyNamed(period.parentId, carrier),
      ),
    );
    return true;
  }
}
