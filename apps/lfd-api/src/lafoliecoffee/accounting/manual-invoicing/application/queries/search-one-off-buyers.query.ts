/** Les acheteurs ponctuels déjà saisis, par nom. */
export class SearchOneOffBuyersQuery {
  constructor(
    readonly text: string,
    readonly legalEntityId: string | undefined,
  ) {}
}
