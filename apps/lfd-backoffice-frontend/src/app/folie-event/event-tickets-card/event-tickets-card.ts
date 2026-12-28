import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventMoment,
  FolieEventTicketTypeInput,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldTimeComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { centsOf, eurosOf } from '../data/amounts';
import { Gesture } from '../data/gesture';
import { EMPTY_TEXT, type TextDraft, textDraftOf, textInputOf } from '../data/text-draft';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { TextFields } from '../text-fields/text-fields';

interface TicketDraft {
  /** `null` : un tarif neuf. */
  readonly id: string | null;
  readonly name: TextDraft;
  readonly price: string;
  readonly quota: number | null;
  readonly maxPerOrder: number | null;
  readonly openDay: string;
  readonly openTime: string;
  readonly closeDay: string;
  readonly closeTime: string;
}

const NEW_TICKET: TicketDraft = {
  id: null,
  name: EMPTY_TEXT,
  price: '0',
  quota: null,
  maxPerOrder: 6,
  openDay: '',
  openTime: '',
  closeDay: '',
  closeTime: '',
};

/**
 * **Les tarifs**, dans l'ordre de la page publique. La liste s'enregistre d'un
 * bloc ; un tarif retiré est archivé, pas effacé. Le prix saisi ici est celui de
 * départ : la page « Vente » règle le taux, les bornes et l'échelle, qui restent
 * tels quels quand la liste s'enregistre.
 */
@Component({
  selector: 'app-fe-event-tickets-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldTimeComponent,
    TextFields,
  ],
  templateUrl: './event-tickets-card.html',
  styleUrl: './event-tickets-card.scss',
})
export class EventTicketsCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  private readonly saved = computed(() => JSON.stringify(draftsOf(this.event())));
  readonly drafts = linkedSignal({
    source: () => this.saved(),
    // Hors suivi : seul le contenu sérialisé doit relancer le calcul, pas un objet neuf.
    computation: () => untracked(() => draftsOf(this.event())),
  });
  protected readonly paid = computed(() =>
    this.drafts().some(({ price }) => (centsOf(price) ?? 0) > 0),
  );
  readonly canSave = computed(
    () =>
      this.editable() &&
      !this.gesture.busy() &&
      JSON.stringify(this.drafts()) !== this.saved() &&
      inputsOf(this.drafts()) !== null,
  );

  add(): void {
    this.drafts.update((drafts) => [...drafts, NEW_TICKET]);
  }

  remove(index: number): void {
    this.drafts.update((drafts) => drafts.filter((_, i) => i !== index));
  }

  /** D'un rang vers le haut. */
  raise(index: number): void {
    this.drafts.update((drafts) => {
      const [above, moved] = [drafts[index - 1], drafts[index]];
      return above === undefined || moved === undefined
        ? drafts
        : drafts.map((draft, i) => (i === index - 1 ? moved : i === index ? above : draft));
    });
  }

  set(index: number, change: Partial<TicketDraft>): void {
    this.drafts.update((drafts) =>
      drafts.map((draft, i) => (i === index ? { ...draft, ...change } : draft)),
    );
  }

  /** Le prix posé à la main, s'il y en a un : il l'emporte sur le prix de départ. */
  protected priceInForce(id: string | null): string | null {
    const type = this.event().ticketTypes.find((held) => held.id === id);
    const byHand = type?.steps.filter((step) => step.byHand).at(-1);
    return byHand === undefined ? null : formatCents(byHand.priceCents);
  }

  protected priceErrors(price: string) {
    return centsOf(price) === null
      ? [{ kind: 'price', message: 'Un prix en euros, au centime près : 12,50.' }]
      : [];
  }

  async save(): Promise<void> {
    const ticketTypes = inputsOf(this.drafts());
    if (!this.canSave() || ticketTypes === null) {
      return;
    }
    const { id, version } = this.event();
    const done = await this.gesture.run('Les tarifs n’ont pas pu être enregistrés.', () =>
      this.api.setTicketTypes(id, { version, ticketTypes }),
    );
    if (done) {
      this.notify.success('Tarifs enregistrés.');
      this.changed.emit();
    }
  }
}

function draftsOf({ ticketTypes }: FolieEventEventView): readonly TicketDraft[] {
  return ticketTypes.map((type) => ({
    id: type.id,
    name: textDraftOf(type.name),
    price: eurosOf(type.priceCents),
    quota: type.quota,
    maxPerOrder: type.maxPerOrder,
    openDay: type.salesOpenAt?.day ?? '',
    openTime: type.salesOpenAt?.time ?? '',
    closeDay: type.salesCloseAt?.day ?? '',
    closeTime: type.salesCloseAt?.time ?? '',
  }));
}

/** `null` : une ligne n'est pas complète, ou une date de vente n'a pas son heure. */
function inputsOf(drafts: readonly TicketDraft[]): readonly FolieEventTicketTypeInput[] | null {
  const inputs = drafts.flatMap((draft): readonly FolieEventTicketTypeInput[] => {
    const priceCents = centsOf(draft.price);
    const salesOpenAt = momentOf(draft.openDay, draft.openTime);
    const salesCloseAt = momentOf(draft.closeDay, draft.closeTime);
    const { id, name, quota, maxPerOrder } = draft;
    if (
      priceCents === null ||
      maxPerOrder === null ||
      name.fr.trim() === '' ||
      salesOpenAt === undefined ||
      salesCloseAt === undefined
    ) {
      return [];
    }
    const type = { priceCents, quota, maxPerOrder, salesOpenAt, salesCloseAt };
    return [{ ...(id === null ? {} : { id }), name: textInputOf(name), ...type }];
  });
  return inputs.length === drafts.length ? inputs : null;
}

/** `null` : pas de borne. `undefined` : un jour sans heure, ou l'inverse. */
function momentOf(day: string, time: string): FolieEventMoment | null | undefined {
  if (day === '' && time === '') {
    return null;
  }
  return day === '' || time === '' ? undefined : { day, time };
}
