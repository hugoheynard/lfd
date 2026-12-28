/** Une famille entière, ou un seul allergène. */
export type AllergyChoiceKind = "category" | "entry";

export interface AllergyChoiceRef {
  readonly kind: AllergyChoiceKind;
  /** La clé de la famille, ou le code de l'allergène. */
  readonly key: string;
}

export interface AllergyChoice extends AllergyChoiceRef {
  readonly label: string;
}

export interface MenuCategory {
  readonly key: string;
  readonly label: string;
  readonly entries: readonly { readonly code: string; readonly label: string }[];
}

/** **Ce qu'on propose à un convive aujourd'hui** : les familles et leurs allergènes, en français. */
export class AllergyMenu {
  private readonly labels: ReadonlyMap<string, string>;

  constructor(readonly categories: readonly MenuCategory[]) {
    this.labels = new Map(
      categories.flatMap(({ key, label, entries }) => [
        [choiceId({ kind: "category", key }), label] as const,
        ...entries.map(
          (entry) => [choiceId({ kind: "entry", key: entry.code }), entry.label] as const,
        ),
      ]),
    );
  }

  /** `null` : ce choix n'est pas proposé. */
  labelOf(ref: AllergyChoiceRef): string | null {
    return this.labels.get(choiceId(ref)) ?? null;
  }
}

/** Une famille et un allergène peuvent porter la même clé : le genre les distingue. */
export function choiceId({ kind, key }: AllergyChoiceRef): string {
  return `${kind}:${key}`;
}
