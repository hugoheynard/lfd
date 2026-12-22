/** Les produits servis jamais commandés, ou plus depuis `days` jours. */
export class GetDormantProductsQuery {
  constructor(readonly days: number) {}
}
