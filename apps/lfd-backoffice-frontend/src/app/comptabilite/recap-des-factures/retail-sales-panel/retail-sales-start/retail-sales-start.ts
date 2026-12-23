import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { RetailSalesEntityView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { parisToday } from '../../../../shared/paris-today';
import { RetailSalesService } from '../../../retail-sales.service';

/**
 * **La date de départ d'une société** : à partir de quand ses ventes aux
 * particuliers s'enregistrent. La poser décide de ce qui part au cabinet, et une
 * date passée ne se repose pas : chaque geste se confirme.
 */
@Component({
  selector: 'app-retail-sales-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './retail-sales-start.html',
  styleUrl: './retail-sales-start.scss',
})
export class RetailSalesStart {
  readonly entity = input.required<RetailSalesEntityView>();
  readonly canWrite = input(false);
  /** La date a été posée, changée ou retirée. */
  readonly changed = output();

  private readonly api = inject(RetailSalesService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  protected readonly today = parisToday();
  protected readonly draft = signal('');
  protected readonly confirming = signal<'set' | 'remove' | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly status = computed((): string => {
    const { startsOn, startLocked, hasLedgerExport } = this.entity();
    if (startsOn !== null) {
      return startsOn > this.today
        ? `Elles s’enregistreront à partir du ${slashDay(startsOn)}.`
        : `Enregistrées depuis le ${slashDay(startsOn)}.`;
    }
    if (startLocked) return 'Des ventes sont déjà enregistrées.';
    return hasLedgerExport
      ? 'Aucune vente n’est enregistrée tant qu’une date de départ n’est pas choisie.'
      : 'Générer d’abord le premier fichier d’export comptable de cette société. La date de départ se choisit ensuite.';
  });
  /** La date peut encore bouger : aucune vente, et le cabinet a son premier fichier. */
  protected readonly editable = computed(() => {
    const { startsOn, startLocked, hasLedgerExport } = this.entity();
    return !startLocked && (hasLedgerExport || startsOn !== null);
  });
  protected readonly setLabel = computed(() =>
    this.entity().startsOn === null ? 'Commencer à cette date' : 'Changer la date',
  );
  protected readonly canSet = computed(
    () =>
      this.draft() !== '' &&
      this.draft() >= this.today &&
      this.draft() !== this.entity().startsOn &&
      !this.busy(),
  );
  protected readonly setMessage = computed(
    () =>
      `Les ventes en ligne passées à partir du ${slashDay(this.draft())} partiront dans l’export comptable. ` +
      'Vérifier d’abord avec le cabinet qu’il ne les compte pas déjà autrement, par exemple avec le relevé Stripe. ' +
      'À la première vente enregistrée, la date ne pourra plus changer.',
  );

  protected setStart(): Promise<void> {
    const day = this.draft();
    return this.save(day, `Date de départ : ${slashDay(day)}.`);
  }

  protected removeStart(): Promise<void> {
    return this.save(null, 'Date de départ retirée.');
  }

  private async save(startsOn: string | null, done: string): Promise<void> {
    const { legalEntityId, name } = this.entity();
    this.busy.set(true);
    this.error.set(null);
    try {
      await sentOnce(this.intents, `start:${legalEntityId}:${startsOn ?? ''}`, (key) =>
        this.api.setStart(legalEntityId, startsOn, key),
      );
      this.draft.set('');
      this.notify.success(`${name} — ${done}`);
      this.changed.emit();
    } catch (error) {
      this.error.set(httpErrorMessage(error, 'La date de départ n’a pas pu être enregistrée.'));
    } finally {
      this.busy.set(false);
      this.confirming.set(null);
    }
  }
}

/** `AAAA-MM-JJ` → `JJ/MM/AAAA`, comme l'API l'écrit dans ses refus. */
function slashDay(day: string): string {
  return day.split('-').reverse().join('/');
}
