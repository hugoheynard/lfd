/**
 * **Un fichier de build absent rend 404, jamais la page d'accueil.**
 *
 * Cloudflare Pages répond à toute adresse inconnue par `index.html` en 200 :
 * c'est ce qui fait marcher les adresses profondes, et c'est faux pour un
 * morceau de l'application. Pendant une mise en ligne, le navigateur gardait
 * cette page sous le nom du `.js` (quatre heures sur le domaine du
 * back-office) et l'écran restait blanc. `StaleChunkPurge` ne peut rien au
 * démarrage : il fait partie de l'application qui ne se charge pas.
 *
 * Fonction pure, sans Angular : elle tourne dans les Pages Functions des deux
 * fronts (`functions/_middleware.ts`), d'où sa porte `./missing-asset`, à part
 * de l'index du paquet.
 */

/** Les fichiers qu'`ng build` nomme par leur empreinte — les mêmes que `public/_routes.json`. */
const BUILD_ASSET = /^\/(?:(?:chunk|main|styles|polyfills|worker)-[^/]+\.(?:js|css)|media\/[^/]+)$/;

/** Rend la réponse telle quelle, sauf la page d'accueil servie à la place d'un fichier de build. */
export function refuseHtmlForBuildAsset(pathname: string, response: Response): Response {
  const type = response.headers.get("content-type") ?? "";
  if (!BUILD_ASSET.test(pathname) || !type.includes("text/html")) {
    return response;
  }
  return new Response("Fichier absent de la version en ligne.", {
    status: 404,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
