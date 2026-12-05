#!/usr/bin/env node
/**
 * Gate : **toute décision qui entre dans la résolution porte une fenêtre**.
 *
 * ## Ce qu'elle empêche, et ce que ça a coûté de l'apprendre
 *
 * Le prix se résout sur des matériaux — règles, planchers, barèmes,
 * engagements, mercuriale. Chacun est une **décision datée** : elle a commencé
 * un jour, elle finit un jour, et « que payait-il le 3 mars ? » se répond en
 * ne retenant que celles qui agissaient ce jour-là.
 *
 * Le plancher, lui, n'avait **aucune fenêtre**. L'index de sa migration
 * l'écrivait sans y voir de problème : « la résolution filtre sur la portée,
 * jamais sur la date ». Conséquence : re-poser RÉÉCRIVAIT la limite, et une
 * lecture datée appliquait les valeurs d'aujourd'hui à une période où elle
 * disait autre chose. Un plancher **relève** un prix — le mode de défaillance
 * était un prix historique **gonflé**, et rien ne le signalait.
 *
 * Il a fallu une migration de schéma, un changement de modèle d'identité et une
 * réécriture du dépôt pour le rattraper (R17, 2026-09-09). Cette porte existe
 * pour que la **sixième** famille ne coûte pas la même chose : elle échoue le
 * jour où on l'ajoute, pas six mois plus tard en cherchant autre chose.
 *
 * ## Pourquoi une porte et pas un type
 *
 * La hiérarchie du dépôt préfère l'inexprimable — et on a cherché. TypeScript
 * ne sait pas contraindre « tout champ FUTUR de cette interface » : on peut
 * typer ceux qui existent, pas obliger le prochain à suivre. Un `extends Dated`
 * sur chaque membre se contourne en ajoutant un membre qui ne l'a pas, sans
 * qu'une ligne rougisse.
 *
 * C'est donc le cran d'en dessous, assumé : **refusé par la CI**. Le
 * contournement demande de modifier ce fichier, ce qui se voit en relecture.
 *
 * ## Ce qu'elle lit
 *
 * Les champs de `PricingMaterials`, et pour chacun le type de ses éléments. Le
 * fichier qui déclare ce type doit prononcer `validFrom`. Elle ne juge pas la
 * résolution elle-même — `isInForce` est éprouvé par les tests ; elle juge la
 * **forme des matériaux**, qui est ce qu'on oublie.
 *
 * ⚠️ Elle s'arrête au fichier, et {@link declaringFile} dit pourquoi et ce que
 * ça laisse passer.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const B2B = join(ROOT, "apps", "lfd-api", "src", "lafoliecoffee");
const DOMAIN = join(B2B, "pricing", "domain");
const MATERIALS = join(DOMAIN, "pricing-materials.ts");

/**
 * Les familles qu'on **sait** ne pas dater, avec leur raison.
 *
 * Vide, et c'est le but : une exception ici est une décision, pas un oubli. Y
 * inscrire quelque chose demande d'écrire pourquoi la question « qu'est-ce qui
 * s'appliquait à cette date ? » n'a pas de sens pour cette famille.
 */
const EXEMPT = new Map();

const source = readFileSync(MATERIALS, "utf8");
const blockStart = source.indexOf("export interface PricingMaterials {");
const block = source.slice(
  blockStart,
  source.indexOf("\n}", source.indexOf("export interface PricingMaterials {")),
);

// `readonly rules: ScopeIndex<PriceRule>;` → { field: "rules", type: "PriceRule" }
// `readonly commitments: readonly VolumeCommitment[];` → "VolumeCommitment"
// `readonly mercuriale: CompanyMercuriale | null;` → "CompanyMercuriale"
const FIELD = /readonly\s+(\w+)\s*:\s*([^;]+);/g;
const families = [];
for (const match of block.matchAll(FIELD)) {
  const [, field, declared] = match;
  const type = declared
    .replace(/ScopeIndex<([^>]+)>/, "$1")
    .replace(/readonly\s+([\w]+)\[\]/, "$1")
    .replace(/\s*\|\s*null/, "")
    .trim();
  families.push({ field, type, line: lineAt(source, blockStart + match.index) });
}

if (families.length === 0) {
  console.error(`\n${FAIL} dated-decisions : aucun matériau lu — la forme a changé.\n`);
  process.exit(1);
}

/**
 * Les fichiers d'ÉTAT qu'un agrégat importe pour rester sous trois cents
 * lignes : sa fenêtre y est déclarée, et la porte les lit avec lui. Nommés un
 * par un, pas déduits — c'est ce qui garde la porte lisible d'un coup d'œil.
 */
const COMPANIONS = {
  "pricing/domain/entities/company-mercuriale.ts": [
    "pricing/domain/entities/company-mercuriale-state.ts",
  ],
};

const undated = [];
for (const { field, type, line } of families) {
  if (EXEMPT.has(field)) {
    continue;
  }
  // Le type est déclaré quelque part sous `domain/` : on cherche sa déclaration
  // et on regarde si elle porte `validFrom`. Volontairement littéral — une
  // recherche qui suivrait les `extends` rendrait la porte plus faible à lire
  // qu'à contourner.
  const declaring = declaringFile(type);
  if (declaring === null) {
    undated.push({ field, type, line, why: "déclaration introuvable sous domain/" });
  } else if (!/readonly\s+validFrom\s*:/.test(declaring)) {
    undated.push({ field, type, line, why: "aucune fenêtre" });
  }
}

/**
 * Le fichier qui **déclare** ce type, ou `null`.
 *
 * La porte s'arrête au fichier, délibérément. Suivre les `extends` — la
 * mercuriale porte sa fenêtre dans `CompanyMercurialeDraft`, dont son état
 * hérite — demanderait de résoudre des types, c'est-à-dire de refaire `tsc` en
 * moins bien. Une porte qu'on ne peut pas lire d'un coup d'œil finit désactivée,
 * pas corrigée.
 *
 * Ce qu'elle attrape donc : une famille dont **le fichier entier** ne prononce
 * jamais `validFrom`. C'est exactement le cas du plancher jusqu'au 2026-09-09,
 * et c'est le seul qu'on ait jamais eu. Ce qu'elle laisserait passer : une
 * famille dont un type voisin porte la fenêtre sans qu'elle-même l'ait. Dit ici
 * plutôt que sous-entendu — une porte qui promet plus qu'elle ne tient est pire
 * qu'une porte étroite.
 */
function readCompanion(file) {
  return readFileSync(join(B2B, file), "utf8");
}

function declaringFile(type) {
  const files = [
    "pricing/domain/price-rule.ts",
    "pricing/domain/volume-ladder.ts",
    "pricing/domain/volume-commitment.ts",
    "pricing/domain/entities/company-mercuriale.ts",
    "pricing/domain/entities/pricing-floor.ts",
    // ▸ LES PROMOTIONS (plan des promotions, L3, armé le 2026-10-30 AVANT
    //   qu'elles entrent dans `PricingMaterials` au lot L5) : leurs termes et
    //   leur fenêtre (`PromotionTerms`, `PromotionWindow`) sont déclarés ici.
    //   Le type que L5 placera dans les matériaux devra y être déclaré, ou y
    //   être ajouté — la porte ne suit pas les `extends` (cf. plus haut).
    "promotions/domain/promotion-terms.ts",
    // ▸ Entrées dans `PricingMaterials` au lot L5 (2026-10-30) : le modèle de
    //   lecture que la chaîne reçoit, `LivePromotion`, porte sa fenêtre.
    "promotions/domain/live-promotion.ts",
  ];
  const heads = [`interface ${type} `, `type ${type} =`, `class ${type} `];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(join(B2B, file), "utf8");
    } catch {
      continue;
    }
    if (heads.some((head) => text.includes(head))) {
      return [text, ...(COMPANIONS[file] ?? []).map((companion) => readCompanion(companion))].join(
        "\n",
      );
    }
  }
  return null;
}

if (undated.length > 0) {
  console.error(`\n${FAIL} dated-decisions\n`);
  for (const { field, type, line, why } of undated) {
    flag({ file: MATERIALS, line, message: `PricingMaterials.${field} → ${type} : ${why}` });
  }
  console.error(
    "\n  Une décision qui entre dans la résolution doit porter `validFrom` (et\n" +
      "  `validTo`), sans quoi une lecture datée lui applique les valeurs\n" +
      "  d'AUJOURD'HUI. C'est ce que le plancher faisait jusqu'au 2026-09-09 : il\n" +
      "  relève un prix, donc il rendait un prix historique gonflé, en silence.\n",
  );
  process.exit(1);
}

console.log(
  `${OK} dated-decisions : les ${String(families.length)} familles de la résolution portent\n` +
    `  leur fenêtre — ${families.map((f) => f.type).join(", ")}.`,
);
