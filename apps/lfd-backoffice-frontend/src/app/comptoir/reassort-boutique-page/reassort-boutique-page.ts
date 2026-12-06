import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ResupplyArticleView, ResupplyReceiptView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { HandoverQueueStore } from '../../handover-shop/handover-queue.store';
import { ResupplyReceiptsService } from './resupply-receipts.service';
import { ResupplyReceptionsCard } from './resupply-receptions-card/resupply-receptions-card';
import { ResupplyStockTable } from './resupply-stock-table/resupply-stock-table';
import { SiteResuppliesStore } from './site-resupplies.store';
import { SiteStockAlertsStore } from './site-stock-alerts.store';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * **Le réassort boutique** — ce que la vitrine d'un point de retrait a reçu
 * pour une journée, et le stock estimé qui en découle (plan
 * `limites-de-commande/jour-meme-sur-stock.md`, J1, 2026-10-21).
 *
 * Depuis le lot R1 (`reassort-boutiques/README.md`,
 * 2026-10-21), la page commande aussi le réassort au fournil, au-dessus
 * de la réception (une carte d'alors, fondue depuis dans la table de R1e).
 *
 * Depuis le lot R1b (2026-10-21), la page tient aussi les ruptures et
 * stocks faibles du point (`SiteStockAlertsStore`) ; un article reçu lève son
 * alerte côté serveur, d'où la relecture des alertes après chaque geste.
 *
 * Depuis le lot R1c (2026-10-21), la demande de réassort en cours est
 * enregistrée et partagée par `SiteResuppliesStore`.
 *
 * Depuis le lot R2 (2026-10-21), la réception se fait en UN geste par
 * réassort envoyé (`ResupplyReceptionsCard`) ; la saisie ligne par ligne
 * devient le « réassort sans commande » (aujourd'hui `UnorderedReceiptEditor`,
 * ouvert depuis le menu d'une ligne de la table) ; et le stock estimé du jour
 * est la SOMME des reçus, tous confondus. La page relit tout après chaque
 * geste.
 *
 * Depuis le lot R1e (Hugo, 2026-10-21 : « pense comptoir, un clic »), les
 * cartes laissent place à UNE table de tous les produits
 * (`ResupplyStockTable`) : stock du jour, état en un clic, demande en cours
 * saisie dans la case, reçu sans commande dans le menu de la ligne. Les
 * réassorts à réceptionner passent EN TÊTE, et seulement s'il y en a. Le
 * titre « Réassort Labo » est retiré : l'onglet du bandeau le dit déjà. La
 * carte d'alertes d'en-tête, ses gestes par ligne et l'ajout « au plus tôt »
 * des lots R1b/R1c ont été retirés avec elle (576addd62) : l'état et la
 * demande se saisissent dans la table.
 *
 * Le stock estimé est le reçu moins ce que les commandes prises sur stock ont
 * prélevé (le serveur le calcule, `documentation/limites-de-commande/jour-meme-sur-stock.md`) ;
 * une commande programmée, fabriquée pour elle, ne puise pas dans la vitrine.
 * Lecture sous `handover_counter:read`, gestes sous `:write`.
 *
 * 🔴 **Le point est celui de la bande du comptoir** (Hugo, 2026-10-21 :
 * « réassort Labo si switch Labo, Village si switch sur Village »). La page
 * n'a plus de sélecteur à elle : elle lit `HandoverQueueStore.activePlace`,
 * la même source que la file de retrait, et se relit quand il change. La
 * journée aussi est celle de la bande (ses flèches), pour la même raison. Deux
 * sélecteurs auraient pu dire deux points différents sur le même écran.
 */
@Component({
  selector: 'app-reassort-boutique-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ResupplyReceptionsCard,
    ResupplyStockTable,
  ],
  providers: [SiteStockAlertsStore, SiteResuppliesStore],
  templateUrl: './reassort-boutique-page.html',
  styleUrl: './reassort-boutique-page.scss',
})
export class ReassortBoutiquePage {
  private readonly service = inject(ResupplyReceiptsService);
  private readonly counter = inject(HandoverQueueStore);
  private readonly permissions = inject(PermissionsStore);
  private readonly alerts = inject(SiteStockAlertsStore);
  private readonly resupplies = inject(SiteResuppliesStore);

  protected readonly canWrite = computed(() => this.permissions.can('handover_counter:write'));
  protected readonly canReadTemplates = computed(() =>
    this.permissions.can('resupply_templates:read'),
  );
  protected readonly canWriteTemplates = computed(() =>
    this.permissions.can('resupply_templates:write'),
  );
  protected readonly state = signal<LoadState>('loading');
  protected readonly articles = signal<readonly ResupplyArticleView[]>([]);
  /** Le point ouvert dans la bande ; `null` tant qu'aucun site n'y est choisi. */
  protected readonly place = this.counter.activePlace;
  protected readonly siteId = computed(() => this.place()?.id ?? null);
  /** Les sites sont-ils lus ? Sans eux, « aucun point » ne se conclut pas. */
  protected readonly placesLoaded = this.counter.placesLoaded;
  /** La journée des flèches du bandeau : une seule source de journée sur l'écran. */
  protected readonly day = this.counter.day;
  /** Le point suit-il l'état de son stock (Réglages › Comptoir) ? Faux tant que non lu. */
  protected readonly stockTracking = computed(() => this.resupplies.view()?.stockTracking ?? false);
  protected readonly receipt = signal<ResupplyReceiptView | null>(null);
  protected readonly refreshFailed = signal(false);
  /** Le stock estimé du jour : la somme des reçus. */
  protected readonly stock = computed(() => this.receipt()?.stock ?? []);
  protected readonly receptions = computed(() => this.receipt()?.receptions ?? []);
  protected readonly unordered = computed(() => this.receipt()?.unordered.lines ?? []);

  /** Le catalogue est lu une fois ; changer de point ne le relit pas. */
  private articlesLoaded = false;

  constructor() {
    // Un changement de point dans la bande relit la liste — et seulement lui.
    effect(() => {
      this.siteId();
      this.day();
      untracked(() => void this.start());
    });
  }

  /** Le catalogue (une fois), puis la liste du point ouvert dans la bande. */
  protected async start(): Promise<void> {
    // Le premier chargement seul passe par « loading » : un changement de point
    // ou de jour relit SOUS la vue, sans détruire la table (saisie, recherche,
    // visée) — régression de l'audit du 2026-11-03.
    if (this.state() !== 'ready') {
      this.state.set('loading');
    }
    this.refreshFailed.set(false);
    try {
      if (!this.articlesLoaded) {
        this.articles.set(await this.service.articles());
        this.articlesLoaded = true;
      }
      await this.reload();
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Une carte a fait un geste : tout se relit, alertes comprises (une réception les lève). */
  protected async refresh(): Promise<void> {
    this.refreshFailed.set(false);
    try {
      await this.reload();
    } catch {
      // Le geste est enregistré ; seule la relecture a échoué : la page garde ce qu'elle a.
      this.refreshFailed.set(true);
    }
  }

  private async reload(): Promise<void> {
    const siteId = this.siteId();
    const day = this.day();
    const [receipt] = await Promise.all([
      siteId === null ? null : this.service.read(siteId, day),
      this.alerts.load(siteId),
      this.resupplies.load(siteId),
    ]);
    // Une réponse d'un point ou d'un jour quitté entre-temps est jetée.
    if (siteId === this.siteId() && day === this.day()) {
      this.receipt.set(receipt);
    }
  }
}
