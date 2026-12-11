import type { DossierLineOrder, ProductionGrouping } from "@lfd/backoffice-contracts";

/** L'état tel qu'il se pose, se lit et se journalise. */
export interface ProductionDisplaySettingsState {
  /** « Afficher les sous-catégories » : un intertitre par sous-catégorie dans le groupe. */
  readonly showSubcategories: boolean;
  /** Mode boutique (`shelf`, par rayon) ou mode prod (`workstation`, par poste). */
  readonly grouping: ProductionGrouping;
  /** L'ordre des produits dans chaque catégorie du dossier du jour. */
  readonly dossierLineOrder: DossierLineOrder;
  /** Le dossier du jour porte ses pages « par tranche horaire ». */
  readonly dossierCalendar: boolean;
}

/** Ce qu'on pose : le contenu du dossier, absent, vaut son défaut. */
export type ProductionDisplaySettingsValues = Omit<
  ProductionDisplaySettingsState,
  "dossierLineOrder" | "dossierCalendar"
> &
  Partial<Pick<ProductionDisplaySettingsState, "dossierLineOrder" | "dossierCalendar">>;

/**
 * **Le rangement du fournil** — Réglages › Production (Hugo, 2026-10-30).
 *
 * Prévisionnel, fiche d'atelier et dossier du jour rangent par catégorie
 * RACINE (mode boutique) ou par poste (mode prod, plan
 * `documentation/fournil/les-postes-du-fournil.md`) ; `showSubcategories` dit s'ils posent,
 * dans chaque groupe, un intertitre par sous-catégorie ou par rayon.
 * `dossierLineOrder` et `dossierCalendar` ne règlent que le dossier du jour
 * (Hugo, 2026-12-11). Aucune
 * règle de cette classe ne refuse une écriture : la garde de bascule en mode
 * prod lit les postes, et vit dans le cas d'usage qui pose le réglage.
 */
export class ProductionDisplaySettings implements ProductionDisplaySettingsState {
  private constructor(
    readonly showSubcategories: boolean,
    readonly grouping: ProductionGrouping,
    readonly dossierLineOrder: DossierLineOrder,
    readonly dossierCalendar: boolean,
  ) {}

  /**
   * Personne n'a rien réglé : mode boutique, sans sous-catégories ; au
   * dossier, le plus gros d'abord et les pages par tranche horaire.
   */
  static defaults(): ProductionDisplaySettings {
    return new ProductionDisplaySettings(false, "shelf", "quantity", true);
  }

  static of(values: ProductionDisplaySettingsValues): ProductionDisplaySettings {
    return new ProductionDisplaySettings(
      values.showSubcategories,
      values.grouping,
      values.dossierLineOrder ?? "quantity",
      values.dossierCalendar ?? true,
    );
  }

  equals(other: ProductionDisplaySettingsState): boolean {
    return (
      this.showSubcategories === other.showSubcategories &&
      this.grouping === other.grouping &&
      this.dossierLineOrder === other.dossierLineOrder &&
      this.dossierCalendar === other.dossierCalendar
    );
  }
}
