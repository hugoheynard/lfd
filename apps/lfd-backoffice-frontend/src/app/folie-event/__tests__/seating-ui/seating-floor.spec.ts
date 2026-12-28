import { TestBed } from '@angular/core/testing';
import { SeatingFloor } from '@lfd/seating-ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { layout, layOutFloor, pick, pointer } from '../seating-fixtures';

const TABLES = [
  { ...layout(1), key: 'a' },
  { ...layout(2, { xCm: 700, yCm: 500 }), key: 'b' },
];
const ADA = { guestRef: 'g_1', name: 'Ada Lovelace', initials: 'AL' };

async function render(mode: 'draw' | 'place', editable = true) {
  const fixture = TestBed.createComponent(SeatingFloor);
  const { componentRef, componentInstance: floor } = fixture;
  componentRef.setInput('widthCm', 1000);
  componentRef.setInput('lengthCm', 800);
  componentRef.setInput('tables', TABLES);
  componentRef.setInput('mode', mode);
  componentRef.setInput('editable', editable);
  componentRef.setInput('occupants', new Map([['a#1', ADA]]));
  const moved = vi.fn();
  const dropped = vi.fn();
  const selected = vi.fn();
  floor.tableMoved.subscribe(moved);
  floor.guestDropped.subscribe(dropped);
  floor.tableSelected.subscribe(selected);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const send = async (selector: string, event: Event): Promise<void> => {
    pick(root, selector).dispatchEvent(event);
    await fixture.whenStable();
  };
  return { fixture, floor, root, moved, dropped, selected, send };
}

describe('SeatingFloor', () => {
  beforeEach(() => layOutFloor());
  afterEach(() => vi.restoreAllMocks());

  it('nomme chaque table et ses places, et montre les initiales', async () => {
    const { root } = await render('place');
    expect(pick(root, '[data-table="1"]').getAttribute('aria-label')).toBe(
      'Table 1, ronde, 1 places prises sur 4',
    );
    expect(pick(root, '[data-seat="1-1"] text').textContent).toBe('AL');
    expect(pick(root, '[data-seat="1-2"] text').textContent).toBe('2');
  });

  it('une table se glisse à la souris, et reste entre les murs', async () => {
    const { send, moved } = await render('draw');
    await send('[data-table="1"]', pointer('pointerdown', 210, 200));
    await send('.canvas', pointer('pointermove', 311, 252));
    await send('.canvas', pointer('pointerup', 311, 252));
    expect(moved).toHaveBeenLastCalledWith({ key: 'a', xCm: 300, yCm: 250 });
    await send('[data-table="2"]', pointer('pointerdown', 700, 500));
    await send('.canvas', pointer('pointermove', 5000, 500));
    await send('.canvas', pointer('pointerup', 5000, 500));
    expect(moved).toHaveBeenLastCalledWith({ key: 'b', xCm: 925, yCm: 500 });
  });

  it('près d’un alignement, la table s’y pose ; repère et cotes se montrent le temps du geste', async () => {
    const { root, send, moved } = await render('draw');
    await send('[data-table="1"]', pointer('pointerdown', 200, 200));
    await send('.canvas', pointer('pointermove', 694, 200));
    expect(root.querySelector('[data-guide]')).not.toBeNull();
    // Du mur du haut, puis de la table 2 en dessous.
    expect(root.querySelectorAll('[data-measure]')).toHaveLength(4);
    await send('.canvas', pointer('pointerup', 694, 200));
    expect(moved).toHaveBeenLastCalledWith({ key: 'a', xCm: 700, yCm: 200 });
    expect(root.querySelector('[data-guide]')).toBeNull();
  });

  it('⌘ tenu coupe l’aimant', async () => {
    const { root, send, moved } = await render('draw');
    const free = (type: 'pointermove' | 'pointerup') =>
      Object.defineProperty(pointer(type, 694, 200), 'metaKey', { value: true });
    await send('[data-table="1"]', pointer('pointerdown', 200, 200));
    await send('.canvas', free('pointermove'));
    expect(root.querySelector('[data-guide]')).toBeNull();
    await send('.canvas', free('pointerup'));
    expect(moved).toHaveBeenLastCalledWith({ key: 'a', xCm: 695, yCm: 200 });
  });

  it('les cotes suivent la table choisie en dessinant, jamais en plaçant', async () => {
    const drawing = await render('draw');
    drawing.fixture.componentRef.setInput('selectedKey', 'a');
    await drawing.fixture.whenStable();
    expect(drawing.root.querySelector('[data-measure]')?.textContent).toContain('1,25 m');
    TestBed.resetTestingModule();
    const placing = await render('place');
    placing.fixture.componentRef.setInput('selectedKey', 'a');
    await placing.fixture.whenStable();
    expect(placing.root.querySelector('[data-measure]')).toBeNull();
  });

  it('un clic choisit sans déplacer ; un geste interrompu n’envoie rien', async () => {
    const { send, moved, selected } = await render('draw');
    await send('[data-table="1"]', pointer('pointerdown', 200, 200));
    await send('.canvas', pointer('pointerup', 201, 200));
    expect(selected).toHaveBeenCalledWith('a');
    await send('[data-table="1"]', pointer('pointerdown', 200, 200));
    await send('.canvas', pointer('pointermove', 400, 200));
    await send('.canvas', pointer('pointercancel', 400, 200));
    expect(moved).not.toHaveBeenCalled();
  });

  it('au clavier, plusieurs appuis ne font qu’un déplacement', async () => {
    const { send, moved } = await render('draw');
    const arrow = (type: string) => new KeyboardEvent(type, { key: 'ArrowRight', bubbles: true });
    await send('[data-table="1"]', arrow('keydown'));
    await send('[data-table="1"]', arrow('keyup'));
    await send('[data-table="1"]', arrow('keydown'));
    await send('[data-table="1"]', arrow('keyup'));
    expect(moved).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(moved).toHaveBeenCalled());
    expect(moved).toHaveBeenCalledExactlyOnceWith({ key: 'a', xCm: 220, yCm: 200 });
  });

  it('un convive se glisse d’une chaise à l’autre', async () => {
    const { send, dropped } = await render('place');
    await send('[data-seat="1-1"]', pointer('pointerdown', 200, 99));
    await send('.canvas', pointer('pointermove', 700, 399));
    await send('.canvas', pointer('pointerup', 700, 399));
    expect(dropped).toHaveBeenCalledExactlyOnceWith({
      guestRef: 'g_1',
      tableKey: 'b',
      seatNumber: 1,
      sectionNumber: null,
    });
  });

  it('relâché sur sa chaise ou dans le vide, un convive ne bouge pas', async () => {
    const { send, dropped } = await render('place');
    for (const [x, y] of [
      [206, 99],
      [500, 20],
    ] as const) {
      await send('[data-seat="1-1"]', pointer('pointerdown', 200, 99));
      await send('.canvas', pointer('pointermove', 400, 300));
      await send('.canvas', pointer('pointerup', x, y));
    }
    expect(dropped).not.toHaveBeenCalled();
  });

  it('en lecture seule, rien ne bouge, mais une table se choisit', async () => {
    const { send, moved, selected } = await render('draw', false);
    await send('[data-table="1"]', pointer('pointerdown', 200, 200));
    await send('.canvas', pointer('pointermove', 400, 200));
    await send('.canvas', pointer('pointerup', 400, 200));
    await send('[data-table="1"]', new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    await send('[data-table="1"]', new KeyboardEvent('keyup', { key: 'ArrowUp' }));
    expect(moved).not.toHaveBeenCalled();
    await send('[data-table="2"]', new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(selected).toHaveBeenLastCalledWith('b');
  });

  it('dit ce qu’on fête à une table', async () => {
    const { fixture, root } = await render('place');
    fixture.componentRef.setInput('celebrating', new Map([['b', 'Mariage']]));
    await fixture.whenStable();
    expect(root.querySelectorAll('[data-celebration]')).toHaveLength(1);
    expect(pick(root, '[data-table="2"]').getAttribute('aria-label')).toContain(
      'on y fête : Mariage',
    );
  });

  it('se dézoome sous 100 %, jusqu’à 25 %', async () => {
    const { fixture, root } = await render('draw');
    const wider = (): HTMLButtonElement => {
      const button = root.querySelector<HTMLButtonElement>('.tools button');
      if (button === null) throw new Error('le bouton « Voir plus petit » manque');
      return button;
    };
    const seen: string[] = [];
    while (!wider().disabled && seen.length < 10) {
      wider().click();
      await fixture.whenStable();
      seen.push(root.querySelector('.zoom')?.textContent.trim() ?? '');
    }
    expect(seen).toEqual(['75 %', '50 %', '25 %']);
    expect(root.querySelector<SVGElement>('.canvas')?.style.inlineSize).toBe('25%');
  });

  it('au doigt, s’ouvre au zoom où une chaise fait 44 pixels', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(560);
    const { root } = await render('draw');
    // La salle et son air font 1120 cm : à 200 %, un centimètre vaut un pixel.
    expect(root.querySelector('.zoom')?.textContent).toContain('200 %');
    vi.unstubAllGlobals();
  });

  it('des tables rendues neuves effacent un déplacement refusé', async () => {
    const { fixture, root, send } = await render('draw');
    await send('[data-table="1"]', new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await send('[data-table="1"]', new FocusEvent('blur'));
    expect(pick(root, '[data-table="1"]').getAttribute('transform')).toContain('210 200');
    fixture.componentRef.setInput('tables', [...TABLES]);
    await fixture.whenStable();
    expect(pick(root, '[data-table="1"]').getAttribute('transform')).toContain('200 200');
  });

  it('avec Alt, on promène une copie : l’originale ne bouge pas', async () => {
    const { floor, root, send, moved, selected } = await render('draw');
    const copied = vi.fn();
    floor.duplicateAsked.subscribe(copied);
    const alt = (type: Parameters<typeof pointer>[0], x: number, y: number): Event =>
      Object.defineProperty(pointer(type, x, y), 'altKey', { value: true });
    await send('[data-table="1"]', alt('pointerdown', 200, 200));
    await send('.canvas', alt('pointermove', 400, 300));
    expect(root.querySelector('.canvas')?.classList.contains('copying')).toBe(true);
    expect(root.querySelector('[data-copy]')).not.toBeNull();
    await send('.canvas', alt('pointerup', 400, 300));
    expect(copied).toHaveBeenCalledExactlyOnceWith({ key: 'a', at: { xCm: 400, yCm: 300 } });
    expect(root.querySelector('[data-copy]')).toBeNull();
    // Le clic qui finit le geste ne revient pas à l'originale.
    await send('[data-table="1"]', new MouseEvent('click', { bubbles: true, altKey: true }));
    expect(moved).not.toHaveBeenCalled();
    expect(selected).not.toHaveBeenCalled();
    // Sans glisser : la copie se pose à côté.
    await send('[data-table="1"]', alt('pointerdown', 200, 200));
    await send('.canvas', alt('pointerup', 200, 200));
    expect(copied).toHaveBeenLastCalledWith({ key: 'a', at: null });
  });

  it('au doigt, un appui long copie ; bouger avant l’annule', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { floor, root } = await render('draw');
    const copied = vi.fn();
    floor.duplicateAsked.subscribe(copied);
    const touch = (type: Parameters<typeof pointer>[0], x: number): Event =>
      pointer(type, x, 200, 'touch');
    pick(root, '[data-table="1"]').dispatchEvent(touch('pointerdown', 200));
    pick(root, '.canvas').dispatchEvent(touch('pointermove', 260));
    vi.advanceTimersByTime(700);
    expect(copied).not.toHaveBeenCalled();
    pick(root, '.canvas').dispatchEvent(touch('pointercancel', 260));
    pick(root, '[data-table="1"]').dispatchEvent(touch('pointerdown', 200));
    vi.advanceTimersByTime(700);
    expect(copied).toHaveBeenCalledExactlyOnceWith({ key: 'a', at: null });
    vi.useRealTimers();
  });

  it('une table découpée montre ses parties, par leur lettre et leur couleur', async () => {
    const { fixture, root } = await render('place');
    const cut = {
      ...layout(410, {
        sections: [
          [1, 2],
          [3, 4],
        ],
      }),
      key: 'a',
    };
    fixture.componentRef.setInput('tables', [cut]);
    await fixture.whenStable();
    const names = [...root.querySelectorAll('.table .number')].map((text) =>
      text.textContent.trim(),
    );
    expect(names).toEqual(['410 A', '410 B']);
    expect(pick(root, '[data-seat="410-3"]').getAttribute('data-section')).toBe('2');
    expect(pick(root, '[data-table="410"]').getAttribute('aria-label')).toContain(
      'découpée en 2 parties',
    );
  });
});
