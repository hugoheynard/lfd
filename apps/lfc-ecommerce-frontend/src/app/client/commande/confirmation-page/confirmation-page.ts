import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { RetraitOpener } from '../../mes-commandes/retrait-opener.service';
import { FoldIconComponent } from 'fold-ng';

import { AuthFacade } from '../../../auth/auth.facade';
import { storedGuestIdentity } from '../../cart/guest-identity-form/guest-identity-form';
import { formatCents, formatRate } from '../../../client/format-money';
import { adjustmentValue, quoteDiscountRows } from '../../cart/quote-discount-rows';
import { ClientLocale } from '../../../client/client-locale.service';
import { ClientChrome } from '../../../client/client-chrome.service';
import { ClientOrders } from '../../../client/client-orders.service';
import { ClientCopyService, fill } from '../../../client/copy/client-copy.service';

/** Où mène la création de compte d'un visiteur : son espace, ses commandes. */
const AFTER_SIGN_UP = '/mes-commandes';
/**
 * La commande passée.
 *
 * 🔴 **Elle annonçait cinq choses que le système ne faisait pas** : « c'est
 * réglé » sans qu'aucun paiement n'ait lieu, un reçu par e-mail qui n'existe
 * pas, une facture qui n'existe pas, un QR derrière un bouton mort, et une
 * modification jusqu'à 22 h qu'aucune route ne sait faire.
 *
 * Il en reste **zéro**. Le règlement est une étape réelle et l'écran en dit
 * l'état exact ; le QR a son écran ; le reçu et la facture ont cédé la place à
 * ce qui est vrai — la commande est gardée, et voilà où ; les deux boutons de
 * modification sont partis avec la phrase qui promettait un remboursement.
 *
 * Un écran de confirmation est le seul que **tout le monde** lit. Une phrase
 * fausse y coûte un appel au service client ; cinq en coûtaient cinq.
 */
@Component({
  selector: 'app-confirmation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldIconComponent],
  templateUrl: './confirmation-page.html',
  styleUrl: './confirmation-page.scss',
})
export class ConfirmationPage {
  private readonly chrome = inject(ClientChrome);
  private readonly router = inject(Router);
  private readonly qr = inject(RetraitOpener);
  private readonly orders = inject(ClientOrders);
  /** Reconnu ou non : c'est ce qui décide si le QR est atteignable ici. */
  private readonly auth = inject(AuthFacade);
  private readonly locale = inject(ClientLocale);

  protected readonly t = inject(ClientCopyService).t;
  protected readonly order = this.orders.latest;

  /**
   * Le titre dépend de ce que la commande DOIT encore.
   *
   * 🔴 Il annonçait « c'est réglé » dans tous les cas, y compris pour une
   * commande qui venait de partir en `pending` derrière une intention Stripe que
   * personne n'avait présentée. Trois états, trois phrases : ce qui est payé le
   * dit, ce qui reste dû le dit aussi, et ce qui part au compte ne réclame rien.
   */
  private readonly title = computed(() => {
    const done = this.t().done;
    if (this.inHouse()) {
      return done.titleInHouse;
    }
    switch (this.order()?.settlement) {
      case 'paid':
        return done.title;
      case 'due':
        return done.titleDue;
      default:
        return done.titleAccount;
    }
  });

  /** Le titre tient sur deux lignes dans le dictionnaire : elles sont voulues. */
  protected readonly titleLines = computed(() => this.title().split('\n'));

  /** Le libellé de la ligne de total — il nomme l'état, il ne l'invente pas. */
  protected readonly totalLabel = computed(() => {
    const done = this.t().done;
    if (this.inHouse()) {
      return done.inHouse;
    }
    switch (this.order()?.settlement) {
      case 'paid':
        return done.paidOnline;
      case 'due':
        return done.toSettle;
      default:
        return done.onAccount;
    }
  });

  /** Une commande encore due porte un chemin de retour vers le règlement. */
  protected readonly settlementDue = computed(() => this.order()?.settlement === 'due');

  /**
   * 🔴 **Le code existe pour les DEUX acheminements depuis le 2026-09-07.**
   *
   * Ce calcul disait « le comptoir n'existe qu'en retrait : c'est lui qui ouvre
   * le droit au code ». C'était vrai tant que le jeton n'était émis qu'en
   * retrait ; une livraison n'avait alors aucun chemin vers `fulfilled` et
   * restait « en cours » pour toujours. Le destinataire montre désormais le même
   * code, et c'est le coursier qui le scanne.
   *
   * 🔴 **Mais il faut un COMPTE pour le rouvrir ici** (Hugo, 2026-09-17).
   *
   * L'écran du QR relit la commande au serveur, derrière le mur du demandeur
   * (`GET /orders/:id`). Un visiteur sans compte n'y arrive jamais : il lisait
   * « Cette commande est introuvable » — une phrase juste, sous un bouton qui
   * n'aurait pas dû exister.
   *
   * Pour lui, **le courriel est le seul porteur du code**, et il suffit : il
   * part à la passation, il contient le QR, et il ne demande aucune connexion.
   * Le bouton disparaît donc plutôt que de promettre une porte fermée.
   */
  protected readonly hasCode = computed(() => this.order() !== null && this.auth.isAuthenticated());

  /**
   * **Un visiteur ne retrouve rien dans « Mes commandes »** (Hugo,
   * 2026-10-11) : il n'a pas d'espace. On lui dit où est son QR — le courriel —
   * et on l'invite à créer un compte, plutôt que de lui indiquer une porte
   * qu'il ne peut pas ouvrir.
   */
  protected readonly isGuest = computed(() => !this.auth.isAuthenticated());

  /**
   * L'invitation au FUTUR (plan bienvenue, lot D) : créer son compte avec
   * cette adresse reprend cette commande, et le bonus de bienvenue s'il est
   * allumé. Quatre cas — bonus et points, points seuls, bonus seul, aucun —
   * selon ce que le serveur a chiffré.
   *
   * Les points ne sont crédités qu'à une commande retirée ET payée : si elle
   * reste à régler, la phrase le dit, pour rester vraie.
   */
  protected readonly joinLine = computed(() => {
    const done = this.t().done;
    const order = this.order();
    const points = order?.loyaltyPointsWithAccount ?? 0;
    const bonus = order?.welcomeBonusPoints ?? 0;
    const format = new Intl.NumberFormat(this.locale.current());
    const values = {
      points: format.format(points),
      bonus: format.format(bonus),
      when: this.settlementDue() ? done.joinOnceSettledAndHandedOver : done.joinOnceHandedOver,
    };
    if (points > 0) {
      return fill(bonus > 0 ? done.joinBonusAndPoints : done.joinPointsOnly, values);
    }
    return bonus > 0 ? fill(done.joinBonusOnly, values) : done.joinLine;
  });

  /**
   * Créer son compte reprend la fiche invité : prénom, adresse et téléphone
   * sont déjà connus, et la connexion par code ne demande que l'adresse.
   */
  protected createAccount(): void {
    const identity = storedGuestIdentity();
    if (identity === null) {
      this.auth.continueWithEmailCode(AFTER_SIGN_UP);
      return;
    }
    this.auth.continueWithEmailCode(AFTER_SIGN_UP, identity.email, identity);
  }

  /**
   * Le bon de commande d'un organisme public, tel qu'il est parti :
   * « engagement n° … · service … », `null` pour toute autre commande.
   */
  protected readonly commitmentLabel = computed(() => {
    const commitment = this.order()?.budgetCommitment;
    if (commitment === undefined) {
      return null;
    }
    const done = this.t().done;
    const parts = [
      commitment.number === ''
        ? null
        : fill(done.recapCommitmentNumber, { number: commitment.number }),
      commitment.serviceCode === ''
        ? null
        : fill(done.recapCommitmentService, { code: commitment.serviceCode }),
    ].filter((part): part is string => part !== null);
    return parts.length === 0 ? null : parts.join(' · ');
  });

  protected readonly piecesLabel = computed(() =>
    fill(this.t().done.recapPieces, { count: String(this.order()?.pieces ?? 0) }),
  );

  /**
   * La remise **figée avec la commande**, telle que le serveur l'avait dite.
   *
   * Elle se lisait sur le choix de service, qui portait un pourcentage de
   * maquette ; elle vient désormais du décompte gelé — donc du même ajustement
   * que la facture, et sous la forme qu'il avait, taux ou montant.
   */
  protected readonly discountLabel = computed(() => {
    const order = this.order();
    const adjustment = order?.totals.discountAdjustment ?? null;
    if (!order || adjustment === null || order.totals.discountCents === 0) {
      return null;
    }
    return fill(this.t().cart.discount, {
      at: order.service.at,
      value: adjustmentValue(adjustment),
    });
  });

  /**
   * Les lignes de remise du décompte gelé : LA ligne d'hier, ou une par
   * remise quand des promotions cumulables en ont fait naître plusieurs (M7).
   */
  protected readonly discountRows = computed(() => {
    const order = this.order();
    if (!order) {
      return [];
    }
    return quoteDiscountRows(
      order.totals,
      this.discountLabel(),
      (value) => fill(this.t().cart.discount, { at: order.service.at, value }),
      this.locale.current(),
    );
  });

  /**
   * **Au compte, le HT seul** (F5, plan `bons-et-facture-concordants`) : la
   * TVA se calcule une fois sur la facture du mois, et un TTC par commande la
   * contredirait de quelques centimes. Ni ligne de TVA ni total TTC alors.
   */
  protected readonly onAccount = computed(() => this.order()?.onAccount === true);

  /** La mention sous le HT : sa propre facture seulement si le serveur l'a écrit. */
  protected readonly pretaxNote = computed(() => {
    const c = this.t().cart;
    return this.order()?.separateInvoice === true ? c.pretaxNoteSeparate : c.pretaxNote;
  });

  /** Une commande interne d'un de nos restaurants : aucun montant à régler. */
  protected readonly inHouse = computed(() => this.order()?.inHouse === true);

  /** Le total montré : HT au compte (`pretaxCents`, lu sur le devis), TTC sinon. */
  protected readonly shownTotalCents = computed(() => {
    const totals = this.order()?.totals;
    if (totals === undefined || this.inHouse()) {
      return 0;
    }
    if (!this.onAccount()) {
      return totals.totalCents;
    }
    return totals.pretaxCents;
  });

  protected readonly vatLines = computed(() => {
    const c = this.t().cart;
    if (this.onAccount() || this.inHouse()) {
      return [];
    }
    return (this.order()?.totals.vat ?? []).map((share) => ({
      label: fill(c.vat, { rate: formatRate(share.rate) }),
      amount: formatCents(share.amountCents),
    }));
  });

  constructor() {
    this.chrome.kicker.set(this.t().chrome.kickerDone);
    this.chrome.back.set(null);
    effect(() => {
      // Rien à confirmer : personne n'est passé par le paiement. On renvoie au
      // rayon plutôt que d'afficher une commande vide.
      //
      // ⚠️ Au RAYON pour de bon depuis le 2026-09-21 : ce commentaire disait
      // déjà « le rayon » et l'adresse menait à l'écran du mode de service.
      if (this.orders.latest() === null) {
        void this.router.navigate(['/boutique']);
      }
    });
  }

  /** Les totaux figés arrivent en centimes ; le gabarit ne voit que des libellés. */
  protected money(cents: number): string {
    return formatCents(cents);
  }

  /** Le code de remise, pour les deux acheminements — cf. {@link hasCode}. */
  protected showQr(): void {
    const order = this.order();
    if (order !== null) {
      this.qr.show(order.id);
    }
  }

  /** Retour à l'étape de règlement, pour la commande qu'on est en train de lire. */
  protected settle(): void {
    const order = this.order();
    if (order !== null) {
      void this.router.navigate(['/reglement', order.id]);
    }
  }

  protected backToShop(): void {
    void this.router.navigate(['/boutique']);
  }
}
