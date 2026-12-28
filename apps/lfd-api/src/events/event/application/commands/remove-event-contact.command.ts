/** **Effacer le client sans compte** d'un événement, pour de bon. */
export class RemoveEventContactCommand {
  constructor(readonly eventId: string) {}
}
