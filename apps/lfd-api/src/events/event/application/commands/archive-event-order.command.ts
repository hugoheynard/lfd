/** **Retirer une commande** d'un événement — archivage, jamais effacement. */
export class ArchiveEventOrderCommand {
  constructor(
    readonly eventId: string,
    readonly orderId: string,
    readonly staffUserId: string,
  ) {}
}
