# Changelog

## Sin publicar

- Correcciones del bot (entrega de Conduit `2026-12-29-correcciones-del-bot`: prompt y las herramientas `registrar_cliente` y `actualizar_perfil_cliente`; requiere Conduit 0.1.14):
  - El bot ya no puede registrar la «autorización de menor»: el negocio no la exige para agendar a una menor. Los consentimientos que acepta son datos de salud, marketing y términos del servicio. El valor `AUTORIZACION_MENOR` sigue existiendo en la base y en el panel, pero el bot no lo usa.
  - Un día que ya pasó no consulta cupos: el bot lo explica y propone la misma fecha del año siguiente.
  - A quién atiende el spa (por ejemplo, si atienden hombres) no se supone: sale de los datos del negocio y, si no está, el bot consulta al equipo.
  - Tras pasar una queja a una persona, la clienta recibe una frase que nombra lo que le pasó, no la plantilla fría.
  - Una transferencia sin anticipo ni pedido pendiente pasa a una persona en vez de interrogar a la clienta (nombre de la mamá, fecha de una cita que no existe). `depositos_pendientes` trae una indicación propia y distingue a quien solo pregunta si debe algo o ya tiene la cita confirmada.
  - Sin el enlace de uñas, cejas o pestañas, el bot no habla de otro número ni inventa un enlace «pendiente»: atiende como cualquier servicio.
  - No hay migraciones. La entrega se aplica con `release:conduit` y no cambia datos de clientas.

- Conduit (vocabulario del negocio): nueva regla `rule.business_vocabulary` con las palabras del spa (cita, cupo, apart*, tratamiento*, anticipo, comprobante) y los temas que el bot nombra. Conduit ya no trae esas palabras en su código; sin la regla publicada el bot solo reconoce palabras comunes. Se publica con `CONDUIT_RELEASE_ID=2026-12-18-vocabulario-negocio` (solo esa regla).

- Especialista de comprobantes en producción: el script de siembra acepta `CONDUIT_SPECIALIST_DRY_RUN=true` (solo lee, describe lo que haría) y existe `release:receipt-specialist:prod`, que crea el especialista sin reemplazar uno existente. Se vincula en SHADOW primero (`CONDUIT_SPECIALIST_MODE`).
- Cita sin comprobante: el plazo nunca pasa de la hora de la cita. Si no llega el comprobante, se cancela cuando empieza (antes quedaba para el no-show). Una cita que el equipo guarda con «Guardar cita» queda CONFIRMADA y pasa a esperar el check-in. Al reagendar, el plazo se recorta a la nueva hora si es antes.
- Un comprobante solo puede pagar varias citas si se agendaron en la misma conversación (con menos de 2 horas entre sí). Con varias citas pendientes, `depositos_pendientes` marca `bookedTogether` y el bot nombra las citas y pregunta para cuál es el abono. El prompt del bot lo dice así.
- Recordatorio del anticipo cambiado (un solo recordatorio por cita, mismo interruptor `depositReminderEnabled`): con la cita cerca, 30 minutos antes de que empiece; con tiempo de sobra, al pasar las horas del cupo apartado, con la plantilla nueva `leonice_recordatorio_apartar_cupo` (sin hablar de fantasmas). Entrega de Conduit nueva: `2026-12-18-abono-y-cupo` (prompt + esa plantilla).
- `GET /reservations` acepta `statuses` (estados separados por coma) además de `status`. El panel de inicio lo usa para listar las citas de hoy por atender.
- El calendario del panel devuelve `paymentRecorded` por cita, para mostrar "Por cobrar" en una cita completada sin cobro.
- Cierre automático de citas (interruptor `autoCompleteEnabled`, por defecto `false`): una cita con check-in (CITA_EN_CURSO) se completa sola 30 minutos después de su hora de fin. Solo cambia el estado y avisa `reservation.completed`; no registra cobro. Terminar a mano sigue igual, y si la cita ya estaba completada sin cobro, "terminar" registra solo el cobro (sin repetir el cierre). Una cita sin check-in sigue pasando a no-show como antes.
- Resumen del panel: `pendingReservations` ahora cuenta las citas de hoy aún por atender, y `dailyEarnings` suma solo las completadas que ya tienen cobro.
- Citas sin aprobación manual del abono (interruptor `depositApprovalRequired` en los ajustes del negocio, por defecto `true` = flujo anterior). Con el interruptor en `false`: (1) una cita del bot o de la web nace PENDIENTE_DEPOSITO y se confirma sola cuando el comprobante, verificado por Conduit, pasa tres filtros: monto igual o mayor al anticipo mínimo, comprobante de máximo 3 días y cuenta destino igual a la de las instrucciones de pago; si no pasa alguno, o la verificación falla, queda pendiente de revisión como siempre; (2) una cita creada desde el panel nace CONFIRMADA sin abono ni comprobante. Migración nueva con dos columnas booleanas con valores por defecto que conservan el comportamiento actual (`depositApprovalRequired` y `autoCompleteEnabled`). `verifiedByUserId` queda nulo en un abono aprobado por el sistema.
- Cupo con tiempo para las citas pendientes de abono (interruptor `slotHoldEnabled`, por defecto `false`; horas en `slotHoldHours`=12 y `pendingCancelHours`=36). Una cita del bot o la web aparta su cupo 12 horas; pasadas, es "fantasma": se ve en el calendario pero ya no ocupa lugar (otra persona puede tomar el horario). Si en 36 horas desde que se agendó no llega el comprobante, se cancela por el barrido de plazo ya existente (no se cancela si hay un comprobante por revisar ni si la cita ya empezó). El plazo no se reinicia al reagendar. Un fantasma solo se confirma si su cupo sigue libre; el administrador puede forzarlo (`force` en `PATCH /reservations/:id/deposits/approve`, error `RESERVATION_SLOT_TAKEN` sin forzar). Al apagar el interruptor las pendientes vuelven a ocupar su cupo sin plazo. Migración nueva: `reservations.slot_held_until` y cuatro columnas en `business_settings`.
- Tope de citas pendientes de abono por clienta (`maxPendingPerClient`, vacío = sin tope) para reservas del bot o la web: una combinación cuenta como una y las fantasma cuentan. Error `PENDING_DEPOSIT_LIMIT` con mensaje para la clienta.
- Un comprobante válido que paga varias citas: con la aprobación automática, el monto se reparte en partes iguales entre las citas pendientes de la clienta (la del comprobante primero y luego las más próximas, hasta `monto / anticipo mínimo`); cada una queda con su propio abono confirmado y su saldo. Una combinación cuenta como una cita. Todo o nada en una transacción.
- El bot recibe el resultado del comprobante (`citasConfirmadas` y una indicación) y conoce la regla de tiempo del anticipo en `info_negocio` (plazo y política) cuando el interruptor está encendido. La confirmación de la cita menciona las horas.
- El calendario devuelve `slotHeldUntil` e `isGhost` por cita. Al anonimizar una clienta, un comprobante compartido por varios abonos se borra una sola vez.
- El calendario del panel devuelve `deposit.verification` (estado, códigos de las reglas y lo leído del comprobante) para mostrarlo en la card de la cita.
- Comprobantes verificados: el comprobante que sube el bot guarda el veredicto de la verificación de imagen de Conduit (VERIFIED, NEEDS_REVIEW, UNVERIFIED, ABSENT o INVALID_PASSPORT) y los datos leídos (monto, fecha, cuenta, referencia, códigos de las reglas) en el depósito, para mostrarlos al revisarlo. El estado no cambia: sigue PENDIENTE hasta que el equipo lo apruebe. Un pasaporte ausente, con firma inválida, vencido o de otra conversación nunca rechaza el comprobante: se registra sin verificar. Un reintento con el mismo veredicto no duplica el depósito. Migración nueva (3 columnas opcionales y un índice único en `deposit_records`).
- Se elimina `POST /reservations/:id/deposits/automatic`, que creaba el abono como CONFIRMADO sin veredicto y no usaba ninguna herramienta.
- Nuevo script `pnpm run conduit:receipt-gate on|off` para exigir (o dejar de exigir) la verificación de imagen en la herramienta del comprobante, con `PROCEED_UNVERIFIED` si el análisis falla por motivos técnicos. Se niega a encender sin vínculo ACTIVE y sin un modelo activo.
- Panel de mensajes fallidos (API): nueva ruta `POST /api/v1/admin/conduit/dead-letters/:messageId/discard` que saca un mensaje fallido de la lista sin enviarlo, y `GET dead-letters` acepta `includeDiscarded`. Requiere Conduit con la ruta `discard`.
- La fecha de nacimiento de la clienta es opcional en el panel, la API de reservas y el bot. La de la persona para quien se reserva sigue siendo obligatoria.

## 0.1.0 - 2026-11-27

### Cambios de negocio

- Una persona puede tener varias citas el mismo día y a la misma hora, también de la misma categoría y en reservas separadas. Ya no se corre la hora por cruzarse con otra cita suya.
- Los servicios simultáneos de una misma persona en una categoría ocupan un solo cupo.
- Se sigue rechazando el mismo servicio, para la misma persona, a la misma hora.
- Códigos de error: `PLACEMENT_CATEGORY_DAY_CONFLICT` y `PLACEMENT_CLIENT_OVERLAP` pasan a `PLACEMENT_DUPLICATE_BOOKING`; lo mismo para sus equivalentes al revivir.

### Rendimiento

- Las consultas de citas y anticipos piden solo las columnas que usan y ordenan de forma determinista.
- El filtro de anticipos sin resolver descarta filas en la base de datos.
- `GET /reservations/:id` y `GET /deposits` devuelven menos campos.
