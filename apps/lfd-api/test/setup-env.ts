import { generateKeyPairSync, randomBytes } from "node:crypto";

/**
 * Env des tests — **le seul fichier de `test/` autorisé à lire `process.env`**
 * (allowlist explicite dans `eslint.config.mjs`). Les modules d'infra (DB, Auth)
 * échouent volontairement à l'amorçage si leur configuration manque : on la
 * fournit donc ici, une fois pour toutes les suites.
 *
 * Deux régimes, et la différence est ce qui fait tenir ce fichier :
 *
 * - `??=` — une valeur déjà présente gagne. Pour ce que la CI doit pouvoir
 *   pointer ailleurs sans toucher au code : la base, le tenant Auth0.
 * - `=` — **écrasement dur**. Pour tout ce dont le `.env` local donnerait une
 *   version DIFFÉRENTE de celle du runner : bypass d'auth, stockage objet,
 *   prestataire de paiement. Sans ça, `pnpm test` en local n'exerce pas la même
 *   application que la CI, et l'écart ne se découvre qu'après le push.
 *
 * Ajouter un réglage optionnel que le `.env` renseigne, sans l'inscrire ici,
 * recrée exactement cette panne — c'est arrivé pour Stripe.
 */

/**
 * Base **jetable** des tests e2e : le conteneur de dev (`lfd-dev-postgres`,
 * port hôte 5433), mais une db à part — `lfc_b2b_test`, jamais `lfc_pim`, pour
 * qu'un `TRUNCATE` de test ne puisse pas effacer des données de développement.
 *
 * Schéma `postgresql://` (et non `prisma+postgres://`) : c'est lui qui fait
 * basculer `PrismaService` sur l'adapter `pg` — cf. sa doc.
 */
const DEFAULT_TEST_DATABASE_URL = "postgresql://lfc:lfc@localhost:5433/lfc_b2b_test";

/**
 * Combien de workers e2e — et donc combien de bases et de buckets à provisionner.
 *
 * UNE SEULE source pour les trois : `jest.e2e.cjs` la lit pour `maxWorkers`, et
 * `setup-test-database.ts` pour savoir combien de bases créer. Deux réglages
 * séparés se désaccorderaient un jour, et ce jour-là deux workers partageraient
 * une base — exactement la panne que tout ceci existe pour empêcher.
 */
export const E2E_WORKERS = Number(process.env["E2E_WORKERS"] ?? "4");

/**
 * Où le harnais e2e écrit le coût de démarrage et d'arrêt de l'application,
 * une ligne JSON par fichier (`test/e2e-boot-log.ts`). Absent en local : rien
 * n'est écrit. Posé par la CI (2026-10-13) pour décider s'il vaut la peine de
 * partager une application entre fichiers.
 */
export const E2E_BOOT_LOG: string | undefined = process.env["E2E_BOOT_LOG"];

/**
 * Où la mesure des appels réseau dans une transaction écrit ce qu'elle voit,
 * une ligne JSON par violation (`test/network-measure.ts`,
 * `todo-reseau-hors-transaction.md`). Absent : rien n'est mesuré ni écrit.
 */
export const E2E_NETWORK_LOG: string | undefined = process.env["E2E_NETWORK_LOG"];

/**
 * **Réécrire l'instantané du golden master du chiffrage** au lieu de le
 * comparer (`test/pricing-golden-master.e2e-spec.ts`). Jamais posé par
 * défaut, ni en CI : un instantané réécrit d'office ne prouverait plus rien.
 * `LFD_GOLDEN_MASTER_WRITE=1`, une fois, quand un écart a été tranché.
 */
export const GOLDEN_MASTER_WRITE = process.env["LFD_GOLDEN_MASTER_WRITE"] === "1";

/**
 * Où la spec de comparaison des factures (`test/invoicing-compare.e2e-spec.ts`)
 * écrit les PDF qu'elle a émis, un fichier par cas. Posé par
 * `pnpm tool invoicing:compare`, qui compare ces dossiers entre deux commits.
 * Absent (la CI, un run ordinaire) : la spec émet et vérifie, sans rien écrire.
 */
export const INVOICING_COMPARE_OUT: string | undefined = process.env["LFD_INVOICING_COMPARE_OUT"];

/**
 * Le numéro du worker courant, 1..N.
 *
 * Jest pose `JEST_WORKER_ID` dans chaque worker. Hors de Jest — le script de
 * provisionnement, par exemple — il n'y a pas de worker : on prend 1.
 */
export function workerSlot(): number {
  return Number(process.env["JEST_WORKER_ID"] ?? "1");
}

/**
 * L'URL de la base d'un worker donné : le nom de base, suffixé `_w<n>`.
 *
 * 🔴 C'EST CE QUI REMPLACE `--runInBand`.
 *
 * Les suites tronquent la base entre chaque cas. Tant qu'elles la partageaient,
 * deux suites en parallèle s'effaçaient leurs fixtures l'une l'autre : un staff
 * semé par l'une n'existait plus quand l'autre l'interrogeait, le mur d'accès
 * refusait, et le 403 était PARFAITEMENT LÉGITIME — c'est ce qui rendait la
 * panne illisible. Le worker unique était la réponse ; une base par worker est
 * la même réponse, sans la file d'attente.
 *
 * Le suffixe est appliqué même à un worker seul (`_w1`) : une règle qui
 * s'applique toujours se vérifie, une règle qui ne vaut qu'au-delà de deux
 * workers ne se teste jamais dans le cas courant.
 */
function slotDatabaseUrl(base: string, slot: number): string {
  const parsed = new URL(base);
  parsed.pathname = `${parsed.pathname.replace(/\/$/u, "")}_w${String(slot)}`;
  return parsed.toString();
}

process.env["DATABASE_LFD_URL"] ??= DEFAULT_TEST_DATABASE_URL;
// Le suffixe de worker est posé APRÈS le `??=` : la CI garde le droit de
// pointer un autre serveur, elle n'a pas celui de faire partager une base.
process.env["DATABASE_LFD_URL"] = slotDatabaseUrl(process.env["DATABASE_LFD_URL"], workerSlot());
// L'écoute des estampilles vise la MÊME base jetable : sans pooler en local,
// l'adresse directe est celle de la base, et les e2e écoutent vraiment.
process.env["DATABASE_LFD_LISTEN_URL"] = process.env["DATABASE_LFD_URL"];
process.env["AUTH0_DOMAIN"] ??= "test-tenant.eu.auth0.com";
process.env["AUTH0_AUDIENCE"] ??= "https://api.test.local";

/**
 * `client_id` de la SPA boutique — **écrasement dur**, comme les bypass.
 *
 * C'est l'audience attendue d'un id_token quand quelqu'un rattache une méthode
 * de connexion. Le réglage est OPTIONNEL en production, donc un `.env` local
 * qui le renseignerait ferait vérifier les jetons contre une autre application
 * que la CI — exactement la panne Stripe décrite en tête de ce fichier, dans
 * les deux sens. La valeur est factice : aucune suite ne présente de jeton
 * réellement émis par le tenant.
 */
process.env["AUTH0_CUSTOMER_CLIENT_ID"] = "spa-boutique-de-test";

// Neutralise les **bypass d'auth de dev** qui traînent dans le `.env` local
// (impersonation client, bypass staff). Contrairement au reste, c'est un
// **écrasement dur**, pas un `??=` : les e2e doivent éprouver les VRAIS guards
// (jeton porteur = `sub` via le verifier doublé), sinon un `pnpm test` local
// n'exerce pas la même application que la CI — et un e2e d'auth y échoue avec un
// 401 trompeur. Un test qui a besoin d'un staff s'authentifie en doublant
// `AdminTokenVerifier` (cf. `admin-companies.e2e-spec.ts`).
process.env["AUTH_DEV_IMPERSONATE"] = "false";
process.env["AUTH_ADMIN_DEV_BYPASS"] = "false";

/**
 * Stockage objet des e2e : le MinIO du conteneur de dev (`lfd-dev-minio`, port
 * hôte 9100), mais un bucket **à part** — `lfc-b2b-test`, jamais celui de dev,
 * pour qu'un test qui vide le bucket n'emporte pas les pièces de travail. Même
 * raisonnement que `lfc_b2b_test` face à la base de développement.
 *
 * **Écrasement dur**, comme les bypass ci-dessus et pour la même raison : le
 * `.env` local pointe le bucket de DEV, donc un `??=` laisserait les e2e écrire
 * — et supprimer — dedans.
 */
const slot = String(workerSlot());

/**
 * **Un bucket par USAGE**, et par worker.
 *
 * Par worker, pour la RAISON EXACTE de la base : `resetStorage()` vide les
 * buckets entre deux tests, et deux workers qui les partageraient
 * s'emporteraient leurs pièces — l'échec accuserait alors une suite qui n'a rien
 * fait.
 *
 * Par usage, pour la raison qui vaut aussi en production : « chaque usage porte
 * son bucket ET ses clés — un jeton n'ouvre que le sien ». Les faire cohabiter
 * ici rendrait les e2e VERTS sur un montage que la production refuse, et c'est
 * précisément la classe de bug que ce harnais existe pour attraper — le seul
 * bout de chaîne jamais exécuté est celui qui casse en ligne.
 *
 * ⚠️ `customers` n'était pas posé du tout jusqu'au 2026-09-07. Le dépôt du bon
 * de commande étant **best-effort** — un stockage muet ne doit pas priver un
 * client de son document — son absence ne faisait rougir aucun test : le
 * rangement échouait en silence, et personne ne traversait ce chemin.
 */
const TEST_BUCKETS = {
  kbis: `lfc-b2b-test-w${slot}`,
  customers: `lfc-customers-test-w${slot}`,
  production: `lfc-production-test-w${slot}`,
} as const;

const TEST_STORAGE = {
  buckets: TEST_BUCKETS,
  endpoint: "http://localhost:9100",
  region: "auto",
  accessKeyId: "lfc",
  secretAccessKey: "lfclfclfc",
} as const;

/** Les usages de stockage qu'un e2e peut inspecter. */
export type TestStorageUsage = keyof typeof TEST_BUCKETS;

process.env["R2_ENDPOINT"] = TEST_STORAGE.endpoint;
process.env["R2_REGION"] = TEST_STORAGE.region;
process.env["R2_KBIS_BUCKET"] = TEST_BUCKETS.kbis;
process.env["R2_KBIS_ACCESS_KEY_ID"] = TEST_STORAGE.accessKeyId;
process.env["R2_KBIS_SECRET_ACCESS_KEY"] = TEST_STORAGE.secretAccessKey;
process.env["R2_CUSTOMERS_EU_BUCKET"] = TEST_BUCKETS.customers;
process.env["R2_CUSTOMERS_EU_ACCESS_KEY_ID"] = TEST_STORAGE.accessKeyId;
process.env["R2_CUSTOMERS_EU_SECRET_ACCESS_KEY"] = TEST_STORAGE.secretAccessKey;
process.env["R2_PRODUCTION_BUCKET"] = TEST_BUCKETS.production;
process.env["R2_PRODUCTION_ACCESS_KEY_ID"] = TEST_STORAGE.accessKeyId;
process.env["R2_PRODUCTION_SECRET_ACCESS_KEY"] = TEST_STORAGE.secretAccessKey;

/** La configuration de stockage des tests — lue par `test/storage.ts`. */
export function testStorageConfig(): typeof TEST_STORAGE {
  return TEST_STORAGE;
}

/**
 * Prestataire de paiement — **des valeurs factices, mais PRÉSENTES**.
 *
 * Les trois vont ensemble ou aucune (cf. `optionalStripeConfig`). Sans elles,
 * `PaymentGateway.publishableKey()` lève, et `GET /admin/companies/:id/mandate`
 * — qui renvoie cette clé pour monter l'IBAN Element — rend `500`.
 *
 * **Écrasement dur**, comme le stockage et les bypass, mais pour une raison
 * pire : l'absence ne se voyait QU'EN CI. Le `.env` local renseigne Stripe, donc
 * la suite du mandat passait ici et échouait sur le runner. C'est le symptôme le
 * plus coûteux qui soit — il n'apparaît qu'après le push, sur du code qu'on
 * croyait éprouvé.
 *
 * Aucun appel réseau n'en découle : le SDK ne se connecte qu'à l'appel d'une
 * API, et les suites qui en font une doublent `PaymentGateway` (orders,
 * admin-orders, account-alerts). Celle du mandat ne double rien du paiement —
 * son port Stripe (`MandateGateway`) a été supprimé le 2026-09-19 — et
 * traverse donc le vrai adaptateur : voulu, elle éprouve le vrai contrôleur.
 */
process.env["STRIPE_SECRET_KEY"] = "sk_test_e2e";
process.env["STRIPE_WEBHOOK_SECRET"] = "whsec_e2e";
process.env["STRIPE_PUBLISHABLE_KEY"] = "pk_test_e2e";

/**
 * Jeton interne qui protège `POST /admin/recompute` (porte machine-à-machine du
 * Cron Trigger). Posé **en dur** pour toutes les suites : sans bypass de dev, le
 * guard exige ce jeton — l'e2e du recompute le présente en réutilisant cette
 * constante plutôt qu'en touchant `process.env` (interdit hors de ce fichier).
 */
export const TEST_RECOMPUTE_TOKEN = "test-recompute-secret";
process.env["RECOMPUTE_TOKEN"] = TEST_RECOMPUTE_TOKEN;

/**
 * Le journal est **strict** dans les tests : un fait dont le type n'est pas au
 * catalogue (`@lfd/contracts/journal-facts`), ou dont la charge ne suit pas son
 * schéma, lève au lieu d'être signalé (D2 du plan
 * `documentation/journalisation/plan-phrases-du-journal.md`).
 *
 * Écrasement dur : c'est ce qui rend le catalogue exact — tout fait qu'un test
 * écrit y est confronté. Un `.env` local qui le fermerait laisserait passer un
 * type oublié jusqu'au log d'erreur de la production.
 */
process.env["JOURNAL_STRICT_FACTS"] = "true";

/**
 * Les clés de la billetterie de Folie Event — **fabriquées à chaque lancement**,
 * jamais écrites dans le dépôt : une clé commitée finirait un jour dans une
 * variable de production. Écrasement dur, comme Stripe : un `.env` local qui
 * les poserait autrement ferait signer les e2e sous d'autres clés que la CI.
 * La suite qui éprouve leur absence double les deux ports, sans toucher ici.
 */
const ticketKeys = generateKeyPairSync("ed25519");
process.env["FOLIE_EVENT_ACCESS_KEY"] = randomBytes(32).toString("base64");
process.env["FOLIE_EVENT_TICKET_KEYS"] = JSON.stringify([
  {
    kid: "e2e",
    privateKey: ticketKeys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
    publicKey: ticketKeys.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  },
]);

/**
 * Le site public de Folie Event, racine du lien « mes billets » de ses
 * e-mails : un domaine réservé, qui ne répond jamais. Écrasement dur, comme
 * les clés : les e2e lisent le lien qu'ils attendent.
 */
export const TEST_FOLIE_EVENT_SITE_URL = "https://folie-events.test";
process.env["FOLIE_EVENT_SITE_URL"] = TEST_FOLIE_EVENT_SITE_URL;

/** URL de la base de test, une fois le défaut ci-dessus appliqué. */
export function testDatabaseUrl(): string {
  return process.env["DATABASE_LFD_URL"] ?? DEFAULT_TEST_DATABASE_URL;
}

/** L'URL de la base d'un worker donné — pour le provisionnement, qui les crée toutes. */
export function testDatabaseUrlForSlot(slot: number): string {
  const base = process.env["DATABASE_LFD_URL"] ?? DEFAULT_TEST_DATABASE_URL;
  // `testDatabaseUrl()` porte déjà le suffixe du worker courant : on le retire
  // avant d'appliquer celui qu'on vise, sinon on empilerait `_w1_w2`.
  return slotDatabaseUrl(base.replace(/_w\d+$/u, ""), slot);
}

/**
 * Environnement à passer à un process enfant (la CLI Prisma) pour qu'il vise la
 * base de test et non celle du `.env`.
 */
export function testChildEnv(url: string = testDatabaseUrl()): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DATABASE_LFD_URL: url,
  };
}
