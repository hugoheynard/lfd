import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { CustomerAudience, OrderOpeningView } from '@lfd/contracts';
import type { OrderOpeningExemptionView } from '@lfd/backoffice-contracts';
import type { OrderOpeningPatch } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderOpeningService } from '../order-opening.service';
import {
  AUDIENCE_TITLES,
  frenchDay,
  OPENING_BADGES,
  openingRule,
  type OpeningRule,
} from '../opening-rule';
import { PublicOperationChoice } from '../public-operation-choice/public-operation-choice';
import { SettingRow } from '../setting-row/setting-row';
import { FirstDayDialog, type FirstDayDialogData } from './first-day-dialog/first-day-dialog';

/** Ce que la confirmation annonce de chaque bascule, par clientèle. */
const EFFECTS: Readonly<
  Record<CustomerAudience, { readonly close: string; readonly open: string }>
> = {
  b2b: {
    close:
      'Les pros ne pourront plus passer de commande : leur catalogue et leurs prix restent visibles, et la boutique leur dit que les commandes sont fermées. Les commandes déjà passées ne changent pas, et l’équipe peut toujours saisir une commande pour eux.',
    open: 'Les pros pourront de nouveau passer commande depuis la boutique.',
  },
  b2c: {
    close:
      'Les particuliers ne pourront plus passer de commande : le catalogue et les prix restent visibles, et la boutique leur dit que les commandes sont fermées. Les commandes déjà passées ne changent pas, et l’équipe peut toujours saisir une commande.',
    open: 'Les particuliers pourront de nouveau passer commande depuis la boutique.',
  },
};

/** Une ligne de la carte : une clientèle, son état servi, et ce que la bascule ferait. */
interface AudienceRow {
  readonly audience: CustomerAudience;
  readonly title: string;
  readonly open: boolean;
  /** Le premier jour commandable servi (`AAAA-MM-JJ`) ; `null` = aucune date. */
  readonly firstDay: string | null;
  readonly rule: OpeningRule;
}

/**
 * **① ② — la boutique ouverte, et à partir de quel jour, par clientèle** : une
 * carte par clientèle, dans l'onglet « Ouverture » de « Qui commande », leur
 * seul endroit (`documentation/commandes/passation/qui-commande.md`, § 3).
 *
 * Sous `lfc_order_opening` : la lecture montre, l'écriture bascule. Fermer ou
 * rouvrir passe par une confirmation qui dit son effet — un clic de travers
 * fermerait la boutique à toute une clientèle ; la date se pose dans son
 * dialogue. Après un envoi accepté, le réglage relu remonte (`changed`) : la
 * page le tient, la grille se recalcule. Un refus ne change rien.
 */
@Component({
  selector: 'app-order-opening-audiences-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    PublicOperationChoice,
    SettingRow,
  ],
  templateUrl: './order-opening-audiences-card.html',
  styleUrl: './order-opening-audiences-card.scss',
})
export class OrderOpeningAudiencesCard {
  private readonly service = inject(OrderOpeningService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panelHost = inject(FoldPanelHostService);

  /** Le réglage tel que le serveur le tient. */
  readonly settings = input.required<OrderOpeningView>();
  /** Les exemptions actives : la phrase d'une clientèle fermée les compte. */
  readonly exemptions = input.required<readonly OrderOpeningExemptionView[]>();
  /** Le jour à Paris (`AAAA-MM-JJ`) : une date qui ne le dépasse pas ne restreint rien. */
  readonly today = input.required<string>();
  /** Le réglage relu après un envoi accepté. */
  readonly changed = output<OrderOpeningView>();

  /** `PATCH /admin/order-opening` exige `lfc_order_opening:write`. */
  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_opening:write'));
  protected readonly badges = OPENING_BADGES;

  /** La clientèle dont l'envoi est en vol ; `null` au repos. */
  protected readonly pending = signal<CustomerAudience | null>(null);
  /** Le dernier refus, en clair ; `null` quand le dernier envoi a abouti. */
  protected readonly failure = signal<string | null>(null);

  protected readonly rows = computed<readonly AudienceRow[]>(() => {
    const view = this.settings();
    const exemptions = this.exemptions();
    const today = this.today();
    const row = (audience: CustomerAudience, open: boolean, day?: string | null): AudienceRow => {
      const firstDay = day ?? null;
      return {
        audience,
        title: AUDIENCE_TITLES[audience],
        open,
        firstDay,
        rule: openingRule({ audience, open, firstDay, today, exemptions }),
      };
    };
    return [
      row('b2b', view.ordersOpenToB2b, view.firstServiceDayB2b),
      row('b2c', view.ordersOpenToB2c, view.firstServiceDayB2c),
    ];
  });

  /** L'opération montrée seule aux particuliers ; absente ou `null` = tout le catalogue. */
  protected readonly publicOperationKey = computed(() => this.settings().b2cOperationKey ?? null);

  /** Ce que la confirmation annonce : l'effet de la bascule proposée. */
  protected effect(row: AudienceRow): string {
    return row.open ? EFFECTS[row.audience].close : EFFECTS[row.audience].open;
  }

  protected firstDayLabel(row: AudienceRow): string {
    return row.firstDay === null ? 'Aucune date' : frenchDay(row.firstDay);
  }

  /** Pose ou retire le premier jour servi d'une clientèle, dans son dialogue. */
  protected editFirstDay(row: AudienceRow): void {
    const data: FirstDayDialogData = {
      audience: row.audience,
      firstDay: row.firstDay,
      today: this.today(),
    };
    void this.panelHost
      .open<FirstDayDialogData, OrderOpeningView>(FirstDayDialog, { data })
      .closed.then((view) => {
        if (view !== undefined) {
          this.changed.emit(view);
        }
      });
  }

  /** Bascule une clientèle, relit et rend le réglage ; un refus se dit sous les cartes. */
  protected async toggle(row: AudienceRow): Promise<void> {
    if (this.pending() !== null) {
      return;
    }
    const patch: OrderOpeningPatch =
      row.audience === 'b2b' ? { ordersOpenToB2b: !row.open } : { ordersOpenToB2c: !row.open };
    this.pending.set(row.audience);
    this.failure.set(null);
    try {
      await this.service.update(patch);
      this.changed.emit(await this.service.read());
    } catch (error) {
      this.failure.set(
        httpErrorMessage(error, "L'ouverture de la boutique n'a pas pu être enregistrée."),
      );
    } finally {
      this.pending.set(null);
    }
  }
}
