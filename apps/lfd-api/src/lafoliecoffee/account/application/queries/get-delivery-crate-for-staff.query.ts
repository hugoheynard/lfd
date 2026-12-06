/** Lit la récupération de contenant d'une adresse (staff). */
export class GetDeliveryCrateForStaffQuery {
  constructor(
    readonly companyId: string,
    readonly addressId: string,
  ) {}
}
