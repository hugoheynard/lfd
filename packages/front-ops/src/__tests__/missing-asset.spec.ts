import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { refuseHtmlForBuildAsset } from "../missing-asset.js";

const html = (): Response =>
  new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=utf-8" } });

describe("refuseHtmlForBuildAsset", () => {
  // Régression : page blanche après un déploiement, le HTML gardé sous le nom du .js.
  it.each(["/chunk-AbC_1-x2.js", "/main-HIIWFVBF.js", "/styles-SNJFUN5H.css", "/media/a-B3.woff2"])(
    "rend 404 sans cache quand %s reçoit la page d'accueil",
    (path) => {
      const response = refuseHtmlForBuildAsset(path, html());
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    },
  );

  it("laisse passer un vrai fichier, intact", () => {
    const script = new Response("x", { headers: { "content-type": "application/javascript" } });
    expect(refuseHtmlForBuildAsset("/chunk-AbC.js", script)).toBe(script);
  });

  it("laisse passer une réponse 304, sans type", () => {
    const unchanged = new Response(null, { status: 304 });
    expect(refuseHtmlForBuildAsset("/chunk-AbC.js", unchanged)).toBe(unchanged);
  });

  it.each(["/", "/commandes/chunk-1", "/boutique/article/PAIN-01", "/confidentialite"])(
    "laisse la page à l'adresse %s",
    (path) => {
      const page = html();
      expect(refuseHtmlForBuildAsset(path, page)).toBe(page);
    },
  );
});

/** Une Function absente de `_routes.json` n'est jamais appelée, sans aucune erreur. */
describe("public/_routes.json", () => {
  const ASSETS = ["/chunk-*", "/main-*", "/styles-*", "/polyfills-*", "/worker-*", "/media/*"];

  it.each([
    ["lfd-backoffice-frontend", []],
    [
      "lfc-ecommerce-frontend",
      ["/boutique/article/*", "/confidentialite", "/suppression-des-donnees"],
    ],
  ])("%s appelle la garde et ses propres Functions", (app, own) => {
    const root = join(process.cwd(), "../../apps", app);
    const routes: unknown = JSON.parse(readFileSync(join(root, "public/_routes.json"), "utf8"));
    expect(routes).toEqual({ version: 1, include: [...ASSETS, ...own], exclude: [] });
    expect(existsSync(join(root, "functions/_middleware.ts"))).toBe(true);
  });
});
