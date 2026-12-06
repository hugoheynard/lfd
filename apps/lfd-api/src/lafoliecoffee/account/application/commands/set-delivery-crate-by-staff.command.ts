import type { CrateDelivery } from "@lfd/backoffice-contracts";

/**
 * Pose, change ou retire (`null`) la **récupération de contenant** d'une adresse —
 * une consigne affichée seulement. Le commercial seul, sous
 * `delivery_procedures`, comme la règle de porte.
 */
export class SetDeliveryCrateByStaffCommand {
  constructor(
    readonly companyId: string,
    readonly addressId: string,
    readonly crate: CrateDelivery | null,
  ) {}
}
