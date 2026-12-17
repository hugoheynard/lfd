import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class UnknownPosterError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.poster.unknown",
      "Cette affiche n'est pas à la médiathèque : déposez l'image, puis choisissez-la de nouveau.",
    );
  }
}

export class PosterOfAnotherCompanyError extends BusinessError {
  constructor() {
    super(
      "folie_event.poster.another_company",
      "Cette image sert aussi d'affiche à une société que vous ne gérez pas dans Folie Event : la remplacer changerait son affiche. Changez l'image sur vos propres fiches, une par une, ou demandez à une personne qui gère cette société.",
    );
  }
}
