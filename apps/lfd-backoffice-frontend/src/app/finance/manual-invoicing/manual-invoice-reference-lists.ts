import { computed, inject, signal, type Signal } from '@angular/core';
import type { LegalEntityRecordView } from '@lfd/contracts';
import type { AccountingActivityView, ManualInvoiceArticleView } from '@lfd/backoffice-contracts';

import { LegalEntityRecordsService } from '../../comptabilite/legal-entity-records.service';
import { ratesOf } from './manual-invoice-format';
import { ManualInvoicingReferencesService } from './manual-invoicing-references.service';

/**
 * **Les listes d'une saisie libre** : les entités actives, les activités et
 * les articles, lus ensemble ; les taux et les articles offerts suivent
 * l'activité choisie (une activité par facture, `plan-facture-libre.md`
 * § 2.8). À construire dans un contexte d'injection (un champ de composant).
 */
export class ManualInvoiceReferenceLists {
  private readonly references = inject(ManualInvoicingReferencesService);
  private readonly entitiesApi = inject(LegalEntityRecordsService);

  private readonly entities = signal<readonly LegalEntityRecordView[]>([]);
  private readonly activities = signal<readonly AccountingActivityView[]>([]);
  private readonly articles = signal<readonly ManualInvoiceArticleView[]>([]);

  readonly entityOptions = computed(() =>
    this.entities()
      .filter((entity) => entity.archivedAt === null)
      .map((entity) => ({ value: entity.id, label: entity.name })),
  );
  readonly activityOptions = computed(() =>
    this.activities().map((activity) => ({ value: activity.id, label: activity.name })),
  );
  readonly rates: Signal<readonly number[]>;
  readonly activityArticles: Signal<readonly ManualInvoiceArticleView[]>;

  constructor(activityId: Signal<string | null>) {
    this.rates = computed(() => {
      const activity = this.activities().find((one) => one.id === activityId()) ?? null;
      return activity === null ? [] : ratesOf(activity);
    });
    this.activityArticles = computed(() =>
      this.articles().filter((article) => article.activityId === activityId()),
    );
  }

  /** Lit les trois listes ; rend l'entité et l'activité quand chacune est la seule. */
  async load(): Promise<{
    readonly soleEntityId: string | null;
    readonly soleActivityId: string | null;
  }> {
    const [entities, activities, articles] = await Promise.all([
      this.entitiesApi.list(),
      this.references.activities(),
      this.references.articles(false),
    ]);
    this.entities.set(entities);
    this.activities.set(activities.activities);
    this.articles.set(articles.articles);
    const active = entities.filter((entity) => entity.archivedAt === null);
    return {
      soleEntityId: active.length === 1 ? (active[0]?.id ?? null) : null,
      soleActivityId:
        activities.activities.length === 1 ? (activities.activities[0]?.id ?? null) : null,
    };
  }
}
