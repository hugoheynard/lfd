/**
 * Harnais des tests **e2e** : une app NestJS complète devant un **vrai**
 * Postgres jetable et un **vrai** stockage objet jetable (MinIO, qui parle S3
 * comme R2).
 *
 * Ce qui est réel — tout ce qui peut mentir autrement : le module applicatif
 * entier (guard global compris), le filtre d'erreurs de `main.ts`, le client
 * Prisma, le schéma issu des migrations, les contraintes SQL, les transactions.
 * Un e2e avec Prisma stubbé ne prouve rien de tout ça : ni qu'une colonne
 * existe, ni qu'un `unique` tient, ni qu'un `where` filtre vraiment (cf.
 * `CLAUDE.md` §5).
 *
 * La **seule** frontière doublée est la vérification de signature Auth0 : elle
 * exige un tenant distant et des clés privées, et ce n'est pas elle qu'un e2e
 * cherche à éprouver. Le stub est volontairement trivial — **le jeton porteur
 * EST le `sub`** :
 *
 * ```ts
 * await ctx.get("/me").set("Authorization", `Bearer ${sub}`).expect(200);
 * ```
 *
 * Un jeton préfixé `invalid` simule une signature refusée. Tout le reste du
 * cycle d'accès (compte inconnu, inactif, désactivé en cours de route) se joue
 * en **base**, ce qui est précisément le design DB-autoritaire à vérifier.
 *
 * Prérequis : `pnpm dev:infra` (Postgres + MinIO) puis `pnpm db:test:setup`
 * (base créée + migrée). Sans ça, `bootstrapE2e` échoue avec le message qui dit
 * quoi lancer.
 */

import type { INestApplication, Type } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import type { App } from "supertest/types";

import { AppModule } from "../src/appBootstrap/app.module.js";
import { requestContextMiddleware } from "../src/platform/context/request-context.middleware.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { seeingTotals } from "./seen-total-agent.js";
import { AccessTokenVerifier } from "../src/platform/auth/access-token.verifier.js";
import { BackgroundWork } from "../src/platform/events/background-work.js";
import { PrismaService } from "../src/platform/database/prisma.service.js";
import { AppErrorFilter } from "../src/platform/shared/http/app-error.filter.js";
import type { VerifiedToken } from "../src/platform/auth/principal.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { PublicShelfFlagMemory } from "../src/lafoliecoffee/catalog/application/public-shelf-flag-memory.js";
import { CachedPublishedMailCopyReader } from "../src/mail/copy/infrastructure/cached-published-mail-copy.reader.js";
import { CachedPublishedShopCopyReader } from "../src/lafoliecoffee/shop-copy/infrastructure/cached-published-shop-copy.reader.js";
import { StaffAuthorIndex } from "../src/staff/directory/infrastructure/staff-author-index.js";
import { StaffAccessResolver } from "../src/platform/auth/staff-access.resolver.js";
import { prismaSchemaSource } from "../src/platform/database/prisma-schema-source.js";
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import { testDatabaseUrl } from "./setup-env.js";
import { waitForDatabase } from "./database-readiness.js";
import { assertMigrationsUnchanged } from "./migration-drift.js";
import { armSessionTimeouts, watchStall } from "./database-stall.js";
import { drainOrExplain } from "./drain-guard.js";
import { startNetworkMeasure } from "./network-measure.js";
import {
  forbidOutboundFetch,
  OfflineEstablishmentDirectory,
  OfflineMarketDirectory,
} from "./offline-network.js";
import { EstablishmentDirectory } from "../src/lafoliecoffee/account/domain/ports/establishment-directory.js";
import { MarketDirectory } from "../src/lafoliecoffee/growth/domain/ports/market-directory.js";
import { BootStopwatch } from "./e2e-boot-log.js";
import { ensureTestBucket, resetStorage } from "./storage.js";
import { StampedCaches } from "../src/platform/cache/stamped-caches.js";
import { seedE2eCatalog } from "./catalog-fixture.js";
import { CachedPrincipalResolver } from "../src/lafoliecoffee/account/infrastructure/cached-principal.resolver.js";
import { CatalogueSnapshotStore } from "../src/lafoliecoffee/catalog/infrastructure/catalogue-snapshot/catalogue-snapshot.store.js";
import { resetRolesToSeed } from "../src/dev/seeding/roles.seed.js";

/**
 * Corps de réponse **typé**.
 *
 * `response.body` est `any` chez supertest, ce qui contamine tout le test — et
 * `any` est proscrit (CLAUDE.md §6). L'assertion est légitime ici : la forme
 * attendue est précisément ce que le test s'apprête à vérifier, et une réponse
 * qui ne la respecte pas fera échouer l'assertion juste après.
 */
export function jsonBody<T>(response: request.Response): T {
  return response.body as T;
}

/** Préfixe d'un jeton que le verifier doublé refuse (signature invalide/expirée). */
const INVALID_TOKEN_PREFIX = "invalid";

/**
 * Verifier doublé : il ne vérifie aucune signature, il **déclare** que le
 * porteur est le `sub` qu'il transporte. C'est le seul point où l'e2e triche.
 */
const stubVerifier = {
  verify(token: string): Promise<VerifiedToken> {
    if (token.startsWith(INVALID_TOKEN_PREFIX)) {
      return Promise.reject(new Error("signature refusée (stub e2e)"));
    }
    return Promise.resolve({ subject: token, scopes: [] });
  },
};

/** Ce qu'une suite e2e manipule. */
export interface E2eContext {
  readonly app: INestApplication<App>;
  /** Client Prisma de l'app — pour semer et pour relire ce que l'API a écrit. */
  readonly prisma: PrismaService;
  /** Requête HTTP anonyme (sans en-tête `Authorization`). */
  readonly http: () => request.Agent;
  /** Requête HTTP authentifiée en tant que `sub` (le jeton EST le `sub`). */
  readonly asSub: (sub: string) => request.Agent;
  /**
   * Attend que le travail lancé **hors requête** soit fini (abonnés du journal,
   * évaluation d'alertes). À appeler avant de relire ce que l'API a provoqué
   * indirectement : sans ça, on lit une table que le handler n'a pas encore
   * écrite, et le test échoue une fois sur deux — pour de mauvaises raisons.
   */
  readonly drain: () => Promise<void>;
  /** Vide toutes les tables métier. À appeler entre les tests. */
  readonly reset: () => Promise<void>;
  readonly close: () => Promise<void>;
}

/**
 * Rlocation d'un provider pour la durée d'une suite.
 *
 * Réservé aux frontières **sortantes** qu'un e2e n'a pas à éprouver (un service
 * distant tiers). Doubler un provider interne — un repository, un handler — ferait
 * retomber la suite dans le test d'intégration, et lui ferait perdre ce qu'elle
 * seule prouve : que le vrai SQL passe.
 */
export interface E2eOverride {
  readonly token: unknown;
  readonly value: unknown;
}

export interface E2eOptions {
  readonly overrides?: readonly E2eOverride[];
  /**
   * Modules AJOUTÉS à côté de l'`AppModule` — pour une sonde que seul l'e2e
   * déclare (un abonné durable de test, par ex.). Ils ne remplacent rien.
   */
  readonly imports?: readonly Type[];
}

/**
 * Surveille une étape lourde d'une suite (le semis d'un `beforeAll`) : la base
 * du worker est photographiée si l'étape tarde ou échoue (`database-stall.ts`).
 */
export function watchSeed<T>(label: string, step: () => Promise<T>): Promise<T> {
  return watchStall(testDatabaseUrl(), label, step);
}

/** Boote l'app e2e et vérifie que la base de test est bien joignable et migrée. */
export async function bootstrapE2e(options: E2eOptions = {}): Promise<E2eContext> {
  const stopwatch = new BootStopwatch();
  // Avant le boot : `app.init()` interroge déjà la base, et quatre workers qui
  // démarrent ensemble peuvent la trouver pas encore prête (cf. le fichier).
  await waitForDatabase(testDatabaseUrl());
  // Une migration modifiée après application laisse le brouillon en base, et
  // le résultat d'une suite dépend alors de l'ordre des autres (2026-10-30).
  await assertMigrationsUnchanged(testDatabaseUrl());
  // Avant le boot, pour que le pool de l'application en hérite : une attente de
  // verrou devient une erreur nommée en 30 s, pas un hook muet (2026-10-26).
  await armSessionTimeouts(testDatabaseUrl());
  const builder = Test.createTestingModule({ imports: [AppModule, ...(options.imports ?? [])] })
    .overrideProvider(AccessTokenVerifier)
    .useValue(stubVerifier)
    // 🔴 SECONDE frontière doublée du harnais, après la signature Auth0, et
    // pour la même raison : R2 est un tiers distant à jetons, et ce n'est pas
    // ce qu'un e2e éprouve. Tout le reste du chemin de dépôt reste le vrai —
    // validation des octets, mesure des dimensions, inscription, fait
    // journalisé.
    //
    // Posée par DÉFAUT depuis le 2026-09-23 : une fiche ne peut plus porter
    // qu'une image déposée, donc une suite qui ne sait pas déposer ne sait
    // plus rien illustrer. Sans ce double, chaque fichier aurait fabriqué sa
    // ligne de bibliothèque à la main — c'est-à-dire aurait contourné
    // précisément la règle qu'on vient de poser.
    .overrideProvider(MediaStore)
    .useValue(new InMemoryMediaStore())
    // TROISIÈME frontière doublée : l'API publique des entreprises. Appelée
    // en tâche de fond à chaque société déclarée, elle a figé des hooks
    // quatre minutes en CI (2026-10-26, `test/offline-network.ts`).
    .overrideProvider(EstablishmentDirectory)
    .useValue(new OfflineEstablishmentDirectory())
    .overrideProvider(MarketDirectory)
    .useValue(new OfflineMarketDirectory());
  forbidOutboundFetch();

  for (const override of options.overrides ?? []) {
    builder.overrideProvider(override.token).useValue(override.value);
  }

  const moduleRef = await builder.compile();
  stopwatch.mark("compile");

  // Typé `App` (le serveur HTTP sous-jacent) plutôt que `any` : c'est ce que
  // supertest attend, et ça évite de propager de l'`any` dans le harnais.
  // `rawBody: true` comme `main.ts` : les webhooks signés (Stripe, Resend)
  // vérifient la signature sur les OCTETS EXACTS. Sans cette option, `rawBody`
  // est absent, toute signature échoue, et la suite éprouverait une application
  // qui n'est pas celle qu'on déploie — en donnant raison au code pour de
  // mauvaises raisons.
  const expressApp = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
  const app: INestApplication<App> = expressApp;
  // Même middleware d'ingress que `main.ts` : pose le RequestContext (instant +
  // traceId + acteur) autour de chaque requête. Sans lui, le journal d'événements
  // testerait une autre application (acteur toujours `system`).
  app.use(requestContextMiddleware);
  // Même analyseur `text/plain` que `main.ts` : la mesure d'audience arrive
  // par `sendBeacon`, en texte.
  expressApp.useBodyParser("text", { limit: "16kb" });
  // Même filtre global que `main.ts` : sinon les e2e verraient des 500 là où la
  // prod renvoie 400/404/409, et testeraient une autre application.
  app.useGlobalFilters(new AppErrorFilter());
  await app.init();
  stopwatch.mark("init");
  // La mesure des appels réseau dans une transaction, si `E2E_NETWORK_LOG`
  // est posé (`test/network-measure.ts`) ; sinon, rien.
  const networkMeasure = startNetworkMeasure(app);

  const prisma = app.get(PrismaService);
  const background = app.get(BackgroundWork);
  await assertDatabaseReady(prisma);
  await ensureTestBucket();
  stopwatch.mark("dbReady");

  // 🔴 On ÉCOUTE UNE FOIS, sur une adresse fixe pour toute la suite.
  //
  // `request.agent(app.getHttpServer())` faisait écouter puis refermer le
  // serveur à chaque agent, sur un port éphémère différent. Entre la lecture de
  // l'adresse et la connexion, il existe une fenêtre où le port est relâché — et
  // un autre service local peut l'avoir repris. La requête part alors chez
  // quelqu'un d'autre et rend un statut que l'application ne pourrait pas
  // produire : un `301` sur `/me`, un `403` sur un administrateur qu'on vient de
  // semer.
  //
  // C'est ce qui donnait au flake inter-suites son allure de hasard : une suite
  // différente à chaque passage, toujours verte quand on la rejoue seule, et des
  // symptômes qui n'accusaient jamais la bonne cause.
  // On lie explicitement `127.0.0.1` : sans hôte, Node écoute aussi en IPv6 et
  // `getUrl()` rend alors `http://[::1]:…`, que superagent résout autrement.
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();
  stopwatch.mark("listen");
  stopwatch.ready();

  const server = (): request.Agent => request.agent(baseUrl);
  const as = (sub: string) => (): request.Agent => server().set("Authorization", `Bearer ${sub}`);

  return {
    app,
    prisma,
    // Les passations sans total vu le confirment (lot T3, `seen-total-agent.ts`).
    http: () => seeingTotals(server(), server),
    asSub: (sub) => seeingTotals(as(sub)(), as(sub)),
    // On **draine avant de vider**. Une évaluation lancée sur `order.placed`
    // tourne hors de la requête HTTP : sans cette attente, elle peut écrire
    // APRÈS le `TRUNCATE`, et son alerte réapparaît alors dans le test suivant —
    // un échec qui accuse le mauvais test, une fois sur sept.
    // Le bucket est vidé avec les tables, et pour la même raison : une pièce
    // laissée par un test serait visible du suivant.
    drain: () => drainOrExplain(background, prisma, "drain()"),
    reset: () =>
      stopwatch.timeReset(async () => {
        await drainOrExplain(background, prisma, "reset() avant de vider");
        await truncateAll(prisma);
        // Le registre des contextes est du VOCABULAIRE, pas de la donnée de test :
        // il est posé par migration, et une base qu'un `TRUNCATE` d'avant cette
        // règle a vidée ne le retrouverait jamais — `migrate deploy` ne rejoue pas
        // une migration déjà appliquée. On le garantit donc à chaque remise à zéro.
        await ensureSalesContexts(prisma);
        // Les rôles sont semés par migration, comme les contextes de vente, et le
        // `TRUNCATE` les emporte de la même façon. Depuis le 2026-09-26, le
        // résolveur d'accès LES LIT (`plan-roles-lus-en-base.md`) : leur absence
        // retirerait toutes leurs permissions à tous les comptes de test — un 403
        // partout, qui accuserait le mur au lieu du harnais. Ils sont remis AVANT
        // l'opérateur des suites, que la clé étrangère `role_key` y rattache.
        await ensureStaffRoleDefinitions(prisma);
        // La source du calcul des promotions est posée par migration (à
        // `promotions` depuis la bascule, seule valeur admise depuis L12) et le
        // `TRUNCATE` l'emporte : remise ici, pour que son absence ne soit
        // jamais un état que le calcul rencontre.
        await ensurePromotionsSource(prisma);
        // L'estampille du principal est posée par migration, et le `TRUNCATE`
        // l'emporte : remise ici (qui-est-le-client.md, « Le harnais e2e »). Le
        // déclencheur la recréerait à la première écriture, mais à 1 — un
        // numéro qu'un principal gardé par la suite d'avant peut porter : la
        // mémoire du résolveur est vidée plus bas, pour cette raison.
        await ensurePrincipalStamp(prisma);
        // Les familles d'activité sont semées par migration, et le `TRUNCATE`
        // les emporte : remises ici, sinon la coupe « Activité » n'aurait que
        // ses deux cases fixes.
        await ensureActivityFamilies(prisma);
        // Les trois versions par contexte, pour la même raison
        // (le-catalogue-en-memoire.md, § 2.2, § 11, lot M1a) : REMISES à
        // 0, pas seulement recréées — le semis du catalogue, plus bas, les
        // fait monter depuis 0 à chaque remise. La mémoire de l'instantané est
        // vidée plus bas (M1b) : un morceau gardé sous un numéro que cette
        // remise fait revenir serait resservi à la suite suivante.
        await resetContextVersions(prisma);
        // Le référentiel d'allergènes est posé par migration, comme les contextes
        // de vente, et préservé par le `TRUNCATE` pour la même raison. Ne reste
        // donc qu'à effacer ce qu'un TEST y aurait ajouté.
        await purgeHouseAllergens(prisma);
        await seedE2eStaff(prisma);
        // Le catalogue est désormais l'autorité de prix du checkout : sans lui,
        // toute suite qui commande passerait au vert sur un catalogue vide.
        await seedE2eCatalog(prisma);
        // La résolution d'accès garde un cache court par `sub` : sans cet oubli,
        // le test suivant travaillerait avec l'id d'une fiche qu'on vient d'effacer.
        app.get(StaffAccessResolver).forgetAll();
        // L'index des auteurs, pour la même raison : il garderait le nom d'une
        // fiche effacée, ou celui qu'une suite a changé en base dans son dos.
        app.get(StaffAuthorIndex).forgetAll();
        // Le principal client, gardé sous l'estampille que le `TRUNCATE` fait
        // revenir en arrière : sans cet oubli, deux suites partageraient un principal.
        app.get(CachedPrincipalResolver).forget();
        // L'instantané du catalogue, pour la même raison : ses numéros viennent
        // d'être remis à 0, puis le semis les a fait remonter — peut-être au
        // numéro sous lequel la suite d'avant avait gardé SON catalogue.
        app.get(CatalogueSnapshotStore).forget();
        // 🔴 Et les matériaux de prix, pour la MÊME raison — mais avec un piège en
        // plus. En production, le cache est vidé par `PricingActWriter`, passage
        // obligé de toute écriture tarifaire. Les suites, elles, sèment leurs
        // règles **directement en base** (`ctx.prisma.priceRule.create`) : ce
        // chemin-là ne le vide pas, et le `TRUNCATE` ci-dessus non plus.
        //
        // Sans cet oubli, une suite tarifierait avec les règles de la précédente
        // — vertes ou rouges au hasard de l'ordre d'exécution.
        app.get(PricingMaterialsCache).invalidate();
        // Les textes publiés de la boutique, gardés en mémoire sous leur version :
        // le `TRUNCATE` fait revenir la version à 0, et une langue gardée sous
        // l'ancienne serait resservie à la suite suivante.
        app.get(CachedPublishedShopCopyReader).forget();
        // Les textes d'e-mails publiés, pour la même raison.
        app.get(CachedPublishedMailCopyReader).forget();
        // L'état du drapeau du rayon public, gardé 5 s par instance : une suite
        // qui l'allume par son double, sans passer par l'interrupteur, lirait
        // sinon l'état « éteint » mémorisé par le test d'avant (vu le
        // 2026-11-04 sur shop-catalogue et shop-featured).
        app.get(PublicShelfFlagMemory).forget();
        // Tous les caches sous estampille, en un appel : le `TRUNCATE` vide
        // `cache_stamps`, et un numéro qui revient resservirait la réponse
        // gardée par la suite d'avant.
        await app.get(StampedCaches).forgetAll();
        await resetStorage();
      }),
    // 🔴 On draine avant de FERMER, pour la même raison qu'avant de vider — et
    // c'est le cas le plus vicieux des deux.
    //
    // Une suite qui se termine avec du travail en vol ferme son application ;
    // la promesse, elle, continue et écrit dans la base PARTAGÉE pendant que la
    // suite suivante tourne. Celle-ci a bien drainé — mais son propre traqueur,
    // qui ne sait rien de l'application précédente. Résultat : une ligne
    // apparaît de nulle part, dans une suite qui n'a rien demandé, et l'échec
    // accuse un test innocent. `--forceExit` achève de rendre la chose muette.
    //
    // C'est le flake inter-suites : une suite différente à chaque passage,
    // toujours verte quand on la rejoue seule.
    close: () =>
      stopwatch.timeClose(async () => {
        await drainOrExplain(background, prisma, "close() avant de fermer");
        await app.close();
        networkMeasure.stop();
      }),
  };
}

/**
 * Le `sub` sous lequel les suites admin appellent l'API. Les stubs de
 * `AdminTokenVerifier` le renvoient tous ; l'annuaire lui répond.
 */
/**
 * Une date située `days` jours avant MAINTENANT, en ISO.
 *
 * ⚠️ À utiliser partout où la règle testée lit une fenêtre glissante. Le
 * scoring des leads compare deux fenêtres de 14 jours ancrées à `now` : une
 * date absolue dans la fixture y est une BOMBE À RETARDEMENT — le test passe
 * jusqu'au jour où le calendrier franchit le seuil, puis échoue sans qu'une
 * ligne de code ait bougé. Constaté le 2026-08-29 : une commande semée au
 * 2026-08-15 est sortie de la fenêtre, le lead est devenu `dormant`, et deux
 * suites vertes la veille sont passées au rouge.
 *
 * Ce que la fixture veut dire, c'est « il a commandé récemment » — pas « il a
 * commandé le 15 août ». On écrit donc l'intention.
 */
export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * L'instant d'une commande **passée il y a `days` jours, à 10 h de Paris**.
 *
 * {@link daysAgo} garde l'heure qu'il est : lancé à 23 h 25, il passait la
 * commande de la veille à 23 h 25, après l'heure limite, et la passation
 * refusait (`usual-suggestions`, `bought-with`, rouges le 2026-10-25 au soir
 * sur du code inchangé). Une passation se date donc à une heure de jour.
 */
export function placedDaysAgo(days: number): string {
  const day = addDays(instantToLocal(new Date()).day, -days);
  const instant = localToInstant(day, PLACED_AT_TIME);
  if (instant === null) {
    throw new Error(`Instant de passation introuvable : ${day} ${PLACED_AT_TIME}`);
  }
  return instant.toISOString();
}

/** 10 h : avant toute heure limite plausible, et jamais dans un changement d'heure. */
const PLACED_AT_TIME = "10:00";

/**
 * Un **jour de service** à venir, au format `AAAA-MM-JJ`. Par défaut dans une
 * semaine.
 *
 * Le pendant de {@link daysAgo} pour ce qu'une commande demande. Une constante
 * en dur — `"2026-09-01"` a vécu dans sept suites — n'est pas seulement une date
 * qui vieillit : depuis que l'**heure limite de commande** est opposée à la
 * passation (2026-09-04), un jour de service est **comparé à l'horloge**. Une
 * date figée dans le passé attend qu'une suite sème une règle pour devenir un
 * refus que rien dans le diff n'expliquera.
 *
 * Une semaine plutôt qu'un jour : ça laisse de la place sous n'importe quelle
 * règle plausible (`daysBefore` va jusqu'à 14, mais aucune fixture ne va si
 * loin), et ça reste lisible comme « une commande pour la semaine prochaine ».
 */
export function serviceDay(inDays = 7): string {
  // Le jour de PARIS, pas le jour UTC : entre minuit et 2 h, l'UTC est encore
  // la veille, et `serviceDay(0)` désignait hier — une commande « pour
  // aujourd'hui » tombait sous l'heure limite (order-cutoffs, rouge le
  // 2026-10-13 à 00:16 sur du code inchangé).
  return addDays(instantToLocal(new Date()).day, inDays);
}

export const E2E_STAFF_SUB = "staff-e2e";

/**
 * L'id de la **fiche** de l'opérateur des tests — fixé plutôt que tiré, pour
 * qu'une suite puisse l'attendre comme auteur.
 *
 * Depuis le 2026-09-18, c'est lui qu'un acte staff écrit comme auteur, jamais
 * {@link E2E_STAFF_SUB} (plan de l'auteur, D1/D2). Deux valeurs distinctes à
 * dessein : une suite qui attendrait encore le `sub` ne peut pas passer par
 * coïncidence.
 */
export const E2E_STAFF_ID = "fiche-operateur-e2e";

/** L'e-mail de la fiche d'annuaire qui incarne l'opérateur des tests. */
export const E2E_STAFF_EMAIL = "e2e@lfc.test";

/**
 * Sème l'**opérateur** des suites admin : une fiche d'annuaire `admin`, déjà
 * liée au `sub` que les stubs présentent.
 *
 * Depuis que la surface admin est murée, porter un jeton valide ne suffit plus —
 * il faut être quelqu'un. Sans cette ligne, chaque suite admin prendrait `403` et
 * accuserait le mauvais coupable. Les suites qui **comptent** l'annuaire doivent
 * en tenir compte : cette personne existe pour de bon.
 */
async function seedE2eStaff(prisma: PrismaService): Promise<void> {
  await prisma.staffUser.create({
    data: {
      firstName: "Opérateur",
      lastName: "E2E",
      email: E2E_STAFF_EMAIL,
      role: "admin",
      status: "active",
      id: E2E_STAFF_ID,
      auth0Id: E2E_STAFF_SUB,
    },
  });
}

/**
 * La base que ce process a le droit de VIDER — vérifiée, pas supposée.
 *
 * 🔴 Tant que ce drapeau est faux, `truncateAll` refuse de s'exécuter.
 *
 * Le seul rempart, jusqu'ici, était que `DATABASE_LFD_URL` vaut PAR DÉFAUT la
 * base jetable. Mais c'est un `??=` : une valeur déjà présente gagne. Un
 * `.env` mal pointé, une variable exportée dans un terminal, une recette qui
 * charge les identifiants d'un autre environnement — et `pnpm test` tronque
 * une base qui n'est pas la sienne. Le schéma étant le même, `assertDatabaseReady`
 * passait au vert : une base de production remplit parfaitement sa condition.
 *
 * Un défaut n'est pas une garde. Celle-ci demande à Postgres LUI-MÊME sur quelle
 * base il est connecté, et n'accepte qu'un nom suffixé `_test`.
 */
let disposableDatabase: string | null = null;

/**
 * Le nom qu'une base doit porter pour qu'on accepte de la vider.
 *
 * `_test`, éventuellement suivi du numéro de worker (`_test_w3`) depuis que les
 * suites tournent en parallèle sur une base chacune. Le motif est ancré à la
 * fin : `lfc_b2b_test_w3` passe, `prod_test_copy` non.
 */
const DISPOSABLE_NAME = /_test(_w\d+)?$/u;

/**
 * Refuse de continuer si la base connectée n'est pas jetable.
 *
 * On interroge `current_database()` plutôt que l'URL : c'est la seule source
 * qui ne peut pas mentir. Une URL peut pointer un pooler, un alias, une socket
 * — Postgres, lui, sait sur quoi il travaille vraiment.
 */
async function assertDisposableDatabase(prisma: PrismaService): Promise<void> {
  const [row] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  const name = row?.name ?? "";
  if (!DISPOSABLE_NAME.test(name)) {
    throw new Error(
      `REFUS : les e2e vident la base entre chaque test, et « ${name} » n'en est pas une jetable.\n` +
        `  Seul un nom suffixé « _test » (ou « _test_w<n> ») est accepté.\n` +
        `  DATABASE_LFD_URL pointe ailleurs que la base de test — vérifiez votre .env\n` +
        `  et votre terminal : la variable, si elle existe déjà, l'emporte sur le défaut.`,
    );
  }
  disposableDatabase = name;
}

/**
 * Échoue **tôt et clairement** si la base de test n'est pas prête : sans ça, la
 * première assertion échouerait sur une erreur Prisma cryptique et on
 * chercherait le bug dans le code applicatif.
 */
async function assertDatabaseReady(prisma: PrismaService): Promise<void> {
  await assertDisposableDatabase(prisma);
  try {
    await prisma.$queryRaw`SELECT 1 FROM "companies" LIMIT 1`;
  } catch (cause) {
    throw new Error(
      `Base de test indisponible ou non migrée (${testDatabaseUrl()}).\n` +
        `  1. pnpm dev:infra          (à la racine du monorepo — démarre Postgres)\n` +
        `  2. pnpm db:test:setup      (dans cette app — crée et migre lfc_b2b_test)`,
      { cause },
    );
  }
}

/**
 * Remet la base à zéro entre les tests.
 *
 * La liste des tables est **lue dans le catalogue Postgres** plutôt qu'écrite en
 * dur : un modèle ajouté au schéma est tronqué automatiquement, là où une liste
 * figée laisserait silencieusement fuiter des lignes d'un test à l'autre. On
 * balaie **tous les schémas** (`public` métier, `growth` journal, `ops`, et
 * `pim` le référentiel) pour la même raison — sinon les lignes fuiteraient d'un
 * test au suivant. `pim` manquait : une famille créée par une suite survivait à
 * la suivante, qui refusait alors son propre slug pour une raison qui n'avait
 * rien à voir avec ce qu'elle testait.
 * `_prisma_migrations` est préservée — la vider forcerait une re-migration.
 * `sales_context` aussi, et pour la même raison : ses lignes sont posées PAR une
 * migration. C'est le vocabulaire du modèle, pas de la donnée de test — la vider
 * laisserait une base sans aucun contexte de vente, où régler une TVA échoue sur
 * « contexte inconnu » alors que rien n'est cassé.
 *
 * 🔴 `allergen_category` et `allergen_entry` sont préservées pour la même raison,
 * mais le piège y est PIRE : elles sont protégées par un trigger d'immuabilité —
 * qui ne se déclenche pas sur `TRUNCATE`, lequel n'est pas un `DELETE` de ligne.
 * Les 15 catégories et les 30 codes GS1 semés par la migration disparaîtraient
 * donc en silence au premier `reset()`, et `migrate deploy` ne rejoue jamais une
 * migration déjà appliquée : la base ne les reverrait plus. Ce qu'un test y crée
 * est effacé autrement, par `purgeHouseAllergens`.
 */
/**
 * Les contextes de vente, à l'identique des migrations qui les posent
 * (`20260824150000`, puis `20260826140000` pour `perLocation`). Idempotent :
 * c'est une garantie de présence, pas une écriture.
 *
 * ⚠️ **Toute colonne ajoutée au registre doit arriver ici aussi.** Un double
 * qui oublie une colonne est plus permissif que la production, donc un test
 * d'autant plus vert qu'il ne vérifie rien — c'est arrivé avec `perLocation`,
 * qui recréait un B2B « vendu depuis un lieu ».
 */
/**
 * Remet les rôles que le `TRUNCATE` emporte — la table
 * `staff_role_definitions`, ouverte par la migration
 * `20260901140000_roles_definis`.
 *
 * Chaque graine de `legacyRoleSeeds()` (`@lfd/contracts`) — un rôle de
 * `staffRoleSchema`, son libellé, ses droits de `ROLE_GRANTS` — est créée si
 * elle manque, réécrite si elle existe. Ce n'est PAS ce qu'écrivent les
 * migrations : du SQL figé, qui n'appelle aucune fonction (`20260901140000` a
 * inséré cinq lignes générées depuis `ROLE_GRANTS` tel qu'il était le
 * 2026-09-01). Les e2e tournent donc sur la graine — ce que
 * `staff-role-seed.e2e-spec.ts` tient —, pas sur ce que la production
 * accorde, qui se règle à l'écran (`ROLE_GRANTS` n'est qu'une graine depuis
 * le 2026-10-01 ; vérifié le 2026-10-07). Une liste recopiée ici dériverait
 * de la graine au premier droit qu'on y change.
 */
async function ensureStaffRoleDefinitions(prisma: PrismaService): Promise<void> {
  // La MÊME fonction que `db:seed:roles` (2026-10-07) : une seule graine fait foi.
  await resetRolesToSeed(prisma);
}

/**
 * La ligne `promotions_source`, remise à `promotions` à chaque `reset()` —
 * à l'identique des migrations depuis L12 (`20261031150000`), dont le CHECK
 * n'admet plus qu'elle. Les suites qui posaient leurs promotions par les
 * anciens gestes les posent désormais par les promotions.
 */
async function ensurePromotionsSource(prisma: PrismaService): Promise<void> {
  await prisma.promotionSetting.upsert({
    where: { key: "promotions_source" },
    create: { key: "promotions_source", value: "promotions" },
    update: { value: "promotions" },
  });
}

/** Les quatre familles d'activité, à l'identique de `20261215210000`. */
async function ensureActivityFamilies(prisma: PrismaService): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "public"."activity_families"
      ("id", "label", "prefixes", "position", "created_at", "updated_at")
    VALUES
      ('hospitality', 'Hôtellerie', ARRAY['55'], 0, now(), now()),
      ('restaurant', 'Restauration', ARRAY['561', '562'], 1, now(), now()),
      ('cafe_bar', 'Café, bar', ARRAY['5630'], 2, now(), now()),
      ('food_retail', 'Commerce alimentaire', ARRAY['4711', '472', '1071'], 3, now(), now())`;
}

/** La ligne unique de `principal_stamp`, à l'identique de `20261104120000`. */
async function ensurePrincipalStamp(prisma: PrismaService): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "public"."principal_stamp" ("id", "value") VALUES (1, 0)
    ON CONFLICT ("id") DO NOTHING`;
}

/**
 * Les trois lignes de `context_versions`, à l'identique de `20261106120000` :
 * recréées si un test les a effacées, et ramenées à 0 sinon.
 */
async function resetContextVersions(prisma: PrismaService): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "public"."context_versions" ("context", "value")
    VALUES ('catalog', 0), ('operations', 0), ('order_cutoffs', 0)
    ON CONFLICT ("context") DO UPDATE SET "value" = 0`;
}

async function ensureSalesContexts(prisma: PrismaService): Promise<void> {
  const contexts = [
    {
      id: "ctx_emporter",
      key: "takeaway",
      label: "À emporter",
      active: true,
      position: 1,
    },
    {
      id: "ctx_sur_place",
      key: "eatIn",
      label: "Sur place",
      active: true,
      position: 2,
    },
    {
      id: "ctx_b2b",
      key: "b2b",
      label: "B2B",
      active: true,
      position: 3,
    },
  ];
  // Ce qu'un TEST a créé n'est pas du vocabulaire : la table est préservée par
  // le `TRUNCATE`, donc un contexte ouvert par une suite survivrait à la
  // suivante — qui refuserait alors sa propre clé pour une raison sans rapport
  // avec ce qu'elle vérifie. On efface tout ce qui n'est pas semé.
  await prisma.salesContext.deleteMany({
    where: { key: { notIn: contexts.map((context) => context.key) } },
  });
  for (const context of contexts) {
    await prisma.salesContext.upsert({
      where: { id: context.id },
      create: context,
      update: context,
    });
  }
}

/**
 * Efface du référentiel d'allergènes tout ce qui n'est pas semé.
 *
 * Le pendant de `ensureSalesContexts`, mais à l'envers : ici rien n'est à
 * rétablir, puisque le trigger d'immuabilité rend les lignes officielles
 * inaltérables — le semis de la migration EST toujours là. Seul ce qu'un test a
 * créé (une catégorie ou une entrée maison) survivrait au `TRUNCATE` qui les
 * épargne, et refuserait alors sa propre clé au test suivant.
 *
 * L'entrée avant la catégorie : la clé étrangère est en `RESTRICT`.
 *
 * Rien à faire pour `archived_at` : le trigger le gèle aussi sur les lignes
 * officielles, donc aucune suite ne peut en archiver une — l'archivage EST la
 * suppression, et la suppression d'une ligne réglementaire est interdite.
 */
async function purgeHouseAllergens(prisma: PrismaService): Promise<void> {
  await prisma.allergenEntry.deleteMany({ where: { official: false } });
  await prisma.allergenCategory.deleteMany({ where: { official: false } });
}

/**
 * Les schémas que le `datasource` DÉCLARE, lus dans les sources Prisma.
 *
 * La source de vérité est le `datasource` : un schéma ajouté là est
 * automatiquement nettoyé entre deux tests, sans que personne ait à penser à
 * une seconde liste. C'est le même geste que la porte des jointures.
 */
function declaredSchemas(): string[] {
  const declared = /schemas\s*=\s*\[([^\]]*)\]/u.exec(prismaSchemaSource());
  if (declared === null) {
    throw new Error("`schemas` introuvable dans prisma/schema/ : impossible de savoir quoi vider.");
  }
  return [...declared[1]!.matchAll(/"([a-z_]+)"/gu)].map((match) => match[1]!);
}

/**
 * Les tables que la remise à zéro ne vide jamais : le registre des
 * migrations, et le vocabulaire posé par migration que le harnais préserve.
 */
const PRESERVED_TABLES = [
  "_prisma_migrations",
  "sales_context",
  "allergen_category",
  "allergen_entry",
  // L'activité « BTOB - ventes PF » et ses comptes datés, semés par la
  // migration `20261212090000` et figés par un déclencheur qui ne voit pas le
  // TRUNCATE : vidés, ils ne reviendraient plus. Une suite n'y écrit pas.
  "accounting_activity",
  "accounting_activity_accounts",
  // Les clés de la billetterie, créées au démarrage de l'application : vidées,
  // le trousseau en mémoire signerait sous des clés que la base ne connaît plus.
  // Seules les suites `folie-event-ticketing-key*` les vident.
  "ticketing_key",
] as const;

/**
 * Vide ce que les tests ont écrit — **les seules tables qui contiennent des
 * lignes** — et remet à 1 tout compteur d'identifiant avancé.
 *
 * Postgres paie un coût fixe par table tronquée, vide ou non : tronquer les
 * ~300 tables à chaque remise coûtait ~1,8 s en CI et 56 % du temps de toute
 * la suite e2e (mesuré le 2026-11-14), alors qu'un test n'écrit que dans
 * quelques dizaines. Chaque table tronquée laisse aussi un fichier sur disque
 * jusqu'au prochain checkpoint (`e2e-connexions-et-isolation.md`, § 4).
 *
 * Les compteurs se remettent à part : une table qu'un test a remplie puis
 * vidée lui-même est vide, donc pas tronquée, et son compteur resterait
 * avancé — un identifiant qui dépendrait de l'ordre des suites.
 *
 * Les schémas sont lus dans le `datasource` (`declaredSchemas`) : un schéma
 * ajouté est nettoyé sans seconde liste à tenir. `e2e-harness.e2e-spec.ts`
 * vérifie les deux promesses.
 */
async function truncateAll(prisma: PrismaService): Promise<void> {
  // Second verrou, au point où le dégât se produit : aucun chemin n'atteint le
  // TRUNCATE sans avoir vérifié que la base est jetable.
  if (disposableDatabase === null) {
    throw new Error("REFUS : base non vérifiée comme jetable — `truncateAll` n'a rien tronqué.");
  }
  const schemas = declaredSchemas();
  const preserved = [...PRESERVED_TABLES];
  const tables = await prisma.$queryRaw<{ schemaname: string; tablename: string }[]>`
    SELECT schemaname, tablename FROM pg_tables
    WHERE schemaname = ANY (${schemas}::text[])
      AND tablename <> ALL (${preserved}::text[])
  `;
  if (tables.length > 0) {
    const probe = tables
      .map(({ schemaname, tablename }) => {
        const name = `"${schemaname}"."${tablename}"`;
        return `SELECT '${name}' AS name WHERE EXISTS (SELECT 1 FROM ${name})`;
      })
      .join(" UNION ALL ");
    const filled = await prisma.$queryRawUnsafe<{ name: string }[]>(probe);
    if (filled.length > 0) {
      // Un seul TRUNCATE : CASCADE gère les clés étrangères sans ordonner les
      // suppressions, et RESTART IDENTITY remet les compteurs des tables vidées.
      const names = filled.map(({ name }) => name).join(", ");
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
    }
  }
  await restartAdvancedSequences(prisma, schemas, preserved);
}

/** Remet à 1 chaque compteur avancé d'une table que la remise vide. */
async function restartAdvancedSequences(
  prisma: PrismaService,
  schemas: readonly string[],
  preserved: readonly string[],
): Promise<void> {
  const advanced = await prisma.$queryRaw<{ schemaname: string; sequencename: string }[]>`
    SELECT s.schemaname, s.sequencename
    FROM pg_sequences s
    JOIN pg_namespace n ON n.nspname = s.schemaname
    JOIN pg_class c ON c.relname = s.sequencename AND c.relnamespace = n.oid
    LEFT JOIN pg_depend d ON d.objid = c.oid AND d.deptype IN ('a', 'i')
    LEFT JOIN pg_class t ON t.oid = d.refobjid
    WHERE s.schemaname = ANY (${[...schemas]}::text[])
      AND s.last_value IS NOT NULL
      AND COALESCE(t.relname, '') <> ALL (${[...preserved]}::text[])
  `;
  for (const { schemaname, sequencename } of advanced) {
    await prisma.$executeRawUnsafe(`ALTER SEQUENCE "${schemaname}"."${sequencename}" RESTART`);
  }
}
