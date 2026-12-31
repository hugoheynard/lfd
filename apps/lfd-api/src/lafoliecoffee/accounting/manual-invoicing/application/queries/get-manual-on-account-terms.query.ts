/** Ce que « Au compte » fera pour ce client, chez cette société. */
export class GetManualOnAccountTermsQuery {
  constructor(
    readonly legalEntityId: string,
    readonly companyId: string,
  ) {}
}
