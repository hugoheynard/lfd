import {
  DEFAULT_NETWORK_CALL_MODE,
  isNetworkCallMode,
  type NetworkCallMode,
} from "../database/network-call-mode.js";
import { DEFAULT_PURGE_MODE, isPurgeMode, type PurgeMode } from "../retention/purge-mode.js";
import type { S3StorageConfig } from "@lfd/storage";

import type {
  AnalyticsConfig,
  Auth0ManagementCredentials,
  DevImpersonationConfig,
  MailerConfig,
  StripeConfig,
  WebPushConfig,
} from "./app-config.js";
import type { CardAccountEnvNames, CardAccountSecrets } from "./card-accounts.js";

/**
 * Les **lecteurs d'environnement** — la seule autre porte que `AppConfig` vers
 * `process.env`, extraite pour que la passerelle elle-même reste lisible.
 *
 * Chacun applique la même discipline : lire une fois, trimer, et **échouer au
 * démarrage** plutôt que de laisser un réglage à moitié posé se découvrir six
 * mois plus tard, en production, au premier usage.
 */

/**
 * Les fichiers d'environnement à charger, **du plus fort au plus faible**.
 *
 * `.env` (gitignoré) porte ce qui est propre à la machine et ce qui est secret.
 * `.env.development` (versionné) porte les coordonnées de l'infra **dockerisée**
 * — ports, base, bucket, identifiants du conteneur : rien qui n'engage, et tout
 * ce qu'il fallait jusqu'ici recopier à la main avant que l'app démarre.
 *
 * L'ordre compte, et il est celui de `@nestjs/config` : une variable déjà posée
 * dans l'environnement réel gagne sur les deux fichiers, et `.env` gagne sur les
 * défauts. On ne peut donc pas se faire écraser sa configuration par le dépôt.
 *
 * Hors développement, les défauts ne sont **pas** chargés : en production une
 * variable manquante doit faire échouer le démarrage, pas retomber en silence
 * sur un `localhost` qui n'existe pas.
 */
export function envFilePaths(): string[] {
  const production = (process.env["NODE_ENV"]?.trim() ?? "") === "production";
  return production ? [".env"] : [".env", ".env.development"];
}

export function optionalManagementCredentials(): Auth0ManagementCredentials | null {
  const clientId = process.env["AUTH0_M2M_CLIENT_ID"]?.trim() ?? "";
  const clientSecret = process.env["AUTH0_M2M_CLIENT_SECRET"]?.trim() ?? "";

  if (clientId === "" && clientSecret === "") {
    return null;
  }
  if (clientId === "" || clientSecret === "") {
    throw new Error(
      "AUTH0_M2M_CLIENT_ID et AUTH0_M2M_CLIENT_SECRET vont ensemble : renseignez les deux, ou aucune.",
    );
  }
  return { clientId, clientSecret };
}

/**
 * De quoi parler au stockage d'un **usage** : son bucket, ses clés — ou `null`
 * si ce stockage n'est pas configuré.
 *
 * **Ce qui est propre à l'usage, et ce qui ne l'est pas.** Le bucket et les
 * clés appartiennent à l'usage — c'est ce qui permet à un jeton de n'ouvrir QUE
 * ce bucket. La région est un fait du COMPTE (`auto` partout).
 *
 * ⚠️ **L'endpoint N'EN EST PAS UN**, contrairement à ce que cette même page a
 * affirmé jusqu'au 2026-08-22. Il dépend de la JURIDICTION du bucket, qui se
 * choisit à sa création :
 *
 * - `lfc-b2b-kbis` est en juridiction **EU** → `…{account}.eu.r2.cloudflarestorage.com`
 * - `lfc-media` n'a aucune juridiction         → `…{account}.r2.cloudflarestorage.com`
 *
 * Un seul `R2_ENDPOINT` ne peut donc pas servir les deux : celui de l'autre
 * rend une erreur S3 opaque au premier dépôt. L'endpoint est par usage, avec
 * repli sur la valeur commune — ce qui garde une configuration à une variable
 * tant que tous les buckets partagent une juridiction, et la rend correcte dès
 * qu'ils divergent.
 *
 * Cette isolation est le vrai sujet : les KBIS sont des pièces d'identité
 * d'entreprise. Le jour où un autre bucket sert à des assets publics, un jeton
 * fuité depuis là ne doit pas ouvrir les papiers des clients.
 *
 * Les trois valeurs vont ENSEMBLE. Une configuration à moitié posée n'est
 * cependant PAS une erreur de démarrage — voir {@link R2StorageState} : elle
 * éteint l'usage et se dit dans le bulletin, elle ne couche pas l'API.
 */
export function optionalR2Storage(usage: R2StorageUsage): R2StorageState {
  const names = R2_SETTINGS[usage];
  const values = {
    [names.bucket]: optionalString(names.bucket) ?? "",
    [names.accessKeyId]: optionalString(names.accessKeyId) ?? "",
    [names.secretAccessKey]: optionalString(names.secretAccessKey) ?? "",
  };
  const posed = Object.entries(values).filter(([, value]) => value !== "");

  if (posed.length === 0) {
    return ABSENT;
  }
  if (posed.length < Object.keys(values).length) {
    // À MOITIÉ posé : on refuse l'usage, pas le démarrage — mais on nomme ce
    // qui manque, sans quoi ce serait la panne silencieuse que tout ce module
    // existe pour éviter.
    return {
      config: null,
      missing: Object.entries(values)
        .filter(([, value]) => value === "")
        .map(([name]) => name),
    };
  }

  const endpoint = optionalString(names.endpoint) ?? optionalString("R2_ENDPOINT");
  const region = optionalString("R2_REGION");
  return {
    config: {
      bucket: values[names.bucket] ?? "",
      accessKeyId: values[names.accessKeyId] ?? "",
      secretAccessKey: values[names.secretAccessKey] ?? "",
      ...(endpoint === null ? {} : { endpoint }),
      ...(region === null ? {} : { region }),
    },
    missing: [],
  };
}

const ABSENT: R2StorageState = { config: null, missing: [] };

/**
 * L'état d'un stockage, en **trois** cas et non deux.
 *
 * - `config` posée, `missing` vide → utilisable ;
 * - `config` nulle, `missing` vide → délibérément absent (dev, CI) : normal ;
 * - `config` nulle, `missing` peuplé → **à moitié posé**, donc presque
 *   certainement une faute de frappe dans un nom de variable.
 *
 * Le troisième cas levait, et faisait donc échouer le DÉMARRAGE de toute l'API
 * — alors que `capability-audit` énonce que seules trois variables ont ce droit,
 * et que « rendre ces réglages obligatoires mettrait la boutique hors ligne pour
 * une invitation cassée ». Poser les variables puis le secret est une séquence
 * de déploiement ordinaire ; elle ne doit pas coûter une panne totale.
 *
 * Le refus est donc devenu une DONNÉE : l'usage s'éteint, le bulletin de
 * démarrage nomme les variables manquantes, et le reste de la plateforme sert.
 */
export interface R2StorageState {
  readonly config: S3StorageConfig | null;
  /** Les variables posées à moitié. Vide ⇒ rien à signaler. */
  readonly missing: readonly string[];
}

/**
 * Les stockages de cette app. Un de plus ⇒ une entrée de plus ci-dessous.
 *
 * - `kbis` — les pièces que le CLIENT nous remet : extrait de greffe, mandat
 *   signé. Elles se remplacent (un nouveau dépôt écrase le précédent).
 * - `media` — les images du catalogue, servies par un domaine **public**.
 * - `customers` — les pièces **attachées à un client** : les papiers de ses
 *   commandes, et bientôt les factures déposées par le comptable. Immuables —
 *   un avenant ajoute une révision, il n'écrase rien — et **jamais publiques** :
 *   elles passent par l'API, derrière le mur de la société.
 *
 * - `production` — ce qui documente **notre travail** : le compte à produire du
 *   jour, et la feuille d'atelier si on choisit de l'archiver. La ligne de
 *   partage avec `customers` n'est pas « client contre production », c'est
 *   **opposable contre opérationnel** : ce qu'un client peut nous opposer se
 *   garde des années et porte des montants ; ce qui documente une journée de
 *   fournil se garde des semaines et n'en porte aucun. Deux durées de vie, deux
 *   jetons — et le jour où une borne au fournil doit lire des documents, lui
 *   donner le jeton `customers` lui donnerait aussi toutes les factures.
 *
 * ⚠️ **`production` a ses écrivains depuis `985d21bf`** (2026-09-16) : la
 * question « faut-il archiver la feuille d'atelier ? » a été tranchée par
 * l'affirmative, et `ProductionPaperArchive` y range les deux papiers du fournil au
 * premier tirage. Cette page a dit « aucun écrivain » jusque-là, et le disait
 * encore le jour où le débit est arrivé.
 *
 * Le bulletin de démarrage le rapporte (`hasProductionStorage`, vérifié le
 * 2026-10-06) : un `R2_PRODUCTION_*` à moitié posé se voit au démarrage, et non
 * au premier tirage devant un four.
 *
 * Les copies des images des modèles d'e-mail n'ont PAS d'usage à elles : elles
 * vont dans le bucket `media`, sous `mail/` (Hugo, 2026-11-08 — la source est
 * la médiathèque par construction, le bucket aussi). Le bloc `mail` n'y lit
 * jamais : il y écrit des copies qu'aucun retrait de la médiathèque ne touche.
 *
 * Ce qui protège un client d'un autre n'est jamais le bucket : c'est le préfixe
 * de clé, dérivé d'identifiants vérifiés, et le mur de la société côté API.
 *
 * Détail du rangement : `documentation/commandes/bon-et-pieces/architecture-pieces-en-r2.md`.
 *
 * ⚠️ **Pourquoi le KBIS n'est pas dans `customers`**, alors qu'il appartient
 * aussi à un client : il a son bucket depuis plus longtemps, avec des données
 * dedans. L'y ranger serait une migration de fichiers, pas un renommage. La
 * ligne de partage qui reste vraie est celle du SENS : `kbis` porte ce que le
 * client nous donne, `customers` ce qu'on lui rend.
 */
export type R2StorageUsage = "kbis" | "media" | "customers" | "production";

/**
 * Les variables d'environnement de chaque usage.
 *
 * Table explicite plutôt que noms calculés : un nom construit à la volée
 * (`R2_${usage}_BUCKET`) est invisible à une recherche plein texte — exactement
 * ce qu'on lit quand on cherche d'où vient un bucket ou quelle clé l'ouvre.
 */
const R2_SETTINGS: Readonly<
  Record<
    R2StorageUsage,
    { bucket: string; accessKeyId: string; secretAccessKey: string; endpoint: string }
  >
> = {
  kbis: {
    bucket: "R2_KBIS_BUCKET",
    accessKeyId: "R2_KBIS_ACCESS_KEY_ID",
    secretAccessKey: "R2_KBIS_SECRET_ACCESS_KEY",
    endpoint: "R2_KBIS_ENDPOINT",
  },
  media: {
    bucket: "R2_MEDIA_BUCKET",
    accessKeyId: "R2_MEDIA_ACCESS_KEY_ID",
    secretAccessKey: "R2_MEDIA_SECRET_ACCESS_KEY",
    endpoint: "R2_MEDIA_ENDPOINT",
  },
  customers: {
    bucket: "R2_CUSTOMERS_EU_BUCKET",
    accessKeyId: "R2_CUSTOMERS_EU_ACCESS_KEY_ID",
    secretAccessKey: "R2_CUSTOMERS_EU_SECRET_ACCESS_KEY",
    endpoint: "R2_CUSTOMERS_EU_ENDPOINT",
  },
  production: {
    bucket: "R2_PRODUCTION_BUCKET",
    accessKeyId: "R2_PRODUCTION_ACCESS_KEY_ID",
    secretAccessKey: "R2_PRODUCTION_SECRET_ACCESS_KEY",
    endpoint: "R2_PRODUCTION_ENDPOINT",
  },
};

/**
 * L'adresse **publique** du bucket média — `https://media.lafoliecoffee.info`,
 * sans barre finale.
 *
 * C'est la moitié du stockage qui ne passe PAS par nous : les octets partent du
 * bucket au navigateur, et cette valeur est tout ce que le backend en sait. Elle
 * est donc une **variable**, pas un secret : elle finit de toute façon dans le
 * HTML de chaque fiche produit.
 *
 * Séparée du triplet de l'usage parce qu'elle relève d'une autre décision : on
 * peut avoir le droit d'écrire dans un bucket sans qu'aucun domaine ne le
 * serve. `null` ⇒ le dépôt refuse, plutôt que de fabriquer des URL que personne
 * ne saura résoudre — un visuel enregistré sur une adresse morte est pire qu'un
 * dépôt refusé, parce qu'il ne se voit qu'à l'affichage.
 */
export function optionalMediaPublicBaseUrl(): string | null {
  const raw = optionalString("R2_MEDIA_PUBLIC_BASE_URL");
  if (raw === null) {
    return null;
  }
  const trimmed = raw.replace(/\/+$/, "");
  // Une valeur non servable est traitée comme ABSENTE plutôt que fatale, pour la
  // même raison que ci-dessus : servir des images en clair depuis une adresse
  // qu'on n'a pas voulue serait pire, mais coucher l'API pour ça le serait
  // encore plus. L'usage s'éteint, et le bulletin le dit.
  return isServableBaseUrl(trimmed) ? trimmed : null;
}

/** Hôtes où le clair est un fait de la machine, pas une négligence de déploiement. */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * `https` partout — **sauf en boucle locale**, où il n'y a pas de TLS à avoir.
 *
 * Sans cette exception, le MinIO de `docker-compose.dev.yml` est INERTE : il
 * sert sur `http://localhost:9100`, l'URL publique est donc rejetée, et le dépôt
 * d'image refuse en annonçant un « stockage à moitié configuré ». On développait
 * la bibliothèque de visuels sans jamais déposer un visuel — exactement ce que
 * le conteneur MinIO avait été monté pour corriger côté KBIS.
 *
 * L'hôte est lu par `URL`, pas par un préfixe de chaîne : `localhost.exemple.fr`
 * commence par « localhost » sans être la machine de personne. Une adresse
 * publique en clair, elle, reste refusée — elle serait servie à des navigateurs.
 */
export function isServableBaseUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol === "https:") {
    return true;
  }
  return parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname);
}

/**
 * Lit le flag d'impersonation de dev. **Fail-closed** : si le flag est actif
 * alors que `NODE_ENV=production`, on refuse de démarrer plutôt que d'ouvrir un
 * bypass d'auth en prod. Absent ou différent de `"true"` ⇒ `null` (désactivé).
 */
export function optionalDevImpersonation(): DevImpersonationConfig | null {
  const enabled = process.env["AUTH_DEV_IMPERSONATE"]?.trim().toLowerCase() === "true";
  if (!enabled) {
    return null;
  }
  if ((process.env["NODE_ENV"]?.trim() ?? "") === "production") {
    throw new Error(
      "AUTH_DEV_IMPERSONATE=true est INTERDIT en production : l'impersonation contourne " +
        "l'authentification. Elle n'existe qu'en développement local.",
    );
  }
  const subject = process.env["AUTH_DEV_IMPERSONATE_SUBJECT"]?.trim() ?? "";
  return { subject: subject === "" ? null : subject };
}

/**
 * Configuration Stripe, ou `null` si non fournie. Les trois valeurs vont
 * **ensemble** : n'en fournir qu'une (ou deux) est une erreur de configuration
 * qu'il vaut mieux voir au démarrage qu'au premier paiement. Absentes toutes les
 * trois ⇒ `null` (canal désactivé ; l'adaptateur refuse alors explicitement).
 */
export function optionalStripeConfig(): StripeConfig | null {
  const secretKey = process.env["STRIPE_SECRET_KEY"]?.trim() ?? "";
  const webhookSecret = process.env["STRIPE_WEBHOOK_SECRET"]?.trim() ?? "";
  const publishableKey = process.env["STRIPE_PUBLISHABLE_KEY"]?.trim() ?? "";

  if (secretKey === "" && webhookSecret === "" && publishableKey === "") {
    return null;
  }
  if (secretKey === "" || webhookSecret === "" || publishableKey === "") {
    throw new Error(
      "STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET et STRIPE_PUBLISHABLE_KEY vont ensemble : renseignez les trois, ou aucune.",
    );
  }
  return { secretKey, webhookSecret, publishableKey };
}

/**
 * Les trois secrets d'un compte d'encaissement du registre (`card-accounts.ts`),
 * lus sous les noms que le registre déclare, ou `null` si l'un manque.
 *
 * 🔴 **Ne refuse PAS le démarrage**, à la différence d'`optionalStripeConfig`
 * (plan M2, §3.2 ; « la prod ne tombe jamais ») : un compte ajouté au
 * registre avant ses secrets n'est simplement pas instancié, et le bloc
 * `card-payment` le journalise. Pour `lfc-stripe`, les noms sont ceux de
 * `optionalStripeConfig`, qui garde son refus du « deux sur trois ».
 */
export function optionalCardAccountSecrets(env: CardAccountEnvNames): CardAccountSecrets | null {
  const secretKey = process.env[env.secretKey]?.trim() ?? "";
  const publishableKey = process.env[env.publishableKey]?.trim() ?? "";
  const webhookSecret = process.env[env.webhookSecret]?.trim() ?? "";
  if (secretKey === "" || publishableKey === "" || webhookSecret === "") {
    return null;
  }
  return { secretKey, publishableKey, webhookSecret };
}

export function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`Variable d'environnement manquante : ${name}. Voir .env.example.`);
  }
  return value;
}

/** Variable optionnelle : sa valeur trimée, ou `null` si absente/vide. */
export function optionalString(name: string): string | null {
  const value = process.env[name]?.trim() ?? "";
  return value === "" ? null : value;
}

/**
 * Lit le flag de bypass staff de dev. **Fail-closed** : actif avec
 * `NODE_ENV=production` ⇒ refus de démarrer (un bypass d'auth staff en prod
 * serait une faille). Absent ou différent de `"true"` ⇒ `false`.
 */
export function optionalAdminDevBypass(): boolean {
  const enabled = process.env["AUTH_ADMIN_DEV_BYPASS"]?.trim().toLowerCase() === "true";
  if (enabled && (process.env["NODE_ENV"]?.trim() ?? "") === "production") {
    throw new Error(
      "AUTH_ADMIN_DEV_BYPASS=true est INTERDIT en production : il contourne " +
        "l'authentification staff. Il n'existe qu'en développement local.",
    );
  }
  return enabled;
}

export function optionalPort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`${name} invalide : "${raw}" (port attendu entre 1 et 65535).`);
  }
  return parsed;
}

/**
 * Réglages e-mail. Aucune n'est obligatoire : sans clé, le mailer part à blanc —
 * on ne bloque pas un démarrage local pour un canal sortant.
 *
 * La clé se nomme `RESEND_MAILER_B2B_API_KEY` : le compte Resend sert plusieurs
 * applications, et un nom générique laisserait croire qu'il n'y en a qu'une.
 * `RESEND_API_KEY` reste accepté pour ne pas éteindre le canal d'un
 * environnement déjà déployé le jour du renommage.
 *
 * L'adresse d'expédition, elle, a un **défaut** : un envoi sans expéditeur est
 * refusé par le fournisseur, et faire échouer le démarrage pour ça punirait le
 * développement, qui n'envoie rien.
 */
export function optionalMailerConfig(): MailerConfig {
  return {
    apiKey: optionalString("RESEND_MAILER_B2B_API_KEY") ?? optionalString("RESEND_API_KEY"),
    fromAddress: optionalString("MAILER_FROM_ADDRESS") ?? DEFAULT_FROM_ADDRESS,
    replyTo: optionalString("MAILER_REPLY_TO"),
    staffInbox: optionalString("MAILER_STAFF_INBOX"),
    webhookSecret: optionalString("RESEND_WEBHOOK_SECRET"),
  };
}

/**
 * La paire VAPID qui signe nos envois Web Push, ou `null`.
 *
 * Les deux clés vont ensemble ou aucune : une seule des deux est une paire
 * cassée, pas une configuration partielle — le service de push refuserait
 * chaque envoi, et l'écran d'abonnement offrirait un bouton qui échoue.
 *
 * `subject` doit être un `mailto:` ou une URL : la norme VAPID en fait le moyen
 * de nous joindre quand nos envois posent problème. Le défaut reprend l'adresse
 * d'expédition, qui est déjà la nôtre et déjà surveillée.
 */
export function optionalWebPushConfig(): WebPushConfig | null {
  const publicKey = optionalString("VAPID_PUBLIC_KEY");
  const privateKey = optionalString("VAPID_PRIVATE_KEY");

  if (publicKey === null && privateKey === null) {
    return null;
  }
  if (publicKey === null || privateKey === null) {
    throw new Error(
      "VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY vont ensemble : renseignez les deux, ou aucune.",
    );
  }
  return {
    publicKey,
    privateKey,
    // Le repli suit l'adresse d'expédition RÉELLEMENT configurée, pas la
    // constante : le raisonnement était « notre adresse, déjà surveillée », et
    // il ne tient que si c'est bien celle d'où partent nos e-mails. Retomber
    // sur le défaut du code aurait donné, à qui a posé `MAILER_FROM_ADDRESS`,
    // une adresse de contact que personne ne relève.
    subject:
      optionalString("VAPID_SUBJECT") ??
      `mailto:${optionalString("MAILER_FROM_ADDRESS") ?? DEFAULT_FROM_ADDRESS}`,
  };
}

/**
 * L'expéditeur par défaut, sur le domaine réellement vérifié chez Resend.
 *
 * Il valait `no-reply@lafoliedouce.fr` — un domaine que personne ne possède, et
 * qu'aucun fournisseur n'accepterait. Un défaut plausible mais faux est pire que
 * pas de défaut : il rend un mauvais réglage indiscernable d'un bon, jusqu'à ce
 * qu'un envoi soit refusé en production.
 *
 * **Sur l'apex**, et non sur un sous-domaine : une seule adresse porte tout le
 * transactionnel — accès client, invitation staff, alertes internes — et c'est
 * elle que voit la personne qui reçoit. Un futur envoi COMMERCIAL, lui, prendra
 * son propre sous-domaine : c'est le seul découpage qui protège réellement la
 * délivrabilité. Cf. `documentation/ops/mailer-resend.md`.
 */
const DEFAULT_FROM_ADDRESS = "no-reply@lafoliecoffee.info";

/**
 * Lecture d'Analytics Engine — l'identifiant de compte et le jeton d'API
 * Cloudflare qui ouvrent l'API SQL.
 *
 * Les deux vont ensemble ou aucune, même discipline que Stripe et pour la même
 * raison : une moitié de configuration est pire qu'aucune, parce qu'elle se
 * découvre au premier usage au lieu du démarrage.
 *
 * Absente, OPS bascule sur des données de **répétition** et le dit dans sa
 * réponse — il ne rend jamais un tableau vide qu'on croirait calme.
 */
export function optionalAnalyticsConfig(): AnalyticsConfig | null {
  const accountId = process.env["CLOUDFLARE_ACCOUNT_ID"]?.trim() ?? "";
  const apiToken = process.env["CLOUDFLARE_ANALYTICS_TOKEN"]?.trim() ?? "";

  if (accountId === "" && apiToken === "") {
    return null;
  }
  if (accountId === "" || apiToken === "") {
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_ANALYTICS_TOKEN vont ensemble : renseignez les deux, ou aucune.",
    );
  }
  return { accountId, apiToken };
}

/**
 * L'identifiant de l'**application Containers** de l'API chez Cloudflare
 * (`CLOUDFLARE_API_CONTAINER_APPLICATION_ID`) — ce qui sépare ses métriques de
 * celles des autres containers du compte (le planificateur de tournées en est
 * un). Ce n'est pas un secret : il ne donne accès à rien sans le jeton.
 *
 * Absent, la case API de la carte dit « CPU non mesuré » et nomme la variable ;
 * l'API démarre et sert comme avant.
 */
export function optionalContainerApplicationId(): string | null {
  return optionalString("CLOUDFLARE_API_CONTAINER_APPLICATION_ID");
}

/**
 * Le journal refuse-t-il un fait que son catalogue ne reconnaît pas
 * (`JOURNAL_STRICT_FACTS`) ?
 *
 * **Indulgent par défaut** : l'écart part au journal applicatif en erreur et le
 * fait s'écrit quand même — un défaut de description ne bloque jamais un geste
 * réel (Hugo, 2026-09-19). Les harnais de test l'ouvrent (`test/setup-env.ts`),
 * pour que chaque fait qu'un test écrit soit confronté au catalogue.
 *
 * **Sans effet en production**, quelle que soit la variable : un mode strict
 * en ligne transformerait une charge mal décrite en commande annulée, et c'est
 * exactement ce que la décision exclut. Ignorée plutôt que refusée au
 * démarrage : l'interdit est inexprimable, il n'a pas à faire tomber un
 * déploiement. Le Worker ne la transmet d'ailleurs pas au container
 * (`container/__tests__/runtime-keys.spec.ts`).
 */
export function optionalJournalStrictFacts(): boolean {
  const enabled = process.env["JOURNAL_STRICT_FACTS"]?.trim().toLowerCase() === "true";
  const production = (process.env["NODE_ENV"]?.trim() ?? "") === "production";
  return enabled && !production;
}

/**
 * **L'arrêt d'urgence de l'instantané du catalogue** — `CATALOGUE_SNAPSHOT_MEMORY`
 * (`documentation/caching-usage/le-catalogue-en-memoire.md`, § 2.2, lot M1b).
 *
 * `on` par défaut (absente comprise) ; `off` fait relire la base à chaque
 * requête, exactement comme avant l'instantané. Une autre valeur refuse de
 * démarrer : un arrêt d'urgence mal orthographié qui ne couperait rien serait
 * pire qu'un démarrage refusé.
 */
export function optionalCatalogueSnapshotMemory(): boolean {
  const value = process.env["CATALOGUE_SNAPSHOT_MEMORY"]?.trim().toLowerCase() ?? "";
  if (value === "" || value === "on") {
    return true;
  }
  if (value === "off") {
    return false;
  }
  throw new Error(
    `CATALOGUE_SNAPSHOT_MEMORY vaut « ${value} » : seules « on » et « off » sont admises. ` +
      "Corriger la variable, ou la retirer pour revenir au défaut (on).",
  );
}

/**
 * **Le cran de sûreté d'une purge** (`OUTBOX_PURGE`, `MAIL_REQUEST_PURGE`,
 * Hugo, 2026-11-06 : « je ne veux pas perdre de la data sans le savoir »).
 *
 * `dry-run` par défaut (absente comprise) : le passage compte sans supprimer.
 * Une autre valeur que `off` / `dry-run` / `on` refuse de démarrer, comme
 * `CATALOGUE_SNAPSHOT_MEMORY` : une faute de frappe ne doit ni couper ni
 * activer une suppression en silence.
 */
export function optionalPurgeMode(key: string): PurgeMode {
  const value = process.env[key]?.trim().toLowerCase() ?? "";
  if (value === "") {
    return DEFAULT_PURGE_MODE;
  }
  if (isPurgeMode(value)) {
    return value;
  }
  throw new Error(
    `${key} vaut « ${value} » : seules « off », « dry-run » et « on » sont admises. ` +
      "Corriger la variable, ou la retirer pour revenir au défaut (dry-run, rien n'est supprimé).",
  );
}

/**
 * **La garde du réseau dans une transaction** — `NETWORK_IN_TRANSACTION`
 * (`documentation/todos/todo-reseau-hors-transaction.md`, 2026-11-06).
 * `report` par défaut ; une valeur inconnue refuse de démarrer, comme
 * `OUTBOX_PURGE` : une faute de frappe ne doit pas couper la mesure en silence.
 */
export function optionalNetworkCallMode(): NetworkCallMode {
  const value = process.env["NETWORK_IN_TRANSACTION"]?.trim().toLowerCase() ?? "";
  if (value === "") {
    return DEFAULT_NETWORK_CALL_MODE;
  }
  if (isNetworkCallMode(value)) {
    return value;
  }
  throw new Error(
    `NETWORK_IN_TRANSACTION vaut « ${value} » : seules « off », « report » et « enforce » sont admises. ` +
      "Corriger la variable, ou la retirer pour revenir au défaut (report : journalisé, rien n'est refusé).",
  );
}

/**
 * **L'émission automatique des factures** — `INVOICE_AUTOPILOT`, `off` par
 * défaut : une facture s'émet par le bouton du staff (décidé par Hugo le
 * 2026-12-01). `on` rallume le passage de 23h55 et son rattrapage horaire.
 * Une valeur inconnue refuse de démarrer : une faute de frappe ne doit pas
 * émettre des factures en silence.
 */
export function optionalInvoiceAutopilot(): boolean {
  const value = process.env["INVOICE_AUTOPILOT"]?.trim().toLowerCase() ?? "";
  if (value === "" || value === "off") {
    return false;
  }
  if (value === "on") {
    return true;
  }
  throw new Error(
    `INVOICE_AUTOPILOT vaut « ${value} » : seules « off » et « on » sont admises. ` +
      "Corriger la variable, ou la retirer pour revenir au défaut (off : les factures s'émettent au bouton).",
  );
}

/** AES-256 : la clé fait 32 octets, ni plus ni moins. */
const FIELD_ENCRYPTION_KEY_BYTES = 32;

/**
 * La clé du coffre de champs — `FIELD_ENCRYPTION_KEY`, en base64.
 *
 * Elle chiffre les coordonnées bancaires de nos clients au repos. Absente, la
 * décision de ce qu'il faut faire N'EST PAS ici : ce lecteur rend `null`, et
 * c'est `AppConfig` qui refuse de démarrer en production ou retombe sur la clé
 * de développement. La raison de ce partage est que le repli dépend de
 * `NODE_ENV`, que seul `AppConfig` a le droit de lire.
 *
 * ⚠️ Une clé mal dimensionnée échoue **ici, au démarrage**, et pas au premier
 * IBAN saisi : une moitié de configuration se découvre à l'usage, ce qui est
 * précisément ce qu'on ne veut pas d'un coffre.
 */
export function optionalFieldEncryptionKey(): Buffer | null {
  const raw = optionalString("FIELD_ENCRYPTION_KEY");
  if (raw === null) {
    return null;
  }

  const key = Buffer.from(raw, "base64");
  if (key.length !== FIELD_ENCRYPTION_KEY_BYTES) {
    throw new Error(
      `FIELD_ENCRYPTION_KEY : ${String(FIELD_ENCRYPTION_KEY_BYTES)} octets attendus en base64, ` +
        `${String(key.length)} reçus. Générez-en une avec : openssl rand -base64 32`,
    );
  }
  return key;
}

/**
 * L'URL de la base, **refusée au démarrage** si ce n'est pas un Postgres direct.
 *
 * 🔴 **Ce contrôle a remplacé une branche** (geste 8 de la sortie d'Accelerate,
 * 2026-09-22). Le service portait deux transports — l'adaptateur `pg` et
 * `accelerateUrl` — et le schéma de l'URL choisissait. La branche Accelerate a
 * été gardée le temps du retour arrière ; la production est passée à `pg` le
 * 2026-09-19 et l'a prouvé par `/health` (`{"database":"pg"}`, révision
 * `07fff0c`).
 *
 * La retirer sans rien mettre à la place aurait été le pire des deux mondes :
 * une URL `prisma+postgres://` aurait été passée telle quelle à l'adaptateur
 * `pg`, qui aurait échoué **à la première requête** par un message de pilote,
 * loin de sa cause. On REFUSE donc au démarrage, en nommant le cas — c'est la
 * seule chose qu'un exploitant puisse lire à 7 h du matin.
 *
 * ⚠️ Prisma retire Accelerate le **1er décembre 2026** : après cette date,
 * l'ancienne URL ne joint plus rien de toute façon. Pas de retour arrière :
 * l'ancien secret Accelerate est supprimé de GitHub (2026-10-19).
 */
export function postgresUrl(value: string): string {
  if (value.startsWith("postgresql://") || value.startsWith("postgres://")) {
    return value;
  }
  throw new Error(
    "DATABASE_LFD_URL ne pointe pas vers un Postgres direct (`postgresql://…`). " +
      "Une URL `prisma+postgres://…` vise Accelerate, que cette application ne sait " +
      "plus joindre depuis le 2026-09-22 (voir documentation/ops/base-de-production.md).",
  );
}

/**
 * `DATABASE_LFD_LISTEN_URL` : l'adresse directe de la même base pour l'écoute
 * des estampilles (décidé par Hugo le 2026-12-05). Posée, elle passe le même
 * contrôle que `DATABASE_LFD_URL`, et un refus la nomme. Absente : `null`,
 * l'écoute reste éteinte — un oubli ne fait jamais tomber l'API ; c'est le
 * workflow de déploiement qui le refuse.
 */
export function optionalListenUrl(): string | null {
  const value = optionalString("DATABASE_LFD_LISTEN_URL");
  if (value === null) {
    return null;
  }
  if (value.startsWith("postgresql://") || value.startsWith("postgres://")) {
    return value;
  }
  throw new Error(
    "DATABASE_LFD_LISTEN_URL ne pointe pas vers un Postgres direct (`postgresql://…`). " +
      "La corriger : console Prisma, base LFD_PROD, Connect, « Connection pooling » coupé.",
  );
}
