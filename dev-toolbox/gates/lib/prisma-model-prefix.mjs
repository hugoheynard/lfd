/**
 * **Un schéma d'application préfixe ses modèles, et le préfixe dit le schéma.**
 *
 * Il n'y a qu'un client Prisma pour toute la base : ses noms de modèles sont
 * globaux, quel que soit le schéma. `pim` déclare déjà `Product` et `Category` ;
 * la Folie Shop, qui en aura aussi, les nomme `FolieShopProduct`,
 * `FolieShopCategory` (`documentation/folie-shop/plan-catalogue.md`, § 3).
 *
 * La règle tient dans les DEUX sens : un modèle du schéma sans le préfixe se
 * lirait comme un modèle du café, et un modèle préfixé rangé ailleurs ferait
 * mentir le nom sur l'endroit où vit la table.
 */
export const MODEL_PREFIX_OF_SCHEMA = {
  folie_shop: "FolieShop",
  folie_event: "FolieEvent",
};

/**
 * Les blocs `model` qui violent la règle, avec le message à afficher.
 *
 * @param {ReadonlyArray<{kind: string, name: string, schema: string | null}>} blocks
 * @param {Record<string, string>} prefixes
 */
export function modelPrefixViolations(blocks, prefixes = MODEL_PREFIX_OF_SCHEMA) {
  const violations = [];
  for (const block of blocks) {
    if (block.kind !== "model") {
      continue;
    }
    const expected = block.schema === null ? undefined : prefixes[block.schema];
    if (expected !== undefined && !block.name.startsWith(expected)) {
      violations.push({
        block,
        message:
          `model ${block.name} vit dans \`${block.schema}\` : son nom commence par ` +
          `\`${expected}\` (le client Prisma est unique, ses noms sont globaux).`,
      });
      continue;
    }
    for (const [schema, prefix] of Object.entries(prefixes)) {
      if (block.name.startsWith(prefix) && block.schema !== schema) {
        violations.push({
          block,
          message:
            `model ${block.name} porte le préfixe \`${prefix}\` mais déclare ` +
            `\`@@schema("${block.schema ?? "?"}")\` : il vit dans \`${schema}\`.`,
        });
      }
    }
  }
  return violations;
}
