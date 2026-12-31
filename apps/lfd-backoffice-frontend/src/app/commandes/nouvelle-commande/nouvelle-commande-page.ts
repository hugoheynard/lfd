import { HttpErrorResponse } from '@angular/common/http';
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
import type { AdminOrderEstimatePayload, AdminPlacedOrderResponse } from '@lfd/contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { serverMessageOf } from '../../production/server-message';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import {
  CommercialOrderEntrySource,
  CounterOrderEntrySource,
  type OrderEntrySource,
} from '../order-entry-sources';
import { AdminOrdersService } from '../orders.service';
import { plannedDayLabel } from '../planned-column-words';
import { CartDrawer } from './cart-drawer';
import { CART_DRAWER_MEDIA } from './cart-drawer-media';
import { CartStore } from './cart.store';
import { optionGroupsIndexOf } from './customer-shelf-prices';
import { DraftNotice } from './draft-notice/draft-notice';
import { buyerOf, composedDraftOf, type OrderDraft, placePayloadOf } from './draft-payload';
import { DraftStore } from './draft.store';
import { estimateChangeMessage } from './estimate-changes';
import { EstimateDesk } from './estimate-desk';
import { isGraceRefusal } from './grace-refusal';
import { entryKindOf } from './immediate-pickup';
import { LateOrder } from './late-order/late-order';
import { backLinkOf, orderEntryOriginOf, type OrderEntryOrigin } from './order-entry-origin';
import type { OrderEntryCustomer } from './order-entry-customer';
import { pointOf } from './order-entry-return';
import { OrderEntryShell } from './order-entry-shell/order-entry-shell';
import { estimateKeyOf, type EstimateRequest, isBlockingRefusal } from './order-estimate';
import { OrderPlacing } from './order-placing';
import { PanierCommande } from './panier-commande/panier-commande';
import { PanierPanel } from './panier-panel/panier-panel';
import { ProDrafting } from './pro/pro-drafting';
import { ProOrderFollowUp } from './pro/pro-order-follow-up';
import { placedOnlyPayloadOf } from './pro/pro-place-payload';
import { ProReadings } from './pro/pro-readings';
import { ShelfSale } from './pro/shelf-sale';
import { ShelfSaleNotices } from './shelf-sale-notices/shelf-sale-notices';

/** Où en est le chargement de l'écran. */
type LoadState = 'loading' | 'ready' | 'error';

/** La saisie composée, et le corps que l'estimation en lit. */
interface ProOrder {
  readonly draft: OrderDraft;
  readonly body: AdminOrderEstimatePayload;
}

/**
 * **Saisir une commande pour un client** — l'écran du commercial au téléphone.
 *
 * Deux colonnes, et leur ordre est la thèse : à gauche ce qu'on peut ajouter
 * (le catalogue, ses commandes, ses habitudes), à droite le panier. On lit de
 * gauche à droite comme se déroule l'appel — « la même que mardi », « ajoute-moi
 * deux baguettes », « c'est tout ».
 *
 * L'historique a eu sa propre colonne ; elle occupait un tiers de la largeur en
 * permanence pour servir une source sur trois. Elle est devenue le volet gauche
 * de l'onglet qui la concerne.
 *
 * **Une page pleine et non un panneau**, comme le dossier de rendez-vous : on y
 * travaille dix minutes avec le client en ligne, elle a une adresse, elle
 * survit à un rafraîchissement, et elle a besoin de toute la largeur. Un tiroir
 * obligerait à choisir entre le catalogue et le panier.
 *
 * La société vient de la route : l'écran ne demande jamais « pour qui ? » — on y
 * arrive depuis la fiche du client, qui est le seul endroit d'où la question a
 * déjà une réponse.
 *
 * La page assemble : `ProReadings` lit, `ShelfSale` tient la vente sur stock,
 * `ProDrafting` le brouillon, `OrderPlacing` l'envoi, `ProOrderFollowUp` ce qui le suit.
 */
@Component({
  selector: 'app-nouvelle-commande-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DraftNotice,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    LateOrder,
    OrderEntryShell,
    PanierCommande,
    ShelfSaleNotices,
  ],
  templateUrl: './nouvelle-commande-page.html',
  styleUrl: './nouvelle-commande-page.scss',
})
export class NouvelleCommandePage {
  readonly id = input.required<string>();

  private readonly orders = inject(AdminOrdersService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);

  /** Où « Terminer » et le lien retour ramènent (`order-entry-return.ts`). */
  readonly retour = input<string>();

  /**
   * D'où l'on saisit : le comptoir **quand il a passé son point** et que la
   * personne en a le droit, le commercial sinon — une seule adresse, et c'est
   * le point qui dit le client en face (décidé par Hugo le 2026-11-21,
   * `plan-une-seule-saisie.md`). Au comptoir : au compte (E4), retrait
   * immédiat, et aucun lien ne sort de `/comptoir`.
   */
  protected readonly origin = computed<OrderEntryOrigin>(() =>
    orderEntryOriginOf(this.point(), this.permissions.can('b2b_counter:read')),
  );

  /**
   * D'où vient le client : la fiche si la personne peut la lire, le détail du
   * comptoir sinon — selon ses droits, pas selon l'adresse.
   */
  protected readonly customerSource: OrderEntrySource = this.permissions.can('b2b_companies:read')
    ? inject(CommercialOrderEntrySource)
    : inject(CounterOrderEntrySource);

  /**
   * Le point du « Retrait immédiat » (lot L6) : celui que le comptoir a mis
   * dans l'adresse en ouvrant la saisie (`order-entry-return.ts`). Proposé
   * seulement au comptoir ET avec le droit de remettre ; ouverte depuis la
   * liste, la saisie n'a pas de point, et pas de raccourci.
   */
  readonly point = input<string>();
  protected readonly counterPlaceId = computed(() =>
    this.origin() === 'counter' && this.permissions.can('handover_counter:write')
      ? pointOf(this.point())
      : null,
  );

  /** La nature que la saisie applique — chaque raccourci à sa porte (`entryKindOf`). */
  protected readonly entryKind = computed(() =>
    entryKindOf(this.draft.entry(), this.counterPlaceId() !== null),
  );

  protected readonly readings = new ProReadings(this.customerSource);
  /** Une instance par page : deux onglets sur deux clients ne partagent pas un panier. */
  protected readonly cart = new CartStore();
  /** Les décisions qui ne sont pas des articles. */
  protected readonly draft = new DraftStore();
  protected readonly shelf = new ShelfSale({
    entryKind: this.entryKind,
    counterPlaceId: this.counterPlaceId,
    catalogue: this.readings.catalogue,
    draft: this.draft,
    cart: this.cart,
  });
  private readonly followUp = new ProOrderFollowUp();
  private readonly drawer = new CartDrawer(PanierPanel);

  /** Le retour de l'en-tête — le dossier du compte, ou le sélecteur du comptoir. */
  protected readonly back = computed(() => backLinkOf(this.origin(), this.retour()));

  /**
   * Écran étroit : le panier passe en tiroir, derrière la barre du bas. Lu en TypeScript :
   * c'est ce qui décide si la colonne est **rendue**, pas seulement si on la voit.
   */
  protected readonly narrow = narrowViewport(CART_DRAWER_MEDIA);
  /** Le téléphone : un titre d'une ligne et le brouillon en icône. */
  protected readonly phone = narrowViewport();

  protected readonly state = signal<LoadState>('loading');
  /** Le refus du serveur à l'ouverture, quand il en a dit un. */
  protected readonly loadError = signal<string | null>(null);
  /** La journée dont l'heure limite est passée, mais rattrapable par une dérogation. */
  protected readonly lateDay = signal<string | null>(null);
  /** Le jour de la commande planifiée que la saisie reprend, `null` pour une saisie ordinaire. */
  protected readonly plannedColumnDay = computed(() => {
    const ref = this.draft.plannedColumn();
    return ref === null || ref.day === '' ? null : plannedDayLabel(ref.day);
  });

  /**
   * Le « Lien de règlement » est-il proposé ? Pas au comptoir (E4, Hugo,
   * 2026-11-03) : règlement au compte seulement, et le serveur le refuse.
   */
  protected readonly linkOffered = computed(
    () =>
      this.origin() !== 'counter' &&
      !this.readings.payerIsPublic() &&
      !this.readings.payerIsInHouse(),
  );

  /**
   * **La commande qu'on passerait**, quand la saisie est assez complète pour
   * se composer — la même définition que la validation (`composedDraftOf`).
   */
  private readonly composedDraft = computed(() =>
    composedDraftOf({
      buyerUserId: buyerOf(this.draft.buyerUserId(), this.readings.buyers()),
      fulfillment: this.draft.fulfillment(),
      requestedDate: this.draft.requestedDate(),
      note: this.draft.note(),
      settlement: this.draft.settlement(),
      offerNature: this.draft.offerNature(),
      offerNote: this.draft.offerNote(),
      offerNotifiesCustomer: this.draft.offerNotifiesCustomer(),
      entry: this.entryKind(),
      empty: this.cart.isEmpty(),
    }),
  );

  /** Le corps à estimer — celui même de la passation — et sa clé ; `null` avant. */
  private readonly request = computed<EstimateRequest<ProOrder> | null>(() => {
    const draft = this.composedDraft();
    if (draft === null) {
      return null;
    }
    const body = placePayloadOf(this.id(), draft, this.cart.toPayloadLines(), this.origin());
    return { key: estimateKeyOf(body), payload: { draft, body } };
  });

  /**
   * L'estimation du serveur : elle seule donne le prix de ce client. Son total est celui qui
   * part comme total vu, et rien ne se valide tant qu'elle ne répond pas à la saisie.
   */
  protected readonly estimates = new EstimateDesk(this.request, ({ body }: ProOrder) =>
    this.orders.estimate(body),
  );
  protected readonly estimate = computed(() => this.estimates.view());
  protected readonly estimateReady = computed(() => this.estimates.ready());

  protected readonly drafting = new ProDrafting({
    cart: this.cart,
    draft: this.draft,
    readings: this.readings,
    entryKind: this.entryKind,
    request: this.request,
    estimates: this.estimates,
  });

  /** L'envoi, et ses refus. */
  protected readonly placing = new OrderPlacing<ProOrder, AdminPlacedOrderResponse>({
    request: this.request,
    estimates: this.estimates,
    send: ({ body }, expectedTotalCents, key) =>
      this.orders.place(
        { ...body, expectedTotalCents, ...placedOnlyPayloadOf(this.draft, this.placedOnlyTerms()) },
        key,
      ),
    changeText: estimateChangeMessage,
    askLimitReason: () => {
      this.draft.itemLimitOverriding.set(true);
      this.draft.itemLimitReasonAsked.set(true);
      if (this.narrow()) {
        void this.openPanier();
      }
    },
    // L'heure limite est passée pendant la saisie, encore rattrapable : la dérogation.
    takesOver: (error) => {
      if (!isGraceRefusal(error)) {
        return false;
      }
      this.lateDay.set(this.draft.requestedDate());
      return true;
    },
    deliveryClosed: () => void this.readings.rereadDelivery(),
  });

  constructor() {
    effect(() => {
      const companyId = this.id();
      untracked(() => void this.load(companyId));
    });
    this.shelf.follow();
  }

  protected async load(companyId: string): Promise<void> {
    this.state.set('loading');
    this.loadError.set(null);
    try {
      const [company, saved] = await Promise.all([
        this.readings.read(companyId),
        this.drafting.keeper.open(companyId),
      ]);
      if (company === null) {
        this.state.set('error');
        return;
      }
      this.cart.offerOptions(optionGroupsIndexOf(this.readings.shelfPrices()));
      const onAccountOnly =
        company.payerIsPublic || company.payerIsInHouse || this.origin() === 'counter';
      // Pré-rempli par le payeur ; un brouillon repris garde le sien.
      this.draft.chooseSettlement(company.settlesOnAccount || onAccountOnly ? 'account' : 'link');
      if (saved !== null) {
        this.drafting.restore(saved);
      }
      this.readTerms(companyId, company);
      this.state.set('ready');
    } catch (error) {
      this.loadError.set(error instanceof HttpErrorResponse ? serverMessageOf(error) : null);
      this.state.set('error');
    }
  }

  /** Ce que la société exige ou permet, lu à part : un échec n'empêche pas la saisie. */
  private readTerms(companyId: string, company: OrderEntryCustomer): void {
    void this.readings.readExternalOrderNumber(companyId);
    // Un brouillon repris ne rouvre pas le lien à qui ne peut régler qu'au compte.
    if (company.payerIsPublic || company.payerIsInHouse) {
      this.draft.settlement.set('account');
    }
    if (company.payerIsPublic) {
      void this.readings.readCommitment(companyId).then((requirements) => {
        if (requirements !== null && this.draft.commitmentServiceCode() === '') {
          this.draft.commitmentServiceCode.set(requirements.defaultServiceCode);
        }
      });
    }
  }

  private placedOnlyTerms() {
    return {
      payerIsPublic: this.readings.payerIsPublic(),
      payerIsInHouse: this.readings.payerIsInHouse(),
      commitmentRequirements: this.readings.commitmentRequirements(),
      externalOrderNumberAccepted: this.readings.externalOrderNumberAccepted(),
    };
  }

  /** Ouvre le panier en tiroir, puis passe la commande s'il le demande. */
  protected async openPanier(): Promise<void> {
    const { readings, shelf, drafting } = this;
    const asked = await this.drawer.asksToPlace({
      cart: this.cart,
      draft: this.draft,
      companyName: readings.companyName(),
      buyers: readings.buyers(),
      pickups: readings.pickups(),
      addresses: readings.addresses(),
      zones: readings.zones(),
      deliveryAvailability: readings.deliveryAvailability(),
      audience: readings.audience(),
      preferredPickupId: readings.preferredPickupId(),
      settlesOnAccount: readings.settlesOnAccount(),
      canKeepAddress: this.customerSource.keepsAddresses,
      counterPlaceId: this.counterPlaceId(),
      shelfIssue: shelf.issue,
      shelfUnread: shelf.unread,
      retryShelf: () => shelf.retry(),
      retryEstimate: () => void this.estimates.refresh(),
      shelfSourceLabel: shelf.sourceLabel,
      estimate: this.estimate,
      estimateReady: this.estimateReady,
      linkOffered: this.linkOffered(),
      payerIsPublic: readings.payerIsPublic(),
      payerIsInHouse: readings.payerIsInHouse(),
      commitmentRequirements: readings.commitmentRequirements,
      commitmentRequirementsFailed: readings.commitmentRequirementsFailed,
      externalOrderNumberAccepted: readings.externalOrderNumberAccepted,
      savingDraft: drafting.keeper.saving,
      saveDraft: () => void drafting.save(this.id()),
    });
    if (asked) {
      await this.onPlace();
      this.drawer.showOutcome();
    }
  }

  protected async onSelectOrder(orderId: string): Promise<void> {
    try {
      await this.readings.openOrder(orderId);
    } catch {
      this.notify.error(null, "Cette commande n'a pas pu être relue.");
    }
  }

  /** La dérogation est accordée : le total se remontre, et le commercial valide. */
  protected async onWaived(): Promise<void> {
    this.lateDay.set(null);
    await this.estimates.refresh();
    this.notify.success('Dérogation accordée. Vérifiez le total, puis validez la commande.');
  }

  /** Valider : la commande part au total que l'estimation a montré. */
  protected async onPlace(): Promise<void> {
    const refusal = this.estimate()?.refusal ?? null;
    if (this.estimateReady() && this.estimate()?.amounts === null) {
      // Sans total, rien à envoyer ; l'heure limite rattrapable a sa sortie.
      if (refusal !== null && !isBlockingRefusal(refusal)) {
        this.lateDay.set(this.draft.requestedDate());
      }
      return;
    }
    const done = await this.placing.place();
    if (done === null) {
      return;
    }
    this.lateDay.set(null);
    this.drafting.keeper.placed(this.id());
    this.drafting.clearEntry();
    await this.followUp.run(done.placed, done.payload.draft, {
      companyId: this.id(),
      // Sans la fiche, le dossier du compte serait refusé : retour au choix du compte.
      toPicker: this.origin() === 'counter' || !this.permissions.can('b2b_companies:read'),
      retour: this.retour(),
      keepsAddresses: this.customerSource.keepsAddresses,
    });
  }
}
