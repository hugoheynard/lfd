import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { EventKind, EventOrderTermsView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldsetComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { EventCustomerPicker } from '../event-customer-picker/event-customer-picker';
import { EventCustomersService, type EventCustomer } from '../event-customers.service';
import { takesDeposit } from '../event-deposit';
import { EventDepositField } from '../event-deposit-field/event-deposit-field';
import {
  EMPTY_TERMS_DRAFT,
  EVENT_SETTLEMENT_LABELS,
  draftFromTerms,
  fitDraft,
  matchesTerms,
  missingTerms,
  payloadOf,
  settlementRefusal,
  withSettlement,
  type EventSettlementChoice,
  type EventTermsDraft,
} from '../event-order-terms';
import { EventTermsSummary } from '../event-terms-summary/event-terms-summary';
import { EventsService } from '../events.service';

/** Un client à lire, et le bloc enregistré à remettre en saisie s'il vient de là. */
interface CustomerRequest {
  readonly companyId: string;
  readonly terms: EventOrderTermsView | null;
}

const SETTLEMENTS: readonly EventSettlementChoice[] = ['transfer', 'link', 'account'];

/**
 * **Le client et le règlement** d'un événement
 * (`documentation/evenements/les-evenements.md`, § 7), enregistrés d'un bloc.
 *
 * Les clients se lisent avec le droit du comptoir (`b2b_counter:read`) : sans
 * lui, l'écran montre ce qui est enregistré et n'appelle aucune route. Aucun
 * règlement n'est proposé d'office : c'est une décision commerciale.
 */
@Component({
  selector: 'app-event-client-card',
  imports: [
    EventCustomerPicker,
    EventDepositField,
    EventTermsSummary,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldsetComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './event-client-card.html',
  styleUrl: './event-client-card.scss',
})
export class EventClientCard {
  private readonly api = inject(EventsService);
  private readonly customers = inject(EventCustomersService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  readonly eventId = input.required<string>();
  /** Ce qui est enregistré, `null` tant que personne n'a rempli le client. */
  readonly terms = input.required<EventOrderTermsView | null>();
  /** Le client sans compte que l'enregistrement remplacerait ; `null` s'il n'y en a pas. */
  readonly replaces = input<string | null>(null);
  /** Interne ou pour un client ; `null` tant que l'étape 1 ne le dit pas. */
  readonly kind = input<EventKind | null>(null);
  /** Les commandes déjà saisies : leurs adresses ne suivent pas un changement de client. */
  readonly orderCount = input(0);
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** Le bloc vient d'être enregistré : la page relit l'événement. */
  readonly changed = output<void>();

  protected readonly missingRight = computed(
    () => this.canWrite() && !this.permissions.can('b2b_counter:read'),
  );
  protected readonly editing = computed(() => this.canWrite() && !this.missingRight());

  protected readonly picking = signal(false);
  protected readonly requested = signal<CustomerRequest | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly customer = signal<EventCustomer | null>(null);
  protected readonly draft = signal<EventTermsDraft>(EMPTY_TERMS_DRAFT);
  protected readonly saving = signal(false);
  /** Le bloc suivi jusqu'ici ; `undefined` avant la première lecture. */
  private followed: EventOrderTermsView | null | undefined = undefined;

  /** Le client enregistré ne se lit pas : ses droits, ou un compte refermé. */
  protected readonly unreadable = computed(() => (this.requested()?.terms ?? null) !== null);
  protected readonly buyerOptions = computed(() =>
    (this.customer()?.buyers ?? []).map((buyer) => ({
      value: buyer.userId,
      label: `${buyer.firstName} ${buyer.lastName}`.trim() || buyer.email,
    })),
  );

  /** L'interlocuteur enregistré n'est plus proposé : un autre a pris sa place dans la saisie. */
  protected readonly replacedBuyer = computed(() => {
    const terms = this.terms();
    const customer = this.customer();
    return terms !== null &&
      terms.companyId === customer?.id &&
      !customer.buyers.some((buyer) => buyer.userId === terms.buyerUserId)
      ? terms.buyerName
      : null;
  });

  /** Un autre client est choisi, et des commandes portent encore les adresses du précédent. */
  protected readonly staleOrders = computed(() => {
    const recorded = this.terms()?.companyId;
    const chosen = this.customer()?.id;
    return (
      this.orderCount() > 0 && recorded !== undefined && chosen !== undefined && recorded !== chosen
    );
  });

  protected readonly settlements = computed(() => {
    const customer = this.customer();
    return SETTLEMENTS.map((value) => ({
      value,
      label: EVENT_SETTLEMENT_LABELS[value],
      disabled: customer === null || settlementRefusal(value, customer) !== null,
    }));
  });
  protected readonly settlementRefusals = computed<readonly string[]>(() => {
    const customer = this.customer();
    return customer === null
      ? []
      : SETTLEMENTS.map((value) => settlementRefusal(value, customer)).filter(
          (reason) => reason !== null,
        );
  });

  protected readonly depositOffered = computed(() => takesDeposit(this.draft().settlement));

  protected readonly title = computed(() =>
    this.kind() === 'internal' ? 'Maison et conditions' : 'Client et conditions',
  );
  /** Le client choisi contredit le type de l'événement : le serveur le refuserait. */
  protected readonly mismatch = computed<string | null>(() => {
    const customer = this.customer();
    const kind = this.kind();
    if (customer === null || kind === null || customer.payerIsInHouse === (kind === 'internal')) {
      return null;
    }
    return kind === 'internal'
      ? 'Cet événement est interne, et ce client n’est pas une de nos maisons. Choisissez une maison, ou passez l’événement « Pour un client » à l’étape 1.'
      : 'Cet événement est pour un client, et c’est une de nos maisons. Choisissez un autre client, ou passez l’événement en « Interne » à l’étape 1.';
  });

  private readonly payload = computed(() => {
    const customer = this.customer();
    return customer === null || this.picking() ? null : payloadOf(this.draft(), customer);
  });
  protected readonly savable = computed(() => {
    const payload = this.payload();
    return payload !== null && this.mismatch() === null && !matchesTerms(payload, this.terms());
  });
  protected readonly missing = computed(() => {
    const customer = this.customer();
    return customer === null ? '' : missingTerms(this.draft(), customer).join(', ');
  });

  constructor() {
    effect(() => {
      const terms = this.terms();
      if (this.editing()) {
        untracked(() => this.follow(terms));
      }
    });
  }

  protected pick(companyId: string): void {
    this.picking.set(false);
    if (companyId !== this.customer()?.id) {
      void this.load({ companyId, terms: null });
    }
  }

  protected patch(change: Partial<EventTermsDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected chooseSettlement(settlement: EventSettlementChoice): void {
    this.draft.update((draft) => withSettlement(draft, settlement));
  }

  protected async retry(): Promise<void> {
    const request = this.requested();
    if (request !== null) {
      await this.load(request);
    }
  }

  protected async save(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.savable() || this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      await this.api.setOrderTerms(this.eventId(), payload);
      this.notify.success('Client et règlement enregistrés.');
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'Le client et le règlement n’ont pas pu être enregistrés.');
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * La page relit l'événement après chaque geste, dépôt d'une fiche compris :
   * une saisie en cours reste, seule une saisie intacte suit le bloc relu.
   */
  private follow(terms: EventOrderTermsView | null): void {
    const previous = this.followed;
    this.followed = terms;
    if (previous !== undefined) {
      const payload = this.payload();
      const saved = payload !== null && matchesTerms(payload, terms);
      const untouched =
        payload === null ? this.requested() === null : matchesTerms(payload, previous);
      if (saved || !untouched) {
        return;
      }
    }
    if (terms === null) {
      this.picking.set(true);
      return;
    }
    this.picking.set(false);
    void this.load({ companyId: terms.companyId, terms });
  }

  private async load(request: CustomerRequest): Promise<void> {
    this.requested.set(request);
    this.customer.set(null);
    this.loadError.set(null);
    try {
      const customer = await this.customers.read(request.companyId);
      if (this.requested() !== request) {
        return;
      }
      if (customer === undefined) {
        this.loadError.set('Ce client est introuvable.');
        return;
      }
      const base = request.terms === null ? this.draft() : draftFromTerms(request.terms);
      this.draft.set(fitDraft(base, customer));
      this.customer.set(customer);
    } catch (error) {
      if (this.requested() === request) {
        this.loadError.set(httpErrorMessage(error, 'Ce client n’a pas pu être lu.'));
      }
    }
  }
}
