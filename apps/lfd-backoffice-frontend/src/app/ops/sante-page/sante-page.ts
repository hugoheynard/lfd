import { PostDeployBanner } from '../../shared/post-deploy-banner/post-deploy-banner';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FoldButtonComponent,
  FoldLoadingStateComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';
import type {
  CapabilitiesReport,
  EcosystemHealth,
  HealthReason,
  TrafficReport,
} from '@lfd/ops-contract';

import { Capabilities, type CapabilitiesState } from '../capabilities/capabilities';
import { CacheBoard } from '../cache-board/cache-board';
import { CacheOutcomes } from '../cache-outcomes/cache-outcomes';
import { ChargeTable } from '../charge-table/charge-table';
import { DatabaseOperations } from '../database-operations/database-operations';
import { DeadLetters } from '../dead-letters/dead-letters';
import { MediaThresholds } from '../media-thresholds/media-thresholds';
import { PricingProbe } from '../pricing-probe/pricing-probe';
import { RouteTimings } from '../route-timings/route-timings';
import { EcosystemMap } from '../ecosystem-map/ecosystem-map';
import { PermissionsStore } from '../../auth/permissions.store';
import { POST_DEPLOY_PATH } from '../post-deploy-path';
import { OpsService } from '../ops.service';
import { elapsedSince } from '../elapsed';
import { REASON_LABEL } from '../reason-label';

/** La fenêtre du bandeau de chiffres. Cinq minutes = « en ce moment ». */
const WINDOW_MINUTES = 5;

/** Cadence de rafraîchissement. Assez lent pour ne rien coûter, assez vif pour être « live ». */
const REFRESH_MS = 15_000;

type LoadState = 'loading' | 'ready' | 'error';

type SanteTab = 'health' | 'cache';

const TABS: readonly FoldTabItem<SanteTab>[] = [
  { key: 'health', label: 'Écosystème' },
  { key: 'cache', label: 'Cache' },
];

/**
 * **Santé de l'écosystème** — la carte, et les trois chiffres qui la
 * contextualisent.
 *
 * Deux choses que cet écran refuse de faire, et ce sont les deux qui décident de
 * sa crédibilité :
 *
 * 1. **Il ne juge pas.** Les statuts viennent du serveur, où la dérivation est
 *    pure et testée. Un second jeu de règles ici donnerait deux vérités sur ce
 *    que « ça va » veut dire, et c'est toujours la mauvaise qui s'affiche.
 * 2. **Il ne cache pas d'où viennent ses chiffres.** Tant qu'Analytics Engine
 *    n'est pas configuré, la réponse s'annonce comme une répétition et l'écran
 *    le DIT, en haut, en clair. Un tableau de bord branché sur un double qui se
 *    tait est pire qu'un tableau absent : on croit regarder la production.
 */
@Component({
  selector: 'app-sante-page',
  standalone: true,
  imports: [
    PostDeployBanner,
    CacheBoard,
    CacheOutcomes,
    Capabilities,
    ChargeTable,
    DatabaseOperations,
    DatePipe,
    DeadLetters,
    DecimalPipe,
    EcosystemMap,
    FoldButtonComponent,
    FoldLoadingStateComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    MediaThresholds,
    PricingProbe,
    RouteTimings,
    RouterLink,
  ],
  templateUrl: './sante-page.html',
  styleUrl: './sante-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SantePage {
  /** La raison, lisible. Le contrat garde l'identifiant ; l'écran garde le sens. */
  protected readonly reasonLabel = (reason: HealthReason): string => REASON_LABEL[reason];

  /**
   * Depuis quand ce statut tient. Daté à l'instant de la RÉPONSE et non de
   * l'horloge du navigateur : les deux dérivent, et une durée négative sur un
   * écran de diagnostic ferait douter de tout le reste.
   */
  protected readonly heldFor = (since: string): string =>
    elapsedSince(since, Date.parse(this.health()?.generatedAt ?? since));

  protected readonly tabs = TABS;
  protected readonly tab = signal<SanteTab>('health');

  private readonly ops = inject(OpsService);
  private readonly permissions = inject(PermissionsStore);

  /** « Après déploiement » vit sous la carte de santé, derrière son propre droit. */
  protected readonly postDeployPath = POST_DEPLOY_PATH;
  protected readonly canSeePostDeploy = computed(() =>
    this.permissions.can('ops_post_deploy:read'),
  );

  protected readonly state = signal<LoadState>('loading');
  protected readonly health = signal<EcosystemHealth | null>(null);
  protected readonly traffic = signal<TrafficReport | null>(null);

  protected readonly nodes = computed(() => this.health()?.nodes ?? []);
  protected readonly windows = computed(() => this.traffic()?.windows ?? []);
  protected readonly series = computed(() => this.traffic()?.series ?? []);

  /** Vrai quand les chiffres sont fabriqués — l'aveu voyage jusqu'ici. */
  protected readonly isRehearsal = computed(() => this.traffic()?.source === 'rehearsal');

  protected readonly totals = computed(() => {
    const windows = this.windows();
    const requests = windows.reduce((sum, window) => sum + window.requests, 0);
    const failures = windows.reduce(
      (sum, window) => sum + window.serverErrors + window.gatewayFaults,
      0,
    );
    return {
      requests,
      // Les 429 n'entrent PAS dans ce taux : le throttler qui refuse est le
      // système qui fonctionne. Les compter ferait rougir l'écran au moment où
      // il devrait rassurer.
      errorRate: requests === 0 ? 0 : failures / requests,
      throttled: windows.reduce((sum, window) => sum + window.throttled, 0),
      p95Ms: Math.max(0, ...windows.map((window) => window.p95Ms)),
    };
  });

  /** Les nœuds qui ne vont PAS bien — remontés, parce qu'on vient pour eux. */
  protected readonly ailing = computed(() =>
    this.nodes().filter((node) => node.status === 'down' || node.status === 'degraded'),
  );

  protected readonly capabilitiesState = signal<CapabilitiesState>('loading');
  protected readonly capabilities = signal<CapabilitiesReport | null>(null);

  /** Une bloquante remonte la carte en tête : c'est elle qu'on vient lire. */
  protected readonly hasBlocking = computed(
    () => this.capabilities()?.missing.some((entry) => entry.severity === 'blocking') ?? false,
  );

  constructor() {
    void this.loadCapabilities();
    void this.refresh();
    const timer = setInterval(() => void this.refresh(), REFRESH_MS);
    // Sans ça, l'intervalle survit à la navigation et continue d'interroger
    // l'API depuis un écran que plus personne ne regarde.
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
    });
  }

  /**
   * Lu une fois, hors du rafraîchissement : une capacité ne se rallume qu'au
   * redéploiement, jamais entre deux relevés.
   */
  protected async loadCapabilities(): Promise<void> {
    this.capabilitiesState.set('loading');
    try {
      this.capabilities.set(await this.ops.capabilities());
      this.capabilitiesState.set('ready');
    } catch {
      this.capabilitiesState.set('error');
    }
  }

  protected async refresh(): Promise<void> {
    try {
      const [health, traffic] = await Promise.all([
        this.ops.health(),
        this.ops.traffic(WINDOW_MINUTES),
      ]);
      this.health.set(health);
      this.traffic.set(traffic);
      this.state.set('ready');
    } catch {
      // On garde la dernière carte connue à l'écran : une page vide ressemble à
      // une flotte éteinte, alors que c'est la LECTURE qui a échoué.
      this.state.set('error');
    }
  }
}
