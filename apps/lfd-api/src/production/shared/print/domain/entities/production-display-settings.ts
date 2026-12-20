import {
  type DossierLineOrder,
  type DossierPublicPickupLayout,
  type DossierSheetOrder,
  HIDEABLE_DOSSIER_PARTS,
  type HideableDossierPart,
  type ProductionGrouping,
} from "@lfd/backoffice-contracts";

import { DossierWithoutPartError } from "../errors/production-display-settings-errors.js";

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
  /** L'ordre des fiches de commande du dossier du jour. */
  readonly dossierSheetOrder: DossierSheetOrder;
  /** Les parties que le dossier ne porte pas, sans doublon, dans l'ordre du papier. */
  readonly dossierHiddenParts: readonly HideableDossierPart[];
  /** Les commandes de particuliers en retrait : une fiche chacune, ou le tableau. */
  readonly dossierPublicPickupLayout: DossierPublicPickupLayout;
  /** Les bons et BL du dossier impriment la procédure de livraison figée sur la commande. */
  readonly dossierDeliveryProcedure: boolean;
}

/** Les champs du contenu du dossier, qu'on peut taire. */
type DossierContentKey =
  | "dossierLineOrder"
  | "dossierCalendar"
  | "dossierSheetOrder"
  | "dossierHiddenParts"
  | "dossierPublicPickupLayout"
  | "dossierDeliveryProcedure";

/** Ce qu'on pose : le contenu du dossier, absent, vaut son défaut. */
export type ProductionDisplaySettingsValues = Omit<
  ProductionDisplaySettingsState,
  DossierContentKey
> &
  Partial<Pick<ProductionDisplaySettingsState, DossierContentKey>>;

/**
 * **Le rangement du fournil** — Réglages › Production (Hugo, 2026-10-30).
 *
 * Prévisionnel, fiche d'atelier et dossier du jour rangent par catégorie
 * RACINE (mode boutique) ou par poste (mode prod, plan
 * `documentation/fournil/les-postes-du-fournil.md`) ; `showSubcategories` dit s'ils posent,
 * dans chaque groupe, un intertitre par sous-catégorie ou par rayon.
 * `dossierLineOrder`, `dossierCalendar` et `dossierSheetOrder` ne règlent que
 * le dossier du jour (Hugo, 2026-12-11 et 2026-12-17), comme
 * `dossierHiddenParts`, qui ne peut pas le vider, et
 * `dossierPublicPickupLayout` (Hugo, 2026-12-19) et `dossierDeliveryProcedure`
 * (Hugo, 2026-12-20). La garde de bascule en mode
 * prod lit les postes, et vit dans le cas d'usage qui pose le réglage.
 */
export class ProductionDisplaySettings implements ProductionDisplaySettingsState {
  private constructor(
    readonly showSubcategories: boolean,
    readonly grouping: ProductionGrouping,
    readonly dossierLineOrder: DossierLineOrder,
    readonly dossierCalendar: boolean,
    readonly dossierSheetOrder: DossierSheetOrder,
    readonly dossierHiddenParts: readonly HideableDossierPart[],
    readonly dossierPublicPickupLayout: DossierPublicPickupLayout,
    readonly dossierDeliveryProcedure: boolean,
  ) {}

  /**
   * Personne n'a rien réglé : mode boutique, sans sous-catégories ; au
   * dossier, le plus gros d'abord, les pages par tranche horaire, et les
   * fiches par numéro de commande, sans la procédure de livraison.
   */
  static defaults(): ProductionDisplaySettings {
    return new ProductionDisplaySettings(
      false,
      "shelf",
      "quantity",
      true,
      "reference",
      [],
      "sheets",
      false,
    );
  }

  /** @throws {DossierWithoutPartError} plus aucune partie au dossier. */
  static of(values: ProductionDisplaySettingsValues): ProductionDisplaySettings {
    const hidden = new Set(values.dossierHiddenParts ?? []);
    const calendar = values.dossierCalendar ?? true;
    if (!calendar && hidden.size === HIDEABLE_DOSSIER_PARTS.length) {
      throw new DossierWithoutPartError();
    }
    return new ProductionDisplaySettings(
      values.showSubcategories,
      values.grouping,
      values.dossierLineOrder ?? "quantity",
      calendar,
      values.dossierSheetOrder ?? "reference",
      HIDEABLE_DOSSIER_PARTS.filter((part) => hidden.has(part)),
      values.dossierPublicPickupLayout ?? "sheets",
      values.dossierDeliveryProcedure ?? false,
    );
  }

  equals(other: ProductionDisplaySettingsState): boolean {
    return (
      this.showSubcategories === other.showSubcategories &&
      this.grouping === other.grouping &&
      this.dossierLineOrder === other.dossierLineOrder &&
      this.dossierCalendar === other.dossierCalendar &&
      this.dossierSheetOrder === other.dossierSheetOrder &&
      this.dossierHiddenParts.join() === other.dossierHiddenParts.join() &&
      this.dossierPublicPickupLayout === other.dossierPublicPickupLayout &&
      this.dossierDeliveryProcedure === other.dossierDeliveryProcedure
    );
  }
}
