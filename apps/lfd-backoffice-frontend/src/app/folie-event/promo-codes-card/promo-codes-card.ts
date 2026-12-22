import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventEventView, FolieEventPromoCodeView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import {
  discountLabel,
  overusedLabel,
  targetsLabel,
  usesLabel,
  windowLabel,
} from '../data/promo-labels';
import { SalesService } from '../data/sales.service';
import { PromoCodePanel, type PromoCodePanelData } from '../promo-code-panel/promo-code-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** Un code, prêt à lire. */
interface PromoCodeRow {
  readonly held: FolieEventPromoCodeView;
  readonly discount: string;
  readonly targets: string;
  readonly uses: string;
  readonly overused: string | null;
  readonly window: string;
}

/**
 * **Les codes promo d'un événement** : ceux en service, puis les archivés
 * repliés. Un code archivé ne revient pas ; les paniers qui le portent le gardent.
 */
@Component({
  selector: 'app-fe-promo-codes-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './promo-codes-card.html',
  styleUrl: './promo-codes-card.scss',
})
export class PromoCodesCard {
  private readonly api = inject(SalesService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);

  protected readonly state = signal<LoadState>('loading');
  private readonly codes = signal<readonly FolieEventPromoCodeView[]>([]);
  /** Le code qu'on archive. */
  protected readonly archiving = signal<string | null>(null);

  private readonly eventId = computed(() => this.event().id);
  private readonly rows = computed((): readonly PromoCodeRow[] => {
    const { ticketTypes } = this.event();
    return this.codes().map((held) => ({
      held,
      discount: discountLabel(held),
      targets: targetsLabel(held.ticketTypeIds, ticketTypes),
      uses: usesLabel(held),
      overused: overusedLabel(held.overused),
      window: windowLabel(held),
    }));
  });
  protected readonly inService = computed(() =>
    this.rows().filter(({ held }) => held.archivedAt === null),
  );
  protected readonly archived = computed(() =>
    this.rows().filter(({ held }) => held.archivedAt !== null),
  );

  constructor() {
    effect(() => {
      const id = this.eventId();
      untracked(() => {
        this.state.set('loading');
        void this.load(id);
      });
    });
  }

  async load(id = this.eventId()): Promise<void> {
    try {
      const codes = await this.api.promoCodes(id);
      if (id === this.eventId()) {
        this.codes.set(codes);
        this.state.set('ready');
      }
    } catch {
      if (id === this.eventId()) {
        this.state.set('error');
      }
    }
  }

  protected retry(): void {
    this.state.set('loading');
    void this.load();
  }

  /** `null` : un code neuf. */
  async open(held: FolieEventPromoCodeView | null): Promise<void> {
    const { closed } = this.panels.open<PromoCodePanelData, true>(PromoCodePanel, {
      data: { event: this.event(), held },
    });
    if ((await closed) === true) {
      await this.load();
    }
  }

  async archive({ id, code }: FolieEventPromoCodeView): Promise<void> {
    if (!this.editable() || this.gesture.busy()) {
      return;
    }
    this.archiving.set(id);
    const done = await this.gesture.run(`Le code ${code} n’a pas pu être archivé.`, () =>
      this.api.archivePromoCode(this.eventId(), id),
    );
    this.archiving.set(null);
    if (done) {
      this.notify.success(`Code ${code} archivé.`);
      await this.load();
    }
  }
}
