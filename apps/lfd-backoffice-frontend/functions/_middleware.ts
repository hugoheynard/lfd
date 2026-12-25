/**
 * **La garde des fichiers de build** : un `.js` absent de la version en ligne
 * rend 404 au lieu d'`index.html` (voir `@lfd/front-ops/missing-asset`).
 *
 * Pages n'appelle une Function que pour les adresses de `public/_routes.json` :
 * une Function neuve s'y ajoute, sans quoi elle ne tourne jamais.
 */
import { refuseHtmlForBuildAsset } from '@lfd/front-ops/missing-asset';

/** Ce que Pages fournit — décrit ici, sans `@cloudflare/workers-types`. */
interface MiddlewareContext {
  readonly request: Request;
  next(): Promise<Response>;
}

export async function onRequest(context: MiddlewareContext): Promise<Response> {
  return refuseHtmlForBuildAsset(new URL(context.request.url).pathname, await context.next());
}
