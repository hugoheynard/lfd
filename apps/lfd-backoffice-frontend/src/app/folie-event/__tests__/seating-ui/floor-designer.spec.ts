import { TestBed } from '@angular/core/testing';
import type { SeatingDoor } from '@lfd/backoffice-contracts';
import { FloorDesigner } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { click, layOutFloor, layout, pick, pointer, tableModel } from '../seating-fixtures';

async function render(editable = true) {
  const fixture = TestBed.createComponent(FloorDesigner);
  const { componentRef, componentInstance: designer } = fixture;
  componentRef.setInput('widthCm', 1000);
  componentRef.setInput('lengthCm', 800);
  componentRef.setInput('tables', [
    { ...layout(1), key: 'a' },
    { ...layout(3, { xCm: 260 }), key: 'b' },
  ]);
  componentRef.setInput('editable', editable);
  const added = vi.fn();
  const removed = vi.fn();
  designer.added.subscribe(added);
  designer.removed.subscribe(removed);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { fixture, designer, added, removed, root: fixture.nativeElement as HTMLElement };
}

describe('FloorDesigner', () => {
  it('propose la suite des numéros', async () => {
    const { root, added } = await render();
    click(root, '[data-element="round"] button');
    expect(added).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ number: 4 }));
  });

  it('prévient quand deux tables se chevauchent', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-warning]')?.textContent).toContain(
      'Ces tables se chevauchent : 1 et 3.',
    );
  });

  it('duplique et retire la table choisie', async () => {
    const { fixture, designer, root, added, removed } = await render();
    designer.select('b');
    await fixture.whenStable();
    click(root, '[data-duplicate]');
    expect(added).toHaveBeenCalledWith(expect.objectContaining({ number: 4, seats: 4 }));
    designer.select('b');
    designer.remove();
    expect(removed).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('en lecture seule, aucun geste', async () => {
    const { fixture, designer, root, added } = await render(false);
    designer.select('a');
    await fixture.whenStable();
    expect(
      root.querySelector('[data-element], [data-remove], [data-duplicate], [data-apply]'),
    ).toBe(null);
    designer.addTable('round');
    expect(added).not.toHaveBeenCalled();
  });

  it('un geste fini rend le focus au dessin', async () => {
    const { fixture, designer, root } = await render();
    designer.select('a');
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    fixture.componentRef.setInput('busy', false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('[data-table="1"]'));
  });

  it('pose un modèle de la bibliothèque en un clic', async () => {
    const { fixture, root, added } = await render();
    expect(root.querySelector('[data-element="model_1"]')).toBeNull();
    fixture.componentRef.setInput('models', [tableModel()]);
    await fixture.whenStable();
    expect(
      root.querySelector('[data-element="model_1"]')?.textContent?.replace(/\s+/g, ' '),
    ).toContain('Banquet 8 places · 0 sur 12');
    click(root, '[data-element="model_1"] button');
    expect(added).toHaveBeenCalledWith(
      expect.objectContaining({ widthCm: 240, arrangement: 'facing', modelId: 'model_1' }),
    );
  });

  it('un clic sur une chaise la désactive, un second la rouvre ; il en reste une', async () => {
    const { fixture, designer, root } = await render();
    const changed = vi.fn();
    designer.changed.subscribe(changed);
    click(root, '[data-seat="1-2"]');
    expect(changed).toHaveBeenLastCalledWith({
      key: 'a',
      layout: expect.objectContaining({ closedSeats: [2] }),
    });
    fixture.componentRef.setInput('tables', [
      { ...layout(1, { closedSeats: [1, 2, 3] }), key: 'a' },
    ]);
    await fixture.whenStable();
    expect(pick(root, '[data-seat="1-2"]').querySelector('.cross')).not.toBeNull();
    expect(pick(root, '[data-table="1"]').getAttribute('aria-label')).toContain(
      'places désactivées : 1, 2, 3',
    );
    changed.mockClear();
    designer.toggleSeat({ key: 'a', seatNumber: 4 });
    expect(changed).not.toHaveBeenCalled();
    designer.toggleSeat({ key: 'a', seatNumber: 2 });
    expect(changed).toHaveBeenLastCalledWith({
      key: 'a',
      layout: expect.objectContaining({ closedSeats: [1, 3] }),
    });
  });

  const DOOR = {
    name: '',
    wall: 'top',
    atCm: 500,
    widthCm: 90,
    flipped: false,
    emergency: false,
  } as const;

  async function decorating(doors: readonly SeatingDoor[] = [DOOR]) {
    layOutFloor();
    const held = await render();
    const decorChanged = vi.fn();
    held.designer.decorChanged.subscribe(decorChanged);
    held.fixture.componentRef.setInput('decorates', true);
    held.fixture.componentRef.setInput('live', true);
    held.fixture.componentRef.setInput('doors', doors);
    await held.fixture.whenStable();
    return { ...held, decorChanged };
  }

  it('une porte se glisse de la bibliothèque jusqu’au mur le plus proche', async () => {
    const { fixture, root, decorChanged } = await decorating([]);
    const element = pick(root, '[data-element="door"]');
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointermove', 980, 400));
    await fixture.whenStable();
    expect(root.querySelector('[data-door-preview]')).not.toBeNull();
    element.dispatchEvent(pointer('pointerup', 980, 400));
    await fixture.whenStable();
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({
      doors: [
        { name: '', wall: 'right', atCm: 400, widthCm: 90, flipped: false, emergency: false },
      ],
    });
    expect(root.querySelector('[data-door-preview]')).toBeNull();
  });

  it('lâchée hors du plan, ou abandonnée, elle ne se pose pas', async () => {
    const { root, decorChanged } = await decorating([]);
    const element = pick(root, '[data-element="door"]');
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointerup', 5000, 5000));
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointermove', 500, 20));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    element.dispatchEvent(pointer('pointerup', 500, 20));
    expect(decorChanged).not.toHaveBeenCalled();
  });

  it('une porte posée se glisse d’un mur à l’autre, et se pousse aux flèches', async () => {
    const { root, decorChanged } = await decorating();
    const door = pick(root, '[data-door="0"]');
    door.dispatchEvent(pointer('pointerdown', 500, 0));
    door.dispatchEvent(pointer('pointermove', 10, 300));
    door.dispatchEvent(pointer('pointerup', 10, 300));
    expect(decorChanged).toHaveBeenLastCalledWith({
      doors: [{ ...DOOR, wall: 'left', atCm: 300 }],
    });
    door.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(decorChanged).toHaveBeenLastCalledWith({ doors: [{ ...DOOR, atCm: 510 }] });
  });

  it('Suppr retire la porte choisie, pas quand on écrit dans un champ', async () => {
    const { fixture, designer, root, removed, decorChanged } = await decorating();
    designer.selectDoor(0);
    await fixture.whenStable();
    const press = (target: EventTarget) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    press(pick(root, 'lfd-door-form input'));
    expect(decorChanged).not.toHaveBeenCalled();
    press(pick(root, '[data-door="0"]'));
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({ doors: [] });
    expect(removed).not.toHaveBeenCalled();
  });

  it('dans le plan d’une soirée, les portes se voient mais ne se touchent pas', async () => {
    const { fixture, root } = await render();
    fixture.componentRef.setInput('doors', [DOOR]);
    await fixture.whenStable();
    expect(pick(root, '[data-door="0"]').getAttribute('role')).toBe('img');
    expect(root.querySelector('[data-element="door"]')).toBeNull();
  });

  const WALL = { number: 1, startXCm: 200, startYCm: 600, endXCm: 600, endYCm: 600 };

  async function walled() {
    const held = await decorating([{ ...DOOR, wall: 1, atCm: 300 }]);
    held.fixture.componentRef.setInput('partitions', [WALL]);
    await held.fixture.whenStable();
    return held;
  }

  it('une cloison se glisse de la bibliothèque, et s’aimante au mur', async () => {
    const { root, decorChanged } = await decorating([]);
    const element = pick(root, '[data-element="partition"]');
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointermove', 105, 600));
    element.dispatchEvent(pointer('pointerup', 105, 600));
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({
      partitions: [{ number: 1, startXCm: 0, startYCm: 600, endXCm: 200, endYCm: 600 }],
    });
  });

  it('un bout étiré la raccourcit ; sa porte reste entre ses bouts', async () => {
    const { fixture, designer, root, decorChanged } = await walled();
    designer.selectPartition(1);
    await fixture.whenStable();
    const handle = pick(root, '[data-handle="end"]');
    handle.dispatchEvent(pointer('pointerdown', 600, 600));
    handle.dispatchEvent(pointer('pointermove', 400, 604));
    handle.dispatchEvent(pointer('pointerup', 400, 604));
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({
      partitions: [{ ...WALL, endXCm: 400 }],
      doors: [{ ...DOOR, wall: 1, atCm: 155 }],
    });
  });

  it('Échap abandonne le glisser d’une cloison, sans rien enregistrer', async () => {
    const { fixture, root, decorChanged } = await walled();
    const wall = pick(root, '[data-partition="1"]');
    wall.dispatchEvent(pointer('pointerdown', 400, 600));
    wall.dispatchEvent(pointer('pointermove', 400, 500));
    await fixture.whenStable();
    expect(wall.querySelector('.body')?.getAttribute('y1')).toBe('500');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(wall.querySelector('.body')?.getAttribute('y1')).toBe('600');
    wall.dispatchEvent(pointer('pointerup', 400, 500));
    expect(decorChanged).not.toHaveBeenCalled();
  });

  it('retirée, elle emporte ses portes, en une seule étape', async () => {
    const { designer, decorChanged } = await walled();
    designer.removePartition(1);
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({ partitions: [], doors: [] });
  });

  it('une porte se pose sur la cloison, ouverte du côté du pointeur', async () => {
    const { root, decorChanged } = await walled();
    const element = pick(root, '[data-element="door"]');
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointermove', 300, 580));
    element.dispatchEvent(pointer('pointerup', 300, 580));
    expect(decorChanged).toHaveBeenLastCalledWith({
      doors: [expect.anything(), { ...DOOR, wall: 1, atCm: 100, flipped: true }],
    });
  });

  const BAR = {
    number: 1,
    kind: 'bar',
    name: 'Bar du fond',
    xCm: 500,
    yCm: 400,
    widthCm: 300,
    lengthCm: 70,
    rotationDeg: 0,
    leftArm: null,
    rightArm: null,
    texture: 'plain',
    outline: [],
  } as const;

  async function withBar() {
    const held = await decorating([]);
    held.fixture.componentRef.setInput('blocks', [BAR]);
    held.designer.selectBlock(1);
    await held.fixture.whenStable();
    const pull = (selector: string, from: [number, number], to: [number, number]) => {
      const handle = pick(held.root, selector);
      handle.dispatchEvent(pointer('pointerdown', ...from));
      handle.dispatchEvent(pointer('pointermove', ...to));
      handle.dispatchEvent(pointer('pointerup', ...to));
    };
    return { ...held, pull };
  }

  it('un bar se glisse de la bibliothèque et se colle au mur', async () => {
    const { root, decorChanged } = await decorating([]);
    const element = pick(root, '[data-element="bar"]');
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointermove', 600, 760));
    element.dispatchEvent(pointer('pointerup', 600, 760));
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({
      blocks: [{ ...BAR, name: '', xCm: 600, yCm: 765 }],
    });
  });

  it('un coin tiré l’agrandit, la poignée du dessus le tourne', async () => {
    const { decorChanged, pull } = await withBar();
    pull('[data-corner="1 1"]', [650, 435], [750, 435]);
    expect(decorChanged).toHaveBeenLastCalledWith({
      blocks: [{ ...BAR, widthCm: 400, xCm: 550 }],
    });
    pull('[data-turn]', [500, 310], [800, 402]);
    expect(decorChanged).toHaveBeenLastCalledWith({ blocks: [{ ...BAR, rotationDeg: 90 }] });
  });

  it('une table contre le bar se signale ; Suppr retire le bar', async () => {
    const { fixture, root, decorChanged } = await withBar();
    fixture.componentRef.setInput('tables', [{ ...layout(4, { xCm: 500, yCm: 480 }), key: 'd' }]);
    await fixture.whenStable();
    expect(root.querySelector('[data-warning]')?.textContent).toContain(
      'La table 4 touche « Bar du fond »',
    );
    pick(root, '[data-block="1"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }),
    );
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({ blocks: [] });
  });

  it('un bar en L se glisse, et son bout ouvre l’angle', async () => {
    const { fixture, root, designer, decorChanged } = await decorating([]);
    const send = (selector: string, from: [number, number], to: [number, number]) => {
      const held = pick(root, selector);
      held.dispatchEvent(pointer('pointerdown', ...from));
      held.dispatchEvent(pointer('pointermove', ...to));
      held.dispatchEvent(pointer('pointerup', ...to));
    };
    send('[data-element="ell"]', [0, 0], [450, 350]);
    const rightArm = { lengthCm: 200, angleDeg: 90, radiusCm: 0 };
    const bar = { ...BAR, name: '', xCm: 450, yCm: 350, rightArm };
    expect(decorChanged).toHaveBeenCalledExactlyOnceWith({ blocks: [bar] });
    fixture.componentRef.setInput('blocks', [bar]);
    designer.selectBlock(1);
    await fixture.whenStable();
    send('[data-bend="right"]', [565, 515], [565, 615]);
    expect(decorChanged).toHaveBeenLastCalledWith({
      blocks: [{ ...bar, rightArm: { ...rightArm, lengthCm: 300 } }],
    });
  });

  it('un bar rond se pose rond, et le reste quand on change sa largeur', async () => {
    const { fixture, root, designer, decorChanged } = await decorating([]);
    decorChanged.mockImplementation(({ blocks }) =>
      fixture.componentRef.setInput('blocks', blocks),
    );
    click(root, '[data-element="roundbar"] button');
    designer.selectBlock(1);
    await fixture.whenStable();
    const width = pick(root, '[data-block-width] input') as HTMLInputElement;
    width.value = '4';
    width.dispatchEvent(new Event('input', { bubbles: true }));
    width.dispatchEvent(new Event('change', { bubbles: true }));
    width.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(decorChanged).toHaveBeenLastCalledWith({
      blocks: [expect.objectContaining({ kind: 'bar', widthCm: 400, lengthCm: 250 })],
    });
    const outline = decorChanged.mock.lastCall?.[0].blocks[0].outline ?? [];
    expect(outline.map(({ xCm, yCm }: Record<string, number>) => [xCm, yCm])).toEqual([
      [0, -125],
      [200, 0],
      [0, 125],
      [-200, 0],
    ]);
  });

  it('la texture choisie remplit le bloc ; une zone naît hachurée', async () => {
    const { fixture, root } = await withBar();
    expect(root.querySelector('[data-block="1"] .texture')).toBeNull();
    fixture.componentRef.setInput('blocks', [{ ...BAR, texture: 'dots' }]);
    await fixture.whenStable();
    const fill = pick(root, '[data-block="1"] .texture').getAttribute('fill') ?? '';
    expect(root.querySelector(fill.slice(4, -1))?.localName).toBe('pattern');
    TestBed.resetTestingModule();
    const zone = await decorating([]);
    pick(zone.root, '[data-element="zone"] button').dispatchEvent(new MouseEvent('click'));
    expect(zone.decorChanged).toHaveBeenCalledExactlyOnceWith({
      blocks: [expect.objectContaining({ kind: 'zone', texture: 'hatching' })],
    });
  });

  it('un clic dans le vide, ou Échap, désélectionne ; Échap pendant un glisser, non', async () => {
    const { fixture, designer, root } = await withBar();
    const chosen = () => root.querySelector('lfd-block-form') !== null;
    const escape = () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    pick(root, '[data-block="1"]').dispatchEvent(pointer('pointerdown', 500, 400));
    escape();
    await fixture.whenStable();
    expect(chosen()).toBe(true);
    document.dispatchEvent(pointer('pointerup', 500, 400));
    escape();
    await fixture.whenStable();
    expect(chosen()).toBe(false);
    designer.selectBlock(1);
    await fixture.whenStable();
    pick(root, '.grid').dispatchEvent(pointer('pointerdown', 50, 50));
    await fixture.whenStable();
    expect(chosen()).toBe(false);
  });

  it('un double clic ouvre le contour ; un côté tiré se courbe, Échap referme sans perdre le bloc', async () => {
    const { fixture, root, decorChanged } = await withBar();
    decorChanged.mockImplementation(({ blocks }) =>
      fixture.componentRef.setInput('blocks', blocks),
    );
    pick(root, '[data-block="1"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();
    expect(root.querySelectorAll('[data-node]')).toHaveLength(4);
    expect(root.querySelector('[data-corner]')).toBeNull();
    const side = pick(root, '[data-side="0"]');
    side.dispatchEvent(pointer('pointerdown', 650, 400));
    side.dispatchEvent(pointer('pointermove', 710, 400));
    side.dispatchEvent(pointer('pointerup', 710, 400));
    await fixture.whenStable();
    expect(decorChanged).toHaveBeenLastCalledWith({
      blocks: [expect.objectContaining({ widthCm: 360, xCm: 530 })],
    });
    document.dispatchEvent(pointer('pointerup', 710, 400));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(root.querySelector('[data-node]')).toBeNull();
    expect(root.querySelector('lfd-block-form')).not.toBeNull();
  });

  it('Suppr retire le point choisi, pas le bloc', async () => {
    const { fixture, root, decorChanged } = await withBar();
    decorChanged.mockImplementation(({ blocks }) =>
      fixture.componentRef.setInput('blocks', blocks),
    );
    pick(root, '[data-block="1"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();
    const node = pick(root, '[data-node="0"]');
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await fixture.whenStable();
    expect(root.querySelectorAll('[data-node]')).toHaveLength(3);
    expect(root.querySelector('[data-block="1"]')).not.toBeNull();
  });

  it('une table se glisse de la bibliothèque, alignée sur sa voisine', async () => {
    layOutFloor();
    const { fixture, root, added } = await render();
    fixture.componentRef.setInput('tables', [{ ...layout(1, { xCm: 200, yCm: 200 }), key: 'a' }]);
    await fixture.whenStable();
    const element = pick(root, '[data-element="round"]');
    element.dispatchEvent(pointer('pointerdown', 0, 0));
    element.dispatchEvent(pointer('pointermove', 205, 600));
    await fixture.whenStable();
    expect(root.querySelector('[data-copy]')).not.toBeNull();
    expect(root.querySelector('[data-guide]')).not.toBeNull();
    element.dispatchEvent(pointer('pointerup', 205, 600));
    expect(added).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ number: 2, xCm: 200, yCm: 600 }),
    );
  });

  it('une sortie de secours bouchée se dit la première, en alerte', async () => {
    const { fixture, root } = await decorating([
      DOOR,
      { ...DOOR, wall: 'left', atCm: 400, widthCm: 140, emergency: true },
    ]);
    fixture.componentRef.setInput('tables', [
      { ...layout(1, { xCm: 500, yCm: 120 }), key: 'a' },
      { ...layout(2, { xCm: 200, yCm: 400 }), key: 'b' },
    ]);
    await fixture.whenStable();
    const [first, second] = [...root.querySelectorAll('[data-warning]')];
    expect(first?.textContent).toContain('Sortie de secours 2 doit rester libre');
    expect(second?.textContent).toContain('Porte 1 est gênée par la table 1');
  });
});
