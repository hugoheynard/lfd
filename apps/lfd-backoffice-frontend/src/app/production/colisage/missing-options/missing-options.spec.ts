import { describe, expect, it } from 'vitest';

import {
  carriesOptions,
  MissingOptionsAnswers,
  needsAnswer,
  type ShortLine,
  suggestedOptions,
} from './missing-options';

const sliced = (quantity: number, choiceLabel = 'tranché') => ({
  groupName: 'Tranchage',
  choiceLabel,
  quantity,
});

function bread(packed: number, options = [sliced(2)]): ShortLine {
  return { sku: 'PAI', productName: 'Pain', saleUnit: 'piece', quantity: 4, packed, options };
}

describe('les options des pièces manquantes', () => {
  it('ne demande que ce qui n’est pas déjà certain', () => {
    expect(needsAnswer(bread(3))).toBe(true);
    // Tous tranchés, ou aucun pain là : la réponse est connue.
    expect(needsAnswer(bread(3, [sliced(4)]))).toBe(false);
    expect(needsAnswer(bread(0))).toBe(false);
    // Tous optionnés, mais de deux façons : laquelle manque ?
    expect(needsAnswer(bread(3, [sliced(2), sliced(2, 'en dés')]))).toBe(true);
  });

  it('rien à dire sans manque, sans option, ou au poids', () => {
    expect(carriesOptions(bread(4))).toBe(false);
    expect(carriesOptions(bread(3, []))).toBe(false);
    expect(carriesOptions({ ...bread(3), saleUnit: 'weight' })).toBe(false);
  });

  it('propose la règle d’office, que le coliseur corrige', () => {
    const line = bread(3);
    const answers = new MissingOptionsAnswers();
    expect(suggestedOptions(line)).toEqual([sliced(1)]);
    expect(answers.bodyOf(line)).toEqual([sliced(1)]);

    answers.set(line, sliced(1), 0);
    expect(answers.bodyOf(line)).toEqual([]);
    expect(answers.problemOf(line)).toBeNull();
    // Une autre quantité manquante : la réponse d'avant ne vaut plus.
    expect(answers.bodyOf(bread(2))).toEqual([sliced(2)]);
  });

  it('dit ce qui ne tient pas', () => {
    const answers = new MissingOptionsAnswers();
    const line = bread(3, [sliced(2), sliced(2, 'en dés')]);
    answers.set(line, sliced(0, 'en dés'), 1);
    expect(answers.problemOf(line)).toBe('Tranchage : il en manque forcément 1.');
    answers.set(line, sliced(0), null);
    expect(answers.problemOf(line)).toBe('Dites une quantité pour chaque option.');
  });
});
