import { z } from "zod";

import { optionalLocalizedTextSchema } from "./localized.js";
import type { ImagePalette } from "./media-palette.js";
import type { LocalizedText } from "./shared.js";

/**
 * **Ce qu'un dépôt d'image accepte** — la seule source, lue des deux côtés.
 *
 * 🔴 Elles vivaient dans le domaine du serveur, et l'écran n'en disait RIEN :
 * le seul moyen d'apprendre qu'un fichier est trop lourd était de se le faire
 * refuser. Pire, deux gabarits recopiaient déjà la liste des formats en dur —
 * une troisième copie aurait fini par diverger, et l'écran aurait annoncé une
 * règle que le serveur n'applique pas.
 *
 * Le serveur les lit pour REFUSER, l'écran pour PRÉVENIR. Les deux ne peuvent
 * plus se contredire.
 */
export const MEDIA_LIMITS = {
  /**
   * Liste d'**acceptation**, pas de refus : ce qui n'y est pas est refusé, et
   * l'ajout d'un format est une décision qu'on relit. Le SVG en est exclu
   * nommément — il est exécuté par le navigateur qui l'affiche, donc l'accepter
   * mettrait du script sur notre domaine média.
   */
  acceptedTypes: ["image/png", "image/jpeg", "image/webp"],
  /** Ce que l'attribut `accept` d'un `<input type="file">` attend. */
  accept: "image/png,image/jpeg,image/webp",
  /** Les mêmes, tels qu'on les dit à un humain. */
  formatLabels: ["PNG", "JPEG", "WebP"],
  /**
   * Plafond **métier**, par fichier. Une photo de produit publiée dépasse
   * rarement 2 Mo une fois exportée ; 10 Mo laisse passer un export brut sans
   * laisser passer une vidéo renommée.
   */
  maxBytes: 10 * 1024 * 1024,
  /**
   * Garde de **transport**, par requête. Ce n'est pas une règle : c'est une
   * protection contre le déni de service, et elle coupe bien plus haut que le
   * plafond métier. La dire à l'écran embrouillerait — on n'annonce que
   * `maxBytes`.
   */
  transportMaxBytes: 25 * 1024 * 1024,
  /** En deçà, ce n'est pas un visuel de catalogue : c'est une icône ou une erreur. */
  minEdgePixels: 200,
} as const;

/**
 * Les visuels, **indépendamment de ce qui les porte**.
 *
 * Ces formes vivaient dans `product.ts`, du temps où une fiche était le seul
 * porteur possible. Une FAMILLE en porte aussi désormais, et faire dépendre le
 * contrat des familles de celui des produits aurait posé une hiérarchie qui
 * n'existe pas : ni l'un ni l'autre ne possède la bibliothèque.
 */

/**
 * Ce qu'on a constaté d'un visuel qu'on héberge. Tout est nullable : un visuel
 * saisi par son URL n'a rien de tout ça, et `null` veut dire « pas mesuré »,
 * jamais « zéro » — un écran ne doit pas le coercer en dimension.
 */
export interface MediaFactsView {
  readonly width: number | null;
  readonly height: number | null;
  readonly bytes: number | null;
  readonly contentType: string | null;
}

/**
 * Le point à garder au centre quand le cadre n'a pas la forme de l'image.
 * Fractions de 0 à 1, depuis le coin haut-gauche.
 *
 * 🔴 **DÉCIDÉ, pas mesuré** — d'où sa place HORS de {@link MediaFactsView},
 * dont le contrat dit que `null` veut dire « pas mesuré ». Ici, `null` veut
 * dire « personne ne s'est prononcé », et le cadrage retombe au centre. Le
 * centre choisi et le centre par défaut sont deux états distincts : les
 * confondre obligerait à deviner lequel on lit.
 */
export interface FocalPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * **Un dépôt refusé**, tel que l'écran le relit.
 *
 * 🔴 Il existe parce que le compte rendu d'un import en lot vivait en MÉMOIRE :
 * fermer l'onglet l'effaçait, et « qu'est-ce qui n'est pas entré hier » n'avait
 * aucune réponse.
 *
 * ⚠️ **Il ne permet pas de rejouer.** Un fichier refusé n'a pas été stocké : il
 * n'y a pas d'octets à renvoyer. Cette ligne dit QUOI retrouver et POURQUOI ça
 * a échoué. Offrir « Réessayer » dessus promettrait un geste impossible à
 * tenir — seule la file en mémoire de l'écran, qui détient les fichiers, peut
 * le faire.
 */
export interface MediaUploadFailureView {
  readonly id: string;
  /** Le nom envoyé par le navigateur — la seule prise pour le retrouver. */
  readonly fileName: string;
  /** La phrase française du refus, telle qu'elle a été montrée. */
  readonly reason: string;
  readonly code: string;
  /**
   * ⚠️ `null` = **pas mesurable**, jamais « zéro ». Un refus pour type non
   * supporté n'a, par construction, pas de type constaté.
   */
  readonly bytes: number | null;
  readonly contentType: string | null;
  /** `null` hors requête : un script n'a pas d'acteur, et « système » mentirait. */
  readonly actorName: string | null;
  /** ISO 8601. */
  readonly occurredAt: string;
}

/**
 * **Qui affiche une image** — une ligne de la liste des porteurs.
 *
 * 🔴 Elle existe parce que `uses` est un NOMBRE, et qu'un nombre empêche sans
 * débloquer : le refus de suppression disait « 3 fiches l'affichent » sans
 * permettre d'en trouver une seule. Le garde-fou devenait un mur.
 *
 * ⚠️ `label` n'est jamais vide — un porteur sans nom se désigne par son
 * identifiant. Une ligne sans mot ne se clique pas.
 */
export interface MediaCarrierView {
  /** Elle décide de l'écran vers lequel le lien renvoie — cf. {@link MEDIA_CARRIER_KINDS}. */
  readonly kind: MediaCarrierKind;
  readonly id: string;
  readonly label: string;
}

/**
 * **Les natures de porteur** — la seule liste, que le canal des porteurs du
 * serveur et l'écran lisent tous deux (fondue le 2026-10-11 : elle était
 * écrite deux fois, et une nature ajoutée d'un seul côté aurait rendu un lien
 * vers nulle part).
 *
 * `storefront` = un objet de la vitrine du commerce (`id` = son identifiant,
 * `home` pour la porte de l'accueil) ; `operation` = une opération datée du
 * référentiel (`id` = sa clé), ou la copie que le commerce en a reçue au push.
 * `folie_shop_product` = un produit du catalogue de la Folie Shop (`id` = son
 * identifiant), dans une de ses galeries (`folie-shop/le-catalogue.md`, § 5.8).
 * `folie_shop_collection` = une collection de la Folie Shop (`id` = son
 * identifiant), par son image de couverture (même plan, § 5.11).
 * `folie_event_theme` = un thème de Folie Event (`id` = son identifiant), par
 * son affiche ; `folie_event_event` = un de ses événements, de même. `restricted` = un porteur que la personne n'a pas le droit de
 * connaître : il compte, sans nom ni lien (`folie-event/plan-e1.md`, § 6).
 */
export const MEDIA_CARRIER_KINDS = [
  "product",
  "category",
  "storefront",
  "operation",
  "folie_shop_product",
  "folie_shop_collection",
  "folie_event_theme",
  "folie_event_recurring_event",
  "folie_event_event",
  "restricted",
] as const;
export type MediaCarrierKind = (typeof MEDIA_CARRIER_KINDS)[number];

/**
 * **Combien de mots-clés une image porte au plus**, une fois dédoublonnés —
 * la seule borne, lue par le domaine pour refuser et par le schéma du corps.
 * Elles disaient 30 et 60 jusqu'au 2026-10-11 : deux bornes qui ne disent pas
 * la même chose finissent par laisser croire que la plus large est la règle.
 */
export const MEDIA_MAX_TAGS_PER_IMAGE = 30;

/**
 * Une image de la **bibliothèque**, telle que la médiathèque la montre.
 *
 * 🔴 Pas d'identifiant, et ce n'est pas un oubli : l'identité d'une image est
 * son URL, qui est le SHA-256 de son contenu.
 *
 * ⚠️ Cette phrase disait « la table des actifs est en réalité un journal de
 * lignes — chaque enregistrement d'une section Visuels en recrée une par
 * image ». C'était vrai, et ça ne l'est plus depuis le 2026-09-23 : un index
 * unique sur l'URL fait qu'une image y occupe UNE ligne, et les fiches n'y
 * écrivent plus du tout. La conclusion, elle, n'a pas bougé — seule l'adresse
 * traverse deux sauvegardes, et c'est pourquoi elle sert d'identité.
 */
export interface LibraryMediaView extends MediaFactsView {
  readonly url: string;
  /** L'étiquette de bibliothèque ; `''` = personne ne l'a nommée. */
  readonly name: string;
  /**
   * Les mots par lesquels on la retrouve — libres, à plat, normalisés
   * (découpés, minuscules, dédoublonnés) à l'écriture. `[]` = pas taguée.
   */
  readonly tags: readonly string[];
  /** Le texte alternatif, dans les langues où il est écrit. */
  readonly alt: LocalizedText;
  readonly focal: FocalPoint | null;
  /**
   * Combien de porteurs l'affichent — fiches et familles confondues.
   *
   * Sert à DIRE avant de refuser : on ne supprime pas une image qu'un porteur
   * affiche. Sans ce compte, l'écran proposerait une suppression que le
   * serveur rejetterait, et la règle s'apprendrait par un échec.
   *
   * 🔴 Cette phrase disait « les clés étrangères le tiennent en base ». Elles
   * ne le tiennent plus depuis le 2026-09-23 : la bibliothèque a son propre
   * schéma, les porteurs la référencent par URL sans clé étrangère, et la
   * règle vit dans le code — `DiscardMediaHandler` compte et refuse (409), le
   * ramassage s'abstient si un porteur se tait. Croire que Postgres garde
   * encore ce mur ferait retirer le garde-fou applicatif.
   */
  readonly uses: number;
  /** L'entrée dans la bibliothèque — le PREMIER dépôt de ces octets. */
  readonly depositedAt: string;
  /** Sa série (L3, 2026-10-10) — `null` = aucune. */
  readonly series: MediaSeriesRefView | null;
  /**
   * Ses couleurs (L9, 2026-10-11) — `null` = pas encore calculée : l'écran la
   * calcule et la pose par `PUT /media/palette`.
   */
  readonly palette: ImagePalette | null;
}

/** La série d'une image, telle qu'une tuile la montre. */
export interface MediaSeriesRefView {
  readonly id: string;
  readonly title: string;
  /** `AAAA-MM-JJ`, ou `null` : jour de prise de vue inconnu. */
  readonly shotOn: string | null;
}

/**
 * Une page de la bibliothèque, le total du filtre, et de quoi lire la suivante.
 *
 * `next` est un curseur OPAQUE : on le renvoie tel quel en `?after=`, on ne le
 * lit pas. `null` = plus rien après. ⚠️ Une page peut revenir plus courte que
 * `limit` — voire vide — avec un `next` non nul : c'est `next`, et lui seul,
 * qui dit s'il faut continuer.
 */
export interface MediaLibraryPageView {
  readonly items: readonly LibraryMediaView[];
  /** Le total **du filtre**, jamais celui du fonds. */
  readonly total: number;
  readonly next: string | null;
}

/**
 * Les ordres du fonds (plan L2, 2026-10-10).
 *
 * - `deposited` — le dépôt, le plus récent d'abord (défaut) ;
 * - `name` — l'étiquette, alphabétique, les images sans étiquette en dernier ;
 * - `uses` — le nombre d'emplois, le plus employé d'abord ;
 * - `shot` — le jour de prise de vue de la série, le plus récent d'abord, les
 *   images sans série ou sans date en dernier (L3, 2026-10-10).
 */
export const MEDIA_LIBRARY_SORTS = ["deposited", "name", "uses", "shot"] as const;
export type MediaLibrarySort = (typeof MEDIA_LIBRARY_SORTS)[number];

/** Un jour nu, `AAAA-MM-JJ`, lu à l'heure de Paris par le serveur. */
const libraryDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "jour attendu au format AAAA-MM-JJ");

/** Un drapeau d'URL : `1`/`true` le lève, `0`/`false` le baisse. */
const libraryFlagSchema = z
  .enum(["1", "true", "0", "false"])
  .transform((raw) => raw === "1" || raw === "true");

/**
 * **La FORME d'une demande de page** — `GET /media`.
 *
 * Le serveur borne `limit` lui-même (100 au plus) : une taille plus grande est
 * ramenée, pas refusée, comme avant ce schéma. `offset` reste accepté pour
 * l'écran qui ne lit pas encore `next` ; `after` le remplace.
 *
 * `tags` est une liste à VIRGULES et non un paramètre répété : `?tags=a&tags=b`
 * rend une chaîne pour un seul et un tableau pour deux — une forme qui change
 * avec le nombre d'éléments. Un tag ne contient jamais de virgule (la
 * normalisation d'écriture découpe dessus).
 */
export const mediaLibraryQuerySchema = z.object({
  limit: z.coerce.number().int().optional(),
  offset: z.coerce.number().int().min(0).optional(),
  after: z.string().min(1).optional(),
  sort: z.enum(MEDIA_LIBRARY_SORTS).default("deposited"),
  q: z.string().optional(),
  tags: z
    .string()
    .optional()
    .transform((raw) => {
      const tags = (raw ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter((tag) => tag !== "");
      // Rien demandé = AUCUN filtre, pas « filtre sur aucun tag ».
      return tags.length === 0 ? undefined : tags;
    }),
  /** Premier jour de dépôt retenu, inclus. */
  from: libraryDaySchema.optional(),
  /** Dernier jour de dépôt retenu, inclus. */
  to: libraryDaySchema.optional(),
  /**
   * Premier jour de PRISE DE VUE retenu, inclus (L11, 2026-10-11) : le jour de
   * la série, sinon le jour de dépôt — la date de la frise des couleurs.
   */
  shotFrom: libraryDaySchema.optional(),
  /** Dernier jour de prise de vue retenu, inclus — même date que `shotFrom`. */
  shotTo: libraryDaySchema.optional(),
  /** Seulement les images sans aucun mot-clé. */
  untagged: libraryFlagSchema.optional(),
  /** Seulement les images qu'aucun porteur n'affiche. */
  unused: libraryFlagSchema.optional(),
  /** Seulement les images de cette série (L3) — son identifiant. */
  series: z.string().min(1).optional(),
});
export type MediaLibraryQuery = z.infer<typeof mediaLibraryQuerySchema>;

/**
 * Ce que rend un dépôt d'image : l'entrée de bibliothèque créée.
 *
 * Les dimensions viennent d'ici et **ne repartent pas** dans l'enregistrement :
 * le serveur les a mesurées, il les relira lui-même au rattachement plutôt que
 * de les redemander à un navigateur qui pourrait en dire autre chose.
 */
export interface UploadedMediaView extends MediaFactsView {
  readonly id: string;
  readonly url: string;
  /** La série de l'image — celle d'ORIGINE si elle était déjà au fonds (D2). */
  readonly seriesId: string | null;
  /**
   * `true` : ces octets étaient déjà au fonds, et RIEN n'a changé — ni la
   * série, ni l'étiquette (D2, 2026-10-10). Le compte rendu du lot le dit.
   */
  readonly alreadyInLibrary: boolean;
}

/**
 * Ce qu'un écran DÉCIDE d'une image — par opposition à ce qu'on en a mesuré.
 *
 * Clé = l'**URL**, parce qu'elle EST l'identité d'une image : le SHA-256 de
 * son contenu, une ligne par image depuis le 2026-09-23 (la phrase disait
 * « la table des actifs est un journal de lignes » — c'est fini).
 */
export const mediaDetailsPayloadSchema = z.object({
  url: z.string().min(1),
  /** `''` efface l'étiquette — c'est un geste, pas une absence de champ. */
  name: z.string().max(120),
  /** Le SEUL champ d'image qui se traduit — accessibilité ET référencement. */
  alt: optionalLocalizedTextSchema,
  tags: z.array(z.string()).max(MEDIA_MAX_TAGS_PER_IMAGE),
  /**
   * `null` veut dire « personne ne s'est prononcé », jamais « au centre ».
   * Les bornes réelles (0 à 1) sont tenues par le domaine ; le schéma ne dit
   * que la forme.
   */
  focal: z.object({ x: z.number(), y: z.number() }).nullable(),
  /**
   * La série (L3) : un identifiant rattache, `null` détache, et l'ABSENCE ne
   * change rien — un écran qui ignore les séries ne les efface pas.
   */
  seriesId: z.string().min(1).nullable().optional(),
});

export type MediaDetailsPayload = z.infer<typeof mediaDetailsPayloadSchema>;

/**
 * Un mot-clé du fonds, et combien d'images le portent — compté sur TOUT le
 * fonds, jamais sur la page chargée (L1, 2026-10-10).
 */
export interface MediaTagView {
  readonly tag: string;
  readonly count: number;
}

/**
 * Renommer un mot-clé partout. Le schéma ne dit que la forme : la
 * normalisation de `to`, le refus d'un mot vide ou inchangé sont au domaine.
 */
export const renameMediaTagPayloadSchema = z.object({
  from: z.string(),
  to: z.string(),
});
export type RenameMediaTagPayload = z.infer<typeof renameMediaTagPayloadSchema>;

/**
 * **Remplacer une image** (L7, D5) — `POST /media/replace` : les adresses de
 * l'ancienne et de la nouvelle. La forme seulement : qu'elles soient au fonds
 * et distinctes, c'est le domaine et le handler qui le disent.
 */
export const replaceMediaPayloadSchema = z.object({
  from: z.string(),
  to: z.string(),
});
export type ReplaceMediaPayload = z.infer<typeof replaceMediaPayloadSchema>;

/**
 * **Une série** — des images prises ensemble (L3, 2026-10-10), telle que la
 * liste la rend : triées par prise de vue décroissante, puis par création.
 */
export interface MediaSeriesView {
  readonly id: string;
  readonly title: string;
  /** `AAAA-MM-JJ`, ou `null` : jour inconnu. */
  readonly shotOn: string | null;
  readonly note: string | null;
  /** Les images qui la portent, sur tout le fonds. */
  readonly images: number;
  /** ISO 8601. */
  readonly createdAt: string;
}

/**
 * Ouvrir ou corriger une série. Le schéma ne dit que la FORME : le titre
 * rogné non vide, les plafonds, le jour qui existe et n'est pas à venir sont
 * au domaine (`MediaSeries`).
 */
export const mediaSeriesPayloadSchema = z.object({
  title: z.string(),
  shotOn: z.string().nullable(),
  note: z.string().nullable(),
});
export type MediaSeriesPayload = z.infer<typeof mediaSeriesPayloadSchema>;
