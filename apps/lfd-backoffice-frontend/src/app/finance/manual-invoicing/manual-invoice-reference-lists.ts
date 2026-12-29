import { computed, inject, signal, type Signal } from '@angular/core';
import type { LegalEntityRecordView } from '@lfd/contracts';
import type { AccountingActivityView, ManualInvoiceArticleView } from '@lfd/backoffice-contracts';

import { LegalEntityRecordsService } from '../../comptabilite/legal-entity-records.service';
import { ratesOf } from './manual-invoice-format';
import { ManualInvoicingReferencesService } from './manual-invoicing-references.service';

/**
 * **Les listes d'une saisie libre** : les entités actives, les activités et
 * les articles, lus ensemble. Une saisie neuve n'a pas d'activité : elle
 * propose tous les taux et tous les articles ; un devis d'avant garde ceux de
 * la sienne. À construire dans un contexte d'injection (un champ de composant).
 */
export class ManualInvoiceReferenceLists {
  private readonly references = inject(ManualInvoicingReferencesService);
  private readonly entitiesApi = inject(LegalEntityRecordsService);

  private readonly entities = signal<readonly LegalEntityRecordView[]>([]);
  private readonly known = signal<readonly AccountingActivityView[]>([]);
  private readonly articles = signal<readonly ManualInvoiceArticleView[]>([]);

  readonly entityOptions = computed(() =>
    this.entities()
      .filter((entity) => entity.archivedAt === null)
      .map((entity) => ({ value: entity.id, label: entity.name })),
  );
  readonly activities = this.known.asReadonly();
  readonly rates: Signal<readonly number[]>;
  readonly activityArticles: Signal<readonly ManualInvoiceArticleView[]>;

  constructor(activityId: Signal<string | null>) {
    this.rates = computed(() => {
      const id = activityId();
      return ratesOf({
        accounts: this.activities()
          .filter((activity) => id === null || activity.id === id)
          .flatMap(({ accounts }) => accounts),
      });
    });
    this.activityArticles = computed(() =>
      this.articles().filter(
        (article) => activityId() === null || article.activityId === activityId(),
      ),
    );
  }

  /** Lit les trois listes ; rend l'entité quand elle est la seule. */
  async load(): Promise<{ readonly soleEntityId: string | null }> {
    const [entities, activities, articles] = await Promise.all([
      this.entitiesApi.list(),
      this.references.activities(),
      this.references.articles(false),
    ]);
    this.entities.set(entities);
    this.known.set(activities.activities);
    this.articles.set(articles.articles);
    const active = entities.filter((entity) => entity.archivedAt === null);
    return { soleEntityId: active.length === 1 ? (active[0]?.id ?? null) : null };
  }
}
