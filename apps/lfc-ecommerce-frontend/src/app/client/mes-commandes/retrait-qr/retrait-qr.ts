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
import { RouterLink } from '@angular/router';
import type { CustomerOrderView, OrderSaleUnit } from '@lfd/contracts';
import { isSettled } from '@lfd/contracts/shop-values';
import { FoldButtonComponent, FoldDisclosureComponent, FoldLoadingStateComponent } from 'fold-ng';
import { QrCode } from '@lfd/b2b-ui/order';

import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { ClientOrderHistory } from '../client-order-history.service';
import { handoverUrlOf, shareOrderQr } from './qr-share';
import { orderGiftsOf, withoutGifts } from '../../shop/gift-lines';
import { quantityLabel } from '../../shop/sale-unit';

/** Une ligne du contenu, payée ou offerte. */
interface ContentLine {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: OrderSaleUnit;
  readonly gift: boolean;
}

/** Ce que le client vient chercher : ses articles, puis son cadeau. */
function contentLinesOf(order: CustomerOrderView | null): readonly ContentLine[] {
  if (order === null) {
    return [];
  }
  return [
    ...withoutGifts(order.lines).map(({ sku, productName, quantity, saleUnit }) => ({
      sku,
      productName,
      quantity,
      saleUnit,
      gift: false,
    })),
    ...orderGiftsOf(order).map(({ sku, productName, quantity }) => ({
      sku,
      productName,
      quantity,
      saleUnit: 'piece' as const,
      gift: true,
    })),
  ];
}

/** L'écran ne peut être que dans un de ces états, et il n'en montre qu'un. */
type Phase = 'loading' | 'ready' | 'none';

/**
 * **Le QR de retrait**, côté client.
 *
 * 🔴 Le jeton existait, descendait jusqu'au navigateur (`CustomerOrderView.handoverToken`)
 * et **aucun écran ne l'affichait** : la confirmation promettait « le QR de
 * retrait est dedans » derrière un bouton qui répondait « cet écran arrive au
 * prochain lot ». Le staff, lui, avait déjà sa route de scan (`/retrait/:token`)
 * et sa règle de remise. Il manquait cette page-ci, et elle seule.
 *
 * ## Le code encode une URL de l'app ADMIN
 *
 * C'est le staff qui scanne, avec l'appareil photo natif de son téléphone : le
 * code doit donc **ouvrir quelque chose chez lui**. Le client ne fait que
 * présenter son écran. Un code qui n'encoderait que le jeton obligerait le staff
 * à ouvrir une application avant de scanner — au comptoir, ce geste de plus est
 * celui qu'on ne fait pas.
 *
 * ## Trois raisons de n'avoir aucun code, et la même conduite
 *
 * Une commande en **coursier** n'a pas de jeton (il n'y a pas de comptoir), une
 * commande **déjà remise** non plus, et une **origine admin non configurée**
 * fabriquerait un code qui ouvre le vide devant quelqu'un qui attend son sac.
 * Dans les trois cas l'écran le dit, plutôt que d'afficher un carré inutile.
 *
 * ## Elle se relit, elle ne se retient pas
 *
 * La commande est **relue au serveur** par son identifiant, pas reprise du
 * décompte local : ce QR se rouvre le lendemain matin, depuis « Mes commandes »
 * ou depuis un signet, et il doit valoir à ce moment-là.
 */
@Component({
  selector: 'app-retrait-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    QrCode,
    RouterLink,
    FoldButtonComponent,
    FoldDisclosureComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './retrait-qr.html',
  styleUrl: './retrait-qr.scss',
})
export class RetraitQr {
  private readonly history = inject(ClientOrderHistory);

  protected readonly t = inject(ClientCopyService).t;

  /** L'identifiant lu du segment de route (l'app ne lie pas les inputs de route). */
  /** La commande dont on montre le code. */
  readonly orderRef = input.required<string>();

  protected readonly phase = signal<Phase>('loading');
  private readonly order = signal<CustomerOrderView | null>(null);

  protected readonly reference = computed(() => this.order()?.orderNumber ?? '');

  /** L'identifiant serveur, pour le lien « Régler ». */
  protected readonly orderId = computed(() => this.order()?.id ?? '');

  /**
   * **À régler** : une carte en attente ou refusée, sur une commande encore
   * vivante. Le serveur ne sert alors aucun jeton (`exposedHandoverToken`) ;
   * l'écran dit pourquoi et mène au règlement de la même commande, au lieu
   * de laisser croire à une commande trop ancienne pour avoir un code
   * (plan `documentation/commandes/reglement/commande-carte-reglee.md`, §2.1).
   */
  protected readonly due = computed(() => {
    const order = this.order();
    return (
      order !== null &&
      order.status !== 'cancelled' &&
      order.paymentStatus !== 'refunded' &&
      !isSettled(order.paymentStatus)
    );
  });

  /**
   * L'URL que le code encode, ou `null` — et `null` n'est pas un échec, c'est
   * une commande qui ne se remet pas au comptoir.
   */
  protected readonly handoverUrl = computed(() => handoverUrlOf(this.order()));

  /**
   * Ce qu'on dit quand il n'y a pas de code : la raison, pas un écran vide.
   *
   * 🔴 **Une livraison a un code depuis le 2026-09-07**, et cet écran disait le
   * contraire : « il n'y a pas de code à présenter ». C'était vrai tant que le
   * jeton n'était émis qu'en retrait ; ça ne l'est plus. Le destinataire montre
   * le même code, et c'est le coursier qui scanne.
   *
   * Reste le cas d'une commande **antérieure** à ce changement : elle n'a pas de
   * jeton et n'en aura jamais — en fabriquer un rétroactivement inventerait un
   * secret que personne n'a reçu. `unavailable` le dit sans mentir sur la cause.
   */
  protected readonly noCodeReason = computed(() => {
    if (this.order() === null) {
      return this.t().qr.unknown;
    }
    return this.due() ? this.t().qr.due : this.t().qr.unavailable;
  });

  protected readonly whenLabel = computed(() => {
    const day = this.order()?.requestedDeliveryDate ?? null;
    return day === null ? '' : fill(this.t().qr.when, { day });
  });

  /** Ce que la commande contient, pour « Voir le contenu de ma commande ». */
  protected readonly lines = computed(() =>
    contentLinesOf(this.order()).map((line) => ({
      ...line,
      // Le même article peut être payé ET offert : sa référence ne suffit pas.
      key: line.gift ? `${line.sku}:gift` : line.sku,
      // « 3 × », ou « 500 g » au poids (P4 de `vente-au-poids.md`).
      shownQuantity:
        line.saleUnit === 'weight'
          ? quantityLabel(line.quantity, 'weight')
          : `${String(line.quantity)} ×`,
    })),
  );

  /** Envoie l'image du code — voir {@link shareQr}. */
  protected send(): void {
    void shareOrderQr(this.order(), (ref) => fill(this.t().qr.shareTitle, { ref }));
  }

  constructor() {
    effect(() => {
      const id = this.orderRef();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    this.phase.set('loading');
    const order = await this.history.byId(id);
    this.order.set(order);
    this.phase.set(order === null ? 'none' : 'ready');
  }
}
