import type { ClientOrderingFactsView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { InHousePayerReader } from "../../../account/domain/ports/in-house-payer.reader.js";
import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { SubAccountMenuReader } from "../../../account/domain/ports/sub-account-menu.reader.js";
import { OrderCompanyNotFoundError } from "../../domain/errors/order-errors.js";
import { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import { ensureParticular } from "../services/particular-buyer-wall.js";
import { OrderIntake } from "../services/order-intake.service.js";
import { GetClientOrderingFactsQuery } from "./get-client-ordering-facts.query.js";

/**
 * **Ce que le serveur sait d'un client** pour la page « Qui commande »
 * (`plan-qui-commande-et-comment.md`, § 3.7). Chaque fait vient de la garde
 * même qui le juge à la passation — la porte de l'ouverture
 * ({@link OrderIntake.standingFor}, exemptions et premier jour compris), le
 * payeur public et le règlement au compte ({@link OrderGuardReader}), la
 * nature maison et la carte du site (les lectures publiées du compte) : la
 * page ne peut donc pas promettre ce que la passation refuserait. Rien n'est
 * écrit.
 *
 * @throws {OrderCompanyNotFoundError} la société n'existe pas.
 * @throws {CounterParticularNotFoundError} aucune fiche sous cet identifiant.
 * @throws {CounterBuyerIsCompanyMemberError} la fiche est rattachée à une société.
 * @throws {CounterParticularDisabledError} la fiche est désactivée.
 */
@QueryHandler(GetClientOrderingFactsQuery)
export class GetClientOrderingFactsHandler implements IQueryHandler<
  GetClientOrderingFactsQuery,
  ClientOrderingFactsView
> {
  constructor(
    private readonly intake: OrderIntake,
    private readonly guard: OrderGuardReader,
    private readonly inHouse: InHousePayerReader,
    private readonly menus: SubAccountMenuReader,
    private readonly particulars: ParticularStandingReader,
  ) {}

  execute(query: GetClientOrderingFactsQuery): Promise<ClientOrderingFactsView> {
    return query.client.kind === "company"
      ? this.companyFacts(query.client.companyId)
      : this.particularFacts(query.client.userId);
  }

  private async companyFacts(companyId: string): Promise<ClientOrderingFactsView> {
    const companyStatus = await this.guard.companyStatusOf(companyId);
    if (companyStatus === null) {
      throw new OrderCompanyNotFoundError(companyId);
    }
    const [standing, publicPayer, accountSettlement, inHouse, menus] = await Promise.all([
      this.intake.standingFor(companyId, null),
      this.guard.isPublicPayer(companyId),
      this.guard.settlesOnAccount(companyId),
      this.inHouse.isInHousePayer(companyId),
      this.menus.read(companyId),
    ]);
    return {
      client: { kind: "company", ...standing, publicPayer },
      companyStatus,
      accountSettlement,
      inHouse,
      siteMenu: menus.own?.state === "own" ? "own" : menus.common !== null ? "common" : "none",
    };
  }

  private async particularFacts(userId: string): Promise<ClientOrderingFactsView> {
    await ensureParticular(this.particulars, userId);
    const standing = await this.intake.standingFor(null, { userId });
    return {
      client: { kind: "particular", ...standing, publicPayer: false },
      companyStatus: null,
      accountSettlement: null,
      inHouse: await this.inHouse.isInHousePayer(userId),
      siteMenu: null,
    };
  }
}
