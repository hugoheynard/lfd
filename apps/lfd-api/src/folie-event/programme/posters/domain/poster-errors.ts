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

export class UnknownLogoError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.partner_logo.unknown",
      "Un des logos n'est pas à la médiathèque : déposez l'image, puis choisissez-la de nouveau.",
    );
  }
}

export class PosterOfAnotherCompanyError extends BusinessError {
  constructor() {
    super(
      "folie_event.poster.another_company",
      "Cette image sert aussi d'affiche ou de logo à une société que vous ne gérez pas dans Folie Events : la remplacer changerait sa page. Changez l'image sur vos propres fiches, une par une, ou demandez à une personne qui gère cette société.",
    );
  }
}
