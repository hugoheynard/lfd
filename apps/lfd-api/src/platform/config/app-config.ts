import { hkdfSync } from "node:crypto";

import { Injectable } from "@nestjs/common";
import type { S3StorageConfig } from "@lfd/storage";

import type { NetworkCallMode } from "../database/network-call-mode.js";
import type { PurgeMode } from "../retention/purge-mode.js";
import { normalizeBootstrapEmail } from "./bootstrap-admin-email.js";
import { CARD_ACCOUNTS, type CardAccountName, type CardAccountSecrets } from "./card-accounts.js";
import {
  parseFolieEventAccessKey,
  parseFolieEventTicketKeys,
  type FolieEventTicketKeys,
} from "./folie-event-keys.js";
import { PAY_LINK_ORIGINS, type PayLinkOrigin } from "./pay-link-origins.js";
import {
  type RoutePlannerEndpoint,
  resolveRoutePlannerEndpoint,
} from "./route-planner-endpoint.js";

import {
  optionalAdminDevBypass,
  optionalAnalyticsConfig,
  optionalCardAccountSecrets,
  optionalCatalogueSnapshotMemory,
  optionalContainerApplicationId,
  optionalDevImpersonation,
  optionalFieldEncryptionKey,
  optionalJournalStrictFacts,
  optionalMailerConfig,
  optionalManagementCredentials,
  optionalMediaPublicBaseUrl,
  optionalPort,
  optionalNetworkCallMode,
  optionalPurgeMode,
  optionalR2Storage,
  optionalString,
  optionalStripeConfig,
  optionalWebPushConfig,
  optionalListenUrl,
  postgresUrl,
  required,
  type R2StorageState,
  type R2StorageUsage,
} from "./env-readers.js";

/**
 * Passerelle **unique** vers l'environnement.
 *
 * C'est le seul endroit du backend autorisé à lire `process.env` — la règle
 * ESLint `no-restricted-properties` interdit l'accès direct partout ailleurs.
 * Tout le reste passe par ces méthodes : **typées**, **validées une seule fois
 * au démarrage** (fail-fast plutôt qu'un `undefined` qui se propage), et
 * **substituables en test** via l'injection.
 */
/**
 * La connexion où naissent les identités **client**. Comme celle de l'équipe :
 * valeur **constatée dans le tenant**, pas devinée.
 *
 * Le défaut d'usine d'Auth0 (`Username-Password-Authentication`) était en place
 * et ne visait rien : ce tenant n'a que ses deux connexions nommées. Auth0
 * répondait donc en erreur — et pas le `409` qui aurait déclenché la reprise par
 * e-mail — si bien que **toute** ouverture d'accès remontait un `500`. Un défaut
 * plausible mais faux est pire que pas de défaut : il désigne silencieusement
 * une base d'utilisateurs qui n'existe pas.
 */
// `lfc-customers` depuis le 2026-10-09 : la connexion a été recréée sous ce
// nom (Auth0 ne renomme pas) ; `lfc-b2b-customers` porte encore les invités
// jamais entrés.
const DEFAULT_AUTH0_CUSTOMER_CONNECTION = "lfc-customers";

/**
 * La connexion où naissent les identités **de l'équipe**. Valeur constatée dans
 * le tenant, pas devinée : elle existe, et c'est elle qui sépare l'équipe des
 * clients chez le fournisseur d'identité.
 */
const DEFAULT_AUTH0_STAFF_CONNECTION = "lfc-staff";

@Injectable()
export class AppConfig {
  private readonly database: string;
  private readonly journalStrictFactsValue: boolean;
  private readonly auth0DomainValue: string;
  private readonly auth0AudienceValue: string;
  private readonly auth0ConnectionValue: string;
  private readonly auth0StaffConnectionValue: string;
  private readonly clientBaseUrlValue: string | null;
  private readonly management: Auth0ManagementCredentials | null;
  private readonly stripeValue: StripeConfig | null;
  private readonly cardAccountSecretsValue: ReadonlyMap<CardAccountName, CardAccountSecrets | null>;
  private readonly analyticsValue: AnalyticsConfig | null;
  private readonly containerApplicationIdValue: string | null;
  private readonly mailerValue: MailerConfig;
  private readonly webPushValue: WebPushConfig | null;
  private readonly portValue: number;
  private readonly impersonation: DevImpersonationConfig | null;
  private readonly adminAudienceValue: string | null;
  private readonly customerClientIdValue: string | null;
  private readonly bootstrapAdminEmailValue: string;
  private readonly revisionValue: string;
  private readonly adminBypass: boolean;
  private readonly recomputeTokenValue: string | null;
  private readonly adminBaseUrlValue: string | null;
  private readonly folieEventSiteUrlValue: string | null;
  private readonly geocoderUrlValue: string | null;
  private readonly shopShelfCacheUrlValue: string | null;
  private readonly dayVersionsCacheUrlValue: string | null;
  private readonly catalogueSnapshotMemoryValue: boolean;
  private readonly outboxPurgeModeValue: PurgeMode;
  private readonly mailRequestPurgeModeValue: PurgeMode;
  private readonly networkCallModeValue: NetworkCallMode;
  private readonly routePlannerEndpointValue: RoutePlannerEndpoint | null;
  private readonly diagnosticSecretValue: string | null;
  private readonly diagnosticBaseUrlValue: string | null;
  private readonly exposeDetail: boolean;
  private readonly production: boolean;
  private readonly listenUrl: string | null;
  private readonly fieldKey: Buffer;
  private readonly fieldKeyIsConfigured: boolean;
  private readonly folieEventAccessKeyValue: Buffer | null;
  private readonly folieEventTicketKeysValue: FolieEventTicketKeys | null;

  constructor() {
    this.database = postgresUrl(required("DATABASE_LFD_URL"));
    this.listenUrl = optionalListenUrl();
    this.auth0DomainValue = required("AUTH0_DOMAIN");
    this.auth0AudienceValue = required("AUTH0_AUDIENCE");
    this.auth0ConnectionValue =
      optionalString("AUTH0_CUSTOMER_CONNECTION") ?? DEFAULT_AUTH0_CUSTOMER_CONNECTION;
    this.auth0StaffConnectionValue =
      optionalString("AUTH0_STAFF_CONNECTION") ?? DEFAULT_AUTH0_STAFF_CONNECTION;
    this.clientBaseUrlValue = optionalString("CLIENT_BASE_URL");
    this.management = optionalManagementCredentials();
    this.stripeValue = optionalStripeConfig();
    this.cardAccountSecretsValue = new Map(
      CARD_ACCOUNTS.map((account) => [account.name, optionalCardAccountSecrets(account.env)]),
    );
    this.analyticsValue = optionalAnalyticsConfig();
    this.containerApplicationIdValue = optionalContainerApplicationId();
    this.mailerValue = optionalMailerConfig();
    this.webPushValue = optionalWebPushConfig();
    this.portValue = optionalPort("PORT", 3200);
    this.impersonation = optionalDevImpersonation();
    this.adminAudienceValue = optionalString("AUTH0_ADMIN_AUDIENCE");
    this.customerClientIdValue = optionalString("AUTH0_CUSTOMER_CLIENT_ID");
    this.bootstrapAdminEmailValue = normalizeBootstrapEmail(
      optionalString("BOOTSTRAP_ADMIN_EMAIL") ?? "",
    );
    this.adminBypass = optionalAdminDevBypass();
    this.journalStrictFactsValue = optionalJournalStrictFacts();
    this.recomputeTokenValue = optionalString("RECOMPUTE_TOKEN");
    this.adminBaseUrlValue = optionalString("ADMIN_BASE_URL");
    this.folieEventSiteUrlValue = optionalString("FOLIE_EVENT_SITE_URL");
    this.geocoderUrlValue = optionalString("BAN_GEOCODER_URL");
    this.shopShelfCacheUrlValue = optionalString("SHOP_SHELF_CACHE_URL");
    this.dayVersionsCacheUrlValue = optionalString("DAY_VERSIONS_CACHE_URL");
    this.catalogueSnapshotMemoryValue = optionalCatalogueSnapshotMemory();
    this.outboxPurgeModeValue = optionalPurgeMode("OUTBOX_PURGE");
    this.mailRequestPurgeModeValue = optionalPurgeMode("MAIL_REQUEST_PURGE");
    this.networkCallModeValue = optionalNetworkCallMode();
    this.revisionValue = optionalString("APP_REVISION") ?? "inconnue";
    this.production = (process.env["NODE_ENV"]?.trim() ?? "") === "production";
    this.routePlannerEndpointValue = resolveRoutePlannerEndpoint({
      url: optionalString("ROUTE_PLANNER_URL"),
      token: optionalString("ROUTE_PLANNER_TOKEN"),
      production: this.production,
    });
    this.diagnosticSecretValue = optionalString("DIAGNOSTIC_SECRET");
    this.diagnosticBaseUrlValue = optionalString("DIAGNOSTIC_BASE_URL");
    this.exposeDetail = !this.production;
    const configuredFieldKey = optionalFieldEncryptionKey();
    this.fieldKeyIsConfigured = configuredFieldKey !== null;
    this.fieldKey = resolveFieldEncryptionKey(configuredFieldKey, this.production);
    this.folieEventAccessKeyValue = parseFolieEventAccessKey(
      optionalString("FOLIE_EVENT_ACCESS_KEY"),
    );
    this.folieEventTicketKeysValue = parseFolieEventTicketKeys(
      optionalString("FOLIE_EVENT_TICKET_KEYS"),
    );
  }

  /**
   * La clé du coffre de champs — celle qui scelle les coordonnées bancaires de
   * nos clients au repos.
   *
   * Résolue **au démarrage** : en production, son absence empêche de booter.
   * Voir {@link resolveFieldEncryptionKey} pour la raison du repli hors
   * production.
   */
  fieldEncryptionKey(): Buffer {
    return this.fieldKey;
  }

  /**
   * **La clé qui signe les liens d'annulation des invités** (doc
   * `documentation/commandes/annulation/annulation-par-le-client.md`, lot C6,
   * C6.4 ; décidé le 2026-10-13 : pas de variable d'environnement de plus).
   *
   * DÉRIVÉE de la clé du coffre par HKDF-SHA256, sous une étiquette dédiée :
   * la clé de chiffrement ne sert jamais telle quelle à signer, et deux usages
   * ne partagent pas une clé. Conséquence assumée : **une rotation de
   * `FIELD_ENCRYPTION_KEY` tue aussi tous les liens d'annulation déjà
   * envoyés** (`documentation/ops/secrets-et-variables.md`).
   */
  cancellationLinkKey(): Buffer {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), CANCELLATION_LINK_KEY_INFO, 32),
    );
  }

  /**
   * **La clé des empreintes d'adresses recherchées dans le suivi des e-mails**
   * (`documentation/mail/le-suivi-des-e-mails.md`, décision 8, T2).
   *
   * Une recherche par adresse se trace sans garder l'adresse : la trace porte
   * `HMAC-SHA256(adresse normalisée)` sous cette clé. DÉRIVÉE de la clé du
   * coffre par HKDF-SHA256, sous son étiquette, comme les liens d'annulation :
   * pas de variable de plus, deux usages ne partagent pas une clé. Une rotation
   * de `FIELD_ENCRYPTION_KEY` rend les empreintes déjà rangées incomparables
   * aux nouvelles — sans effet sur l'accès, qui ne compare jamais deux empreintes.
   */
  mailRecipientSearchKey(): Buffer {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), MAIL_RECIPIENT_SEARCH_KEY_INFO, 32),
    );
  }

  /**
   * **La clé des jetons de désinscription** (plan
   * `documentation/mail/la-desinscription-et-l-accord.md`, règle 4, U2).
   *
   * DÉRIVÉE de la clé du coffre par HKDF-SHA256 sous son étiquette, comme les
   * liens d'annulation. Les liens n'expirent pas : ils meurent à la rotation
   * de `FIELD_ENCRYPTION_KEY` ou à un changement d'étiquette — décision
   * irréversible pour les e-mails déjà partis.
   */
  mailUnsubscribeTokenKey(): Buffer {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), MAIL_UNSUBSCRIBE_TOKEN_KEY_INFO, 32),
    );
  }

  /**
   * **La clé de l'empreinte des adresses du registre de préférence** (plan
   * `la-desinscription-et-l-accord.md`, contradiction : « l'effacement ne
   * rouvre pas la porte »). L'empreinte survit à l'effacement de l'adresse ;
   * une clé, jamais un hachage nu qui se renverse par dictionnaire. Une
   * rotation de `FIELD_ENCRYPTION_KEY` rend les empreintes rangées
   * incomparables : les désinscriptions effacées cesseraient de protéger.
   */
  mailMarketingPrintKey(): Buffer {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), MAIL_MARKETING_PRINT_KEY_INFO, 32),
    );
  }

  /**
   * **La clé des jetons de confirmation d'un accord marketing** (plan
   * `la-desinscription-et-l-accord.md`, règle 18, C1) : même famille que
   * celle de désinscription, sous son étiquette propre — un jeton de
   * désinscription ne s'ouvre pas comme une confirmation, ni l'inverse.
   * Le lien vaut 7 jours ; une rotation de `FIELD_ENCRYPTION_KEY` éteint les
   * liens en cours, qu'une nouvelle demande remplace.
   */
  mailMarketingConfirmTokenKey(): Buffer {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), MAIL_MARKETING_CONFIRM_KEY_INFO, 32),
    );
  }

  /**
   * **La clé des empreintes des jetons de lien de paiement** (doc
   * `documentation/payment/les-liens-de-paiement.md`) : `token_hash` est le
   * HMAC-SHA-256 du jeton sous cette clé.
   *
   * DÉRIVÉE de la clé du coffre par HKDF-SHA256 sous son étiquette, comme les
   * liens d'annulation : pas de variable de plus, deux usages ne partagent
   * pas une clé. Une rotation de `FIELD_ENCRYPTION_KEY` rend introuvables
   * tous les liens déjà envoyés — et illisibles leurs scellés.
   */
  payLinkTokenKey(): Buffer {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), PAY_LINK_TOKEN_KEY_INFO, 32),
    );
  }

  /**
   * Les origines des liens de paiement, chacune avec sa racine publique
   * résolue — `null` quand l'environnement ne la pose pas : le lien est
   * alors refusé, jamais composé sur une adresse inventée.
   */
  payLinkOrigins(): readonly PayLinkOrigin[] {
    const roots = { client: this.clientBaseUrlValue } as const;
    return PAY_LINK_ORIGINS.map((origin) => ({
      name: origin.name,
      label: origin.label,
      providerApp: origin.providerApp,
      publicRoot: roots[origin.publicRoot],
    }));
  }

  /**
   * La clé du coffre vient-elle de l'environnement, ou du repli de développement ?
   *
   * Lu par le bulletin de démarrage. La distinction compte parce qu'elle est
   * **invisible à l'usage** : dans les deux cas les IBAN se scellent et se
   * relisent, et rien ne sépare un coffre réel d'un coffre en carton — sauf
   * cette ligne au démarrage.
   */
  hasOwnFieldEncryptionKey(): boolean {
    return this.fieldKeyIsConfigured;
  }

  /**
   * Racine publique du back-office, pour les liens des e-mails internes.
   *
   * **Optionnelle** : sans elle, un e-mail part sans bouton plutôt qu'avec un
   * lien cassé. Inventer une URL par défaut donnerait un bouton qui ne mène
   * nulle part, ce qui est pire que pas de bouton.
   */
  adminBaseUrl(): string | null {
    return this.adminBaseUrlValue;
  }

  /** Vrai en production (`NODE_ENV=production`). Choisit notamment l'allowlist CORS. */
  isProduction(): boolean {
    return this.production;
  }

  /**
   * URL de connexion à la db commerce. Nommée `DATABASE_LFD_URL` — préfixée par
   * app pour ne pas collisionner avec les autres bases (admin, PIM) si les env
   * se partagent un jour.
   *
   * Deux schémas acceptés, et c'est le schéma qui choisit le transport (cf.
   * {@link databaseTransport}).
   */
  databaseUrl(): string {
    return this.database;
  }

  /**
   * L'URL directe de la connexion d'écoute des estampilles (`LISTEN
   * cache_stamps`, que le pooler ne relaie pas) : `DATABASE_LFD_LISTEN_URL`.
   * `null` quand elle n'est pas posée : l'écoute reste éteinte et les sujets
   * poussés relisent par requête. Le workflow de déploiement refuse de
   * déployer sans elle ; l'API, elle, démarre quand même.
   */
  stampListenUrl(): string | null {
    return this.listenUrl;
  }

  /** Tenant Auth0, sans schéma ni slash — ex. `lfc.eu.auth0.com`. */
  auth0Domain(): string {
    return this.auth0DomainValue;
  }

  /** Identifier de l'API déclarée dans Auth0. */
  auth0Audience(): string {
    return this.auth0AudienceValue;
  }

  /**
   * Nom de la **connexion base de données** Auth0 où naissent les identités
   * client (`AUTH0_CUSTOMER_CONNECTION`). Un défaut plutôt qu'un réglage obligatoire,
   * pour la même raison que côté équipe : l'exiger ferait échouer le boot en dev
   * et en CI pour une valeur que personne ne change. Mais ce défaut est celui du
   * **tenant**, pas celui d'usine d'Auth0 — cf. {@link DEFAULT_AUTH0_CUSTOMER_CONNECTION}.
   */
  auth0DatabaseConnection(): string {
    return this.auth0ConnectionValue;
  }

  /**
   * Nom de la connexion Auth0 où naissent les identités **de l'équipe**
   * (`AUTH0_STAFF_CONNECTION`).
   *
   * Distincte de la connexion client, et c'est tout l'intérêt : un client ne
   * peut pas s'authentifier contre une surface interne, et ce refus arrive
   * avant le moindre code applicatif. Une même adresse présente des deux côtés
   * donne **deux identités**, avec deux `sub` — voulu : deux rôles, deux
   * sessions.
   */
  auth0StaffConnection(): string {
    return this.auth0StaffConnectionValue;
  }

  /**
   * Racine publique de l'espace **client**, pour les liens des e-mails qui lui
   * sont adressés. Optionnelle comme celle du back-office : sans elle on omet la
   * destination de retour, plutôt que d'inventer une URL qui ne mène nulle part.
   */
  clientBaseUrl(): string | null {
    return this.clientBaseUrlValue;
  }

  /**
   * L'adresse de la **Base Adresse Nationale** pour « Situer les arrêts »
   * (plan de tournée, lot 7, L7-C9) — `https://api-adresse.data.gouv.fr` en
   * production —, ou `null` : le géocodage est alors DÉSACTIVÉ, et les points
   * ne viennent que du carnet. Délibérément sans défaut : les e2e et le poste
   * de dev ne doivent pas envoyer d'adresses de clients sur le réseau sans
   * qu'on l'ait écrit.
   */
  geocoderUrl(): string | null {
    return this.geocoderUrlValue;
  }

  /**
   * L'adresse du **magasin des rayons pro** (`le-rayon-en-cache.md`, C2)
   * — `http://objets.interne/rayons`, posée par le Worker lui-même à côté du
   * gestionnaire de sortie qui l'intercepte (`container/worker.ts`) —, ou
   * `null` : aucun magasin, chaque rayon se calcule depuis la base (dev local
   * hors wrangler, e2e). Délibérément sans défaut : hors du conteneur, ce nom
   * ne mène nulle part.
   */
  shopShelfCacheUrl(): string | null {
    return this.shopShelfCacheUrlValue;
  }

  /**
   * L'adresse de l'objet des journées — `DAY_VERSIONS_CACHE_URL`, posée par le
   * Worker à côté du gestionnaire de sortie qui l'intercepte
   * (`container/day-versions-store.ts`). `null` hors du conteneur (dev local
   * hors wrangler, e2e) : chaque question relit alors la base. Sans défaut,
   * comme {@link shopShelfCacheUrl}.
   */
  dayVersionsCacheUrl(): string | null {
    return this.dayVersionsCacheUrlValue;
  }

  /**
   * Le sel de l'empreinte des personnes servies par les objets partagés
   * (onglet Cache de la santé). DÉRIVÉ de la clé du coffre par HKDF-SHA256
   * sous son étiquette, comme les autres empreintes : pas de variable de plus
   * (décidé par Hugo le 2026-11-12). Une rotation de `FIELD_ENCRYPTION_KEY`
   * ne fausse que le compte de l'heure en cours.
   */
  cachePersonSalt(): string {
    return Buffer.from(
      hkdfSync("sha256", this.fieldKey, Buffer.alloc(0), CACHE_SERVED_PERSON_KEY_INFO, 32),
    ).toString("hex");
  }

  /**
   * L'instantané du catalogue est-il gardé en mémoire ? `CATALOGUE_SNAPSHOT_MEMORY`,
   * `on` par défaut ; `off` = l'arrêt d'urgence, chaque requête relit la base
   * (`le-catalogue-en-memoire.md`, § 2.2).
   */
  catalogueSnapshotMemory(): boolean {
    return this.catalogueSnapshotMemoryValue;
  }

  /**
   * Le cran de sûreté de la purge de la boîte d'envoi — `OUTBOX_PURGE`,
   * `dry-run` par défaut : rien n'est supprimé sans décision de Hugo
   * (2026-11-06, `plan-service-e-mails.md` § 7).
   */
  outboxPurgeMode(): PurgeMode {
    return this.outboxPurgeModeValue;
  }

  /**
   * La garde des appels sortants dans une transaction — `NETWORK_IN_TRANSACTION`,
   * `report` par défaut (`todo-reseau-hors-transaction.md`, 2026-11-06).
   */
  networkCallMode(): NetworkCallMode {
    return this.networkCallModeValue;
  }

  /** Le même cran pour le suivi des e-mails — `MAIL_REQUEST_PURGE`, `dry-run` par défaut. */
  mailRequestPurgeMode(): PurgeMode {
    return this.mailRequestPurgeModeValue;
  }

  /**
   * Où joindre le **calcul routier** (plan de tournée, lot 8 bis) — en
   * production `https://lafoliecoffee.info/api/route-planner`, par la passerelle, avec
   * le jeton `ROUTE_PLANNER_TOKEN` —, ou `null` : « Proposer », « Chronométrer » et le
   * simulateur refusent (L10b-C5, plus de vol d'oiseau). En production, une
   * adresse sans `https://` ou sans jeton vaut `null` (L8b-C4, voir
   * {@link resolveRoutePlannerEndpoint}). Sans défaut, comme la BAN : ni le poste de
   * dev ni les e2e ne sortent sur le réseau sans qu'on l'ait écrit.
   */
  routePlannerEndpoint(): RoutePlannerEndpoint | null {
    return this.routePlannerEndpointValue;
  }

  /**
   * Le secret de diagnostic — le même que la passerelle vérifie sur
   * `x-lfd-diagnostic` —, ou `null`. Il ne sert qu'aux mesures lancées depuis
   * la Santé (`documentation/ops/mesures-privees.md`, § 4) ; absent, la
   * mesure se dit non configurée. Jamais journalisé, jamais rendu.
   */
  diagnosticSecret(): string | null {
    return this.diagnosticSecretValue;
  }

  /**
   * L'adresse publique de l'API derrière la passerelle
   * (`https://lafoliecoffee.info/api/lfd`), d'où partent ces mesures, ou `null`.
   */
  diagnosticBaseUrl(): string | null {
    return this.diagnosticBaseUrlValue;
  }

  /**
   * Identifiants **M2M** de la Management API Auth0, ou `null` si le canal n'est
   * pas configuré.
   *
   * Volontairement **optionnel**, contrairement aux autres réglages Auth0 : il ne
   * sert qu'au changement d'e-mail. Le rendre obligatoire empêcherait l'API de
   * démarrer en développement et en CI pour une fonctionnalité marginale. C'est
   * l'adaptateur qui refuse explicitement l'opération quand c'est `null` — pas le
   * boot qui échoue.
   */
  auth0ManagementCredentials(): Auth0ManagementCredentials | null {
    return this.management;
  }

  /**
   * De quoi parler au stockage d'un **usage** donné, ou `null` s'il n'est pas
   * configuré.
   *
   * Chaque usage porte son bucket ET ses clés : un jeton n'ouvre que le sien.
   * Seuls l'endpoint et la région restent communs — ce sont des faits du compte.
   *
   * Optionnel comme le M2M : l'API démarre sans (dev, CI). C'est l'adaptateur
   * qui refuse explicitement quand c'est `null` — le reste de l'app fonctionne,
   * seul cet usage est indisponible.
   */
  r2Storage(usage: R2StorageUsage): S3StorageConfig | null {
    return optionalR2Storage(usage).config;
  }

  /**
   * L'état complet d'un stockage — dont le cas « à moitié posé », que
   * {@link AppConfig.r2Storage} réduit à `null` comme n'importe quelle absence.
   *
   * Deux lecteurs seulement en ont besoin : le bulletin de démarrage, qui doit
   * NOMMER ce qui manque, et l'adaptateur, qui doit refuser en le disant. Tout
   * le reste ne veut savoir que si le canal est utilisable.
   */
  r2StorageState(usage: R2StorageUsage): R2StorageState {
    return optionalR2Storage(usage);
  }

  /**
   * L'adresse publique du bucket média, sans barre finale, ou `null`.
   *
   * Elle ne fait pas partie du triplet de l'usage : le droit d'écrire dans un
   * bucket et l'existence d'un domaine qui le sert sont deux décisions
   * distinctes, et on peut avoir la première sans la seconde.
   */
  mediaPublicBaseUrl(): string | null {
    return optionalMediaPublicBaseUrl();
  }

  /**
   * Les origines d'où le bloc `mail` accepte de copier une image : celle de
   * la médiathèque, et elle seule — par construction, sans réglage (Hugo,
   * 2026-11-08). Sans adresse de médias, aucune : toute copie est refusée.
   */
  mailImageOrigins(): readonly string[] {
    const media = this.mediaPublicBaseUrl();
    return media === null ? [] : [new URL(media).origin];
  }

  /**
   * Configuration **Stripe** (encaissement carte des commandes `per_order`), ou
   * `null` si le canal n'est pas configuré.
   *
   * Optionnel comme le M2M et le stockage : l'API démarre sans (le reste de la
   * plateforme — panier, commandes sur terme différé — fonctionne). Le
   * rapport de démarrage et la sonde Stripe la lisent ; les cartes lisent les
   * mêmes variables par le registre des comptes (`cardAccountSecrets`).
   *
   * Les trois valeurs vont ensemble : la clé secrète (`sk_…`) signe les appels
   * serveur, le secret de webhook (`whsec_…`) authentifie les événements reçus, la
   * clé publique (`pk_…`, **non secrète**) part au navigateur pour le Payment
   * Element.
   */
  stripeConfig(): StripeConfig | null {
    return this.stripeValue;
  }

  /**
   * Les secrets d'un compte d'encaissement par carte du registre
   * (`card-accounts.ts`, plan M2 §3.2), ou `null` s'ils manquent — alors le
   * bloc `card-payment` n'instancie pas ce compte et le journalise ; le
   * démarrage, lui, ne tombe pas.
   */
  cardAccountSecrets(account: CardAccountName): CardAccountSecrets | null {
    return this.cardAccountSecretsValue.get(account) ?? null;
  }

  /** `null` ⇒ OPS lira des données de répétition, et l'annoncera. */
  analyticsConfig(): AnalyticsConfig | null {
    return this.analyticsValue;
  }

  /**
   * Ce qu'il faut pour lire CPU et mémoire du container de l'API : le compte
   * et le jeton d'Analytics Engine, plus l'identifiant de l'application.
   * `null` ⇒ la carte dit « non mesuré », elle ne répète rien et n'invente rien.
   */
  containerMetricsConfig(): ContainerMetricsConfig | null {
    if (this.analyticsValue === null || this.containerApplicationIdValue === null) {
      return null;
    }
    return { ...this.analyticsValue, applicationId: this.containerApplicationIdValue };
  }

  /**
   * Réglages e-mail. **Toujours présent** — contrairement à Stripe : sans clé,
   * `apiKey` vaut `null` et le mailer part à blanc (il journalise au lieu
   * d'envoyer). C'est ce qui permet au développement, aux tests et à la CI de
   * tourner sans compte fournisseur, sans qu'aucun appelant n'ait à le savoir.
   */
  mailerConfig(): MailerConfig {
    return this.mailerValue;
  }

  /**
   * La clé du HMAC des liens d'accès aux billets de Folie Event, ou `null` —
   * alors l'inscription et « mes billets » répondent 503.
   */
  folieEventAccessKey(): Buffer | null {
    return this.folieEventAccessKeyValue;
  }

  /**
   * L'adresse du site public de Folie Event (`https://folie-events.com`), ou
   * `null` — alors les e-mails des billets partent sans le lien « mes
   * billets » : le QR de chaque billet y est quand même.
   */
  folieEventSiteUrl(): string | null {
    return this.folieEventSiteUrlValue;
  }

  /** Les clés Ed25519 du QR des billets de Folie Event, ou `null` (même conséquence). */
  folieEventTicketKeys(): FolieEventTicketKeys | null {
    return this.folieEventTicketKeysValue;
  }

  /** La paire VAPID, ou `null` — alors aucune notification n'est poussée. */
  webPushConfig(): WebPushConfig | null {
    return this.webPushValue;
  }

  /** Port d'écoute de l'API. */
  port(): number {
    return this.portValue;
  }

  /**
   * Impersonation de **DÉVELOPPEMENT**, ou `null` si désactivée.
   *
   * Quand elle est active (`AUTH_DEV_IMPERSONATE=true`), le guard **court-circuite
   * la vérification du jeton Auth0** et résout un `User` de la base directement.
   * C'est un bypass d'authentification : il ne doit JAMAIS exister ailleurs qu'en
   * local. Le garde-fou est ici, au boot — `optionalDevImpersonation` **refuse de
   * démarrer** si le flag est mis avec `NODE_ENV=production` (fail-closed).
   */
  devImpersonation(): DevImpersonationConfig | null {
    return this.impersonation;
  }

  /**
   * Audience Auth0 de la surface **staff** (app admin), ou `null` si non
   * configurée. Distincte de l'audience client (`AUTH0_AUDIENCE`) — c'est elle
   * qui sépare les deux surfaces (Invariant C). Optionnelle : l'API démarre sans
   * (dev par bypass, CI) ; c'est `AdminTokenVerifier` qui **refuse** tout token
   * quand elle est `null` (fail-closed).
   */
  auth0AdminAudience(): string | null {
    return this.adminAudienceValue;
  }

  /**
   * `client_id` de la **SPA boutique** chez Auth0, ou `null` si non configuré.
   *
   * Ce n'est pas un secret : le `client_id` d'une application publique voyage
   * déjà en clair dans chaque URL `/authorize` et dans le bundle servi au
   * navigateur. Il est ici parce que l'API en a besoin comme **audience
   * attendue** d'un id_token émis à cette SPA — sans lui, `aud` ne se compare à
   * rien.
   *
   * **Optionnel, délibérément.** La production tourne aujourd'hui sans cette
   * variable : la rendre obligatoire ferait échouer le démarrage au premier
   * déploiement qui embarque ce code, avant qu'elle ait été posée. C'est
   * `IdTokenVerifier` qui **refuse** la vérification quand elle est `null`
   * (fail-closed), exactement comme `AdminTokenVerifier` sur l'audience staff.
   */
  auth0CustomerClientId(): string | null {
    return this.customerClientIdValue;
  }

  /**
   * Bypass d'authentification **staff** de DÉVELOPPEMENT (surface `/admin/*`).
   *
   * Actif si `AUTH_ADMIN_DEV_BYPASS=true` **ou** si l'impersonation client est
   * active (`AUTH_DEV_IMPERSONATE=true`) : c'est **le même interrupteur « auth
   * off en dev »**, on ne demande pas de flag séparé pour l'admin. Quand il est
   * actif, `/admin/*` ne vérifie aucun token (le guard pose un staff synthétique).
   *
   * **Fail-closed** : les deux flags refusent de démarrer avec
   * `NODE_ENV=production` (cf. leurs helpers), donc `adminDevBypass()` est
   * toujours `false` en prod.
   */
  adminDevBypass(): boolean {
    return this.adminBypass || this.impersonation !== null;
  }

  /**
   * Le journal lève-t-il sur un fait hors catalogue, ou le signale-t-il et
   * l'écrit quand même ? Strict sous les harnais de test, jamais en production
   * (cf. `optionalJournalStrictFacts`, et `JournalFactCheck`).
   */
  journalFactsStrict(): boolean {
    return this.journalStrictFactsValue;
  }

  /**
   * E-mail de l'**admin racine** (`BOOTSTRAP_ADMIN_EMAIL`), semé au boot et
   * protégé de toute suppression, rétrogradation ou renommage.
   *
   * Configurable **par déploiement** : c'est la porte de secours du back-office,
   * et elle ne sert que si elle pointe une boîte que quelqu'un relève vraiment.
   * Un compte Auth0 doit exister à cette adresse dans la connexion staff, sinon
   * personne n'entre au premier déploiement.
   */
  bootstrapAdminEmail(): string {
    return this.bootstrapAdminEmailValue;
  }

  /**
   * La révision **réellement en cours d'exécution** (`APP_REVISION`).
   *
   * Gravée dans l'image au build, jamais transmise par le Worker : c'est ce qui
   * en fait une réponse fiable à « qu'est-ce qui tourne ? ». Une variable du
   * Worker changerait sans que l'image change, et l'instance mentirait sur
   * elle-même.
   *
   * `"inconnue"` en développement, où aucune image n'est construite.
   */
  revision(): string {
    return this.revisionValue;
  }

  /**
   * Jeton partagé qui protège `POST /admin/recompute` (le recalcul batch du
   * read-model `lead_score`). Le **Cloudflare Cron Trigger** le présente dans
   * l'en-tête `x-lfc-recompute-token` ; le container le compare à cette valeur.
   * `null` si non configuré — le guard **refuse alors tout** en prod (fail-closed),
   * sauf sous le bypass de dev qui court-circuite la vérification.
   */
  recomputeToken(): string | null {
    return this.recomputeTokenValue;
  }

  /**
   * Faut-il joindre le **détail technique** d'une erreur 500 à la réponse HTTP ?
   *
   * `true` hors production, `false` en production. Le message renvoyé au client
   * reste **toujours** neutre (cf. `AppErrorFilter`) : ce flag n'ouvre qu'un champ
   * `detail` **supplémentaire**, pour lire la cause dans l'onglet réseau en dev
   * sans avoir à ouvrir les logs serveur. En prod il est fermé — zéro indice
   * exploitable ne sort de l'API.
   */
  exposeErrorDetail(): boolean {
    return this.exposeDetail;
  }
}

/** Réglage de l'impersonation de dev : le sujet par défaut (ou `null`). */
export interface DevImpersonationConfig {
  /** `auth0_sub` ou e-mail par défaut à impersonater, ou `null` (alors header requis). */
  readonly subject: string | null;
}

/** Application M2M autorisée sur la Management API du tenant. */
export interface Auth0ManagementCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

/**
 * Réglages Stripe. `secretKey` et `webhookSecret` sont **secrets** (serveur only) ;
 * `publishableKey` est publique (destinée au bundle navigateur). Le préfixe
 * `sk_test_`/`pk_test_`/`whsec_` distingue le mode test du live — on ne le contrôle
 * pas ici (Stripe le porte dans la clé), mais tout le module suppose le mode test.
 */
/**
 * Réglages e-mail transactionnel (Resend).
 *
 * `staffInbox` est l'adresse qui reçoit les **alertes internes** (un rendez-vous
 * pris, une demande de rappel déposée). Elle est distincte de `replyTo` : l'une
 * dit où l'équipe est prévenue, l'autre où un client répond.
 */
/**
 * De quoi signer un envoi **Web Push**.
 *
 * `publicKey` est publique par construction : elle voyage dans chaque
 * abonnement de navigateur et sert au service de push à vérifier notre
 * signature. `privateKey` ne quitte jamais le serveur.
 */
export interface WebPushConfig {
  readonly publicKey: string;
  readonly privateKey: string;
  /** `mailto:` ou URL — comment nous joindre, exigé par la norme VAPID. */
  readonly subject: string;
}

export interface MailerConfig {
  /** Clé Resend, ou `null` — alors le mailer tourne à blanc. */
  readonly apiKey: string | null;
  readonly fromAddress: string;
  readonly replyTo: string | null;
  /** Boîte de l'équipe commerciale, ou `null` : aucune alerte interne ne part. */
  readonly staffInbox: string | null;
  /**
   * Secret de signature des webhooks (`whsec_…`), ou `null`.
   *
   * Absent, la route de réception **refuse tout** : elle ne peut rien prouver,
   * et accepter faute de secret laisserait n'importe qui déclarer que nos
   * e-mails rebondissent.
   */
  readonly webhookSecret: string | null;
}

/**
 * Ce qu'il faut pour LIRE Analytics Engine (l'écriture, elle, se fait dans la
 * passerelle par un binding — aucun secret côté Worker).
 */
export interface AnalyticsConfig {
  readonly accountId: string;
  readonly apiToken: string;
}

/** La lecture des métriques du container de l'API (GraphQL Analytics de Cloudflare). */
export interface ContainerMetricsConfig extends AnalyticsConfig {
  readonly applicationId: string;
}

export interface StripeConfig {
  readonly secretKey: string;
  readonly webhookSecret: string;
  readonly publishableKey: string;
}

/** L'étiquette HKDF des liens d'annulation : la changer tue tous les liens envoyés. */
const CANCELLATION_LINK_KEY_INFO = "lfd/order-cancellation-link/v1";

/** L'étiquette HKDF des empreintes d'adresses recherchées (suivi des e-mails, T2). */
const MAIL_RECIPIENT_SEARCH_KEY_INFO = "lfd/mail-recipient-search/v1";

/** L'étiquette HKDF des jetons de désinscription (plan de désinscription, règle 4). */
const MAIL_UNSUBSCRIBE_TOKEN_KEY_INFO = "lfd/mail-unsubscribe/v1";

/** L'étiquette HKDF des empreintes du registre de préférence marketing. */
const MAIL_MARKETING_PRINT_KEY_INFO = "lfd/mail-unsubscribe-print/v1";
const CACHE_SERVED_PERSON_KEY_INFO = "lfd/cache-served-person/v1";
/** Étiquette HKDF des empreintes de jetons de lien de paiement. */
const PAY_LINK_TOKEN_KEY_INFO = "lfd/pay-link-token/v1";
/** L'étiquette HKDF des jetons de confirmation d'un accord (C1) : distincte des deux autres. */
const MAIL_MARKETING_CONFIRM_KEY_INFO = "lfd/mail-marketing-confirm/v1";

/**
 * 🔴 **Une clé absente ne doit jamais équivaloir à « pas de chiffrement ».**
 *
 * En production, l'absence de `FIELD_ENCRYPTION_KEY` **empêche le démarrage**.
 * C'est le seul comportement acceptable : un backend qui boote sans clé
 * écrirait des IBAN en clair dans une colonne que tout le monde croit scellée,
 * et l'erreur ne se découvrirait qu'en lisant la base — c'est-à-dire jamais.
 *
 * Hors production, le repli est une clé **publique, écrite ici en clair et
 * volontairement reconnaissable**. Elle n'est pas un secret et ne prétend pas
 * l'être : elle existe pour qu'un dépôt fraîchement cloné démarre, et pour que
 * les e2e traversent le **vrai** chemin de chiffrement plutôt qu'un double.
 *
 * ⚠️ Le repli change la SOURCE de la clé, jamais l'algorithme : c'est le même
 * `AesGcmFieldCipher` dans les deux cas. Un double transparent en test aurait
 * laissé le scellement inéprouvé là où il compte.
 *
 * La garde porte sur `NODE_ENV=production`, comme tout le reste du fichier.
 */
function resolveFieldEncryptionKey(configured: Buffer | null, isProduction: boolean): Buffer {
  if (configured !== null) {
    return configured;
  }
  if (isProduction) {
    throw new Error(
      "FIELD_ENCRYPTION_KEY est obligatoire en production : sans elle, les coordonnées " +
        "bancaires des clients seraient écrites en clair. Générez-en une avec : " +
        "openssl rand -base64 32",
    );
  }
  return Buffer.from(DEVELOPMENT_FIELD_KEY, "base64");
}

/**
 * ⚠️ **Clé de DÉVELOPPEMENT, publique et sans valeur.** Elle est dans le dépôt à
 * dessein : la publier ici évite qu'un poste en invente une et que deux
 * développeurs ne puissent plus relire la base de l'autre. Aucune donnée réelle
 * n'est scellée avec elle — la production refuse de démarrer sans la sienne.
 */
const DEVELOPMENT_FIELD_KEY = "ZGV2ZWxvcHBlbWVudC1zZXVsZW1lbnQtcGFzLXByb2Q=";
