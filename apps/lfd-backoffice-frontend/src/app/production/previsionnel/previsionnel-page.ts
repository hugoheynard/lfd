import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type {
  ProductionForecastDay,
  ProductionForecastView,
  ProductionGroupingView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { refreshWhileVisible } from '../../shared/periodic-refresh';
import { ProductionService } from '../production.service';
import { NotifyService } from '../../notify.service';
import { DayTrancheWall } from './day-tranche-wall/day-tranche-wall';
import { DossierDuJour, defaultDossierDate } from './dossier-du-jour/dossier-du-jour';
import { ForecastTable } from './forecast-table/forecast-table';
import { ReopenDay } from './reopen-day/reopen-day';
import { forecastRayons, totalOfRayons } from './previsionnel-matrix';
import { WorkstationsService } from '../workstations.service';
import { rememberDay, rememberedDay } from './phone-memory';
import { phoneMedia } from './forecast-table/forecast-phone';
import { autoCloseAheadLabel, fallbackMoment, manualArrestLabel } from './auto-close-label';
import {
  DAY_FOOT_ROWS,
  FORECAST_DAYS,
  dayColumns,
  forecastHeaders,
  isoDay,
  shiftDay,
  windowEnd,
} from './previsionnel-range';
import { batchWithOrders, capitalized } from './batch-wording';
import type { ForecastColumnAction, ForecastColumnEntry } from './forecast-table/forecast-table';

/** Le poste ne reprend pas le jour du téléphone : il ouvre sa semaine à aujourd'hui. */
const isPhone = (): boolean => phoneMedia()?.matches === true;

type LoadState = 'loading' | 'ready' | 'error';

/** « mercredi 7 octobre » — la journée du dossier, dite dans le titre. */
const DOSSIER_DAY_LABEL = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/**
 * Tous les combien le prévisionnel se relit tant que l'onglet est visible.
 * Une minute : l'état `overdue` bascule à une heure dite, et une minute de
 * retard sur une alerte horaire ne se voit pas ; 15 s relirait une matrice de
 * sept jours quatre fois plus pour rien.
 */
const FORECAST_REFRESH_MS = 60_000;

/**
 * Les deux lectures du soir, et l'ordre est celui du geste : on regarde ce qui
 * arrive, on arrête le plan de la journée qu'on vient de finir de prendre, puis
 * on tire son dossier. La matrice ouvre donc l'écran ; le dossier s'ouvre par
 * un bouton et se referme par « Retour au prévisionnel » (2026-10-06 — il y
 * avait un onglet, dont l'un des deux libellés ne disait rien à l'équipe).
 *
 * `tranches` (Hugo, 2026-11-01) : une journée dans la table de la matrice,
 * une colonne par tranche horaire — « voir dans le temps ». Mur, comme elle.
 */
type ForecastView = 'matrix' | 'dossier' | 'tranches';

/**
 * **Le prévisionnel** — la matrice `produits × jours` du fournil.
 *
 * ## La question de l'écran
 *
 * Celui qui l'ouvre ne cherche pas ce qu'il doit faire maintenant — c'est sur la
 * fiche d'atelier, et c'est déjà au four. Il cherche **ce qui arrive** : le
 * samedi à 3 800 pièces, le week-end à couvrir, la commande qui double une
 * ligne. D'où sept colonnes ÉGALES — le jour courant est marqué, pas privilégié
 * —, des quantités qui dominent le nom du produit, et **une seule colonne
 * teintée** : le pic. Teinter le pic, le jour courant et les week-ends rendrait
 * la grille illisible ; le pic gagne parce que c'est ce qu'on vient chercher.
 *
 * ## Ce que l'écran ne fait pas
 *
 * **Aucune saisie.** Le prévisionnel lit, il ne corrige pas : une quantité
 * fausse se corrige sur la commande. Un champ éditable ici créerait une seconde
 * source de vérité, et c'est celle-ci qu'on croirait.
 *
 * ⚠️ **Il porte pourtant UN geste depuis le 2026-09-13 — arrêter le plan.** Ce
 * n'est pas une entorse au paragraphe ci-dessus, et la distinction est tout le
 * sujet : arrêter ne CORRIGE aucun chiffre, il décide qu'une colonne cesse
 * d'être une prévision pour devenir un fait. C'est le geste que l'équipe fait
 * déjà — arrêter de prendre pour demain — et cet écran est le seul où l'on
 * regarde une journée en se demandant si elle est complète.
 *
 * 🔴 Il n'existait **nulle part**. La route de clôture était servie et testée,
 * et aucune interface ne l'appelait : le compte à produire restait donc vide en
 * exploitation, et la fiche d'atelier n'aurait jamais porté d'heure de tirage.
 * Une fonctionnalité entière ne manquait pas de code — elle manquait d'un
 * bouton.
 *
 * **Aucun montant**, comme la fiche d'atelier et le bon de livraison. Le contrat
 * n'en porte pas : il n'y a rien à laisser tomber par distraction.
 *
 * ## La plage vit dans l'URL
 *
 * `?from=` pour qu'un lien soit partageable — « regarde la semaine du 3 »
 * s'envoie, au lieu de se décrire. Elle est **glissante** : elle commence
 * aujourd'hui, pas lundi. Un fournil ne raisonne pas en semaine calendaire, il
 * raisonne en jours à couvrir.
 */
@Component({
  selector: 'app-previsionnel-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // 🔴 La classe suit la vue ouverte, et ELLE SEULE contraint la hauteur — cf.
  // le commentaire de `:host(.is-wall)` dans la feuille. Le dossier du jour
  // reste en flux.
  host: { '[class.is-wall]': "view() !== 'dossier'" },
  imports: [
    DayTrancheWall,
    DossierDuJour,
    ForecastTable,
    ReopenDay,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldSurfaceDirective,
  ],
  templateUrl: './previsionnel-page.html',
  styleUrl: './previsionnel-page.scss',
})
export class PrevisionnelPage {
  private readonly production = inject(ProductionService);
  private readonly workstations = inject(WorkstationsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /**
   * L'instant de la dernière lecture : le bouton du soir le compare à l'arrêt
   * automatique de sa journée. Relu avec la page, toutes les 60 secondes.
   */
  private readonly now = signal(new Date());

  protected readonly state = signal<LoadState>('loading');

  /**
   * La lecture affichée. **Pas dans l'URL**, contrairement à la plage : celle-ci
   * se partage (« regarde la semaine du 3 »), alors qu'une lecture est une posture
   * de lecture, et un lien qui ouvrirait le dossier d'un jour que son propre
   * sélecteur choisit dirait deux journées à la fois.
   */
  protected readonly view = signal<ForecastView>('matrix');

  /**
   * La journée du dossier — tenue par `DossierDuJour` (son `model`), liée ici en
   * `[(date)]` : un seul signal, que le titre lit. Le défaut est le sien.
   */
  protected readonly dossierDate = signal(defaultDossierDate());

  /** « Le tirage du mercredi 7 octobre ». */
  protected readonly dossierTitle = computed(
    () => `Le tirage du ${DOSSIER_DAY_LABEL.format(new Date(`${this.dossierDate()}T00:00:00`))}`,
  );

  /**
   * Le plan de la journée du dossier est-il arrêté, d'après ce que la page a
   * lu (fenêtre affichée et fenêtre d'aujourd'hui) ? `null` hors de ces deux
   * lectures : le dossier s'en remet alors au refus du serveur.
   */
  protected readonly dossierClosed = computed(() => this.planClosedOn(this.dossierDate()));

  /** Arrêté, ouvert, ou `null` = hors des deux fenêtres lues. */
  private planClosedOn(date: string): boolean | null {
    const day = [...(this.forecast()?.days ?? []), ...this.aheadDays()].find(
      (candidate) => candidate.date === date,
    );
    return day === undefined ? null : day.closed;
  }

  /**
   * La journée de la vue par tranche — **aujourd'hui** par défaut (Hugo,
   * 2026-11-02) : on y suit ce qui sort du four, et c'est la fournée de ce
   * matin. Le dossier, lui, garde « demain » : on le tire le soir. Son propre
   * signal : passer d'une vue à l'autre ne déplace pas l'autre journée.
   */
  protected readonly trancheDate = signal(isoDay(new Date()));

  /** Sous chaque colonne de la semaine : entrer dans la journée de ce jour. */
  protected readonly columnActions: readonly ForecastColumnAction[] = [
    { id: 'tranches', label: 'Par tranche horaire', icon: 'clock' },
    { id: 'dossier', label: 'Dossier du jour', icon: 'print' },
  ];

  protected enterDay(entry: ForecastColumnEntry): void {
    if (entry.action === 'dossier') {
      this.dossierDate.set(entry.key);
      this.view.set('dossier');
      return;
    }
    this.trancheDate.set(entry.key);
    this.view.set('tranches');
  }

  /** « La journée du mercredi 7 octobre, par tranche ». */
  protected readonly trancheTitle = computed(
    () =>
      `La journée du ${DOSSIER_DAY_LABEL.format(new Date(`${this.trancheDate()}T00:00:00`))}, par tranche`,
  );

  /** Le plan de la journée par tranche est-il arrêté, d'après ce que la page a lu ? */
  protected readonly trancheClosed = computed(() => this.planClosedOn(this.trancheDate()));

  /** Une journée en avant ou en arrière, dans la vue par tranche. */
  protected shiftTrancheDay(days: number): void {
    this.trancheDate.set(shiftDay(this.trancheDate(), days));
  }

  /** Le jour du poste, lu une fois : un écran de planning ne vit pas la nuit. */
  private readonly today = isoDay(new Date());

  /** La borne basse de la fenêtre — de l'URL si elle en porte une, sinon aujourd'hui. */
  protected readonly from = signal(
    this.route.snapshot.queryParamMap.get('from') ??
      (isPhone() ? rememberedDay(this.today) : null) ??
      this.today,
  );

  /** Le jour lu sur téléphone, retenu pour la prochaine ouverture. */
  protected readonly rememberDay = rememberDay;

  /** La matrice lue. Nommée `forecast` et non `view` : `view` est la lecture ouverte. */
  private readonly forecast = signal<ProductionForecastView | null>(null);
  /**
   * Le rangement des SKU de la matrice, demandé au serveur (plan des postes,
   * § 3.7) : par rayon en mode boutique, par poste en mode prod. `null` : rien
   * à ranger, ou la lecture a échoué (`shelvesLost`).
   */
  private readonly grouping = signal<ProductionGroupingView | null>(null);

  /**
   * 🔴 Le rangement ou les rayons n'ont-ils pas pu être lus ?
   *
   * Elle ne fait pas tomber l'écran — le prévisionnel reste juste sans eux —
   * mais elle ne peut pas passer en silence : chaque SKU tombe alors dans un
   * groupe « Rayon inconnu ».
   */
  protected readonly shelvesLost = signal(false);

  /** En mode prod, les postes n'ont pas pu être lus : la grille est rangée par rayon. */
  protected readonly workstationsLost = computed(
    () => this.grouping()?.workstationsKnown === false,
  );

  protected readonly rayons = computed(() => {
    const forecast = this.forecast();
    return forecast === null ? [] : forecastRayons(forecast, this.grouping());
  });

  protected readonly headers = computed(() => {
    const forecast = this.forecast();
    return forecast === null ? [] : forecastHeaders(forecast.days, forecast.peakDate, this.today);
  });

  /** Les jours, en colonnes de la table (`forecast-column.ts`). */
  protected readonly columns = computed(() => dayColumns(this.headers()));

  protected readonly footRows = DAY_FOOT_ROWS;

  protected readonly pieces = computed(() => totalOfRayons(this.rayons()));

  /**
   * **La journée qu'on peut arrêter ce soir** : la plus proche **à venir**,
   * encore ouverte, et qui porte au moins une commande.
   *
   * 🔴 **Aujourd'hui est écarté**, et ce n'est pas un détail de confort
   * (corrigé le 2026-09-13, vu à l'écran) : le geste du soir arrête le service
   * du LENDEMAIN. Arrêter la journée en cours figerait le compte à produire
   * d'une fournée déjà au four, et une commande arrivée dans l'après-midi n'y
   * entrerait plus — alors qu'elle est encore servable. La bande proposait
   * « le plan du dimanche 13 » un dimanche 13.
   *
   * ⚠️ Aujourd'hui revient depuis le 2026-10-06, mais en **rattrapage
   * seulement**, et par `dayToCatchUp` — pas par ici : le plan de mardi n'avait
   * pas été arrêté lundi soir, la bande proposait mercredi, et rien ne disait
   * l'oubli. Ce `computed` reste le geste du soir.
   *
   * La plus proche, parce que le geste du soir vise le service suivant. Et
   * jamais une journée vide : `close` refuse d'arrêter le néant
   * (`ProductionDayEmptyError`), donc proposer le bouton là serait proposer un
   * refus. Une journée à réassorts seuls n'est pas vide (R3a) : elle est
   * proposée (R3d). Naviguer d'une fenêtre à l'autre change la cible, ce qui rend toutes
   * les journées atteignables sans encombrer chaque colonne d'un bouton.
   *
   * `undefined` = rien à arrêter dans cette fenêtre, et la bande disparaît.
   */
  protected readonly dayToArrest = computed(() =>
    this.aheadHeaders().find(
      (header) =>
        header.date > this.today &&
        !header.closed &&
        (header.orderCount > 0 || header.resupplyUnits > 0),
    ),
  );

  /**
   * Le libellé du bouton **désactivé** quand rien n'est à arrêter (2026-10-06) :
   * le bouton reste à sa place sur toutes les fenêtres, pour que la ligne des
   * gestes ne bouge pas d'une page à l'autre. Si demain est déjà arrêté, il le
   * dit — c'est la réponse à la question qu'on se pose le soir.
   */
  /**
   * Le plan visé s'arrête-t-il encore tout seul, plus tard (Hugo, 2026-10-21 —
   * `arret-du-plan.md` §5) ? Alors le bouton le dit, désactivé : un
   * arrêt à la main avant l'heure limite est refusé par le serveur. L'instant
   * vient de la colonne (`closesAt`), calculé par le serveur.
   */
  protected readonly autoCloseAhead = computed(() => {
    const target = this.dayToArrest();
    if (target === undefined) {
      return null;
    }
    const day = this.aheadDays().find((candidate) => candidate.date === target.date);
    return autoCloseAheadLabel(day?.closesAt ?? null, this.now());
  });

  /**
   * En mode manuel, où en est la journée que le bouton vise : à partir de quand
   * elle s'arrête à la main, puis qu'elle attend, et l'heure du secours. Une
   * information, montrée à tout lecteur du plan ; `null` en automatique.
   */
  protected readonly manualArrest = computed(() => {
    const target = this.dayToArrest();
    const day = this.aheadDays().find((candidate) => candidate.date === target?.date);
    return day === undefined ? null : manualArrestLabel(day, this.now());
  });

  /** « la fournée de demain (commandes du mar. 3 nov.) » — cf. `batch-wording.ts`. */
  protected batchLabel(day: {
    readonly date: string;
    readonly weekday: string;
    readonly dayMonth: string;
  }): string {
    return batchWithOrders(day.date, this.today, day);
  }

  protected readonly nothingToArrestLabel = computed(() => {
    const tomorrow = this.aheadHeaders().find((header) => header.date > this.today);
    return tomorrow?.closed === true
      ? `${capitalized(batchWithOrders(tomorrow.date, this.today, tomorrow))} arrêtée`
      : 'Rien à arrêter';
  });

  /**
   * **La journée à rouvrir depuis la matrice** (Hugo, 2026-10-14) : la
   * prochaine après aujourd'hui, si elle est arrêtée — la même que celle que
   * le bouton désactivé dit « arrêtée ». Les autres se rouvrent depuis leur
   * dossier du jour.
   */
  protected readonly dayToReopen = computed(() => {
    const tomorrow = this.aheadHeaders().find((header) => header.date > this.today);
    return tomorrow?.closed === true ? tomorrow : undefined;
  });

  /** « jeudi 15 octobre », pour le dossier ouvert. */
  protected readonly dossierDayLabel = computed(() =>
    DOSSIER_DAY_LABEL.format(new Date(`${this.dossierDate()}T00:00:00`)),
  );

  /**
   * **La fenêtre qui commence aujourd'hui, lue à part** quand la fenêtre
   * affichée n'est pas elle (2026-10-06) : le rattrapage ET l'arrêt du soir
   * sont des gestes de PAGE, pas de fenêtre — naviguer vers une autre semaine
   * ne doit ni taire l'oubli, ni déplacer le bouton.
   *
   * `null` quand la fenêtre affichée est celle-là (la matrice la porte), tant
   * que rien n'est lu, ou quand la lecture a échoué : la relecture suivante
   * réessaie.
   */
  private readonly aheadRead = signal<readonly ProductionForecastDay[] | null>(null);

  /** Les journées d'aujourd'hui à aujourd'hui+6, quelle que soit la fenêtre affichée. */
  private readonly aheadDays = computed<readonly ProductionForecastDay[]>(() =>
    this.from() === this.today ? (this.forecast()?.days ?? []) : (this.aheadRead() ?? []),
  );

  private readonly aheadHeaders = computed(() =>
    forecastHeaders([...this.aheadDays()], null, this.today),
  );

  private readonly todayRead = computed(() =>
    this.aheadDays().find((candidate) => candidate.date === this.today),
  );

  /** Le plan d'aujourd'hui attend une personne, et le secours est à venir : pas un oubli. */
  protected readonly todayAwaits = computed(
    () => this.todayRead()?.manualArrest?.awaiting === true,
  );

  /** L'heure du secours du plan d'aujourd'hui, « mardi à 05:00 ». */
  protected readonly todayFallback = computed(() => {
    const day = this.todayRead();
    return day === undefined ? null : fallbackMoment(day);
  });

  protected readonly dayToCatchUp = computed(() => {
    const day = this.todayRead();
    if (
      day === undefined ||
      day.date !== this.today ||
      day.closed ||
      // En manuel, avant l'heure : rien n'est oublié, et l'arrêt serait refusé.
      (!this.todayAwaits() && manualArrestLabel(day, this.now()) !== null) ||
      (day.orderCount === 0 && day.resupplyUnits === 0)
    ) {
      return undefined;
    }
    return forecastHeaders([day], null, this.today)[0];
  });

  /**
   * **Arrêter le plan est un droit à part** — `production_count_stop:write`,
   * que la route de clôture exige depuis le 2026-10-06 (`arret-du-plan.md`,
   * « Les droits »), et non `production_plan`, qui ouvre l'écran. Sans lui,
   * aucun des deux boutons d'arrêt — ni celui du soir, ni celui du rattrapage —
   * n'est offert : ils mèneraient à un 403. L'alerte du rattrapage, elle,
   * reste : c'est un fait sur la journée, que tout lecteur du plan doit voir.
   */
  protected readonly canArrest = computed(() =>
    this.permissions.can('production_count_stop:write'),
  );

  /**
   * La journée dont on a ouvert la confirmation — sa date, pas un booléen.
   *
   * Une date et non `true` : la fenêtre se déplace pendant qu'on hésite, et un
   * booléen laisserait la confirmation ouverte sur une AUTRE journée que celle
   * qu'on regardait en l'ouvrant.
   */
  protected readonly arrestingDay = signal<string | null>(null);

  /** L'arrêt est en cours — le bouton attend le serveur plutôt que de mentir. */
  protected readonly arresting = signal(false);

  /**
   * Ce qui a empêché la dernière clôture. Le compte rendu d'une clôture
   * RÉUSSIE ne vit plus ici : c'est un toast qui nomme la journée (Hugo,
   * 2026-10-06) — un bandeau restait affiché sous le bouton suivant et
   * parlait de la journée d'avant (« 3 commandes inscrites » pour mardi, sous
   * « Arrêter le plan du mercredi »).
   */
  protected readonly arrestFailed = signal(false);

  /** « du 3 au 9 septembre » — la plage, dite comme on la dit. */
  protected readonly windowLabel = computed(() => {
    const headers = this.headers();
    const first = headers[0];
    const last = headers[headers.length - 1];
    return first === undefined || last === undefined
      ? ''
      : `du ${first.dayMonth} au ${last.dayMonth}`;
  });

  /** Le numéro de la dernière lecture partie : une réponse lente n'écrase pas une plus récente. */
  private readSeq = 0;

  constructor() {
    effect(() => {
      void this.load(this.from());
    });
    // 🔴 L'état d'une colonne dépend de l'HEURE autant que des données : la
    // journée passe `open` → `overdue` à l'heure d'alerte sans qu'aucune ligne
    // ne bouge, donc aucune version de journée ne le signalerait. Même mécanisme
    // que la fiche et le colisage, mais à la minute : le seuil est horaire, et
    // la matrice est plus lourde qu'une fiche.
    refreshWhileVisible(() => this.refresh(), FORECAST_REFRESH_MS);
  }

  /**
   * Relecture **silencieuse** : pas d'écran de chargement, rien de ce qui est
   * choisi ne bouge. Un échec garde la matrice affichée — elle sera relue à la
   * minute suivante.
   */
  protected async refresh(): Promise<void> {
    if (this.state() !== 'ready') {
      return;
    }
    const seq = ++this.readSeq;
    const from = this.from();
    try {
      const [forecast, ahead] = await Promise.all([
        this.production.forecast(from, windowEnd(from)),
        this.readAhead(from),
      ]);
      if (seq === this.readSeq) {
        this.now.set(new Date());
        this.forecast.set(forecast);
        this.aheadRead.set(ahead);
      }
    } catch {
      // Silencieux par construction : la lecture précédente reste juste à
      // l'heure près, et la prochaine relecture réessaie.
    }
  }

  /** Une fenêtre en avant ou en arrière — sept jours, pas une semaine calendaire. */
  protected shift(weeks: number): void {
    this.go(shiftDay(this.from(), weeks * FORECAST_DAYS));
  }

  /** Le champ date caché que l'icône calendrier ouvre. */
  private readonly datePicker = viewChild('datePicker', { read: ElementRef });

  /** Ouvre le calendrier natif du téléphone sur le champ date caché. */
  protected openDatePicker(): void {
    const field: unknown = this.datePicker()?.nativeElement;
    const input = field instanceof HTMLElement ? field.querySelector('input') : null;
    input?.showPicker();
  }

  /** Le jour choisi au calendrier ouvre la fenêtre qui commence ce jour-là. */
  protected pickDate(date: string): void {
    if (date === '') {
      return;
    }
    this.go(date);
  }

  /** Retour à la fenêtre glissante qui commence aujourd'hui. */
  protected backToToday(): void {
    this.go(this.today);
  }

  protected get atToday(): boolean {
    return this.from() === this.today;
  }

  /**
   * Déplace la fenêtre ET l'URL ensemble.
   *
   * `replaceUrl` : naviguer de fenêtre en fenêtre n'est pas une suite d'écrans,
   * et empiler dix entrées d'historique ferait du bouton « précédent » un
   * défilement à rebours dont on ne sortirait plus.
   */
  private go(from: string): void {
    this.from.set(from);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { from },
      replaceUrl: true,
    });
  }

  /**
   * **Arrête le plan** de la journée visée, puis relit.
   *
   * On relit plutôt que de rapiécer la colonne : la clôture fait basculer les
   * commandes hors de `placed` côté commerce, donc la source de ce chiffre
   * CHANGE au passage — une mise à jour locale afficherait la prévision d'avant
   * sous l'étiquette d'un fait.
   *
   * Le refus « déjà arrêtée » n'est pas une erreur ici : quelqu'un d'autre
   * vient de le faire, et la bonne réponse est de relire l'écran, pas de
   * montrer une panne à celui qui a appuyé une seconde trop tard.
   */
  protected async arrest(date: string): Promise<void> {
    this.arresting.set(true);
    this.arrestFailed.set(false);
    const named = this.aheadHeaders().find((header) => header.date === date);
    const plan =
      named === undefined
        ? 'La fournée'
        : capitalized(batchWithOrders(named.date, this.today, named));
    try {
      const closure = await this.production.closeDay(date);
      // Un CHIFFRE, jamais « c'est fait » : c'est la seule façon de voir qu'on
      // vient d'arrêter une journée à trois commandes quand on en attendait trente.
      if (closure.alreadyClosed) {
        this.notify.info(`${plan} : déjà arrêtée — rien n’a été recalculé.`);
      } else {
        const n = closure.absorbed;
        this.notify.success(
          `${plan} arrêtée : ${n} commande${n > 1 ? 's' : ''} inscrite${n > 1 ? 's' : ''}.`,
        );
      }
      await this.load();
    } catch {
      // Le détail du refus n'est pas affiché : les deux cas possibles — journée
      // vide, journée déjà arrêtée — sont l'un impossible ici (on ne propose
      // que des journées qui portent des commandes) et l'autre traité plus
      // haut. Ce qui reste est une panne, et elle se dit comme telle.
      this.arrestFailed.set(true);
    } finally {
      this.arresting.set(false);
      this.arrestingDay.set(null);
    }
  }

  /**
   * La fenêtre qui commence aujourd'hui, **seulement si ce n'est pas celle
   * affichée** : sinon la matrice la porte déjà, et une seconde requête
   * relirait les mêmes lignes. Un échec rend `null` : la bande se tait, le
   * bouton se désactive, l'écran reste.
   */
  private async readAhead(from: string): Promise<readonly ProductionForecastDay[] | null> {
    if (from === this.today) {
      return null;
    }
    try {
      return (await this.production.forecast(this.today, windowEnd(this.today))).days;
    } catch {
      return null;
    }
  }

  /**
   * Le rangement de ces SKU ; `null` s'il n'y a rien à ranger, `undefined` si
   * la lecture a échoué.
   */
  private async readGrouping(
    skus: readonly string[],
  ): Promise<ProductionGroupingView | null | undefined> {
    if (skus.length === 0) {
      return null;
    }
    try {
      return await this.workstations.grouping(skus);
    } catch {
      return undefined;
    }
  }

  protected async load(from: string = this.from()): Promise<void> {
    const seq = ++this.readSeq;
    this.state.set('loading');
    try {
      const [forecast, ahead] = await Promise.all([
        this.production.forecast(from, windowEnd(from)),
        this.readAhead(from),
      ]);
      // Le rangement des SKU affichés : une lecture ratée ne fait pas
      // disparaître le prévisionnel, mais elle se dit (`shelvesLost`).
      const grouping = await this.readGrouping(forecast.lines.map((line) => line.sku));
      if (seq !== this.readSeq) {
        return;
      }
      this.now.set(new Date());
      this.forecast.set(forecast);
      this.aheadRead.set(ahead);
      this.shelvesLost.set(grouping === undefined || grouping?.shelvesKnown === false);
      this.grouping.set(grouping ?? null);
      this.state.set('ready');
    } catch {
      if (seq === this.readSeq) {
        this.state.set('error');
      }
    }
  }
}
