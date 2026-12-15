import {
  ActivityFamilyWithoutPrefixError,
  InvalidActivityFamilyLabelError,
  ReservedActivityFamilyIdError,
} from "../errors/activity-family-errors.js";
import { NafPrefix } from "../value-objects/naf-prefix.js";

export const ACTIVITY_FAMILY_LABEL_MAX_LENGTH = 60;

/** La case des codes renseignés qu'aucune famille ne couvre. */
export const OTHER_ACTIVITY = { key: "other", label: "Autre activité" } as const;

/** La case d'une société sans code NAF. */
export const UNKNOWN_ACTIVITY = { key: "unknown", label: "Activité non renseignée" } as const;

const RESERVED_IDS: ReadonlySet<string> = new Set([OTHER_ACTIVITY.key, UNKNOWN_ACTIVITY.key]);

/** Une famille telle qu'on la saisit ou qu'on la relit : primitives, revalidées. */
export interface ActivityFamilyProps {
  readonly id: string;
  readonly label: string;
  readonly prefixes: readonly string[];
}

/**
 * **Une famille d'activité** : un nom et les débuts de code NAF qu'elle
 * regroupe. Ce qu'elle garantit seule — un nom lisible, au moins un début,
 * une clé qui n'est pas une case fixe ; le non-recouvrement entre familles
 * est la règle du catalogue.
 */
export class ActivityFamily {
  private constructor(
    readonly id: string,
    readonly label: string,
    readonly prefixes: readonly NafPrefix[],
  ) {}

  static define(props: ActivityFamilyProps): ActivityFamily {
    if (RESERVED_IDS.has(props.id)) {
      throw new ReservedActivityFamilyIdError(props.id);
    }
    const label = props.label.trim();
    if (label === "") {
      throw new InvalidActivityFamilyLabelError(props.label, "le nom est vide");
    }
    if (label.length > ACTIVITY_FAMILY_LABEL_MAX_LENGTH) {
      throw new InvalidActivityFamilyLabelError(
        props.label,
        `${ACTIVITY_FAMILY_LABEL_MAX_LENGTH} caractères au plus`,
      );
    }
    if (props.prefixes.length === 0) {
      throw new ActivityFamilyWithoutPrefixError(label);
    }
    return new ActivityFamily(
      props.id,
      label,
      props.prefixes.map((raw) => NafPrefix.create(raw)),
    );
  }

  /** Vrai si un de ses débuts couvre le code, déjà normalisé. */
  covers(normalizedCode: string): boolean {
    return this.prefixes.some((prefix) => prefix.covers(normalizedCode));
  }

  toProps(): ActivityFamilyProps {
    return { id: this.id, label: this.label, prefixes: this.prefixes.map((p) => p.value) };
  }
}
