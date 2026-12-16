---
name: lire-le-back-office
description: Lire une donnée du back-office LFD (commandes, comptabilité, livraison, fournil, comptes, référentiel…) sans cliquer dans les écrans. À charger quand Hugo pose une question dont la réponse est dans le back-office ouvert dans Chrome.
---

# Lire le back-office

Deux outils vivent dans la page `/outils-agent` : `read_find` (quelle lecture
répond) et `read_get` (la faire). Lecture seule, avec la session et les droits de
Hugo. Référence : `documentation/ops/lecture-par-l-agent.md`.

## 1. Poser la passerelle

Ouvrir `/outils-agent` dans un onglet neuf de Chrome, puis exécuter ceci. À
refaire après chaque rechargement ; quitter la page retire les outils.

```js
window.__t = new Map();
Object.defineProperty(document, "modelContext", {
  configurable: true,
  writable: true,
  value: { registerTool: (t) => (window.__t.set(t.name, t), Promise.resolve()) },
});
await new Promise((r) => setTimeout(r, 2500));
window.__show = async (calls) => {
  const out = [];
  for (const [name, args] of calls) {
    const tool = window.__t.get(name);
    out.push(`### ${name} ${JSON.stringify(args)}\n${await tool.execute(args)}`);
  }
  let box = document.querySelector("article[data-agent]");
  if (!box) {
    box = document.createElement("article");
    box.setAttribute("data-agent", "");
    document.body.append(box);
  }
  box.textContent = out.join("\n\n");
  return `${box.textContent.length} caractères`;
};
`${window.__t.size} outils`;
```

## 2. Chercher, puis lire

```js
await window.__show([["read_find", { query: "factures client" }]]);
```

```js
await window.__show([
  [
    "read_get",
    {
      path: "/admin/orders",
      params: '{"limit":20,"method":"delivery"}',
      fields: "rows.orderNumber,rows.totalCents,total",
    },
  ],
]);
```

Lire la réponse avec `get_page_text`, **pas** avec la valeur rendue par le
script : Chrome la coupe vers 1 000 caractères, et la bloque si elle ressemble à
une chaîne de requête.

## 3. Règles

- Chaque lecture porte une phrase en français : chercher `facture client`,
  `prélèvement lot`, `tournée jour`. Les mots du chemin marchent aussi (`orders`,
  `collection`). Trop de mots ne trouve rien : en enlever un.
- Demander des `fields` : moins de données de clients dans la conversation. On ne
  connaît pas les noms ? En essayer un : « CHAMPS INCONNUS » liste ceux qui
  existent, niveau par niveau.
- « LISTES COUPÉES » ou « NON MONTRÉE(S) » en tête : la réponse est partielle. Ne
  jamais compter ni totaliser dessus sans relire avec plus d'`items` ou une page.
- Les montants `…Cents` sont en centimes.
- Pas de balayage : chaque lecture de production coûte.
- Fermer l'onglet à la fin.
