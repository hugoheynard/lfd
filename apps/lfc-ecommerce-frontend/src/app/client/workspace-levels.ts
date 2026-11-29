/**
 * **Les deux niveaux du sélecteur d'espace** — un établissement qui a
 * beaucoup de sites ne déroule plus toute sa liste dans le menu.
 *
 * Au premier niveau : le perso, les sociétés propres, et chaque établissement
 * en une seule carte qui compte ses sites. Au second : l'espace propre de
 * l'établissement en tête, puis ses sites. Un site atteint par héritage se
 * range sous son principal ({@link Groupable.group}) ; une personne n'atteint
 * un site par héritage que si elle est membre du principal, qui figure donc
 * aussi parmi ses sociétés propres. Un groupe dont le principal manquerait
 * reçoit quand même sa carte, sans espace propre à ouvrir.
 */

/** Ce qu'une carte d'espace doit dire pour être rangée. */
export interface Groupable {
  readonly value: string;
  readonly label: string;
  readonly note: string;
  readonly current: boolean;
  /** Le principal par lequel on atteint ce site, `null` ailleurs. */
  readonly group: string | null;
  /** Le nom de ce principal, `null` ailleurs. */
  readonly groupName: string | null;
}

/** Une entrée du premier niveau : un espace, ou un établissement qu'on ouvre. */
export interface LevelOneEntry<C extends Groupable> {
  /** L'espace propre ; `null` pour un groupe dont le principal manque. */
  readonly card: C | null;
  /** L'établissement à ouvrir, `null` pour un espace sans sites. */
  readonly opens: string | null;
  /** Le nom à montrer quand `card` manque. */
  readonly label: string;
  readonly sites: number;
  /** Le nom du site en cours, quand il est sous cet établissement. */
  readonly currentSite: string | null;
  /** L'espace en cours est ici : l'espace propre, ou l'un de ses sites. */
  readonly current: boolean;
}

/** Le premier niveau, dans l'ordre des espaces. */
export function levelOne<C extends Groupable>(cards: readonly C[]): readonly LevelOneEntry<C>[] {
  const sitesOf = new Map<string, C[]>();
  for (const card of cards) {
    if (card.group !== null) {
      sitesOf.set(card.group, [...(sitesOf.get(card.group) ?? []), card]);
    }
  }
  const owners = new Set(cards.filter((card) => card.group === null).map((card) => card.value));
  const entries: LevelOneEntry<C>[] = cards
    .filter((card) => card.group === null)
    .map((card) => entryOf(card, card.value, card.label, sitesOf.get(card.value) ?? []));
  for (const [group, sites] of sitesOf) {
    if (!owners.has(group)) {
      entries.push(entryOf(null, group, sites[0]?.groupName ?? group, sites));
    }
  }
  return entries;
}

/** Le second niveau : l'espace propre de l'établissement, puis ses sites. */
export function levelTwo<C extends Groupable>(cards: readonly C[], group: string): readonly C[] {
  return [
    ...cards.filter((card) => card.group === null && card.value === group),
    ...cards.filter((card) => card.group === group),
  ];
}

/**
 * Les cartes qui répondent au filtre, sans casse ni accents, sur le nom et
 * la note. L'espace en cours reste toujours montré : c'est le repère.
 */
export function matching<C extends Groupable>(cards: readonly C[], query: string): readonly C[] {
  const wanted = normalized(query);
  if (wanted === '') {
    return cards;
  }
  return cards.filter(
    (card) =>
      card.current ||
      normalized(card.label).includes(wanted) ||
      normalized(card.note).includes(wanted),
  );
}

function entryOf<C extends Groupable>(
  card: C | null,
  group: string,
  label: string,
  sites: readonly C[],
): LevelOneEntry<C> {
  const currentSite = sites.find((site) => site.current)?.label ?? null;
  return {
    card,
    opens: sites.length > 0 ? group : null,
    label,
    sites: sites.length,
    currentSite,
    current: (card?.current ?? false) || currentSite !== null,
  };
}

/** Sans casse ni accents : « val d'isere » trouve « Val d'Isère ». */
function normalized(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}
