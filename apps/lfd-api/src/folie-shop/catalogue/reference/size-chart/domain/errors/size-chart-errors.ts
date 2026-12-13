import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la grille de tailles. Chaque message nomme le cas et le geste
 * de sortie : il est lu par l'équipe du catalogue, sans le code sous les yeux.
 */

export class SizeChartNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.size_chart.not_found",
      `La grille de tailles « ${id} » n'existe pas ou a été supprimée : rechargez la liste des grilles.`,
    );
  }
}

export class EmptySizeChartError extends DomainError {
  constructor() {
    super(
      "folie_shop.size_chart.empty",
      "Une grille de tailles doit porter au moins une taille : ajoutez-en une avant d'enregistrer (« Taille unique » en est une).",
    );
  }
}

export class InvalidSizeCodeError extends DomainError {
  constructor(code: string, maxLength: number) {
    super(
      "folie_shop.size_code.invalid",
      `Le code de taille « ${code} » n'est pas valable : il faut de 1 à ${String(maxLength)} caractères (ex. « M », « 3M », « TU »).`,
    );
  }
}

/** Deux fois le même code dans une même saisie (déclaration de la grille). */
export class DuplicateSizeCodeError extends DomainError {
  constructor(code: string) {
    super(
      "folie_shop.size_code.duplicate",
      `La taille « ${code} » figure deux fois dans la grille : gardez-en une seule.`,
    );
  }
}

/** Le code existe déjà dans la grille — retiré compris : une taille ne renaît pas. */
export class SizeCodeTakenError extends BusinessError {
  constructor(chartName: string, code: string, retired: boolean) {
    super(
      "folie_shop.size_code.taken",
      retired
        ? `La taille « ${code} » existe déjà dans la grille « ${chartName} », retirée : restaurez-la plutôt que de l'ajouter.`
        : `La taille « ${code} » existe déjà dans la grille « ${chartName} » : choisissez un autre code.`,
    );
  }
}

export class UnknownSizeError extends ResourceNotFoundError {
  constructor(chartName: string, code: string) {
    super(
      "folie_shop.size.not_found",
      `La taille « ${code} » n'existe pas dans la grille « ${chartName} » : rechargez la grille.`,
    );
  }
}

export class SizeOrderNotAPermutationError extends DomainError {
  constructor(missing: readonly string[], unexpected: readonly string[]) {
    super(
      "folie_shop.size_chart.order_not_a_permutation",
      `Le nouvel ordre doit reprendre chaque taille de la grille une fois, retirées comprises${describe(missing, unexpected)} : rechargez la grille et recommencez.`,
    );
  }
}

function describe(missing: readonly string[], unexpected: readonly string[]): string {
  const parts = [
    missing.length > 0 ? `manquantes : ${missing.join(", ")}` : "",
    unexpected.length > 0 ? `inconnues ou en double : ${unexpected.join(", ")}` : "",
  ].filter((part) => part !== "");
  return parts.length > 0 ? ` (${parts.join(" ; ")})` : "";
}

export class InvalidMeasurementError extends DomainError {
  constructor(reason: string) {
    super(
      "folie_shop.measurement.invalid",
      `Mesure refusée : ${reason}. Les mesures s'écrivent en millimètres, en nombres entiers positifs.`,
    );
  }
}

export class DuplicateMeasurementError extends DomainError {
  constructor(name: string) {
    super(
      "folie_shop.measurement.duplicate",
      `La mesure « ${name} » figure deux fois pour cette taille : gardez-en une seule.`,
    );
  }
}

/** Une grille archivée ne se modifie pas : on la restaure d'abord. */
export class SizeChartNotActiveError extends BusinessError {
  constructor(chartName: string) {
    super(
      "folie_shop.size_chart.not_active",
      `La grille « ${chartName} » est archivée : restaurez-la avant de la modifier.`,
    );
  }
}

/** Restaurer ou supprimer ne vaut que pour une grille archivée. */
export class SizeChartNotArchivedError extends BusinessError {
  constructor(chartName: string) {
    super(
      "folie_shop.size_chart.not_archived",
      `La grille « ${chartName} » n'est pas archivée : seule une grille archivée se supprime. Archivez-la d'abord.`,
    );
  }
}
