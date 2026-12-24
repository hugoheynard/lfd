import { BusinessError, DomainError } from "../../../platform/shared/errors/app-error.js";

export class InvalidLegalContentError extends DomainError {
  constructor(message: string) {
    super("legal_text.invalid", message);
  }
}

export class LegalTextChangedError extends BusinessError {
  constructor() {
    super(
      "legal_text.stale_version",
      "Ce texte a été modifié entre-temps : rechargez la page pour voir la dernière version, puis refaites votre changement.",
    );
  }
}

export class NothingToPublishError extends BusinessError {
  constructor(reason: "empty" | "same") {
    super(
      "legal_text.nothing_to_publish",
      reason === "empty"
        ? "Ce texte n'a aucun article : écrivez-en un, enregistrez, puis publiez."
        : "Ce texte est déjà publié tel quel : modifiez-le avant de publier une nouvelle version.",
    );
  }
}
