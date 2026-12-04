import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DatabaseOperationsRate, DatabaseOperationsReport } from '@lfd/ops-contract';

/** Jours moyens dans un mois — la seule forme comparable au forfait. */
const DAYS_PER_MONTH = 30;
const MINUTES_PER_MONTH = 60 * 24 * DAYS_PER_MONTH;

/** Une ligne prête à rendre. */
interface Row {
  readonly name: string;
  readonly schema: string;
  readonly perMinute: number;
  readonly perMonth: number;
  /** Part du total, 0..1 — la barre derrière la ligne. */
  readonly share: number;
}

/**
 * **Qui consomme la base.** Prisma facture l'appel ORM ; son tableau de bord
 * compte par base et ne dit rien de qui appelle. Ce tableau range le même
 * compte par schéma, puis par modèle : le modèle désigne la table relue en
 * boucle, donc l'écran ou la tâche à corriger.
 *
 * Le régime est celui de l'instance qui a répondu, depuis son démarrage : un
 * taux, pas un total de facturation.
 */
@Component({
  selector: 'app-database-operations',
  standalone: true,
  imports: [DecimalPipe, DatePipe],
  templateUrl: './database-operations.html',
  styleUrl: './database-operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DatabaseOperations {
  readonly report = input<DatabaseOperationsReport | null | undefined>(null);

  readonly total = computed(() =>
    (this.report()?.schemas ?? []).reduce((sum, rate) => sum + rate.perMinute, 0),
  );

  readonly schemas = computed(() => toRows(this.report()?.schemas ?? [], this.total()));
  readonly models = computed(() => toRows(this.report()?.models ?? [], this.total()));
  readonly perMonth = computed(() => this.total() * MINUTES_PER_MONTH);
}

function toRows(rates: readonly DatabaseOperationsRate[], total: number): readonly Row[] {
  return rates.map((rate) => ({
    name: rate.name,
    schema: rate.schema,
    perMinute: rate.perMinute,
    perMonth: rate.perMinute * MINUTES_PER_MONTH,
    share: total > 0 ? rate.perMinute / total : 0,
  }));
}
