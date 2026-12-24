import {
  DEV_PORTS,
  GATEWAY_SUBDOMAINS,
  PROD_FRONT_ORIGINS,
  ZONE_CLIENT_FRONT,
} from "@lfd/endpoints";

import { isClosedSurface } from "./closed-surfaces";

/**
 * Où va une requête — **la seule décision de la gateway**, isolée ici pour
 * être testable sans le monde Workers.
 *
 * Deux modes, parce que dev et prod n'ont pas la même topologie :
 *
 * - **DEV, par sous-domaine.** `pim-back.localhost:8787` → `127.0.0.1:3100`.
 *   `*.localhost` résout en loopback sans toucher `/etc/hosts`, ce qui permet de
 *   simuler des sous-domaines sans en posséder.
 * - **PROD, par PRÉFIXE DE CHEMIN** vers un *service binding*. `/api/b2b/...`
 *   part chez le Worker du backend B2B **sans passer par le réseau public**.
 *
 * ## Pourquoi le chemin en prod, alors que le sous-domaine serait plus propre
 *
 * Router par sous-domaine suppose de POSSÉDER ces sous-domaines, donc une zone
 * Cloudflare, donc un domaine. Il n'y en a aucun sur le compte. Le préfixe de
 * chemin donne le même résultat fonctionnel sur la seule adresse dont on
 * dispose — celle de la gateway elle-même — et se remplacera par des
 * sous-domaines le jour où un domaine existera, sans rien changer d'autre : les
 * backends, eux, ne verront jamais la différence (le préfixe est retiré avant
 * transmission).
 *
 * ## Pourquoi un binding et pas un `fetch()` public
 *
 * C'est TOUT l'intérêt de l'opération. Un `fetch("https://…workers.dev")`
 * ressortirait sur Internet et laisserait les backends publiquement joignables :
 * la gateway serait contournable, donc décorative. Le binding est un appel
 * interne au compte — il permet d'éteindre ensuite `workers_dev` sur les
 * backends, qui n'auront alors **plus aucune adresse publique**.
 */

/**
 * Le préfixe qui désigne un backend, retiré avant transmission.
 *
 * Il nomme le **DÉPLOYABLE**, pas une de ses surfaces. C'était `/api/b2b`, ce
 * qui désignait un domaine métier sur les quatre que `lfd-api` sert — b2b, pim,
 * ops, staff — et laissait croire qu'il existait ailleurs une autre API pour le
 * reste. La boutique ET le back-office passent par celui-ci.
 *
 * `/api/pim` a disparu quand le référentiel est devenu un module du
 * back-office (B6, B2c). La table est restée une TABLE, et c'est elle qui a
 * rendu mécanique l'ajout du deuxième déployable, `lfd-route-planner` (lot 8 bis) ;
 * `stripPrefix` garde sa garde de frontière entre eux.
 */
export const API_PREFIXES = {
  lfd: "/api/lfd",
  // Le calcul routier (`lfd-route-planner`, lot 8 bis) : appelé par l'API seule, derrière
  // un jeton que la passerelle vérifie AVANT de router (`route-planner-guard.ts`) —
  // sauf `GET|HEAD …/tiles/…`, les tuiles publiques de la carte (lot 10 ter).
  routePlanner: "/api/route-planner",
} as const;

export type BackendKey = keyof typeof API_PREFIXES;

/**
 * Le préfixe qui désigne un FRONT servi par la zone, retiré avant transmission.
 *
 * `lafoliecoffee.info/pro` était un CHEMIN, pas un sous-domaine. Depuis le
 * 2026-09-15 la boutique est à la racine (`ZONE_HOSTNAME`) et ce préfixe ne sert
 * plus qu'à RENVOYER les anciennes adresses `/pro/…` — sur la zone. Depuis le
 * 2026-10-19, `/pro` EXACT n'est plus renvoyé : c'est l'accueil pro public de la
 * boutique, servi comme n'importe quelle page de la racine. Hors zone il sert
 * encore le front en retirant le préfixe : rien n'y mène, mais rien n'y casse.
 *
 * ⚠️ Contrairement aux backends, la destination est un `fetch()` PUBLIC et non
 * un *service binding* : un projet Pages ne peut pas être la cible d'un binding.
 * L'argument de non-contournement ne s'applique pas ici — un front statique est
 * public par nature, et son adresse `pages.dev` le restera de toute façon.
 */

/**
 * L'origine du front client — **la même constante que le CORS**, et pas une
 * variable de la passerelle.
 *
 * Ce n'est pas une économie de câblage, c'est une immunité. Quand le nom d'un
 * projet Pages est déjà pris, Cloudflare suffixe son sous-domaine en silence :
 * l'adresse se lit, elle ne se devine pas. Écrite à la main à deux endroits,
 * elle finirait par diverger, et une origine absente du CORS est une panne
 * complète et silencieuse.
 */
export const PRO_FRONT_ORIGIN = PROD_FRONT_ORIGINS.b2bFront;

/**
 * Les seuls en-têtes qu'on transmet à l'hébergeur du front.
 *
 * ⚠️ Ce n'est PAS de l'hygiène, c'est ce qui empêche la boucle. Recopier la
 * requête entrante recopie son `Host` — celui de la zone — et le sous-appel
 * repart alors vers la zone, donc vers cette passerelle, indéfiniment. Le
 * runtime coupe, `fetch` lève, et on rend un 502 qui accuse l'upstream d'être
 * injoignable alors qu'il n'a jamais été appelé. Constaté en production le
 * 2026-08-27, à la première requête sur `/pro`.
 *
 * Les backends n'ont pas ce problème : ils passent par un *service binding*, qui
 * ne résout aucun DNS. Le front est le premier `fetch()` public de la
 * passerelle, et donc le premier à pouvoir se mordre la queue.
 *
 * Un hébergeur de fichiers statiques n'a de toute façon besoin de rien d'autre :
 * ni trace, ni IP client, ni cookie.
 */
export const FRONT_FORWARDED_HEADERS = [
  "accept",
  "accept-encoding",
  "accept-language",
  "user-agent",
  "if-none-match",
  "if-modified-since",
  "range",
] as const;

/** Ne garde de `headers` que ce qu'un hébergeur de fichiers statiques sait lire. */
export function frontHeaders(headers: Headers): Headers {
  const kept = new Headers();
  for (const name of FRONT_FORWARDED_HEADERS) {
    const value = headers.get(name);
    if (value !== null && value !== "") {
      kept.set(name, value);
    }
  }
  return kept;
}
export const FRONT_PREFIXES = {
  pro: "/pro",
} as const;

export type FrontKey = keyof typeof FRONT_PREFIXES;

/**
 * L'hôte de la zone, dont la **racine** sert aussi la boutique.
 *
 * Décidé par Hugo le 2026-09-15 : la boutique n'est plus seulement pro, et son
 * adresse ne doit plus le dire. La bascule s'est faite en deux déploiements :
 * d'abord la racine servie en plus de `/pro` (le front gardait `base href` à
 * `/pro/`), puis le front passé à `/` et `/pro/…` changé en redirection. Dans
 * cet ordre et pas l'inverse : un front sur la racine avant la route aurait
 * perdu tous ses assets.
 *
 * Réservé à la zone : la racine de `workers.dev` ne sert rien. Le front y
 * chargerait sous une origine absente du CORS, donc cassé, et une seconde
 * adresse de la boutique qu'aucun lien ne donne n'aide personne.
 */
export const ZONE_HOSTNAME = new URL(ZONE_CLIENT_FRONT).hostname;

/** Table dev : sous-domaine `*.localhost` → serveur local. */
const local = (port: number): string => `http://127.0.0.1:${port}`;

const DEV_ROUTES: Readonly<Record<string, string>> = {
  [`${GATEWAY_SUBDOMAINS.b2bFront}.localhost`]: local(DEV_PORTS.b2bFront),
  [`${GATEWAY_SUBDOMAINS.b2bAdminFront}.localhost`]: local(DEV_PORTS.b2bAdminFront),
  [`${GATEWAY_SUBDOMAINS.b2bBack}.localhost`]: local(DEV_PORTS.b2bBack),
};

/** Une destination résolue : soit une URL publique (dev), soit un backend interne. */
export type Target =
  | { readonly kind: "url"; readonly url: string }
  | { readonly kind: "backend"; readonly backend: BackendKey; readonly path: string }
  | { readonly kind: "front"; readonly front: FrontKey; readonly path: string }
  | { readonly kind: "redirect"; readonly path: string };

/**
 * Résout la destination d'une requête. `undefined` ⇒ rien ne répond ici.
 *
 * Un chemin qui porte `//` ne répond nulle part : chaque destination se
 * fabrique par `new URL(chemin, origine)`, qui lit `//hôte/…` comme un AUTRE
 * hôte. Servi tel quel, il faisait relayer sous la zone la page d'un site
 * quelconque, cookies compris, et `/pro//hôte` redirigeait hors du domaine.
 *
 * Une surface fermée (`closed-surfaces.ts`) non plus, quel que soit l'hôte ; le
 * développement local, par sous-domaine, l'atteint encore.
 *
 * L'ordre compte : le sous-domaine dev l'emporte, pour qu'un poste de dev garde
 * exactement le comportement d'aujourd'hui même si un chemin ressemble à un
 * préfixe d'API.
 */
export function resolveTarget(hostname: string, pathname: string): Target | undefined {
  if (pathname.includes("//")) {
    return undefined;
  }
  const devUrl = DEV_ROUTES[hostname];
  if (devUrl !== undefined) {
    return { kind: "url", url: devUrl };
  }
  for (const [backend, prefix] of entriesOf(API_PREFIXES)) {
    const path = stripPrefix(pathname, prefix);
    if (path !== undefined) {
      return isClosedSurface(path) ? undefined : { kind: "backend", backend, path };
    }
  }
  // Les fronts APRÈS les API : un préfixe d'API ne doit jamais pouvoir être
  // capté par un front, quelle que soit l'ordre d'écriture des deux tables.
  for (const [front, prefix] of entriesOf(FRONT_PREFIXES)) {
    const path = stripPrefix(pathname, prefix);
    if (path !== undefined) {
      if (hostname !== ZONE_HOSTNAME) {
        return { kind: "front", front, path };
      }
      // Sur la zone, `/pro` EXACT (barre finale admise) est une page de la
      // boutique — l'accueil pro public — depuis le 2026-10-19 (Hugo) : il part
      // au front, chemin `/pro` intact, comme toute la racine.
      if (path === "/") {
        return { kind: "front", front, path: prefix };
      }
      // Tout `/pro/…` RENVOIE vers la nouvelle adresse (étape 2 du retrait de
      // `/pro`) : les liens déjà donnés — celui de la commerciale, un favori,
      // un courriel — continuent de mener au bon écran.
      return { kind: "redirect", path };
    }
  }
  // Tout le reste de la zone part au front, chemin intact : Pages sert depuis sa
  // racine. APRÈS les API et `/pro/…`, pour qu'aucun des deux ne soit capté.
  if (hostname === ZONE_HOSTNAME) {
    return { kind: "front", front: "pro", path: pathname };
  }
  return undefined;
}

/**
 * Retire le préfixe, ou rend `undefined` si le chemin ne lui appartient pas.
 *
 * `/api/b2bxyz` ne doit PAS matcher `/api/b2b` : on exige la fin de chaîne ou un
 * `/`. Sans cette garde, deux préfixes dont l'un est le début de l'autre se
 * voleraient des requêtes — le genre de bug qui n'apparaît qu'à l'ajout du
 * DEUXIÈME backend, et qu'on ne veut pas redécouvrir ce jour-là.
 *
 * Le chemin rendu commence toujours par `/` : `/api/b2b` seul devient `/`, et
 * non la chaîne vide, qui produirait une URL invalide côté backend.
 */
function stripPrefix(pathname: string, prefix: string): string | undefined {
  if (!pathname.startsWith(prefix)) {
    return undefined;
  }
  const rest = pathname.slice(prefix.length);
  if (rest === "") {
    return "/";
  }
  return rest.startsWith("/") ? rest : undefined;
}

/** `Object.entries` typé sur une table constante (pas de `string` élargi). */
function entriesOf<T extends Record<string, string>>(table: T): [keyof T & string, string][] {
  return Object.entries(table);
}
