-- LE GESTE COMMERCIAL VIT SUR LE BON REMIS — documentation/comptabilite/
-- facturation/plan-geste-sur-le-bon.md, §§ 2.1 et 6, premier déploiement.
--
-- 1. `delivery_note_correction.gestures` : les gestes commerciaux du bon
--    corrigé, la vérité — `[{ rank, sku, quantity, mode, value, reasonCode,
--    reasonNote, chainUnitMillicents, unitPriceMillicents }]`. NULL : aucun
--    geste, vrai de toute ligne existante. `departing` compte tout le livré,
--    articles à geste compris.
-- 2. `delivery_note_line.gesture` : l'image du geste sur la ligne du bon —
--    `{ mode, value, chainUnitMillicents, reasonCode }`, la forme de
--    `order_lines.pricing_gesture`. NULL : la ligne est au prix de la commande.
--
-- ADDITIVE : deux colonnes nullables, sans valeur par défaut. Aucune ligne
-- n'est lue ni réécrite, aucun CHECK ni déclencheur n'est touché. Cette
-- version du code relit et réécrit les deux colonnes, et n'y pose aucun geste.
--
-- Retour arrière : supprimer les deux colonnes, tant qu'aucun geste n'y est
-- écrit. Ensuite, plus jamais : les montants facturés en dépendent.

SET lock_timeout = '5s';

ALTER TABLE "public"."delivery_note_correction" ADD COLUMN "gestures" JSONB;

ALTER TABLE "public"."delivery_note_line" ADD COLUMN "gesture" JSONB;
