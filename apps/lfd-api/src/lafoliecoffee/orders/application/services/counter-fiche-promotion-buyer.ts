import { Injectable } from "@nestjs/common";

import { ParticularLoginReader } from "../../../account/domain/ports/particular-login.reader.js";
import { promotionBuyerKindOfCounterFiche } from "../../../promotions/domain/counter-fiche-audience.js";
import { CounterFichePromotionAudience } from "../../../promotions/domain/ports/counter-fiche-promotion-audience.js";
import type { PromotionBuyerKind } from "../../../promotions/domain/promotion-targeting.js";
import type { DraftPolicy } from "./order-drafting.service.js";

/**
 * **Le public des promotions d'une fiche saisie par l'équipe**
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`, § 3) :
 * `registered` si la fiche a un compte connectable ; sinon le réglage des
 * fiches du comptoir, lu au moment de la saisie et figé sur la commande.
 *
 * La porte d'entrée (`buyerKind`) n'en dépend pas : elle reste `registered`
 * pour toute saisie de l'équipe (CHECK `orders_buyer_kind_guest_shape`).
 */
@Injectable()
export class CounterFichePromotionBuyer {
  constructor(
    private readonly logins: ParticularLoginReader,
    private readonly setting: CounterFichePromotionAudience,
  ) {}

  /**
   * Le public hérité par la politique (le reliquat prolonge sa commande
   * d'origine, S3) l'emporte ; sinon, établi pour cette fiche. Le réglage
   * n'est lu que pour une fiche sans compte.
   */
  async of(buyerUserId: string, policy: DraftPolicy): Promise<PromotionBuyerKind> {
    if (policy.promotionBuyerKind !== undefined) {
      return policy.promotionBuyerKind;
    }
    if (await this.logins.hasLogin(buyerUserId)) {
      return "registered";
    }
    return promotionBuyerKindOfCounterFiche(await this.setting.current());
  }
}
