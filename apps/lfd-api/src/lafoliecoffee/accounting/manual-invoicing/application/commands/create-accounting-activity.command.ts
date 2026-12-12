/**
 * Ouvrir une activité. Rend son identifiant. `intentKey` : un double clic
 * n'en ouvre qu'une.
 */
export class CreateAccountingActivityCommand {
  constructor(
    readonly name: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
