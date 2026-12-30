import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type PickupAddressView,
} from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';
import type { TotalRow } from '@lfd/b2b-ui/order';
import { orderTotalRows } from '@lfd/b2b-ui/order';
import { CartRow } from '@lfd/b2b-ui/cart';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import {
  asksItemLimitReason,
  exceededSummaryOf,
  itemLimitBlockerOf,
  itemLimitNoticesOf,
} from '../../commandes/nouvelle-commande/item-limits';
import { particularRefusalText } from '../particular-limit-refusal';
import {
  AcheminementCommande,
  type FulfillmentChoice,
} from '../../commandes/nouvelle-commande/acheminement-commande/acheminement-commande';
import type { DraftStore } from '../../commandes/nouvelle-commande/draft.store';
import { offerReasonIssues } from '../../commandes/nouvelle-commande/panier-blockers';
import type { CartStore } from '../../commandes/nouvelle-commande/cart.store';
import { MontantsPanier } from '../../commandes/nouvelle-commande/montants-panier/montants-panier';
import { OfferReasonFields } from '../../commandes/nouvelle-commande/offer-reason-fields/offer-reason-fields';
import {
  ESTIMATE_FAILED,
  estimatedLines,
  estimateRowsOf,
  estimateSummary,
  estimateTotalsSource,
  planArrestNoteOf,
} from '../../commandes/nouvelle-commande/order-estimate';
import { asInternalValue } from '../event-supply-draft';
import type { ParticularOfferDraft } from '../particular-offer-draft';
import { ParticularSettlement } from '../particular-settlement/particular-settlement';
import {
  chosenAppNameOf,
  settlementBlockersOf,
  settlementChoiceOf,
  settlementMentionOf,
  type ParticularSettlementDraft,
} from '../particular-settlement-draft';

/** La mention fixe : rien ne se règle chez nous (§ 1). */
export const SHOP_TILL_MENTION = 'À régler à la caisse de la boutique, au retrait.';

/** La mention d'une commande offerte : rien à régler, nulle part. */
export const OFFERED_MENTION = 'Offerte : ni facturée, ni prélevée, ni réglée en boutique.';

/**
 * **Le panier d'une commande particulier** — le point, le jour, le créneau, la
 * note, les lignes et le devis (`commande-particulier-reglee-en-boutique.md`, § 5).
 *
 * À payer au retrait, elle se retire ; déjà réglée, elle se livre aussi, aux frais
 * de la zone ou livraison offerte (Hugo, 2026-12-29). Le mode de règlement se choisit parmi des lieux hors de
 * chez nous (`commande-particulier-reglee-en-boutique.md`, § 8.1) : la mention dit où.
 * Les montants sont ceux du devis, rendus par la règle de toute commande
 * (`orderTotalRows`) avec le régime `shop_till` — TVA et TTC, jamais recalculés.
 * Les briques sont celles de la saisie pro : la rangée du panier, le détail
 * des montants, le prix des lignes posé par le devis.
 *
 * Avec le droit d'offrir, « Offrir cette commande » ouvre le motif et le mode
 * d'acheminement — une offerte peut être livrée à une adresse dictée, si la
 * livraison est proposée aux particuliers — et
 * montre la valeur offerte que le devis rend (`la-commande-offerte.md`,
 * § 2.10). La page envoie alors la commande par la route offerte.
 */
@Component({
  selector: 'app-particular-cart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AcheminementCommande,
    CartRow,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldTextareaComponent,
    MontantsPanier,
    OfferReasonFields,
    ParticularSettlement,
  ],
  templateUrl: './particular-cart.html',
  styleUrl: './particular-cart.scss',
})
export class ParticularCart {
  readonly cart = input.required<CartStore>();
  /** Les points ouverts aux particuliers. */
  readonly pickups = input.required<readonly PickupAddressView[]>();
  /** L'acheminement, le jour, la note et le dépassement d'une limite. */
  readonly route = input.required<DraftStore>();
  /** Les zones servies aux particuliers, pour dire le secteur et ses frais. */
  readonly zones = input<readonly DeliveryZoneView[]>([]);
  readonly zonesUnread = input(false);
  readonly deliveryAvailability =
    input.required<
      Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c' | 'openToB2cStaff' | 'windowMode'>
    >();
  /** Offerte ou déjà réglée, elle peut se livrer ; à payer au retrait, elle se retire. */
  readonly canDeliver = input(false);
  /**
   * Le premier créneau du point se propose, « à confirmer avec le client » : le
   * total s'affiche sans attendre (décidé par Hugo le 2026-12-30). Faux quand
   * l'heure est écrite ailleurs, sur un bon : elle se choisit alors.
   */
  readonly proposesSlot = input(true);
  readonly estimate = input<AdminOrderEstimateView | null>(null);
  /** Le devis courant répond à la saisie à l'écran. */
  readonly estimateReady = input(false);
  readonly submitting = input(false);
  /** L'offre en cours de saisie ; `null` sans le droit d'offrir. */
  readonly offer = input<ParticularOfferDraft | null>(null);
  /** Pourquoi la livraison n'est pas possible ; `null` quand elle l'est. */
  readonly deliveryClosedReason = input<string | null>(null);
  /**
   * Le mode de règlement (`commande-particulier-reglee-en-boutique.md`, § 8.1) ;
   * `null` : la caisse de la boutique au retrait, sans choix à l'écran.
   */
  readonly settlement = input<ParticularSettlementDraft | null>(null);
  /** L'heure écrite ailleurs, à côté du créneau à choisir ; `null` : aucune. */
  readonly timeHint = input<string | null>(null);
  /** Ce qui retient aussi la validation, dit par la page. */
  readonly pageBlockers = input<readonly string[]>([]);

  readonly place = output<void>();
  /** « Recalculer » : la page redemande un montant qui n'est pas venu. */
  readonly retryEstimate = output<void>();
  protected readonly estimateFailed = computed(
    () => this.estimate()?.refusal?.code === ESTIMATE_FAILED,
  );

  /** « Offrir cette commande » est coché. */
  protected readonly offering = computed(() => this.offer()?.offering() ?? false);
  private readonly settlementChoice = computed(() => {
    const draft = this.settlement();
    return draft === null ? null : settlementChoiceOf(draft);
  });
  /** Le mode choisi ; `shop_till` sans choix à l'écran. */
  protected readonly settlementMode = computed(() => this.settlementChoice()?.mode ?? 'shop_till');
  /** La commande d'un bon : le règlement est imposé, rien ne s'offre que la livraison. */
  protected readonly billedOutside = computed(() => this.settlementMode() === 'billed_outside');
  private readonly fulfillment = computed(() => this.route().fulfillment());
  protected readonly requestedDate = computed(() => this.route().requestedDate());
  /** Livrée, à une adresse dictée. */
  protected readonly delivered = computed(
    () => this.canDeliver() && this.route().method() === 'delivery',
  );
  /** « Offrir la livraison » : sur une commande déjà réglée, avec le droit d'offrir. */
  protected readonly canOfferDelivery = computed(
    () => this.delivered() && !this.offering() && this.offer() !== null,
  );
  protected readonly mention = computed(() => {
    if (this.offering()) {
      return OFFERED_MENTION;
    }
    const choice = this.settlementChoice();
    return choice === null
      ? SHOP_TILL_MENTION
      : settlementMentionOf(choice.mode, chosenAppNameOf(choice));
  });
  protected readonly confirming = signal(false);

  protected readonly pickup = computed(
    () => this.pickups().find((point) => point.id === this.fulfillment()?.pickupAddressId) ?? null,
  );

  private readonly amounts = computed(() => this.estimate()?.amounts ?? null);
  protected readonly shownLines = computed(() =>
    estimatedLines(this.cart().pricedLines(), this.amounts()),
  );
  /**
   * Le détail du devis : au régime `shop_till` (TVA et TTC), ou offert — total
   * nul et valeur offerte, telle que le serveur la rend.
   */
  protected readonly totalRows = computed<readonly TotalRow[] | null>(() => {
    const amounts = this.amounts();
    if (amounts === null) {
      return null;
    }
    if (this.offering()) {
      return estimateRowsOf(amounts, {
        settlement: 'offered',
        method: this.delivered() ? 'delivery' : 'pickup',
        pickupAddressId: this.fulfillment()?.pickupAddressId ?? null,
        pickups: this.pickups(),
      });
    }
    const rows = orderTotalRows({
      ...estimateTotalsSource(
        amounts,
        'link',
        this.delivered() ? 'delivery' : 'pickup',
        this.delivered() ? null : this.pickup(),
      ),
      settlement: 'shop_till',
    });
    return this.billedOutside() ? asInternalValue(rows) : rows;
  });
  protected readonly summary = computed(() =>
    estimateSummary(this.cart().itemCount(), this.totalRows()),
  );
  /** Le mot de chaque ligne fermée par la limite de son produit, par SKU. */
  protected readonly limitNotices = computed(() =>
    itemLimitNoticesOf(this.estimate()?.cutoff ?? null),
  );
  /** Les produits que l'équipe peut passer outre, nommés ensemble ; `null` : aucun. */
  protected readonly exceededSummary = computed(() =>
    exceededSummaryOf(
      this.shownLines().filter((line) => this.limitNotices().get(line.sku)?.kind === 'exceeded'),
      this.requestedDate(),
    ),
  );
  protected readonly limitReasonHint = computed(
    () =>
      `Obligatoire, consigné sur la commande. ${String(this.route().itemLimitReason().trim().length)} / ${String(ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH)} caractères.`,
  );
  /** Ce qui retient tant que le motif manque ; le résumé dit déjà la limite passée. */
  private readonly limitBlockers = computed<readonly string[]>(() => {
    const cutoff = this.estimate()?.cutoff ?? null;
    const blocker = asksItemLimitReason(cutoff)
      ? itemLimitBlockerOf(
          cutoff,
          this.route().itemLimitOverriding(),
          this.route().itemLimitReason(),
        )
      : null;
    return blocker === null ? [] : [blocker];
  });
  /** Le refus du devis ; « trop tard » nomme le produit quand c'est lui qui ferme. */
  private readonly refusal = computed(() => {
    const refusal = this.estimate()?.refusal ?? null;
    return refusal === null
      ? null
      : {
          ...refusal,
          message: particularRefusalText(
            refusal,
            this.estimate()?.cutoff ?? null,
            this.cart().pricedLines(),
          ),
        };
  });
  protected readonly warnings = computed(
    () => this.estimate()?.warnings.map((notice) => notice.message) ?? [],
  );
  /** L'heure limite est passée et le plan attend ; aucun lien de paiement au comptoir. */
  protected readonly planArrestNote = computed(() =>
    planArrestNoteOf(this.estimate()?.cutoff ?? null, false),
  );

  protected readonly blockers = computed(() => [
    ...this.pageBlockers(),
    ...this.entryBlockers(),
    ...this.limitBlockers(),
  ]);
  /**
   * Ce qui manque à la saisie, puis le refus du devis. Tout refus retient,
   * « rattrapable » compris : la dérogation d'heure limite se tient par société.
   */
  private readonly entryBlockers = computed<readonly string[]>(() => {
    const offer = this.offering() ? this.offer() : null;
    const settlement = this.settlementChoice();
    const issue = this.fulfillment()?.issue ?? null;
    const refusal = this.refusal();
    return [
      ...(offer !== null || settlement === null ? [] : settlementBlockersOf(settlement)),
      ...(this.cart().isEmpty() ? ['Le panier est vide.'] : []),
      ...(issue === null ? [] : [issue]),
      ...(this.requestedDate() === ''
        ? [this.delivered() ? 'Jour de livraison à choisir.' : 'Jour de retrait à choisir.']
        : []),
      ...(offer === null ? [] : offerReasonIssues(offer.nature(), offer.note())),
      ...(refusal === null ? [] : [refusal.message]),
    ];
  });
  protected readonly canPlace = computed(
    () => this.blockers().length === 0 && this.estimateReady() && !this.submitting(),
  );

  /** L'acheminement résolu ; en changer change ce qu'on s'apprêtait à confirmer. */
  protected onFulfillment(choice: FulfillmentChoice): void {
    this.route().fulfillment.set(choice);
    this.confirming.set(false);
  }

  protected onOffering(checked: boolean): void {
    this.offer()?.offering.set(checked);
    // Offrir ou non change ce qu'on confirme : la confirmation se rouvre.
    this.confirming.set(false);
  }

  protected onOfferDelivery(checked: boolean): void {
    this.offer()?.offerDelivery.set(checked);
    this.confirming.set(false);
  }

  protected submit(): void {
    if (this.canPlace()) {
      this.place.emit();
    }
  }
}
