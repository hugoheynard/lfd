/**
 * **Les sociétés qu'une personne gère**, telles qu'une requête les porte.
 *
 * C'est le mur du bloc (`documentation/folie-event/plan-e1.md`, § 6). Tout port
 * qui lit ou écrit une donnée de société en prend un : l'oublier ne compile
 * pas. Il se fabrique par `CompanyAccess.scope()`, et aucun périmètre « tout
 * voir » n'existe.
 *
 * Un périmètre vide est normal : il ne montre rien.
 */
export class CompanyScope {
  readonly #companies: ReadonlySet<string>;

  private constructor(companies: ReadonlySet<string>) {
    this.#companies = companies;
  }

  /** Réservé à `CompanyAccess` : un périmètre vient d'un accès, jamais d'une liste. */
  static ofAccess(access: { readonly companyIds: ReadonlySet<string> }): CompanyScope {
    return new CompanyScope(new Set(access.companyIds));
  }

  includes(legalEntityId: string): boolean {
    return this.#companies.has(legalEntityId);
  }

  /** Pour le `where` : `legal_entity_id IN (…)`. Vide, la requête ne rend rien. */
  get legalEntityIds(): readonly string[] {
    return [...this.#companies];
  }
}
