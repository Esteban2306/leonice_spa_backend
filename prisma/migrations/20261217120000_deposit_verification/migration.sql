-- Veredicto de la verificación de imagen que Conduit adjunta al comprobante.
-- Todo opcional: un comprobante sin pasaporte sigue registrándose como hoy.
ALTER TABLE "deposit_records"
  ADD COLUMN "conduit_verification_id" TEXT,
  ADD COLUMN "verification_status" TEXT,
  ADD COLUMN "verification_data" JSONB;

-- Un mismo veredicto no se registra dos veces (reintentos de la herramienta).
CREATE UNIQUE INDEX "deposit_records_conduit_verification_id_key"
  ON "deposit_records"("conduit_verification_id");
