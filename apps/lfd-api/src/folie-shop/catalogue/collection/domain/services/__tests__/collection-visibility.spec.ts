import { isCollectionOnShow } from "../collection-visibility.js";

const NOW = new Date(0);
const at = (ms: number) => new Date(NOW.getTime() + ms);

describe("isCollectionOnShow — la boutique montre-t-elle la collection ?", () => {
  it("montre une collection en service sans fenêtre", () => {
    expect(isCollectionOnShow({ status: "active", startsAt: null, endsAt: null }, NOW)).toBe(true);
  });

  it("ne montre ni une archivée ni une supprimée, même dans leur fenêtre", () => {
    for (const status of ["archived", "deleted"] as const) {
      expect(isCollectionOnShow({ status, startsAt: null, endsAt: null }, NOW)).toBe(false);
    }
  });

  it("compte le début, pas la fin", () => {
    const window = { status: "active" as const, startsAt: NOW, endsAt: at(1000) };
    expect(isCollectionOnShow(window, NOW)).toBe(true);
    expect(isCollectionOnShow(window, at(999))).toBe(true);
    expect(isCollectionOnShow(window, at(1000))).toBe(false);
    expect(isCollectionOnShow(window, at(-1))).toBe(false);
  });

  it("laisse ouvert un bord absent", () => {
    expect(isCollectionOnShow({ status: "active", startsAt: null, endsAt: at(1) }, at(-1e9))).toBe(
      true,
    );
    expect(isCollectionOnShow({ status: "active", startsAt: at(-1), endsAt: null }, at(1e9))).toBe(
      true,
    );
  });

  // Chaque bord se mesure seul, à la milliseconde : un `<=` pris pour un `<`
  // sur le début ou la fin ne se voit qu'à l'instant exact.
  it("compte le début compris quand la fin est ouverte, la fin exclue quand le début est ouvert", () => {
    const fromNow = { status: "active" as const, startsAt: NOW, endsAt: null };
    expect(isCollectionOnShow(fromNow, at(-1))).toBe(false);
    expect(isCollectionOnShow(fromNow, NOW)).toBe(true);

    const untilNow = { status: "active" as const, startsAt: null, endsAt: NOW };
    expect(isCollectionOnShow(untilNow, at(-1))).toBe(true);
    expect(isCollectionOnShow(untilNow, NOW)).toBe(false);
  });

  // Début = fin : la fenêtre est vide (début compris, fin exclue) ; elle ne
  // doit jamais paraître, pas même à son unique instant.
  it("ne montre jamais une fenêtre dont le début est la fin", () => {
    const empty = { status: "active" as const, startsAt: NOW, endsAt: NOW };
    for (const ms of [-1, 0, 1]) {
      expect(isCollectionOnShow(empty, at(ms))).toBe(false);
    }
  });

  it("ne montre pas une archivée ou supprimée sur un bord de sa fenêtre", () => {
    for (const status of ["archived", "deleted"] as const) {
      expect(isCollectionOnShow({ status, startsAt: NOW, endsAt: at(1000) }, NOW)).toBe(false);
    }
  });
});
