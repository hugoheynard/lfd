import {
  CannotFeatureHiddenItemError,
  FeaturingOutsideAudienceError,
  MaskingOutsideAudienceError,
} from "../errors/catalog-errors.js";
import type { CatalogSaleUnit } from "../catalog-sale-unit.js";
import type { CatalogMinQuantities } from "../catalog-min-quantities.js";
import type { CatalogOrderMultiples } from "../catalog-order-multiples.js";
import type { ShopAudience } from "../ports/catalog.reader.js";
import { audienceIncludes, type CatalogAudience } from "../served-to.js";
import type { AllergenTextsByLanguage } from "../shop-allergens.js";

/**
 * **L'article du catalogue B2B** — l'agrégat, et le seul chemin d'écriture.
 *
 * Il tient ensemble deux choses de natures opposées, et c'est tout son intérêt :
 *
 * - les **faits reçus du PIM** (nom, prix canonique, famille, TVA) — subis, jamais
 *   décidés ici, remplacés au push suivant ;
 * - la **décision de la plateforme** (masquage par audience, mise en avant) —
 *   prise ici, et qui doit survivre au push.
 *
 * 🔴 **Le prix ne s'y décide plus** (lot D de
 * `documentation/catalogue/plan-catalogue-synchronise-par-audience.md`, 2026-10-15) :
 * le prix servi est celui du référentiel, qui porte depuis le lot P un prix pro
 * HT saisi. Les colonnes `price_millicents` et `decided_public_ttc_cents`
 * restent en base, ni lues ni écrites.
 *
 * Les faire cohabiter dans un agrégat rend l'invariant structurel plutôt que
 * conventionnel : `refreshFromPim()` ne **peut pas** toucher à la décision, parce
 * qu'il n'écrit que les champs du premier groupe. Une ingestion en « table rase »
 * n'est plus une erreur qu'un test rattrape — elle n'est plus exprimable.
 *
 * Cycle de vie, comme partout ailleurs :
 * `repo.load(sku)` → `item.méthodeMétier()` → `repo.save(item)`.
 * Aucune écriture ne prend de primitives ; aucun `setStatus(id, valeur)`.
 */

/** Ce que le PIM envoie pour un article — les faits, sans aucune décision. */
/**
 * **Jusqu'à quand on prend commande de cet article**, tel que le référentiel l'a
 * résolu. Les trois valeurs vont ensemble : une limite sans heure ne se compare
 * à rien, un rattrapage sans limite n'a rien à rattraper.
 *
 * Déclaré ici et non importé du fil : le domaine du commerce ne dépend pas du
 * schéma de transport. Les deux se ressemblent aujourd'hui, et c'est normal —
 * l'un décrit ce qu'on reçoit, l'autre ce qu'on tient.
 */
export interface OrderTimeLimitFacts {
  /** Combien de jours **avant** l'acheminement la limite tombe. `0` = le jour même. */
  readonly daysBefore: number;
  /** `HH:MM` en heure de pendule d'**Europe/Paris**, jamais un instant UTC. */
  readonly time: string;
  /** Le rattrapage après la limite, en minutes. `0` = limite ferme. */
  readonly graceMinutes: number;
  /**
   * L'équipe peut passer outre cette limite, avec le droit, en saisissant une
   * commande pour un client. Décision du référentiel, portée par la limite.
   */
  readonly staffMayExceed: boolean;
}

export type { CatalogSaleUnit } from "../catalog-sale-unit.js";
export type { CatalogMinQuantities } from "../catalog-min-quantities.js";
export type { CatalogOrderMultiples } from "../catalog-order-multiples.js";

export interface PimFacts {
  readonly sku: string;
  readonly productId: string;
  readonly productSku: string;
  readonly name: string;
  readonly kind: string;
  readonly categoryId: string;
  /**
   * Le prix pro HT du référentiel, en millicentimes. `null` = pas de prix pro :
   * l'article n'est pas servi aux pros (`servedPriceOf`), jamais « gratuit »
   * (2026-10-27, `saisir-un-prix.md`).
   */
  readonly priceMillicents: number | null;
  readonly weightGrams: number | null;
  readonly isDefault: boolean;
  readonly position: number;
  /**
   * Le taux de TVA de CET article, résolu par le PIM. `null` = famille non
   * réglée là-bas : l'article entre au référentiel local mais n'est pas
   * vendable — cf. `CatalogReader`.
   */
  readonly vatRatePercent: number | null;
  /**
   * **L'étiquette**, en centimes — ce qu'un particulier lit et paie, taxe
   * comprise, tel que le référentiel le saisit.
   *
   * `null` sur une ligne d'avant le fil **v9** : le prix public ne traversait
   * pas, et seul son dérivé professionnel arrivait. ⚠️ `null` ne veut donc pas
   * dire « gratuit » ni « pas de prix » — il veut dire **on ne sait pas encore
   * ce qu'un particulier paierait**, et un push complet le remplit.
   */
  readonly publicTtcCents: number | null;
  /**
   * **Les prix au kilo saisis au référentiel** (`saisir-un-prix.md`) — le
   * pro HT en millicentimes, le public TTC en centimes. INFORMATIFS : aucune
   * résolution de prix ne les lit, et `ResolvedCatalogItem` ne les porte pas.
   * `null` = non saisi, ou article reçu avant le fil v13.
   */
  readonly proPricePerKgMillicents: number | null;
  readonly publicPricePerKgTtcCents: number | null;
  /**
   * **L'unité de vente** reçue du référentiel (`vente-au-poids.md`, P2) :
   * `piece`, ou `weight` — la quantité se compte alors en grammes et le prix
   * s'entend au kilo. La commande la lit depuis P3 (2026-10-28, par
   * `ResolvedCatalogItem`) ; la vitrine pas encore (P4). `piece` pour un
   * article reçu avant le fil v14.
   */
  readonly saleUnit: CatalogSaleUnit;
  /** Au poids, le minimum commandable en grammes ; `null` = aucun, ou à la pièce. */
  readonly weightMinGrams: number | null;
  /** Au poids, le pas de saisie en grammes ; `null` = à la pièce, ou non saisi. */
  readonly weightStepGrams: number | null;
  /**
   * **La quantité minimale d'achat**, en pièces, par clientèle
   * (`plan-quantite-minimale.md`, M2) — effective, telle que le référentiel la
   * publie. Un article reçu avant le fil v15 n'en porte aucune.
   */
  readonly minQuantities: CatalogMinQuantities;
  /**
   * **Le multiple de commande**, en pièces, par clientèle
   * (`plan-multiple-de-commande.md`, X2) — effectif, tel que publié. Un
   * article reçu avant le fil v20 n'en porte aucun.
   */
  readonly orderMultiples: CatalogOrderMultiples;
  /**
   * **Le prix public par contexte de vente**, tel que le PIM l'a résolu — une
   * entrée par contexte réglé, indexée par sa clé (`takeaway`, `eatIn`, `b2b`).
   *
   * 🔴 **Ce n'est PAS `priceMillicents`.** Celui-ci porte le prix
   * PROFESSIONNEL — l'étiquette diminuée du rapport, puis mise hors taxe ; les
   * entrées d'ici portent l'étiquette ELLE-MÊME mise hors taxe au taux de
   * chaque contexte. Les deux sont des hors taxe et c'est tout ce qu'ils
   * partagent ; les confondre facturerait un particulier au tarif pro.
   *
   * Une CARTE et non des champs nommés : ajouter un contexte est une ligne de
   * données côté référentiel, et la plateforme n'a pas à connaître les clés
   * pour les ranger. Elle ne les invente pas non plus — un contexte sans taux
   * réglé n'a pas d'entrée.
   *
   * `null` sur une ligne d'avant la v9, pour la même raison que ci-dessus.
   */
  readonly publicByContext: Readonly<Record<string, PimContextPrice>> | null;
  /**
   * Les codes allergènes GS1 déclarés par le PIM. **Trois états**, tous
   * significatifs : `null` = aucune fiche réglementaire, `[]` = fiche déclarée
   * sans allergène, une liste = les codes.
   *
   * Les deux premiers ne se confondent pas : l'un est un silence, l'autre une
   * affirmation qu'un client a le droit de lire.
   */
  readonly allergens: readonly string[] | null;
  /**
   * Les **mentions d'étiquette** que le PIM a projetées pour ces codes, et
   * l'aveu que la liste peut être amputée.
   *
   * Subies comme le reste : la plateforme ne les recalcule pas, elle n'a plus le
   * référentiel réglementaire (D6). `null` suit `allergens` — et vaut aussi pour
   * un article reçu avant la v5 du fil, que seul un push complet garnira.
   *
   * ⚠️ Cette phrase a été **fausse** du 2026-08-31 au 2026-09-03 :
   * `prisma-catalog-admin.reader.ts` recalculait bel et bien, depuis une table
   * figée, pendant que ce commentaire affirmait le contraire à trois lignes de
   * la colonne prévue pour l'en dispenser. Une doctrine écrite ne tient pas une
   * frontière — c'est `lint:context-boundaries` qui la tient désormais.
   *
   * `incomplete` compte autant que les libellés : un code inconnu du
   * référentiel disparaît de la projection, et une liste vide qui se tait
   * s'affiche « sans allergène ». Un code sans obligation UE, lui, arrive
   * NOMMÉ depuis le 2026-10-26 (décision de Hugo, `projection.ts` du PIM).
   */
  readonly allergenLabels: PimAllergenLabels | null;
  /**
   * **Les traces** (« peut contenir ») servies par le référentiel, en codes
   * GS1. `null` = on ne sait pas : un article reçu avant le champ
   * (2026-10-27). `[]` = aucune trace.
   */
  readonly mayContain: readonly string[] | null;
  /**
   * **Servi par précaution** (règle B de
   * `documentation/pim/plan-allergenes-jamais-bloquants.md`) : personne ne
   * s'est prononcé. `allergens` ne porte alors que la composition, et une
   * liste vide ne se lit surtout pas « aucun allergène ».
   */
  readonly allergensPrecautionary: boolean;
  /**
   * **Les libellés que le client lit, par langue** — allergènes puis traces,
   * nommés par le référentiel (`plan-allergenes-en-boutique.md`, 2026-10-27).
   * `null` = reçu avant le champ : la vitrine ne dit rien, jamais « aucun ».
   */
  readonly allergenTexts: AllergenTextsByLanguage | null;
  /**
   * La limite de commande de cet article, ou `null` = **le référentiel n'en
   * déclare aucune**. Distinct d'un article d'avant le fil v6, qui porte lui
   * aussi `null` — les deux se comportent pareil, et c'est voulu : dans les deux
   * cas, le commerce retombe sur sa propre règle.
   */
  readonly orderTimeLimit: OrderTimeLimitFacts | null;
  /**
   * **La ligne de vitrine**, telle que le référentiel l'écrit — `null` quand
   * rien n'a été saisi.
   *
   * Portée par l'ARTICLE alors que le référentiel la range sur le produit, pour
   * la raison qui a déjà fait descendre le taux de TVA ici : c'est l'article
   * qu'on vend, c'est lui qui doit savoir se montrer. La lire sur le produit
   * ferait dépendre une vitrine d'une jointure que le miroir n'a pas.
   *
   * ⚠️ `null` n'est pas `""`. Rien n'a été écrit n'est pas une ligne effacée, et
   * l'écran de réception doit pouvoir dire lequel des deux vient d'arriver.
   */
  readonly note: string | null;
  /** Le packshot, ou `null` — cf. {@link PimImage}. */
  readonly image: PimImage | null;
  /**
   * La **vignette de rayon**, ou `null` — cf. {@link PimImage}.
   *
   * Distincte du packshot, et pas un doublon : l'une est cadrée serré pour
   * être lisible à 200 px dans une grille, l'autre présente la pièce en
   * ouverture de fiche. 4/3 contre 3/2.
   *
   * ⚠️ `null` est le cas COURANT tant qu'un push v10 n'a pas tourné : la
   * vignette ne traversait pas le fil avant, donc la choisir à l'écran ne
   * produisait aucun effet. La vitrine retombe alors sur le packshot.
   */
  readonly thumbnail: PimImage | null;
  /**
   * **Vendu seulement pendant une opération** (fil v11, D3 du plan des
   * opérations datées) — un fait de la fiche, descendu sur chaque article.
   *
   * `false` pour tout article reçu avant la v11, et c'est exact : aucun n'était
   * alors réservé aux opérations. ⚠️ Jusqu'au lot 3 du plan, aucun vendeur ne
   * le lit : le drapeau et la garde partent dans le même merge.
   */
  readonly operationOnly: boolean;
  /**
   * **Demande le froid** (fil v12, lot 4 bis du plan de préparation de
   * tournée, v2-2) — un fait de la fiche, descendu sur chaque article. Le
   * commerce ne s'en sert pas pour vendre : il le relaie à la livraison.
   *
   * `false` pour tout article reçu avant la v12 : aucun n'était déclaré froid.
   */
  readonly requiresCold: boolean;
  /**
   * **Le nom de la fiche** (fil v16) — ce qui précède le nom de la
   * déclinaison sur la vignette d'un article non défaut. `null` = article
   * reçu avant ce lot.
   */
  readonly productName: string | null;
  /**
   * **L'ancienne référence de vente** d'un article né d'un détachement
   * (`plan-pro-voit-les-declinaisons.md`, L7) — un fait de la fiche, descendu
   * sur chaque article. Absente ou `null` : l'article n'est pas né d'un
   * détachement, ou a été reçu avant ce lot. Optionnelle pour que les
   * articles construits avant elle restent valides sans la nommer.
   */
  readonly detachedFromSku?: string | null | undefined;
  /**
   * **La déclinaison d'origine de CET article** — le SKU de celle dont il est
   * la copie (`plan-pro-voit-les-declinaisons.md`, « Trace de la déclinaison
   * d'origine »). Elle désigne le continuateur, là où `detachedFromSku` est
   * porté par tous les articles de la fiche née. Optionnelle, comme elle.
   */
  readonly detachedFromVariantSku?: string | null | undefined;
  /**
   * **Sur mesure** (fil v17, `plan-articles-sur-mesure.md` § 13, D1) — un fait
   * de la fiche, descendu sur chaque article. Sans réservation, l'article
   * n'est servi à aucun pro (D3, `servedToViewer`).
   *
   * 🔴 ABSENT n'est pas `false` : un fait d'avant la v17 ne le porte pas, et
   * l'écriture laisse alors la colonne INTACTE (13.6-4) — sans quoi un fait en
   * vol défaisait le report de la migration. Relu de la base, il est toujours là.
   */
  readonly customRecipe?: boolean | undefined;
  readonly receivedAt: Date;
}

/**
 * Le visuel principal d'un article, reçu du référentiel.
 *
 * Les dimensions accompagnent l'URL parce qu'elles ne servent qu'ensemble : la
 * grille réserve la place du visuel avec, et la vitrine saute au chargement
 * sans. `null` = pas mesuré (visuel saisi par son URL), jamais zéro.
 */
export interface PimImage {
  readonly url: string;
  readonly alt: string;
  readonly width: number | null;
  readonly height: number | null;
  /**
   * Le **point focal** posé à la médiathèque, en fractions de 0 à 1 (depuis
   * le 2026-10-10). `null` = personne ne s'est prononcé, ou un envoi d'avant :
   * la vitrine recadre au centre, ce qu'elle a toujours fait.
   */
  readonly focal: ImageFocal | null;
}

/** Un point focal : deux fractions de 0 à 1, depuis le coin haut gauche. */
export interface ImageFocal {
  readonly x: number;
  readonly y: number;
}

/** Une mention d'étiquette reçue : la catégorie INCO et son libellé français. */
export interface PimAllergenLabel {
  readonly category: string;
  readonly label: string;
}

/** Les mentions reçues pour un article, et ce qu'elles taisent. */
export interface PimAllergenLabels {
  readonly labels: readonly PimAllergenLabel[];
  readonly incomplete: boolean;
}

/**
 * **Ce que le public paie dans UN contexte de vente**, et à quel taux.
 *
 * Déclaré ICI plutôt qu'importé du contrat de fil, comme {@link
 * PimAllergenLabels} juste au-dessus : le domaine décrit ce qu'il SAIT, il
 * n'emprunte pas la forme de celui qui le lui a dit. Le jour où le fil change
 * de forme, c'est le mapper qui traduit — pas l'agrégat qui suit.
 */
export interface PimContextPrice {
  /** Le taux de CE contexte, en pourcentage. */
  readonly vatRatePercent: number;
  /** L'étiquette mise hors taxe à ce taux, en millicentimes (10⁻⁵ €). */
  readonly htMillicents: number;
}

/**
 * La décision de la plateforme. Tout à `false` = aucune décision prise.
 *
 * ⚠️ Plus aucun prix ici depuis le lot D (2026-10-15) : un champ de prix
 * réintroduit serait relu de colonnes que plus personne ne tient à jour.
 */
export interface LocalDecision {
  /** Masqué de la boutique **professionnelle**. */
  readonly isHidden: boolean;
  /**
   * Masqué de la boutique **publique** — une décision distincte de la
   * précédente.
   *
   * ⚠️ Jusqu'au 2026-09-21, `isHidden` valait pour les deux : masquer un article
   * le retirait de partout. Le backfill a recopié la valeur, de sorte que ce qui
   * était masqué le reste des deux côtés.
   */
  readonly isHiddenPublic: boolean;
  /**
   * Mis en avant **chez les pros** — une décision par audience depuis le
   * 2026-10-18 (Hugo : « on peut mettre en avant public et pro »). Le
   * booléen unique d'avant (`is_featured`) a été recopié vers les audiences
   * que l'article servait, et reste en base, ni lu ni écrit.
   */
  readonly isFeaturedPro: boolean;
  /** Mis en avant **en boutique publique**, indépendamment du précédent. */
  readonly isFeaturedPublic: boolean;
  readonly decidedBy: string | null;
}

/** Aucune décision : l'état d'un article que personne n'a encore touché. */
const NO_DECISION: LocalDecision = {
  isHidden: false,
  isHiddenPublic: false,
  isFeaturedPro: false,
  isFeaturedPublic: false,
  decidedBy: null,
};

/** L'état sérialisé pour la persistance — aucun type Prisma ici. */
export interface CatalogItemState {
  readonly facts: PimFacts;
  /**
   * Quand l'article a quitté la vente, ou `null` s'il y est.
   *
   * Il vit à côté des faits et de la décision parce qu'il n'est ni l'un ni
   * l'autre : le PIM ne l'envoie pas — un retrait est une ABSENCE dans son
   * snapshot — et aucun commercial ne le décide. C'est une conséquence, et elle
   * a besoin de sa propre place.
   */
  readonly withdrawnAt: Date | null;
  /**
   * `null` quand aucune décision ne subsiste. L'adaptateur ne crée alors pas
   * de ligne, et remet à `false` les drapeaux d'une ligne existante — il ne
   * la **supprime jamais** (lot D, correction BLOQUANT de `vitruve`,
   * 2026-10-15) : elle porte peut-être un ancien prix décidé, qui reste en
   * base comme trace même s'il n'est plus lu.
   */
  readonly decision: LocalDecision | null;
  /**
   * **Où l'article est rangé côté audience** — ni un fait du push, ni une
   * décision : posé par le récepteur des faits d'une fiche (lot 2a et lot 3).
   * Cf. {@link Placement}.
   */
  readonly placement: Placement;
}

/**
 * Ce que le récepteur des faits range sur l'article et que le push ignore.
 *
 * - `audience` : à qui le référentiel le vend, `null` lu `both`. **Lue
 *   seulement** par l'agrégat — l'adaptateur ne la réécrit jamais depuis
 *   lui, sans quoi un push (qui ne la connaît pas) l'effacerait ;
 * - `publicReviewPending` / `proReviewPending` : personne ne l'a encore
 *   validé pour cette audience (lot 3 ; côté pro, Hugo, 2026-10-15). Le seul
 *   geste qui les change est {@link CatalogItem.approveFor}.
 */
export interface Placement {
  readonly audience: CatalogAudience | null;
  readonly publicReviewPending: boolean;
  readonly proReviewPending: boolean;
}

/** L'article reçu par le push : aucune audience reçue, rien en attente. */
const PUSHED_PLACEMENT: Placement = {
  audience: null,
  publicReviewPending: false,
  proReviewPending: false,
};

export class CatalogItem {
  private constructor(
    private readonly facts: PimFacts,
    private decision: LocalDecision,
    private withdrawnAt: Date | null,
    private placement: Placement = PUSHED_PLACEMENT,
  ) {}

  /**
   * **Reçoit** un article du PIM pour la première fois.
   *
   * Nomme l'intention (`receive`, pas `new`) : cet article entre au catalogue
   * parce qu'un push l'a apporté, jamais parce que quelqu'un l'a créé ici.
   *
   * 🔴 Il naît **en vente**, et c'est ce qui remet en rayon un SKU retiré puis
   * réintroduit : le miroir ne rend plus les retirés, donc un tel article
   * repasse par ici, et son `withdrawnAt` est réécrit à `null`. Sans ça, il
   * resterait invisible pour toujours — et rien ne le dirait, puisque le push
   * l'annoncerait accepté.
   */
  static receive(facts: PimFacts): CatalogItem {
    return new CatalogItem(facts, NO_DECISION, null);
  }

  /** Reconstitue un article persisté, décision comprise. */
  static reconstitute(state: CatalogItemState): CatalogItem {
    return new CatalogItem(
      state.facts,
      state.decision ?? NO_DECISION,
      state.withdrawnAt,
      state.placement,
    );
  }

  get sku(): string {
    return this.facts.sku;
  }

  /**
   * Le produit du RÉFÉRENTIEL dont cet article est une déclinaison.
   *
   * Un identifiant opaque, comme partout entre deux blocs : le commerce ne
   * sait pas ce qu'est un produit chez le référentiel, il sait qu'il porte ce
   * nom-là. Sert à recevoir les visuels d'une fiche — ils sont les mêmes pour
   * toutes ses déclinaisons, parce que c'est le produit qu'on photographie et
   * pas la taille.
   */
  get productId(): string {
    return this.facts.productId;
  }

  /**
   * Le prix pro HT du référentiel, en millicentimes — le seul prix pro de
   * l'article. `null` : pas vendable aux pros (2026-10-27).
   */
  get pimPriceMillicents(): number | null {
    return this.facts.priceMillicents;
  }

  /**
   * Les faits **reçus** du référentiel, en lecture.
   *
   * Exposés parce qu'un diff d'arrivée les compare un par un — et il compare
   * les CODES d'allergènes, là où la vue d'administration rend des libellés
   * déjà projetés. Deux besoins, deux formes : celle-ci est la brute, celle qui
   * se compare.
   */
  get name(): string {
    return this.facts.name;
  }

  get categoryId(): string {
    return this.facts.categoryId;
  }

  /**
   * La limite de commande déclarée par le référentiel pour cet article, ou
   * `null` — auquel cas c'est la règle du commerce qui s'applique.
   */
  get orderTimeLimit(): OrderTimeLimitFacts | null {
    return this.facts.orderTimeLimit;
  }

  /** La ligne de vitrine reçue — `null` = rien de saisi, jamais « effacé ». */
  get note(): string | null {
    return this.facts.note;
  }

  get image(): PimImage | null {
    return this.facts.image;
  }

  get thumbnail(): PimImage | null {
    return this.facts.thumbnail;
  }

  get operationOnly(): boolean {
    return this.facts.operationOnly;
  }

  get requiresCold(): boolean {
    return this.facts.requiresCold;
  }

  get productName(): string | null {
    return this.facts.productName;
  }

  get detachedFromSku(): string | null {
    return this.facts.detachedFromSku ?? null;
  }

  get detachedFromVariantSku(): string | null {
    return this.facts.detachedFromVariantSku ?? null;
  }

  /** Sur mesure ? `false` pour un fait qui ne le disait pas — cf. {@link PimFacts.customRecipe}. */
  get customRecipe(): boolean {
    return this.facts.customRecipe ?? false;
  }

  get vatRatePercent(): number | null {
    return this.facts.vatRatePercent;
  }

  /** L'étiquette reçue du référentiel. `null` avant le fil v9. */
  get publicTtcCents(): number | null {
    return this.facts.publicTtcCents;
  }

  /** Le prix public par contexte, reçu du référentiel. `null` avant le fil v9. */
  get publicByContext(): Readonly<Record<string, PimContextPrice>> | null {
    return this.facts.publicByContext;
  }

  get weightGrams(): number | null {
    return this.facts.weightGrams;
  }

  /** L'unité dans laquelle l'article se vend — pièces, ou grammes. */
  get saleUnit(): CatalogSaleUnit {
    return this.facts.saleUnit;
  }

  /** Au poids, le minimum en grammes ; `null` = aucun, ou à la pièce. */
  get weightMinGrams(): number | null {
    return this.facts.weightMinGrams;
  }

  /** Au poids, le pas de saisie en grammes ; `null` = à la pièce, ou non saisi. */
  get weightStepGrams(): number | null {
    return this.facts.weightStepGrams;
  }

  /** La quantité minimale publiée, par clientèle. */
  get minQuantities(): CatalogMinQuantities {
    return this.facts.minQuantities;
  }

  /** Le multiple de commande publié, par clientèle. */
  get orderMultiples(): CatalogOrderMultiples {
    return this.facts.orderMultiples;
  }

  /** Le prix au kilo pro HT saisi, informatif. `null` = non saisi. */
  get proPricePerKgMillicents(): number | null {
    return this.facts.proPricePerKgMillicents;
  }

  /** Le prix au kilo public TTC saisi, informatif. `null` = non saisi. */
  get publicPricePerKgTtcCents(): number | null {
    return this.facts.publicPricePerKgTtcCents;
  }

  /** Les codes GS1 déclarés — `null` (pas de fiche) ≠ `[]` (aucun allergène). */
  get allergens(): readonly string[] | null {
    return this.facts.allergens;
  }

  /**
   * **Tous** les faits reçus, d'un bloc — et strictement eux.
   *
   * Sert à photographier le miroir au moment d'une validation. Le bloc plutôt
   * que les champs un par un, parce qu'une version doit être *complète* : un
   * getter oublié ici donnerait une archive amputée qu'aucun test ne verrait,
   * puisqu'elle serait cohérente avec elle-même.
   *
   * ⚠️ Aucune décision n'en sort, et c'est tout l'intérêt : le prix rendu est le
   * prix **reçu**, jamais l'effectif. Y glisser la décision rendrait faux dès la
   * première renégociation un objet qu'on promet immuable.
   */
  get pimFacts(): PimFacts {
    return this.facts;
  }

  get isHidden(): boolean {
    return this.decision.isHidden;
  }

  /** Masqué de la boutique publique. Indépendant de {@link isHidden}. */
  get isHiddenPublic(): boolean {
    return this.decision.isHiddenPublic;
  }

  /** Mis en avant pour ce lecteur ? */
  isFeaturedFor(viewer: ShopAudience): boolean {
    return viewer === "pro" ? this.decision.isFeaturedPro : this.decision.isFeaturedPublic;
  }

  /**
   * **Remplace les faits** par ceux d'un nouveau push.
   *
   * Rend un agrégat neuf portant la **même décision** : c'est ce qui garantit
   * qu'un push ne perd jamais un masquage. L'invariant n'est pas surveillé,
   * il est indisponible autrement.
   *
   * 🔴 **Et il remet l'article en vente.** Le référentiel l'envoie : il est au
   * catalogue, point. C'est ce qui rend le retrait réversible — et la
   * décision le retrouve, puisqu'elle traverse.
   *
   * Le repli inverse — préserver le retrait — a été écrit d'abord, et il perdait
   * la décision : le miroir ne rendant pas les retirés, un article qui revient
   * repassait par `receive`, donc sans décision, et `saveMany` supprimait
   * l'override (il ne supprime plus rien depuis le lot D). La sortie n'est pas de préserver le retrait ici, c'est de faire
   * lire les retirés à l'ingestion.
   */
  refreshFromPim(facts: PimFacts): CatalogItem {
    return new CatalogItem(facts, this.decision, null, this.placement);
  }

  /**
   * **Reçoit les visuels d'une fiche, sans rien toucher d'autre.**
   *
   * 🔴 Une méthode MÉTIER et non une écriture de colonnes, parce que le
   * `CLAUDE.md` §3.1 l'exige et parce qu'elle a une règle à elle : elle ne
   * change QUE les deux visuels. Ni le prix, ni la TVA, ni le retrait, ni la
   * décision commerciale. Un `updateMany` sur deux colonnes aurait fait la
   * même chose et n'aurait rien dit de cette limite.
   *
   * ## Pourquoi elle existe à côté de `refreshFromPim`
   *
   * Changer la photo d'une fiche ne se voyait en boutique qu'après une
   * republication du catalogue — un acte lourd, délibéré, et sans rapport avec
   * le geste qu'on venait de faire. Cette méthode est ce que la projection
   * appelle entre deux pushes.
   *
   * ⚠️ **Elle ne remplace pas le push.** Un instantané ingéré ensuite écrasera
   * ces deux champs avec ce qu'il portait : c'est la réparation, et c'est
   * voulu — les deux lisent la même source, le référentiel.
   *
   * ⚠️ **Elle ne remet PAS l'article en vente**, contrairement à
   * `refreshFromPim`. Recevoir une photo n'est pas être renvoyé au catalogue :
   * un article retiré dont on corrige le visuel reste retiré.
   *
   * ⚠️ **`null` EFFACE.** Une fiche dont on retire le visuel doit le perdre en
   * boutique — laisser l'ancien ferait vendre sous une photo que le
   * référentiel ne porte plus.
   */
  showVisuals(image: PimImage | null, thumbnail: PimImage | null): CatalogItem {
    return new CatalogItem(
      { ...this.facts, image, thumbnail },
      this.decision,
      this.withdrawnAt,
      this.placement,
    );
  }

  /**
   * **Retire l'article de la vente**, sans rien détruire.
   *
   * Le retrait était une SUPPRESSION, et la décision commerciale partait en
   * cascade avec l'article. Le raisonnement était juste — « un prix négocié ne
   * veut plus rien dire sans l'article qu'il tarifait » — tant que le retrait
   * est définitif. Le retour arrière le périme : rejouer une version ancienne
   * retire les SKU entrés depuis, donc détruirait les prix négociés des articles
   * les PLUS récents.
   *
   * Idempotent : retirer deux fois ne repousse pas la date. C'est la première
   * sortie qui répond à « depuis quand », et un second push ne doit pas effacer
   * cette réponse.
   *
   * ⚠️ Ne prend pas d'horloge : le domaine reste pur, et l'instant vient de
   * l'appelant qui en a un — c'est le même instant pour tout un lot.
   */
  withdraw(at: Date): void {
    if (this.withdrawnAt === null) {
      this.withdrawnAt = at;
    }
  }

  /** L'article a quitté la vente. Sa décision, elle, l'attend. */
  get isWithdrawn(): boolean {
    return this.withdrawnAt !== null;
  }

  /**
   * **Retire l'article de la vitrine B2B**, sans le retirer du PIM.
   *
   * Éteint la mise en avant au passage : les deux drapeaux ensemble diraient
   * « ne pas le montrer » et « le montrer en premier ». Corriger ici plutôt que
   * de refuser, parce que l'intention de masquer est sans ambiguïté — c'est
   * l'inverse ({@link feature} sur un masqué) qui l'est.
   */
  hide(decidedBy: string | null): void {
    this.decision = { ...this.decision, isHidden: true, isFeaturedPro: false, decidedBy };
  }

  /** Remet l'article en vente **chez les pros**. */
  show(decidedBy: string | null): void {
    this.decision = { ...this.decision, isHidden: false, decidedBy };
  }

  /**
   * **Retire l'article de la vitrine PUBLIQUE**, sans toucher au canal pro.
   *
   * Éteint la mise en avant PUBLIQUE, comme son voisin éteint la pro. Jusqu'au
   * 2026-10-18 il ne le faisait pas, faute d'audience à la mise en avant ;
   * elle en a une depuis, et le couplage est le même des deux côtés.
   */
  hidePublic(decidedBy: string | null): void {
    this.decision = { ...this.decision, isHiddenPublic: true, isFeaturedPublic: false, decidedBy };
  }

  /** Remet l'article en vitrine publique. */
  showPublic(decidedBy: string | null): void {
    this.decision = { ...this.decision, isHiddenPublic: false, decidedBy };
  }

  /**
   * **Met l'article en avant pour une audience** (2026-10-18).
   *
   * @throws {FeaturingOutsideAudienceError} le référentiel ne vend pas
   *   l'article à ce lecteur : la mise en avant ne se verrait nulle part.
   * @throws {CannotFeatureHiddenItemError} l'article est masqué pour ce
   *   lecteur — sinon un commercial croirait avoir mis en vitrine un produit
   *   que personne ne voit.
   */
  feature(viewer: ShopAudience, decidedBy: string | null): void {
    if (!audienceIncludes(this.placement.audience, viewer)) {
      throw new FeaturingOutsideAudienceError(this.facts.sku, viewer);
    }
    if (this.isMaskedFor(viewer)) {
      throw new CannotFeatureHiddenItemError(this.facts.sku, viewer);
    }
    this.decision =
      viewer === "pro"
        ? { ...this.decision, isFeaturedPro: true, decidedBy }
        : { ...this.decision, isFeaturedPublic: true, decidedBy };
  }

  /**
   * **Masque l'article pour une audience** — la route unique du masquage (H5,
   * D7 du plan d'audience).
   *
   * @throws {MaskingOutsideAudienceError} le référentiel ne vend pas l'article
   *   à ce lecteur : il n'y a rien à retirer. Démasquer, à l'inverse, n'est
   *   jamais refusé — retirer un masque ne montre rien au-delà de l'audience.
   */
  mask(viewer: ShopAudience, decidedBy: string | null): void {
    if (!audienceIncludes(this.placement.audience, viewer)) {
      throw new MaskingOutsideAudienceError(this.facts.sku, viewer);
    }
    if (viewer === "pro") {
      this.hide(decidedBy);
    } else {
      this.hidePublic(decidedBy);
    }
  }

  /** Lève le masquage d'une audience. */
  unmask(viewer: ShopAudience, decidedBy: string | null): void {
    if (viewer === "pro") {
      this.show(decidedBy);
    } else {
      this.showPublic(decidedBy);
    }
  }

  /** Masqué pour ce lecteur ? */
  isMaskedFor(viewer: ShopAudience): boolean {
    return viewer === "pro" ? this.decision.isHidden : this.decision.isHiddenPublic;
  }

  /** À qui le référentiel vend l'article — `null` lu `both`. */
  get audience(): CatalogAudience | null {
    return this.placement.audience;
  }

  /** Personne ne l'a encore validé pour cette audience (lot 3). */
  isReviewPendingFor(viewer: ShopAudience): boolean {
    return viewer === "pro" ? this.placement.proReviewPending : this.placement.publicReviewPending;
  }

  /**
   * **Valide l'article pour une audience** — elle le voit dès lors, s'il n'est
   * pas masqué. Rend `false` quand il n'était pas en attente pour elle : le
   * geste n'a rien changé, et le journal n'a rien à dire.
   *
   * Sans retour : rien ne remet un article en attente — ni une modification,
   * ni un élargissement d'audience. Seule une ligne NEUVE naît en attente.
   */
  approveFor(viewer: ShopAudience): boolean {
    if (!this.isReviewPendingFor(viewer)) {
      return false;
    }
    this.placement =
      viewer === "pro"
        ? { ...this.placement, proReviewPending: false }
        : { ...this.placement, publicReviewPending: false };
    return true;
  }

  /** Retire la mise en avant d'une audience. Jamais refusé : retirer ne montre rien. */
  unfeature(viewer: ShopAudience, decidedBy: string | null): void {
    this.decision =
      viewer === "pro"
        ? { ...this.decision, isFeaturedPro: false, decidedBy }
        : { ...this.decision, isFeaturedPublic: false, decidedBy };
  }

  /**
   * L'état à écrire.
   *
   * `decision: null` quand plus rien n'a été décidé — l'adaptateur ne crée
   * alors aucune ligne, et remet à `false` les drapeaux d'une ligne existante
   * sans jamais la supprimer (lot D, 2026-10-15).
   */
  toPersistence(): CatalogItemState {
    // 🔴 **Toute décision doit figurer ici.** Un drapeau oublié rendrait
    // `untouched` vrai alors qu'une décision existe : l'adaptateur le
    // remettrait à `false` AU PROCHAIN PUSH du PIM — loin du geste, donc loin
    // de sa cause. Aucun type ne le voit.
    const untouched =
      !this.decision.isHidden &&
      !this.decision.isHiddenPublic &&
      !this.decision.isFeaturedPro &&
      !this.decision.isFeaturedPublic;
    return {
      facts: this.facts,
      withdrawnAt: this.withdrawnAt,
      decision: untouched ? null : this.decision,
      placement: this.placement,
    };
  }
}
