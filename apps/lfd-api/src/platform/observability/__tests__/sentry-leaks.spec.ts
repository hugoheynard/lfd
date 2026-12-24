import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * Régression : `sendDefaultPii: false`, que Sentry 11 ignore, laissait partir le
 * corps, les cookies, l'adresse IP et les liens d'accès à CHAQUE requête. On lit donc ce qui
 * partirait, pas le réglage.
 */
const WITNESSES = [
  "VARIABLE",
  "RESPONSE_HEADER",
  "QUERY",
  "COOKIE",
  "IP",
  "USER_AGENT",
  "BEARER",
  "ACCESS_LINK",
  "BODY",
  "PATH_TOKEN",
] as const;
/** `PATH_TOKEN` a la forme d'un vrai jeton de lien : c'est elle qui le fait masquer. */
const valueOf = (name: string) =>
  name === "PATH_TOKEN"
    ? "aB3dE5fG7hJ9kL1mN3pQ5r.sT7uV9wX1yZ"
    : `temoin-${name.toLowerCase().replace("_", "-")}`;

describe("ce que Sentry enverrait", () => {
  const sent = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(new URL("sentry-leaks.probe.ts", import.meta.url)),
      ...WITNESSES.map((name) => `${name}=${valueOf(name)}`),
    ],
    { encoding: "utf8" },
  );

  it("la panne et la trace partent bien : sans elles, l'absence ne prouverait rien", () => {
    expect(sent).toContain("panne témoin");
    expect(sent).toContain("/calme");
  });

  it.each(WITNESSES)("jamais la donnée de la personne : %s", (name) => {
    // Un booléen : l'échec n'affiche pas l'envoi entier.
    expect(sent.includes(valueOf(name))).toBe(false);
  });
});
