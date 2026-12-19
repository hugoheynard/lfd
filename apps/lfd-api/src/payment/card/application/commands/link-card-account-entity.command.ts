/**
 * **Rattacher un compte d'encaissement à une société**
 * (`documentation/folie-event/plan-e4.md`, § 6) : le compte pourra encaisser
 * pour elle. Idempotent : une paire déjà rattachée ne s'écrit ni ne se
 * journalise de nouveau.
 */
export class LinkCardAccountEntityCommand {
  constructor(
    readonly account: string,
    readonly legalEntityId: string,
    /** La fiche staff (jamais un `sub`). */
    readonly staffId: string,
  ) {}
}
