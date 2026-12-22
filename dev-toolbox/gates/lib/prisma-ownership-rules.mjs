/**
 * **Les règles pures de `prisma-model-ownership`**, sans lecture du disque —
 * ce que `dev-toolbox/__tests__/prisma-model-ownership.test.mjs` éprouve.
 *
 * Deux lectures y vivent :
 *
 * - **quand un fichier touche une table** dont le propriétaire est déclaré :
 *   par son délégué Prisma, par la relation suivie, ou par son nom en SQL —
 *   qualifié (`"public"."invoice"`) ou derrière `FROM`, `JOIN`, `UPDATE`,
 *   `INSERT INTO`, `DELETE FROM`. La chaîne `"invoice"` seule est aussi une
 *   VALEUR (un type de sujet, un type de pièce) et ne nomme pas la table ;
 * - **les clés étrangères déclarées** dans le schéma : une clé qui va d'une
 *   table d'un bloc vers celle d'un autre est une frontière franchie en base,
 *   que ni le graphe d'imports ni les requêtes ne montrent
 *   (`le-bloc-invoicing.md`, § 6).
 */

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/**
 * Le fichier nomme-t-il la table en SQL ? Les mots-clés sont en capitales :
 * une prose qui dirait « from invoice » n'est pas une requête.
 *
 * @param {string} source le source, commentaires et imports retirés
 * @param {string} table le nom de la table (`@@map`)
 */
export function namesTableInSql(source, table) {
  const name = escapeRegExp(table);
  const qualified = new RegExp(`"[a-z_0-9]+"\\s*\\.\\s*"${name}"`, "u");
  const afterKeyword = new RegExp(
    `\\b(?:FROM|JOIN|UPDATE|INSERT\\s+INTO|DELETE\\s+FROM)\\s+(?:"?[a-z_0-9]+"?\\s*\\.\\s*)?"?${name}"?(?![A-Za-z0-9_])`,
    "u",
  );
  return qualified.test(source) || afterKeyword.test(source);
}

/**
 * Le fichier touche-t-il le modèle déclaré ? Par son délégué
 * (`prisma.<modèle>`), par sa table en SQL, ou — s'il parle à Prisma — par la
 * relation suivie (`<relation>: {` dans un `select`, `include`, `where`).
 *
 * `through` : la relation par laquelle on y arrive, quand le nom seul est trop
 * courant (`entry` nomme aussi des écritures comptables). On n'accuse alors que
 * `<through>: { select: { <relation>: {`.
 *
 * @param {string} source
 * @param {string} model le délégué Prisma (`invoice`)
 * @param {{ table: string, relation: string, through?: string }} declaration
 */
export function touchesDeclared(source, model, { table, relation, through }) {
  if (new RegExp(`\\bprisma\\s*\\.\\s*${model}\\b`, "u").test(source)) {
    return true;
  }
  if (namesTableInSql(source, table)) {
    return true;
  }
  const followed = `${relation}\\s*:\\s*\\{`;
  const path =
    through === undefined
      ? followed
      : `${through}\\s*:\\s*\\{\\s*(?:select|include)\\s*:\\s*\\{\\s*${followed}`;
  return /\bprisma\b/iu.test(source) && new RegExp(`\\b${path}`, "u").test(source);
}

/** `Invoice` → `invoice` : le nom du délégué Prisma d'un modèle. */
export function delegateOf(modelName) {
  return modelName.charAt(0).toLowerCase() + modelName.slice(1);
}

/**
 * **Les clés étrangères déclarées** du schéma : chaque champ porteur d'un
 * `@relation(… fields: …)`, avec le modèle visé. Le côté sans `fields` (la
 * liste inverse) n'est pas une clé : il est ignoré.
 *
 * @param {string} schemaSource tous les `.prisma` concaténés
 * @returns {{ from: string, field: string, to: string }[]} délégués Prisma
 */
export function declaredForeignKeys(schemaSource) {
  const keys = [];
  for (const match of schemaSource.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gmu)) {
    const from = delegateOf(match[1]);
    for (const line of match[2].split("\n")) {
      const field = /^\s*(\w+)\s+(\w+)[?[\]]*\s+.*@relation\(([^)]*)\)/u.exec(line);
      if (field === null || !/\bfields\s*:/u.test(field[3])) {
        continue;
      }
      keys.push({ from, field: field[1], to: delegateOf(field[2]) });
    }
  }
  return keys;
}

/**
 * Les clés qui **traversent un propriétaire** : la table qui porte la clé et
 * celle qu'elle vise appartiennent à deux blocs. Une table sans propriétaire
 * (que personne n'écrit) ne traverse rien : la porte se tait plutôt que d'en
 * inventer un.
 *
 * @param {{ from: string, field: string, to: string }[]} keys
 * @param {Map<string, string>} ownerOf délégué → bloc propriétaire
 * @returns {{ key: string, fromBlock: string, toBlock: string }[]}
 */
export function crossingForeignKeys(keys, ownerOf) {
  return keys.flatMap(({ from, field, to }) => {
    const fromBlock = ownerOf.get(from);
    const toBlock = ownerOf.get(to);
    if (fromBlock === undefined || toBlock === undefined || fromBlock === toBlock) {
      return [];
    }
    return [{ key: `${from}.${field} → ${to}`, fromBlock, toBlock }];
  });
}

/**
 * Le verdict sur les clés qui traversent, face à la liste admise : une clé
 * neuve échoue, une entrée qui ne traverse plus échoue aussi.
 *
 * @param {{ key: string }[]} crossing
 * @param {{ key: string }[]} admitted
 */
export function judgeForeignKeys(crossing, admitted) {
  const seen = new Set(crossing.map(({ key }) => key));
  const allowed = new Set(admitted.map(({ key }) => key));
  return {
    unadmitted: crossing.filter(({ key }) => !allowed.has(key)),
    stale: [...allowed].filter((key) => !seen.has(key)),
  };
}
