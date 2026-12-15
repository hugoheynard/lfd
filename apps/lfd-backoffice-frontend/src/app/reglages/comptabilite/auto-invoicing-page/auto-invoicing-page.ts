import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { AutoInvoicingEntityView, AutoInvoicingView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { FourEyesCard } from '../../../comptabilite/rattrapages/four-eyes-card/four-eyes-card';
import { PointageHoldCard } from '../../../comptabilite/rattrapages/pointage-hold-card/pointage-hold-card';
import { PermissionsStore } from '../../../auth/permissions.store';
import { GestureIntents } from '../../../shared/gesture-intents';
import { AutoInvoicingService } from '../auto-invoicing.service';

type LoadState = 'loading' | 'ready' | 'error';

const PARIS_DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});

const PARIS_TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

/** « le mardi 8 décembre 2026 à 23h55 », à l'heure de Paris. */
export function parisMoment(iso: string): string {
  const at = new Date(iso);
  return `le ${PARIS_DAY.format(at)} à ${PARIS_TIME.format(at).replace(':', 'h')}`;
}

/**
 * **Réglages › Comptabilité › Facturation automatique** — par entité
 * émettrice en service : émettre seul les factures de la période à 23h55 la
 * veille de chaque clôture, ou les laisser au bouton de la procédure de
 * prélèvement (`documentation/comptabilite/facturation/facture-emise.md`).
 *
 * Allumer ne rattrape pas le passé, et la confirmation le dit avec la vraie
 * date de la prochaine émission, lue au serveur. Sous `b2b_accounting` : les
 * boutons n'existent qu'avec `:write`.
 */
@Component({
  selector: 'app-auto-invoicing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FourEyesCard,
    PointageHoldCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './auto-invoicing-page.html',
})
export class AutoInvoicingPage {
  private readonly service = inject(AutoInvoicingService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly canWrite = computed(() => this.permissions.can('b2b_accounting:write'));

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<AutoInvoicingView | null>(null);
  protected readonly entities = computed(() => this.view()?.entities ?? []);
  /** L'entité dont la bascule est en vol ; `null` sinon. */
  protected readonly saving = signal<string | null>(null);
  /** Le dernier refus, tel que le serveur l'a rédigé ; `null` après un succès. */
  protected readonly failure = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.view.set(await this.service.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** L'état, en mots. */
  protected stateLine(entity: AutoInvoicingEntityView): string {
    return entity.autoInvoicingSince === null
      ? 'Éteinte : les factures s’émettent au bouton.'
      : `Allumée depuis ${parisMoment(entity.autoInvoicingSince)}.`;
  }

  protected nextLine(entity: AutoInvoicingEntityView): string {
    return entity.autoInvoicingSince === null
      ? `Prochaine clôture à émettre : ${parisMoment(entity.nextInvoicingAt)}.`
      : `Prochaine émission : ${parisMoment(entity.nextInvoicingAt)}.`;
  }

  /** Ce que l'allumage fera partir, avec la vraie date (plan § 2.5). */
  protected enableWarning(entity: AutoInvoicingEntityView): string {
    return (
      'Les factures s’émettront et partiront par e-mail à chaque clôture, à partir de la ' +
      `prochaine (${parisMoment(entity.nextInvoicingAt)}). Les clôtures dont l’émission est ` +
      'déjà passée restent à émettre au bouton. Si des factures de cette prochaine clôture ' +
      'ont déjà été émises au bouton, seuls les payeurs restants le seront.'
    );
  }

  /** Bascule, puis relit. Un refus laisse la liste telle qu'elle était, avec sa raison. */
  protected async setEnabled(entity: AutoInvoicingEntityView, enabled: boolean): Promise<void> {
    if (this.saving() !== null) {
      return;
    }
    const subject = `${entity.legalEntityId}:${enabled ? 'on' : 'off'}`;
    this.saving.set(entity.legalEntityId);
    this.failure.set(null);
    try {
      await this.service.setEnabled(entity.legalEntityId, enabled, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.view.set(await this.service.read());
    } catch (error) {
      this.failure.set(
        httpErrorMessage(error, `Le réglage de « ${entity.name} » n’a pas pu être enregistré.`),
      );
    } finally {
      this.saving.set(null);
    }
  }
}
