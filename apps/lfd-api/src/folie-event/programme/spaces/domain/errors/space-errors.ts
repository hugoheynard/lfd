import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** L'événement n'existe pas, ou il est d'une autre société : la même réponse. */
export class SpaceHolderNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.space.holder_not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste.",
    );
  }
}

export class SpaceNotSelectableError extends BusinessError {
  constructor() {
    super(
      "folie_event.space.not_selectable",
      "Un des espaces choisis n'est pas dans ce lieu, ou il a été archivé : rechargez la page, puis choisissez à nouveau.",
    );
  }
}

export class TooManySpacesError extends DomainError {
  constructor(max: number) {
    super(
      "folie_event.space.too_many",
      `Un événement se tient dans ${String(max)} espaces au plus.`,
    );
  }
}

export class NothingToFollowError extends DomainError {
  constructor() {
    super(
      "folie_event.space.nothing_to_follow",
      "Cet événement ne vient d'aucun événement récurrent : choisissez ses espaces ici.",
    );
  }
}
