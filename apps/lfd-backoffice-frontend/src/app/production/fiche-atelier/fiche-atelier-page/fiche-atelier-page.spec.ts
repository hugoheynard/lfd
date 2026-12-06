import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  SHELF_LABEL_UNKNOWN,
  UNSHELVED_WORKSHOP_GROUP_KEY,
  WORKSTATION_GROUP_KEY_PREFIX,
  type ProductionWorksheetView,
  type StaffNavPreferencesPatch,
  type WorkshopGroup,
  type WorkshopLine,
} from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { type VersionWatch, VersionWatcher } from '../../../shared/version/version-watcher';
import { PermissionsStore } from '../../../auth/permissions.store';
import { StaffPrefsService } from '../../../shared/staff-prefs/staff-prefs.service';
import { dayLabelOf } from '../../worksheet-day';
import { BatchShortcutsService } from '../../batch-shortcuts.service';
import { WorksheetService } from '../../worksheet.service';
import { FicheAtelier } from './fiche-atelier-page';
import { WorkshopClock } from '../state/workshop-clock';
import { WorkshopDayReader } from '../state/workshop-day.reader';
import { WorkshopGestures } from '../state/workshop-gestures';
import { WorkshopOutbox } from '../outbox/workshop-outbox';
import { WorkshopQueueReplay } from '../outbox/workshop-queue-replay';
import { WorkshopShortcutsReader } from '../state/workshop-shortcuts.reader';
import { WorkshopKeypadOpener } from '../openers/workshop-keypad-opener';
import { WorkshopProblemOpener } from '../openers/workshop-problem-opener';

/**
 * Le veilleur de journée, doublé : il garde la relecture que l'écran lui
 * confie, et le test la déclenche comme le ferait une version qui bouge.
 */
const watched: VersionWatch[] = [];
const fakeWatcher = {
  watch: (spec: VersionWatch): void => {
    watched.push(spec);
  },
};

/**
 * Ce que ces cas tiennent, et que ni `tsc` ni le build AOT ne peuvent dire :
 *
 * - 🔴 **l'écran ne calcule rien** : fiches, listes et chiffres sont servis
 *   (`groups`), écrits à la main ici — le test ne réimplémente pas le groupement,
 *   et un chiffre incohérent s'affiche tel quel ;
 * - 🔴 **la journée et son mot viennent du serveur** : les dates des fixtures
 *   sont absolues À DESSEIN, l'écran ne les compare plus à l'horloge du poste ;
 * - une fournée part avec son ULID, la ligne est désarmée pendant l'envoi, et
 *   elle change de liste à la relecture qui suit ; un refus se DIT ;
 * - les quatre états passent par fold ; aucun prix, aucun nom de client.
 */

const DAY = '2026-09-15';
const NEXT_DAY = '2026-09-16';

function line(over: Partial<WorkshopLine> = {}): WorkshopLine {
  const base = {
    sku: 'BAG',
    productName: 'Baguette tradition',
    quantity: 160,
    saleUnit: 'piece' as const,
    containerLabel: '4 tourneuses',
    done: false,
    initials: null,
    doneAt: null,
    ...over,
  };
  // Les champs des fournées (contrat du 2026-09-28), cohérents avec `done`.
  return {
    produced: base.done ? base.quantity : 0,
    remaining: base.done ? 0 : base.quantity,
    surplus: 0,
    batches: [],
    container: { unitsPerContainer: 40, singular: 'tourneuse' },
    ...base,
  };
}

const SEIGLE = line({ sku: 'SEI', productName: 'Pain de seigle', quantity: 30 });
const BAGUETTE_DONE = line({ done: true, initials: 'MJ', doneAt: `${DAY}T04:30:00` });

/** Des familles opaques, telles que le référentiel les livre : un id, un nom, un rang. */
const VIENNOISERIES = { id: 'fam_01J9V1', name: 'Viennoiseries', position: 1 };
const PAINS = { id: 'fam_01J9P2', name: 'Pains', position: 2 };

/** Le rayon des pains, rien de coché. */
function painTodo(): WorkshopGroup {
  return {
    key: PAINS.id,
    family: PAINS,
    category: null,
    label: 'Pains',
    lineCount: 2,
    doneCount: 0,
    totalUnits: 190,
    remainingUnits: 190,
    doneUnits: 0,
    lines: [line(), SEIGLE],
    pending: [line(), SEIGLE],
    done: [],
  };
}

/** Le même rayon, la baguette sortie — tel que le serveur le rend après la coche. */
function painBaguetteDone(): WorkshopGroup {
  return {
    ...painTodo(),
    doneCount: 1,
    remainingUnits: 30,
    doneUnits: 160,
    lines: [BAGUETTE_DONE, SEIGLE],
    pending: [SEIGLE],
    done: [BAGUETTE_DONE],
  };
}

function sheet(over: Partial<ProductionWorksheetView> = {}): ProductionWorksheetView {
  const groups = over.groups ?? [painTodo()];
  return {
    date: DAY,
    generatedAt: `${DAY}T04:05:00`,
    retakenAt: null,
    lines: [],
    drift: null,
    groups,
    shelvesKnown: true,
    relativeDay: 'today',
    ...over,
  };
}

/** Une fournée telle que le service l'a reçue. */
interface SentBatch {
  readonly date: string;
  readonly sku: string;
  readonly id: string;
  readonly quantity: number;
  readonly initials: string;
}

class FakeWorksheetService {
  /** Ce que sert `current()`. `null` = la lecture échoue. */
  view: ProductionWorksheetView | null = sheet();
  reads = 0;
  readonly batches: SentBatch[] = [];
  readonly cancels: { readonly date: string; readonly id: string }[] = [];
  /** Ce que le serveur répond aux gestes — `null` = il les accepte. */
  writeError: unknown = null;
  /** Retenir les réponses, pour éprouver ce qui se passe PENDANT un envoi ou une lecture. */
  holdWrites = false;
  holdReads = false;
  private readonly heldWrites: (() => void)[] = [];
  private readonly heldReads: (() => void)[] = [];

  async current(): Promise<ProductionWorksheetView> {
    this.reads += 1;
    // La réponse est prise AU DÉPART : une lecture retenue rend l'état d'alors.
    const served = this.view;
    if (this.holdReads) {
      await new Promise<void>((resolve) => this.heldReads.push(resolve));
    }
    if (served === null) {
      throw new Error('lecture refusée');
    }
    return served;
  }

  async retake(): Promise<void> {
    // Rien : le retirage n'est pas éprouvé ici.
  }

  async recordBatch(
    date: string,
    sku: string,
    id: string,
    payload: { quantity: number; initials: string },
  ): Promise<void> {
    this.batches.push({ date, sku, id, ...payload });
    await this.answer();
  }

  async cancelBatch(date: string, id: string): Promise<void> {
    this.cancels.push({ date, id });
    await this.answer();
  }

  /** « Fait » : la journée, le SKU et la clé d'intention reçus. */
  readonly dones: { readonly date: string; readonly sku: string; readonly key: string }[] = [];

  async markDone(date: string, sku: string, key: string): Promise<void> {
    this.dones.push({ date, sku, key });
    await this.answer();
  }

  releaseWrites(): void {
    for (const resolve of this.heldWrites.splice(0)) {
      resolve();
    }
  }

  private async answer(): Promise<void> {
    if (this.holdWrites) {
      await new Promise<void>((resolve) => this.heldWrites.push(resolve));
    }
    if (this.writeError !== null) {
      throw this.writeError;
    }
  }

  releaseReads(): void {
    for (const resolve of this.heldReads.splice(0)) {
      resolve();
    }
  }
}

class FakePrefs {
  remembered: StaffNavPreferencesPatch[] = [];
  category: string | null = null;

  async worksheetCategory(): Promise<string | null> {
    return this.category;
  }

  async remember(patch: StaffNavPreferencesPatch): Promise<void> {
    this.remembered.push(patch);
  }
}

const ME = { firstName: 'Marie', lastName: 'Jost' };

/** 7 h 56 — l'heure figée de la maquette. */
const NOW = 7 * 60 + 56;

/** Le pavé doublé : il retient le préremplissage, et rend `answer`. */
const keypad = {
  presets: [] as number[],
  answer: null as number | null,
  openFor(_line: WorkshopLine, preset: number): Promise<number | null> {
    this.presets.push(preset);
    return Promise.resolve(this.answer);
  },
};

/** Le panneau rouge doublé : il retient la ligne ouverte, et rend `answer`. */
const problemPanel = {
  opened: [] as { readonly date: string; readonly sku: string }[],
  answer: false,
  openFor(date: string, opened: WorkshopLine): Promise<boolean> {
    this.opened.push({ date, sku: opened.sku });
    return Promise.resolve(this.answer);
  },
};

/** Les raccourcis servis, et le compte des lectures : une pour toute la fiche (S2). */
let shortcutReads = 0;

let api: FakeWorksheetService;
let prefs: FakePrefs;

/** Un tour de boucle : la réponse du service double arrive dans une promesse. */
async function settle(fixture: ComponentFixture<FicheAtelier>): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

/** Bascule la fiche sur une de ses deux lectures, par la bascule de l'écran. */
async function chooseView(
  fixture: ComponentFixture<FicheAtelier>,
  view: 'product' | 'slot',
): Promise<void> {
  (fixture.nativeElement as HTMLElement)
    .querySelectorAll<HTMLElement>('.fa-view [role="radio"]')
    [view === 'product' ? 0 : 1]?.click();
  await settle(fixture);
}

/**
 * Ouvre la fiche. Elle s'ouvre par tranche ; la plupart des tests éprouvent les
 * lignes, et passent donc en vue produit — `view: 'slot'` garde la vue d'ouverture.
 */
async function render(
  view: 'product' | 'slot' = 'product',
): Promise<{ fixture: ComponentFixture<FicheAtelier>; el: HTMLElement }> {
  const fixture = TestBed.createComponent(FicheAtelier);
  fixture.detectChanges();
  // Un tour de boucle, et non `whenStable()` : la lecture part dans une promesse
  // que le runtime zoneless ne compte pas comme une tâche en attente.
  await settle(fixture);
  if (view === 'product') {
    await chooseView(fixture, 'product');
  }
  return { fixture, el: fixture.nativeElement };
}

// La baguette est cherchée par son NOM, pas par sa place : cochée, elle passe
// de la liste en cours au rail des faites.
const baguette = (el: HTMLElement): Element | undefined =>
  [...el.querySelectorAll('app-worksheet-line')].find((node) =>
    (node.textContent ?? '').includes('Baguette tradition'),
  );

const premiere = (el: HTMLElement): boolean => baguette(el)?.classList.contains('is-done') ?? false;

/** Le bouton rapide de la baguette — « + 1 tourneuse ». */
const plaque = (el: HTMLElement): HTMLButtonElement | null =>
  [...(baguette(el)?.querySelectorAll('button') ?? [])].find((node) =>
    (node.textContent ?? '').includes('+ 1 tourneuse'),
  ) ?? null;

const namesIn = (el: HTMLElement, selector: string): string[] =>
  [...el.querySelectorAll(`${selector} .wl-name`)].map((node) => node.textContent?.trim() ?? '');

const text = (el: HTMLElement, selector: string): string =>
  el.querySelector(selector)?.textContent?.replace(/\s+/gu, ' ') ?? '';

describe('la fiche d’atelier', () => {
  beforeEach(() => {
    // La file d'envoi vit dans le stockage de l'appareil : chaque test part vide.
    localStorage.clear();
    api = new FakeWorksheetService();
    prefs = new FakePrefs();
    keypad.presets = [];
    keypad.answer = null;
    problemPanel.opened = [];
    problemPanel.answer = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VersionWatcher, useValue: fakeWatcher },
        { provide: WorksheetService, useValue: api },
        { provide: StaffPrefsService, useValue: prefs },
        { provide: PermissionsStore, useValue: { identity: () => ME } },
        {
          provide: BatchShortcutsService,
          useValue: {
            workshop: () => {
              shortcutReads += 1;
              return Promise.resolve({
                bySku: { BAG: [{ id: 'bs-1', label: '1 plaque', pieces: 24 }] },
              });
            },
          } satisfies Partial<Record<keyof BatchShortcutsService, unknown>>,
        },
      ],
    });
    // Fournis par l'écran lui-même : on les remplace à son niveau.
    TestBed.overrideComponent(FicheAtelier, {
      set: {
        providers: [
          WorkshopDayReader,
          WorkshopGestures,
          WorkshopOutbox,
          WorkshopQueueReplay,
          WorkshopShortcutsReader,
          { provide: WorkshopClock, useValue: { minutes: signal(NOW), seconds: signal(NOW * 60) } },
          { provide: WorkshopKeypadOpener, useValue: keypad },
          { provide: WorkshopProblemOpener, useValue: problemPanel },
        ],
      },
    });
    shortcutReads = 0;
  });

  it('lit les raccourcis UNE fois pour toute la fiche, et les donne à leur ligne', async () => {
    const { el } = await render();

    expect(shortcutReads).toBe(1);
    expect(
      baguette(el)?.querySelector('[data-worksheet-shortcut="bs-1"]')?.textContent?.trim(),
    ).toBe('1 plaque · 24');
  });

  it('nomme la journée SERVIE, et son mot tel que le serveur le dit', async () => {
    api.view = sheet({ date: NEXT_DAY, relativeDay: 'tomorrow' });

    const { el } = await render();

    expect(api.reads).toBe(1);
    expect(text(el, '.fa-eyebrow')).toContain(dayLabelOf(NEXT_DAY));
    expect(text(el, '.fa-offset')).toContain('demain');
  });

  it('ne dit ni « aujourd’hui » ni « demain » quand le serveur ne le dit pas', async () => {
    api.view = sheet({ relativeDay: null });

    const { el } = await render();

    expect(el.querySelector('.fa-offset')).toBeNull();
  });

  it('montre les lignes du poste, quantité et contenant', async () => {
    const { el } = await render();

    expect(el.querySelectorAll('app-worksheet-line')).toHaveLength(2);
    expect(el.textContent).toContain('Baguette tradition');
    expect(el.textContent).toContain('tourneuse de 40');
  });

  it('ne montre ni prix, ni euro, ni nom de client — par construction', async () => {
    const { el } = await render();

    expect(el.textContent).not.toContain('€');
  });

  /**
   * 🔴 L'écran n'additionne rien : des chiffres servis volontairement
   * incohérents avec les lignes s'affichent TELS QUELS. Un écran qui recompterait
   * afficherait 190, 2 ou 0 ici.
   */
  it('🔴 affiche les chiffres servis tels quels, même incohérents', async () => {
    api.view = sheet({
      groups: [
        {
          ...painBaguetteDone(),
          lineCount: 3,
          doneCount: 7,
          totalUnits: 12345,
          remainingUnits: 999,
          doneUnits: 555,
        },
      ],
    });
    const { el } = await render();

    expect(text(el, '.fa-figure-value--accent')).toContain('999');
    expect(text(el, '.fa-figures')).toContain('7 / 3');
    expect(text(el, '.fa-tabs')).toContain('Pains7/3');
    expect(text(el, '.fa-band-sum')).toContain('7 lignes sur 3 faites');
    expect(text(el, '.fa-band-sum')).toContain('12345 pièces au total');
  });

  it('pose un intertitre de sous-catégorie quand le serveur sert les sections', async () => {
    api.view = sheet({
      groups: [
        {
          ...painTodo(),
          sections: [
            { key: null, label: null, skus: ['BAG'] },
            { key: 'fam_seigle', label: 'Pains spéciaux', skus: ['SEI'] },
          ],
        },
      ],
    });

    const { el } = await render();

    const titles = [...el.querySelectorAll('[data-subcategory]')].map((t) => t.textContent?.trim());
    expect(titles).toEqual(['Pains spéciaux']);
  });

  it('sans sections servies, aucun intertitre', async () => {
    const { el } = await render();

    expect(el.querySelectorAll('[data-subcategory]')).toHaveLength(0);
  });

  it('montre à la tablette toutes les lignes servies, dans l’ordre servi', async () => {
    api.view = sheet({ groups: [painBaguetteDone()] });
    const { el } = await render();

    expect(namesIn(el, '.fa-lines')).toEqual(['Baguette tradition', 'Pain de seigle']);
    expect(premiere(el)).toBe(true);
  });

  it('déclare une fournée de la taille du contenant, signée, puis relit', async () => {
    const { fixture, el } = await render();
    api.view = sheet({ groups: [painBaguetteDone()] });

    plaque(el)?.click();
    await settle(fixture);

    expect(api.batches).toHaveLength(1);
    expect(api.batches[0]).toMatchObject({ date: DAY, sku: 'BAG', quantity: 40, initials: 'MJ' });
    expect(api.batches[0]?.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/u);
    expect(api.reads).toBe(2);
    expect(premiere(el)).toBe(true);
  });

  it('🔴 un double appui ne part qu’une fois : la ligne est désarmée pendant l’envoi', async () => {
    const { fixture, el } = await render();
    api.holdWrites = true;

    plaque(el)?.click();
    fixture.detectChanges();
    expect(plaque(el)?.disabled).toBe(true);
    // Même désarmé à l'écran, un second geste qui passerait est ignoré.
    plaque(el)?.dispatchEvent(new Event('click'));

    api.releaseWrites();
    await settle(fixture);

    expect(api.batches).toHaveLength(1);
    expect(plaque(el)?.disabled).toBe(false);
  });

  it('🔴 rejoue une fournée restée sans réponse sous le MÊME identifiant', async () => {
    const { fixture, el } = await render();
    api.writeError = new HttpErrorResponse({ status: 0 });
    plaque(el)?.click();
    await settle(fixture);
    expect(text(el, '.fa-refused')).toContain('la même fournée ne comptera pas deux fois');

    api.writeError = null;
    plaque(el)?.click();
    await settle(fixture);

    expect(api.batches).toHaveLength(2);
    expect(api.batches[1]?.id).toBe(api.batches[0]?.id);
  });

  describe('la file d’envoi, sans réseau', () => {
    const queuedNote = (el: HTMLElement): string =>
      el.querySelector('[data-queued-batches]')?.textContent ?? '';
    const resend = (el: HTMLElement): HTMLButtonElement | null =>
      el.querySelector<HTMLButtonElement>('[data-queued-batches] button');

    it('garde la fournée sur l’appareil, le dit, et la montre en attente sur la ligne', async () => {
      const { fixture, el } = await render();
      api.writeError = new HttpErrorResponse({ status: 0 });
      plaque(el)?.click();
      await settle(fixture);

      expect(queuedNote(el)).toContain('1 fournée en attente');
      expect(text(el, '.fa-refused')).toContain('repartira dès le retour du réseau');
      expect(baguette(el)?.querySelector('[data-line-pending]')?.textContent).toContain(
        'en attente',
      );
      expect(localStorage.getItem('lfd.workshop.outbox.v2')).toContain('BAG');
    });

    it('« Renvoyer maintenant » la fait partir sous le MÊME identifiant, puis relit', async () => {
      const { fixture, el } = await render();
      api.writeError = new HttpErrorResponse({ status: 0 });
      plaque(el)?.click();
      await settle(fixture);
      const reads = api.reads;

      api.writeError = null;
      resend(el)?.click();
      await settle(fixture);
      await settle(fixture);

      expect(api.batches).toHaveLength(2);
      expect(api.batches[1]?.id).toBe(api.batches[0]?.id);
      expect(queuedNote(el)).toBe('');
      expect(api.reads).toBeGreaterThan(reads);
    });

    it('une fournée gardée que le serveur refuse sort de la file, et le refus est dit', async () => {
      const { fixture, el } = await render();
      api.writeError = new HttpErrorResponse({ status: 0 });
      plaque(el)?.click();
      await settle(fixture);

      api.writeError = new HttpErrorResponse({
        status: 409,
        error: { message: 'Cette fournée existe déjà avec une autre quantité.' },
      });
      resend(el)?.click();
      await settle(fixture);

      expect(queuedNote(el)).toBe('');
      expect(text(el, '.fa-refused')).toContain('La fournée gardée n’a pas été acceptée');
    });

    it('une fiche rouverte renvoie ce qui était resté sur l’appareil', async () => {
      localStorage.setItem(
        'lfd.workshop.outbox.v2',
        JSON.stringify([
          {
            kind: 'batch',
            id: '01J00000000000000000000KEPT',
            date: DAY,
            sku: 'BAG',
            productName: 'Baguette tradition',
            quantity: 24,
            initials: 'HH',
          },
        ]),
      );
      const { fixture } = await render();
      await settle(fixture);

      expect(api.batches.map((batch) => batch.id)).toEqual(['01J00000000000000000000KEPT']);
      expect(localStorage.getItem('lfd.workshop.outbox.v2')).toBeNull();
    });
  });

  it('montre « envoi… » sur la ligne tant que le serveur n’a pas répondu', async () => {
    const { fixture, el } = await render();
    api.holdWrites = true;
    plaque(el)?.click();
    await settle(fixture);

    expect(baguette(el)?.querySelector('[data-line-pending]')?.textContent).toContain('envoi…');

    api.releaseWrites();
    await settle(fixture);
    expect(baguette(el)?.querySelector('[data-line-pending]')).toBeNull();
  });

  it('tire un nouvel identifiant pour chaque fournée acceptée', async () => {
    const { fixture, el } = await render();
    plaque(el)?.click();
    await settle(fixture);
    plaque(el)?.click();
    await settle(fixture);

    expect(new Set(api.batches.map((batch) => batch.id)).size).toBe(2);
  });

  it('🔴 dit le refus du serveur tel qu’il le nomme, sans relire', async () => {
    const { fixture, el } = await render();
    api.writeError = new HttpErrorResponse({
      status: 409,
      error: { message: 'Cette fournée existe déjà avec une autre quantité.' },
    });

    plaque(el)?.click();
    await settle(fixture);

    expect(api.reads).toBe(1);
    const said = text(el, '.fa-refused');
    expect(said).toContain('Baguette tradition');
    expect(said).toContain('Cette fournée existe déjà avec une autre quantité.');
  });

  it('annule une fournée, et dit le refus « pièces au bac » avec les mots du serveur', async () => {
    const batch = {
      id: 'backfill-2026-09-15-BAG',
      quantity: 160,
      recordedAt: `${DAY}T04:30:00`,
      initials: 'MJ',
    };
    const started = line({ produced: 160, remaining: 0, done: true, batches: [batch] });
    api.view = sheet({ groups: [{ ...painTodo(), lines: [started, SEIGLE] }] });
    const { fixture, el } = await render();
    api.writeError = new HttpErrorResponse({
      status: 409,
      error: {
        message:
          '24 croissants sont déjà dans des sacs : ressortez-les du bac avant d’annuler cette fournée.',
      },
    });

    baguette(el)?.querySelector<HTMLButtonElement>('fold-button-icon button')?.click();
    await settle(fixture);
    [...(baguette(el)?.querySelectorAll('button') ?? [])]
      .find((node) => node.textContent?.trim() === 'Annuler 160 ?')
      ?.click();
    await settle(fixture);

    expect(api.cancels).toEqual([{ date: DAY, id: 'backfill-2026-09-15-BAG' }]);
    expect(text(el, '.fa-refused')).toContain('ressortez-les du bac');
  });

  describe('la relecture', () => {
    /** Une version qui bouge : le veilleur rend la main à la relecture de l'écran. */
    function relancer(): void {
      void watched.at(-1)?.reload();
    }

    /**
     * La fiche lit les commandes du jour (arrivées, demande, paliers) : une
     * commande passée doit la faire relire, comme une fournée déclarée.
     */
    it('suit la journée du fournil ET celle des commandes', async () => {
      await render();

      expect(watched.at(-1)?.subjects).toEqual(['production', 'orders']);
    });

    it('montre une fournée déclarée sur un autre poste', async () => {
      const { fixture, el } = await render();
      expect(premiere(el)).toBe(false);

      api.view = sheet({ groups: [painBaguetteDone()] });
      relancer();
      await settle(fixture);

      expect(premiere(el)).toBe(true);
    });

    /**
     * 🔴 Une relecture partie AVANT une fournée acceptée revient avec l'état
     * d'avant. La laisser gagner effacerait la fournée sous les doigts.
     */
    it('🔴 jette une relecture partie avant une fournée acceptée', async () => {
      const { fixture, el } = await render();
      api.holdWrites = true;
      plaque(el)?.click();
      fixture.detectChanges();

      // La relecture périodique part avec la fiche d'AVANT, et reste en vol.
      api.holdReads = true;
      relancer();
      api.holdReads = false;

      api.view = sheet({ groups: [painBaguetteDone()] });
      api.releaseWrites();
      await settle(fixture);
      expect(premiere(el)).toBe(true);

      api.releaseReads();
      await settle(fixture);
      await settle(fixture);

      expect(premiere(el)).toBe(true);
    });

    it('🔴 dit quand la fiche bascule de journée pendant qu’on la regarde', async () => {
      const { fixture, el } = await render();
      expect(el.querySelector('.fa-day-turned')).toBeNull();

      api.view = sheet({ date: NEXT_DAY, relativeDay: 'tomorrow' });
      relancer();
      await settle(fixture);

      expect(text(el, '.fa-day-turned')).toContain('désormais');
      expect(text(el, '.fa-day-turned')).toContain(dayLabelOf(NEXT_DAY));
    });

    it('dit que la relecture a échoué, sans vider la fiche', async () => {
      const { fixture, el } = await render();
      expect(el.querySelector('.fa-stale')).toBeNull();

      api.view = null;
      relancer();
      await settle(fixture);

      expect(el.querySelectorAll('app-worksheet-line')).toHaveLength(2);
      expect(text(el, '.fa-stale')).toContain('Relecture impossible');
    });
  });

  /** Le pied « Ni prix… », le tirage et la relecture : retiré le 2026-10-28 (Hugo). */
  it('n’a plus de pied', async () => {
    const { el } = await render();

    expect(el.textContent).not.toContain('Ni prix');
  });

  it('n’affiche aucun bandeau quand rien n’a bougé depuis le tirage', async () => {
    const { el } = await render();

    expect(el.querySelector('app-drift-banner')).toBeNull();
  });

  it('affiche le bandeau d’écart, et nomme la ligne déjà commencée', async () => {
    api.view = sheet({
      drift: {
        orders: 14,
        addedUnits: 18,
        lines: [
          {
            sku: 'SEI',
            productName: 'Pain de seigle',
            from: 30,
            to: 42,
            done: true,
            saleUnit: 'piece',
          },
          {
            sku: 'BAG',
            productName: 'Baguette tradition',
            from: 160,
            to: 166,
            done: false,
            saleUnit: 'piece',
          },
        ],
      },
    });
    const { el } = await render();

    expect(el.querySelector('app-drift-banner')).not.toBeNull();
    expect(el.textContent).toContain('déjà commencée');
  });

  it('laisse la fiche à l’écran quand le serveur n’a pas lu les rayons, et le DIT', async () => {
    api.view = sheet({
      shelvesKnown: false,
      groups: [
        {
          ...painTodo(),
          key: UNSHELVED_WORKSHOP_GROUP_KEY,
          family: null,
          label: SHELF_LABEL_UNKNOWN,
        },
      ],
    });
    const { el } = await render();

    expect(text(el, 'fold-callout')).toContain('rayons n');
    expect(el.querySelectorAll('app-worksheet-line')).toHaveLength(2);
    expect(text(el, '.fa-title')).toContain('Rayon inconnu');
  });

  it('ne dit rien des rayons quand le serveur les a lus', async () => {
    const { el } = await render();

    expect(el.querySelector('fold-callout')).toBeNull();
  });

  it('passe par fold pour l’erreur de lecture, avec de quoi réessayer', async () => {
    api.view = null;
    const { el } = await render();

    const empty = el.querySelector('fold-empty-state');
    expect(empty).not.toBeNull();
    expect(empty?.getAttribute('tone')).toBe('alert');
    expect(el.querySelector('app-worksheet-line')).toBeNull();
  });

  it('passe par fold pour le vide', async () => {
    api.view = sheet({ groups: [] });
    const { el } = await render();

    expect(el.querySelector('fold-empty-state')).not.toBeNull();
    expect(el.querySelector('.fa-body')).toBeNull();
  });

  /** Une fiche des viennoiseries, servie la première. */
  function viennoiserieTodo(): WorkshopGroup {
    const croissant = line({ sku: 'CRO', productName: 'Croissant', quantity: 240 });
    return {
      key: VIENNOISERIES.id,
      family: VIENNOISERIES,
      category: null,
      label: 'Viennoiseries',
      lineCount: 1,
      doneCount: 0,
      totalUnits: 240,
      remainingUnits: 240,
      doneUnits: 0,
      lines: [croissant],
      pending: [croissant],
      done: [],
    };
  }

  it('ouvre sur la fiche que la PERSONNE a laissée', async () => {
    api.view = sheet({ groups: [viennoiserieTodo(), painTodo()] });
    prefs.category = PAINS.id;
    const { el } = await render();

    // « Viennoiseries » est servie la première : sans la préférence, c'est elle
    // qui se serait ouverte.
    expect(text(el, '.fa-title').trim()).toBe('Pains');
    expect(text(el, '.fa-eyebrow')).toContain('fiche 2 sur 2');
  });

  /**
   * Régression : les préférences enregistrées avant les familles en données
   * portent un ancien code de rayon (`"pain"`), qu'aucune fiche ne porte plus
   * (2026-09-26). Il ne doit ni planter, ni ouvrir une fiche devinée.
   */
  it('retombe sur la première fiche quand la préférence porte un ancien code de rayon', async () => {
    api.view = sheet({ groups: [viennoiserieTodo(), painTodo()] });
    prefs.category = 'pain';
    const { el } = await render();

    expect(text(el, '.fa-title').trim()).toBe('Viennoiseries');
    expect(text(el, '.fa-eyebrow')).toContain('fiche 1 sur 2');
  });

  describe('les fiches de poste (mode prod, plan des postes § 3.6)', () => {
    /** La fiche du poste « Pâtisserie », telle que le serveur la sert en mode prod. */
    function pastryStation(): WorkshopGroup {
      return {
        ...painTodo(),
        key: `${WORKSTATION_GROUP_KEY_PREFIX}ws_pat`,
        family: null,
        kind: 'workstation',
        workstation: { id: 'ws_pat', name: 'Pâtisserie' },
        unplaced: false,
        label: 'Pâtisserie',
      };
    }

    /** Un rayon sans poste, « à ranger » : son titre tel que servi. */
    function unplacedShelf(): WorkshopGroup {
      return {
        ...viennoiserieTodo(),
        kind: 'unplaced',
        workstation: null,
        unplaced: true,
        label: 'Viennoiseries — à ranger',
      };
    }

    async function renderAt(
      poste: string,
    ): Promise<{ fixture: ComponentFixture<FicheAtelier>; el: HTMLElement }> {
      const fixture = TestBed.createComponent(FicheAtelier);
      fixture.componentRef.setInput('poste', poste);
      fixture.detectChanges();
      await settle(fixture);
      await chooseView(fixture, 'product');
      return { fixture, el: fixture.nativeElement };
    }

    it('dit « Fiche de poste — <nom> · fiche N sur M »', async () => {
      api.view = sheet({ grouping: 'workstation', groups: [pastryStation(), unplacedShelf()] });
      const { el } = await render();

      expect(text(el, '.fa-eyebrow')).toContain('Fiche de poste — Pâtisserie');
      expect(text(el, '.fa-eyebrow')).toContain('fiche 1 sur 2');
      expect(text(el, '.fa-title').trim()).toBe('Fiche de poste — Pâtisserie');
    });

    it('un rayon « à ranger » garde son titre tel que servi', async () => {
      api.view = sheet({ grouping: 'workstation', groups: [unplacedShelf(), pastryStation()] });
      const { el } = await render();

      expect(text(el, '.fa-title').trim()).toBe('Viennoiseries — à ranger');
      expect(text(el, '.fa-eyebrow')).not.toContain('Fiche de poste');
    });

    it('`?poste=<id>` ouvre la fiche de ce poste, avant la préférence', async () => {
      api.view = sheet({ grouping: 'workstation', groups: [unplacedShelf(), pastryStation()] });
      prefs.category = VIENNOISERIES.id;
      const { el } = await renderAt('ws_pat');

      expect(text(el, '.fa-title').trim()).toBe('Fiche de poste — Pâtisserie');
      expect(text(el, '.fa-eyebrow')).toContain('fiche 2 sur 2');
    });

    it('retient le poste choisi pour la personne, sous sa clé `ws:`', async () => {
      api.view = sheet({ grouping: 'workstation', groups: [unplacedShelf(), pastryStation()] });
      const { fixture } = await render();

      fixture.componentInstance['choose'](`${WORKSTATION_GROUP_KEY_PREFIX}ws_pat`);

      expect(prefs.remembered).toEqual([{ worksheetCategory: 'ws:ws_pat' }]);
    });

    it('l’adresse suit la fiche choisie à l’écran : `?poste=` posé pour un poste, retiré pour un rayon', async () => {
      api.view = sheet({ grouping: 'workstation', groups: [unplacedShelf(), pastryStation()] });
      const { fixture } = await render();
      const router = TestBed.inject(Router);

      fixture.componentInstance['choose'](`${WORKSTATION_GROUP_KEY_PREFIX}ws_pat`);
      await settle(fixture);
      expect(router.parseUrl(router.url).queryParams).toEqual({ poste: 'ws_pat' });

      fixture.componentInstance['choose'](unplacedShelf().key);
      await settle(fixture);
      expect(router.parseUrl(router.url).queryParams).toEqual({});
    });

    it('dit quand les postes n’ont pas pu être lus — la fiche est rangée par rayon', async () => {
      api.view = sheet({
        grouping: 'workstation',
        workstationsKnown: false,
        groups: [viennoiserieTodo()],
      });
      const { el } = await render();

      expect(text(el, '[data-workstations-lost]')).toContain(
        "Les postes n'ont pas pu être lus — les fiches sont rangées par rayon",
      );
      expect(el.querySelectorAll('app-worksheet-line')).toHaveLength(1);
    });

    it('en mode boutique, ne dit rien des postes', async () => {
      api.view = sheet({ grouping: 'shelf', workstationsKnown: true });
      const { el } = await render();

      expect(el.querySelector('[data-workstations-lost]')).toBeNull();
      expect(text(el, '.fa-eyebrow')).not.toContain('Fiche de poste');
    });
  });

  describe('les paliers et la vue par tranche (fournée v3)', () => {
    /** La baguette : 40 avant 7 h 00 (dépassé, rien de sorti), 120 avant 11 h 00. */
    function withDeadlines(produced = 0): WorkshopGroup {
      const baguette = line({
        produced,
        remaining: 160 - produced,
        deadlines: [
          { quantity: 40, before: '07:00' },
          { quantity: 120, before: '11:00' },
        ],
        waitingOrders: { count: 2, earliestHandover: '08:45' },
      });
      return { ...painTodo(), lines: [baguette, SEIGLE], pending: [baguette, SEIGLE] };
    }

    const toSlots = (fixture: ComponentFixture<FicheAtelier>): Promise<void> =>
      chooseView(fixture, 'slot');

    it('s’ouvre par tranche : c’est la lecture du four', async () => {
      api.view = sheet({ groups: [withDeadlines()] });
      const { el } = await render('slot');

      expect(el.querySelector('app-worksheet-slots')).not.toBeNull();
      expect(el.querySelector('app-workshop-line')).toBeNull();
    });

    it('montre le retard du palier, et ce qui presse, sur la ligne et l’onglet', async () => {
      api.view = sheet({ groups: [withDeadlines()] });
      const { el } = await render();

      expect(text(baguette(el) as HTMLElement, '.wl-late')).toContain('En retard · 56 min');
      expect(text(baguette(el) as HTMLElement, '.wl-waiting')).toContain('2 commandes attendent');
      expect(el.querySelector('.fa-tabs')?.innerHTML).toContain('warning');
    });

    it('« + 1 tourneuse » depuis une tranche met à jour la tranche ET la vue produit', async () => {
      api.view = sheet({ groups: [withDeadlines()] });
      const { fixture, el } = await render();
      await toSlots(fixture);
      expect(el.querySelector('app-worksheet-slots')).not.toBeNull();

      api.view = sheet({ groups: [withDeadlines(40)] });
      [...el.querySelectorAll<HTMLButtonElement>('app-worksheet-slots button')]
        .find((node) => node.textContent?.includes('+ 1 tourneuse'))
        ?.click();
      await settle(fixture);

      expect(api.batches.map((batch) => batch.quantity)).toEqual([40]);
      expect(el.querySelector('[data-slot-state]')?.getAttribute('data-slot-state')).toBe('met');

      el.querySelectorAll<HTMLElement>('.fa-view [role="radio"]')[0]?.click();
      await settle(fixture);
      expect(text(baguette(el) as HTMLElement, '.wl-left-big')).toContain('120');
    });

    it('« Saisir » depuis une tranche bascule en vue produit, pavé prérempli du manque', async () => {
      api.view = sheet({ groups: [withDeadlines()] });
      const { fixture, el } = await render();
      await toSlots(fixture);
      keypad.answer = 12;

      [...el.querySelectorAll<HTMLButtonElement>('app-worksheet-slots button')]
        .find((node) => node.textContent?.trim() === 'Saisir')
        ?.click();
      await settle(fixture);

      expect(keypad.presets).toEqual([40]);
      expect(el.querySelector('app-worksheet-slots')).toBeNull();
      expect(api.batches.map((batch) => batch.quantity)).toEqual([12]);
    });

    it('« Annuler » du bandeau annule la fournée qu’on vient de déclarer', async () => {
      const { fixture, el } = await render();
      plaque(el)?.click();
      await settle(fixture);

      [...el.querySelectorAll<HTMLButtonElement>('.fa-undo button')]
        .find((node) => node.textContent?.trim() === 'Annuler')
        ?.click();
      await settle(fixture);

      expect(api.cancels).toEqual([{ date: DAY, id: api.batches[0]?.id }]);
      expect(el.querySelector('.fa-undo')).toBeNull();
    });
  });

  describe('les niveaux de suivi (`fournil/les-niveaux-de-suivi.md`)', () => {
    /** Le rayon des pains, une ligne par niveau. */
    function mixed(): WorkshopGroup {
      const green = line({ sku: 'CRO', productName: 'Croissant', trackingLevel: 'always_green' });
      const simple = line({ sku: 'SEI', productName: 'Pain de seigle', trackingLevel: 'simple' });
      const detailed = line({ trackingLevel: 'detailed' });
      return {
        ...painTodo(),
        lines: [green, simple, detailed],
        pending: [green, simple, detailed],
      };
    }

    it('choisit le composant de la ligne selon son niveau servi', async () => {
      api.view = sheet({ groups: [mixed()] });

      const { el } = await render();

      expect(el.querySelector('app-line-always-green[data-line="CRO"]')).not.toBeNull();
      expect(el.querySelector('app-line-simple[data-line="SEI"]')).not.toBeNull();
      expect(el.querySelector('app-worksheet-line[data-line="BAG"]')).not.toBeNull();
      expect(el.querySelectorAll('app-worksheet-line')).toHaveLength(1);
    });

    it('une ligne sans niveau servi reste en détaillé', async () => {
      const { el } = await render();

      expect(el.querySelectorAll('app-worksheet-line')).toHaveLength(2);
      expect(el.querySelector('app-line-simple, app-line-always-green')).toBeNull();
    });

    it('« Fait » part sans quantité, sous une clé d’intention, puis la fiche relit', async () => {
      api.view = sheet({ groups: [mixed()] });
      const { fixture, el } = await render();
      const readsBefore = api.reads;

      el.querySelector<HTMLButtonElement>('app-line-simple [data-line-done-button]')?.click();
      await settle(fixture);

      expect(api.dones).toHaveLength(1);
      expect(api.dones[0]).toMatchObject({ date: DAY, sku: 'SEI' });
      expect(api.dones[0]?.key).not.toBe('');
      expect(api.batches).toHaveLength(0);
      expect(api.reads).toBe(readsBefore + 1);
    });

    it('un « Fait » sans réponse est gardé, dit en attente, et repart sous la même clé', async () => {
      api.view = sheet({ groups: [mixed()] });
      api.writeError = new HttpErrorResponse({ status: 0 });
      const { fixture, el } = await render();

      el.querySelector<HTMLButtonElement>('app-line-simple [data-line-done-button]')?.click();
      await settle(fixture);

      expect(el.querySelector('app-line-simple [data-line-done-waiting]')).not.toBeNull();
      expect(el.querySelector('app-line-simple [data-line-done-button]')).toBeNull();
      expect(el.querySelector('[data-queued-batches]')?.textContent).toContain('1 « Fait »');

      api.writeError = null;
      el.querySelector<HTMLButtonElement>('[data-queued-batches] button')?.click();
      await settle(fixture);
      await settle(fixture);

      expect(api.dones).toHaveLength(2);
      expect(api.dones[1]?.key).toBe(api.dones[0]?.key);
      expect(el.querySelector('[data-queued-batches]')).toBeNull();
    });

    it('« Problème » ouvre le panneau rouge sur la ligne, et relit s’il a été pris', async () => {
      api.view = sheet({ groups: [mixed()] });
      problemPanel.answer = true;
      const { fixture, el } = await render();
      const readsBefore = api.reads;

      el.querySelector<HTMLButtonElement>(
        'app-line-always-green [data-line-problem-button]',
      )?.click();
      await settle(fixture);

      expect(problemPanel.opened).toEqual([{ date: DAY, sku: 'CRO' }]);
      expect(api.reads).toBe(readsBefore + 1);
    });

    it('`?ligne=` ouvre la fiche qui porte la ligne et la désigne', async () => {
      const viennoiseries: WorkshopGroup = {
        ...painTodo(),
        key: VIENNOISERIES.id,
        family: VIENNOISERIES,
        label: 'Viennoiseries',
        lines: [line({ sku: 'CRO', productName: 'Croissant', trackingLevel: 'always_green' })],
        pending: [line({ sku: 'CRO', productName: 'Croissant', trackingLevel: 'always_green' })],
      };
      api.view = sheet({ groups: [painTodo(), viennoiseries] });
      const fixture = TestBed.createComponent(FicheAtelier);
      fixture.componentRef.setInput('jour', DAY);
      fixture.componentRef.setInput('ligne', 'CRO');
      fixture.detectChanges();
      await settle(fixture);
      const el: HTMLElement = fixture.nativeElement;

      expect(el.querySelector('app-line-always-green[data-line="CRO"]')?.classList).toContain(
        'is-linked',
      );
      expect(el.querySelector('[data-link-elsewhere]')).toBeNull();
    });

    it('un lien vers une autre journée le dit, sans désigner de ligne', async () => {
      const fixture = TestBed.createComponent(FicheAtelier);
      fixture.componentRef.setInput('jour', NEXT_DAY);
      fixture.componentRef.setInput('ligne', 'BAG');
      fixture.detectChanges();
      await settle(fixture);
      const el: HTMLElement = fixture.nativeElement;

      expect(text(el, '[data-link-elsewhere]')).toContain(dayLabelOf(NEXT_DAY));
      expect(el.querySelector('.is-linked')).toBeNull();
    });
  });
});
