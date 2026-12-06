/**
 * **Par quelle porte une commande vise aujourd'hui** : la règle vit dans
 * `@lfd/contracts`, pour que la page « Qui commande » du back-office lise la
 * même que la passation. Ce module la rend au contexte sous son nom habituel.
 */
export {
  sameDayDoorOf,
  sameDayOpenTo,
  type SameDayDoor,
  type SameDayDoorSettings,
} from "@lfd/backoffice-contracts";
