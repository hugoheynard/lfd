import "reflect-metadata";

/**
 * **Qui injecte quoi dans un module Nest** — l'outil des tests de porte
 * unique (`le-bloc-invoicing.md`, § 2.2) : parcourir les fournisseurs d'un
 * module et de tous ceux qu'il importe, et lire ce que chaque classe reçoit
 * au constructeur, par son type comme par un jeton `@Inject`.
 */

export type Constructor = abstract new (...args: never[]) => unknown;

function isConstructor(value: unknown): value is Constructor {
  return typeof value === "function";
}

/** Les classes fournies par un module et par ceux qu'il importe, sans doublon. */
function providedClasses(root: Constructor): ReadonlySet<Constructor> {
  const seen = new Set<unknown>();
  const classes = new Set<Constructor>();
  const visit = (module: unknown): void => {
    if (seen.has(module) || !isConstructor(module)) {
      return;
    }
    seen.add(module);
    const providers: unknown = Reflect.getMetadata("providers", module);
    const listed: readonly unknown[] = Array.isArray(providers) ? providers : [];
    for (const provider of listed) {
      const useClass: unknown =
        typeof provider === "object" && provider !== null && "useClass" in provider
          ? provider.useClass
          : provider;
      if (isConstructor(useClass)) {
        classes.add(useClass);
      }
    }
    const imports: unknown = Reflect.getMetadata("imports", module);
    const importedModules: readonly unknown[] = Array.isArray(imports) ? imports : [];
    for (const imported of importedModules) {
      visit(imported);
    }
  };
  visit(root);
  return classes;
}

/** Ce que la classe reçoit : les types du constructeur, et les jetons `@Inject`. */
function injectedInto(type: Constructor): readonly unknown[] {
  const params: unknown = Reflect.getMetadata("design:paramtypes", type);
  const tokens: unknown = Reflect.getMetadata("self:paramtypes", type);
  const tokenEntries: readonly unknown[] = Array.isArray(tokens) ? tokens : [];
  const byType: readonly unknown[] = Array.isArray(params) ? params : [];
  const byToken = tokenEntries.map((entry) =>
    typeof entry === "object" && entry !== null && "param" in entry ? entry.param : entry,
  );
  return [...byType, ...byToken];
}

/** Les noms des classes du module (et de ses imports) qui reçoivent ce jeton, triés. */
export function dependentsOf(root: Constructor, token: Constructor): readonly string[] {
  return [...providedClasses(root)]
    .filter((type) => injectedInto(type).includes(token))
    .map((type) => type.name)
    .sort();
}
