import type {
  DossierLineOrder,
  DossierPublicPickupLayout,
  DossierSheetOrder,
  HideableDossierPart,
  ProductionGrouping,
} from "@lfd/backoffice-contracts";

/** Ce qui règle le dossier du jour ; un champ absent ne change pas. */
export interface DossierContentInput {
  readonly lineOrder?: DossierLineOrder | undefined;
  readonly calendar?: boolean | undefined;
  readonly sheetOrder?: DossierSheetOrder | undefined;
  /** Toutes les parties retirées : la liste remplace celle en vigueur. */
  readonly hiddenParts?: readonly HideableDossierPart[] | undefined;
  /** Les retraits particuliers en fiches ou en tableau. */
  readonly publicPickupLayout?: DossierPublicPickupLayout | undefined;
  /** Les bons et BL portent la procédure de livraison. */
  readonly deliveryProcedure?: boolean | undefined;
}

/**
 * Poser le rangement du fournil (Réglages › Production, 2026-10-30) — afficher
 * ou non les sous-catégories, ranger par rayon ou par poste, et régler le
 * contenu du dossier du jour. Acte
 * **staff** : l'auteur est figé dans la ligne.
 */
export class SetProductionDisplayCommand {
  constructor(
    readonly showSubcategories: boolean,
    readonly staffUserId: string,
    /** `undefined` : le rangement en vigueur ne change pas. */
    readonly grouping?: ProductionGrouping,
    readonly dossier: DossierContentInput = {},
  ) {}
}
