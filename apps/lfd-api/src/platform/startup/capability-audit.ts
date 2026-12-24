/**
 * L'inventaire des **canaux optionnels** : ce que l'app sait faire, et ce
 * qu'elle ne saura pas faire ce matin.
 *
 * Trois variables seulement font échouer le démarrage (base, domaine et
 * audience Auth0) : sans elles, rien ne fonctionne, et mourir tôt vaut mieux
 * que servir des erreurs. Tout le reste éteint **une** capacité — et rendre ces
 * réglages obligatoires mettrait la boutique hors ligne pour une invitation
 * cassée, ce qui serait un très mauvais échange.
 *
 * Le défaut n'était donc pas l'optionnalité : c'était le **silence**. Le système
 * savait, il l'écrivait dans un log que personne ne lit, et le symptôme
 * apparaissait des heures plus tard sous une forme qui n'orientait vers rien
 * (« Aucun accès », un bouton qui rend 500). C'est arrivé deux fois le même
 * jour — d'où ce module.
 *
 * **Pur et sans dépendance** : il prend un état, il rend une liste. Il ne lit ni
 * `process.env`, ni l'horloge, et ne journalise rien — c'est ce qui permet de le
 * tester en énumérant les cas plutôt qu'en fabriquant un environnement.
 */

/** L'état des réglages, réduit à ce qui décide d'une capacité. */
export interface CapabilitySnapshot {
  readonly hasManagementCredentials: boolean;
  readonly hasAdminAudience: boolean;
  /** Le `client_id` de la SPA boutique — l'audience d'un id_token de preuve. */
  readonly hasCustomerClientId: boolean;
  readonly hasMailerKey: boolean;
  readonly hasMailerWebhookSecret: boolean;
  readonly hasWebPushKeys: boolean;
  /** Une clé de coffre PROPRE est configurée — pas le repli de développement. */
  readonly hasOwnFieldEncryptionKey: boolean;
  readonly hasStorage: boolean;
  /** Bucket média **et** domaine public : l'un sans l'autre ne sert à rien. */
  readonly hasMediaStorage: boolean;
  /** Le stockage des pièces attachées aux commandes d'un client. */
  readonly hasCustomerStorage: boolean;
  /** Le stockage des papiers du fournil — fiches atelier, compte à produire. */
  readonly hasProductionStorage: boolean;
  readonly hasStripe: boolean;
  readonly hasClientBaseUrl: boolean;
  readonly hasAdminBaseUrl: boolean;
  /** L'adresse de la Base Adresse Nationale : « Situer les arrêts » (livraison, lot 7). */
  readonly hasGeocoderUrl: boolean;
  /**
   * Le calcul routier joignable : une adresse, et en production un jeton et
   * `https://` (livraison, lots 8 et 8 bis).
   */
  readonly hasRoadRouting: boolean;
  /** Le secret de diagnostic ET l'adresse de la passerelle : « Mesurer » de la Santé. */
  readonly hasRouteTimings: boolean;
  /** Compte, jeton ET application Containers : la lecture du CPU de l'API. */
  readonly hasContainerMetrics: boolean;
  /**
   * Le magasin des rayons (lots C2, C3 du cache du catalogue) : posé par le
   * Worker lui-même en production, absent en local et dans les e2e.
   */
  readonly hasShelfCache: boolean;
  /**
   * L'objet des journées : posé par le Worker lui-même en production, absent
   * en local et dans les e2e.
   */
  readonly hasDayVersionsCache: boolean;
  /**
   * L'adresse d'écoute des estampilles de cache (`DATABASE_LFD_LISTEN_URL`) :
   * sans elle, les sujets poussés (les droits du staff) relisent leur
   * estampille à chaque requête.
   */
  readonly hasStampListener: boolean;
  /** Les deux clés de la billetterie de Folie Event : le lien d'accès ET la signature du QR. */
  readonly hasFolieEventKeys: boolean;
  readonly hasFolieEventSiteUrl: boolean;
}

/**
 * Gravité d'une capacité manquante — elle décide du **niveau de journal**, donc
 * de ce qui réveille quelqu'un.
 *
 * - `blocking` : une porte du produit est fermée. En production, ça se répare
 *   aujourd'hui, pas cette semaine.
 * - `degraded` : quelque chose marche moins bien, sans empêcher d'opérer.
 */
export type CapabilitySeverity = "blocking" | "degraded";

/** Une capacité éteinte, dite dans les mots de la personne qui la subira. */
export interface MissingCapability {
  /** Le nom **métier** — pas celui de la variable. */
  readonly capability: string;
  /** La variable à poser. C'est l'action, elle doit être copiable telle quelle. */
  readonly setting: string;
  /** Ce qui ne marchera pas, du point de vue de qui s'en sert. */
  readonly consequence: string;
  readonly severity: CapabilitySeverity;
}

/**
 * @returns les capacités éteintes, **les bloquantes d'abord** — un journal se lit
 *   par le haut, et l'ordre de déclaration n'a aucune raison d'être l'ordre
 *   d'importance.
 */
export function auditCapabilities(snapshot: CapabilitySnapshot): readonly MissingCapability[] {
  const missing = CHECKS.filter((check) => !check.present(snapshot)).map(toMissing);
  return [...missing].sort(bySeverity);
}

interface Check extends MissingCapability {
  readonly present: (snapshot: CapabilitySnapshot) => boolean;
}

/**
 * Une ligne par capacité. Ajouter un réglage optionnel **et** sa ligne ici est
 * le geste complet ; l'ajouter sans sa ligne recrée exactement la panne
 * silencieuse qu'on vient de corriger.
 */
const CHECKS: readonly Check[] = [
  {
    capability: "Surface d'administration",
    setting: "AUTH0_ADMIN_AUDIENCE",
    consequence:
      "aucun jeton staff n'est accepté : tout /admin/* refuse, y compris à un administrateur",
    severity: "blocking",
    present: (s) => s.hasAdminAudience,
  },
  {
    capability: "Rattachement d'une méthode de connexion",
    setting: "AUTH0_CUSTOMER_CLIENT_ID",
    // Dégradé, pas bloquant : personne ne perd l'accès à son compte, et aucune
    // porte d'entrée ne se ferme. Ce qui est éteint, c'est d'AJOUTER Google ou
    // Facebook à un compte existant — sans ce `client_id`, l'audience d'un
    // id_token ne se compare à rien, et la vérification refuse (fail-closed).
    consequence:
      "personne ne peut ajouter Google ou Facebook à son compte depuis son profil ; se connecter reste possible par la méthode déjà en place",
    severity: "degraded",
    present: (s) => s.hasCustomerClientId,
  },
  {
    capability: "Fournisseur d'identité (Auth0 Management)",
    setting: "AUTH0_M2M_CLIENT_ID / AUTH0_M2M_CLIENT_SECRET",
    consequence: "aucune invitation possible, ni pour l'équipe ni pour un client",
    severity: "blocking",
    present: (s) => s.hasManagementCredentials,
  },
  {
    capability: "Courrier transactionnel",
    setting: "RESEND_MAILER_B2B_API_KEY (ou RESEND_API_KEY)",
    consequence:
      "les e-mails sont rendus et journalisés, mais ne partent pas — une invitation ne parvient à personne",
    severity: "blocking",
    present: (s) => s.hasMailerKey,
  },
  {
    capability: "Retour du courrier",
    setting: "RESEND_WEBHOOK_SECRET",
    // Dégradé et non bloquant : les e-mails partent quand même. Ce qu'on perd,
    // c'est de SAVOIR qu'ils ne sont pas arrivés — une adresse morte reste
    // indiscernable d'une invitation ignorée, ce qui se paie en clients qu'on
    // croit joints.
    consequence:
      "les e-mails partent, mais on n'apprend jamais lesquels ont rebondi — une adresse morte reste indiscernable d'une invitation ignorée",
    severity: "degraded",
    present: (s) => s.hasMailerWebhookSecret,
  },
  {
    capability: "Notifications poussées",
    setting: "VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY",
    // Dégradé : la cloche sonne toujours DANS le back-office. Ce qu'on perd,
    // c'est d'apprendre quelque chose sans avoir l'écran ouvert — le cas qui
    // justifiait le téléphone.
    consequence:
      "la cloche fonctionne à l'écran, mais aucun téléphone ne vibre — on n'apprend rien sans avoir le back-office ouvert",
    severity: "degraded",
    present: (s) => s.hasWebPushKeys,
  },
  {
    capability: "Coffre des coordonnées bancaires",
    setting: "FIELD_ENCRYPTION_KEY",
    // 🔴 Ce réglage ne peut PAS manquer en production : `AppConfig` refuse d'y
    // démarrer sans lui. Si cette ligne s'affiche, c'est donc hors production —
    // et ce qu'elle signale n'est pas une capacité éteinte mais une capacité
    // qui MARCHE avec une clé publique, écrite dans le dépôt.
    //
    // C'est exactement le genre d'état qu'on ne découvre pas tout seul : tout
    // fonctionne, les IBAN se scellent et se relisent, et rien à l'écran ne
    // distingue un coffre réel d'un coffre en carton.
    consequence:
      "les IBAN des clients sont scellés avec la clé de DÉVELOPPEMENT, qui est publique — le coffre fonctionne mais ne protège rien",
    severity: "degraded",
    present: (s) => s.hasOwnFieldEncryptionKey,
  },
  {
    capability: "Paiement",
    setting: "STRIPE_SECRET_KEY",
    consequence: "le paiement par carte au checkout est indisponible",
    severity: "blocking",
    present: (s) => s.hasStripe,
  },
  {
    capability: "Stockage des KBIS",
    setting:
      "R2_KBIS_BUCKET / R2_KBIS_ACCESS_KEY_ID / R2_KBIS_SECRET_ACCESS_KEY (+ R2_ENDPOINT / R2_REGION)",
    consequence: "les KBIS ne peuvent être ni déposés ni téléchargés",
    severity: "degraded",
    present: (s) => s.hasStorage,
  },
  {
    capability: "Stockage des pièces client",
    setting:
      "R2_CUSTOMERS_EU_BUCKET / R2_CUSTOMERS_EU_ACCESS_KEY_ID / R2_CUSTOMERS_EU_SECRET_ACCESS_KEY",
    // Le bon de commande se REFABRIQUE à l'identique tant que la commande n'a
    // pas bougé — le rendu est déterministe. Un stockage absent ne perd donc
    // rien : il fait seulement refabriquer à chaque téléchargement. Ce qu'on
    // perdrait, c'est l'archive d'une révision qu'un avenant a remplacée.
    consequence:
      "les confirmations de commande sont refabriquées à chaque téléchargement, et aucune révision n'est archivée",
    severity: "degraded",
    present: (s) => s.hasCustomerStorage,
  },
  {
    capability: "Stockage des papiers du fournil",
    setting: "R2_PRODUCTION_BUCKET / R2_PRODUCTION_ACCESS_KEY_ID / R2_PRODUCTION_SECRET_ACCESS_KEY",
    // 🔴 **Ce quatrième usage n'était annoncé NULLE PART** avant le 2026-09-21,
    // alors que les trois autres l'étaient. Et c'est celui dont l'absence a duré
    // le plus longtemps sans que personne le voie — précisément parce que ce
    // rapport ne savait pas le nommer. Un audit qui couvre trois buckets sur
    // quatre apprend à faire confiance à son silence.
    //
    // Même conduite que les pièces client : le rendu est déterministe, donc
    // l'absence ne perd rien tant que le CODE ne bouge pas. Un tirage après un
    // déploiement qui touche le rendu ne rend plus le même papier que celui qui
    // est affiché au four.
    consequence:
      "les fiches atelier et le compte à produire sont refabriqués à chaque tirage, et rien n'est archivé",
    severity: "degraded",
    present: (s) => s.hasProductionStorage,
  },
  {
    capability: "Stockage des visuels",
    setting:
      "R2_MEDIA_BUCKET / R2_MEDIA_ACCESS_KEY_ID / R2_MEDIA_SECRET_ACCESS_KEY / R2_MEDIA_PUBLIC_BASE_URL",
    // Les quatre vont ensemble, et l'adresse publique compte autant que les
    // clés : un bucket qu'aucun domaine ne sert ferait ranger des octets en
    // enregistrant des URL que personne ne résout — une panne qui ne se voit
    // qu'à l'affichage, longtemps après le dépôt.
    consequence: "aucune image ne peut être déposée ; le catalogue reste aux URL saisies à la main",
    severity: "degraded",
    present: (s) => s.hasMediaStorage,
  },
  {
    capability: "Retour d'e-mail vers l'espace client",
    setting: "CLIENT_BASE_URL",
    consequence:
      "après avoir posé son mot de passe, un client atterrit sur une page Auth0 au lieu de la boutique",
    severity: "degraded",
    present: (s) => s.hasClientBaseUrl,
  },
  {
    capability: "Retour d'e-mail vers le back-office",
    setting: "ADMIN_BASE_URL",
    consequence: "même chose pour l'équipe, côté back-office",
    severity: "degraded",
    present: (s) => s.hasAdminBaseUrl,
  },
  {
    capability: "Géocodage des arrêts de livraison",
    setting: "BAN_GEOCODER_URL",
    consequence:
      "« Situer les arrêts » est refusé : seuls les points GPS du carnet situent une livraison, les autres restent à répartir à la main",
    severity: "degraded",
    present: (s) => s.hasGeocoderUrl,
  },
  {
    capability: "Planificateur de tournées (calcul routier)",
    setting:
      "ROUTE_PLANNER_URL (https:// en production) / ROUTE_PLANNER_TOKEN (exigé en production)",
    consequence:
      "« Proposer », « Chronométrer » et le simulateur de tournée sont refusés : il n'y a plus de repli à vol d'oiseau (L10b-C5), les tournées existantes restent composables à la main",
    severity: "degraded",
    present: (s) => s.hasRoadRouting,
  },
  {
    capability: "Écoute des estampilles de cache (droits du staff)",
    setting: "DATABASE_LFD_LISTEN_URL",
    consequence:
      "les droits du staff relisent leur estampille à chaque requête au lieu de l'apprendre par l'écoute : justes, mais plus de lectures facturées",
    severity: "degraded",
    present: (s) => s.hasStampListener,
  },
  {
    capability: "Vitesse des routes (bouton « Mesurer » de la Santé)",
    setting: "DIAGNOSTIC_SECRET / DIAGNOSTIC_BASE_URL",
    consequence:
      "« Mesurer » répond « secret non configuré » ou « adresse non configurée » : la boutique n'est pas touchée, seules les mesures manquent",
    severity: "degraded",
    present: (s) => s.hasRouteTimings,
  },
  {
    capability: "CPU et mémoire du container de l'API (carte de santé)",
    setting:
      "CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_ANALYTICS_TOKEN / CLOUDFLARE_API_CONTAINER_APPLICATION_ID",
    consequence:
      "la case API de la page Santé dit « CPU non mesuré » : seule la pression de latence reste lisible, et elle n'est pas un CPU",
    severity: "degraded",
    present: (s) => s.hasContainerMetrics,
  },
  {
    capability: "Cache des rayons de la boutique",
    setting: "SHOP_SHELF_CACHE_URL (posée par le Worker de l'API)",
    consequence:
      "chaque rayon se calcule depuis la base à chaque visite : la boutique fonctionne, mais chaque visite coûte ses lectures, et l'interrupteur `ops_shelf_cache` répond que le cache n'est pas configuré",
    severity: "degraded",
    present: (s) => s.hasShelfCache,
  },
  {
    capability: "Inscriptions de Folie Events",
    setting: "FOLIE_EVENT_ACCESS_KEY / FOLIE_EVENT_TICKET_KEYS",
    // Dégradé : aucune page publique ne s'en sert avant FE3, et le reste de
    // l'API n'en dépend pas. Les deux vont ensemble : sans l'une, on émettrait
    // des billets dont le lien ou le QR ne se fabrique pas.
    consequence:
      "s'inscrire à une soirée, voir ses billets et en rendre un répondent 503 : aucun billet n'est émis ; le programme et le back-office fonctionnent",
    severity: "degraded",
    present: (s) => s.hasFolieEventKeys,
  },
  {
    capability: "Lien « mes billets » des e-mails de Folie Events",
    setting: "FOLIE_EVENT_SITE_URL",
    consequence:
      "les e-mails des billets partent sans le lien « mes billets » : le QR de chaque billet y est, mais rendre un billet ou retrouver ses liens ne se fait pas depuis l'e-mail",
    severity: "degraded",
    present: (s) => s.hasFolieEventSiteUrl,
  },
  {
    capability: "Cache des numéros de journée",
    setting: "DAY_VERSIONS_CACHE_URL (posée par le Worker de l'API)",
    consequence:
      "chaque question sur le numéro d'une journée relit la base : tout fonctionne, mais chaque lecture coûte une requête de plus",
    severity: "degraded",
    present: (s) => s.hasDayVersionsCache,
  },
];

/** Retire la sonde : ce qu'on publie est un constat, pas un prédicat. */
function toMissing(check: Check): MissingCapability {
  return {
    capability: check.capability,
    setting: check.setting,
    consequence: check.consequence,
    severity: check.severity,
  };
}

/**
 * Le soupçon de **faute de frappe** : des variables posées à moitié.
 *
 * Délibérément HORS de {@link auditCapabilities}, et pas par scrupule de
 * rangement. L'audit inventorie des capacités depuis des booléens ; ceci porte
 * des NOMS, et l'y glisser aurait forcé un tableau dans un instantané que ce
 * module promet « réduit à des booléens ». C'est la porte d'inventaire qui l'a
 * dit, en refusant le mélange.
 *
 * Un canal absent est un CHOIX (poste de dev, CI). Un canal dont deux valeurs
 * sur trois sont posées est un ACCIDENT — et il se lit autrement.
 *
 * @returns l'anomalie, ou `null` si rien n'est à moitié posé.
 */
export function halfConfiguredSettings(names: readonly string[]): MissingCapability | null {
  if (names.length === 0) {
    return null;
  }
  return {
    capability: "Réglages posés à moitié",
    setting: names.join(", "),
    consequence:
      "le canal correspondant est ÉTEINT alors qu'il a l'air configuré — vérifiez l'orthographe du nom, c'est presque toujours ça",
    severity: "blocking",
  };
}

function bySeverity(left: MissingCapability, right: MissingCapability): number {
  const rank = (severity: CapabilitySeverity): number => (severity === "blocking" ? 0 : 1);
  return rank(left.severity) - rank(right.severity);
}
