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
import type { CardAccountView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageSectionComponent,
} from 'fold-ng';

import { Gesture } from '../../../../shared/gesture';
import { NotifyService } from '../../../../notify.service';
import { CardAccountsService } from '../../../card-accounts.service';
import { parisDayLabel } from '../../../mandate-bank-export-wording';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les comptes qui encaissent par carte** pour cette société : lesquels,
 * depuis quand, et s'ils sont prêts. Rattacher un compte ne se défait pas ; une
 * société archivée n'en reçoit plus.
 */
@Component({
  selector: 'app-card-accounts-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageSectionComponent,
  ],
  templateUrl: './card-accounts-card.html',
  styleUrl: './card-accounts-card.scss',
})
export class CardAccountsCard {
  private readonly api = inject(CardAccountsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly legalEntityId = input.required<string>();
  readonly name = input.required<string>();
  readonly archived = input(false);
  /** Rattacher : `payment_accounts:write`. */
  readonly canWrite = input(false);

  protected readonly state = signal<LoadState>('loading');
  private readonly accounts = signal<readonly CardAccountView[]>([]);
  /** Le compte qu'on rattache. */
  protected readonly linking = signal<string | null>(null);
  protected readonly canLink = computed(() => this.canWrite() && !this.archived());

  protected readonly rows = computed(() =>
    this.accounts().map(({ account, ready, entities }) => {
      const link = entities.find(({ legalEntityId }) => legalEntityId === this.legalEntityId());
      return { account, ready, since: link === undefined ? null : parisDayLabel(link.linkedAt) };
    }),
  );

  constructor() {
    effect(() => {
      this.legalEntityId();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    if (this.accounts().length === 0) {
      this.state.set('loading');
    }
    try {
      this.accounts.set(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async link(account: string): Promise<void> {
    if (!this.canLink() || this.gesture.busy()) {
      return;
    }
    this.linking.set(account);
    const done = await this.gesture.run(`Le compte ${account} n’a pas pu être rattaché.`, () =>
      this.api.link(account, this.legalEntityId()),
    );
    this.linking.set(null);
    if (done) {
      this.notify.success(`Compte ${account} rattaché à ${this.name()}.`);
      await this.load();
    }
  }
}
