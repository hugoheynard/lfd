import { type Doc, REGULAR, render } from "../paper-pdf-kit.js";
import { oneLineSize } from "../paper-one-line.js";

/** Mesure dans un vrai document `pdfkit` : la largeur d'un texte est celle de sa police. */
async function measuring<T>(measure: (doc: Doc) => T): Promise<T> {
  let result: T | undefined;
  await render(new Date(0), "mesure", (doc) => {
    result = measure(doc);
  });
  if (result === undefined) {
    throw new TypeError("aucune mesure");
  }
  return result;
}

function widthAt(doc: Doc, text: string, size: number): number {
  return doc.font(REGULAR).fontSize(size).widthOfString(text);
}

/** La référence la plus large que le client puisse donner : 50 « W ». */
const WIDEST = `Votre référence de commande : ${"W".repeat(50)}`;

describe("oneLineSize — une ligne qui ne passe jamais la marge", () => {
  it("garde la taille demandée quand le texte tient", async () => {
    const size = await measuring((doc) =>
      oneLineSize(doc, "Votre référence de commande : PO-778", { size: 10, width: 400 }),
    );

    expect(size).toBe(10);
  });

  it("rapetisse un texte trop long jusqu'à ce qu'il tienne, au plus grand quart de point", async () => {
    const [size, fits, nextFits] = await measuring((doc) => {
      const fitted = oneLineSize(doc, WIDEST, { size: 10, width: 300 });
      return [
        fitted,
        widthAt(doc, WIDEST, fitted) <= 300,
        widthAt(doc, WIDEST, fitted + 0.25) <= 300,
      ];
    });

    expect(size).toBeLessThan(10);
    expect(fits).toBe(true);
    expect(nextFits).toBe(false);
  });

  it("rend la même taille pour les mêmes entrées — le papier archivé reste au bit près", async () => {
    const sizes = await measuring((doc) => [
      oneLineSize(doc, WIDEST, { size: 10, width: 300 }),
      oneLineSize(doc, WIDEST, { size: 10, width: 300 }),
    ]);

    expect(sizes[0]).toBe(sizes[1]);
  });
});
