import {
  DuplicateActivityFamilyIdError,
  DuplicateActivityFamilyLabelError,
  OverlappingNafPrefixesError,
  TooManyActivityFamiliesError,
} from "../errors/activity-family-errors.js";
import { normalizeNafCode } from "../value-objects/naf-prefix.js";
import {
  ActivityFamily,
  type ActivityFamilyProps,
  OTHER_ACTIVITY,
  UNKNOWN_ACTIVITY,
} from "./activity-family.js";

/** L'anneau reste lisible à dix parts ; les deux cases fixes s'y ajoutent. */
export const MAX_ACTIVITY_FAMILIES = 10;

/** Une case d'activité : une famille réglée, ou l'une des deux cases fixes. */
export interface ActivityCell {
  readonly key: string;
  readonly label: string;
}

/**
 * **Le catalogue des familles d'activité** — l'agrégat entier, parce que sa
 * règle porte sur l'ensemble : **un code NAF tombe dans une seule famille**.
 * Sinon un même euro serait compté deux fois et les parts dépasseraient
 * 100 %. Aucun début de code n'est donc le début d'un autre, dans la même
 * famille ou non.
 *
 * Il se remplace d'un bloc ({@link replace}) : la liste de l'écran, dans son
 * ordre. Une famille qui en sort est archivée par le dépôt, pas effacée.
 */
export class ActivityFamilyCatalog {
  private constructor(private current: readonly ActivityFamily[]) {}

  /** Relit le catalogue enregistré ; il repasse par les mêmes règles. */
  static rehydrate(families: readonly ActivityFamilyProps[]): ActivityFamilyCatalog {
    return new ActivityFamilyCatalog(validated(families));
  }

  get families(): readonly ActivityFamily[] {
    return this.current;
  }

  /** Pose la liste entière, dans l'ordre de l'écran ; refusée en bloc si une règle casse. */
  replace(families: readonly ActivityFamilyProps[]): void {
    this.current = validated(families);
  }

  /** La clé de la famille d'un code tel que la base le porte, `other` ou `unknown`. */
  familyOf(nafCode: string): string {
    const normalized = normalizeNafCode(nafCode);
    if (normalized === "") {
      return UNKNOWN_ACTIVITY.key;
    }
    return this.current.find((family) => family.covers(normalized))?.id ?? OTHER_ACTIVITY.key;
  }

  /** Toutes les cases, dans l'ordre de l'écran : les familles, puis `other`, puis `unknown`. */
  cells(): readonly ActivityCell[] {
    return [
      ...this.current.map((family) => ({ key: family.id, label: family.label })),
      OTHER_ACTIVITY,
      UNKNOWN_ACTIVITY,
    ];
  }
}

function validated(props: readonly ActivityFamilyProps[]): readonly ActivityFamily[] {
  if (props.length > MAX_ACTIVITY_FAMILIES) {
    throw new TooManyActivityFamiliesError(props.length, MAX_ACTIVITY_FAMILIES);
  }
  const families = props.map((family) => ActivityFamily.define(family));
  refuseDuplicates(families);
  refuseOverlaps(families);
  return families;
}

function refuseDuplicates(families: readonly ActivityFamily[]): void {
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const family of families) {
    // Le nom d'abord : deux familles neuves au même nom reprennent la même clé.
    const folded = family.label.toLocaleLowerCase("fr");
    if (labels.has(folded)) {
      throw new DuplicateActivityFamilyLabelError(family.label);
    }
    if (ids.has(family.id)) {
      throw new DuplicateActivityFamilyIdError(family.id);
    }
    ids.add(family.id);
    labels.add(folded);
  }
}

function refuseOverlaps(families: readonly ActivityFamily[]): void {
  const all = families.flatMap((family) =>
    family.prefixes.map((prefix) => ({ prefix, family: family.label })),
  );
  all.forEach((left, index) => {
    for (const right of all.slice(index + 1)) {
      if (left.prefix.overlaps(right.prefix)) {
        const [broader, narrower] =
          left.prefix.value.length <= right.prefix.value.length ? [left, right] : [right, left];
        throw new OverlappingNafPrefixesError(
          { prefix: broader.prefix.value, family: broader.family },
          { prefix: narrower.prefix.value, family: narrower.family },
        );
      }
    }
  });
}
