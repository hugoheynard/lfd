import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MercurialesAcceptingPromotionView } from '@lfd/contracts';
import type {
  PromotionDecimalsView,
  PromotionAudienceTargetView,
  PromotionScopeTargetValue,
  PromotionView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldAsideLayoutComponent,
  FoldBackLinkComponent,
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldMultiselectComponent,
  FoldPageLayoutComponent,
  FoldTextareaComponent,
  FoldViewToggleComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CatalogueService } from '../../b2b/catalogue/catalogue.service';
import { NotifyService } from '../../notify.service';
import { parisToday } from '../../shared/paris-today';
import {
  catalogueChoicesOf,
  choiceNames,
  scopeArticlesOf,
  withRuleTargets,
  type CatalogueChoices,
  type ScopeArticle,
} from '../catalogue-choices';
import { PromotionAudienceTree } from '../promotion-audience-tree/promotion-audience-tree';
import { PromotionBriefPanel } from '../promotion-brief-panel/promotion-brief-panel';
import { PromotionLabelFieldset } from '../promotion-label-fieldset/promotion-label-fieldset';
import { PromotionHoursFieldset } from '../promotion-hours-fieldset/promotion-hours-fieldset';
import { PromotionDecimalsCallout } from '../promotion-decimals-callout/promotion-decimals-callout';
import { PromotionTileTextFieldset } from '../promotion-tile-text-fieldset/promotion-tile-text-fieldset';
import { tileTextPreview } from '../promotion-tile-text';
import {
  decimalOf,
  draftOf,
  draftProblem,
  duplicateDraft,
  effectsFor,
  emptyDraft,
  targetsFor,
  switchType,
  termsOf,
  type DraftFulfillmentKind,
  type DraftReach,
  type DraftSetAside,
  type PromotionDraft,
  type PromotionScopeRuleDraft,
} from '../promotion-draft';
import { STATE_LABEL, STATE_VARIANT, originPhrase } from '../promotion-format';
import { draftBrief, namesCompanies } from '../promotion-brief';
import { PromotionsService } from '../promotions.service';
import {
  EFFECT_LABEL,
  FULFILLMENT_OPTIONS,
  PICKUP_REACH_OPTIONS,
  DELIVERY_REACH_OPTIONS,
  SCOPE_OPTIONS,
  TARGET_LABEL,
} from '../promotion-words';
import {
  coveredCount,
  exceptionTarget,
  lineChoiceIds,
  scopeLayout,
  withApartTargets,
  withFamilyExceptions,
  withFamilyLine,
  withoutFamilyLine,
  withoutRule,
  withScopeModeLines,
} from '../scope-lines';
import { GestureIntents } from '../../shared/gesture-intents';

/** Le sujet de l'intention : la pose de la promotion de cette page. */
const POSE_INTENT = 'pose-promotion';

type LoadState = 'loading' | 'error' | 'ready';

/** « 3 déclinaisons concernées », « 1 produit concerné ». */
function countOf(count: number, unit: string, adjective: string): string {
  const plural = count > 1 ? 's' : '';
  const feminine = unit === 'déclinaison' ? 'e' : '';
  return `${count} ${unit}${plural} ${adjective}${feminine}${plural}`;
}

const NO_CHOICES: CatalogueChoices = { category: [], product: [], variant: [] };

/**
 * **La page d'une promotion — fiche ET formulaire** (décision de Hugo du
 * 2026-10-31 : un seul layout, pas de mode lecture et de mode édition).
 *
 * Le genre de remise se choisit d'abord (décision de Hugo du 2026-10-31) :
 * baisser le prix des articles, ou remise sur le panier. Les cartes qui
 * suivent ne montrent que ce qui a du sens pour ce genre — quoi, pour qui,
 * comment le client la reçoit, sur quoi, quand — puis son état, ses gestes.
 * La promotion en bref, à côté des cartes, suit la saisie.
 *
 * Sans `id`, elle pose ; avec, elle révise (le motif part au journal). Sans
 * `b2b_pricing:write`, avant la bascule de la source, ou une fois archivée,
 * les mêmes champs sont désactivés et rien ne s'enregistre. `pickupId`
 * pré-remplit « Remise sur le panier · retrait à ce point », depuis la fiche
 * d'un site.
 *
 * Elle ne juge que la forme (`draftProblem`) ; tout refus métier vient du
 * serveur, nommé, et reste affiché sans rien perdre de la saisie.
 */
/** L'avertissement des décimales attend cette pause dans la frappe avant de relire. */
export const DECIMALS_DEBOUNCE_MS = 400;

@Component({
  selector: 'app-promotion-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldAsideLayoutComponent,
    FoldBackLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    PromotionDecimalsCallout,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldMultiselectComponent,
    FoldPageLayoutComponent,
    FoldTextareaComponent,
    FoldViewToggleComponent,
    PromotionAudienceTree,
    PromotionBriefPanel,
    PromotionHoursFieldset,
    PromotionLabelFieldset,
    PromotionTileTextFieldset,
    RouterLink,
  ],
  templateUrl: './promotion-page.html',
  styleUrl: './promotion-page.scss',
})
export class PromotionPage {
  private readonly api = inject(PromotionsService);
  private readonly catalogueService = inject(CatalogueService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  /**
   * L'intention de poser la promotion : une clé tirée au premier envoi, renvoyée jusqu'au
   * succès — un double clic ne pose pas deux promotions.
   */
  private readonly intents = new GestureIntents();

  /** La promotion ; absente = une pose. */
  readonly id = input<string | undefined>();
  /** Le point de retrait pré-rempli, depuis la fiche d'un site. */
  readonly pickupId = input<string | undefined>();
  /** La promotion à copier pour un autre public — une pose préremplie, sans public. */
  readonly from = input<string | undefined>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly promotion = signal<PromotionView | null>(null);
  /**
   * Les mercuriales qui l'acceptent — en lecture seule, le réglage vit sur
   * chacune. `null` sans `b2b_pricing:read`, sur une pose, ou si la lecture a
   * échoué (`acceptingMissing` le dit, la promotion reste à l'écran).
   */
  protected readonly accepting = signal<MercurialesAcceptingPromotionView | null>(null);
  protected readonly acceptingMissing = signal(false);
  /** « 1 mercuriale l'accepte », « 3 mercuriales l'acceptent ». */
  protected readonly acceptingPhrase = computed(() => {
    const count = this.accepting()?.count ?? 0;
    return count > 1
      ? `${String(count)} mercuriales l'acceptent`
      : `${String(count)} mercuriale l'accepte`;
  });
  /**
   * Les nets à plus de deux décimales des termes EN SAISIE (§ 18.7), relus
   * après chaque frappe : l'avertissement sert à choisir avant d'enregistrer.
   * `null` sans `b2b_pricing:read`, hors pourcentage, sur une saisie que le
   * serveur refuse encore, ou si la lecture a échoué — un avertissement
   * manquant ne retient pas la page.
   */
  protected readonly decimals = signal<PromotionDecimalsView | null>(null);
  /** Le numéro de la dernière lecture demandée : une réponse plus vieille est jetée. */
  private decimalsAsked = 0;
  protected readonly draft = signal<PromotionDraft>(emptyDraft(parisToday(), null));
  /** Ce que l'autre genre de remise avait en propre, pour un aller-retour sans perte. */
  private readonly setAside = signal<DraftSetAside>({});
  /** Les termes relus, pour une révision ; `null` = une pose. */
  private readonly loaded = signal<string | null>(null);
  /** La source a basculé : le serveur accepte les écritures (relu avec la fiche). */
  private readonly sourceEditable = signal(false);
  protected readonly catalogueMissing = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly reason = signal('');
  protected readonly acting = signal(false);
  private readonly catalogue = signal<CatalogueChoices>(NO_CHOICES);
  /** Les articles publiés et leur famille directe — pour ranger et compter. */
  private readonly articles = signal<readonly ScopeArticle[]>([]);
  /** Les points proposés aujourd'hui ; `null` = la liste ne se lit pas. */
  private readonly activePickups = signal<ReadonlyMap<string, string> | null>(null);
  /** Tous les sites, archivés compris — pour nommer un point archivé. */
  private readonly siteNames = signal<ReadonlyMap<string, string>>(new Map());
  private readonly zoneNames = signal<ReadonlyMap<string, string>>(new Map());
  /** Les noms connus d'un point : actif d'abord, puis la palette. */
  private readonly pickupNames = computed(
    () => new Map([...this.siteNames(), ...(this.activePickups() ?? new Map<string, string>())]),
  );

  protected readonly isNew = computed(() => this.id() === undefined);
  /** Le nom de l'original, pour une copie ; `null` sinon. */
  protected readonly copiedFrom = signal<string | null>(null);
  /** Copier ne pose rien : il ouvre une pose préremplie, sous le seul droit d'écrire. */
  protected readonly canDuplicate = computed(
    () => !this.isNew() && this.permissions.can('b2b_pricing:write'),
  );
  /** Le droit, puis le serveur, puis la promotion : une seule réponse pour toute la page. */
  protected readonly writable = computed(
    () =>
      this.permissions.can('b2b_pricing:write') &&
      (this.isNew() || (this.sourceEditable() && this.promotion()?.archived === null)),
  );
  protected readonly readOnly = computed(() => !this.writable());
  protected readonly title = computed(() =>
    this.isNew() ? 'Nouvelle promotion' : (this.promotion()?.internalName ?? 'Promotion'),
  );
  private readonly companyNames = signal<ReadonlyMap<string, string>>(new Map());
  private companyNamesAsked = false;
  /** La promotion en bref : elle suit la saisie, à côté des cartes. */
  protected readonly brief = computed(() =>
    draftBrief(
      this.draft(),
      {
        targets: this.names(),
        pickups: this.pickupNames(),
        zones: this.zoneNames(),
        companies: this.companyNames(),
      },
      this.articles(),
    ),
  );
  protected readonly problem = computed(() => draftProblem(this.draft()));
  /** Reposée à l'identique, une révision ne trace rien : rien à enregistrer. */
  private readonly unchanged = computed(
    () => this.loaded() !== null && this.loaded() === JSON.stringify(termsOf(this.draft())),
  );
  protected readonly canSave = computed(
    () => this.writable() && this.problem() === null && !this.saving() && !this.unchanged(),
  );
  protected readonly canAct = computed(() => this.writable() && !this.isNew() && !this.acting());

  protected readonly stateLabel = computed(() => {
    const promotion = this.promotion();
    return promotion === null ? null : STATE_LABEL[promotion.state];
  });
  protected readonly stateVariant = computed(() => {
    const promotion = this.promotion();
    return promotion === null ? 'neutral' : STATE_VARIANT[promotion.state];
  });
  protected readonly origin = computed(() => originPhrase(this.promotion()?.legacySource ?? null));

  protected readonly atLine = computed(() => this.draft().fulfillmentKind === 'displayed_price');
  /** Livraison offerte : ni effet à saisir, ni articles, ni cumul, ni retrait. */
  protected readonly onDeliveryFee = computed(
    () => this.draft().fulfillmentKind === 'delivery_fee',
  );
  /** Ce que la vignette dira de cette remise au panier (`promotions.md`, § 2.20). */
  protected readonly tileTextPreview = computed(() => {
    const draft = this.draft();
    return tileTextPreview(draft.tileText, {
      kind: draft.effectKind,
      value: decimalOf(draft.effectValue),
    });
  });
  /** Le cumul dit son effet au point où il joue : la ligne, ou le panier (M7). */
  protected readonly cumulativeHint = computed(() =>
    this.atLine()
      ? "Cochée, elle s'ajoute aux autres promotions cochées (−20 % puis −15 % du reste = −32 %). Décochée, elle ne s'ajoute à rien : le client paie le prix le plus bas entre elle seule et les promotions cochées réunies. Sur un prix négocié, c'est la mercuriale du client qui décide."
      : "Sa remise s'ajoute aux autres remises de panier cumulables (−10 % puis −5 % du reste), cinq au plus. Sinon, le client reçoit la plus avantageuse.",
  );
  /** Les deux genres, tous désactivés en lecture seule. */
  protected readonly typeOptions = computed(() =>
    FULFILLMENT_OPTIONS.map(({ value, label, icon }) => ({
      value,
      label,
      icon,
      disabled: this.readOnly(),
    })),
  );
  protected readonly typeHint = computed(
    () => FULFILLMENT_OPTIONS.find((option) => option.value === this.draft().fulfillmentKind)?.hint,
  );
  protected readonly effectHint = computed(() =>
    this.atLine()
      ? 'Un pourcentage, un montant retiré à chaque article, ou un prix posé.'
      : 'Un pourcentage, ou un montant retiré du panier.',
  );
  protected readonly pickupReachOptions = PICKUP_REACH_OPTIONS;
  protected readonly deliveryReachOptions = DELIVERY_REACH_OPTIONS;
  protected readonly scopeOptions = SCOPE_OPTIONS;
  protected readonly effectOptions = computed(() =>
    effectsFor(this.draft().fulfillmentKind).map((kind) => ({
      value: kind,
      label: EFFECT_LABEL[kind],
    })),
  );
  /**
   * Les points proposables : les sites actifs, plus ceux que la promotion
   * garde et qui ne le sont plus — visibles, nommés « archivé », pour qu'on
   * les retire sciemment plutôt qu'en silence.
   */
  protected readonly pickupOptions = computed(() => {
    const active = this.activePickups();
    const options = [...(active ?? [])].map(([value, label]) => ({ value, label }));
    const kept = this.draft().pickup.ids.filter((id) => !active?.has(id));
    return [
      ...options,
      ...kept.map((id) => {
        const name = this.siteNames().get(id) ?? id;
        return { value: id, label: active === null ? name : `${name} (archivé)` };
      }),
    ];
  });
  /** Les zones proposables ; une zone visée ne se supprime pas (refus serveur). */
  protected readonly zoneOptions = computed(() => {
    const known = this.zoneNames();
    const options = [...known].map(([value, label]) => ({ value, label }));
    const kept = this.draft().delivery.ids.filter((id) => !known.has(id));
    return [...options, ...kept.map((id) => ({ value: id, label: id }))];
  });
  private readonly names = computed(() => choiceNames(this.catalogue()));
  private readonly layout = computed(() => scopeLayout(this.draft(), this.articles()));
  /** Le mot de l'unité comptée : la déclinaison au prix affiché, le produit au panier. */
  private readonly unit = computed(() =>
    exceptionTarget(this.draft()) === 'variant' ? 'déclinaison' : 'produit',
  );
  /**
   * « 42 déclinaisons concernées sur 180 » — la règle du moteur, sur le
   * catalogue chargé. Sans catalogue, aucun compte : « 0 sur 0 » mentirait.
   */
  protected readonly scopeSubtitle = computed(() => {
    const rule = "Un produit ou une déclinaison réglé ici l'emporte sur sa famille.";
    const { covered, total } = coveredCount(this.draft(), this.articles());
    return total === 0
      ? rule
      : `${countOf(covered, this.unit(), 'concerné')} sur ${total}. ${rule}`;
  });
  /** Une ligne par famille réglée, avec ses « Sauf ». */
  protected readonly familyLines = computed(() => {
    const draft = this.draft();
    const only = draft.scopeMode === 'only';
    const names = this.names();
    return this.layout().lines.map((line) => {
      const ids = lineChoiceIds(draft, this.articles(), line.familyId);
      const { covered } = coveredCount(draft, this.articles(), line.familyId);
      return {
        familyId: line.familyId,
        name: names.get(line.familyId) ?? line.familyId,
        subtitle: `${only ? 'Incluse' : 'Exclue'} · ${countOf(covered, this.unit(), 'concerné')}`,
        exceptLabel: only ? 'Sauf — à retirer' : 'Sauf — à réintégrer',
        options: ids.map((id) => ({ value: id, label: names.get(id) ?? id })),
        value: line.exceptionIds,
      };
    });
  });
  /** Les familles qu'aucune règle ne règle encore. */
  protected readonly addableFamilies = computed(() => {
    const ruled = new Set(
      this.draft()
        .rules.filter((rule) => rule.target === 'category')
        .map((rule) => rule.targetId),
    );
    return this.catalogue()
      .category.flatMap((group) => group.options)
      .filter((option) => !ruled.has(option.value));
  });
  /** Les familles à contre-sens du mode : dites, gardées, retirables d'un geste. */
  protected readonly strayFamilies = computed(() =>
    this.layout().counterFamilies.map((rule) => ({
      rule,
      message: `La famille « ${this.names().get(rule.targetId) ?? rule.targetId} » est ${
        rule.eligible ? 'incluse' : 'exclue'
      }, à contre-sens du mode choisi : sa règle est gardée telle quelle.`,
    })),
  );
  /** « Articles à part » : une liste par cible du genre et par sens. */
  private readonly apartLists = computed(() => {
    const draft = this.draft();
    const apart = this.layout().apart;
    return targetsFor(draft.fulfillmentKind)
      .filter((target) => target !== 'category')
      .flatMap((target) =>
        [true, false].map((eligible) => ({
          target,
          eligible,
          label: `${TARGET_LABEL[target]} ${eligible ? 'incluses' : 'exclues'}`,
          options: this.catalogue()[target],
          value: apart
            .filter((rule) => rule.target === target && rule.eligible === eligible)
            .map((rule) => rule.targetId),
        })),
      );
  });
  /** « Seulement… » : on choisit des articles d'abord, des familles ensuite. */
  protected readonly onlySelection = computed(() => this.draft().scopeMode === 'only');
  protected readonly articleLists = computed(() =>
    this.onlySelection()
      ? this.apartLists()
          .filter((list) => list.eligible)
          .map((list) => ({ ...list, label: 'Choisir des articles' }))
      : [],
  );
  /** En « Seulement… », une exclusion à part ne se montre que si elle existe. */
  protected readonly otherLists = computed(() =>
    this.onlySelection()
      ? this.apartLists().filter((list) => !list.eligible && list.value.length > 0)
      : this.apartLists(),
  );
  protected readonly instant = (at: string): string =>
    new Date(at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });

  constructor() {
    effect(() => {
      if (namesCompanies(this.draft().audiences) && !this.companyNamesAsked) {
        this.companyNamesAsked = true;
        void this.api.companyNames().then((names) => this.companyNames.set(names));
      }
    });
    let pending: ReturnType<typeof setTimeout> | null = null;
    inject(DestroyRef).onDestroy(() => {
      if (pending !== null) clearTimeout(pending);
    });
    effect(() => {
      const draft = this.draft();
      const wanted =
        this.state() === 'ready' &&
        this.atLine() &&
        draft.effectKind === 'percent_off' &&
        this.permissions.can('b2b_pricing:read');
      if (pending !== null) clearTimeout(pending);
      pending = null;
      if (!wanted) {
        this.decimalsAsked += 1;
        this.decimals.set(null);
        return;
      }
      pending = setTimeout(() => void this.readDecimals(draft), DECIMALS_DEBOUNCE_MS);
    });
    effect(() => {
      const id = this.id();
      const pickupId = this.pickupId() ?? null;
      const from = this.from() ?? null;
      untracked(() => void this.load(id ?? null, pickupId, from));
    });
  }

  protected edit(change: Partial<PromotionDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
    this.refusal.set(null);
  }

  /** Le genre de remise ; la vue ne parle que `string`, d'où le tri. */
  protected setType(value: string): void {
    const kind = FULFILLMENT_OPTIONS.find((option) => option.value === value)?.value;
    if (kind === undefined || this.readOnly()) {
      return;
    }
    this.switchTo(kind);
  }

  private switchTo(kind: DraftFulfillmentKind): void {
    const next = switchType(this.draft(), this.setAside(), kind);
    this.draft.set(next.draft);
    this.setAside.set(next.setAside);
    this.refusal.set(null);
  }

  /** Retrait ou livraison : la case, « tous / certains », ou la sélection. */
  protected setReach(side: 'pickup' | 'delivery', change: Partial<DraftReach>): void {
    this.draft.update((draft) => ({ ...draft, [side]: { ...draft[side], ...change } }));
    this.refusal.set(null);
  }

  protected setScopeMode(mode: 'all_except' | 'only'): void {
    this.scopeEdit((draft) => withScopeModeLines(draft, mode, this.articles()));
  }

  /** Le choix « Ajouter une famille » : remis à vide dès que la ligne est posée. */
  protected readonly familyToAdd = signal<string | null>(null);

  protected addFamily(familyId: string | null): void {
    if (familyId !== null) {
      this.scopeEdit((draft) => withFamilyLine(draft, familyId));
    }
    this.familyToAdd.set(null);
  }

  protected removeFamily(familyId: string): void {
    this.scopeEdit((draft) => withoutFamilyLine(draft, familyId, this.articles()));
  }

  protected setExceptions(familyId: string, ids: readonly string[]): void {
    this.scopeEdit((draft) => withFamilyExceptions(draft, familyId, ids, this.articles()));
  }

  protected setApart(
    target: PromotionScopeTargetValue,
    eligible: boolean,
    ids: readonly string[],
  ): void {
    this.scopeEdit((draft) => withApartTargets(draft, target, eligible, ids, this.articles()));
  }

  protected removeRule(rule: PromotionScopeRuleDraft): void {
    this.scopeEdit((draft) => withoutRule(draft, rule));
  }

  /** En lecture seule, rien ne bouge — même un contrôle qui ne sait pas se désactiver. */
  private scopeEdit(change: (draft: PromotionDraft) => PromotionDraft): void {
    if (this.readOnly()) {
      return;
    }
    this.draft.update(change);
    this.refusal.set(null);
  }

  protected setAudiences(audiences: readonly PromotionAudienceTargetView[]): void {
    this.edit({ audiences });
  }

  protected async load(
    id: string | null,
    pickupId: string | null,
    from: string | null = null,
  ): Promise<void> {
    this.state.set('loading');
    try {
      const [catalogue, active, sites, zones, view, source, original, accepting] =
        await Promise.all([
          // Le catalogue n'est qu'une aide au choix : un lecteur qui ne peut pas
          // le lire voit quand même la promotion, ses cibles nommées par elle.
          this.catalogueService.published().then(
            (published) => ({
              choices: catalogueChoicesOf(published),
              articles: scopeArticlesOf(published),
            }),
            () => null,
          ),
          this.api.activePickupNames(),
          this.api.everySiteName(),
          this.api.zoneNames(),
          id === null ? Promise.resolve(null) : this.api.get(id),
          id === null ? Promise.resolve(null) : this.api.source(),
          id === null && from !== null ? this.api.get(from) : Promise.resolve(null),
          this.readAccepting(id),
        ]);
      this.catalogueMissing.set(catalogue === null);
      const rules = (view ?? original)?.scope.rules ?? [];
      this.catalogue.set(withRuleTargets(catalogue?.choices ?? NO_CHOICES, rules));
      this.articles.set(catalogue?.articles ?? []);
      this.activePickups.set(active);
      this.siteNames.set(sites);
      this.zoneNames.set(zones);
      this.promotion.set(view);
      this.accepting.set(accepting === 'failed' ? null : accepting);
      this.acceptingMissing.set(accepting === 'failed');
      this.sourceEditable.set(source?.editable ?? false);
      this.copiedFrom.set(original?.internalName ?? null);
      const draft =
        view !== null
          ? draftOf(view)
          : original !== null
            ? duplicateDraft(original)
            : emptyDraft(parisToday(), pickupId);
      this.draft.set(draft);
      this.setAside.set({});
      this.loaded.set(view === null ? null : JSON.stringify(termsOf(draft)));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Une panne de cette lecture ne retient pas la page : elle se dit à sa place. */
  private readAccepting(
    id: string | null,
  ): Promise<MercurialesAcceptingPromotionView | null | 'failed'> {
    if (id === null || !this.permissions.can('b2b_pricing:read')) {
      return Promise.resolve(null);
    }
    return this.api.acceptingMercuriales(id).catch(() => 'failed' as const);
  }

  /** Relit l'avertissement des décimales pour ce brouillon ; la réponse périmée est jetée. */
  private async readDecimals(draft: PromotionDraft): Promise<void> {
    const asked = ++this.decimalsAsked;
    let decimals: PromotionDecimalsView | null = null;
    try {
      decimals = await this.api.decimals(termsOf(draft));
    } catch {
      // Saisie encore incomplète (400) ou panne : se taire, pas inventer.
    }
    if (asked === this.decimalsAsked) {
      this.decimals.set(decimals);
    }
  }

  protected reload(): void {
    void this.load(this.id() ?? null, this.pickupId() ?? null, this.from() ?? null);
  }

  protected async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    const terms = termsOf(this.draft());
    try {
      const existing = this.id();
      if (existing === undefined) {
        const id = await this.api.pose(terms, this.intents.keyFor(POSE_INTENT));
        this.intents.done(POSE_INTENT);
        this.notify.success('Promotion posée.');
        await this.router.navigate(['/promotions-ciblees', id]);
      } else {
        await this.api.revise(existing, terms, terms.reason);
        this.notify.success('Promotion modifiée.');
        await this.load(existing, null);
      }
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "La promotion n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected async pause(): Promise<void> {
    await this.act('Promotion mise en pause.', (view) => this.api.pause(view, this.reasonOrNull()));
  }

  protected async resume(): Promise<void> {
    await this.act('Promotion reprise.', (view) => this.api.resume(view, this.reasonOrNull()));
  }

  /** Archiver est terminal : le motif est exigé, et l'agrégat le refuse vide. */
  protected async archive(): Promise<void> {
    await this.act('Promotion archivée.', (view) => this.api.archive(view, this.reason().trim()));
  }

  private reasonOrNull(): string | null {
    const reason = this.reason().trim();
    return reason === '' ? null : reason;
  }

  private async act(done: string, gesture: (view: PromotionView) => Promise<void>): Promise<void> {
    const view = this.promotion();
    if (view === null || !this.canAct()) {
      return;
    }
    this.acting.set(true);
    this.refusal.set(null);
    try {
      await gesture(view);
      this.notify.success(done);
      this.reason.set('');
      await this.load(view.id, null);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "Le geste n'a pas pu être fait."));
    } finally {
      this.acting.set(false);
    }
  }
}
