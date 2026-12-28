/**
 * À la place de `xhr2`, qu'`@angular/platform-server` importe à la demande et
 * qui a besoin de Node. Le rendu ne lit rien par HTTP : il passe par le point
 * d'entrée de l'API. Un appel qui arriverait ici est donc une erreur, et le dit.
 */
export default class NoXhr {
  constructor() {
    throw new Error("Le rendu serveur ne fait pas d'appel HTTP : lire par RenderContext.");
  }
}
