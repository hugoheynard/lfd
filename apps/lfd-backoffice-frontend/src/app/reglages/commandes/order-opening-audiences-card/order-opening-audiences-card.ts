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
import type { CustomerAudience, OrderOpeningView } from '@lfd/contracts';
import type { OrderOpeningExemptionView } from '@lfd/backoffice-contracts';
import type { OrderOpeningPatch } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderOpeningService } from '../order-opening.service';
import {
  AUDIENCE_TITLES,
  firstDayEffect,
  OPENING_BADGES,
  openingRule,
  type OpeningRule,
} from '../order-opening-page/opening-rule';
import { PublicOperationChoice } from '../public-operation-choice/public-operation-choice';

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

/** Ce que dit le champ date, sous chaque clientèle (commandes/passation/ouverture-de-la-boutique.md). */
export const FIRST_DAY_HINT =
  'Les commandes client pour une journée antérieure sont refusées, sauf exemption ; l’équipe n’y est pas soumise.';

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
 * **① ② — la boutique ouverte, et à partir de quel jour, par clientèle**.
 * Les interrupteurs de l'ouverture n'existent plus qu'ici, posés sur « Qui
 * commande » (`documentation/commandes/passation/qui-commande.md`,
 * § 3.4) ; la page Ouverture garde les exemptions (③) et dit l'état.
 *
 * Sous `lfc_order_opening` : la lecture montre, l'écriture bascule. Chaque
 * geste passe par une confirmation qui dit son effet — un clic de travers
 * fermerait la boutique à toute une clientèle. Après un envoi accepté, la
 * carte relit le réglage et le rend (`changed`) : la page le tient, la grille
 * se recalcule. Un refus reste dans la carte et ne change rien.
 */
@Component({
  selector: 'app-order-opening-audiences-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    PublicOperationChoice,
    RouterLink,
  ],
  templateUrl: './order-opening-audiences-card.html',
  styleUrl: './order-opening-audiences-card.scss',
})
export class OrderOpeningAudiencesCard {
  private readonly service = inject(OrderOpeningService);
  private readonly permissions = inject(PermissionsStore);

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
  protected readonly firstDayHint = FIRST_DAY_HINT;
  protected readonly badges = OPENING_BADGES;

  /** La clientèle dont l'envoi est en vol ; `null` au repos. */
  protected readonly pending = signal<CustomerAudience | null>(null);
  /** Le dernier refus, en clair ; `null` quand le dernier envoi a abouti. */
  protected readonly failure = signal<string | null>(null);
  /** La date en cours de saisie, par clientèle ; absente = celle servie. */
  protected readonly drafts = signal<Readonly<Partial<Record<CustomerAudience, string>>>>({});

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

  /** Ce que la confirmation de la date annonce : poser la saisie, ou vider (`null`). */
  protected dayEffect(row: AudienceRow, day: string | null): string {
    return firstDayEffect(row.audience, day, this.today());
  }

  /** La valeur du champ : la saisie en cours, sinon la date servie (vide = aucune). */
  protected draftOf(row: AudienceRow): string {
    return this.drafts()[row.audience] ?? row.firstDay ?? '';
  }

  protected setDraft(row: AudienceRow, value: string): void {
    this.drafts.update((drafts) => ({ ...drafts, [row.audience]: value }));
  }

  /** Une saisie complète et différente de la date servie. */
  protected canSaveDay(row: AudienceRow): boolean {
    const draft = this.draftOf(row);
    return draft !== '' && draft !== row.firstDay;
  }

  /** Pose (ou vide, `null`) le premier jour commandable d'une clientèle. */
  protected async saveFirstDay(row: AudienceRow, day: string | null): Promise<void> {
    const patch: OrderOpeningPatch =
      row.audience === 'b2b' ? { firstServiceDayB2b: day } : { firstServiceDayB2c: day };
    if (await this.send(row.audience, patch)) {
      this.drafts.update((drafts) =>
        Object.fromEntries(
          Object.entries(drafts).filter(([audience]) => audience !== row.audience),
        ),
      );
    }
  }

  /** Bascule une clientèle. */
  protected async toggle(row: AudienceRow): Promise<void> {
    const patch: OrderOpeningPatch =
      row.audience === 'b2b' ? { ordersOpenToB2b: !row.open } : { ordersOpenToB2c: !row.open };
    await this.send(row.audience, patch);
  }

  /** Ne montre aux particuliers qu'une opération, ou de nouveau tout le catalogue (`null`). */
  protected async choosePublicOperation(key: string | null): Promise<void> {
    await this.send('b2c', { b2cOperationKey: key });
  }

  /** Envoie, relit et rend le réglage ; `false` sur refus, la raison dite. */
  private async send(audience: CustomerAudience, patch: OrderOpeningPatch): Promise<boolean> {
    if (this.pending() !== null) {
      return false;
    }
    this.pending.set(audience);
    this.failure.set(null);
    try {
      await this.service.update(patch);
      this.changed.emit(await this.service.read());
      return true;
    } catch (error) {
      this.failure.set(
        httpErrorMessage(error, "L'ouverture de la boutique n'a pas pu être enregistrée."),
      );
      return false;
    } finally {
      this.pending.set(null);
    }
  }
}
