UPDATE "reservations"
SET "deposit_expires_at" = NULL, "deposit_clock_started_at" = NULL
WHERE "status" = 'PENDIENTE_DEPOSITO';
