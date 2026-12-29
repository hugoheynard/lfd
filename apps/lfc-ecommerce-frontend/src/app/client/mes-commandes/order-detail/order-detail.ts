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
import { FoldButtonComponent } from 'fold-ng';

import { ClientLocale } from '../../client-locale.service';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { discountLabel } from '../../shop/pickup-discount';
import { OrderCancelSection } from '../../order-cancellation/order-cancel-section/order-cancel-section';
import { OrderReviseSection } from '../../order-revision/order-revise-section/order-revise-section';
import { OrderExternalNumberSection } from '../order-external-number-section/order-external-number-section';
import { formatCents } from '../../format-money';
import {
  isFulfilled,
  isUnpriced,
  originLabelOf,
  type HistoryOrder,
  type OrderPayment,
} from '../order-rows';
import { discountLabelIn, ticketRowsOf } from '../order-ticket-rows';

/** Une note de 1 à 5. Zéro veut dire « pas encore notée », pas « zéro étoile ». */
const STARS = [1, 2, 3, 4, 5] as const;

/**
 * Le TIROIR d'une commande — ce que le dépli montre sous sa ligne.
 *
 * Il est sorti de la table au moment où son gabarit a dépassé la soixantaine de
 * lignes : celui d'une cellule tient sur une ligne, celui-ci racontait trois
 * choses différentes — les faits, les gestes, la note. Une table dont le
 * gabarit est aux trois quarts un tiroir n'est plus lisible comme une table.
 *
 * Il ne décide de RIEN. La note lui arrive et repart : elle vit dans la table,
 * qui survit à la fermeture du tiroir — un composant détruit à chaque repli
 * emporterait l'étoile qu'on vient de donner. Le signalement remonte aussi,
 * parce que deux surfaces peuvent l'accueillir et que ce n'est pas au tiroir de
 * choisir laquelle.
 */
@Component({
  selector: 'app-order-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    OrderCancelSection,
    OrderExternalNumberSection,
    OrderReviseSection,
    RouterLink,
  ],
  templateUrl: './order-detail.html',
  styleUrl: './order-detail.scss',
})
export class OrderDetail {
  readonly order = input.required<HistoryOrder>();

  /** La note donnée, de 0 (aucune) à 5. */
  readonly rate = input(0);

  readonly rated = output<number>();
  readonly problemRaised = output<void>();
  /** La commande a été annulée depuis le tiroir : la liste est à relire. */
  readonly cancelled = output<void>();
  /** Sa référence de commande a changé depuis le tiroir : la liste est à relire. */
  readonly externalNumberCorrected = output<void>();

  /**
   * Le bon de commande est DEMANDÉ, pas fabriqué ici.
   *
   * 🔴 Ce bouton n'avait aucun `(click)` : il portait l'icône du
   * téléchargement et ne téléchargeait rien. Le document vient du serveur,
   * qui l'archive — un tiroir n'a ni le jeton ni le droit d'aller le
   * chercher, et ce n'est pas à lui de choisir quelle surface l'accueille.
   */
  readonly purchaseOrderRequested = output<void>();

  /** Le bon de livraison chiffré, offert sur une commande remise (plan E5a, § 3). */
  readonly deliveryNoteRequested = output<void>();

  /** Le reçu de la vente, offert quand le serveur dit qu'il existe. */
  readonly receiptRequested = output<void>();

  /** `receiptAvailable` du détail de la commande : la liste ne le porte pas. */
  protected readonly receiptAvailable = signal(false);

  protected readonly t = inject(ClientCopyService).t;

  /** L'origine dite par le dictionnaire, jamais la valeur brute ; `null` sans origine. */
  protected readonly originLabel = computed(() => {
    const origin = this.order().origin;
    return origin === '' ? null : originLabelOf(origin, this.t().orders);
  });
  private readonly locale = inject(ClientLocale);
  protected readonly stars = STARS;

  /** « Signaler un problème » n'existe que sur une commande retirée ou livrée. */
  /** « engagement n° … · service … », `null` sans bon de commande. */
  protected readonly commitmentLabel = computed(() => {
    const commitment = this.order().budgetCommitment;
    if (commitment === undefined) {
      return null;
    }
    const copy = this.t().orders;
    const parts = [
      commitment.number === ''
        ? null
        : fill(copy.detailCommitmentNumber, { number: commitment.number }),
      commitment.serviceCode === ''
        ? null
        : fill(copy.detailCommitmentService, { code: commitment.serviceCode }),
    ].filter((part): part is string => part !== null);
    return parts.length === 0 ? null : parts.join(' · ');
  });

  protected readonly reportable = computed(() => isFulfilled(this.order()));

  /**
   * Commande interne, ou facturée hors de l'application : aucun montant dans le
   * tiroir — ni remise, ni bon, ni ticket, ni remboursement. Le règlement dit
   * déjà pourquoi.
   */
  protected readonly unpriced = computed(() => isUnpriced(this.order()));

  protected readonly paymentLabel = computed(() => {
    const copy = this.t().orders;
    const labels: Record<OrderPayment, string> = {
      account: copy.payAccount,
      card: copy.payCard,
      due: copy.payDue,
      refused: copy.payRefused,
      shop_till: copy.payShopTill,
      shop_till_prepaid: copy.payShopTillPrepaid,
      third_party_app: copy.payThirdPartyApp,
      billed_outside: copy.payBilledOutside,
      offline: copy.payOffline,
      in_house: copy.payInHouse,
    };
    return labels[this.order().payment];
  });

  /**
   * Une commande carte non réglée se règle sur SA page de règlement — jamais
   * en repassant le panier, qui ferait une seconde commande (plan
   * `documentation/commandes/reglement/commande-carte-reglee.md`, §4.3).
   */
  protected readonly settleable = computed(() => {
    const payment = this.order().payment;
    return payment === 'due' || payment === 'refused';
  });

  /**
   * La part HT du bon de fidélité, mise en forme ; `null` sans bon — et sur
   * un ticket, qui dit le bon à sa valeur TTC payée.
   */
  protected readonly voucherAmount = computed(() => {
    const cents = this.order().voucherDiscountCents;
    return cents > 0 && !this.unpriced() && this.order().ticket === undefined
      ? formatCents(cents)
      : null;
  });

  /**
   * Les lignes du ticket d'une commande composée en TTC (plan du centime,
   * lot C3) — des MOTS posés sur ce que la commande a figé, jamais un calcul.
   * `null` pour un pro : son tiroir ne change pas.
   */
  protected readonly ticketRows = computed(() => {
    const ticket = this.order().ticket;
    return ticket === undefined || this.unpriced()
      ? null
      : ticketRowsOf(ticket, this.t().orders, this.locale.current());
  });

  /** Les articles offerts : au ticket quand il s'affiche, sinon ici. */
  protected readonly giftFacts = computed(() =>
    this.ticketRows() === null ? (this.order().gifts ?? []) : [],
  );

  /**
   * Une ligne par remise quand la commande en porte plusieurs (M7, option c
   * du 2026-10-31) — libellé figé dans la langue de l'écran, montant ; aucune
   * base, la vue n'en sert pas par remise. `null` avec une remise au plus.
   */
  protected readonly discountLines = computed(() => {
    const lines = this.order().discountLines;
    if (lines === undefined || this.unpriced()) {
      return null;
    }
    const fallback = this.t().orders.detailPickupDiscount;
    const locale = this.locale.current();
    return lines.map((line) => ({
      label: line.label === undefined ? fallback : discountLabelIn(line.label, locale),
      value: `−${formatCents(line.cents)}`,
    }));
  });

  /**
   * « −10 % sur 12,40 € TTC éligibles » et les articles hors remise — `null`
   * quand la remise couvrait toute la commande : la ligne n'a alors rien à
   * dire que le total ne dise. Le tiroir ne liste pas les lignes ; la marque
   * du panier y devient donc la liste des articles non concernés.
   */
  protected readonly pickupDiscount = computed(() => {
    const discount = this.order().pickupDiscount;
    if (discount === undefined || this.unpriced()) {
      return null;
    }
    const t = this.t();
    const price = formatCents(discount.eligibleCents);
    const base = discount.eligiblePretax
      ? fill(t.shop.priceHt, { price })
      : fill(t.shop.priceTtc, { price });
    const value =
      discount.adjustment === null
        ? formatCents(discount.discountCents)
        : discountLabel(discount.adjustment);
    return {
      value: fill(t.orders.detailPickupDiscountValue, { value, base }),
      excluded: discount.excludedNames.join(', '),
    };
  });

  /**
   * « Remboursée » ou « Remboursée en partie (12,50 €) » — `null` sans
   * remboursement : la ligne n'existe que si elle a quelque chose à dire.
   */
  protected readonly refundLabel = computed(() => {
    const copy = this.t().orders;
    const refund = this.order().refund;
    if (refund.kind === 'none' || this.unpriced()) {
      return null;
    }
    return refund.kind === 'full'
      ? copy.refundedFull
      : copy.refundedPartial.replace('{amount}', formatCents(refund.refundedCents));
  });

  /**
   * Où tombe une commande au compte : sur la facture habituelle, sur la sienne,
   * ou sur celle de la commande qu'elle complète.
   */
  private readonly accountNote = computed(() => {
    const copy = this.t().orders;
    const { reference, separateInvoice } = this.order();
    if (separateInvoice === undefined) {
      return copy.payAccountNote;
    }
    return separateInvoice.orderNumber === reference
      ? copy.payAccountSeparateNote
      : fill(copy.payAccountSeparateWithNote, { number: separateInvoice.orderNumber });
  });

  protected readonly paymentNote = computed(() => {
    const copy = this.t().orders;
    const notes: Record<OrderPayment, string> = {
      account: this.accountNote(),
      card: copy.payCardNote,
      due: copy.payDueNote,
      refused: copy.payRefusedNote,
      shop_till: copy.payShopTillNote,
      shop_till_prepaid: copy.payShopTillPrepaidNote,
      third_party_app: copy.payThirdPartyAppNote,
      billed_outside: copy.payBilledOutsideNote,
      offline: copy.payOfflineNote,
      in_house: copy.payInHouseNote,
    };
    return notes[this.order().payment];
  });

  /**
   * Le libellé de la note — il RÉPOND au geste, et différemment.
   *
   * Au-dessus de 4 on remercie ; en dessous on annonce qu'on regarde. Jamais une
   * pop-up : la note se donne là où la commande vit.
   */
  protected readonly rateLabel = computed(() => {
    const copy = this.t().orders;
    const value = this.rate();
    if (value === 0) {
      return copy.rateIdle;
    }
    return value >= 4 ? copy.rateHigh : copy.rateLow;
  });

  protected starLabel(value: number): string {
    return this.t().orders.rateStar.replace('{n}', String(value));
  }
}
