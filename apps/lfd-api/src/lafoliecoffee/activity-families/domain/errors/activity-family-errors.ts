import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Un début de code NAF qui n'a pas la forme d'un code NAF (`56`, `56.1`, `56.10A`). */
export class InvalidNafPrefixError extends DomainError {
  constructor(readonly raw: string) {
    super(
      "activity_family.naf_prefix.invalid",
      `« ${raw} » n'est pas un début de code NAF : écrivez deux à quatre chiffres, suivis au plus d'une lettre (56, 56.1, 56.10, 56.10A).`,
    );
  }
}

/** Deux préfixes dont l'un commence l'autre : un même code tomberait dans deux familles. */
export class OverlappingNafPrefixesError extends DomainError {
  constructor(
    readonly broader: { readonly prefix: string; readonly family: string },
    readonly narrower: { readonly prefix: string; readonly family: string },
  ) {
    super(
      "activity_family.naf_prefixes.overlapping",
      `${broader.prefix} (${broader.family}) recouvre ${narrower.prefix} (${narrower.family}) : un code NAF ne peut tomber que dans une famille. Retirez l'un des deux débuts de code.`,
    );
  }
}

export class InvalidActivityFamilyLabelError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("activity_family.label.invalid", `Nom de famille « ${raw} » : ${reason}`);
  }
}

export class DuplicateActivityFamilyLabelError extends DomainError {
  constructor(readonly label: string) {
    super(
      "activity_family.label.duplicate",
      `Deux familles s'appellent « ${label} » : donnez-leur des noms distincts.`,
    );
  }
}

export class ActivityFamilyWithoutPrefixError extends DomainError {
  constructor(readonly label: string) {
    super(
      "activity_family.prefixes.empty",
      `La famille « ${label} » n'a aucun début de code NAF : ajoutez-en un, ou retirez la famille.`,
    );
  }
}

export class TooManyActivityFamiliesError extends DomainError {
  constructor(
    readonly count: number,
    readonly max: number,
  ) {
    super(
      "activity_family.catalog.too_many",
      `${count} familles demandées, ${max} au plus : regroupez-en pour que la répartition reste lisible.`,
    );
  }
}

/** `other` et `unknown` sont les deux cases fixes : aucune famille réglée ne les porte. */
export class ReservedActivityFamilyIdError extends DomainError {
  constructor(readonly id: string) {
    super(
      "activity_family.id.reserved",
      `L'identifiant « ${id} » est réservé à une case fixe (autre activité, activité non renseignée) : enregistrez la famille sans identifiant.`,
    );
  }
}

export class DuplicateActivityFamilyIdError extends DomainError {
  constructor(readonly id: string) {
    super(
      "activity_family.id.duplicate",
      `La famille « ${id} » apparaît deux fois dans la liste : rechargez l'écran puis enregistrez de nouveau.`,
    );
  }
}
