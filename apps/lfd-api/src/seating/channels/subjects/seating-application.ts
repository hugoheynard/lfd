/**
 * **Ce que le plan de table demande à l'application qui s'en sert**
 * (`documentation/folie-event/plan-de-table.md`, § 9). DÉCLARÉ ici, IMPLÉMENTÉ
 * par l'application, relié par `appBootstrap/` — la figure de
 * `payment/channels/subjects/`. Le bloc ne sait ni ce qu'est un billet, ni une
 * soirée, ni une société.
 */

/** Un sujet ou un lieu, tel que le canal le passe : opaque. */
export interface SeatingRef {
  readonly type: string;
  readonly id: string;
}

/** Une catégorie de convives : l'équipe choisit lesquelles s'assoient. */
export interface SeatingCategory {
  readonly id: string;
  readonly name: string;
}

/** Le sujet, pour qui a le droit de le voir. */
export interface SeatingSubject {
  readonly label: string;
  /** Le lieu, dont les salles s'appliquent ; `null` : aucun. */
  readonly place: SeatingRef | null;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly categories: readonly SeatingCategory[];
}

export interface SeatingGuest {
  /** Stable tant que la place réservée existe. */
  readonly ref: string;
  /** `null` : personne n'est nommé. */
  readonly name: string | null;
  readonly categoryId: string;
  /** Avance quand une AUTRE personne prend cette place : on ne compare jamais deux noms. */
  readonly personRev: number;
}

/** Une réservation VIVANTE, avec ses seuls convives vivants. */
export interface SeatingBooking {
  /** Survit à un report : la même réservation garde sa référence d'un sujet à l'autre. */
  readonly ref: string;
  readonly name: string;
  readonly guests: readonly SeatingGuest[];
}

/** Un sujet dont le plan peut se reprendre. */
export interface SeatingSource {
  readonly id: string;
  readonly label: string;
  /**
   * D'un REPORT : l'ancien convive, et celui qui le remplace ici. `null` : une
   * autre date du même rendez-vous, dont seules les tables se reprennent.
   */
  readonly replacements: ReadonlyMap<string, string> | null;
}

/** Un implémenteur par type de sujet. */
export abstract class SeatingApplication {
  /** Le type de sujet servi — un seul implémenteur par type. */
  abstract readonly subjectType: string;
  /** Le type de lieu servi — un seul implémenteur par type. */
  abstract readonly placeType: string;

  /**
   * **Le mur.** `null` : le sujet n'existe pas, ou cette personne n'y a pas
   * accès — le bloc répond 404 sans distinguer les deux.
   *
   * @param staffUserId la fiche que le garde a résolue, jamais une valeur du client.
   */
  abstract subject(subjectId: string, staffUserId: string): Promise<SeatingSubject | null>;

  /** Le même mur, pour les salles d'un lieu. */
  abstract managesPlace(placeId: string, staffUserId: string): Promise<boolean>;

  /**
   * Les réservations vivantes du sujet, entières, dans un ordre stable. Un
   * convive annulé ou remboursé n'y est plus : sa chaise se libère toute seule.
   * Appelée dans la transaction de l'appelant quand il écrit.
   */
  abstract liveBookings(subjectId: string): Promise<readonly SeatingBooking[]>;

  /**
   * Quand finit chacun de ces sujets, sans mur : l'effacement des données de
   * santé s'en sert. Un sujet inconnu est absent, et ses données s'effacent.
   */
  abstract endsOf(subjectIds: readonly string[]): Promise<ReadonlyMap<string, Date>>;

  /**
   * De quels sujets celui-ci peut reprendre le plan : celui qu'il remplace, et
   * les autres dates du même rendez-vous. Sous le mur de l'appelant, déjà passé.
   */
  abstract sourcesFor(subjectId: string): Promise<readonly SeatingSource[]>;

  /**
   * Parmi ces convives d'un sujet, ceux qui ont un remplaçant VIVANT ailleurs, et
   * la fin de son sujet : leurs réponses attendent la reprise du plan jusque-là.
   * Un remplaçant dont la place a changé de personne depuis n'en est pas un.
   */
  abstract replacedGuests(
    subjectId: string,
    guestRefs: readonly string[],
  ): Promise<ReadonlyMap<string, Date>>;

  /** Le même délai, pour les réservations dont un convive a un remplaçant vivant. */
  abstract replacedBookings(
    subjectId: string,
    bookingRefs: readonly string[],
  ): Promise<ReadonlyMap<string, Date>>;
}
