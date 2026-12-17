export const MIN_LEAD_MINUTES = 30;
export const MAX_ADVANCE_DAYS = 90;

export const VALORACION_TIMEOUT_MS = 30 * 60 * 1000;
export const DEPOSIT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const NO_SHOW_GRACE_MS = 15 * 60 * 1000;

export const CLIENT_BOOKING_RATE_LIMIT = 15;
export const CLIENT_BOOKING_RATE_LIMIT_TTL_MS = 15 * 60 * 1000;

export const DEPOSIT_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
export const DEPOSIT_SWEEP_BATCH_SIZE = 100;

export const NO_SHOW_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
export const NO_SHOW_SWEEP_BATCH_SIZE = 100;

/** Margen tras la hora de fin antes de cerrar sola una cita con check-in. */
export const AUTO_COMPLETE_GRACE_MS = 30 * 60 * 1000;
export const AUTO_COMPLETE_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
export const AUTO_COMPLETE_SWEEP_BATCH_SIZE = 100;
