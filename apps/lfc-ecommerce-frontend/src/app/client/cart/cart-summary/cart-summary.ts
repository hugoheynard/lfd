import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
} from '@angular/core';
import {
  FoldCalloutComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectItem,
} from 'fold-ng';

import { formatCents, formatRate } from '../../format-money';
import { adjustmentValue, labelIn, quoteDiscountRows } from '../quote-discount-rows';
import { CartGift } from '../cart-gift.service';
import { CartGiftLine } from '../cart-gift-line/cart-gift-line';
import { CartProductLine } from '../cart-product-line/cart-product-line';
import { ShopOptionGroups } from '../../shop/shop-option-groups.store';
import { StaffCartSuggestion } from '../staff-cart-suggestion.service';
import { StaffSuggestionCard } from '../../suggestions/staff-suggestion-card/staff-suggestion-card';
import { ClientSeparateInvoice } from '../separate-invoice.service';
import { ClientCart } from '../client-cart.service';
import { shownCartTotalCents } from '../shown-cart-total';
import { ServicePoints } from '../../shop/pickup-points.store';
import { ClientAudience } from '../../client-audience.service';
import { ClientLocale } from '../../client-locale.service';
import { ClientWorkspace } from '../../client-workspace.service';
import { ClientCompany } from '../../client-company.service';
import { payerIsInHouse, settlesOnAccount } from '../../../account/settles-on-account';
import { OrderContextStore } from '../../order-context.store';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { VoucherChoice } from '../voucher-choice.service';
import { SHOP_TIME_ZONE } from '../../shop-time-zone';
import { withoutGifts } from '../../shop/gift-lines';
import { ShopPriceBasis } from '../../shop/shop-price-basis.service';

/**
 * Le décompte du panier : les lignes, la relance, la remise, la TVA, le total.
 *
 * Un seul composant pour les deux plis — la colonne de droite du bureau et
 * l'écran de panier du téléphone montrent la MÊME chose, et la montrer deux fois
 * serait deux occasions de diverger.
 *
 * Trois règles y sont visibles, et elles viennent du handoff :
 *
 * - la remise porte le complément du lieu (« au Labo »), jamais son nom brut ;
 * - une ligne de TVA n'existe que si son taux est au panier — et il en faut
 *   une PAR TAUX : c'est ce qu'une facture porte, un total ne suffit pas ;
 * - il n'y a PAS de ligne « retrait · offert » — le retrait est toujours
 *   gratuit, la ligne ne dirait rien. Les frais n'apparaissent qu'en coursier.
 */
@Component({
  selector: 'app-cart-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CartGiftLine,
    CartProductLine,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    StaffSuggestionCard,
  ],
  templateUrl: './cart-summary.html',
  styleUrl: './cart-summary.scss',
})
export class CartSummary implements OnInit {
  /** Le décompte seul, sans les lignes : la confirmation n'a plus à les lister. */
  readonly linesShown = input(true);

  protected readonly t = inject(ClientCopyService).t;
  protected readonly cart = inject(ClientCart);
  /** La ligne offerte, lue sur le devis : sous les articles, jamais parmi eux. */
  protected readonly gift = inject(CartGift);
  /** Les options que chaque ligne peut porter, à la clientèle résolue par le serveur. */
  protected readonly optionGroups = inject(ShopOptionGroups);
  /**
   * La suggestion du staff (RS2), puis la calculée « souvent pris avec »
   * (R2), montrées par la carte partagée avec la fiche ; sans règle
   * applicable ni paire assez partagée, RIEN — la relance codée en dur
   * (`CartUpsell`) est retirée le 2026-10-18 (Hugo).
   */
  protected readonly staffPick = inject(StaffCartSuggestion);
  private readonly destroyRef = inject(DestroyRef);
  private readonly order = inject(OrderContextStore);
  private readonly points = inject(ServicePoints);
  private readonly audience = inject(ClientAudience);
  private readonly locale = inject(ClientLocale);
  private readonly workspace = inject(ClientWorkspace);
  protected readonly voucher = inject(VoucherChoice);
  /** L'assiette des lignes (TTC ou HT) : l'assiette éligible se dit dans la même. */
  private readonly basis = inject(ShopPriceBasis);

  /**
   * **Un pro au compte ne lit que le HT** (F5, plan
   * `bons-et-facture-concordants`, Q2 tranchée oui en l'absence d'Hugo le
   * 2026-10-09). La TVA se calcule une fois sur la facture du mois ; un TTC
   * par panier la contredirait de quelques centimes. Avant la passation, le
   * régime de la commande n'existe pas encore : c'est la condition de la
   * société (`settlesOnAccount`, le seul calcul du front, celui même qui
   * ouvre « Ajouter au compte » dans le dialogue du panier) qui décide. Le
   * règlement par carte, toujours ouvert, montre son TTC à l'écran de
   * règlement.
   */
  private readonly firm = inject(ClientCompany);
  /** Le total attend le devis en vol — l'état est celui de `ShopQuote`, lu tel quel. */
  protected readonly totalPending = computed(() => this.cart.pricing() === 'loading');

  protected readonly onAccount = computed(() => settlesOnAccount(this.firm.company()));

  private readonly separateInvoice = inject(ClientSeparateInvoice);
  /** Où sont la TVA et le TTC : la mention suit la case « facturer à part ». */
  protected readonly pretaxNote = computed(() => {
    const c = this.t().cart;
    return this.separateInvoice.chosen() ? c.pretaxNoteSeparate : c.pretaxNote;
  });

  /**
   * Un de nos restaurants : **aucun montant** au panier (Hugo, 2026-11-27) —
   * ni prix de ligne, ni décompte, ni total. Les articles et leurs quantités
   * restent ; la phrase « commande interne » prend la place des montants.
   */
  protected readonly inHouse = computed(() => payerIsInHouse(this.firm.company()));

  protected readonly totalLabel = computed(() => {
    const c = this.t().cart;
    return this.onAccount() ? c.totalPretax : c.total;
  });

  protected readonly totals = this.cart.totals;

  /**
   * Le refus du devis, montré À LA PLACE des montants : un total chiffré pour
   * une livraison refusée annoncerait ce qu'on ne paiera jamais. Les lignes
   * restent — c'est un échec partiel, le panier est toujours là.
   */
  protected readonly refusal = this.cart.refusal;

  /**
   * Les lignes telles quelles : `CartProductLine` formate les siennes.
   *
   * Ce décompte préformatait chaque ligne en chaînes, et la mention `HT` se
   * posait donc ici, loin de l'endroit qui l'affiche. Un parent qui préformate
   * est un parent qui peut l'oublier, sans que rien ne le lui dise.
   */
  protected readonly lines = this.cart.lines;

  /**
   * Le total de chaque ligne, par SKU, **tel que le serveur l'a arrondi**.
   *
   * Une table plutôt qu'un calcul dans la ligne : c'est un montant, et deux
   * arrondis pour un même nombre finissent par différer d'un centime devant le
   * client. Vide tant que le décompte n'est pas revenu — la ligne montre alors
   * un tiret, pas un nombre inventé.
   */
  protected readonly lineTotals = computed(
    () =>
      new Map(
        // Sans la ligne offerte : du même article, elle écraserait le payé à 0 €.
        withoutGifts(this.totals().lines).map((line) => [
          line.sku,
          { ht: line.lineTotalCents, ttc: line.lineTotalTtcCents },
        ]),
      ),
  );

  /**
   * Les DEUX assiettes, passées telles quelles : c'est la ligne qui choisit.
   *
   * Un décompte qui trancherait ici pourrait passer un hors taxe à une ligne qui
   * écrit « TTC », et rien ne le lui dirait — exactement ce que le préformatage
   * des chaînes coûtait avant lui.
   */
  protected totalOf(sku: string): { readonly ht: number; readonly ttc: number } | null {
    return this.lineTotals().get(sku) ?? null;
  }

  /**
   * La remise, telle qu'elle se lit : « Remise retrait au Labo −10 % ».
   *
   * 🔴 **Le taux vient du SERVEUR**, plus du choix de service. Le front portait
   * un pourcentage tiré d'une maquette : il ne savait pas dire une remise en
   * MONTANT, et l'aurait affichée « −0 % » pendant que la commande la déduisait.
   * L'ajustement arrive désormais avec le décompte ; le lieu reste au choix,
   * puisque c'est de la présentation.
   */
  protected readonly discountLabel = computed(() => {
    const choice = this.order.choice();
    const adjustment = this.totals().discountAdjustment;
    if (choice === null || adjustment === null || this.totals().discountCents === 0) {
      return null;
    }
    // Les deux formes se lisent différemment — « −10 % » et « −2,00 € » — et
    // c'est pour ça que le libellé porte la VALEUR mise en forme plutôt qu'un
    // nombre suivi d'un pourcent en dur dans la copie.
    const value = adjustmentValue(adjustment);
    const base = this.eligibleBase();
    return base === null
      ? fill(this.t().cart.discount, { at: choice.at, value })
      : fill(this.t().cart.discountOnBase, { at: choice.at, value, base });
  });

  /**
   * Les lignes de remise du décompte : LA ligne d'hier, ou une par remise
   * quand des promotions cumulables en font naître plusieurs (lot M7).
   */
  protected readonly discountRows = computed(() => {
    const at = this.order.choice()?.at;
    if (at === undefined) {
      return [];
    }
    return quoteDiscountRows(
      this.totals(),
      this.discountLabel(),
      (value) => fill(this.t().cart.discount, { at, value }),
      this.locale.current(),
    );
  });

  /**
   * « 12,40 € TTC » — l'assiette de la remise quand une ligne en est exclue,
   * `null` sinon (le devis n'envoie `pickupDiscountBase` qu'alors).
   *
   * Dans l'assiette des LIGNES (`ShopPriceBasis`), mention comprise : c'est en
   * additionnant les lignes sans `*` qu'un client la vérifie. Le TTC manquant
   * (jamais au devis, cf. le contrat) retombe sur le HT, et le dit.
   */
  private readonly eligibleBase = computed(() => {
    const base = this.totals().pickupDiscountBase;
    if (base === undefined) {
      return null;
    }
    const shop = this.t().shop;
    return this.basis.showsTtc() && base.eligibleTtcCents !== null
      ? fill(shop.priceTtc, { price: formatCents(base.eligibleTtcCents) })
      : fill(shop.priceHt, { price: formatCents(base.eligibleHtCents) });
  });

  /**
   * Les SKU que la remise de retrait ne couvre pas — vide sans exclusion, et
   * vide quand la ligne de remise ne s'affiche pas : une marque sans la remise
   * qu'elle qualifie ne renverrait à rien.
   */
  protected readonly excludedSkus = computed<ReadonlySet<string>>(() =>
    this.discountRows().length === 0
      ? new Set()
      : new Set(this.totals().pickupDiscountBase?.excludedSkus ?? []),
  );

  /** Le renvoi de la marque, seulement si une ligne montrée la porte. */
  protected readonly excludedNoteShown = computed(
    () =>
      this.linesShown() && this.lines().some((line) => this.excludedSkus().has(line.product.sku)),
  );

  /**
   * « Coursier (Val d'Isère centre) » : le port nomme la zone qu'il paie
   * (Hugo, 2026-10-27), lue par le même préfixe que le serveur. Sans zone
   * connue, le mot seul.
   */
  protected readonly feeLabel = computed(() => {
    const fee = this.totals().deliveryFeeCents;
    if (fee === 0) {
      return null;
    }
    const choice = this.order.choice();
    const zone = choice?.mode === 'delivery' ? this.points.zoneFor(choice.codePostal) : null;
    const word = this.t().cart.fee;
    return zone === null ? word : `${word} (${zone.label})`;
  });

  /**
   * La livraison est-elle PROPOSÉE à la clientèle de l'écran ? (Hugo,
   * 2026-11-05) : ni « Coursier offert » ni « Plus que… » à qui le coursier
   * est fermé. Le réglage non lu vaut ouvert — l'existant, et le serveur
   * refuse de toute façon une livraison fermée.
   */
  private readonly deliveryOffered = computed(() => {
    const availability = this.points.deliveryAvailability();
    return this.audience.shown() === 'b2b' ? availability.openToB2b : availability.openToB2c;
  });

  /**
   * La livraison offerte, telle que le devis la juge (plan
   * `frais-et-livraison-offerte.md`) : « Coursier offert », SANS montant
   * (Hugo, 2026-11-05). Le frais vaut alors zéro, et {@link feeLabel} se tait.
   */
  protected readonly courierOffered = computed(
    () => this.deliveryOffered() && this.totals().freeDelivery?.status === 'offered',
  );

  /**
   * Le mot de la livraison offerte : le libellé de la promotion qui l'offre,
   * dans la langue de l'écran (« Livraison offerte — client fidèle »), ou
   * « Coursier offert » quand c'est le franco de la route
   * (`frais-et-livraison-offerte.md`). Le serveur ne sert le libellé qu'à
   * l'appelant que la promotion admet.
   */
  protected readonly courierOfferedLabel = computed(() => {
    const free = this.totals().freeDelivery;
    return free?.status === 'offered' && free.label !== undefined
      ? labelIn(free.label, this.locale.current())
      : this.t().cart.courierOffered;
  });

  /**
   * Ce qu'il manque pour la livraison offerte, tel que le serveur le sert —
   * aucun calcul ici. Au pro, le HT (`remainingCents`) ; au particulier, le
   * TTC « environ » (`remainingTtcCents`, Hugo, 2026-11-05), et rien s'il
   * n'est pas servi.
   */
  protected readonly freeDeliveryShort = computed(() => {
    const free = this.totals().freeDelivery;
    if (free?.status !== 'short' || !this.deliveryOffered()) {
      return null;
    }
    const cart = this.t().cart;
    if (this.audience.shown() === 'b2b') {
      return fill(cart.freeDeliveryShort, { amount: formatCents(free.remainingCents) });
    }
    return free.remainingTtcCents === undefined
      ? null
      : fill(cart.freeDeliveryShortTtc, { amount: formatCents(free.remainingTtcCents) });
  });

  /** Le total montré : HT au compte (total moins TVA du devis), TTC sinon. */
  protected readonly shownTotalCents = computed(() =>
    shownCartTotalCents(this.totals(), this.onAccount()),
  );

  protected readonly vatLines = computed(() => {
    const c = this.t().cart;
    if (this.onAccount()) {
      return [];
    }
    return this.totals().vat.map((share) => ({
      label: fill(c.vat, { rate: formatRate(share.rate) }),
      amount: formatCents(share.amountCents),
    }));
  });

  /**
   * « Vous gagnerez N points », seulement si le serveur en annonce plus de
   * zéro : programme fermé, espace société ou visiteur, la ligne n'existe pas
   * — rien ne dit « bientôt » (plan des points, E1.3).
   */
  protected readonly pointsLabel = computed(() => {
    const points = this.cart.loyaltyPointsToEarn();
    // Double verrou : le serveur rend `null` en société, et l'écran ne parle
    // de fidélité qu'en espace personnel, quoi qu'un devis plus ancien porte.
    if (points === null || points <= 0 || !this.workspace.isPersonal()) {
      return null;
    }
    return fill(this.t().cart.pointsToEarn, {
      n: new Intl.NumberFormat(this.locale.current()).format(points),
    });
  });

  /**
   * Les bons proposables, un par option : « 5,00 € HT — jusqu'au 27 sept.
   * 2027 ». Vide hors espace personnel, programme fermé, ou sans bon
   * disponible — et alors le choix n'existe pas (plan des points, E2.2).
   */
  protected readonly voucherOptions = computed<readonly FoldSelectItem<string>[]>(() => {
    const c = this.t().cart;
    const dates = new Intl.DateTimeFormat(this.locale.current(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: SHOP_TIME_ZONE,
    });
    return this.voucher.available().map((voucher) => ({
      value: voucher.id,
      label: fill(c.voucherOption, {
        value: formatCents(voucher.valueCents),
        date: dates.format(new Date(voucher.expiresAt)),
      }),
    }));
  });

  /**
   * La ligne du bon : la part **HT** imputée, dans la partie hors taxe avec la
   * remise — c'est ce qui fait retomber les lignes sur le total. La baisse de
   * TTC rendue par le serveur passe en mention (plan des points, E2.2 corrigé
   * le 2026-09-27 : la ligne en TTC faisait compter deux fois l'écart de TVA).
   * Rien tant que le devis avec bon n'est pas revenu, rien en société.
   */
  protected readonly voucherLine = computed(() => {
    const imputed = this.totals().voucherDiscountCents;
    if (this.voucher.effective() === null || !this.workspace.isPersonal() || imputed <= 0) {
      return null;
    }
    const effect = this.cart.voucherTotalEffectCents();
    const c = this.t().cart;
    return {
      amount: fill(c.voucherHt, { value: formatCents(imputed) }),
      effect: effect > 0 ? fill(c.voucherEffect, { value: formatCents(effect) }) : null,
    };
  });

  /**
   * Le reliquat d'un bon plus gros que le panier, **compté par le serveur**
   * (`voucherRemainderCents`, plan L6). Il le rend en bon une fois la commande réglée.
   */
  protected readonly voucherRemainder = computed(() => {
    const rest = this.cart.voucherRemainderCents();
    if (this.voucherLine() === null || rest === null) {
      return null;
    }
    return fill(this.t().cart.voucherRemainder, { value: formatCents(rest) });
  });

  /** Le panier montré avec ses lignes est un panier ouvert : la suggestion s'y demande. */
  ngOnInit(): void {
    if (this.linesShown()) {
      this.staffPick.open();
      this.destroyRef.onDestroy(() => this.staffPick.close());
      // Les options ne se lisent qu'au panier ouvert : c'est là qu'on les choisit.
      void this.optionGroups.hydrate();
    }
  }

  /** Les totaux arrivent en centimes ; le gabarit ne connaît que des libellés. */
  protected money(cents: number): string {
    return formatCents(cents);
  }
}
