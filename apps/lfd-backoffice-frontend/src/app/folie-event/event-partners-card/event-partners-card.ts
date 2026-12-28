import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventEventView, FolieEventPartnerLogo } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { PosterField } from '../poster-field/poster-field';

/** Le serveur refuse au-delà. */
export const MAX_PARTNERS = 12;

interface PartnerDraft {
  readonly name: string;
  readonly logoUrl: string | null;
  readonly website: string;
}

/**
 * **Les partenaires affichés** sur la page de la soirée et avec les billets,
 * dans l'ordre de la liste. Rien ne part avant « Enregistrer ».
 */
@Component({
  selector: 'app-fe-event-partners-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    PosterField,
  ],
  templateUrl: './event-partners-card.html',
  styleUrl: './event-partners-card.scss',
})
export class EventPartnersCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  /** Comparée par son contenu : relire l'événement n'efface pas une saisie en cours. */
  private readonly saved = computed(() => JSON.stringify(draftOf(this.event().partnerLogos)));
  readonly rows = linkedSignal({
    source: () => this.saved(),
    computation: () => untracked(() => draftOf(this.event().partnerLogos)),
  });
  /** La version du dernier enregistrement : périmée tant que l'événement n'est pas relu. */
  private readonly spentVersion = signal<number | null>(null);

  protected readonly canAdd = computed(() => this.editable() && this.rows().length < MAX_PARTNERS);
  readonly canSave = computed(
    () =>
      this.editable() &&
      !this.gesture.busy() &&
      this.spentVersion() !== this.event().version &&
      this.rows().every(({ name }) => name.trim() !== '') &&
      JSON.stringify(this.rows()) !== this.saved(),
  );

  add(): void {
    this.rows.update((rows) => [...rows, { name: '', logoUrl: null, website: '' }]);
  }

  set(index: number, change: Partial<PartnerDraft>): void {
    this.rows.update((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  remove(index: number): void {
    this.rows.update((rows) => rows.filter((_, i) => i !== index));
  }

  /** L'ordre de la liste est celui de la page. */
  moveUp(index: number): void {
    this.rows.update((rows) => {
      const [before, moved] = [rows[index - 1], rows[index]];
      return before === undefined || moved === undefined
        ? rows
        : rows.map((row, i) => (i === index - 1 ? moved : i === index ? before : row));
    });
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const { id, version } = this.event();
    const partnerLogos = this.rows().map(({ name, logoUrl, website }) => ({
      name: name.trim(),
      logoUrl,
      website: website.trim() === '' ? null : website.trim(),
    }));
    const done = await this.gesture.run('Les partenaires n’ont pas pu être enregistrés.', () =>
      this.api.setPartnerLogos(id, { version, partnerLogos }),
    );
    if (done) {
      this.spentVersion.set(version);
      this.notify.success('Partenaires enregistrés.');
      this.changed.emit();
    }
  }
}

function draftOf(logos: readonly FolieEventPartnerLogo[]): readonly PartnerDraft[] {
  return logos.map(({ name, logoUrl, website }) => ({ name, logoUrl, website: website ?? '' }));
}
