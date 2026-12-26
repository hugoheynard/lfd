import type {
  SeatingRoomSetupView,
  SeatingRoomView,
  SeatingTableFurniture,
  SeatingTableModelView,
  SeatingTableShape,
} from "@lfd/backoffice-contracts";

import type { LibraryItem } from "../element-library/element-library";
import { doorPath } from "./doors";
import { seatCountLabel, tableCountLabel } from "./placement";
import { openSeatCount } from "./room-draft";
import { sizeLabel, spaceIcon } from "./spaces";

/** Ce qu'on pose dans un espace, en plus des tables. */
export const FLOOR_ELEMENTS = [
  { key: "door", label: "Porte", icon: `${doorPath(90)}M-55 0H-45M45 0H55` },
  {
    key: "exit",
    label: "Sortie de secours",
    icon: "M-50 8H-20V76H-50M-20 42H46M24 20L46 42L24 64",
  },
  { key: "partition", label: "Cloison", icon: "M-45 40H45" },
  { key: "bar", label: "Bar", icon: "M-45 22H45V58H-45ZM-45 34H45" },
  { key: "ell", label: "Bar en L", icon: "M-45 12H45V72H15V42H-45Z" },
  { key: "ushape", label: "Bar en U", icon: "M-45 12H45V72H18V38H-18V72H-45Z" },
  { key: "curve", label: "Bar courbe", icon: "M-45 70V46Q0 -14 45 46V70Q0 14 -45 70Z" },
  {
    key: "roundbar",
    label: "Bar rond",
    icon: "M-34 40A34 34 0 1 1 34 40A34 34 0 1 1 -34 40ZM-22 40A22 22 0 1 1 22 40A22 22 0 1 1 -22 40Z",
  },
  { key: "furniture", label: "Meuble", icon: "M-32 14H32V66H-32ZM0 14V66" },
  { key: "halfstage", label: "Scène en demi-rond", icon: "M-45 62A45 45 0 0 1 45 62Z" },
  {
    key: "zone",
    label: "Zone libre",
    icon: "M-42 8H42V72H-42ZM-42 40L-10 8M-42 72L22 8M-10 72L42 20M22 72L42 52",
  },
  {
    key: "roundzone",
    label: "Zone libre ronde",
    icon: "M-34 40A34 34 0 1 1 34 40A34 34 0 1 1 -34 40ZM-24 64L24 16M-34 42L-2 10M2 70L34 38",
  },
  {
    key: "closed",
    label: "Zone non concernée",
    icon: "M-40 4H40V76H-40ZM-40 28H40M-40 52H40M-14 4V76M12 4V76",
  },
] as const satisfies readonly LibraryItem[];
export type FloorElement = (typeof FLOOR_ELEMENTS)[number]["key"];

export function floorElement(key: string): FloorElement | null {
  return FLOOR_ELEMENTS.find((item) => item.key === key)?.key ?? null;
}

const TABLE_ICONS: Readonly<Record<SeatingTableShape, string>> = {
  round: "M-34 40A34 34 0 1 1 34 40A34 34 0 1 1 -34 40Z",
  rectangle: "M-45 18H45V62H-45Z",
};
const PLAIN_TABLES: readonly (LibraryItem & { readonly key: SeatingTableShape })[] = [
  { key: "round", label: "Table ronde", icon: TABLE_ICONS.round },
  { key: "rectangle", label: "Table rectangulaire", icon: TABLE_ICONS.rectangle },
];

/** Les tables ordinaires, puis le mobilier du lieu et ce qu'il en reste. */
export function tableItems(
  models: readonly SeatingTableModelView[],
  placedOf: (modelId: string) => number,
): readonly LibraryItem[] {
  return [
    ...PLAIN_TABLES,
    ...models.map(({ id, name, shape, seats, stock }) => ({
      key: id,
      label: name,
      detail: seatCountLabel(seats) + (stock === null ? "" : ` · ${placedOf(id)} sur ${stock}`),
      icon: TABLE_ICONS[shape],
    })),
  ];
}

/** La table que cette clé désigne, et le modèle dont elle est la copie. */
export function tableOf(
  key: string,
  models: readonly SeatingTableModelView[],
): {
  readonly furniture: SeatingTableShape | SeatingTableFurniture;
  readonly modelId: string | null;
} | null {
  const plain = PLAIN_TABLES.find((item) => item.key === key);
  if (plain !== undefined) {
    return { furniture: plain.key, modelId: null };
  }
  const model = models.find(({ id }) => id === key);
  return model === undefined ? null : { furniture: model, modelId: model.id };
}

/** Un espace du lieu et ce qu'on peut en poser. */
export interface SpaceShelf {
  readonly room: SeatingRoomView;
  readonly size: string;
  readonly items: readonly SpaceItem[];
}

/** Un espace, avec l'une de ses mises en place ; `setupId` nul : sans table. */
export interface SpaceItem extends LibraryItem {
  readonly room: SeatingRoomView;
  readonly setupId: string | null;
}

/** Chaque espace, ses mises en place, puis « sans table ». */
export function spaceShelves(rooms: readonly SeatingRoomView[]): readonly SpaceShelf[] {
  return rooms.map((room) => {
    const icon = spaceIcon(room);
    return {
      room,
      size: sizeLabel(room),
      items: [
        ...room.setups.map(({ id, name, tables }) => ({
          // Une mise en place peut porter le même identifiant que son espace.
          key: `${room.id}/${id}`,
          label: name,
          detail: tablesDetail(tables),
          icon,
          room,
          setupId: id,
        })),
        { key: room.id, label: "Sans table", icon, room, setupId: null },
      ],
    };
  });
}

/** « Cabaret — 48 places ». */
export function setupLabel({ name, tables }: SeatingRoomSetupView): string {
  return `${name} — ${seatCountLabel(openSeatCount(tables))}`;
}

function tablesDetail(tables: SeatingRoomSetupView["tables"]): string {
  return `${tableCountLabel(tables.length)} · ${seatCountLabel(openSeatCount(tables))}`;
}
