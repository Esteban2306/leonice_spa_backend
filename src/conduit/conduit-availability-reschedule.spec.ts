import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConduitBookingToolsController } from './conduit-booking-tools.controller';
import { ConduitAvailabilityCalendarDto } from './dto/conduit-availability-calendar.dto';
import { CONDUIT_TOOL_CATALOG } from './tools/conduit-tool-catalog';
import { CancelReservationOrchestrator } from '../reservations/orchestrators/cancel-reservation.orchestrator';

const RESERVATION = '84eb137a-f949-4593-9680-9aea48df5985';
const TREATMENT = '5b1e993f-b323-4ff0-bbd8-9aa0469563d0';
const OTHER_RESERVATION = 'cf3c1fa9-37da-4860-8b73-6cbc5d1c3558';

const upcoming = {
  days: [
    {
      date: '2026-12-07',
      reservations: [
        {
          reservationId: RESERVATION,
          treatmentId: TREATMENT,
          treatment: 'Terapia de reparación',
        },
      ],
    },
  ],
};

function build(over: { calendar?: jest.Mock; treatments?: unknown[] } = {}) {
  const findAll = jest.fn(() => Promise.resolve(over.treatments ?? []));
  const getAvailabilityCalendar =
    over.calendar ??
    jest.fn(() => Promise.resolve({ treatmentIds: [TREATMENT], days: [] }));
  const listUpcomingByPhone = jest.fn(() => Promise.resolve(upcoming));
  const markRange = jest.fn(() => Promise.resolve());
  const controller = new ConduitBookingToolsController(
    { findAll } as never,
    { getAvailabilityCalendar } as never,
    {} as never,
    { listUpcomingByPhone } as never,
    {} as never,
    {} as never,
    {} as never,
    { activeFor: jest.fn(() => Promise.resolve([])) } as never,
    { markDay: jest.fn(), markRange, assertConsulted: jest.fn() } as never,
    { ensureTermsConsent: jest.fn(() => Promise.resolve()) } as never,
  );
  return {
    controller,
    getAvailabilityCalendar,
    listUpcomingByPhone,
    markRange,
    findAll,
  };
}

const req = (phone: string | null) =>
  ({ conduitContact: { phone, lid: null } }) as never;
const range = { from: '2026-12-09', to: '2026-12-09' };

const ONLY_DATE_FAKED = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-11-20T12:00:00Z'),
    doNotFake: [...ONLY_DATE_FAKED],
  });
});

afterAll(() => {
  jest.useRealTimers();
});

describe('disponibilidad_combo al reagendar con reservationId', () => {
  it('toma el servicio de la cita de la clienta, ignora treatmentIds y no registra la consulta como nueva reserva', async () => {
    const { controller, getAvailabilityCalendar, markRange } = build();
    await controller.getAvailabilityCalendar(
      {
        reservationId: RESERVATION,
        // El modelo se equivocaba aquí: mandaba el id de la cita.
        treatmentIds: [RESERVATION],
        purpose: 'RESCHEDULE',
        ...range,
      } as never,
      req('573001112233'),
    );

    expect(getAvailabilityCalendar).toHaveBeenCalledWith(
      expect.objectContaining({ treatmentIds: [TREATMENT] }),
    );
    expect(markRange).not.toHaveBeenCalled();
  });

  it('busca la cita solo con el teléfono verificado del chat', async () => {
    const { controller, listUpcomingByPhone } = build();
    await controller.getAvailabilityCalendar(
      { reservationId: RESERVATION, purpose: 'RESCHEDULE', ...range } as never,
      req('573001112233'),
    );
    expect(listUpcomingByPhone).toHaveBeenCalledTimes(1);
    expect(listUpcomingByPhone).toHaveBeenCalledWith('573001112233');
  });

  it('si el servicio de la cita ya no está activo, el error no lleva el aviso de ids', async () => {
    const calendar = jest.fn(() =>
      Promise.reject(
        new NotFoundException('Uno o más tratamientos no existen'),
      ),
    );
    const { controller } = build({ calendar });
    const error = await controller
      .getAvailabilityCalendar(
        {
          reservationId: RESERVATION,
          purpose: 'RESCHEDULE',
          ...range,
        } as never,
        req('573001112233'),
      )
      .catch((e: unknown) => e as NotFoundException);
    expect((error as NotFoundException).message).not.toContain(
      'nunca el reservationId',
    );
  });

  it('reservationId sin purpose se trata como reagendar', async () => {
    const { controller, markRange } = build();
    await controller.getAvailabilityCalendar(
      { reservationId: RESERVATION, ...range },
      req('573001112233'),
    );
    expect(markRange).not.toHaveBeenCalled();
  });

  it('una cita ajena o inexistente da la misma respuesta y no consulta disponibilidad', async () => {
    const { controller, getAvailabilityCalendar } = build();
    await expect(
      controller.getAvailabilityCalendar(
        { reservationId: OTHER_RESERVATION, ...range },
        req('573001112233'),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(getAvailabilityCalendar).not.toHaveBeenCalled();
  });

  it('sin teléfono verificado no se resuelve ninguna cita', async () => {
    const { controller, listUpcomingByPhone } = build();
    await expect(
      controller.getAvailabilityCalendar(
        { reservationId: RESERVATION, ...range },
        req(null),
      ),
    ).rejects.toMatchObject({ code: 'CONTACT_NOT_VERIFIED' });
    expect(listUpcomingByPhone).not.toHaveBeenCalled();
  });

  it('reservationId con purpose=CREATE es un error', async () => {
    const { controller } = build();
    await expect(
      controller.getAvailabilityCalendar(
        { reservationId: RESERVATION, purpose: 'CREATE', ...range } as never,
        req('573001112233'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sin treatmentIds ni reservationId pide uno de los dos', async () => {
    const { controller } = build();
    await expect(
      controller.getAvailabilityCalendar({ ...range }, req('573001112233')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('notas de valoración y promoción según el propósito', () => {
  const assessed = [
    { id: TREATMENT, requiresPriorAssessment: true, activePromotion: null },
  ];

  it('al reagendar no se añaden: la cita ya está apartada', async () => {
    const { controller, findAll } = build({ treatments: assessed });
    const result = await controller.getAvailabilityCalendar(
      { reservationId: RESERVATION, purpose: 'RESCHEDULE', ...range } as never,
      req('573001112233'),
    );
    expect(findAll).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty('valoracion');
    expect(result).not.toHaveProperty('promocion');
  });

  it('al reagendar con treatmentIds tampoco', async () => {
    const { controller, findAll } = build({ treatments: assessed });
    const result = await controller.getAvailabilityCalendar(
      { treatmentIds: [TREATMENT], purpose: 'RESCHEDULE', ...range } as never,
      req('573001112233'),
    );
    expect(findAll).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty('valoracion');
  });

  it('en una reserva nueva se mantienen (la valoración sigue ofreciéndose)', async () => {
    const { controller, findAll } = build({ treatments: assessed });
    await controller.getAvailabilityCalendar(
      { treatmentIds: [TREATMENT], purpose: 'CREATE', ...range } as never,
      req('573001112233'),
    );
    expect(findAll).toHaveBeenCalledTimes(1);
  });
});

describe('disponibilidad_combo con treatmentIds (camino de siempre)', () => {
  it('sigue consultando por servicios y registra la consulta si es una reserva nueva', async () => {
    const {
      controller,
      getAvailabilityCalendar,
      markRange,
      listUpcomingByPhone,
    } = build();
    await controller.getAvailabilityCalendar(
      { treatmentIds: [TREATMENT], purpose: 'CREATE', ...range } as never,
      req('573001112233'),
    );
    expect(getAvailabilityCalendar).toHaveBeenCalledWith(
      expect.objectContaining({ treatmentIds: [TREATMENT] }),
    );
    expect(markRange).toHaveBeenCalledTimes(1);
    expect(listUpcomingByPhone).not.toHaveBeenCalled();
  });

  it('el 404 de servicios inexistentes explica que no se manda el id de una cita', async () => {
    const calendar = jest.fn(() =>
      Promise.reject(
        new NotFoundException(
          'Uno o más tratamientos no existen o no están activos',
        ),
      ),
    );
    const { controller } = build({ calendar });
    const error = await controller
      .getAvailabilityCalendar(
        { treatmentIds: [RESERVATION], ...range },
        req('573001112233'),
      )
      .catch((e: unknown) => e as NotFoundException);

    expect(error).toBeInstanceOf(NotFoundException);
    const message = (error as NotFoundException).message;
    expect(message).toContain('no existen o no están activos');
    expect(message).toContain('reservationId');
    expect(message).toContain('RESCHEDULE');
  });

  it('un error que no es 404 se propaga sin cambios', async () => {
    const boom = new Error('db caída');
    const { controller } = build({
      calendar: jest.fn(() => Promise.reject(boom)),
    });
    await expect(
      controller.getAvailabilityCalendar(
        { treatmentIds: [TREATMENT], ...range },
        req('573001112233'),
      ),
    ).rejects.toBe(boom);
  });
});

describe('ConduitAvailabilityCalendarDto', () => {
  const check = (plain: Record<string, unknown>) =>
    validate(plainToInstance(ConduitAvailabilityCalendarDto, plain));

  it('acepta treatmentIds separados por coma', async () => {
    expect(
      await check({ treatmentIds: `${TREATMENT},${RESERVATION}`, ...range }),
    ).toHaveLength(0);
  });

  it('acepta reservationId sin treatmentIds', async () => {
    expect(
      await check({
        reservationId: RESERVATION,
        purpose: 'RESCHEDULE',
        ...range,
      }),
    ).toHaveLength(0);
  });

  it('rechaza si no hay ninguno de los dos', async () => {
    expect((await check({ ...range })).length).toBeGreaterThan(0);
  });

  it('rechaza un reservationId que no es UUID y treatmentIds que no lo son', async () => {
    expect(
      (await check({ reservationId: 'PENDIENTE', ...range })).length,
    ).toBeGreaterThan(0);
    expect(
      (await check({ treatmentIds: 'PENDIENTE', ...range })).length,
    ).toBeGreaterThan(0);
  });
});

describe('reservas_proximas incluye el servicio de cada cita', () => {
  it('cada cita trae treatmentId junto al reservationId', async () => {
    const repository = {
      findUpcomingForClientPhone: jest.fn(() =>
        Promise.resolve([
          {
            id: RESERVATION,
            treatmentId: TREATMENT,
            status: 'CONFIRMADA',
            scheduledStart: new Date('2026-12-07T14:00:00Z'),
            scheduledEnd: new Date('2026-12-07T15:00:00Z'),
            comboGroupId: null,
            dependent: null,
            treatment: { name: 'Terapia de reparación' },
          },
        ]),
      ),
    };
    const orchestrator = new CancelReservationOrchestrator(
      {} as never,
      repository as never,
      {} as never,
    );
    const { days } = await orchestrator.listUpcomingByPhone('573001112233');
    expect(days[0].reservations[0]).toMatchObject({
      reservationId: RESERVATION,
      treatmentId: TREATMENT,
      treatment: 'Terapia de reparación',
    });
  });
});

describe('disponibilidad_combo sin servicios al agendar', () => {
  it('el error dice qué falta', async () => {
    const dto = plainToInstance(ConduitAvailabilityCalendarDto, {
      from: '2026-12-04',
      to: '2026-12-11',
      purpose: 'CREATE',
    });
    const errors = await validate(dto);
    const messages = errors.flatMap((e) => Object.values(e.constraints ?? {}));
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) {
      expect(message).toContain('treatmentIds es obligatorio');
      expect(message).toContain('Nunca el reservationId');
    }
  });

  it('la herramienta exige treatmentIds siempre y reservationId es un apoyo solo al reagendar', () => {
    const tool = CONDUIT_TOOL_CATALOG.find(
      (t) => t.name === 'disponibilidad_combo',
    )!;
    expect(tool.description).toContain('Pasa siempre treatmentIds');
    expect(tool.description).toContain('Al reagendar usa además');
    expect(
      (tool.parametersSchema as { required: string[] }).required,
    ).toContain('treatmentIds');
    const props = (
      tool.parametersSchema as {
        properties: Record<string, { description?: string }>;
      }
    ).properties;
    expect(props.treatmentIds.description).toContain('Obligatorio');
  });
});
