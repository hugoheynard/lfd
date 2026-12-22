/**
 * **Les niveaux de l'accès aux fonctionnalités**, sans zod.
 *
 * ⚠️ Ils vivent ICI et non dans `feature-access.ts` pour une raison de POIDS,
 * pas de rangement — la même que `platform-content.defaults.ts`. L'app cliente
 * a besoin de `isAtLeast` comme d'une vraie valeur, dès le démarrage ; la
 * prendre au baril du paquet embarquait zod dans son bundle initial. Mesuré le
 * 2026-09-14 : 1,44 Mo pour un budget d'erreur de 1,30 Mo en configuration
 * `cloudflare`, c'est-à-dire un déploiement qui échoue.
 *
 * Ce module n'importe rien. `feature-access.ts` le réexporte : le backend et le
 * baril n'y voient aucune différence. Un front importe ses valeurs par
 * `@lfd/contracts/feature-access-levels` — aucun ne le fait depuis le
 * 2026-10-09 (vérifié ce jour-là) : l'app cliente n'en tirait que `isAtLeast`
 * pour la boutique, retirée. Le sous-chemin reste, pour qu'une valeur ajoutée
 * ici ne repasse jamais par le baril et zod.
 *
 * Doc : `documentation/auth-inscription/le-profil-et-l-ouverture-de-compte-pro.md`, « L'accès aux fonctionnalités ».
 */

/**
 * Les niveaux d'une surface qu'on MONTRE ou qu'on cache dans une app cliente.
 *
 * ⚠️ Masquer n'est pas fermer : une clé à ces niveaux ne garde aucune route
 * serveur. Retirés le 2026-10-09 avec leurs clés, réintroduits le même jour pour
 * `facebookLogin` (Hugo) — un bouton qu'on cache, pas une porte qu'on ferme.
 */
export const VISIBILITY_LEVELS = ["hidden", "visible"] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

/**
 * Les niveaux d'une surface que le SERVEUR ferme : `closed` refuse la route en
 * 409, `open` la sert.
 *
 * ⚠️ Distincts de {@link VISIBILITY_LEVELS}, et c'est le sujet : masquer ne
 * ferme rien, `closed` si — la confusion que la contradiction du plan mandat
 * client a relevée (`documentation/comptabilite/mandat/le-mandat-cote-client.md`
 * §6 #1, 2026-09-14).
 */
export const GATE_LEVELS = ["closed", "open"] as const;
export type GateLevel = (typeof GATE_LEVELS)[number];

/** Une entrée du catalogue : ce que l'écran en montre, et ce que le code en décide. */
export interface FeatureDefinition<Level extends string> {
  readonly label: string;
  readonly description: string;
  /** Du plus fermé au plus ouvert. */
  readonly levels: readonly Level[];
  /** La valeur quand aucune dérogation n'est posée. */
  readonly defaultLevel: Level;
  /**
   * **Par quoi une exemption ouvre cette clé** — absent : par rien.
   *
   * - `email` : une adresse PROUVÉE, pour elle seule — une clé qui se teste
   *   avant toute société. Aucune clé ne s'exempte ainsi aujourd'hui ; le
   *   chemin reste pour la prochaine ;
   * - `company` : une société, pour tous ceux qui agissent pour elle dans son
   *   espace, sans héritage entre un principal et ses sites.
   *
   * Absent quand ouvrir à quelques-uns n'a pas de sens métier : un mandat de
   * prélèvement signé par un testeur est un vrai mandat, sur un vrai compte.
   * Le résolveur ignore alors toute exemption, et l'ajout est refusé.
   */
  readonly exemptBy?: FeatureExemptionKind;
}

/** Ce qu'une exemption désigne : une adresse prouvée, ou une société. */
export const FEATURE_EXEMPTION_KINDS = ["email", "company"] as const;
export type FeatureExemptionKind = (typeof FEATURE_EXEMPTION_KINDS)[number];

/**
 * **Les clés retirées le 2026-10-09** (Hugo) : `shop`, `orders`, `invoices`,
 * `desktopMenu`, `publicDelivery`. Leur comportement est désormais celui de leur
 * niveau le plus ouvert — boutique ouverte à la commande, menus et écrans
 * toujours montrés — et la livraison aux particuliers ne dépend plus que du
 * réglage admin « Livraison » (`openToB2c`), que la composition du panier
 * applique au devis comme à la passation. Deux réglages pour une même porte se
 * contredisaient. Les lignes de base qui les portent encore ne sont pas
 * effacées : le catalogue ne les connaît plus, l'écran admin les signale
 * (`unknown_key`) et rien ne les interprète.
 */

/**
 * **Le catalogue fermé.** Un flag de plus est une décision, pas une ligne qu'on
 * ajoute en passant (plan §7). Il ne portait plus que `customerMandate` le
 * matin du 2026-10-09 (cf. plus haut) ; `facebookLogin` s'y est ajouté le même
 * jour, à la demande de Hugo.
 */
export const FEATURE_CATALOGUE = {
  customerMandate: {
    label: "Mandat SEPA client",
    description:
      "La génération, le téléchargement et le dépôt du mandat de prélèvement depuis « Mon compte ». Fermé, les routes client du mandat refusent ; le staff garde tous ses gestes.",
    levels: GATE_LEVELS,
    defaultLevel: "closed",
    // 🔴 Non exemptible (`le-mandat-cote-client.md`, 2026-09-14) : ce que la clé
    // ouvre produit une autorisation de débit opposable, pas un aperçu.
  },
  facebookLogin: {
    label: "Connexion par Facebook",
    description:
      "Le bouton « Continuer avec Facebook » de l'accueil et de la fenêtre de connexion de la boutique. Visible, il ne fonctionne que si la connexion Facebook est aussi activée dans Auth0.",
    levels: VISIBILITY_LEVELS,
    defaultLevel: "hidden",
    // Non exemptible : l'écran de connexion précède toute identité, aucune
    // adresse ne peut donc compter — seul le niveau global a du sens.
    // Aucune garde serveur : cacher le bouton suffit, la connexion elle-même
    // se règle chez Auth0.
  },
  proSignupCallback: {
    label: "Rappel depuis l'inscription pro",
    description:
      "L'encart « être rappelé » sous le formulaire de la porte pro de l'inscription. Masqué, le professionnel s'inscrit sans pouvoir demander qu'on le rappelle depuis cette page.",
    levels: VISIBILITY_LEVELS,
    // Masqué par défaut (Hugo, 2026-10-27) : on l'ouvre quand quelqu'un est
    // là pour rappeler.
    defaultLevel: "hidden",
    // Non exemptible : la porte pro précède toute identité, comme le bouton
    // Facebook — seul le niveau global a du sens.
  },
  orderPlanner: {
    label: "Planificateur de commandes",
    description:
      "L'onglet « Planificateur » de la boutique pro : préparer ses commandes jour par jour, qui se passent seules au moment convenu. Fermé, l'entrée disparaît et les routes du planificateur refusent ; les cases déjà remplies se convertissent quand même en commandes à leur heure.",
    levels: GATE_LEVELS,
    // Fermé par défaut (Hugo, 2026-11-27) : on l'ouvre d'abord à quelques
    // clients par exemption, puis à tous.
    defaultLevel: "closed",
    // Exemptée société par société (Hugo, 2026-11-27) : on l'ouvre à un
    // client, pas à une personne. Ne produit que des brouillons de commande
    // pour cette société — rien d'opposable.
    exemptBy: "company",
  },
} as const satisfies Readonly<Record<string, FeatureDefinition<string>>>;

export type FeatureKey = keyof typeof FEATURE_CATALOGUE;
/** Les niveaux possibles d'une clé donnée. */
export type FeatureLevel<Key extends FeatureKey = FeatureKey> =
  (typeof FEATURE_CATALOGUE)[Key]["levels"][number];

/** Les clés, dans l'ordre du catalogue. */
export const FEATURE_KEYS: readonly FeatureKey[] = [
  "customerMandate",
  "facebookLogin",
  "proSignupCallback",
  "orderPlanner",
];

/**
 * Les clés qu'aucune exemption n'ouvre — calculées depuis le catalogue, pour
 * qu'une clé sans `exemptBy` n'ait pas à être recopiée ici.
 */
export type UnexemptibleFeatureKey = {
  [Key in FeatureKey]: (typeof FEATURE_CATALOGUE)[Key] extends { readonly exemptBy: string }
    ? never
    : Key;
}[FeatureKey];

/** Ce qu'une exemption de cette clé désigne, ou `null` si aucune ne l'ouvre. */
export function exemptionKindOf(key: FeatureKey): FeatureExemptionKind | null {
  const definition: FeatureDefinition<string> = FEATURE_CATALOGUE[key];
  return definition.exemptBy ?? null;
}

/** Vrai si une exemption, quelle qu'elle soit, peut ouvrir cette clé. */
export function isExemptible(key: FeatureKey): boolean {
  return exemptionKindOf(key) !== null;
}

/** Vrai si `key` est une clé du catalogue — une ligne de base peut en porter une disparue. */
export function isFeatureKey(key: string): key is FeatureKey {
  return FEATURE_KEYS.some((known) => known === key);
}

/** Les niveaux ordonnés d'une clé, typés largement pour les comparaisons. */
export function featureLevelsOf(key: FeatureKey): readonly string[] {
  return FEATURE_CATALOGUE[key].levels;
}

/** Vrai si `value` est un niveau de cette clé. */
export function isFeatureLevel<Key extends FeatureKey>(
  key: Key,
  value: string,
): value is FeatureLevel<Key> {
  return featureLevelsOf(key).includes(value);
}

/** Le niveau le plus ouvert d'une clé : celui qu'une exemption accorde. */
export function mostOpenLevel<Key extends FeatureKey>(key: Key): FeatureLevel<Key> {
  const levels: readonly FeatureLevel<Key>[] = FEATURE_CATALOGUE[key].levels;
  // Le catalogue est `as const` et chaque liste a au moins un niveau : le repli
  // sur le défaut ne se produit jamais, il évite seulement un `!`.
  return levels[levels.length - 1] ?? FEATURE_CATALOGUE[key].defaultLevel;
}

/**
 * **« Au moins tel niveau »** — le seul test qu'une garde écrit.
 *
 * Pure : l'ordre vient du catalogue, jamais d'une comparaison de chaînes.
 */
export function isAtLeast<Key extends FeatureKey>(
  key: Key,
  actual: FeatureLevel<Key>,
  required: FeatureLevel<Key>,
): boolean {
  const levels = featureLevelsOf(key);
  return levels.indexOf(actual) >= levels.indexOf(required);
}
