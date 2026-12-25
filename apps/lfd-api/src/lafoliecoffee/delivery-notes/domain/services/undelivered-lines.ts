import type { SaleUnit } from "@lfd/money";

import { preparedOfMarkedLines } from "../../../orders/domain/services/prepared-lines.js";
import type { DeliveryNoteState } from "../entities/delivery-note.js";
import type { GesturedElsewhere } from "./gesture-supplement-coverage.js";

/**
 * Une ligne de commande telle que le manque la lit : ce qui a été commandé.
 * Des pièces, ou des GRAMMES si `saleUnit = weight`.
 */
export interface OrderedLine {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  /** Offerte ; le manque se dit par article, payée et offerte ensemble. */
  readonly gift?: boolean;
}

/** Ce qui a été mis à la place d'un article manquant : l'article, combien, et son bon. */
export interface ReplacementMention {
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  /** Le bon du complément qui le facture ; `null` s'il n'existe pas encore. */
  readonly noteNumber: string | null;
}

/** Ce qui manque encore après un BL : un article, et combien. */
export interface UndeliveredLine {
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  /**
   * Ce qui l'a remplacé, quand un remplacement d'article a été constaté
   * (`le-pointage-et-les-rattrapages.md`, partie 7). Absent : rien.
   */
  readonly replacedBy?: readonly ReplacementMention[];
  /**
   * Ces articles sont bien partis, sous un geste commercial : ils sont sur le
   * bon de cette commande-là, un complément (`le-geste-commercial.md`, § 4).
   * Absent : ils ne sont pas livrés.
   */
  readonly gestureOrderNumber?: string;
}

/** Un article du bon remplacé par un autre : l'article (SKU et unité), et ses remplaçants. */
export interface SubstitutedOnNote {
  readonly sku: string;
  readonly saleUnit: SaleUnit;
  readonly replacedBy: readonly ReplacementMention[];
}

const VOIDED = "voided";

function keyOf(line: { readonly sku: string; readonly saleUnit: SaleUnit }): string {
  return `${line.saleUnit}:${line.sku}`;
}

/**
 * **Ce que la commande attend encore, une fois ce BL parti** (Hugo,
 * 2026-11-03 : « seulement les lignes remises » à l'impression, et une mention
 * « Non livré » sous le tableau).
 *
 * Commandé − Σ des quantités des BL non annulés de rang ≤ celui-ci, par
 * article (SKU et unité) — jamais par rang de ligne : un reliquat n'a pas à
 * reprendre l'ordre de la commande. Sur le premier BL d'un départ incomplet,
 * c'est exactement « commandé − livré » ; sur un reliquat, ce qui manque après
 * lui. Pur : les données du BL ne changent pas, seul le papier les lit.
 *
 * Dans l'ordre des lignes de commande ; vide quand rien ne manque. Un article
 * remplacé par un autre (`substituted`) dit par quoi : « Baguette tradition ×2
 * — remplacée par Pain de campagne ×2 (BL …) ».
 *
 * Des articles partis sur un complément « geste commercial » (`gestured`) ne
 * sont pas « non livrés » : ils font leurs propres entrées, qui nomment la
 * commande où les trouver ; seul le reste manque.
 */
export function undeliveredOf(
  ordered: readonly OrderedLine[],
  notes: readonly DeliveryNoteState[],
  note: DeliveryNoteState,
  substituted: readonly SubstitutedOnNote[] = [],
  gestured: readonly GesturedElsewhere[] = [],
): readonly UndeliveredLine[] {
  const counted = notes.filter(
    (other) => other.id !== note.id && other.status !== VOIDED && other.rank <= note.rank,
  );
  const delivered = new Map<string, number>();
  for (const line of [...counted, note].flatMap((n) => n.lines)) {
    delivered.set(keyOf(line), (delivered.get(keyOf(line)) ?? 0) + line.quantity);
  }
  const elsewhere = gestured.map((one) => ({ ...one }));
  const missing: UndeliveredLine[] = [];
  const told = new Set<string>();
  for (const line of preparedOfMarkedLines(ordered)) {
    const left = delivered.get(keyOf(line)) ?? 0;
    const used = Math.min(left, line.quantity);
    delivered.set(keyOf(line), left - used);
    const { productName, saleUnit } = line;
    let absent = line.quantity - used;
    for (const one of elsewhere) {
      const taken = keyOf(one) === keyOf(line) ? Math.min(one.quantity, absent) : 0;
      if (taken > 0) {
        one.quantity -= taken;
        absent -= taken;
        missing.push({
          productName,
          quantity: taken,
          saleUnit,
          gestureOrderNumber: one.orderNumber,
        });
      }
    }
    if (absent > 0) {
      // Dit une fois, sur la première ligne manquante de l'article.
      const replacedBy = told.has(keyOf(line))
        ? []
        : substituted.filter((one) => keyOf(one) === keyOf(line)).flatMap((one) => one.replacedBy);
      told.add(keyOf(line));
      missing.push({
        productName,
        quantity: absent,
        saleUnit,
        ...(replacedBy.length === 0 ? {} : { replacedBy }),
      });
    }
  }
  return missing;
}
