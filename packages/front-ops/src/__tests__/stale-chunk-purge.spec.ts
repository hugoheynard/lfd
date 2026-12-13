import {
  chunkImportsOf,
  failedChunkUrlOf,
  PURGE_CONCURRENCY,
  StaleChunkPurge,
  type ChunkFetch,
} from "../stale-chunk-purge.js";

const BASE = "https://lfd-backoffice.com/";

describe("failedChunkUrlOf", () => {
  it.each([
    ["Chromium", `Failed to fetch dynamically imported module: ${BASE}chunk-Bw7Xbwww.js`],
    ["Firefox", `error loading dynamically imported module: ${BASE}chunk-Bw7Xbwww.js`],
  ])("lit l'adresse du morceau dans le message %s", (_engine, message) => {
    expect(failedChunkUrlOf(new Error(message))).toBe(`${BASE}chunk-Bw7Xbwww.js`);
  });

  it("rend null quand le message ne nomme aucun morceau (Safari)", () => {
    expect(failedChunkUrlOf(new TypeError("Importing a module script failed."))).toBeNull();
    expect(failedChunkUrlOf(42)).toBeNull();
  });
});

describe("chunkImportsOf", () => {
  it("relève les imports statiques et dynamiques, sans doublon", () => {
    const source =
      'import{a as b}from"./chunk-AAA.js";import"./chunk-B_b-1.js";' +
      'const c=()=>import("./chunk-AAA.js");const d="./styles.css";';
    expect(chunkImportsOf(source, `${BASE}chunk-ROOT.js`)).toEqual([
      `${BASE}chunk-AAA.js`,
      `${BASE}chunk-B_b-1.js`,
    ]);
  });
});

function served(tree: Record<string, string>, html: readonly string[] = []) {
  const calls: { url: string; cache: string }[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fetchChunk: ChunkFetch = async (url, init) => {
    calls.push({ url, cache: init.cache });
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await Promise.resolve();
    inFlight -= 1;
    if (url.endsWith("chunk-BROKEN.js")) {
      throw new TypeError("network");
    }
    const isHtml = html.includes(url);
    return {
      ok: true,
      headers: { get: () => (isHtml ? "text/html" : "application/javascript") },
      text: async () => (isHtml ? "<html>" : (tree[url] ?? "")),
    };
  };
  return { fetchChunk, calls, maxInFlight: () => maxInFlight };
}

describe("StaleChunkPurge", () => {
  /**
   * Régression : le 2026-12-13, `/commandes` restait cassé après un
   * déploiement — un morceau importé EN PROFONDEUR gardait du HTML en cache
   * quatre heures, et un rechargement forcé ne le réécrivait pas.
   */
  it("réécrit en `cache: reload` tout l'arbre d'imports, une fois par adresse", async () => {
    const { fetchChunk, calls } = served({
      [`${BASE}chunk-ROOT.js`]: 'import"./chunk-A.js";import"./chunk-B.js";',
      [`${BASE}chunk-A.js`]: 'import"./chunk-DEEP.js";import"./chunk-B.js";',
      [`${BASE}chunk-B.js`]: 'import"./chunk-DEEP.js";',
    });
    const purged = await new StaleChunkPurge(fetchChunk).purge(`${BASE}chunk-ROOT.js`);
    expect(purged).toEqual([
      `${BASE}chunk-ROOT.js`,
      `${BASE}chunk-A.js`,
      `${BASE}chunk-B.js`,
      `${BASE}chunk-DEEP.js`,
    ]);
    expect(calls.map((c) => c.url).sort()).toEqual([...purged].sort());
    expect(calls.every((c) => c.cache === "reload")).toBe(true);
  });

  it("ne lit pas d'imports dans un HTML servi à la place du script, et survit à un échec réseau", async () => {
    const { fetchChunk, calls } = served(
      {
        [`${BASE}chunk-ROOT.js`]: 'import"./chunk-HTML.js";import"./chunk-BROKEN.js";',
        [`${BASE}chunk-HTML.js`]: 'import"./chunk-NEVER.js";',
      },
      [`${BASE}chunk-HTML.js`],
    );
    await new StaleChunkPurge(fetchChunk).purge(`${BASE}chunk-ROOT.js`);
    expect(calls.map((c) => c.url)).not.toContain(`${BASE}chunk-NEVER.js`);
    expect(calls).toHaveLength(3);
  });

  it(`ne garde pas plus de ${PURGE_CONCURRENCY} requêtes en vol`, async () => {
    const children = Array.from({ length: 20 }, (_, i) => `import"./chunk-C${i}.js";`).join("");
    const { fetchChunk, maxInFlight } = served({ [`${BASE}chunk-ROOT.js`]: children });
    await new StaleChunkPurge(fetchChunk).purge(`${BASE}chunk-ROOT.js`);
    expect(maxInFlight()).toBe(PURGE_CONCURRENCY);
  });
});
