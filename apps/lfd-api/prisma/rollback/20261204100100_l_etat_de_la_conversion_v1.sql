-- RETOUR ARRIÈRE de 20261204100100_l_etat_de_la_conversion_v1.
--
-- Retire la ligne d'état de la conversion. Elle ne porte que l'interrupteur
-- et le dernier essai à sec : rien d'opposable, le journal des conversions
-- (`invoice_body_conversion`) n'est pas touché. Le geste se décide avec Hugo.

DROP TABLE "public"."invoice_v1_conversion_run";
