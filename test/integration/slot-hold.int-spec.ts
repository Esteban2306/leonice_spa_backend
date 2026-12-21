import { TestingModule } from '@nestjs/testing';
import {
  DepositCoverage,
  DepositStatus,
  DepositVerificationMethod,
  ReservationStatus,
} from '@prisma/client';
import { BusinessSettingsService } from 'src/business-settings/business-settings.service';
import { EventBusService } from 'src/common/events/event.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { AvailabilityRepository } from 'src/reservations/repositories/availability.repository';
import { CreateReservationOrchestrator } from 'src/reservations/orchestrators/create-reservation.orchestrator';
import { ReservationRescheduler } from 'src/reservations/service/reservation-rescheduler.service';
import { ReservationsRepository } from 'src/reservations/repositories/reservations.repository';
import { ReservationSettlementService } from 'src/reservations/service/reservation-settlement.service';
import { ApproveDepositOrchestrator } from 'src/deposits/orchestrator/approve-deposit.orchestrator';
import {
  createHarnessModule,
  expectAppCode,
  fakeQueues,
  futureSlot,
  newClientDto,
  resetDatabase,
  seedWorld,
  settle,
  World,
} from './harness';

const HOUR = 3_600_000;

describe('Cupo con tiempo, fantasmas, tope y abono compartido', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let world: World;
  let create: CreateReservationOrchestrator;
  let approve: ApproveDepositOrchestrator;
  let availability: AvailabilityRepository;
  let settlement: ReservationSettlementService;

  beforeAll(async () => {
    moduleRef = await createHarnessModule();
    prisma = moduleRef.get(PrismaService);
    create = moduleRef.get(CreateReservationOrchestrator);
    approve = moduleRef.get(ApproveDepositOrchestrator);
    availability = moduleRef.get(AvailabilityRepository);
    settlement = moduleRef.get(ReservationSettlementService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma.client);
    await prisma.client.businessSettings.deleteMany();
    world = await seedWorld(prisma.client);
    fakeQueues.timeouts.jobs.length = 0;
  });

  afterAll(async () => {
    // Los ajustes no se vacían con resetDatabase: no dejarlos a otras pruebas.
    await prisma.client.businessSettings.deleteMany();
    await moduleRef.close();
  });

  const setSettings = (data: Record<string, unknown>) =>
    prisma.client.businessSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', depositAmount: 35, ...data },
      update: data,
    });

  const book = (
    client: ReturnType<typeof newClientDto>,
    start: Date,
    treatmentId = world.lowCap.treatmentId,
    createdByPanel = false,
  ) =>
    create.execute(
      {
        client,
        treatments: [treatmentId],
        scheduledStart: start.toISOString(),
      },
      { trustedIdentity: false, createdByPanel },
    );

  const row = (id: string) =>
    prisma.client.reservation.findUniqueOrThrow({ where: { id } });

  async function addProof(reservationId: string) {
    return prisma.client.depositRecord.create({
      data: {
        reservationId,
        method: DepositVerificationMethod.MANUAL,
        status: DepositStatus.PENDIENTE,
        imageUrl: `https://fake.test/${reservationId}.webp`,
        imageCloudinaryId: `fake-${reservationId}`,
        verificationStatus: 'VERIFIED',
      },
    });
  }

  describe('reloj y fantasma', () => {
    it('con el interruptor apagado no hay reloj ni plazo (comportamiento de siempre)', async () => {
      const { reservations } = await book(newClientDto(), futureSlot(5, 10));
      const r = await row(reservations[0].id);
      expect(r.status).toBe(ReservationStatus.PENDIENTE_DEPOSITO);
      expect(r.depositClockStartedAt).toBeNull();
      expect(r.slotHeldUntil).toBeNull();
      expect(r.depositExpiresAt).toBeNull();
      expect(fakeQueues.timeouts.jobs).toHaveLength(0);
    });

    it('encendido: aparta 12 h, cancela a las 36 h y encola el vencimiento', async () => {
      await setSettings({ slotHoldEnabled: true });
      const { reservations, customerConfirmation } = await book(
        newClientDto(),
        futureSlot(5, 10),
      );
      const r = await row(reservations[0].id);
      const clock = r.depositClockStartedAt!.getTime();
      expect(r.slotHeldUntil!.getTime() - clock).toBe(12 * HOUR);
      expect(r.depositExpiresAt!.getTime() - clock).toBe(36 * HOUR);
      expect(customerConfirmation).toContain('12 horas');
      expect(customerConfirmation).toContain('36 horas');
      expect(
        fakeQueues.timeouts.jobs.filter((j) => j.name === 'deposito-timeout'),
      ).toHaveLength(1);
    });

    it('el plazo nunca pasa de la hora de la cita: sin comprobante se cancela al empezar', async () => {
      await setSettings({ slotHoldEnabled: true, pendingCancelHours: 168 });
      const start = futureSlot(3, 10);
      const { reservations } = await book(newClientDto(), start);
      const r = await row(reservations[0].id);
      expect(r.depositExpiresAt!.getTime()).toBe(start.getTime());

      // Al llegar la hora de la cita el barrido la encuentra vencida y la cancela.
      await prisma.client.reservation.update({
        where: { id: r.id },
        data: {
          scheduledStart: new Date(Date.now() - 60_000),
          scheduledEnd: new Date(Date.now() + 3_600_000),
          depositExpiresAt: new Date(Date.now() - 60_000),
        },
      });
      const expired = await moduleRef
        .get(ReservationsRepository)
        .findExpiredPendingDepositIds(new Date(), 50);
      expect(expired).toContain(r.id);
    });

    it('reagendar recalcula el plazo con el reloj original: nunca pasa de la nueva hora', async () => {
      await setSettings({ slotHoldEnabled: true, pendingCancelHours: 168 });
      const rescheduler = moduleRef.get(ReservationRescheduler);
      const { reservations } = await book(newClientDto(), futureSlot(5, 10));
      const id = reservations[0].id;

      // Dentro de las 168 h desde que se creó, a cualquier hora que corra la
      // prueba: a 7 días caía fuera antes de las 10:00.
      const later = futureSlot(6, 10);
      await rescheduler.execute(id, later);
      expect((await row(id)).depositExpiresAt!.getTime()).toBe(later.getTime());

      const earlier = futureSlot(4, 10);
      await rescheduler.execute(id, earlier);
      const r = await row(id);
      expect(r.depositExpiresAt!.getTime()).toBe(earlier.getTime());
      expect(
        r.slotHeldUntil!.getTime() - r.depositClockStartedAt!.getTime(),
      ).toBe(12 * HOUR);
    });

    it('mientras aparta el cupo lo ocupa; pasadas las 12 h lo libera', async () => {
      await setSettings({ slotHoldEnabled: true });
      const start = futureSlot(5, 10);
      const first = await book(newClientDto('a'), start);

      // Capacidad 1: mientras aparta el cupo, otra persona no obtiene ese horario exacto.
      const blocked = await book(newClientDto('b'), start).catch(() => null);
      if (blocked) {
        expect(blocked.reservations[0].scheduledStart.getTime()).not.toBe(
          start.getTime(),
        );
      }

      // Pasan las 12 h: la primera es fantasma y la segunda toma el horario exacto.
      await prisma.client.reservation.update({
        where: { id: first.reservations[0].id },
        data: { slotHeldUntil: new Date(Date.now() - 1000) },
      });
      const second = await book(newClientDto('c'), start);
      expect(second.reservations[0].scheduledStart.getTime()).toBe(
        start.getTime(),
      );
    });

    it('el SQL crudo de capacidad también excluye al fantasma', async () => {
      await setSettings({ slotHoldEnabled: true });
      const start = futureSlot(6, 10);
      const end = new Date(start.getTime() + HOUR);
      const first = await book(newClientDto(), start);

      const count = () =>
        prisma.client.$transaction((tx) =>
          availability.getMaxConcurrentInWindow(
            tx,
            world.lowCap.categoryId,
            start,
            end,
          ),
        );
      expect(await count()).toBe(1);
      await prisma.client.reservation.update({
        where: { id: first.reservations[0].id },
        data: { slotHeldUntil: new Date(Date.now() - 1000) },
      });
      expect(await count()).toBe(0);
      // Una fila sin plazo (NULL) sigue contando: nunca se pierde por SQL de tres valores.
      await prisma.client.reservation.update({
        where: { id: first.reservations[0].id },
        data: { slotHeldUntil: null },
      });
      expect(await count()).toBe(1);
    });

    it('confirmar un fantasma cuyo cupo tomaron: sin forzar falla, forzando confirma', async () => {
      await setSettings({ slotHoldEnabled: true });
      const start = futureSlot(7, 10);
      const ghost = await book(newClientDto('fantasma'), start);
      await prisma.client.reservation.update({
        where: { id: ghost.reservations[0].id },
        data: { slotHeldUntil: new Date(Date.now() - 1000) },
      });
      await book(newClientDto('nueva'), start);

      await expectAppCode(
        approve.execute({
          reservationId: ghost.reservations[0].id,
          adminUserId: world.admin.id,
          coverage: DepositCoverage.ANTICIPO,
        }),
        'RESERVATION_SLOT_TAKEN',
      );
      expect((await row(ghost.reservations[0].id)).status).toBe(
        ReservationStatus.PENDIENTE_DEPOSITO,
      );

      await approve.execute({
        reservationId: ghost.reservations[0].id,
        adminUserId: world.admin.id,
        coverage: DepositCoverage.ANTICIPO,
        force: true,
      });
      expect((await row(ghost.reservations[0].id)).status).toBe(
        ReservationStatus.CONFIRMADA,
      );
    });

    it('un fantasma con el cupo libre se confirma sin problema', async () => {
      await setSettings({ slotHoldEnabled: true });
      const ghost = await book(newClientDto(), futureSlot(7, 14));
      await prisma.client.reservation.update({
        where: { id: ghost.reservations[0].id },
        data: { slotHeldUntil: new Date(Date.now() - 1000) },
      });
      await approve.execute({
        reservationId: ghost.reservations[0].id,
        adminUserId: world.admin.id,
        coverage: DepositCoverage.ANTICIPO,
      });
      expect((await row(ghost.reservations[0].id)).status).toBe(
        ReservationStatus.CONFIRMADA,
      );
    });

    it('apagar el interruptor devuelve las pendientes a sin plazo', async () => {
      await setSettings({ slotHoldEnabled: true });
      const created = await book(newClientDto(), futureSlot(5, 11));
      const service = new BusinessSettingsService(
        prisma,
        moduleRef.get(EventBusService),
      );
      await service.update({ slotHoldEnabled: false });
      const r = await row(created.reservations[0].id);
      expect(r.depositExpiresAt).toBeNull();
      expect(r.slotHeldUntil).toBeNull();
      expect(r.depositClockStartedAt).toBeNull();
    });
  });

  describe('citas creadas desde el panel', () => {
    it('nacen confirmadas, sin abono ni plazo, con la aprobación apagada', async () => {
      await setSettings({
        depositApprovalRequired: false,
        slotHoldEnabled: true,
      });
      const { reservations } = await book(
        newClientDto(),
        futureSlot(5, 10),
        world.lowCap.treatmentId,
        true,
      );
      const r = await row(reservations[0].id);
      expect(r.status).toBe(ReservationStatus.CONFIRMADA);
      expect(r.depositExpiresAt).toBeNull();
      expect(r.slotHeldUntil).toBeNull();
      expect(await prisma.client.depositRecord.count()).toBe(0);
    });

    it('con la aprobación requerida (por defecto) siguen como siempre', async () => {
      const { reservations } = await book(
        newClientDto(),
        futureSlot(5, 10),
        world.lowCap.treatmentId,
        true,
      );
      expect((await row(reservations[0].id)).status).toBe(
        ReservationStatus.PENDIENTE_DEPOSITO,
      );
    });
  });

  describe('tope de citas pendientes por clienta', () => {
    it('la tercera cita pendiente se rechaza y una cancelada libera lugar', async () => {
      await setSettings({ maxPendingPerClient: 2 });
      const client = newClientDto();
      const a = await book(
        client,
        futureSlot(4, 9),
        world.secondary.treatmentId,
      );
      await book(client, futureSlot(5, 9), world.secondary.treatmentId);
      await expectAppCode(
        book(client, futureSlot(6, 9), world.secondary.treatmentId),
        'PENDING_DEPOSIT_LIMIT',
      );
      await prisma.client.reservation.update({
        where: { id: a.reservations[0].id },
        data: { status: ReservationStatus.CANCELADA },
      });
      await book(client, futureSlot(6, 9), world.secondary.treatmentId);
    });

    it('otra clienta no se ve afectada y sin tope no hay límite', async () => {
      await setSettings({ maxPendingPerClient: 1 });
      await book(
        newClientDto('a'),
        futureSlot(4, 9),
        world.secondary.treatmentId,
      );
      await book(
        newClientDto('b'),
        futureSlot(4, 9),
        world.secondary.treatmentId,
      );
      await setSettings({ maxPendingPerClient: null });
      const client = newClientDto('c');
      for (const d of [4, 5, 6, 7]) {
        await book(client, futureSlot(d, 12), world.secondary.treatmentId);
      }
    });

    it('un combo cuenta como una sola cita', async () => {
      await setSettings({ maxPendingPerClient: 1 });
      const client = newClientDto();
      await create.execute(
        {
          client,
          treatments: [world.secondary.treatmentId, world.tertiary.treatmentId],
          scheduledStart: futureSlot(4, 9).toISOString(),
        },
        { trustedIdentity: false },
      );
      await expectAppCode(
        book(client, futureSlot(5, 9), world.secondary.treatmentId),
        'PENDING_DEPOSIT_LIMIT',
      );
    });

    it('reservas simultáneas de la misma clienta no pasan el tope juntas', async () => {
      await setSettings({ maxPendingPerClient: 3 });
      const client = newClientDto();
      // La clienta ya existe (y tiene 1 cita): las 4 simultáneas solo pueden sumar 2 más.
      await book(client, futureSlot(3, 9), world.secondary.treatmentId);
      const { ok, failedCodes } = await settle(
        [4, 5, 6, 7].map((d) =>
          book(client, futureSlot(d, 9), world.secondary.treatmentId),
        ),
      );
      expect(ok).toHaveLength(2);
      expect(failedCodes.every((c) => c === 'PENDING_DEPOSIT_LIMIT')).toBe(
        true,
      );
      const pending = await prisma.client.reservation.count({
        where: { status: ReservationStatus.PENDIENTE_DEPOSITO },
      });
      expect(pending).toBe(3);
    });
  });

  describe('una transferencia que paga varias citas', () => {
    async function twoBookings() {
      const client = newClientDto();
      const a = await book(
        client,
        futureSlot(4, 9),
        world.secondary.treatmentId,
      );
      const b = await book(
        client,
        futureSlot(6, 9),
        world.secondary.treatmentId,
      );
      return { a: a.reservations[0].id, b: b.reservations[0].id };
    }

    it('200 mil pagan dos citas de días distintos, cada una con su abono de 100 mil', async () => {
      const { a, b } = await twoBookings();
      await addProof(a);
      const result = await approve.executeTransfer({
        reservationId: a,
        amount: 200,
        minimum: 35,
      });
      expect(result.approvedReservationIds.sort()).toEqual([a, b].sort());
      expect((await row(a)).status).toBe(ReservationStatus.CONFIRMADA);
      expect((await row(b)).status).toBe(ReservationStatus.CONFIRMADA);

      const deposits = await prisma.client.depositRecord.findMany({
        orderBy: { createdAt: 'asc' },
      });
      expect(deposits).toHaveLength(2);
      for (const d of deposits) {
        expect(d.status).toBe(DepositStatus.CONFIRMADO);
        expect(Number(d.amount)).toBe(100);
        expect(d.imageUrl).not.toBeNull();
      }
      // Solo el abono original guarda el id del veredicto: no choca con el índice único.
      expect(deposits.filter((d) => d.reservationId === a)).toHaveLength(1);
      expect(deposits.filter((d) => d.reservationId === b)).toHaveLength(1);

      // Cada cita es independiente: tiene su propio anticipo y saldo (precio 50 000).
      const sa = await settlement.compute(a);
      const sb = await settlement.compute(b);
      expect(sa.advanceShared).toBe(false);
      expect(sb.advanceShared).toBe(false);
      expect(sa.advance).toBe(100);
      expect(sb.advance).toBe(100);
    });

    it('un comprobante no paga una cita agendada en otra conversación', async () => {
      const { a, b } = await twoBookings();
      await prisma.client.reservation.update({
        where: { id: b },
        data: { createdAt: new Date(Date.now() - 3 * 24 * HOUR) },
      });
      await addProof(a);
      await approve.executeTransfer({
        reservationId: a,
        amount: 200,
        minimum: 35,
      });
      expect((await row(a)).status).toBe(ReservationStatus.CONFIRMADA);
      expect((await row(b)).status).toBe(ReservationStatus.PENDIENTE_DEPOSITO);
      const deposits = await prisma.client.depositRecord.findMany();
      expect(deposits).toHaveLength(1);
      expect(Number(deposits[0].amount)).toBe(200);
    });

    it('con solo el monto de una cita, la otra sigue pendiente', async () => {
      const { a, b } = await twoBookings();
      await addProof(a);
      await approve.executeTransfer({
        reservationId: a,
        amount: 40,
        minimum: 35,
      });
      expect((await row(a)).status).toBe(ReservationStatus.CONFIRMADA);
      expect((await row(b)).status).toBe(ReservationStatus.PENDIENTE_DEPOSITO);
      expect(await prisma.client.depositRecord.count()).toBe(1);
    });

    it('un reintento no duplica nada: la cita ya confirmada se rechaza', async () => {
      const { a } = await twoBookings();
      await addProof(a);
      await approve.executeTransfer({
        reservationId: a,
        amount: 200,
        minimum: 35,
      });
      await expect(
        approve.executeTransfer({ reservationId: a, amount: 200, minimum: 35 }),
      ).rejects.toBeDefined();
      expect(await prisma.client.depositRecord.count()).toBe(2);
    });

    it('una cita fantasma sin cupo no bloquea el pago de las demás', async () => {
      await setSettings({ slotHoldEnabled: true });
      const client = newClientDto();
      const a = await book(
        client,
        futureSlot(4, 9),
        world.secondary.treatmentId,
      );
      const ghostStart = futureSlot(5, 10);
      const g = await book(client, ghostStart, world.lowCap.treatmentId);
      const c = await book(
        client,
        futureSlot(6, 9),
        world.secondary.treatmentId,
      );
      await prisma.client.reservation.update({
        where: { id: g.reservations[0].id },
        data: { slotHeldUntil: new Date(Date.now() - 1000) },
      });
      await book(newClientDto('otra'), ghostStart, world.lowCap.treatmentId);

      await addProof(a.reservations[0].id);
      await approve.executeTransfer({
        reservationId: a.reservations[0].id,
        amount: 70,
        minimum: 35,
      });
      expect((await row(a.reservations[0].id)).status).toBe(
        ReservationStatus.CONFIRMADA,
      );
      expect((await row(g.reservations[0].id)).status).toBe(
        ReservationStatus.PENDIENTE_DEPOSITO,
      );
      expect((await row(c.reservations[0].id)).status).toBe(
        ReservationStatus.CONFIRMADA,
      );
    });
  });
});
