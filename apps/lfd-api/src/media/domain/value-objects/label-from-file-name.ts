/** Au-delà, l'étiquette ne se lit plus sur une tuile ; coupée entre deux mots. */
const MAX_LABEL_LENGTH = 120;

const IMAGE_EXTENSION = /\.(?:png|jpe?g|webp|heic|heif|tiff?|avif)$/iu;

/** Ce qu'un appareil, un téléphone ou un logiciel écrit tout seul. */
const AUTOMATIC_NAMES: readonly RegExp[] = [
  // IMG 4032, DSC0012, PXL 20261230 101112, « image », « photo 3 »…
  /^(?:img|dsc[fn]?|pxl|mvimg|dji|gopr|image|photo|picture|untitled|sans titre)[\s\d()-]*$/iu,
  /^p\d{7}$/iu,
  /^(?:whatsapp image|screenshot|capture d.[ée]cran)(?:\s.*)?$/iu,
];

const HASH_OR_UUID = /^[0-9a-f]{32,}$/iu;

/**
 * L'étiquette qu'un nom de fichier propose au dépôt, ou `""` quand il ne dit
 * rien de l'image.
 *
 * Un fonds livré par une photographe arrive nommé : ce travail sert à
 * RETROUVER l'image. Il ne sert qu'à ça — la clé de stockage reste l'empreinte
 * du contenu, et le texte alternatif reste à écrire : un nom de fichier ne
 * décrit pas une image à qui ne la voit pas (`imageAlt`).
 *
 * Vide plutôt qu'approximatif : `IMG_4032` en étiquette ferait passer pour
 * nommée une image que personne n'a nommée.
 */
export function labelFromFileName(fileName: string): string {
  const base = (fileName.split(/[/\\]/u).at(-1) ?? "").normalize("NFC");
  const stem = base
    // Caractères invisibles : le nom vient du poste de quelqu'un, il s'affiche chez tous.
    .replace(/\p{C}/gu, "")
    .replace(IMAGE_EXTENSION, "")
    .trim();
  if (HASH_OR_UUID.test(stem.replace(/-/gu, ""))) {
    return "";
  }
  const label = wordsOf(stem);
  const speaks = /\p{L}/u.test(label) && !AUTOMATIC_NAMES.some((name) => name.test(label));
  return speaks ? shortened(label) : "";
}

/**
 * Le tiret ne sépare les mots que si rien d'autre ne le fait : dans
 * `demi-baguette_01`, il appartient au mot.
 */
function wordsOf(stem: string): string {
  const separators = /[\s_]/u.test(stem) ? /[\s_]+/gu : /-+/gu;
  return stem.replace(separators, " ").trim();
}

function shortened(label: string): string {
  if (label.length <= MAX_LABEL_LENGTH) {
    return label;
  }
  const cut = label.slice(0, MAX_LABEL_LENGTH + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return lastSpace > 0
    ? cut.slice(0, lastSpace)
    : Array.from(label).slice(0, MAX_LABEL_LENGTH).join("");
}
