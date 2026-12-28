import type { EventCustomers } from "../../../channels/commerce/index.js";
import { EventSupplierAccountNotFoundError } from "../../domain/errors/event-supplier-errors.js";
import { EventSupplierAccount } from "../../domain/value-objects/event-supplier-account.js";

/** Le compte demandé : ses noms ne se reçoivent pas, ils se lisent. */
export interface EventSupplierAccountRequest {
  readonly companyId: string;
  readonly buyerUserId: string;
}

/**
 * Le compte demandé, jugé sur ce que le commerce en dit à cet instant.
 *
 * @throws {EventSupplierAccountNotFoundError} inconnu, suspendu ou fermé. Les autres
 *   refus sont ceux de {@link EventSupplierAccount.designate}.
 */
export async function designatedAccount(
  request: EventSupplierAccountRequest | null,
  customers: EventCustomers,
): Promise<EventSupplierAccount | null> {
  if (request === null) {
    return null;
  }
  const customer = await customers.find(request.companyId);
  if (customer === null) {
    throw new EventSupplierAccountNotFoundError(request.companyId);
  }
  return EventSupplierAccount.designate(request.companyId, request.buyerUserId, customer);
}
