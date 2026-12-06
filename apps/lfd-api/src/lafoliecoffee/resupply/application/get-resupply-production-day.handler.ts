import type { ResupplyProductionDayView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ClosedPlansReader } from "../../../production/channels/commerce/index.js";
import { ResupplyCatalogue } from "../domain/resupply-catalogue.js";
import { isProducedByBakehouse } from "../domain/resupply-origin.js";
import { ResupplySiteLabels } from "../domain/resupply-site-labels.js";
import { SiteResupplyReader } from "../domain/site-resupply.reader.js";
import { TransferServedSites } from "../domain/transfer-served-sites.js";
import { GetResupplyProductionDayQuery } from "./get-resupply-production-day.query.js";
import { resupplyDayView } from "./resupply-day-view.js";

/**
 * Sert l'onglet « Réassorts » de Prod manager (R3d,
 * `reassort-boutiques/README.md`, Hugo 2026-10-21) : une
 * journée, tous points, ses réassorts envoyés — « pour demain » et « au plus
 * tôt » — et le catalogue qui fait les lignes de la table.
 *
 * À la différence de « Réassorts à produire », les réassorts « pour demain »
 * d'un plan arrêté y SONT, avec `planStopped` : l'onglet les montre figés,
 * il ne les compte pas une seconde fois — le fournil les a sur sa feuille.
 *
 * Lus au commerce plutôt qu'à la copie figée du fournil : sous le guichet du
 * plan, l'envoi et l'annulation d'un réassort pour demain sont refusés une
 * fois la journée arrêtée (R3a), donc les deux listes sont les mêmes
 * (vérifié le 2026-11-03 : `assertPlaceable` et `assertCancellable` refusent
 * un « pour demain » d'un plan arrêté, et les deux gestes prennent le verrou
 * de la journée) ; et l'onglet a besoin des « au plus tôt », que le fournil
 * ne fige jamais.
 *
 * Depuis l'arrivée au point (R3e), il dit quels points sont servis par transfert : aux autres,
 * l'onglet propose « Monté ».
 *
 * Une sortie de réserve (A1.4) n'y est pas : rien à fabriquer,
 * rien à lancer ni à monter — la carte « Au plus tôt » la proposerait sinon
 * au lancement. Le comptoir la réceptionne comme les autres.
 */
@QueryHandler(GetResupplyProductionDayQuery)
export class GetResupplyProductionDayHandler implements IQueryHandler<
  GetResupplyProductionDayQuery,
  ResupplyProductionDayView
> {
  constructor(
    private readonly reader: SiteResupplyReader,
    private readonly sites: ResupplySiteLabels,
    private readonly plans: ClosedPlansReader,
    private readonly catalogue: ResupplyCatalogue,
    private readonly served: TransferServedSites,
  ) {}

  async execute(query: GetResupplyProductionDayQuery): Promise<ResupplyProductionDayView> {
    const day = query.serviceDay;
    const [sent, stopped, articles] = await Promise.all([
      this.reader.placedOn([day]),
      this.plans.closedBetween(day, day),
      this.catalogue.articles(),
    ]);
    const placed = sent.filter((resupply) => isProducedByBakehouse(resupply.origin));
    const siteIds = [...new Set(placed.map((r) => r.siteId))];
    const [labels, transferSites] = await Promise.all([
      this.sites.labelsOf(siteIds),
      this.served.servedByTransfer(siteIds),
    ]);
    return {
      ...resupplyDayView(day, placed, labels),
      planStopped: stopped.includes(day),
      articles,
      transferSiteIds: siteIds.filter((siteId) => transferSites.has(siteId)),
    };
  }
}
