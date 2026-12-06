import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CatalogShelfNav, ProductSearch } from '@lfd/b2b-ui/catalog';
import { searchProducts } from '@lfd/b2b-ui/search';
import type {
  BakehouseResupplyDraftView,
  ResupplyArticleView,
  ResupplyTarget,
  ResupplyTemplateApplyMode,
  ResupplyTemplateView,
  SaveBakehouseResupplyDraftPayload,
} from '@lfd/backoffice-contracts';
import { NgTemplateOutlet } from '@angular/common';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldPanelHostService,
  FoldTimeComponent,
  FoldViewToggleComponent,
  type FoldSelectOption,
  type FoldTableColumn,
  FoldBadgeComponent,
} from 'fold-ng';

import { PickupAddressesService } from '../../../b2b/reglages/pickup-addresses.service';
import {
  ApplyModeDialog,
  type ApplyModeDialogData,
} from '../../../comptoir/resupply-templates/apply-mode-dialog/apply-mode-dialog';
import {
  filledFromTemplate,
  skippedNotice,
} from '../../../comptoir/resupply-templates/resupply-template-apply';
import { ResupplyTemplatesStore } from '../../../comptoir/resupply-templates/resupply-templates.store';
import {
  ALL_SHELVES,
  articlesOnShelf,
  resupplyShelfIdOf,
  resupplyShelvesOf,
} from '../../../comptoir/resupply-shelves/resupply-shelves';
import { SHELF_NAV_LABELS } from '../../../commandes/nouvelle-commande/catalog-shelf-filter';
import { ResupplyNameField } from '../../../shared/resupply-name-field/resupply-name-field';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import {
  ALL_FAMILIES,
  articlesOfFamily,
  familyOptionsOf,
  RESUPPLY_ARTICLE_SEARCH,
} from './article-filters';
import { requestedAmountLabel, requestedLines, withQuantity } from './bakehouse-resupply-lines';
import { BakehouseDraftsStore } from '../bakehouse-drafts.store';
import { BakehouseQuantityStepper } from '../bakehouse-quantity-stepper/bakehouse-quantity-stepper';
import { BakehouseResuppliesService } from '../bakehouse-resupplies.service';
import {
  GROUPING_LOSS_TEXT,
  readWorkstationFilter,
  type WorkstationFilter,
} from '../../workstation-filter';
import { WorkstationsService } from '../../workstations.service';

/** Le téléphone — le même seuil que la feuille de style, plus large que l'étroit commun. */
const PHONE_QUERY = '(max-width: 768px)';

/** Les colonnes ; leurs cellules sont des gabarits (`foldCell`). */
const COLUMNS: readonly FoldTableColumn<ResupplyArticleView>[] = [
  { key: 'family', label: 'Famille' },
  { key: 'product', label: 'Produit' },
  { key: 'quantity', label: 'Quantité', align: 'right' },
];

/** Les deux visées, dans l'ordre de la carte. */
const TARGET_OPTIONS = [
  { value: 'asap', label: "Aujourd'hui, au plus tôt" },
  { value: 'tomorrow', label: 'Pour demain' },
] as const;

/** Un point proposé. */
interface SiteChoice {
  readonly id: string;
  readonly label: string;
}

/**
 * **« Envoyer un réassort »** — le fournil dit « je t'envoie ça » à un point
 * (lot R1d, `reassort-boutiques/README.md`, Hugo
 * 2026-10-21 : « si le comptoir demande au téléphone, le fournil peut entrer
 * la demande »). Choisir le point, la visée (aujourd'hui au plus tôt, ou
 * pour demain — sous l'heure limite du comptoir si le réassort y est
 * soumis), saisir les quantités dans la table du catalogue, puis « Envoyer ».
 *
 * La table range les articles PAR FAMILLE, une case par article et des pas
 * rapides de part et d'autre (Hugo, 2026-10-28) : elle a remplacé un champ
 * « Article » qui faisait chercher les produits un par un.
 *
 * La liste se compose À L'ÉCRAN, sans brouillon partagé : le réassort ne
 * naît qu'à l'envoi, à part de la demande en cours du comptoir, qu'il ne
 * touche jamais. Montée par la page sous `production_resupply:write`.
 *
 * Un nom facultatif (R1g) part avec l'envoi ; les noms déjà employés au point
 * choisi sont proposés.
 */
@Component({
  selector: 'app-bakehouse-resupply-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    CatalogShelfNav,
    ProductSearch,
    BakehouseQuantityStepper,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldTimeComponent,
    FoldViewToggleComponent,
    NgTemplateOutlet,
    ResupplyNameField,
  ],
  providers: [BakehouseDraftsStore, ResupplyTemplatesStore],
  templateUrl: './bakehouse-resupply-card.html',
  styleUrl: './bakehouse-resupply-card.scss',
})
export class BakehouseResupplyCard {
  private readonly service = inject(BakehouseResuppliesService);
  private readonly pickups = inject(PickupAddressesService);
  private readonly workstations = inject(WorkstationsService);
  protected readonly draftsStore = inject(BakehouseDraftsStore);
  private readonly panels = inject(FoldPanelHostService);
  /** La bibliothèque des modèles du point choisi (T4), lue sous `production_resupply:read`. */
  private readonly library = inject(ResupplyTemplatesStore);
  protected readonly templates = this.library.templates;
  protected readonly templatesLoadError = this.library.loadError;
  /** Les lignes d'un modèle écartées en remplissant la carte ; `null` : aucune. */
  protected readonly templateNotice = signal<string | null>(null);
  /** Le libellé de chaque point, pour la liste des brouillons. */
  protected readonly siteLabels = computed(
    () => new Map(this.sites().map((site) => [site.id, site.label] as const)),
  );

  /**
   * Le seuil du téléphone : la ligne n'y garde que sa case, en lecture seule,
   * et la toucher ouvre le dialogue (Hugo, 2026-10-28). Le seuil des
   * raccourcis masqués en CSS est le même.
   */
  protected readonly phone = narrowViewport(PHONE_QUERY);

  /**
   * Le brouillon à reprendre (`/prod-manager/reassorts/brouillon/:draftId`) ;
   * `null` : un réassort neuf (`…/nouveau`).
   */
  readonly draftId = input<string | null>(null);
  /** Un réassort vient de partir : la page revient à la liste. */
  readonly sent = output();
  /** Le brouillon demandé n'est plus ouvert (envoyé, supprimé, ou inconnu). */
  protected readonly draftMissing = signal(false);
  /**
   * La liste des brouillons n'a pas pu se lire : on ne sait pas si le
   * brouillon demandé existe. L'annoncer « envoyé ou supprimé » mentait
   * (audit du 2026-11-03) : c'est un échec de lecture, qui se réessaie.
   */
  protected readonly draftUnreadable = signal(false);

  protected readonly loadFailed = signal(false);
  protected readonly sites = signal<readonly SiteChoice[]>([]);
  protected readonly articles = signal<readonly ResupplyArticleView[]>([]);
  protected readonly siteId = signal<string | null>(null);
  /**
   * Un brouillon en main garde son point (D3, 2026-11-02) : le serveur refuse
   * de le déplacer, la carte ne le propose donc pas.
   */
  protected readonly siteLocked = computed(() => this.draftsStore.currentId() !== null);
  protected readonly target = signal<ResupplyTarget>('asap');
  /** Les deux visées, en UN contrôle — le même que la table du comptoir. */
  protected readonly targetOptions = TARGET_OPTIONS;
  /** La quantité saisie par article ; un article absent n'est pas demandé. */
  protected readonly quantities = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly query = signal('');
  /** Le poste retenu par le filtre en mode prod ; `ALL_FAMILIES` par défaut. */
  protected readonly family = signal<string>(ALL_FAMILIES);
  /** Le rayon retenu sur le rail, hors mode prod ; « Tout » par défaut. */
  protected readonly shelf = signal<string>(ALL_SHELVES);
  protected readonly allShelves = ALL_SHELVES;
  protected readonly shelfLabels = SHELF_NAV_LABELS;

  /**
   * En mode prod, le poste de chaque article (plan des postes, § 3.7) ;
   * `null` en mode boutique ou rangement non lu : le filtre reste la famille.
   */
  private readonly stations = signal<WorkstationFilter | null>(null);
  /** Ce que la lecture du rangement a perdu : le texte du `fold-callout`, ou `null`. */
  protected readonly groupingLost = signal<string | null>(null);
  /** Le mode prod : le filtre est par poste, et le rail des rayons s'efface. */
  protected readonly byStation = computed(() => this.stations() !== null);

  /** Les rayons du catalogue, en arbre — ceux de la saisie de commande. */
  protected readonly shelves = computed(() => resupplyShelvesOf(this.articles()));
  protected readonly shelfItems = computed(() =>
    this.articles().map((article) => ({ shelfId: resupplyShelfIdOf(article) })),
  );

  /** « Tout », puis une puce par poste, avec ce qui y est déjà saisi (mode prod). */
  protected readonly familyOptions = computed(() =>
    familyOptionsOf(this.articles(), this.quantities(), this.stations()),
  );
  /** En mobile, la famille est dans le filtre : la table garde produit et quantité. */
  protected readonly columns = computed(() =>
    this.phone() ? COLUMNS.filter((column) => column.key !== 'family') : COLUMNS,
  );
  protected readonly skuOf = (article: ResupplyArticleView): string => article.sku;
  /** Le nom du réassort (R1g), envoyé avec lui ; vide : sans nom. */
  protected readonly name = signal('');
  /** Les noms déjà employés au point choisi ; vides tant qu'aucun n'est choisi. */
  protected readonly usedNames = signal<readonly string[]>([]);
  /**
   * L'heure d'ARRIVÉE au point (`HH:MM`) d'un réassort « pour demain » (H1) :
   * celle du brouillon repris, sinon celle que son point demande. Une
   * composition neuve n'a aucune suggestion servie : le champ part vide.
   */
  protected readonly arrivalBy = signal('');
  /** « Pour demain » sans heure ne part pas (400 `resupply.arrival.required`). */
  protected readonly arrivalMissing = computed(
    () => this.target() === 'tomorrow' && this.arrivalBy() === '',
  );
  protected readonly arrivalHint = computed(() =>
    this.arrivalMissing()
      ? "Choisissez l'heure d'arrivée au point : sans elle, le réassort pour demain ne part pas."
      : "L'heure à laquelle le réassort doit être au point.",
  );
  protected readonly pending = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);

  protected readonly siteOptions = computed<FoldSelectOption<string>[]>(() =>
    this.sites().map((site) => ({ value: site.id, label: site.label })),
  );
  /** Les lignes envoyées : les articles à quantité positive, dans l'ordre du catalogue. */
  protected readonly lines = computed(() => requestedLines(this.articles(), this.quantities()));
  /** Ce qui part, pièces et poids à part : « 12 pièces · 1,25 kg ». */
  protected readonly amount = computed(() => requestedAmountLabel(this.articles(), this.lines()));

  /**
   * Les articles du rayon (ou du poste, en mode prod) retenu, puis la
   * recherche de produits commune.
   */
  protected readonly visibleArticles = computed(() => {
    const stations = this.stations();
    return stations === null
      ? articlesOnShelf(this.articles(), this.shelf(), this.query())
      : searchProducts(
          articlesOfFamily(this.articles(), this.family(), stations),
          this.query(),
          RESUPPLY_ARTICLE_SEARCH,
        );
  });
  protected readonly nothingFound = { title: 'Aucun produit ne correspond.' };

  /** Enregistrer demande un point et une ligne ; l'heure y est facultative. */
  protected readonly canSaveDraft = computed(
    () => this.siteId() !== null && this.lines().length > 0 && !this.pending(),
  );
  /** Envoyer demande en plus l'heure d'un « pour demain ». */
  protected readonly canSend = computed(() => this.canSaveDraft() && !this.arrivalMissing());

  constructor() {
    // L'entrée n'est posée qu'après le constructeur : on suit `draftId` — un
    // autre brouillon ouvert sur la même page relit aussi.
    effect(() => {
      const wanted = this.draftId();
      untracked(() => void this.load(wanted));
    });
  }

  /**
   * `wanted` est figé à l'appel, AVANT toute attente : il était relu après
   * la lecture, et une navigation entre-temps faisait reprendre un autre
   * brouillon que celui demandé (audit du 2026-11-03).
   */
  protected async load(wanted: string | null = this.draftId()): Promise<void> {
    this.loadFailed.set(false);
    this.draftMissing.set(false);
    this.draftUnreadable.set(false);
    try {
      const [sites, articles] = await Promise.all([this.pickups.list(), this.service.articles()]);
      this.sites.set(sites.map((site) => ({ id: site.id, label: site.label })));
      this.articles.set(articles);
      // Une lecture ratée laisse le filtre par famille, et le dit.
      const stations = await readWorkstationFilter(
        (skus) => this.workstations.grouping(skus),
        articles.map((article) => article.sku),
      );
      this.stations.set(stations.filter);
      this.groupingLost.set(stations.loss === null ? null : GROUPING_LOSS_TEXT[stations.loss]);
    } catch {
      this.loadFailed.set(true);
    }
    await this.draftsStore.reload();
    // Le brouillon déjà en main n'est pas repris une seconde fois : « Réessayer »
    // écrasait la saisie faite depuis (audit du 2026-11-03).
    if (wanted === null || this.draftsStore.currentId() === wanted) {
      return;
    }
    if (this.draftsStore.unreadable()) {
      this.draftUnreadable.set(true);
      return;
    }
    const draft = this.draftsStore.drafts().find((candidate) => candidate.id === wanted);
    if (draft === undefined) {
      this.draftMissing.set(true);
    } else {
      await this.resume(draft);
    }
  }

  /** Choisit le point, puis lit ses noms déjà employés ; une lecture échouée ne propose rien. */
  protected async pickSite(siteId: string): Promise<void> {
    this.siteId.set(siteId);
    this.usedNames.set([]);
    this.templateNotice.set(null);
    void this.library.open(siteId);
    try {
      const names = await this.service.usedNames(siteId);
      if (this.siteId() === siteId) {
        this.usedNames.set(names);
      }
    } catch {
      // Les propositions sont un confort : sans elles, le nom se tape.
    }
  }

  protected pickTarget(target: string): void {
    if (target === 'asap' || target === 'tomorrow') {
      this.target.set(target);
    }
  }

  protected quantityOf(sku: string): number | null {
    return this.quantities().get(sku) ?? null;
  }

  /**
   * **« Partir d'un modèle »** (plan `commander.md § 6`, T4) : le
   * modèle REMPLIT la composition de la carte, sans aucun appel — elle reste
   * locale jusqu'à « Envoyer » ou « Enregistrer comme brouillon ». Une carte
   * déjà remplie demande « Remplacer · Ajouter », comme au comptoir. La visée
   * du modèle est reprise (elle se rechange d'un clic), son nom aussi si la
   * carte n'en a pas ; les lignes inapplicables sont écartées et nommées.
   */
  protected async fromTemplate(template: ResupplyTemplateView): Promise<void> {
    let mode: ResupplyTemplateApplyMode = 'replace';
    const lineCount = this.lines().length;
    if (lineCount > 0) {
      const chosen = await this.panels.open<ApplyModeDialogData, ResupplyTemplateApplyMode>(
        ApplyModeDialog,
        { data: { templateName: template.name, lineCount } },
      ).closed;
      if (chosen === undefined) {
        return;
      }
      mode = chosen;
    }
    const filled = filledFromTemplate(this.quantities(), template, mode, this.articles());
    this.quantities.set(filled.quantities);
    this.target.set(template.target);
    if (this.name().trim() === '') {
      this.name.set(template.name);
    }
    // L'heure du modèle est recopiée si la carte n'en a pas encore (H-D5).
    if (this.arrivalBy() === '' && template.arrivalBy !== null) {
      this.arrivalBy.set(template.arrivalBy);
    }
    this.failure.set(null);
    this.done.set(null);
    this.templateNotice.set(skippedNotice(filled.skipped, this.articles(), template));
  }

  /** La case réécrite : vidée ou à zéro, l'article n'est plus demandé. */
  protected setQuantity(sku: string, quantity: number | null): void {
    this.quantities.update((current) => withQuantity(current, sku, quantity));
    this.done.set(null);
  }

  /** Le contenu de la carte, tel qu'il s'enregistre ou s'envoie ; `null` sans point. */
  private content(): SaveBakehouseResupplyDraftPayload | null {
    const siteId = this.siteId();
    if (siteId === null) {
      return null;
    }
    const name = this.name().trim();
    const target = this.target();
    // Un « au plus tôt » ne porte jamais d'heure (400 `resupply.arrival.asap`).
    const arrivalBy = target === 'tomorrow' && this.arrivalBy() !== '' ? this.arrivalBy() : null;
    return {
      siteId,
      target,
      name: name === '' ? null : name,
      arrivalBy,
      lines: this.lines(),
    };
  }

  /** « Enregistrer comme brouillon » : crée, ou réécrit le brouillon repris. */
  protected async saveDraft(): Promise<void> {
    const content = this.content();
    if (content === null || !this.canSaveDraft()) {
      return;
    }
    await this.gesture(async () => {
      await this.draftsStore.save(content);
      this.done.set('Brouillon enregistré. Il se reprend depuis n’importe quel poste.');
    }, "Le brouillon n'a pas pu être enregistré.");
  }

  /** Reprend un brouillon : la carte en recopie le point, la visée, le nom et les quantités. */
  private async resume(draft: BakehouseResupplyDraftView): Promise<void> {
    this.draftsStore.take(draft);
    this.target.set(draft.target);
    this.name.set(draft.name ?? '');
    this.arrivalBy.set(draft.arrivalBy ?? draft.suggestedArrivalBy ?? '');
    this.quantities.set(new Map(draft.lines.map((line) => [line.sku, line.quantity] as const)));
    this.failure.set(null);
    this.done.set(null);
    await this.pickSite(draft.siteId);
  }

  protected async send(): Promise<void> {
    const content = this.content();
    if (content === null || !this.canSend()) {
      return;
    }
    await this.gesture(async () => {
      await this.draftsStore.send(content);
      const label = this.siteLabels().get(content.siteId) ?? 'le point';
      this.clear();
      this.done.set(`Réassort envoyé à ${label}.`);
      this.sent.emit();
    }, "Le réassort n'a pas pu être envoyé.");
  }

  private clear(): void {
    this.quantities.set(new Map());
    this.name.set('');
    this.arrivalBy.set('');
    this.templateNotice.set(null);
  }

  /** Un geste vers le serveur : un à la fois, et son refus dit dans la carte. */
  private async gesture(run: () => Promise<void>, fallback: string): Promise<void> {
    this.pending.set(true);
    this.failure.set(null);
    this.done.set(null);
    try {
      await run();
    } catch (error) {
      this.failure.set(httpErrorMessage(error, fallback));
    } finally {
      this.pending.set(false);
    }
  }
}
