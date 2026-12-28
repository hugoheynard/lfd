/** **Où se tient un événement** (`plan-des-salles.md`, S0), ou toutes les dates d'un récurrent. */

export interface FolieEventSpaceOptionView {
  readonly id: string;
  readonly name: string;
  /** Archivé, il ne se montre que s'il est déjà choisi. */
  readonly archived: boolean;
  /** Sa jauge ; `null` : pas encore dite. */
  readonly maxAttendance: number | null;
  readonly chosen: boolean;
  /** Un autre événement s'y tient à la même heure. */
  readonly busy: boolean;
}

/** Un autre événement, au même endroit, à la même heure. */
export interface FolieEventSpaceClashView {
  readonly eventId: string;
  readonly title: string;
  /** ISO. */
  readonly startsAt: string;
  readonly spaces: readonly string[];
}

export interface FolieEventSpaceChoiceView {
  /** 0 : jamais choisi. */
  readonly version: number;
  /** `null` : pas encore de lieu, donc aucun espace à choisir. */
  readonly venueId: string | null;
  /** La date suit son événement récurrent. */
  readonly follows: boolean;
  readonly recurringEventId: string | null;
  readonly spaces: readonly FolieEventSpaceOptionView[];
  /**
   * Sa jauge exploitable : la somme de ses espaces, ou celle de tout le lieu si aucun
   * n'est choisi ou si une jauge manque. `null` : pas encore de lieu.
   */
  readonly attendance: { readonly max: number; readonly fromSpaces: boolean } | null;
  readonly clashes: readonly FolieEventSpaceClashView[];
  /**
   * Les billets valables de sa séance la plus demandée, à comparer à la jauge. `null` :
   * un événement récurrent, dont chaque date a ses ventes.
   */
  readonly sold: number | null;
}

export interface ChooseFolieEventSpacesPayload {
  /** `null` : suivre l'événement récurrent. */
  readonly spaceIds: readonly string[] | null;
  readonly version: number;
}
