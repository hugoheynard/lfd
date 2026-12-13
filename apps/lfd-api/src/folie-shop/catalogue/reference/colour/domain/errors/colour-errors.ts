import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la couleur. Chaque message nomme le cas et le geste de sortie :
 * il est lu par l'équipe du catalogue, sans le code sous les yeux.
 */

export class ColourNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.colour.not_found",
      `La couleur « ${id} » n'existe pas ou a été supprimée : rechargez la liste des couleurs.`,
    );
  }
}

export class InvalidHexColourError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.colour.hex_invalid",
      `« ${value} » n'est pas une couleur : écrivez-la #RRGGBB, un dièse et six chiffres hexadécimaux (ex. #1A1A1A).`,
    );
  }
}

/**
 * Le nom français est déjà porté par une autre couleur, en service ou
 * archivée. Sur le modèle de `CompanyAlreadyHasOwnerError` : le cas, puis le
 * geste qui en sort.
 *
 * @param holderStatus `null` quand c'est la base qui a refusé (deux saisies
 *        simultanées) : on sait que le nom est pris, pas par laquelle.
 */
export class ColourNameTakenError extends BusinessError {
  constructor(name: string, holderStatus: "active" | "archived" | null) {
    super("folie_shop.colour.name_taken", nameTakenMessage(name, holderStatus));
  }
}

function nameTakenMessage(name: string, holderStatus: "active" | "archived" | null): string {
  if (holderStatus === "archived") {
    return `La couleur « ${name} » existe déjà, archivée : restaurez-la depuis l'onglet « Archivées » plutôt que d'en créer une autre.`;
  }
  if (holderStatus === "active") {
    return `La couleur « ${name} » existe déjà : modifiez-la plutôt que d'en créer une autre.`;
  }
  return `La couleur « ${name} » vient d'être enregistrée par quelqu'un d'autre : rechargez la liste, puis modifiez-la plutôt que d'en créer une autre.`;
}

/** Une couleur archivée ne se modifie pas : on la restaure d'abord. */
export class ColourNotActiveError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.colour.not_active",
      `La couleur « ${name} » est archivée : restaurez-la avant de la modifier.`,
    );
  }
}

/** Supprimer ne vaut que pour une couleur archivée. */
export class ColourNotArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.colour.not_archived",
      `La couleur « ${name} » n'est pas archivée : seule une couleur archivée se supprime. Archivez-la d'abord.`,
    );
  }
}
