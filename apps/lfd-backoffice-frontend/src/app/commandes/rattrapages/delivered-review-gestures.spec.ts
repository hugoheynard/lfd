import type {
  DeliveredReviewMovableOrderView,
  DeliveredReviewPricedGestureView,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  draftPayloadOf,
  inputOfDraft,
  isEmptyReviewDraft,
  MOVED_ORDER_GONE,
  OLD_DRAFT_GESTURES,
} from './delivered-review-draft';
import {
  addGesture,
  changeGesture,
  bringBack,
  leaveOnOrder,
  offerKept,
  removeGesture,
  type GestureInput,
  type ReviewGestureContext,
} from './delivered-review-gestures';
import {
  initialRows,
  isAltered,
  previewKeyOf,
  reviewBlocker,
  reviewInputOf,
  type ReviewInputState,
  type ReviewRowInput,
} from './delivered-review-input';
import type { HandedOverArticle } from './handed-over-note';

/**
 * L'envoi des gestes commerciaux : `noteGestures` absent quand rien n'a
 * bougé, tout l'état voulu sinon — `[]` quand le dernier est retiré —, et le
 * brouillon qui garde la même différence, aller et retour.
 */

const BREAD: HandedOverArticle = {
  sku: 'PAI-1',
  productName: 'Pain sandwich',
  saleUnit: 'piece',
  ordered: 50,
  handedOver: 50,
};
const OFFERED: DeliveredReviewPricedGestureView = {
  sku: 'PAI-1',
  quantity: 10,
  mode: 'offered',
  value: null,
  reasonCode: 'damaged_goods',
  reasonNote: '',
  chainUnitMillicents: 95_200,
  unitPriceMillicents: 0,
};
const HALF: DeliveredReviewPricedGestureView = {
  ...OFFERED,
  mode: 'percent',
  value: 5_000,
  unitPriceMillicents: 47_600,
};
const ORDER: DeliveredReviewMovableOrderView = {
  orderId: 'ord_788',
  orderNumber: 'ORD-788',
  totalHtCents: 2_380,
  totalCents: 2_511,
  gestures: [{ ...HALF, quantity: 50 }],
  refusal: null,
};
const IN_PLACE: ReviewGestureContext = {
  noteGestures: [OFFERED, HALF],
  movableGestureOrders: [],
};
const MOVABLE: ReviewGestureContext = { noteGestures: [], movableGestureOrders: [ORDER] };
/** Le bon d'origine d'une commande de geste : ses articles en sont partis. */
const EMPTIED: HandedOverArticle = { ...BREAD, handedOver: 0 };

function stateOf(
  rows: readonly ReviewRowInput[],
  movedGestureOrders: readonly string[] = [],
): ReviewInputState {
  return { rows, extras: [], movedGestureOrders, reasonCode: null, reason: '' };
}

const setGesture = (row: ReviewRowInput, gesture: GestureInput): ReviewRowInput =>
  changeGesture(row, gesture.key, () => gesture);

const sent = ({ sku, quantity, mode, value, reasonCode, reasonNote }: typeof OFFERED) => ({
  sku,
  quantity,
  mode,
  value,
  reasonCode,
  reasonNote,
});

describe('l’envoi des gestes du bon', () => {
  const [row] = initialRows([BREAD], IN_PLACE);

  it('ne rien toucher omet le champ, et la ligne n’est pas modifiée', () => {
    expect(row!.gestures.map((gesture) => gesture.origin.kind)).toEqual(['in_place', 'in_place']);
    expect(reviewInputOf(stateOf([row!]), [BREAD], false, IN_PLACE)).toBeNull();
    expect(isAltered(row!, BREAD, IN_PLACE)).toBe(false);
    const other = { ...row!, delivered: 45 };
    const input = reviewInputOf(stateOf([other]), [BREAD], false, IN_PLACE);
    expect(input?.corrections).toEqual([{ sku: 'PAI-1', delivered: 45, reason: null }]);
    expect(input).not.toHaveProperty('noteGestures');
    expect(input).not.toHaveProperty('movedGestureOrders');
  });

  it('en modifier un renvoie l’état entier, sans les prix figés', () => {
    const changed = setGesture(row!, { ...row!.gestures[1]!, quantity: 12 });
    const input = reviewInputOf(stateOf([changed]), [BREAD], false, IN_PLACE);
    expect(input?.noteGestures).toEqual([sent(OFFERED), { ...sent(HALF), quantity: 12 }]);
    expect(input?.corrections).toEqual([]);
  });

  it('retirer le dernier geste envoie un tableau vide', () => {
    const emptied = removeGesture(removeGesture(row!, 1), 2);
    const input = reviewInputOf(stateOf([emptied]), [BREAD], false, IN_PLACE);
    expect(input).toHaveProperty('noteGestures', []);
    expect(previewKeyOf(input)).not.toBeNull();
  });

  it('revenir à ce que dit le bon n’est plus un écart', () => {
    const changed = setGesture(row!, { ...row!.gestures[0]!, quantity: 12 });
    const back = setGesture(changed, { ...changed.gestures[0]!, quantity: 10 });
    expect(reviewInputOf(stateOf([back]), [BREAD], false, IN_PLACE)).toBeNull();
  });

  it('plusieurs gestes ajoutés sur une ligne partent ensemble ; incomplet, rien ne part', () => {
    const [plain] = initialRows([BREAD]);
    const one = addGesture(plain!);
    expect(reviewInputOf(stateOf([one]), [BREAD], false)).toBeNull();
    expect(reviewBlocker(stateOf([one]), [BREAD], false)).toEqual({ kind: 'gesture' });
    const complete = setGesture(one, { ...one.gestures[0]!, reasonCode: 'goodwill' });
    const two = addGesture(complete);
    const both = setGesture(two, {
      ...two.gestures[1]!,
      quantity: 10,
      mode: 'percent',
      value: 5_000,
      reasonCode: 'damaged_goods',
    });
    expect(reviewInputOf(stateOf([both]), [BREAD], false)?.noteGestures).toEqual([
      { ...sent(OFFERED), quantity: 1, reasonCode: 'goodwill' },
      sent(HALF),
    ]);
  });

  it('le texte d’un motif relit l’aperçu : `seen` le porte', () => {
    const noted = (reasonNote: string) => {
      const changed = setGesture(row!, { ...row!.gestures[0]!, reasonCode: 'other', reasonNote });
      return reviewInputOf(stateOf([changed]), [BREAD], false, IN_PLACE);
    };
    expect(noted('')).toBeNull();
    expect(previewKeyOf(noted('écrasés'))).not.toBe(previewKeyOf(noted('mouillés')));
  });

  it('le verrou du prix d’origine n’envoie aucun geste', () => {
    const emptied = { ...row!, gestures: [] };
    expect(reviewInputOf(stateOf([emptied]), [BREAD], true, IN_PLACE)).toBeNull();
  });

  it('« Offrir l’article laissé » ajoute un geste offert, une seule fois', () => {
    const kept = { ...row!, delivered: 12 };
    const once = offerKept(kept);
    expect(once.gestures).toHaveLength(3);
    expect(once.gestures[2]).toMatchObject({ quantity: 12, mode: 'offered', reasonCode: null });
    expect(offerKept({ ...once, delivered: 14 }).gestures.map(({ quantity }) => quantity)).toEqual([
      10, 10, 14,
    ]);
    // Un geste ne porte pas sur les pièces d'une offre cadeau.
    expect(offerKept(kept, 3).gestures[2]).toMatchObject({ quantity: 9, mode: 'offered' });
  });
});

describe('ramener une commande de geste', () => {
  const rows = initialRows([EMPTIED], MOVABLE);

  it('seul, l’envoi ne nomme que la commande : ni geste, ni livré', () => {
    const moved = bringBack(rows, [EMPTIED], ORDER);
    expect(moved[0]!.gestures[0]!.origin).toEqual({
      kind: 'moved',
      orderId: 'ord_788',
      orderNumber: 'ORD-788',
    });
    const input = reviewInputOf(stateOf(moved, ['ord_788']), [EMPTIED], false, MOVABLE);
    expect(input).toMatchObject({ corrections: [], movedGestureOrders: ['ord_788'] });
    expect(input).not.toHaveProperty('noteGestures');
  });

  it('puis modifié, l’envoi dit aussi l’état entier, toujours sans livré', () => {
    const [moved] = bringBack(rows, [EMPTIED], ORDER);
    const changed = setGesture(moved!, { ...moved!.gestures[0]!, quantity: 20 });
    const input = reviewInputOf(stateOf([changed], ['ord_788']), [EMPTIED], false, MOVABLE);
    expect(input).toMatchObject({
      corrections: [],
      noteGestures: [{ ...sent(HALF), quantity: 20 }],
      movedGestureOrders: ['ord_788'],
    });
  });

  it('un geste repris identique à un geste du bon s’ajoute à lui dans l’envoi', () => {
    const context = { noteGestures: [OFFERED, HALF], movableGestureOrders: [ORDER] };
    const [moved] = bringBack(initialRows([BREAD], context), [BREAD], ORDER);
    const changed = removeGesture(moved!, 1);
    const input = reviewInputOf(stateOf([changed], ['ord_788']), [BREAD], false, context);
    expect(input?.noteGestures).toEqual([{ ...sent(HALF), quantity: 60 }]);
  });

  it('se défait : la saisie redevient celle du bon', () => {
    const back = leaveOnOrder(bringBack(rows, [EMPTIED], ORDER), 'ord_788');
    expect(back).toEqual(rows);
  });
});

describe('le brouillon des gestes', () => {
  const [row] = initialRows([BREAD], IN_PLACE);

  it('gestes pas touchés : le champ manque, et la relecture rend ceux du bon', () => {
    const payload = draftPayloadOf(stateOf([row!]), [BREAD], [], IN_PLACE);
    expect(isEmptyReviewDraft(payload)).toBe(true);
    expect(inputOfDraft(payload, [BREAD], 1, IN_PLACE).state.rows).toEqual([row]);
  });

  it('tous retirés : le brouillon range un tableau vide, et le rend vide', () => {
    const payload = draftPayloadOf(stateOf([{ ...row!, gestures: [] }]), [BREAD], [], IN_PLACE);
    expect(payload).toEqual({ noteGestures: [] });
    expect(isEmptyReviewDraft(payload)).toBe(false);
    const { state } = inputOfDraft(payload, [BREAD], 1, IN_PLACE);
    expect(state.rows[0]!.gestures).toEqual([]);
    expect(reviewInputOf(state, [BREAD], false, IN_PLACE)).toHaveProperty('noteGestures', []);
  });

  it('modifié, ajouté et incomplet : chacun retrouve sa provenance', () => {
    const changed = setGesture(row!, { ...row!.gestures[1]!, quantity: 12 });
    const state = stateOf([addGesture(changed)]);
    const payload = draftPayloadOf(state, [BREAD], [], IN_PLACE);
    expect(payload.noteGestures).toHaveLength(3);
    expect(inputOfDraft(payload, [BREAD], 1, IN_PLACE).state).toEqual(state);
  });

  it('une commande ramenée se range et se relit, gestes compris', () => {
    const state = stateOf(bringBack(initialRows([EMPTIED], MOVABLE), [EMPTIED], ORDER), [
      'ord_788',
    ]);
    const payload = draftPayloadOf(state, [EMPTIED], [], MOVABLE);
    expect(payload).toEqual({ movedGestureOrders: ['ord_788'] });
    expect(inputOfDraft(payload, [EMPTIED], 1, MOVABLE).state).toEqual(state);
  });

  it('une commande qui n’est plus à ramener, des gestes d’avant : le brouillon le dit', () => {
    const { state, gestureWarnings } = inputOfDraft(
      { movedGestureOrders: ['ord_788'], gestures: [{ sku: 'PAI-1' }] },
      [BREAD],
      1,
      IN_PLACE,
    );
    expect(state.movedGestureOrders).toEqual([]);
    expect(gestureWarnings).toEqual([MOVED_ORDER_GONE, OLD_DRAFT_GESTURES]);
  });
});
