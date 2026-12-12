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
import type { AccountingActivityView, ManualInvoiceArticleView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { ratePercent } from '../../../comptabilite/invoice-dossier-format';
import { millicentsField, millicentsOf } from '../../../commercial/tarification/grille/price-field';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import type { DraftUnit } from '../manual-invoice-draft';
import { ratesOf, UNIT_OPTIONS } from '../manual-invoice-format';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

/** L'article à modifier (absent : un article neuf) et les activités où le ranger. */
export interface ArticlePanelData {
  readonly article: ManualInvoiceArticleView | null;
  readonly activities: readonly AccountingActivityView[];
}

/**
 * **Créer ou modifier un article** de la facture libre (`plan-facture-libre.md`,
 * § 2.8) : un code, un intitulé, une unité, un PU HT par défaut, un taux et
 * une activité. Le code ne change plus une fois créé ; les taux proposés
 * sont ceux de l'activité choisie. Un refus reste dans le panneau, tel que
 * le serveur le dit.
 */
@Component({
  selector: 'app-article-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './article-panel.html',
  styleUrl: './article-panel.scss',
})
export class ArticlePanel {
  private readonly api = inject(ManualInvoicingReferencesService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  readonly data = input<ArticlePanelData | undefined>(undefined);

  protected readonly units = UNIT_OPTIONS;

  private readonly article = computed(() => this.data()?.article ?? null);
  protected readonly editing = computed(() => this.article() !== null);

  protected readonly code = signal('');
  protected readonly label = signal('');
  protected readonly unitCode = signal<DraftUnit>('H87');
  protected readonly price = signal('');
  protected readonly activityId = signal<string | null>(null);
  protected readonly vatRate = signal<number | null>(null);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly activityOptions = computed(() =>
    (this.data()?.activities ?? []).map((activity) => ({
      value: activity.id,
      label: activity.name,
    })),
  );
  protected readonly rateOptions = computed(() => {
    const activity = this.data()?.activities.find(
      (candidate) => candidate.id === this.activityId(),
    );
    return activity === undefined
      ? []
      : ratesOf(activity).map((rate) => ({ value: rate, label: ratePercent(rate) }));
  });

  protected readonly priceMillicents = computed(() => millicentsOf(this.price()));
  protected readonly priceInvalid = computed(
    () => this.price().trim() !== '' && this.priceMillicents() === null,
  );

  protected readonly canSave = computed(
    () =>
      (this.editing() || this.code().trim() !== '') &&
      this.label().trim() !== '' &&
      this.priceMillicents() !== null &&
      this.activityId() !== null &&
      this.vatRate() !== null &&
      !this.saving(),
  );

  constructor() {
    // Le panneau s'ouvre sur l'article à modifier : ses valeurs, une fois.
    let filled = false;
    effect(() => {
      const article = this.article();
      if (article === null || filled) {
        return;
      }
      filled = true;
      untracked(() => {
        this.code.set(article.code);
        this.label.set(article.label);
        this.unitCode.set(article.unitCode);
        this.price.set(millicentsField(article.defaultUnitPriceMillicents));
        this.activityId.set(article.activityId);
        this.vatRate.set(article.vatRatePercent);
      });
    });
  }

  protected setActivity(activityId: string | null): void {
    this.activityId.set(activityId);
    this.vatRate.set(null);
  }

  protected async save(): Promise<void> {
    const price = this.priceMillicents();
    const activityId = this.activityId();
    const vatRate = this.vatRate();
    if (price === null || activityId === null || vatRate === null || !this.canSave()) {
      return;
    }
    const body = {
      label: this.label().trim(),
      unitCode: this.unitCode(),
      defaultUnitPriceMillicents: price,
      vatRatePercent: vatRate,
      activityId,
    };
    const article = this.article();
    const subject = article?.id ?? `new:${this.code().trim()}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      if (article === null) {
        await this.api.createArticle(
          { code: this.code().trim(), ...body },
          this.intents.keyFor(subject),
        );
      } else {
        await this.api.reviseArticle(article.id, body, this.intents.keyFor(subject));
      }
      this.intents.done(subject);
      this.notify.success(article === null ? 'Article créé.' : 'Article modifié.');
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "L'article n'a pas pu être enregistré."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close(false);
  }
}
