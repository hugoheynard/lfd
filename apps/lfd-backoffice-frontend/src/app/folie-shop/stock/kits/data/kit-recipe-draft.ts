import { computed, signal } from '@angular/core';
import type { FolieShopArticleLabelView } from '@lfd/backoffice-contracts';

import { namedSku } from '../../data/article-name';
import type { ScanVerdict } from '../../scan/data/scan-verdict';

/** Les bornes du serveur (`COMPONENTS_MAX`, `QUANTITY_MAX`, vérifiées le 2026-12-16). */
export const COMPONENTS_MAX = 50;
export const COMPONENT_PIECES_MAX = 1000;

export interface NamedArticle {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
}

/** Un composant, et combien il en faut pour UN kit ; `null` : le champ est vide. */
export interface DraftComponent extends NamedArticle {
  readonly quantity: number | null;
}

/**
 * **La recette en cours de saisie** (`plan-stock.md`, § 7.5) : le premier code
 * lu est le kit, les suivants ses composants. Relire un composant en ajoute un.
 * La liste ne vit qu'ici jusqu'au geste.
 */
export class KitRecipeDraft {
  private readonly chosen = signal<NamedArticle | null>(null);
  private readonly list = signal<readonly DraftComponent[]>([]);
  private readonly answer = signal<ScanVerdict | null>(null);

  readonly kit = this.chosen.asReadonly();
  readonly components = this.list.asReadonly();
  readonly verdict = this.answer.asReadonly();

  /** Ce qui manque à la recette, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => {
    const components = this.list();
    const wrong = components.find(({ quantity }) => !isComponentCount(quantity));
    return [
      ...(this.chosen() === null ? ['Donnez la référence du kit.'] : []),
      ...(components.length === 0 ? ['Ajoutez au moins un composant.'] : []),
      ...(wrong === undefined
        ? []
        : [
            `Écrivez combien de ${wrong.sku} il faut par kit, de 1 à ${String(COMPONENT_PIECES_MAX)}.`,
          ]),
    ];
  });

  put(found: NamedArticle): void {
    const kit = this.chosen();
    if (kit === null) {
      this.chooseKit(found);
    } else if (found.sku === kit.sku) {
      this.refuse(`${found.sku} est le kit lui-même : il ne peut pas être son composant.`);
    } else {
      this.addComponent(found);
    }
  }

  setQuantity(sku: string, quantity: number | null): void {
    this.list.update((lines) =>
      lines.map((line) => (line.sku === sku ? { ...line, quantity } : line)),
    );
  }

  remove(sku: string): void {
    this.list.update((lines) => lines.filter((line) => line.sku !== sku));
  }

  /** Le prochain code lu sera le kit ; les composants restent. */
  changeKit(): void {
    this.chosen.set(null);
    this.answer.set(null);
  }

  refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }

  private chooseKit(found: NamedArticle): void {
    if (this.list().some(({ sku }) => sku === found.sku)) {
      this.refuse(`${found.sku} est déjà un composant : retirez-le d’abord de la liste.`);
      return;
    }
    this.chosen.set(found);
    this.accept(`Le kit : ${namedSku(found.sku, found.article)}. Ajoutez ses composants.`);
  }

  private addComponent(found: NamedArticle): void {
    const known = this.list().find(({ sku }) => sku === found.sku);
    if (known === undefined && this.list().length >= COMPONENTS_MAX) {
      this.refuse(`Un kit a ${String(COMPONENTS_MAX)} composants au plus.`);
      return;
    }
    const quantity = (known?.quantity ?? 0) + 1;
    this.list.update((lines) =>
      known === undefined
        ? [...lines, { ...found, quantity }]
        : lines.map((line) => (line.sku === found.sku ? { ...line, quantity } : line)),
    );
    this.accept(`${namedSku(found.sku, found.article)} : ${String(quantity)} par kit.`);
  }

  private accept(message: string): void {
    this.answer.set({ tone: 'accepted', message });
  }
}

export function isComponentCount(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= COMPONENT_PIECES_MAX;
}
