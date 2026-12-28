/** Ce qu'on peut annuler et rétablir ; chaque état est un brouillon entier. */
export interface DraftHistory<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** Le champ de la dernière saisie : la même qui continue ne fait qu'une étape. */
  readonly field: string | null;
}

const MAX_STEPS = 100;

export function startedAt<T>(present: T): DraftHistory<T> {
  return { past: [], present, future: [], field: null };
}

/** @param field un champ qu'on tape, lettre après lettre ; `null` : un geste à lui seul. */
export function stepped<T>(
  history: DraftHistory<T>,
  present: T,
  field: string | null,
): DraftHistory<T> {
  const continues = field !== null && field === history.field;
  const past = continues ? history.past : [...history.past, history.present].slice(-MAX_STEPS);
  return { past, present, future: [], field };
}

export function undone<T>(history: DraftHistory<T>): DraftHistory<T> {
  const present = history.past.at(-1);
  return present === undefined
    ? history
    : {
        past: history.past.slice(0, -1),
        present,
        future: [history.present, ...history.future],
        field: null,
      };
}

export function redone<T>(history: DraftHistory<T>): DraftHistory<T> {
  const [present, ...future] = history.future;
  return present === undefined
    ? history
    : { past: [...history.past, history.present], present, future, field: null };
}
