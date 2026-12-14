import "dotenv/config";

import { EntityRecords } from "../src/legal-entities/channels/readings/entity-records.js";
import { seedAccounting } from "../src/dev/seeding/accounting.seed.js";
import {
  CLIENT_ENSEIGNE,
  DEFAULT_IDENTITY,
  seedClient,
  seedImpersonatedAccess,
  seedPendingCompany,
} from "../src/dev/seeding/client.seed.js";
import { seedLegalDocuments } from "../src/dev/seeding/legal-documents.seed.js";
import { seedReviewSettings } from "../src/dev/seeding/review-settings.seed.js";
import { seedStation } from "../src/dev/seeding/station.seed.js";
import { seedSubAccountStructure } from "../src/dev/seeding/sub-accounts.seed.js";
import { refuseNonLocalTarget } from "./local-target.js";
import { bootstrapHarness } from "./seed-growth/harness.js";

/**
 * **Le seed de développement** — la station, l'entité émettrice, puis le client
 * de référence.
 *
 * ```bash
 * pnpm --filter lfd-api db:seed         # la station et le client
 * pnpm --filter lfd-api seed:orders     # ses commandes, calées sur aujourd'hui
 * pnpm --filter lfd-api db:seed:reset   # ⚠️ supprime tous les AUTRES clients
 * ```
 *
 * ## Une enveloppe, pas une logique
 *
 * Ce qu'il sème vit dans `src/dev/seeding/` — c'est le back-office qui l'a
 * exigé : le bouton « recharger le jeu de données » exécute exactement les mêmes
 * fonctions, et deux corpus de développement qui divergent seraient pires que
 * pas de bouton du tout.
 *
 * 🔴 **Il boote l'application** au lieu d'ouvrir un client Prisma. Tout ce que
 * ce seed pose passe par les VRAIES commandes — déclarer une société, poser une
 * adresse, accorder un terme, activer. Écrire ces lignes en direct enjambait les
 * invariants (deux points de retrait « par défaut », constaté) et, surtout,
 * n'éprouvait rien : un corpus posé à côté des handlers ne prépare pas le
 * produit, il prépare une base qui lui ressemble.
 *
 * ## Additif, toujours
 *
 * Ce script ne supprime **rien** : ré-exécuté, il saute ce qui est déjà là et ne
 * touche à aucune saisie faite à la main. La suppression est un autre script,
 * qui porte son intention dans son nom.
 */
refuseNonLocalTarget(
  process.env["DATABASE_LFD_URL"] ?? "",
  "le seed écrit un client de développement et sa station.",
);

async function main(): Promise<void> {
  const harness = await bootstrapHarness();
  try {
    // Le mur se lit ICI, une fois : une ligne de commande EST l'adaptateur de
    // son propre instant, et `src/` n'a pas le droit d'y toucher (`clock-port`).
    const context = {
      prisma: harness.prisma,
      commands: harness.commands,
      now: new Date(),
      entities: harness.module.get(EntityRecords, { strict: false }),
    };
    await seedStation(context);
    // Après la station, avant le client : une entité émettrice ne dépend de rien,
    // mais la lire dans le journal juste après la station dit qu'elle appartient
    // au décor, pas au dossier d'un client.
    await seedAccounting(context);
    await seedReviewSettings(context);
    // Les mêmes fonctions que le bouton de rechargement, dans le même ordre :
    // deux corpus de développement qui divergent seraient pires que pas de
    // bouton du tout.
    await seedLegalDocuments(context);
    // L'identité se lit ICI, pas dans le module : `src/` n'a pas le droit de
    // toucher `process.env`, et c'est la ligne de commande qui connaît le poste.
    const client = await seedClient(context, {
      auth0Sub: process.env["SEED_AUTH0_SUB"] ?? DEFAULT_IDENTITY.auth0Sub,
      email: process.env["SEED_EMAIL"] ?? DEFAULT_IDENTITY.email,
    });
    // Le second espace pro, laissé EN COURS — les mêmes fonctions que le bouton
    // de rechargement, dans le même ordre : deux corpus qui divergent seraient
    // pires que pas de bouton du tout.
    const pendingCompanyId = await seedPendingCompany(context, client.userId);
    // Le compte d'impersonation doit voir les deux espaces, sinon on développe
    // sous un utilisateur membre de rien.
    await seedImpersonatedAccess(context, [client.companyId, pendingCompanyId]);
    // Les sous-comptes, leur STRUCTURE seulement : leur tarif et leurs
    // commandes nomment des SKU, que la base neuve n'a pas encore
    // (`pnpm seed:sub-accounts` les pose une fois le catalogue là).
    await seedSubAccountStructure(context);
    console.log(`\n✔ Base prête — ${CLIENT_ENSEIGNE} (${client.reference}) + un dossier EN COURS.`);
    console.log("  Étape suivante : pnpm --filter lfd-api seed:orders, puis seed:sub-accounts");
  } finally {
    await harness.close();
  }
}

await main();
