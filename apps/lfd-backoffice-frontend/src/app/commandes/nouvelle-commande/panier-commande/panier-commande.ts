import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  BudgetCommitmentRequirementsView,
  CustomerAudience,
  DeliveryAddressView,
  DeliveryAvailabilityView,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import type { CartStore } from '../cart.store';
import type { OrderDraft } from '../order-composition';
import type { DraftStore } from '../draft.store';
import { LimitOverride } from '../limit-override/limit-override';
import { MontantsPanier } from '../montants-panier/montants-panier';
import type { OrderEntryBuyer } from '../order-entry-customer';
import type { PanierView } from '../panier-blockers';
import { PanierLines } from '../panier-lines/panier-lines';
import { PanierValidation } from '../panier-validation/panier-validation';
import { PanierSettings } from './panier-settings/panier-settings';
import { PanierEntry } from './state/panier-entry';
import { PanierEstimate } from './state/panier-estimate';
import type { PanierInputs } from './state/panier-inputs';
import { panierIssuesOf } from './state/panier-issues';
import { PanierSettlementRules } from './state/panier-settlement-rules';

export type { OrderDraft } from '../order-composition';
export type { PanierBlocker, PanierView } from '../panier-blockers';

/** Le tiroir d'un téléphone : une colonne, donc la bascule. */
const SPLIT_MIN_MEDIA = '(max-width: 767px)';

/** Ce que l'écran ne calcule PAS, dit près du titre ; en une ligne au téléphone. */
const TOTALS_LATER =
  'Prix du catalogue en attendant ceux de ce client : ils s’affichent, avec les remises, la livraison et le total, dès que le retrait ou la livraison est choisi.';
const TOTALS_LATER_SHORT = 'Prix du catalogue jusqu’au choix du retrait.';

/**
 * La colonne de droite : **le panier et ce qui l'accompagne**.
 *
 * Elle porte les quatre décisions qui ne sont pas des articles — pour qui,
 * comment et quand acheminer, et comment ça se règle — puis rend un brouillon
 * complet. La page y ajoute les lignes : le panier sait ce qu'il contient, la
 * colonne sait ce qu'on en fait.
 *
 * **La commande appartient au compte, pas à une personne.** L'interlocuteur choisi
 * ici est celui à qui elle est portée — celui qu'on rappelle si une caisse manque,
 * et le seul à qui un lien de règlement puisse être adressé. Il ne la verra pas
 * pour autant dans son « Mes commandes », qui ne liste que les commandes
 * personnelles ; l'écran l'annonçait, et faisait promettre au commercial un écran
 * qui n'affiche rien.
 *
 * **Aucun montant n'est calculé ici.** Tant que la saisie ne compose pas une
 * commande, la colonne montre le sous-total HT du devis ; dès qu'elle en compose
 * une, elle montre l'estimation du serveur (lot P2) — remises, frais, supplément,
 * TVA et TTC tels que la passation les écrirait. Les recopier ici donnerait deux
 * règles d'arrondi, donc un écart d'un centime devant le client.
 */
@Component({
  selector: 'app-panier-commande',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    LimitOverride,
    MontantsPanier,
    PanierLines,
    PanierSettings,
    PanierValidation,
  ],
  templateUrl: './panier-commande.html',
  styleUrl: './panier-commande.scss',
})
export class PanierCommande implements PanierInputs {
  readonly cart = input.required<CartStore>();
  /** Le brouillon : les décisions qui ne sont pas des articles. */
  readonly draft = input.required<DraftStore>();
  /** Le nom du compte — la commande est la sienne, et la colonne le redit. */
  readonly companyName = input.required<string>();
  /** Les personnes du compte à qui la commande peut être portée. */
  readonly buyers = input.required<readonly OrderEntryBuyer[]>();
  readonly pickups = input.required<readonly PickupAddressView[]>();
  readonly addresses = input.required<readonly DeliveryAddressView[]>();
  readonly zones = input.required<readonly DeliveryZoneView[]>();
  /** Le réglage de livraison et la clientèle de la société — relayés à l'acheminement. */
  readonly deliveryAvailability = input.required<DeliveryAvailabilityView>();
  readonly audience = input.required<CustomerAudience>();
  /** Le point préféré du client — relayé à l'acheminement (présélection). */
  readonly preferredPickupId = input<string | null>(null);
  /**
   * La société règle-t-elle au compte ? Faux ⇒ seul le lien est proposé. Le
   * serveur refuse de toute façon, mais un bouton qui échoue toujours est un
   * bouton qu'on n'aurait pas dû montrer.
   */
  readonly settlesOnAccount = input.required<boolean>();
  readonly submitting = input(false);
  /**
   * La case « enregistrer au carnet » est-elle proposée ? Vrai par défaut ;
   * faux au comptoir, qui n'a pas `b2b_companies:write`.
   */
  readonly canKeepAddress = input(true);
  /**
   * Porte-t-il son propre titre ? Faux dans le panneau mobile, dont l'en-tête
   * dit déjà « Panier » : deux titres l'un sous l'autre (Hugo, 2026-11-03).
   */
  readonly headed = input(true);
  /**
   * L'estimation du serveur (lot P2) — `null` tant que la saisie ne compose
   * pas une commande, ou que la réponse n'est pas revenue. Rien n'est calculé
   * ici : la colonne affiche ce que le serveur rend.
   */
  readonly estimate = input<AdminOrderEstimateView | null>(null);
  /**
   * L'estimation répond-elle à la saisie courante ? (plan total vu, T3) —
   * faux pendant qu'elle est en vol ou absente : la validation attend, parce
   * que c'est son total qui part comme total vu.
   */
  readonly estimateReady = input(false);
  /**
   * Le « Lien de règlement » est-il proposé ? Faux au comptoir (E4, Hugo,
   * 2026-11-03) : règlement au compte seulement.
   */
  readonly linkOffered = input(true);
  /**
   * Le payeur est un organisme public (plan clients publics, B5) : il règle au
   * compte, facture déposée sur Chorus Pro. Ni choix du règlement, ni lien.
   */
  readonly payerIsPublic = input(false);
  /**
   * Le payeur est un de nos restaurants : sa commande est interne, sans
   * facturation. Ni choix du règlement, ni lien — le serveur pose le régime.
   */
  readonly payerIsInHouse = input(false);
  /** Ce que le payeur public exige de son engagement — `null` tant que non lu. */
  readonly commitmentRequirements = input<BudgetCommitmentRequirementsView | null>(null);
  /** La lecture des exigences a échoué : les champs restent, l'échec est dit. */
  readonly commitmentRequirementsFailed = input(false);
  /**
   * La société donne une référence de commande (`reference-de-commande-du-client.md`, § 2) :
   * le champ paraît, facultatif. Faux tant que le réglage n'est pas lu.
   */
  readonly externalOrderNumberAccepted = input(false);

  /** Le point du comptoir quand le « Retrait immédiat » est proposé — relayé à l'acheminement. */
  readonly counterPlaceId = input<string | null>(null);
  /**
   * Ce que la vitrine ne couvre pas — `null` quand tout tient. Ne compte que
   * pour une prise sur la vitrine.
   */
  readonly shelfIssue = input<string | null>(null);
  /** Le stock de la vitrine n'a pas pu être lu : dit, sans retenir la validation. */
  readonly shelfUnread = input(false);
  /** « Relire le stock » et « Recalculer » — c'est la page qui relit. */
  readonly retryShelf = output();
  readonly retryEstimate = output();
  /**
   * Le nom du point de départ des tournées, relayé à l'acheminement : la
   * livraison sur stock prend sa vitrine. `null` = non lu, dit sans nom.
   */
  readonly shelfSourceLabel = input<string | null>(null);

  readonly place = output<OrderDraft>();

  /**
   * Proposer « Enregistrer le brouillon » sous la validation : en tiroir
   * (tablette, téléphone), où l'en-tête de la page qui le porte est caché.
   */
  readonly offersDraft = input(false);
  readonly savingDraft = input(false);
  /** Mettre la saisie de côté — c'est la page qui enregistre. */
  readonly saveDraft = output();

  private readonly permissions = inject(PermissionsStore);

  /** Ses entrées, telles que ses parties les lisent. */
  protected readonly self: PanierInputs = this;
  private readonly mayOffer = computed(() => this.permissions.can('b2b_offer_order:write'));
  protected readonly entry = new PanierEntry(this, this.mayOffer);
  protected readonly rules = new PanierSettlementRules(this, this.mayOffer);
  protected readonly estimated = new PanierEstimate(this, this.entry);
  protected readonly blockers = computed(() =>
    panierIssuesOf(this, this.entry, this.rules, this.estimated),
  );

  /** La validation demande une confirmation explicite. */
  protected readonly confirming = signal(false);

  /**
   * Les deux vues du panier (Hugo, 2026-11-03). Pas de bascule automatique au premier
   * ajout : retirer les réglages de sous les yeux du commercial serait la surprise.
   */
  protected readonly viewTabs: FoldTabItem<PanierView>[] = [
    { key: 'settings', label: 'Paramétrer la commande', icon: 'sliders' },
    { key: 'lines', label: 'Voir le panier', icon: 'list' },
  ];
  readonly view = signal<PanierView>('settings');
  private readonly injector = inject(Injector);
  private readonly settings = viewChild(PanierSettings);

  /** Sous cette largeur, le tiroir est trop étroit pour deux colonnes. */
  protected readonly handheld = narrowViewport(SPLIT_MIN_MEDIA);

  /**
   * Réglages et lignes côte à côte, sans bascule : dans le tiroir (sans en-tête) d'un
   * écran de tablette (Hugo, 2026-11-21). Ailleurs, la bascule.
   */
  protected readonly split = computed(() => !this.headed() && !this.handheld());

  /** Pourquoi le prix attend — `null` dès que l'estimation est là. */
  protected readonly later = computed(() => {
    if (this.estimated.amounts() !== null) {
      return null;
    }
    return this.handheld() ? TOTALS_LATER_SHORT : TOTALS_LATER;
  });

  constructor() {
    // Un refus « motif manquant » ramène au champ, qui vit dans la vue des lignes.
    effect(() => {
      const draft = this.draft();
      if (draft.itemLimitReasonAsked()) {
        untracked(() => {
          this.view.set('lines');
          draft.itemLimitReasonAsked.set(false);
        });
      }
    });
  }

  /** « Changer la date », depuis le refus « trop tard » : les réglages, curseur sur le jour. */
  protected changeDate(): void {
    this.view.set('settings');
    // Les réglages n'existent qu'une fois leur vue rendue.
    afterNextRender(() => this.settings()?.focusDate(), { injector: this.injector });
  }

  protected submit(): void {
    const draft = this.entry.composed();
    if (
      draft !== null &&
      this.blockers().length === 0 &&
      !this.submitting() &&
      this.estimateReady()
    ) {
      this.place.emit(draft);
    }
  }
}
