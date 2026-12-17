import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ProductSearch } from '@lfd/b2b-ui/catalog';
import { searchProducts } from '@lfd/b2b-ui/search';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldPanelHostService,
  FoldSurfaceDirective,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import type { OrderAccess } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { CsvExportButton } from '../../../shared/download/csv-export-button/csv-export-button';
import { watchGlobalSubjects } from '../../../shared/version/watch-global-subjects';
import { CatalogueScreenStore } from '../catalogue-screen.store';
import { CatalogueService, type ShopAudience } from '../catalogue.service';
import {
  MadeToOrderPanel,
  type MadeToOrderPanelData,
} from '../made-to-order-panel/made-to-order-panel';
import {
  filterLabel,
  keptBy,
  PUBLISHED_ROW_SEARCH,
  PUBLISHED_FILTERS,
  rowName,
  rowsOf,
  shelvesOf,
  type PublishedFilter,
  type PublishedRow,
  type PublishedShelf,
} from '../published-catalogue';
import { ORDER_ACCESS_LABELS } from '../order-access';
import { ReviewCallout, type ReviewApproval } from '../review-callout/review-callout';
import { ShelfCatalogue } from '../shelf-catalogue/shelf-catalogue';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * **Catalogue publié** — ce que le référentiel a envoyé, ce que chaque audience
 * en voit, et à quel prix (lot 3 de
 * `documentation/catalogue/plan-catalogue-synchronise-par-audience.md`, H6 et H9 ;
 * §7 de `catalogue-synchronise.md`).
 *
 * Elle s'appelait « Catalogue actuel en ligne » et ne montrait que les
 * articles en vente. Elle part désormais des FICHES reçues (`GET
 * admin/catalog/published`) : une fiche inactive ou incomplète y paraît, parce
 * que c'est tout l'objet du lot — voir le catalogue se construire. Le
 * paramétrage (`GET admin/catalog`) est joint par SKU : seule une ligne en
 * vente en porte.
 *
 * 🔴 **Les prix s'y lisent, ils ne s'y posent plus** (lot D, 2026-10-15) :
 * le prix servi est celui du référentiel, et la ligne envoie à la fiche pour
 * le changer.
 *
 * Elle a quitté l'espace E-commerce pour **Gestion Boutique** (H9),
 * `/catalogue-publie` ; `/b2b/catalogue` y redirige.
 *
 * 🔴 **Ce compteur de non-vendables était aveugle jusqu'au 2026-09-06.** Le
 * serveur repliait sur le taux de la FAMILLE quand l'article n'en portait pas :
 * l'écran affichait donc un taux, et l'article n'était pas compté. La caisse
 * repliait pareil, si bien que les deux s'accordaient — sur un taux que
 * personne n'avait posé sur cet article. Les deux replis sont partis ensemble,
 * et ce chiffre dit enfin quelque chose.
 */
@Component({
  selector: 'app-catalogue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CsvExportButton,
    ProductSearch,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldSurfaceDirective,
    FoldViewToggleComponent,
    ReviewCallout,
    ShelfCatalogue,
  ],
  templateUrl: './catalogue-page.html',
  styleUrl: './catalogue-page.scss',
})
export class CataloguePage {
  private readonly catalogue = inject(CatalogueService);
  private readonly notify = inject(NotifyService);
  private readonly store = inject(CatalogueScreenStore);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /**
   * Le sur mesure a son droit à part (Hugo, 2026-10-30) : sans sa lecture, ni
   * compte des réservataires ni « Choisir les clients… », et la liste des marqueurs n'est pas demandée —
   * le serveur la refuserait et ferait tomber toute la page.
   */
  protected readonly canSeeMadeToOrder = computed(() =>
    this.permissions.can('lfc_made_to_order:read'),
  );

  /** L'écran attend tant que le store n'a pas de copie ; une relecture en fond ne l'efface pas. */
  protected readonly state = computed<LoadState>(() => {
    const state = this.store.state();
    return state === 'idle' ? 'loading' : state;
  });
  private readonly view = this.store.view;
  private readonly items = this.store.items;

  /** Le réglage sur mesure, par SKU (L1a) — seuls les articles qui en portent un. */
  protected readonly marks = this.store.marks;

  protected readonly exportCsv = (): Promise<Blob> => this.catalogue.exportCsv();

  /** Une validation est en vol : les boutons du callout attendent. */
  protected readonly approving = signal(false);

  /** Un changement d'accès est en vol. */
  protected readonly settingAccess = signal(false);

  /**
   * Le filtre de recherche. Quarante lignes ne se parcourent pas à l'œil : sans
   * lui, retrouver un article demande de faire défiler cinq rayons.
   */
  protected readonly query = signal('');

  /** La lecture choisie — `all` par défaut. */
  protected readonly filter = signal<PublishedFilter>('all');

  /** Une ligne par déclinaison reçue, avec ses décisions de prix si elle est en vente. */
  private readonly rows = computed(() => rowsOf(this.view(), this.items()));

  protected readonly pending = computed(() => this.view().pendingReview);

  /** Combien d'articles EN VENTE n'ont pas de taux de TVA — le chiffre à voir. */
  protected readonly untaxedCount = computed(
    () => this.items().filter((item) => item.vatRatePercent === null).length,
  );

  protected readonly total = computed(() => this.rows().length);

  /**
   * Les lectures, avec leur compte. Un segment vide reste **affiché et
   * cliquable** : « 0 en attente » est exactement le genre de zéro qu'on a
   * besoin de voir, et un contrôle dont les segments apparaissent et
   * disparaissent ne se mémorise pas.
   */
  protected readonly filters = computed<readonly FoldViewToggleOption[]>(() =>
    PUBLISHED_FILTERS.map((value) => ({
      value,
      label: `${filterLabel(value)} (${String(this.rows().filter((row) => keptBy(row, value)).length)})`,
    })),
  );

  private readonly matching = computed(() => {
    const filter = this.filter();
    return searchProducts(
      this.rows().filter((row) => keptBy(row, filter)),
      this.query(),
      PUBLISHED_ROW_SEARCH,
    );
  });

  protected readonly shown = computed(() => this.matching().length);

  /**
   * Rangé par famille, dans l'ordre du serveur : le tri lui appartient, le
   * refaire ici donnerait deux ordres possibles pour un même catalogue.
   */
  protected readonly shelves = computed<readonly PublishedShelf[]>(() =>
    shelvesOf(this.view(), this.matching()),
  );

  /** La valeur rendue par `fold-view-toggle` est une `string` : on la ramène au filtre. */
  protected selectFilter(value: string): void {
    const known = PUBLISHED_FILTERS.find((filter) => filter === value);
    if (known !== undefined) {
      this.filter.set(known);
    }
  }

  /**
   * La copie du store, lue à la première ouverture seulement. Le veilleur la
   * relit en fond quand le numéro `catalog-admin` servi diffère du sien.
   */
  constructor() {
    void this.store.open();
    watchGlobalSubjects(
      ['catalog-admin'],
      () => this.store.refresh(),
      () => this.store.version(),
    );
  }

  /** « Réessayer » après un échec de chargement. */
  protected load(): Promise<void> {
    return this.store.load();
  }

  /** Le geste a réussi ; relire ses lignes. Un échec le dit sans défaire le geste. */
  private async refreshRows(skus: readonly string[]): Promise<void> {
    try {
      await this.store.refreshRows(skus);
    } catch (error) {
      this.notify.error(error, 'Les lignes changées n’ont pas pu être relues.');
    }
  }

  /**
   * **Masquer pour une audience, ou y remettre** — la route unique `/masking`.
   * Le sens se lit dans l'état de la cellule : seul `en_vente` et `masque`
   * offrent le geste.
   */
  protected async toggleMasking(change: {
    row: PublishedRow;
    audience: ShopAudience;
  }): Promise<void> {
    const { row, audience } = change;
    const hidden = row.variant[audience].state === 'en_vente';
    const name = rowName(row);
    const shop = audience === 'pro' ? 'la boutique professionnelle' : 'la boutique publique';
    try {
      await this.catalogue.setMasking(row.variant.sku, audience, hidden);
      this.notify.success(
        hidden ? `${name} est masqué de ${shop}.` : `${name} revient dans ${shop}.`,
      );
    } catch (error) {
      this.notify.error(error, "L'affichage n'a pas pu être changé.");
      return;
    }
    await this.refreshRows([row.variant.sku]);
  }

  /** « Qui peut le commander » (`plan-qui-peut-commander.md`, A5), puis la ligne relue. */
  protected async changeAccess(change: { row: PublishedRow; access: OrderAccess }): Promise<void> {
    const { row, access } = change;
    this.settingAccess.set(true);
    try {
      await this.catalogue.setOrderAccess(row.variant.sku, access);
      this.notify.success(`${rowName(row)} : ${ORDER_ACCESS_LABELS[access].toLowerCase()}.`);
    } catch (error) {
      this.notify.error(error, "Le réglage n'a pas pu être enregistré.");
      this.settingAccess.set(false);
      return;
    }
    try {
      await this.refreshRows([row.variant.sku]);
      if (this.canSeeMadeToOrder()) {
        await this.reloadMarks();
      }
    } finally {
      this.settingAccess.set(false);
    }
  }

  /**
   * **Le sur mesure d'un article** (plan `plan-articles-sur-mesure.md`, L1a) :
   * le panneau enregistre d’un coup ; fermé sur un enregistrement, les badges
   * du rayon sont relus — sur Annuler, rien n’a changé.
   */
  protected openMadeToOrder(row: PublishedRow): void {
    const ref = this.panels.open<MadeToOrderPanelData, boolean>(MadeToOrderPanel, {
      data: { sku: row.variant.sku, name: rowName(row) },
    });
    void ref.closed.then((saved) => (saved === true ? this.reloadMarks() : undefined));
  }

  private async reloadMarks(): Promise<void> {
    try {
      await this.store.refreshMarks();
    } catch (error) {
      this.notify.error(error, 'Les marqueurs sur mesure n’ont pas pu être relus.');
    }
  }

  /** Lève l'attente de validation, puis relit les lignes validées après le dernier lot. */
  protected async approve(approval: ReviewApproval): Promise<void> {
    this.approving.set(true);
    try {
      await this.catalogue.approveReview(approval.skus, approval.audiences);
      this.notify.success(
        approval.skus.length > 1
          ? `${String(approval.skus.length)} articles validés.`
          : 'Article validé.',
      );
    } catch (error) {
      this.notify.error(error, "La validation n'a pas pu être enregistrée.");
      this.approving.set(false);
      return;
    }
    try {
      await this.refreshRows(approval.skus);
    } finally {
      this.approving.set(false);
    }
  }
}
