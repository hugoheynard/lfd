-- RETOUR ARRIÈRE de 20261202090000_le_journal_des_telechargements_de_facture.
--
-- Efface le journal des téléchargements et les déclarations de règlement :
-- qui a téléchargé quoi, et quelle facture a été déclarée impayée, est perdu.
-- Aucune autre table ne les lit. Le geste se décide avec Hugo.

DROP TABLE "public"."invoice_document_download";
DROP FUNCTION "public"."invoice_document_download_append_only"();
DROP TABLE "public"."invoice_payment_declaration";
DROP FUNCTION "public"."invoice_payment_declaration_append_only"();
