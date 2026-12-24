/**
 * **Réécrire en cache les morceaux qu'un déploiement a empoisonnés.**
 *
 * Sans la garde de `missing-asset.ts`, Cloudflare Pages sert un morceau absent
 * par son repli SPA (la page d'accueil, 200, `text/html`), et le domaine du
 * back-office réécrit le `Cache-Control` en quatre heures : le navigateur garde
 * ce HTML sous le nom du `.js`. Cette réécriture est le second filet, pour une
 * entrée déjà gardée. On passe par
 * `fetch(url, { cache: "reload" })` parce que c'est le seul geste qui RÉÉCRIT
 * l'entrée du cache HTTP — un rechargement de page, même forcé, laisse les
 * imports dynamiques relire l'entrée empoisonnée (constaté le 2026-12-13).
 */

/** Le nombre de requêtes de réécriture en vol en même temps. */
export const PURGE_CONCURRENCY = 6;

/** La borne du nombre de morceaux réécrits : l'arbre d'un écran en compte quelques dizaines. */
export const PURGE_MAX_CHUNKS = 300;

const CHUNK_URL_IN_MESSAGE = /(https?:\/\/[^\s"'()]+\.js)/;
const RELATIVE_CHUNK_IMPORT = /["'](\.\/chunk-[\w-]+\.js)["']/g;

/** L'adresse du morceau nommé par le message d'erreur du navigateur, s'il en nomme un. */
export function failedChunkUrlOf(error: unknown): string | null {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return CHUNK_URL_IN_MESSAGE.exec(message)?.[1] ?? null;
}

/** Les morceaux qu'un morceau importe (statiquement ou à la demande), en adresses absolues. */
export function chunkImportsOf(source: string, chunkUrl: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(RELATIVE_CHUNK_IMPORT)) {
    const relative = match[1];
    if (relative !== undefined) {
      found.add(new URL(relative, chunkUrl).href);
    }
  }
  return [...found];
}

/** Le `fetch` du navigateur, réduit à ce que la réécriture lit. */
export type ChunkFetch = (
  url: string,
  init: { readonly cache: "reload" },
) => Promise<{
  readonly ok: boolean;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

/**
 * Parcourt l'arbre d'imports depuis le morceau qui a échoué et réécrit chaque
 * entrée du cache, une fois par adresse, à {@link PURGE_CONCURRENCY} requêtes
 * en vol. Une requête qui échoue n'arrête pas les autres : on répare ce qu'on
 * peut, le rechargement qui suit dira le reste.
 */
export class StaleChunkPurge {
  constructor(private readonly fetchChunk: ChunkFetch) {}

  /** Rend les adresses réécrites, dans l'ordre de leur découverte. */
  async purge(rootUrl: string): Promise<string[]> {
    const seen = new Set<string>([rootUrl]);
    let wave = [rootUrl];
    while (wave.length > 0) {
      const next: string[] = [];
      for (let i = 0; i < wave.length; i += PURGE_CONCURRENCY) {
        const batch = wave.slice(i, i + PURGE_CONCURRENCY);
        const imports = await Promise.all(batch.map((url) => this.rewrite(url)));
        for (const url of imports.flat()) {
          if (!seen.has(url) && seen.size < PURGE_MAX_CHUNKS) {
            seen.add(url);
            next.push(url);
          }
        }
      }
      wave = next;
    }
    return [...seen];
  }

  // La réponse de `cache: "reload"` vient du réseau : on y lit les imports
  // sans seconde requête.
  private async rewrite(url: string): Promise<string[]> {
    try {
      const response = await this.fetchChunk(url, { cache: "reload" });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("javascript")) {
        return [];
      }
      return chunkImportsOf(await response.text(), url);
    } catch {
      return [];
    }
  }
}
