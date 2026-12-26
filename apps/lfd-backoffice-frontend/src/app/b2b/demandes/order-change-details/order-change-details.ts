import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatCents, orderGiftsOf, paidLinesOf } from '@lfd/b2b-ui/order';
import {
  CONTACT_BOUNDS,
  ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH,
  type OrderChangeDetailsView,
  type OrderRevisionQuoteView,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { ORDER_REVISION_CHANGE } from '../../../shared/journal/values/orders-values';
import { CustomerRequestsInbox } from '../customer-requests-inbox.store';
import { CustomerRequestsService } from '../customer-requests.service';
import { hasRefusal, refusalsBySku } from '../../../commandes/modifier-commande/revision-refusals';
import { isTotalChangedRefusal } from '../../../commandes/nouvelle-commande/total-changed-refusal';
import {
  isItemLimitReasonRefusal,
  itemLimitReasonBlockerOf,
  itemLimitReasonPayloadOf,
  noticesAskReason,
  noticesHoldClosedLine,
  revisionItemLimitNoticesOf,
} from '../../../commandes/nouvelle-commande/item-limits';

/** Pourquoi « Appliquer » reste fermé quand une ligne demandée ne se commande plus. */
const CLOSED_LINE_BLOCKER =
  'Un produit demandé ne se commande plus pour ce jour : « Appliquer » sera refusé. Refusez la demande avec un mot au client.';

/** L'écart, tel que le serveur le calcule — ou la phrase de la règle qui refuse. */
type QuoteState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly view: OrderRevisionQuoteView }
  | { readonly kind: 'refused'; readonly message: string };

/**
 * **Les détails d'une demande de modification de commande** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.5 « La demande après l'heure limite » (M4)) — la commande,
 * l'écart que la modification demandée donnerait (le devis de révision de
 * l'équipe : total actuel, nouveau total, ce qui change, les lignes), puis
 * « Appliquer » ou « Refuser » avec un mot au client.
 *
 * Le devis est relu au serveur à l'ouverture : c'est LA règle de la
 * modification qui juge. Inscrite au plan entre-temps, ou réglée par carte, il
 * refuse avec sa phrase, montrée à la place de l'écart — « Appliquer » est
 * alors fermé, « Refuser » reste. Modifiée ailleurs depuis la demande, le
 * devis le dit : appliquer serait refusé (R7).
 *
 * Les détails répondent eux-mêmes, puis le disent à la boîte
 * (`CustomerRequestsInbox.noteAnswered`), qui relit sa liste.
 */
@Component({
  selector: 'app-order-change-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldTextareaComponent,
    RouterLink,
  ],
  templateUrl: './order-change-details.html',
  styleUrl: './order-change-details.scss',
})
export class OrderChangeDetails {
  readonly requestId = input.required<string>();
  readonly details = input.required<OrderChangeDetailsView>();

  private readonly api = inject(CustomerRequestsService);
  private readonly inbox = inject(CustomerRequestsInbox);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly maxLength = CONTACT_BOUNDS.changeRefusal;
  protected readonly canWrite = computed(() => this.permissions.can('b2b_contact:write'));
  /** En attente de réponse, et la commande toujours citée (pas anonymisée). */
  protected readonly pending = computed(
    () => this.details().decision === null && this.details().orderId !== null,
  );

  protected readonly quote = signal<QuoteState>({ kind: 'loading' });
  protected readonly ready = computed(() => {
    const state = this.quote();
    return state.kind === 'ready' ? state.view : null;
  });
  protected readonly quoteRefusal = computed(() => {
    const state = this.quote();
    return state.kind === 'refused' ? state.message : null;
  });
  /** La commande a bougé depuis la demande : « Appliquer » serait refusé (R7). */
  protected readonly stale = computed(() => {
    const view = this.ready();
    return view !== null && view.revision !== this.details().baseRevision;
  });
  /** Les refus du devis par SKU (§ 10.4) : « Appliquer » serait refusé (409). */
  protected readonly refusals = computed(() => {
    const view = this.ready();
    return view === null ? new Map<string, readonly string[]>() : refusalsBySku(view);
  });
  protected readonly refused = computed(() => {
    const view = this.ready();
    return view !== null && hasRefusal(view);
  });
  /**
   * Les lignes demandées que la limite de leur produit ferme (doc
   * `passer-outre-la-limite-d-un-produit.md`, § 2.5) : le devis les annonce,
   * et le droit lu est celui de la personne qui applique.
   */
  protected readonly limitNotices = computed(() => revisionItemLimitNoticesOf(this.ready()));
  protected readonly asksReason = computed(() => noticesAskReason(this.limitNotices()));
  /** L'équipe a choisi de passer outre : le motif s'ouvre. */
  protected readonly overriding = signal(false);
  protected readonly itemLimitReason = signal('');
  protected readonly reasonHint = computed(
    () =>
      `Obligatoire, consigné sur la commande. ${String(this.itemLimitReason().trim().length)} / ${String(ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH)} caractères.`,
  );
  /** Ce qui retient « Appliquer » du côté des limites de produit — `null` quand rien. */
  protected readonly limitBlocker = computed(() =>
    noticesHoldClosedLine(this.limitNotices())
      ? CLOSED_LINE_BLOCKER
      : itemLimitReasonBlockerOf(this.asksReason(), this.overriding(), this.itemLimitReason()),
  );
  /** Les lignes demandées, payées ; le cadeau recalculé se lit après elles. */
  protected readonly paidLines = computed(() => paidLinesOf(this.ready()?.lines ?? []));
  protected readonly gifts = computed(() => {
    const view = this.ready();
    return view === null ? [] : orderGiftsOf(view);
  });
  protected readonly difference = computed(() => {
    const cents = this.ready()?.differenceCents ?? 0;
    return cents === 0 ? 'Aucun' : `${cents > 0 ? '+' : '−'} ${formatCents(Math.abs(cents))}`;
  });
  protected readonly changes = computed(() =>
    (this.ready()?.changes ?? []).map((change) => ORDER_REVISION_CHANGE.labels[change] ?? change),
  );

  /**
   * Le total vu au clic « Appliquer », refusé par le serveur (409
   * `orders.total_changed`, plan S2, R14 bis) : le devis se relit, et l'écran
   * dit l'écart avant que l'équipe applique au nouveau total.
   */
  private readonly refusedTotalCents = signal<number | null>(null);
  protected readonly totalChanged = computed(() => {
    const before = this.refusedTotalCents();
    const view = this.ready();
    if (before === null || view === null || view.totalCents === before) return null;
    return `Le total TTC est passé de ${formatCents(before)} à ${formatCents(view.totalCents)} : les prix ont été mis à jour. Vérifiez l'écart, puis appliquez à nouveau.`;
  });

  protected readonly refusing = signal(false);
  protected readonly reason = signal('');
  protected readonly busy = signal<'apply' | 'refuse' | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly cents = formatCents;

  constructor() {
    effect(() => {
      const id = this.requestId();
      const pending = this.pending();
      untracked(() => {
        if (pending) void this.loadQuote(id);
      });
    });
  }

  protected async apply(): Promise<void> {
    const view = this.ready();
    if (
      this.busy() !== null ||
      view === null ||
      this.stale() ||
      this.refused() ||
      this.limitBlocker() !== null
    ) {
      return;
    }
    this.busy.set('apply');
    this.error.set(null);
    this.refusedTotalCents.set(null);
    try {
      // Le total du devis affiché : celui que l'équipe a vu (R14).
      const { revision } = await this.api.applyOrderChange(
        this.requestId(),
        view.totalCents,
        itemLimitReasonPayloadOf(this.overriding(), this.itemLimitReason()),
      );
      this.notify.success(`Modification appliquée : la commande passe en révision ${revision}.`);
      this.inbox.noteAnswered();
    } catch (error) {
      if (isTotalChangedRefusal(error)) {
        // Pas une panne : un écart à montrer. Le devis se relit.
        this.refusedTotalCents.set(view.totalCents);
        void this.loadQuote(this.requestId());
        return;
      }
      if (isItemLimitReasonRefusal(error)) {
        // Le motif manque : le devis se relit (il annonce la ligne), le champ
        // s'ouvre et reçoit le focus ; la phrase du serveur se pose après.
        const said = httpErrorMessage(
          error,
          'Indiquez pourquoi vous passez outre la limite du produit.',
        );
        this.overriding.set(true);
        await this.loadQuote(this.requestId());
        this.error.set(said);
        this.focusReason();
        return;
      }
      this.error.set(httpErrorMessage(error, "La modification n'a pas pu être appliquée."));
    } finally {
      this.busy.set(null);
    }
  }

  protected async refuse(): Promise<void> {
    const reason = this.reason().trim();
    if (this.busy() !== null || reason === '') return;
    this.busy.set('refuse');
    this.error.set(null);
    try {
      await this.api.refuseOrderChange(this.requestId(), reason);
      this.notify.success('Demande refusée : le client est prévenu par e-mail.');
      this.inbox.noteAnswered();
    } catch (error) {
      this.error.set(httpErrorMessage(error, "Le refus n'a pas pu être enregistré."));
    } finally {
      this.busy.set(null);
    }
  }

  /** Amène au champ du motif, une fois rendu. */
  private focusReason(): void {
    afterNextRender(
      () => {
        const field = this.host.nativeElement.querySelector<HTMLElement>(
          '[data-item-limit-reason] textarea',
        );
        // `focus()` amène le champ à l'écran.
        field?.focus();
      },
      { injector: this.injector },
    );
  }

  private async loadQuote(id: string): Promise<void> {
    this.quote.set({ kind: 'loading' });
    try {
      this.quote.set({ kind: 'ready', view: await this.api.orderChangeQuote(id) });
    } catch (error) {
      this.quote.set({
        kind: 'refused',
        message: httpErrorMessage(error, "L'écart n'a pas pu être calculé."),
      });
    }
  }
}
