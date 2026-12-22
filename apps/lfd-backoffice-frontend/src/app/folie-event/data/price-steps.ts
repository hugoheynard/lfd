import type {
  FolieEventMoment,
  FolieEventPriceStepInput,
  FolieEventPriceStepView,
  FolieEventTicketTypeView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';

import { centsOf, eurosOf } from './amounts';
import { dayLabel } from './labels';

/** Ce qui déclenche une marche : un rang de billet, ou une date. */
export type StepTrigger = 'rank' | 'date';

/** Une marche en cours de saisie. Les deux seuils restent : changer d'avis n'efface rien. */
export interface StepDraft {
  /** `null` : une marche neuve. */
  readonly id: string | null;
  readonly trigger: StepTrigger;
  readonly rank: number | null;
  readonly day: string;
  readonly time: string;
  readonly price: string;
}

export const NEW_STEP: StepDraft = {
  id: null,
  trigger: 'rank',
  rank: null,
  day: '',
  time: '',
  price: '',
};

type Ladder = Pick<FolieEventTicketTypeView, 'steps'>;

/** Les marches écrites d'avance, sans le prix changé à la main. */
export function writtenSteps({ steps }: Ladder): readonly FolieEventPriceStepView[] {
  return steps.filter(({ byHand }) => !byHand);
}

/** Le prix changé à la main, en vigueur ; `null` : l'échelle s'applique. */
export function manualStep({ steps }: Ladder): FolieEventPriceStepView | null {
  return steps.filter(({ byHand }) => byHand).at(-1) ?? null;
}

/** Les marches enregistrées, prêtes à repartir telles quelles. */
export function savedStepInputs(ladder: Ladder): readonly FolieEventPriceStepInput[] {
  return writtenSteps(ladder).map(({ id, fromRank, fromAt, priceCents }) => ({
    id,
    fromRank,
    fromAt,
    priceCents,
  }));
}

export function stepDraftsOf(ladder: Ladder): readonly StepDraft[] {
  return writtenSteps(ladder).map(({ id, fromRank, fromAt, priceCents }) => ({
    id,
    trigger: fromRank === null ? 'date' : 'rank',
    rank: fromRank,
    day: fromAt?.day ?? '',
    time: fromAt?.time ?? '',
    price: eurosOf(priceCents),
  }));
}

/** `null` : une marche n'est pas complète. Les bornes du prix se jugent à l'API. */
export function stepInputsOf(
  drafts: readonly StepDraft[],
): readonly FolieEventPriceStepInput[] | null {
  const inputs = drafts.flatMap((draft): readonly FolieEventPriceStepInput[] => {
    const priceCents = centsOf(draft.price);
    const threshold = thresholdOf(draft);
    return priceCents === null || threshold === null
      ? []
      : [{ ...(draft.id === null ? {} : { id: draft.id }), ...threshold, priceCents }];
  });
  return inputs.length === drafts.length ? inputs : null;
}

function thresholdOf({
  trigger,
  rank,
  day,
  time,
}: StepDraft): Pick<FolieEventPriceStepInput, 'fromRank' | 'fromAt'> | null {
  if (trigger === 'rank') {
    return rank !== null && Number.isInteger(rank) && rank >= 1
      ? { fromRank: rank, fromAt: null }
      : null;
  }
  return day === '' || time === '' ? null : { fromRank: null, fromAt: { day, time } };
}

/** « jeu. 17 déc. 2026 à 22:00 », à l'heure de Paris comme elle a été saisie. */
export function momentLabel({ day, time }: FolieEventMoment): string {
  return `${dayLabel(day)} à ${time}`;
}

/** « dès le 101e billet : 20,00 € », « dès le jeu. 17 déc. 2026 à 22:00 : 25,00 € ». */
export function stepSentence({ fromRank, fromAt, priceCents }: FolieEventPriceStepView): string {
  const price = formatCents(priceCents);
  if (fromRank !== null) {
    const rank = `${fromRank.toLocaleString('fr-FR')}${fromRank === 1 ? 'er' : 'e'}`;
    return `dès le ${rank} billet : ${price}`;
  }
  return fromAt === null ? price : `dès le ${momentLabel(fromAt)} : ${price}`;
}
