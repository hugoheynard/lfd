/**
 * L'audience de chaque fichier, à partir de qui le lit directement et du graphe
 * de ses imports.
 *
 * Un fichier importé par un fichier lu par X est lu par X : la lecture se
 * propage le long des imports jusqu'au point fixe. C'est ce qui garantit que
 * `shared/` n'importera jamais `shop/` ni `backoffice/` — un fichier dont un
 * fichier partagé a besoin devient partagé.
 *
 * Un POINT D'ENTRÉE (baril, sous-chemin de réexport) est lu par qui l'importe,
 * mais ne transmet pas cette lecture à ce qu'il réexporte : le vérificateur a
 * déjà suivi chaque nom jusqu'au fichier qui le déclare.
 *
 * @param {Record<string, string[]>} graph fichier → fichiers qu'il importe
 * @param {Record<string, string[]>} directReaders fichier → audiences qui en importent un nom
 * @param {Record<string, string[]>} [entryReaders] point d'entrée → audiences qui l'importent
 * @param {Set<string>} [pureReexports] les fichiers qui ne font que réexporter
 *   (`shop-values`, la vitrine sans zod) : ils vivent là où vivent leurs cibles
 *   — une vitrine de valeurs partagées que seule la boutique lit reste partagée,
 *   sans quoi son paquet l'obligerait à passer par le baril qui embarque zod.
 * @returns {Record<string, "shared" | "shop" | "backoffice" | "api">} trié par chemin
 */
export function classify(graph, directReaders, entryReaders = {}, pureReexports = new Set()) {
  const readers = Object.fromEntries(
    Object.keys(graph).map((file) => [file, new Set(directReaders[file] ?? [])]),
  );
  const entryOnly = Object.fromEntries(
    Object.keys(graph).map((file) => [file, new Set(entryReaders[file] ?? [])]),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const [file, deps] of Object.entries(graph)) {
      for (const dep of deps) {
        const target = readers[dep];
        if (!target) continue;
        for (const audience of readers[file]) {
          if (!target.has(audience)) {
            target.add(audience);
            changed = true;
          }
        }
      }
    }
  }
  const audienceOf = (set) =>
    set.has("shop") && set.has("backoffice")
      ? "shared"
      : set.has("shop")
        ? "shop"
        : set.has("backoffice")
          ? "backoffice"
          : "api";
  const audience = (file) => {
    const own = audienceOf(new Set([...readers[file], ...entryOnly[file]]));
    if (!pureReexports.has(file) || readers[file].size > 0) return own;
    const targets = graph[file].map((dep) => audienceOf(readers[dep] ?? new Set()));
    return targets.length > 0 && targets.every((t) => t === "shared") ? "shared" : own;
  };
  return Object.fromEntries(
    Object.keys(readers)
      .sort()
      .map((file) => [file, audience(file)]),
  );
}
