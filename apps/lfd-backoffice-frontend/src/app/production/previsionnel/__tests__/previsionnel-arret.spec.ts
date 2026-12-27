import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import type {
  ProductionForecastManualArrest,
  ProductionForecastView,
  ProductionPlanClosure,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkstationsService } from '../../workstations.service';
import { shelfGrouping } from '../../__tests__/shelf-grouping-fixture';
import { PrevisionnelPage } from '../previsionnel-page';
import { NotifyService } from '../../../notify.service';
import { ProductionService } from '../../production.service';
import { PermissionsStore } from '../../../auth/permissions.store';

/**
 * **Arrêter le plan depuis le prévisionnel.**
 *
 * Le geste n'existait nulle part avant le 2026-09-13 : la route de clôture
 * était servie et testée, et aucune interface ne l'appelait. Ce qui s'éprouve
 * ici est donc ce que l'écran DÉCIDE — quelle journée il propose d'arrêter, et
 * ce qu'il dit quand ça a eu lieu — pas la clôture elle-même, qui a ses e2e.
 */

/**
 * Une journée **relative à maintenant**, `AAAA-MM-JJ` en heure locale.
 *
 * 🔴 Aucune date absolue dans une fixture (CLAUDE.md §5) : l'écran compare la
 * journée visée à SON aujourd'hui, donc un « 2026-09-14 » écrit en dur serait
 * vert jusqu'au 14 septembre et rouge le 15 — sans qu'une ligne de code ait
 * bougé, et sans que le diff explique rien.
 */
function dayIn(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const dayOfMonth = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${dayOfMonth}`;
}

/** Le libellé abrégé que la table écrit — « 14 sept. ». */
function dayMonthOf(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);
}

/** Un jour de la matrice, réduit à ce que le choix de la cible en lit. */
function day(
  date: string,
  options: {
    readonly closed?: boolean;
    readonly orderCount?: number;
    readonly resupplyUnits?: number;
    readonly closesAt?: string | null;
    readonly manualArrest?: ProductionForecastManualArrest;
  } = {},
): ProductionForecastView['days'][number] {
  return {
    date,
    totalUnits: 120,
    orderCount: options.orderCount ?? 4,
    resupplyUnits: options.resupplyUnits ?? 0,
    closed: options.closed ?? false,
    state: options.closed === true ? 'closed' : 'open',
    // Sans heure limite posée par défaut : rien n'arrête le plan seul, le bouton reste ouvert.
    closesAt: options.closesAt ?? null,
    ...(options.manualArrest === undefined ? {} : { manualArrest: options.manualArrest }),
  };
}

function forecast(days: ProductionForecastView['days']): ProductionForecastView {
  return { days, lines: [], peakDate: days[0]?.date ?? null, totalUnits: 0 };
}

/** Le droit que la route de clôture exige depuis le 2026-10-06. */
const ARREST: StaffPermission = 'production_count_stop:write';

/**
 * Les droits de qui regarde. Typée sur `PermissionsStore` : une permission mal
 * écrite ne compile pas, au lieu d'éprouver en silence un droit qui n'existe pas.
 *
 * Les cas de ce fichier parlent du geste d'arrêt, donc leurs montages tiennent
 * {@link ARREST} — sauf ceux qui éprouvent son absence.
 */
function grants(...granted: readonly StaffPermission[]): Pick<PermissionsStore, 'can'> {
  return { can: (permission) => granted.includes(permission) };
}

interface Harness {
  readonly page: PrevisionnelPage;
  readonly closeDay: ReturnType<typeof vi.fn>;
}

/**
 * Monte le VRAI gabarit, pour les cas qui portent sur ce qui est écrit à
 * l'écran. Un libellé ne se vérifie nulle part ailleurs : ni `tsc`, ni le build
 * AOT, ni un test sur l'instance ne lisent le texte d'un bouton.
 */
async function render(
  view: ProductionForecastView,
  granted: readonly StaffPermission[] = [ARREST],
): Promise<HTMLElement> {
  await mount(view, undefined, granted);
  const fixture = TestBed.createComponent(PrevisionnelPage);
  // L'effet du constructeur part à la première détection ET repose l'état sur
  // « lecture en cours » : on le laisse partir AVANT de rejouer le chargement,
  // sinon il écrase le nôtre juste après qu'on l'a attendu.
  fixture.detectChanges();
  // ⚠️ `whenStable()` ne suffit pas : le chargement part d'un `void this.load()`
  // dans le constructeur, et rien ne le suit en zoneless. On le rejoue pour
  // ATTENDRE dessus plutôt que d'espérer une microtâche — l'écran restait sur
  // « Lecture du prévisionnel… », donc sur zéro bouton, et le test passait en
  // affirmant l'absence de ce qu'il cherchait.
  await TestBed.runInInjectionContext(() => fixture.componentInstance['load']());
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** Les toasts de la page, observés : le compte rendu d'un arrêt part là (2026-10-06). */
const toasts = { success: vi.fn(), info: vi.fn(), error: vi.fn() };

async function mount(
  view: ProductionForecastView,
  closure: ProductionPlanClosure | Error = {
    date: dayIn(1),
    absorbed: 14,
    alreadyClosed: false,
    closedAt: new Date().toISOString(),
  },
  granted: readonly StaffPermission[] = [ARREST],
): Promise<Harness> {
  const closeDay = vi.fn(async () => {
    if (closure instanceof Error) {
      throw closure;
    }
    return closure;
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: ProductionService,
        useValue: { forecast: async () => view, closeDay },
      },
      {
        provide: WorkstationsService,
        useValue: { grouping: async (skus: readonly string[]) => shelfGrouping(skus, []) },
      },
      { provide: NotifyService, useValue: toasts },
      { provide: PermissionsStore, useValue: grants(...granted) },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new PrevisionnelPage());
  await TestBed.runInInjectionContext(() => page['load']());
  return { page, closeDay };
}

describe('le prévisionnel — arrêter le plan', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    toasts.success.mockClear();
    toasts.info.mockClear();
    toasts.error.mockClear();
  });

  /**
   * 🔴 **Aujourd'hui est écarté même grand ouvert et plein de commandes.**
   *
   * Le geste du soir arrête le service du LENDEMAIN. Arrêter la journée en
   * cours figerait le compte à produire d'une fournée déjà au four, et une
   * commande de l'après-midi n'y entrerait plus alors qu'elle est encore
   * servable. La bande proposait « le plan du dimanche 13 » un dimanche 13.
   */
  it('écarte AUJOURD’HUI et vise la journée ouverte suivante', async () => {
    const { page } = await mount(
      forecast([
        // Ouverte, et la mieux fournie de la semaine : elle ne doit PAS gagner.
        day(dayIn(0), { orderCount: 99 }),
        day(dayIn(1)),
        day(dayIn(2)),
      ]),
    );

    expect(page['dayToArrest']()?.date).toBe(dayIn(1));
  });

  /**
   * 🔴 La clôture REFUSE d'arrêter une journée vide
   * (`ProductionDayEmptyError`, 409). Proposer le bouton là serait proposer un
   * refus — et celui qui l'appuierait chercherait la panne dans le réseau.
   */
  it('saute une journée sans commande plutôt que de proposer un refus', async () => {
    const { page } = await mount(
      forecast([day(dayIn(1), { orderCount: 0 }), day(dayIn(2), { orderCount: 2 })]),
    );

    expect(page['dayToArrest']()?.date).toBe(dayIn(2));
  });

  /** R3d : le serveur arrête une journée à réassorts seuls depuis R3a. */
  it('propose une journée sans commande mais à réassorts', async () => {
    const { page } = await mount(
      forecast([
        day(dayIn(1), { orderCount: 0, resupplyUnits: 18 }),
        day(dayIn(2), { orderCount: 2 }),
      ]),
    );

    expect(page['dayToArrest']()?.date).toBe(dayIn(1));
  });

  it('ne propose rien quand toute la fenêtre est arrêtée', async () => {
    const { page } = await mount(
      forecast([day(dayIn(0), { closed: true }), day(dayIn(1), { closed: true })]),
    );

    expect(page['dayToArrest']()).toBeUndefined();
  });

  /**
   * 🔴 **Le bouton nomme sa journée** (décidé le 2026-09-13).
   *
   * On le presse en regardant une semaine entière, et il agit presque toujours
   * sur DEMAIN — pas sur la colonne qu'on a sous les yeux. « Arrêter le plan »
   * tout court laissait deviner laquelle, le soir, vite fait. Se tromper de
   * journée fige le mauvais compte à produire, et un compte figé ne se
   * recalcule pas.
   */
  it('écrit la journée visée SUR le bouton, pas seulement au-dessus', async () => {
    const el = await render(forecast([day(dayIn(0), { closed: true }), day(dayIn(1))]));

    const bouton = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Arrêter la fournée'),
    );
    expect(bouton).toBeDefined();
    expect(bouton?.textContent?.trim()).toContain('Arrêter la fournée');
    // La date, et pas seulement les mots : c'est elle qui manquait.
    expect(bouton?.textContent).toContain(dayMonthOf(1));
  });

  /** Le compte rendu est un CHIFFRE, jamais « c'est fait » — la grammaire du dépôt. */
  it('dit combien de commandes viennent d’entrer au plan', async () => {
    const { page, closeDay } = await mount(forecast([day(dayIn(1))]));

    await page['arrest'](dayIn(1));

    expect(closeDay).toHaveBeenCalledWith(dayIn(1));
    expect(toasts.success).toHaveBeenCalledWith(expect.stringContaining('14 commandes inscrites'));
    expect(page['arrestFailed']()).toBe(false);
  });

  /**
   * Une journée déjà arrêtée n'est PAS une panne : quelqu'un d'autre vient de
   * le faire, et la réponse du serveur le dit (`alreadyClosed`) au lieu
   * d'échouer. Montrer une erreur à celui qui a appuyé une seconde trop tard
   * l'enverrait chercher un problème qui n'existe pas.
   */
  it('traite « déjà arrêtée » comme une information, pas comme un échec', async () => {
    const { page } = await mount(forecast([day(dayIn(1))]), {
      date: dayIn(1),
      absorbed: 3,
      alreadyClosed: true,
      closedAt: new Date().toISOString(),
    });

    await page['arrest'](dayIn(1));

    expect(page['arrestFailed']()).toBe(false);
    expect(toasts.info).toHaveBeenCalledWith(expect.stringContaining('déjà arrêté'));
  });

  it('dit la panne sans prétendre que quelque chose a été figé', async () => {
    const { page } = await mount(forecast([day(dayIn(1))]), new Error('réseau'));

    await page['arrest'](dayIn(1));

    expect(page['arrestFailed']()).toBe(true);
    expect(toasts.success).not.toHaveBeenCalled();
  });

  /**
   * La confirmation se referme quoi qu'il arrive. Sans ça, un échec laisserait
   * une confirmation ouverte sur une journée dont l'écran vient de dire qu'elle
   * n'a pas bougé — et le second appui viserait un état inconnu.
   */
  it('referme la confirmation même quand l’arrêt échoue', async () => {
    const { page } = await mount(forecast([day(dayIn(1))]), new Error('réseau'));
    page['arrestingDay'].set(dayIn(1));

    await page['arrest'](dayIn(1));

    expect(page['arrestingDay']()).toBeNull();
    expect(page['arresting']()).toBe(false);
  });

  describe('le rattrapage du plan du jour', () => {
    /**
     * Régression : un plan du jour oublié la veille n'était plus proposé — la
     * bande sautait à demain et rien ne disait l'oubli (vu le 2026-10-06).
     */
    it('un plan du jour oublié la veille n’était plus proposé', async () => {
      const el = await render(forecast([day(dayIn(0)), day(dayIn(1))]));

      const texte = el.textContent ?? '';
      expect(texte).toContain('n’a pas été arrêtée hier soir');
      // Le jour des commandes se dit dans la phrase ; le bouton dit « ce matin ».
      expect(texte).toContain(dayMonthOf(0));
      const bouton = [...el.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('de ce matin'),
      );
      expect(bouton).toBeDefined();
    });

    it('ne propose pas le rattrapage quand aujourd’hui est déjà arrêté', async () => {
      const { page } = await mount(forecast([day(dayIn(0), { closed: true }), day(dayIn(1))]));

      expect(page['dayToCatchUp']()).toBeUndefined();
    });

    it('ne propose pas le rattrapage d’une journée du jour sans commande', async () => {
      const { page } = await mount(forecast([day(dayIn(0), { orderCount: 0 })]));

      expect(page['dayToCatchUp']()).toBeUndefined();
    });

    it('ne propose jamais une journée passée restée ouverte', async () => {
      const { page } = await mount(forecast([day(dayIn(-1)), day(dayIn(1))]));

      expect(page['dayToCatchUp']()).toBeUndefined();
      expect(page['dayToArrest']()?.date).toBe(dayIn(1));
    });

    it('montre le rattrapage AU-DESSUS de la bande du soir', async () => {
      const el = await render(forecast([day(dayIn(0)), day(dayIn(1))]));

      const boutons = [...el.querySelectorAll('button')]
        .map((b) => b.textContent?.trim() ?? '')
        .filter((t) => t.startsWith('Arrêter la fournée'));
      expect(boutons).toHaveLength(2);
      // Régression du 2026-11-02 : « le plan du lun. » se lisait « fait lundi »
      // et faisait croire, à 7 h, qu'on arrêtait la production de mardi.
      expect(boutons[0]).toBe('Arrêter la fournée de ce matin');
      expect(boutons[1]).toContain('la fournée de demain');
      expect(boutons[1]).toContain(dayMonthOf(1));
    });

    it('arrête le rattrapage avec la date du jour', async () => {
      const { page, closeDay } = await mount(forecast([day(dayIn(0)), day(dayIn(1))]));

      await page['arrest'](page['dayToCatchUp']()?.date ?? '');

      expect(closeDay).toHaveBeenCalledWith(dayIn(0));
    });
  });

  /**
   * Le rattrapage est une alerte de PAGE (2026-10-06) : naviguer vers une
   * autre semaine faisait disparaître la bande, alors que l'oubli restait.
   */
  describe('le rattrapage hors de la fenêtre affichée', () => {
    async function mountAway(
      offset: number,
      todayClosed: boolean,
      tomorrow: { readonly closed?: boolean; readonly orderCount?: number } = {},
    ): Promise<{ page: PrevisionnelPage; closeDay: ReturnType<typeof vi.fn>; el: HTMLElement }> {
      let closed = todayClosed;
      const forecastCall = vi.fn(async (from: string, to: string) =>
        // La fenêtre qui commence aujourd'hui, lue à part de la fenêtre affichée.
        from === dayIn(0) && to === dayIn(6)
          ? forecast([day(dayIn(0), { closed }), day(dayIn(1), tomorrow)])
          : forecast([day(dayIn(offset)), day(dayIn(offset + 1))]),
      );
      const closeDay = vi.fn(async (date: string) => {
        closed = true;
        return { date, absorbed: 5, alreadyClosed: false, closedAt: new Date().toISOString() };
      });
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: ProductionService, useValue: { forecast: forecastCall, closeDay } },
          {
            provide: WorkstationsService,
            useValue: { grouping: async (skus: readonly string[]) => shelfGrouping(skus, []) },
          },
          { provide: PermissionsStore, useValue: grants(ARREST) },
        ],
      });
      const fixture = TestBed.createComponent(PrevisionnelPage);
      const page = fixture.componentInstance;
      page['from'].set(dayIn(offset));
      // L'effet du constructeur part ici et repose « lecture en cours » : on le
      // laisse partir AVANT de rejouer le chargement qu'on attend.
      fixture.detectChanges();
      await TestBed.runInInjectionContext(() => page['load']());
      fixture.detectChanges();
      return { page, closeDay, el: fixture.nativeElement as HTMLElement };
    }

    it('visible sur la semaine suivante quand aujourd’hui est ouvert avec commandes', async () => {
      const { el } = await mountAway(7, false);
      expect(el.textContent).toContain('n’a pas été arrêtée hier soir');
      expect(el.textContent).toContain(dayMonthOf(0));
    });

    it('visible sur la semaine précédente', async () => {
      const { el } = await mountAway(-7, false);
      expect(el.textContent).toContain('n’a pas été arrêtée hier soir');
    });

    it('absent quand aujourd’hui est arrêté', async () => {
      const { page, el } = await mountAway(7, true);
      expect(page['dayToCatchUp']()).toBeUndefined();
      expect(el.textContent).not.toContain('n’a pas été arrêtée hier soir');
    });

    it('l’arrêt depuis une autre semaine vise aujourd’hui et éteint la bande', async () => {
      const { page, closeDay } = await mountAway(7, false);
      await page['arrest'](page['dayToCatchUp']()?.date ?? '');
      expect(closeDay).toHaveBeenCalledWith(dayIn(0));
      expect(page['dayToCatchUp']()).toBeUndefined();
    });
  });

  /**
   * Le bouton du soir est un geste de PAGE (Hugo, 2026-10-06) : il garde sa
   * place sur toutes les fenêtres, actif s'il y a une journée à arrêter dans
   * celle qui commence aujourd'hui, désactivé sinon.
   */
  describe('le bouton du soir sur toutes les fenêtres', () => {
    function arrestButton(el: HTMLElement): HTMLButtonElement | undefined {
      return [...el.querySelectorAll<HTMLButtonElement>('button.pv-arrest')][0];
    }

    async function mountOn(
      offset: number,
      tomorrow: { readonly closed?: boolean; readonly orderCount?: number },
    ): Promise<{ page: PrevisionnelPage; closeDay: ReturnType<typeof vi.fn>; el: HTMLElement }> {
      const forecastCall = vi.fn(async (from: string, to: string) =>
        from === dayIn(0) && to === dayIn(6)
          ? forecast([day(dayIn(0), { closed: true }), day(dayIn(1), tomorrow)])
          : forecast([day(dayIn(offset), { orderCount: 0 })]),
      );
      const closeDay = vi.fn(async (date: string) => ({
        date,
        absorbed: 5,
        alreadyClosed: false,
        closedAt: new Date().toISOString(),
      }));
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: ProductionService, useValue: { forecast: forecastCall, closeDay } },
          {
            provide: WorkstationsService,
            useValue: { grouping: async (skus: readonly string[]) => shelfGrouping(skus, []) },
          },
          { provide: PermissionsStore, useValue: grants(ARREST) },
        ],
      });
      const fixture = TestBed.createComponent(PrevisionnelPage);
      const page = fixture.componentInstance;
      page['from'].set(dayIn(offset));
      fixture.detectChanges();
      await TestBed.runInInjectionContext(() => page['load']());
      fixture.detectChanges();
      return { page, closeDay, el: fixture.nativeElement as HTMLElement };
    }

    it.each([7, -7])(
      'actif sur la fenêtre décalée de %i jours quand demain est ouvert',
      async (offset) => {
        const { el } = await mountOn(offset, {});
        const bouton = arrestButton(el);
        expect(bouton?.disabled).toBe(false);
        expect(bouton?.textContent).toContain('Arrêter la fournée');
        expect(bouton?.textContent).toContain(dayMonthOf(1));
      },
    );

    it('désactivé, « Rien à arrêter », quand aucune journée n’a de commande', async () => {
      const { el } = await mountOn(7, { orderCount: 0 });
      const bouton = arrestButton(el);
      expect(bouton?.disabled).toBe(true);
      expect(bouton?.textContent?.trim()).toBe('Rien à arrêter');
    });

    it('désactivé, nomme le plan de demain quand il est déjà arrêté', async () => {
      const { el } = await mountOn(7, { closed: true });
      const bouton = arrestButton(el);
      expect(bouton?.disabled).toBe(true);
      expect(bouton?.textContent).toContain('arrêté');
      expect(bouton?.textContent).toContain(dayMonthOf(1));
    });

    it('l’arrêt depuis une autre semaine clôt demain', async () => {
      const { page, closeDay } = await mountOn(7, {});
      await page['arrest'](page['dayToArrest']()?.date ?? '');
      expect(closeDay).toHaveBeenCalledWith(dayIn(1));
    });
  });

  /**
   * Arrêter le plan est un droit à part depuis le 2026-10-06 :
   * `production_count_stop:write`, et non `production_plan`, qui ouvre l'écran.
   */
  describe('le droit d’arrêter le plan', () => {
    /** Les deux boutons d'arrêt de l'écran, d'après ce qui est écrit dessus. */
    function arrestButtons(el: HTMLElement): readonly string[] {
      return [...el.querySelectorAll('button')]
        .map((b) => b.textContent?.trim() ?? '')
        .filter((t) => t.startsWith('Arrêter la fournée'));
    }

    it('montre les deux boutons d’arrêt à qui tient production_count_stop:write', async () => {
      const el = await render(forecast([day(dayIn(0)), day(dayIn(1))]), [ARREST]);

      expect(arrestButtons(el)).toHaveLength(2);
    });

    /** Régression (audit F1, 2026-10-07) : tout lecteur du plan voyait le geste, et la route rendait 403. */
    it('ne montre aucun bouton d’arrêt à qui lit le plan sans le droit de l’arrêter', async () => {
      const el = await render(forecast([day(dayIn(0)), day(dayIn(1))]), []);

      expect(arrestButtons(el)).toEqual([]);
      expect(el.querySelector('button.pv-arrest')).toBeNull();
      // L'oubli reste dit : c'est un fait sur la journée, pas un geste.
      expect(el.textContent).toContain('n’a pas été arrêtée hier soir');
    });

    it('sans le droit, pas même le bouton du soir désactivé', async () => {
      const el = await render(
        forecast([day(dayIn(0), { closed: true }), day(dayIn(1), { closed: true })]),
        [],
      );

      expect(el.querySelector('button.pv-arrest')).toBeNull();
    });
  });

  /**
   * L'état bascule `open` → `overdue` à l'heure d'alerte sans qu'aucune donnée
   * ne change : seule une relecture périodique peut le montrer.
   */
  describe('la relecture périodique', () => {
    it('relit en silence et fait passer la colonne en alerte', async () => {
      let served = forecast([day(dayIn(1))]);
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: ProductionService, useValue: { forecast: async () => served } },
          {
            provide: WorkstationsService,
            useValue: { grouping: async (skus: readonly string[]) => shelfGrouping(skus, []) },
          },
        ],
      });
      const page = TestBed.runInInjectionContext(() => new PrevisionnelPage());
      await TestBed.runInInjectionContext(() => page['load']());
      expect(page['headers']()[0]?.tone).toBeNull();

      served = forecast([{ ...day(dayIn(1)), state: 'overdue' }]);
      const refreshing = page['refresh']();
      expect(page['state']()).toBe('ready');
      await refreshing;

      expect(page['headers']()[0]?.tone).toBe('overdue');
      expect(page['headers']()[0]?.stateLabel).toBe('Plan non arrêté');
    });
  });

  /**
   * Depuis le 2026-10-21 (`arret-du-plan.md` §5), le plan s'arrête tout
   * seul à l'heure limite générale, et un arrêt à la main avant est refusé :
   * l'écran ne propose rien avant l'heure (Hugo, 2026-11-25).
   */
  describe('le bouton du soir et l’arrêt automatique', () => {
    const HOUR = 60 * 60 * 1000;

    function arrestText(el: HTMLElement): string {
      return el.querySelector('button.pv-arrest')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    }

    it('avant l’heure limite, ne montre aucun bouton d’arrêt', async () => {
      const later = new Date(Date.now() + 3 * HOUR).toISOString();
      const el = await render(
        forecast([day(dayIn(0), { closed: true }), day(dayIn(1), { closesAt: later })]),
      );

      expect(el.querySelector('button.pv-arrest')).toBeNull();
    });

    it('l’heure limite passée, propose l’arrêt à la main — sans « maintenant (avant …) »', async () => {
      const earlier = new Date(Date.now() - HOUR).toISOString();
      const el = await render(
        forecast([day(dayIn(0), { closed: true }), day(dayIn(1), { closesAt: earlier })]),
      );

      expect(el.querySelector('[data-auto-close-ahead]')).toBeNull();
      expect(arrestText(el)).toContain(dayMonthOf(1));
      expect(arrestText(el)).not.toContain('avant');
    });
  });

  /** Une personne arrête, le secours rattrape l'oubli. */
  describe('le plan qui s’arrête à la main', () => {
    const HOUR = 60 * 60 * 1000;
    const at = (hours: number): string => new Date(Date.now() + hours * HOUR).toISOString();
    const statusOf = (el: HTMLElement): string =>
      el.querySelector('[data-manual-arrest]')?.textContent?.trim() ?? '';

    it('avant l’heure, dit à partir de quand, sans bouton', async () => {
      const el = await render(
        forecast([
          day(dayIn(0), { closed: true }),
          day(dayIn(1), {
            closesAt: at(3),
            manualArrest: { awaiting: false, fallbackAt: at(9) },
          }),
        ]),
      );

      expect(statusOf(el)).toMatch(/^À arrêter à la main, à partir de /u);
      expect(el.querySelector('button.pv-arrest')).toBeNull();
    });

    it('l’heure passée, propose l’arrêt et dit le secours, même sans le droit d’arrêter', async () => {
      const waiting = forecast([
        day(dayIn(0), { closed: true }),
        day(dayIn(1), { closesAt: at(-1), manualArrest: { awaiting: true, fallbackAt: at(5) } }),
      ]);
      const el = await render(waiting);
      expect(statusOf(el)).toMatch(/^À arrêter\. Arrêt de secours /u);
      expect(el.querySelector('button.pv-arrest')).not.toBeNull();

      TestBed.resetTestingModule();
      const reader = await render(waiting, []);
      expect(statusOf(reader)).toMatch(/^À arrêter\./u);
      expect(reader.querySelector('button.pv-arrest')).toBeNull();
    });

    it('après minuit, le plan du jour qui attend se dit sans alerte, avec son geste', async () => {
      const el = await render(
        forecast([
          day(dayIn(0), { closesAt: at(-3), manualArrest: { awaiting: true, fallbackAt: at(2) } }),
        ]),
      );
      const band = el.querySelector('.pv-catch-up');

      expect(band?.textContent).toContain('est à arrêter');
      expect(band?.textContent).toContain('Arrêt de secours');
      expect(band?.textContent).not.toContain('n’a pas été arrêtée hier soir');
      expect(band?.querySelector('button')?.textContent?.trim()).toBe(
        'Arrêter la fournée de ce matin',
      );
    });

    it('le secours passé, l’oubli redevient une alerte', async () => {
      const el = await render(
        forecast([
          day(dayIn(0), {
            closesAt: at(-9),
            manualArrest: { awaiting: false, fallbackAt: at(-2) },
          }),
        ]),
      );

      expect(el.querySelector('.pv-catch-up')?.textContent).toContain(
        'n’a pas été arrêtée hier soir',
      );
    });

    it('en automatique, n’ajoute aucune phrase', async () => {
      const el = await render(forecast([day(dayIn(1), { closesAt: at(3) })]));

      expect(el.querySelector('[data-manual-arrest]')).toBeNull();
    });
  });
});
