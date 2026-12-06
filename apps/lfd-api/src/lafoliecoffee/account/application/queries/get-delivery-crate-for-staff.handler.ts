import type { AddressCrateDeliveryView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { CompanyAddressNotFoundError } from "../../domain/errors/account-errors.js";
import { DeliveryCrateReader } from "../../domain/ports/delivery-crate.reader.js";
import { GetDeliveryCrateForStaffQuery } from "./get-delivery-crate-for-staff.query.js";

/**
 * Sert au commercial la récupération de contenant d'une adresse — le rattachement
 * de l'adresse à la société reste le mur.
 *
 * @throws {CompanyAddressNotFoundError}
 */
@QueryHandler(GetDeliveryCrateForStaffQuery)
export class GetDeliveryCrateForStaffHandler implements IQueryHandler<
  GetDeliveryCrateForStaffQuery,
  AddressCrateDeliveryView
> {
  constructor(private readonly crates: DeliveryCrateReader) {}

  async execute(query: GetDeliveryCrateForStaffQuery): Promise<AddressCrateDeliveryView> {
    const view = await this.crates.crateOf(query.companyId, query.addressId);
    if (view === null) {
      throw new CompanyAddressNotFoundError(query.addressId);
    }
    return view;
  }
}
