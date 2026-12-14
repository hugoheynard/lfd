import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { FoldIconComponent, FoldNumberInputComponent, FoldSpinnerComponent } from 'fold-ng';
import type { OfferedOptionGroupView } from '@lfd/contracts';
import {
  LineOptionsPicker,
  type LineOptionChoice,
  type LineOptionsPickerWords,
} from '@lfd/b2b-ui/line-options';

import { formatCents, formatMillicents } from '../../format-money';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { ClientLocale } from '../../client-locale.service';
import { madeToOrderLabel } from '../../shop/made-to-order';
import { ShopPriceBasis } from '../../shop/shop-price-basis.service';
import { type CartLine } from '../cart-total';
import {
  firstQuantityOf,
  isSoldByWeight,
  pieceMinimumOf,
  pieceMultipleOf,
  quantityLabel,
  stepOf,
} from '../../shop/sale-unit';

/**
 * **Une ligne du panier** : la quantité, ce que c'est, ce que ça fait.
 *
 * Le sélecteur est `li[app-cart-product-line]` et non un élément à lui : la
 * liste est un `<ul>`, dont les seuls enfants valides sont des `<li>`. Un
 * élément intermédiaire obligerait à un `display: contents` pour rendre la
 * grille — et ce contournement retire l'élément de l'arbre d'accessibilité chez
 * certains lecteurs d'écran, donc la liste n'annoncerait plus ses items.
 * L'attribut règle le problème au lieu de le déplacer.
 *
 * Elle formate ses propres montants plutôt que de recevoir des chaînes : c'est
 * la seule façon que la mention `HT` ou `TTC` soit posée là où le prix s'affiche.
 * Un parent qui préformate est un parent qui peut oublier la mention — ou la
 * poser sur l'autre assiette —, et rien ne le lui dirait.
 *
 * Elle règle sa quantité par `fold-number-input`, boutons **empilés dans le
 * champ**. Le rail du rayon (« − 3 + ») aurait fait un troisième contrôle à
 * apprendre, et surtout : au rayon on ajoute une pièce à la fois, au panier on
 * corrige — douze croissants ne se retirent pas en douze appuis. Le champ se
 * tape, il s'arrête à un, et la corbeille est le seul chemin vers zéro.
 *
 * `lfd-cart-row`, le panier du back-office, emploie le même composant : c'est
 * là qu'est la mutualisation qui paie — le CONTRÔLE, pas la peinture.
 *
 * ⚠️ Le trait qui la sépare de la suivante appartient à la LISTE, pas à elle —
 * une ligne ne connaît pas sa voisine, et un composant ne pose pas son écart.
 */
@Component({
  selector: 'li[app-cart-product-line]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldIconComponent, FoldNumberInputComponent, FoldSpinnerComponent, LineOptionsPicker],
  // Plus de `role="group"` sur l'hôte (lot A5, 2026-10-26) : il effaçait le
  // `listitem` du `<li>`, et la liste n'avait plus d'items (axe `list`). Le
  // champ est nommé par son propre `<label for>`, la corbeille par le sien.
  templateUrl: './cart-product-line.html',
  styleUrl: './cart-product-line.scss',
})
export class CartProductLine {
  readonly line = input.required<CartLine>();

  /** La quantité voulue, telle que le champ la rend. Jamais zéro : cf. `min`. */
  readonly quantityChange = output<number>();
  /** Retirer la ligne ENTIÈRE — la corbeille, pas le « − ». */
  readonly dropped = output<void>();

  /**
   * Les options proposées sur l'article, à la clientèle que le serveur a
   * résolue (`plan-options-de-commande.md`, § 3.3) — vide : rien à choisir.
   */
  readonly optionGroups = input<readonly OfferedOptionGroupView[]>([]);
  /** Les options choisies, déjà bornées, telles que le sélecteur les rend. */
  readonly optionChoicesChange = output<readonly LineOptionChoice[]>();

  /** Les mots du sélecteur, dans la langue de la boutique. Aucun prix : les options sont gratuites. */
  protected readonly optionWords = computed<LineOptionsPickerWords>(() => ({
    count: this.t().cart.optionCount,
    countHint: this.t().cart.optionCountHint,
  }));

  private readonly t = inject(ClientCopyService).t;

  /**
   * **Dans quelle assiette cette ligne parle** — la même que le rayon, par le
   * même service et donc par le même fait : sans société, on achète comme un
   * particulier.
   *
   * 🔴 **La ligne le décide elle-même plutôt que de le recevoir.** Un parent qui
   * choisirait l'unité pourrait passer un montant hors taxe sous une mention
   * « TTC » sans que rien ne le lui dise — c'est la raison même pour laquelle ce
   * composant formate ses propres montants.
   */
  private readonly basis = inject(ShopPriceBasis);

  protected readonly name = computed(() => this.line().product.name);

  /**
   * Vrai quand la remise de retrait ne couvre pas cette ligne — le devis le
   * dit (`pickupDiscountBase.excludedSkus`), la ligne ne le calcule pas. Une
   * marque `*`, expliquée UNE fois sous le décompte par le parent.
   */
  readonly excluded = input(false);

  /** Le nom lu de la ligne exclue : le produit, et l'exclusion qu'un `*` ne dit pas à voix haute. */
  protected readonly excludedName = computed(() =>
    fill(this.t().cart.excludedLineAria, { name: this.name() }),
  );

  /**
   * Le nom du champ de quantité. `fold-number-input` n'a pas d'`ariaLabel`
   * (fold-ng, vérifié le 2026-10-26) ; il expose `inputId`, que vise un
   * `<label for>` masqué visuellement.
   */
  /** Vendue au poids : le champ dit des grammes, au pas de l'article (P4). */
  protected readonly byWeight = computed(() => isSoldByWeight(this.line().product));

  protected readonly quantityLabel = computed(() =>
    fill(this.byWeight() ? this.t().cart.weightAria : this.t().cart.quantityAria, {
      name: this.name(),
    }),
  );

  /** Le plancher du champ : une pièce, ou la première quantité au poids. */
  /** « Minimum 6 pièces » : le champ s'y arrête, la ligne dit pourquoi (plan quantité minimale, Q4). */
  protected readonly minimumLabel = computed(() => {
    const minimum = pieceMinimumOf(this.line().product);
    return minimum === null ? null : fill(this.t().product.minimumPieces, { n: String(minimum) });
  });

  /** « Par 12 » à côté du minimum, ou `null` sans multiple (`plan-multiple-de-commande.md`, Q8). */
  protected readonly multipleLabel = computed(() => {
    const multiple = pieceMultipleOf(this.line().product);
    return multiple === null
      ? null
      : fill(this.t().product.orderMultiplePieces, { n: String(multiple) });
  });

  protected readonly minimum = computed(() => firstQuantityOf(this.line().product) ?? 1);

  /** Le pas du champ : une pièce, ou le pas de l'article au poids. */
  protected readonly step = computed(() => stepOf(this.line().product) ?? 1);

  /** « 500 g » / « 1,25 kg » — `null` pour une pièce, dont le champ dit déjà tout. */
  protected readonly weight = computed(() =>
    this.byWeight() ? quantityLabel(this.line().quantity, 'weight') : null,
  );

  protected readonly quantity = computed(() => this.line().quantity);

  private readonly locale = inject(ClientLocale);

  /** La limite propre de l'article, plus stricte que la générale — ou rien (2026-10-21). */
  protected readonly madeToOrder = computed(() =>
    madeToOrderLabel(this.line().product.orderTimeLimit, this.locale.current(), this.t().product),
  );

  /**
   * Le prix d'UNE pièce, dans l'assiette de qui regarde, mention comprise.
   *
   * 🔴 **Le taxe compris vient du rayon, au centime près** : c'est
   * `unitPriceTtcCents`, le champ même que la vignette affiche. Le dériver ici du
   * hors taxe aurait fait dire au panier un centime de moins que l'étiquette sur
   * la moitié des prix à 20 % — l'écart exact qu'un client voit et qu'il appelle
   * une erreur de caisse.
   */
  protected readonly unit = computed(() => {
    const product = this.line().product;
    const label = this.basis.showsTtc()
      ? fill(this.t().shop.priceTtc, { price: formatCents(product.unitPriceTtcCents) })
      : fill(this.t().shop.priceHt, {
          // Le HT exact d'un pro : prix × quantité retombe sur la ligne (§ 18.6, option (b)).
          price: formatMillicents(product.unitPriceMillicents),
        });
    // Au poids, l'étiquette est au kilo : « 12,40 € TTC / kg ».
    return this.byWeight() ? `${label} ${this.t().product.perKilogram}` : label;
  });

  /**
   * Le total de la ligne **hors taxe**, tel que le serveur l'a arrondi.
   *
   * Il se calculait ici (`prix × quantité`). C'est un MONTANT : l'arrondir à
   * l'écran donnait une seconde règle d'arrondi, et une multiplication devient
   * fausse en silence dès qu'un palier de volume existe. `null` tant que le
   * décompte n'est pas revenu — un tiret vaut mieux qu'un nombre inventé.
   */
  readonly totalHtCents = input<number | null>(null);

  /**
   * Le même total **taxe comprise**, et lui aussi rendu par le serveur.
   *
   * Deux entrées plutôt qu'une convertie : la conversion est une ventilation, pas
   * une multiplication, et elle n'appartient pas à un composant d'affichage. La
   * ligne reçoit les deux montants et n'en choisit qu'un.
   */
  readonly totalTtcCents = input<number | null>(null);

  /**
   * Le décompte en vol re-chiffre CETTE ligne (sa quantité a changé depuis le
   * dernier décompte reçu) : son montant est périmé et s'atténue. Le parent le
   * lit sur `ShopQuote.pendingSkus`, la ligne ne le déduit pas.
   */
  readonly pending = input(false);

  /** Faux pour un de nos restaurants : ni prix unitaire, ni total de ligne (Hugo, 2026-11-27). */
  readonly priced = input(true);

  protected readonly sum = computed(() => {
    const cents = this.basis.showsTtc() ? this.totalTtcCents() : this.totalHtCents();
    return cents === null ? '—' : formatCents(cents);
  });

  protected readonly dropLabel = computed(() =>
    fill(this.t().cart.dropAria, { name: this.name() }),
  );

  /**
   * Le champ rend `null` quand on le vide. On ne propage pas ce vide : un champ
   * en cours d'édition n'est pas une intention de retirer la ligne — c'est ce
   * que la corbeille dit, et elle seule.
   */
  protected onQuantity(value: number | null): void {
    if (value !== null) {
      this.quantityChange.emit(value);
    }
  }
}
