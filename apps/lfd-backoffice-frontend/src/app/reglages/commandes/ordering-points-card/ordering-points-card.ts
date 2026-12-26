import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { pickupOpenTo } from '@lfd/contracts';
import {
  type CounterSettingsPayload,
  type CounterSettingsView,
  type CounterSiteSettingsView,
  type SiteView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CounterSettingsService } from '../../comptoir/counter-settings.service';

/** Une ligne : un point, ⑤ par clientèle (`null` : non lu), et son ⑧ (`null` : non lu). */
export interface PointRow {
  readonly id: string;
  readonly label: string;
  readonly pickupB2b: boolean | null;
  readonly pickupB2c: boolean | null;
  readonly counter: CounterSiteSettingsView | null;
}

/**
 * **Par point : ⑤ et ⑧** — un tableau point × (retrait pros, retrait
 * particuliers, vente sans stock), sur « Qui commande »
 * (`documentation/commandes/passation/qui-commande.md`, § 3).
 *
 * ⑤ y est EN LECTURE, avec un lien vers la page du site : il s'enregistre
 * avec tous les rôles du site, et ne déménage pas (décision du 2026-11-29).
 * ⑧ s'y règle, et nulle part ailleurs : `PUT /admin/counter-settings/:siteId`,
 * qui pose les réglages du point ; le suivi du stock repart tel qu'il est lu.
 * ⑧ a deux cases : la saisie de l'équipe, et la commande en ligne d'un
 * particulier pour aujourd'hui. Après un envoi accepté, la carte relit et rend le réglage
 * (`changed`) ; un refus se dit et la case revient à l'état servi.
 */
@Component({
  selector: 'app-ordering-points-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './ordering-points-card.html',
})
export class OrderingPointsCard {
  private readonly service = inject(CounterSettingsService);
  private readonly permissions = inject(PermissionsStore);

  /** Les points de retrait (sites `pickup` non archivés) ; `null` : non lus. */
  readonly sites = input.required<readonly SiteView[] | null>();
  /** Les réglages du comptoir ; `null` : non lus. */
  readonly counter = input.required<CounterSettingsView | null>();
  /** La colonne ⑧ ne se montre qu'à qui lit `lfc_order_settings`. */
  readonly showCounter = input.required<boolean>();
  /** Le réglage relu après un envoi accepté. */
  readonly changed = output<CounterSettingsView>();

  protected readonly canWriteCounter = computed(() =>
    this.permissions.can('lfc_order_settings:write'),
  );
  /** Le point dont l'envoi est en vol ; `null` au repos. */
  protected readonly saving = signal<string | null>(null);
  protected readonly failure = signal<string | null>(null);
  /**
   * Monte à chaque refus : la clé des lignes change, le tableau recrée ses
   * cases, et une case refusée revient à l'état servi au lieu de garder le clic.
   */
  private readonly revision = signal(0);

  protected readonly rows = computed<readonly PointRow[]>(() => {
    const sites = this.sites();
    const counter = this.counter();
    const counterOf = (id: string): CounterSiteSettingsView | null =>
      counter?.sites.find((site) => site.siteId === id) ?? null;
    if (sites !== null) {
      return sites.map((site) => ({
        id: site.id,
        label: site.label,
        pickupB2b: pickupOpenTo(site, 'b2b'),
        pickupB2c: pickupOpenTo(site, 'b2c'),
        counter: counterOf(site.id),
      }));
    }
    return (counter?.sites ?? []).map((site) => ({
      id: site.siteId,
      label: site.siteLabel,
      pickupB2b: null,
      pickupB2c: null,
      counter: site,
    }));
  });

  protected readonly columns = computed<readonly FoldTableColumn<PointRow>[]>(() => [
    { key: 'point', label: 'Point' },
    ...(this.sites() === null
      ? []
      : [
          { key: 'pickupB2b', label: 'Retrait pros ⑤', align: 'center' as const },
          { key: 'pickupB2c', label: 'Retrait particuliers ⑤', align: 'center' as const },
        ]),
    ...(this.showCounter()
      ? [
          { key: 'immediate', label: 'Équipe sans stock ⑧', align: 'center' as const },
          {
            key: 'publicOnline',
            label: 'Particuliers en ligne sans stock ⑧',
            align: 'center' as const,
          },
        ]
      : []),
  ]);

  protected readonly emptyState: FoldTableEmpty = {
    title: 'Aucun point de retrait',
    subtitle:
      'Le retrait et la vente sans stock se règlent par point : créez-en un dans Réglages › Sites.',
  };

  protected readonly rowKey = (row: PointRow): string => `${row.id}:${String(this.revision())}`;

  protected setImmediate(row: PointRow, immediateWithoutStock: boolean): Promise<void> {
    return this.save(row, { immediateWithoutStock });
  }

  protected setPublicOnline(row: PointRow, publicOnlineWithoutStock: boolean): Promise<void> {
    return this.save(row, { publicOnlineWithoutStock });
  }

  /** Pose un des deux ⑧ d'un point, les autres réglages tels que lus, puis relit. */
  private async save(row: PointRow, change: Partial<CounterSettingsPayload>): Promise<void> {
    const served = row.counter;
    if (served === null || this.saving() !== null) {
      return;
    }
    this.saving.set(row.id);
    this.failure.set(null);
    try {
      await this.service.setSettings(row.id, {
        stockTracking: served.stockTracking,
        immediateWithoutStock: served.immediateWithoutStock,
        ...change,
      });
      this.changed.emit(await this.service.read());
    } catch (error) {
      this.failure.set(
        httpErrorMessage(
          error,
          `La vente sans stock de « ${row.label} » n'a pas pu être enregistrée.`,
        ),
      );
      this.revision.update((value) => value + 1);
    } finally {
      this.saving.set(null);
    }
  }
}
