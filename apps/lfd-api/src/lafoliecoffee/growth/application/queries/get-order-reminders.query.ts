/** Query **staff** : tous les clients, et où en est leur commande pour `day`. */
export class GetOrderRemindersQuery {
  constructor(readonly day: string) {}
}
