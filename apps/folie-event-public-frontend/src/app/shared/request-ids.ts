/**
 * **L'identifiant d'une demande**, un par contenu. Un double appui, ou un
 * réessai après une coupure, renvoie le même : l'API ne refait rien. Un contenu
 * changé est une autre demande.
 */
export class RequestIds {
  private readonly ids = new Map<string, string>();

  idFor(content: unknown): string {
    const key = JSON.stringify(content);
    const known = this.ids.get(key);
    if (known !== undefined) {
      return known;
    }
    const fresh = crypto.randomUUID();
    this.ids.set(key, fresh);
    return fresh;
  }

  /** Demande aboutie : la même, refaite exprès, est une demande neuve. */
  forget(): void {
    this.ids.clear();
  }
}
