-- RETOUR ARRIÈRE de 20261211160000_les_codes_comptables_des_clients. MANUEL.
--
-- Retire la table des codes comptables et son déclencheur. Les codes validés
-- par la comptabilité sont PERDUS, et ne se recalculent pas : certains ont été
-- corrigés à la main. Exporter la correspondance avant, et décider avec Hugo.

DROP TABLE "public"."payer_ledger_account";
DROP FUNCTION "public"."payer_ledger_account_immutable"();

-- Après le retour arrière, marquer la migration :
-- `pnpm --filter lfd-api exec prisma migrate resolve --rolled-back 20261211160000_les_codes_comptables_des_clients`.
