import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Les refus des galeries d'un produit (`plan-catalogue.md`, § 5.4, § 5.8). */

export class DuplicateImageError extends DomainError {
  constructor(url: string) {
    super(
      "folie_shop.product.image_duplicate",
      `L'image ${url} est placée deux fois dans la même galerie : retirez l'un des deux emplacements.`,
    );
  }
}

export class InvalidImageReferenceError extends DomainError {
  constructor() {
    super(
      "folie_shop.product.image_invalid",
      "Une image de la galerie n'a pas d'adresse lisible : choisissez-la de nouveau dans la médiathèque.",
    );
  }
}

/** Une galerie de couleur ne vaut que pour une couleur de l'axe du produit. */
export class ColourNotOnProductError extends BusinessError {
  constructor(colour: string, productName: string) {
    super(
      "folie_shop.product.colour_not_declared",
      `La couleur « ${colour} » n'est pas une couleur du produit « ${productName} » : ajoutez-la à ses axes avant de lui donner des images.`,
    );
  }
}

/** Le produit ne porte qu'une image déposée à la médiathèque. */
export class UnknownProductImageError extends ResourceNotFoundError {
  constructor(url: string) {
    super(
      "folie_shop.product.image_unknown",
      `L'image ${url} n'est pas dans la médiathèque : déposez-la d'abord, puis choisissez-la dans la galerie.`,
    );
  }
}
