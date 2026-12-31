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
import { Router } from '@angular/router';
import { of } from 'rxjs';
import {
  STAFF_SETTLEMENT_LABELS,
  type AdminBackorderQuotePayload,
  type StaffSettlement,
} from '@lfd/contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTextareaComponent,
  type FoldSelectItem,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { serverMessageOf } from '../../production/server-message';
import { GestureIntents } from '../../shared/gesture-intents';
import { BackorderLines } from '../backorder-lines/backorder-lines';
import { backorderPayloadOf } from '../backorder-payload';
import { withFreeDelivery } from '../backorder-words';
import { AdminBackordersService } from '../backorders.service';
import {
  AcheminementCommande,
  type FulfillmentChoice,
} from '../nouvelle-commande/acheminement-commande/acheminement-commande';
import { buyerName } from '../nouvelle-commande/buyer-name';
import { buyerOf, composedDraftOf, decisionsOf } from '../nouvelle-commande/order-composition';
import { DraftStore } from '../nouvelle-commande/draft.store';
import { MontantsPanier } from '../nouvelle-commande/montants-panier/montants-panier';
import { OfferReasonFields } from '../nouvelle-commande/offer-reason-fields/offer-reason-fields';
import {
  failedEstimateOf,
  isBlockingRefusal,
  type EstimateRequest,
} from '../nouvelle-commande/order-estimate';
import { estimateRowsOf } from '../nouvelle-commande/estimate-rows';
import { EstimateDesk } from '../nouvelle-commande/estimate-desk';
import { panierBlockersOf } from '../nouvelle-commande/panier-blockers';
import { isTotalChangedRefusal } from '../nouvelle-commande/total-changed-refusal';
import { BackorderReadings } from './backorder-readings';

type LoadState = 'loading' | 'error' | 'ready';

/** Le sujet de l'intention de transformer : un reliquat ne se transforme qu'une fois. */
const convertSubject = (backorderId: string): string => `backorder-convert:${backorderId}`;

/**
 * **Transformer un reliquat en commande** (`documentation/commandes/reliquat/reliquat.md`, § 6.3 et § 6.5) :
 * la saisie de l'équipe, garnie du reliquat. Les lignes sont en lecture — le
 * serveur les reprend au prix de la commande d'origine ; l'équipe choisit le
 * jour (aujourd'hui compris), le règlement, le mode et l'adresse, et
 * l'interlocuteur.
 *
 * Elle réutilise les briques de la saisie (brouillon, acheminement,
 * composition, flux d'estimation, montants) mais appelle les routes du
 * reliquat — `/quote` puis `/convert` avec la clé d'une `GestureIntents` —,
 * JAMAIS `POST /admin/orders` : une passation ordinaire ne fermerait pas le
 * reliquat et rejugerait les prix.
 */
@Component({
  selector: 'app-backorder-conversion-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AcheminementCommande,
    BackorderLines,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTextareaComponent,
    MontantsPanier,
    OfferReasonFields,
  ],
  templateUrl: './backorder-conversion-page.html',
  styleUrl: './backorder-conversion-page.scss',
})
export class BackorderConversionPage {
  /** La commande d'origine : le reliquat se lit sur sa fiche. */
  readonly orderId = input.required<string>();

  private readonly backorders = inject(AdminBackordersService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal<string | null>(null);
  protected readonly readings = new BackorderReadings();
  protected readonly backorder = this.readings.backorder;
  protected readonly draft = new DraftStore();
  protected readonly submitting = signal(false);
  protected readonly confirming = signal(false);

  protected readonly back = computed(() => ['/commandes', this.orderId()]);
  protected readonly title = computed(() => {
    const backorder = this.backorder();
    return backorder === null
      ? 'Transformer le reliquat'
      : `Transformer le reliquat de ${backorder.origin.orderNumber}`;
  });
  /** L'interlocuteur retenu : celui d'origine tant qu'il a accès, puis le défaut. */
  protected readonly buyer = computed(() =>
    buyerOf(this.draft.buyerUserId(), this.readings.buyers()),
  );
  protected readonly buyerOptions = computed<FoldSelectItem<string>[]>(() =>
    this.readings.buyers().map((member) => ({ value: member.userId, label: buyerName(member) })),
  );
  /**
   * L'acheteur d'origine n'a plus d'accès au compte : le serveur le
   * refuserait. On le dit, et l'interlocuteur proposé est un autre.
   */
  protected readonly originBuyerGone = computed(() => {
    const backorder = this.backorder();
    return (
      backorder !== null &&
      this.state() === 'ready' &&
      !this.readings.buyers().some((member) => member.userId === backorder.buyer.userId)
    );
  });

  protected readonly canOffer = computed(() => this.permissions.can('b2b_offer_order:write'));
  protected readonly settlementOptions = computed<FoldSelectItem<StaffSettlement>[]>(() => {
    if (this.readings.payerIsInHouse()) {
      return [{ value: 'account', label: 'Commande interne — sans facturation' }];
    }
    const modes: StaffSettlement[] = [
      ...(this.readings.settlesOnAccount() || this.readings.payerIsPublic()
        ? (['account'] as const)
        : []),
      ...(this.readings.payerIsPublic() ? [] : (['link'] as const)),
      ...(this.canOffer() ? (['offered'] as const) : []),
    ];
    return modes.map((mode) => ({ value: mode, label: STAFF_SETTLEMENT_LABELS[mode] }));
  });

  protected readonly fulfillment = computed(() => this.draft.fulfillment());
  protected readonly dateLabel = computed(() =>
    this.fulfillment()?.method === 'delivery' ? 'Livraison le' : 'Retrait le',
  );

  /** La commande qu'on passerait — la même définition que la saisie. */
  private readonly composed = computed(() =>
    composedDraftOf(
      decisionsOf(this.draft, {
        buyers: this.readings.buyers(),
        entry: 'scheduled',
        // Les lignes sont celles du reliquat : jamais vide.
        empty: false,
        // Le port d'un reliquat est déjà offert d'office.
        mayOffer: false,
      }),
    ),
  );

  private readonly request = computed<EstimateRequest<AdminBackorderQuotePayload> | null>(() => {
    const draft = this.composed();
    if (draft === null || this.backorder() === null) {
      return null;
    }
    const payload = backorderPayloadOf(draft);
    return { key: JSON.stringify(payload), payload };
  });

  protected readonly estimates = new EstimateDesk(
    this.request,
    (payload: AdminBackorderQuotePayload) => this.quote(payload),
  );
  protected readonly estimate = computed(() => this.estimates.view());
  protected readonly estimateReady = computed(() => this.estimates.ready());

  /** Le détail des montants, et la livraison offerte dite — jamais « encore 0 € ». */
  protected readonly totalRows = computed(() => {
    const fulfillment = this.fulfillment();
    const rows = estimateRowsOf(this.estimate()?.amounts ?? null, {
      settlement: this.draft.settlement(),
      method: fulfillment?.method ?? 'pickup',
      pickupAddressId: fulfillment?.pickupAddressId ?? null,
      pickups: this.readings.pickups(),
    });
    return rows === null ? null : withFreeDelivery(rows, fulfillment?.method ?? 'pickup');
  });

  protected readonly blockers = computed(() => {
    const fulfillment = this.fulfillment();
    return panierBlockersOf({
      empty: false,
      hasBuyer: this.buyer() !== null,
      requestedDate: this.draft.requestedDate(),
      // Rien d'émis encore : le temps d'un rendu.
      fulfillmentIssue: fulfillment === null ? 'Acheminement non déterminé.' : fulfillment.issue,
      shelfIssue: null,
      settlement: this.draft.settlement(),
      linkOffered: !this.readings.payerIsPublic(),
      settlesOnAccount: this.readings.settlesOnAccount() || this.readings.payerIsPublic(),
      canOffer: this.canOffer(),
      offerNature: this.draft.offerNature(),
      offerNote: this.draft.offerNote(),
      payerIsPublic: this.readings.payerIsPublic(),
      payerIsInHouse: this.readings.payerIsInHouse(),
      refusal: this.estimate()?.refusal ?? null,
    }).map((blocker) => blocker.text);
  });

  /** Ce que la passation jugera : dit, sans retenir. */
  protected readonly warnings = computed(() => {
    const estimate = this.estimate();
    if (estimate === null) {
      return [];
    }
    const refusal = estimate.refusal;
    const soft = refusal !== null && !isBlockingRefusal(refusal) ? [refusal] : [];
    return [...soft, ...estimate.warnings].map((notice) => notice.message);
  });

  protected readonly canConvert = computed(
    () =>
      this.blockers().length === 0 &&
      this.estimateReady() &&
      this.estimate()?.amounts != null &&
      !this.submitting(),
  );

  /** « Calcul du montant… » tant qu'une estimation de la saisie complète est attendue. */
  protected readonly convertLabel = computed(() =>
    this.request() !== null && !this.estimateReady()
      ? 'Calcul du montant…'
      : 'Transformer en commande',
  );

  constructor() {
    effect(() => {
      const orderId = this.orderId();
      untracked(() => void this.load(orderId));
    });
  }

  protected async load(orderId: string): Promise<void> {
    this.state.set('loading');
    this.loadError.set(null);
    try {
      const opened = await this.readings.open(orderId);
      if ('refusal' in opened) {
        this.loadError.set(opened.refusal);
        this.state.set('error');
        return;
      }
      this.readings.show(opened);
      const { backorder, company } = opened;
      // L'acheteur d'origine est proposé ; `buyerOf` le remplace s'il est parti.
      this.draft.buyerUserId.set(backorder.buyer.userId);
      this.draft.settlement.set(
        company.settlesOnAccount || company.payerIsPublic || company.payerIsInHouse
          ? 'account'
          : 'link',
      );
      this.state.set('ready');
    } catch (error) {
      this.loadError.set(serverMessageOf(error));
      this.state.set('error');
    }
  }

  protected onFulfillment(choice: FulfillmentChoice): void {
    this.draft.fulfillment.set(choice);
    this.confirming.set(false);
  }

  protected onSettlement(value: StaffSettlement): void {
    this.draft.settlement.set(value);
    this.confirming.set(false);
  }

  protected onDate(value: string): void {
    this.draft.requestedDate.set(value);
    this.draft.dateProposed.set(false);
  }

  /** `/quote` puis `/convert`, avec le total que `/quote` a montré. */
  protected async convert(): Promise<void> {
    const backorder = this.backorder();
    const request = this.request();
    const amounts = this.estimate()?.amounts ?? null;
    if (backorder === null || request === null || amounts === null || !this.canConvert()) {
      return;
    }
    const subject = convertSubject(backorder.id);
    this.submitting.set(true);
    try {
      const placed = await this.backorders.convert(
        backorder.id,
        { ...request.payload, expectedTotalCents: amounts.totalCents },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.notify.success(
        `Commande ${placed.orderNumber} créée depuis le reliquat de ${backorder.origin.orderNumber}.`,
      );
      if (placed.paymentUrl !== undefined) {
        this.notify.info(`Lien de règlement à transmettre : ${placed.paymentUrl}`);
      }
      await this.router.navigate(['/commandes', placed.id]);
    } catch (error) {
      this.confirming.set(false);
      if (isTotalChangedRefusal(error)) {
        this.notify.refused(error, 'Le total a changé : vérifiez le nouveau montant.');
        await this.estimates.refresh();
      } else {
        this.notify.error(error, "La commande n'a pas pu être créée depuis le reliquat.");
      }
    } finally {
      this.submitting.set(false);
    }
  }

  private quote(payload: AdminBackorderQuotePayload) {
    const backorder = this.backorder();
    return backorder === null
      ? of(failedEstimateOf(null))
      : this.backorders.quote(backorder.id, payload);
  }
}
