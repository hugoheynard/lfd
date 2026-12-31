import { type AdminOrderEstimatePayload, adminOrderEstimatePayloadSchema } from "@lfd/contracts";
import {
  type AdminOrderEstimateView,
  hasStaffPermission,
  type StaffPermission,
} from "@lfd/backoffice-contracts";
import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffPermissions, StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { mayExceedItemLimits } from "./item-limit-override-permissions.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { EstimateOrderForCustomerQuery } from "../application/queries/estimate-order-for-customer.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";

/**
 * **Ce que la saisie de l'équipe coûterait, au centime**, avant de la passer
 * (plan `documentation/commandes/passation/commande-passee-par-l-equipe.md`, § 8).
 *
 * Même surface et même droit que `POST /admin/orders` — l'estimation précède
 * la passation, c'est le même geste (5.1 bis du plan des droits par geste).
 * Une route à part plutôt que `POST /admin/orders/quote` élargi : ce dernier a
 * deux autres lecteurs qui vivent de la trace par ligne (le simulateur de
 * tarification et la route client). Un contrôleur à part aussi : celui des
 * commandes dépassait déjà la taille admise.
 *
 * Un `POST` bien qu'elle n'écrive rien : le corps de la passation ne tient
 * pas dans une chaîne de requête.
 */
@Controller("admin/orders")
@AdminSurface("b2b_orders")
export class AdminOrderEstimatesController {
  constructor(private readonly queries: QueryBus) {}

  @Post("estimate")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.OK)
  @Idempotent(
    "calcul pur en POST : compose le devis de la commande en mémoire, n'écrit rien et n'envoie rien",
  )
  async estimate(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(adminOrderEstimatePayloadSchema)) payload: AdminOrderEstimatePayload,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdminOrderEstimateView> {
    return this.queries.execute<EstimateOrderForCustomerQuery, AdminOrderEstimateView>(
      new EstimateOrderForCustomerQuery(
        staffUserId,
        payload,
        mayExceedItemLimits(permissions),
        hasStaffPermission(permissions, "b2b_counter_accounts:write"),
        hasStaffPermission(permissions, "b2b_offer_order:write"),
      ),
    );
  }
}
