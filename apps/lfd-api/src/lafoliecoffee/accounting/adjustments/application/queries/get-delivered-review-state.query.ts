/** L'état vivant du bon remis, à l'ouverture de « Revoir le bon remis ». */
export class GetDeliveredReviewStateQuery {
  constructor(readonly orderId: string) {}
}
