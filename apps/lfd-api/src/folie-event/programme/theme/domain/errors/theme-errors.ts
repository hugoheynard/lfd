import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

export class ThemeNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.theme.not_found",
      "Ce thème n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des thèmes.",
    );
  }
}

export class ThemeNameTakenError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_event.theme.name_taken",
      `Cette société a déjà un thème en service nommé « ${name} » : choisissez un autre nom, ou archivez l'autre thème.`,
    );
  }
}

export class ArchivedThemeError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_event.theme.archived",
      `Le thème « ${name} » est archivé : remettez-le en service avant de le modifier.`,
    );
  }
}
