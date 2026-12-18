/**
 * Una misma conversación: las citas agendadas con menos de esto de diferencia.
 * Un comprobante solo puede pagar varias citas si se agendaron juntas; no hay
 * un identificador de conversación en la cita, así que esta ventana la define.
 */
export const SAME_CONVERSATION_WINDOW_MS = 2 * 60 * 60_000;
