import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CustomerPortfolioView, LegalEntityView } from '@lfd/contracts';
import type {
  BillingRhythmsCalendarView,
  CatalogSummaryView,
  CollectionPreviewView,
} from '@lfd/backoffice-contracts';
import { NEW_CUSTOMER_WINDOW_DAYS } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { saveBlob } from '../../shared/download/save-blob';
import { CollectionBatchesService } from '../collection-batches.service';
import { longDay } from '../collection-month-wording';
import { ComptabiliteDashboardService, type NamedBlob } from '../comptabilite-dashboard.service';
import { FlowRateTile } from '../flow-rate-tile/flow-rate-tile';
import { day, euros } from '../invoice-dossier-format';
import { LegalEntitiesService } from '../legal-entities.service';
import { RhythmLanes } from '../rhythm-lanes/rhythm-lanes';

/**
 * **Le tableau de bord de la comptabilité** — la porte de l'espace.
 *
 * ## Ce qu'il montre, et ce qu'il refuse de montrer
 *
 * Quatre cartes, une par fonction de l'espace. Deux sont **vivantes** : le
 * portefeuille client et le catalogue vendu, chacune avec ses nombres et son
 * export CSV. Deux ne le sont pas encore, et elles le **disent** au lieu
 * d'afficher un zéro.
 *
 * 🔴 La distinction n'est pas cosmétique. « 0 facture à collecter » dirait
 * « rien à encaisser » ; la phrase vraie est « on ne sait pas encore compter ».
 * Le dépôt tient déjà l'inverse ailleurs — un `0` s'affiche comme les autres
 * parce qu'il veut dire quelque chose — et c'est précisément pour ça qu'une
 * brique absente ne peut pas emprunter la même forme.
 *
 * Une cinquième, « Passées par le flux », n'apparaît qu'avec le droit des
 * rattrapages (`b2b_accounting_adjustments:read`) : elle lit seule le taux du
 * mois, et son échec ne coûte que sa phrase.
 *
 * ## Le prélèvement : un résumé, et le chemin
 *
 * Depuis l'écran « Prélèvement du mois » (plan `prelevement-automatique.md`,
 * PA4), la carte ne garde que la date du prochain prélèvement, le montant de
 * l'aperçu et le lien — plus la condition bloquante qu'elle sait vérifier :
 * sans ICS ni compte créancier, aucun lot ne partirait de toute façon.
 * L'aperçu est lu APRÈS les entités (il lui faut l'émetteur) et son échec est
 * partiel : il coûte sa phrase, pas la carte.
 *
 * ## La bande de tête, sur le chrome
 *
 * Titre, chiffres et rythmes de prélèvement vivent dans une `fold-page-section`
 * `bleed` posée sur `foldSurface="chrome"` — la même partition que la
 * tarification et le catalogue : le **verdict** sur le fond sombre, l'**établi**
 * sur le papier. Aucun fond n'est peint à la main : c'est le thème `navi` qui
 * donne au chrome sa polarité, et la section qui annule la gouttière.
 *
 * ## Quatre lectures, jamais une par ligne
 *
 * Portefeuille, catalogue et entités : trois requêtes lancées ensemble ; puis,
 * l'émetteur connu, l'aperçu et les rythmes de prélèvement, ensemble aussi.
 * Aucune ne se répète par élément affiché — c'est le facteur qu'un tableau de
 * bord attrape le plus facilement. Aperçu et rythmes ont un échec **partiel** :
 * il coûte leur phrase ou leur bande, pas la page.
 */
@Component({
  selector: 'app-tableau-de-bord-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldSurfaceDirective,
    FlowRateTile,
    RhythmLanes,
  ],
  templateUrl: './tableau-de-bord-page.html',
  styleUrl: './tableau-de-bord-page.scss',
})
export class TableauDeBordPage {
  private readonly api = inject(ComptabiliteDashboardService);
  private readonly entitiesApi = inject(LegalEntitiesService);
  private readonly batchesApi = inject(CollectionBatchesService);

  protected readonly customers = signal<CustomerPortfolioView | null>(null);
  protected readonly catalog = signal<CatalogSummaryView | null>(null);
  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly rhythms = signal<BillingRhythmsCalendarView | null>(null);
  /** Le mois de la frise (`AAAA-MM`) ; `null` = le mois en cours, que le serveur choisit. */
  private readonly rhythmsMonth = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  /** L'échec d'un GESTE (l'export) : le tableau de bord reste à l'écran. */
  protected readonly error = signal<string | null>(null);
  /** L'échec de la LECTURE : il n'y a rien à montrer, l'écran le dit et propose de relire. */
  protected readonly loadError = signal<string | null>(null);
  /**
   * L'échec des rythmes a son propre message, et il est **partiel** : la bande
   * disparaît, le reste du tableau de bord tient. Le fondre dans `error` aurait
   * fait passer une bande manquante pour un tableau de bord illisible.
   */
  protected readonly rhythmsError = signal<string | null>(null);
  protected readonly preview = signal<CollectionPreviewView | null>(null);
  protected readonly previewError = signal<string | null>(null);

  protected readonly windowDays = NEW_CUSTOMER_WINDOW_DAYS;

  /**
   * L'émetteur qui pourrait encaisser, s'il y en a un.
   *
   * Le PREMIER capable, et non « toutes les entités » : prélever demande UN
   * émetteur prêt, pas que tous le soient. Une seconde entité en cours de
   * montage ne doit pas faire dire que rien ne peut partir.
   */
  protected readonly issuer = computed(
    () => this.entities().find((entity) => entity.canCollect) ?? null,
  );

  /** Le montant de l'aperçu du mois, ou pourquoi il n'y en a pas. */
  protected readonly previewSummary = computed(() => {
    const view = this.preview();
    if (view === null) {
      return null;
    }
    if (view.state === 'not_yet_open') {
      return `Pas encore prélevable : la première période prélevable se clôt le ${longDay(view.firstClosureAt)}.`;
    }
    return `Aperçu du mois en cours : ${euros(view.totalCents)} à prélever.`;
  });

  /** Ce qui manque au plus avancé des émetteurs — de quoi nommer le geste suivant. */
  protected readonly issuerGap = computed(() => {
    const alive = this.entities().filter((entity) => entity.archivedAt === null);
    if (alive.length === 0) {
      return 'aucune entité juridique déclarée';
    }
    // Le plus avancé, c'est-à-dire celui à qui il manque le moins : c'est de
    // lui qu'on est le plus près, donc lui que la phrase doit désigner.
    const closest = [...alive].sort(
      (left, right) => left.missingToCollect.length - right.missingToCollect.length,
    )[0];
    return closest === undefined ? '' : closest.missingToCollect.join(', ');
  });

  /**
   * Le bandeau chiffré — quatre nombres, et le seul qui appelle un geste est
   * marqué.
   *
   * `tone: 'warning'` sur les articles sans taux de TVA : ils ne sont pas
   * masqués et ne sont pas vendables pour autant, donc ils disparaissent de la
   * boutique sans que rien ne le dise. C'est le seul chiffre de cet écran dont
   * une valeur non nulle est une mauvaise nouvelle.
   */
  protected readonly figures = computed(() => {
    const portfolio = this.customers();
    const shelf = this.catalog();
    return [
      { label: 'Clients actifs', value: portfolio?.active ?? 0, tone: null },
      {
        label: `Nouveaux sur ${String(this.windowDays)} j`,
        value: portfolio?.newlyActive ?? 0,
        tone: null,
      },
      { label: 'Articles en vente', value: shelf?.onSale ?? 0, tone: null },
      {
        label: 'Sans taux de TVA',
        value: shelf?.withoutVatRate ?? 0,
        tone: (shelf?.withoutVatRate ?? 0) > 0 ? 'warning' : null,
      },
    ];
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.loadError.set(null);
    this.rhythmsError.set(null);
    try {
      // Ensemble : aucune ne dépend d'une autre, et les enchaîner tripleraient
      // l'attente pour rien.
      const [customers, catalog, entities] = await Promise.all([
        this.api.customers(),
        this.api.catalog(),
        this.entitiesApi.list(),
      ]);
      this.customers.set(customers);
      this.catalog.set(catalog);
      this.entities.set(entities);
      // Les deux dépendent de l'émetteur, pas l'une de l'autre.
      await Promise.all([this.loadPreview(), this.loadRhythms()]);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Tableau de bord illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** L'échéance du mois en cours, datée par le serveur (jour ouvré bancaire). */
  protected collectionDay(issuer: LegalEntityView): string {
    return day(issuer.nextCollection.collectionDay);
  }

  /**
   * Les rythmes de l'émetteur prêt, sinon de la première entité vivante : le
   * délai de pré-notification est un réglage d'entité, et sans entité il n'y a
   * aucune date à poser. Son échec ne coûte que la bande.
   */
  private async loadRhythms(): Promise<void> {
    this.rhythmsError.set(null);
    const entity =
      this.issuer() ?? this.entities().find((candidate) => candidate.archivedAt === null) ?? null;
    if (entity === null) {
      this.rhythms.set(null);
      return;
    }
    try {
      this.rhythms.set(await this.api.rhythmsCalendar(entity.id, this.rhythmsMonth()));
    } catch (caught) {
      this.rhythmsError.set(httpErrorMessage(caught, 'Rythmes de prélèvement illisibles.'));
    }
  }

  /**
   * Une flèche de la frise : le mois voisin, relu au serveur. La frise reste
   * à l'écran pendant la lecture — elle ne clignote pas entre deux mois.
   */
  protected async showRhythmsMonth(month: string): Promise<void> {
    this.rhythmsMonth.set(month);
    await this.loadRhythms();
  }

  /** L'aperçu de l'émetteur prêt — son échec ne coûte que sa phrase. */
  private async loadPreview(): Promise<void> {
    this.preview.set(null);
    this.previewError.set(null);
    const ready = this.issuer();
    if (ready === null) {
      return;
    }
    try {
      this.preview.set(await this.batchesApi.preview(ready.id));
    } catch (caught) {
      this.previewError.set(httpErrorMessage(caught, 'Aperçu du mois illisible.'));
    }
  }

  protected async exportCustomers(): Promise<void> {
    await this.download(
      unnamed(() => this.api.customersCsv()),
      'comptes-clients.csv',
    );
  }

  protected async exportCatalog(): Promise<void> {
    await this.download(
      unnamed(() => this.api.catalogCsv()),
      'catalogue-b2b.csv',
    );
  }

  /**
   * Un export, et son échec DIT.
   *
   * Un téléchargement qui rate ne laisse aucune trace à l'écran — pas d'onglet,
   * pas de fichier, rien. Sans ce message, l'utilisateur reclique, et conclut
   * que le bouton ne marche pas.
   */
  private async download(load: () => Promise<NamedBlob>, fallbackName: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const { blob, fileName } = await load();
      saveBlob(blob, fileName ?? fallbackName);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Export impossible.'));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Un export que l'écran nomme lui-même : le serveur n'en propose pas le nom. */
function unnamed(load: () => Promise<Blob>): () => Promise<NamedBlob> {
  return async () => ({ blob: await load(), fileName: null });
}
