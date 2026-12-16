/**
 * L'import d'une liste de colisage dans un conteneur de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 4.4 bis) : routes
 * `/folie-shop/admin/purchasing/shipments/:id/packing-lists`, en multipart
 * (`file` : le CSV ou le classeur `.xlsx`, `request` : la demande en JSON).
 */

/** Le nom de la colonne qui porte chaque information ; `null` : le fichier ne la donne pas. */
export interface FolieShopPackingListColumns {
  readonly carton: string;
  readonly pieces: string;
  /** Le SKU ou le code-barres. */
  readonly code: string | null;
  readonly supplierReference: string | null;
  readonly size: string | null;
  readonly colour: string | null;
}

/** Ce qu'on corrige d'une ligne ; `null` : ce que le fichier dit. */
export interface FolieShopPackingListCorrection {
  readonly line: number;
  readonly discarded: boolean;
  readonly sku: string | null;
  readonly pieces: number | null;
  readonly carton: string | null;
}

/** Le champ `request` de l'aperçu et de la confirmation. */
export interface FolieShopPackingListRequest {
  readonly supplierId: string;
  /** La feuille d'un classeur ; `null` : la première remplie. */
  readonly sheet: string | null;
  /** La ligne qui porte les en-têtes ; `null` : celle que l'API propose. */
  readonly headerLine: number | null;
  /** `null` : les colonnes retenues pour ce fournisseur. */
  readonly columns: FolieShopPackingListColumns | null;
  readonly corrections: readonly FolieShopPackingListCorrection[];
  /**
   * À la confirmation : les `orderItemId` que l'aperçu montrait partir
   * (`reductions`, `after` à zéro). Un départ absent de cette liste se refuse.
   * `null` à l'aperçu, qui n'a encore rien montré.
   */
  readonly seenRemovals: readonly string[] | null;
}

export type FolieShopPackingListProblem =
  | "carton_missing"
  | "pieces_invalid"
  | "article_unknown"
  | "article_ambiguous"
  | "exceeds_order"
  /** Une erreur Excel, une date, un nombre arrondi, une quantité fusionnée : la valeur se récrit. */
  | "cell_unreadable";

/** Une ligne du fichier, et à quoi elle se rattache. */
export interface FolieShopPackingListRowView {
  readonly line: number;
  readonly carton: string;
  readonly code: string;
  readonly supplierReference: string;
  readonly size: string;
  readonly colour: string;
  readonly outcome: "matched" | "discarded" | "problem";
  readonly sku: string | null;
  readonly pieces: number | null;
  readonly problem: FolieShopPackingListProblem | null;
  /** Une phrase pour la personne qui corrige ; `null` sans problème. */
  readonly message: string | null;
  readonly orders: readonly { readonly reference: string; readonly pieces: number }[];
}

/** Des pièces de ce fournisseur déjà dans le conteneur, que l'import baisserait ou retirerait. */
export interface FolieShopPackingListReductionView {
  readonly orderItemId: string;
  readonly orderReference: string;
  /** La commande est soldée : ce qui part du conteneur ne pourrait pas y être remis. */
  readonly orderClosed: boolean;
  readonly sku: string;
  readonly before: number;
  /** Zéro : la ligne part du conteneur. */
  readonly after: number;
}

/** Une ligne du fichier, par son numéro et ce qu'on y lit. */
export interface FolieShopPackingListHeaderChoice {
  readonly line: number;
  readonly text: string;
}

/** `POST …/packing-lists/preview` : rien n'est écrit. */
export interface FolieShopPackingListPreviewView {
  /** Les feuilles remplies du classeur ; vide pour un CSV. */
  readonly sheets: readonly string[];
  /** Celle qui est lue ; `null` pour un CSV. */
  readonly sheet: string | null;
  readonly headerLine: number;
  /** Les premières lignes du fichier, pour en désigner une autre comme en-têtes. */
  readonly headerChoices: readonly FolieShopPackingListHeaderChoice[];
  readonly headers: readonly string[];
  /** `null` : les colonnes de ce fournisseur restent à désigner. */
  readonly columns: FolieShopPackingListColumns | null;
  /** Pourquoi celles qu'on avait désignées ne vont pas avec ces en-têtes ; `null` sinon. */
  readonly columnsProblem: string | null;
  readonly rows: readonly FolieShopPackingListRowView[];
  readonly reductions: readonly FolieShopPackingListReductionView[];
  /** Aucune ligne en problème, et au moins une à charger. */
  readonly confirmable: boolean;
}
