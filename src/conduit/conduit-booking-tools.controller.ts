import { withLocalTimes } from './tools/bot-reservation-view';
import {
  ConsentService,
  TERMS_POLICY_VERSION,
} from 'src/clients/consent/consent.service';
import { AvailabilityConsultedService } from './availability-consulted.service';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Query,
  Req,
  Logger,
} from '@nestjs/common';
import { ReservationChannel } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { onePerHour, onePerHourByDay } from './tools/bot-slots';
import { ConduitTool } from './decorators/conduit-tool.decorator';
import { VerifiedPhone } from './decorators/verified-phone.decorator';
import {
  ConduitToolOptionsMeta,
  hasVerifiedIdentity,
  type RequestWithConduitContact,
} from './interceptors/conduit-contact.interceptor';
import { RescheduleReservationOrchestrator } from '../reservations/orchestrators/reschedule-reservation.orchestrator';
import { ConduitAvailabilityCalendarDto } from './dto/conduit-availability-calendar.dto';
import {
  prioritizePromoted,
  toBotTreatmentListItem,
  toBotTreatmentDetail,
} from './tools/bot-treatment-view';
import { matchTreatment } from './tools/treatment-matcher';
import { TreatmentsService } from '../catalog/treatments/treatments.service';
import { priceUnitsOf } from '../common/money/price-units';
import { bogotaDay } from './tools/bot-treatment-view';
import { assertNotPast } from './tools/past-dates';
import { TeamQuoteService } from './quotes/team-quote.service';
import { ClientsRepository } from '../clients/repositories/clients.repository';
import { ReservationsService } from '../reservations/reservations.service';
import { CreateReservationOrchestrator } from '../reservations/orchestrators/create-reservation.orchestrator';
import { GetAvailabilityDto } from '../reservations/dto/get-availability.dto';
import { ConduitCreateReservationDto } from './dto/conduit-create-reservation.dto';
import { CancellationLinkService } from '../reservations/service/cancellation-link.service';
import { CancelReservationOrchestrator } from '../reservations/orchestrators/cancel-reservation.orchestrator';
import { buildRescheduleConfirmation } from '../reservations/domain/reservation-customer-confirmation';
import {
  ConduitCancelReservationDto,
  ConduitRescheduleReservationDto,
  ConduitUpcomingReservationsQueryDto,
} from './dto/conduit-cancel-reservation.dto';

const SLOT_ERRORS = new Set<string>([
  'PLACEMENT_NO_SLOT_THAT_DAY',
  'PLACEMENT_NO_CAPACITY',
]);

export const ASSESSMENT_CHOICE =
  'Este servicio requiere valoración: si aún no tiene su precio del equipo, antes de apartar ofrécele dos opciones: valoración en el spa el día de la cita (con el rango) o ya por WhatsApp con una foto de su cabello para darle su precio.';

export const EXPIRED_PROMOTION =
  'La promoción de este servicio vence antes de este día: no aplica a esta cita. No la menciones y usa el precio sin descuento.';

@Controller({ path: 'conduit/booking', version: '1' })
@ConduitTool()
export class ConduitBookingToolsController {
  private readonly logger = new Logger(ConduitBookingToolsController.name);

  constructor(
    private readonly treatmentsService: TreatmentsService,
    private readonly reservationsService: ReservationsService,
    private readonly createReservation: CreateReservationOrchestrator,
    private readonly cancelReservation: CancelReservationOrchestrator,
    private readonly rescheduleReservation: RescheduleReservationOrchestrator,
    private readonly clientsRepository: ClientsRepository,
    private readonly cancellationLinks: CancellationLinkService,
    private readonly teamQuotes: TeamQuoteService,
    private readonly consulted: AvailabilityConsultedService,
    private readonly consentService: ConsentService,
  ) {}

  @ConduitToolOptionsMeta({ publicData: true })
  @Get('treatments')
  async findTreatments(
    @Req() req: RequestWithConduitContact,
    @Query('categoryId') categoryId?: string,
  ) {
    const phone = req.conduitContact?.phone;
    const [treatments, client] = await Promise.all([
      this.treatmentsService.findAll(categoryId),
      phone ? this.clientsRepository.findByPhone(phone) : null,
    ]);
    return prioritizePromoted(
      treatments.map((treatment) => toBotTreatmentListItem(treatment, client)),
    );
  }

  /**
   * Ficha de un tratamiento por el nombre que la clienta usó. Solo acierta
   * cuando el nombre identifica un único tratamiento; si es ambiguo devuelve
   * las opciones y si no lo reconoce, `not_found`.
   */
  @ConduitToolOptionsMeta({ publicData: true })
  @Get('treatments/detail')
  async findTreatmentDetail(
    @Req() req: RequestWithConduitContact,
    @Query('query') query?: string,
  ) {
    const phone = req.conduitContact?.phone;
    const [treatments, client] = await Promise.all([
      this.treatmentsService.findAll(),
      phone ? this.clientsRepository.findByPhone(phone) : null,
    ]);
    const match = matchTreatment(query ?? '', treatments);
    if (match.status === 'found') {
      return {
        status: 'found' as const,
        ...toBotTreatmentDetail(match.treatment, client),
      };
    }
    if (match.status === 'ambiguous') {
      return {
        status: 'ambiguous' as const,
        options: match.options.map((t) => ({ id: t.id, name: t.name })),
        optionNames: match.options.map((t) => `• ${t.name}`),
      };
    }
    return { status: 'not_found' as const };
  }

  @ConduitToolOptionsMeta({ publicData: true })
  @Get('availability')
  async getAvailability(
    @Query() query: GetAvailabilityDto,
    @Req() req: RequestWithConduitContact,
  ) {
    assertNotPast(query.date, query.date);
    await this.consulted.markDay(req.conduitContact?.phone, query.date);
    const [slots, assessment] = await Promise.all([
      this.reservationsService.getAvailability(query.treatmentId, query.date),
      this.availabilityNotes([query.treatmentId], query.date, req),
    ]);
    return {
      treatmentId: query.treatmentId,
      date: query.date,
      slots: onePerHour(slots),
      ...assessment,
    };
  }

  /**
   * Disponibilidad de uno o varios servicios (combo) en un rango de días.
   * Al reagendar se puede pasar `reservationId` (la cita a mover) en lugar de
   * los servicios: el servidor toma el servicio de esa cita.
   */
  @ConduitToolOptionsMeta({ publicData: true })
  @Get('availability/calendar')
  async getAvailabilityCalendar(
    @Query() query: ConduitAvailabilityCalendarDto,
    @Req() req: RequestWithConduitContact,
  ) {
    const phone = req.conduitContact?.phone;
    const rescheduling =
      query.purpose === 'RESCHEDULE' || query.reservationId !== undefined;
    if (query.reservationId !== undefined && query.purpose === 'CREATE') {
      throw new BadRequestException(
        'reservationId solo se usa para reagendar (purpose=RESCHEDULE).',
      );
    }
    assertNotPast(query.from, query.to);
    const treatmentIds = await this.calendarTreatments(query, phone);

    if (!rescheduling) {
      await this.consulted.markRange(phone, query.from, query.to);
    }
    const [calendar, assessment] = await Promise.all([
      this.reservationsService
        .getAvailabilityCalendar({
          treatmentIds,
          from: query.from,
          to: query.to,
          purpose: query.purpose,
        })
        .catch((error: unknown) => {
          // Con reservationId el servicio salió de la cita: el aviso sobre
          // mezclar ids no aplica y confundiría.
          throw query.reservationId === undefined
            ? this.withTreatmentIdHint(error)
            : error;
        }),
      // Al reagendar la cita ya está apartada: la valoración previa y la
      // promoción vigente no aplican y solo llevan al modelo a preguntar de más.
      rescheduling
        ? Promise.resolve({})
        : this.availabilityNotes(treatmentIds, query.from, req),
    ]);
    return {
      ...calendar,
      days: onePerHourByDay(calendar.days),
      ...assessment,
    };
  }

  /**
   * Servicios a consultar. Con `reservationId` se toman de la cita, buscada solo
   * entre las próximas de la clienta verificada del chat: una cita ajena o
   * inexistente es indistinguible (misma respuesta) y no se filtra nada.
   */
  private async calendarTreatments(
    query: ConduitAvailabilityCalendarDto,
    phone: string | null | undefined,
  ): Promise<string[]> {
    if (query.reservationId === undefined) {
      if (!query.treatmentIds?.length) {
        throw new BadRequestException(
          'Indica treatmentIds (ids de servicio) o, para reagendar, reservationId.',
        );
      }
      return query.treatmentIds;
    }
    if (!phone) throw new AppException('CONTACT_NOT_VERIFIED');
    const { days } = await this.cancelReservation.listUpcomingByPhone(phone);
    const own = days
      .flatMap((day) => day.reservations)
      .find((r) => r.reservationId === query.reservationId);
    if (!own) {
      throw new NotFoundException(
        'No encontré esa cita entre las próximas citas de la clienta. Usa un reservationId devuelto por reservas_proximas.',
      );
    }
    return [own.treatmentId];
  }

  /**
   * El error genérico "tratamientos no existen" no le dice al modelo qué corregir
   * y es el que provoca confundir el id de una cita con el de un servicio.
   */
  private withTreatmentIdHint(error: unknown): unknown {
    if (!(error instanceof NotFoundException)) return error;
    return new NotFoundException(
      `${error.message}. treatmentIds debe contener ids de servicio (treatmentId de reservas_proximas, o id de listar_tratamientos), nunca el reservationId de una cita. Para reagendar pasa reservationId con purpose=RESCHEDULE.`,
    );
  }

  private async availabilityNotes(
    treatmentIds: string[],
    day: string,
    req: RequestWithConduitContact,
  ): Promise<{ valoracion?: string; promocion?: string }> {
    const wanted = new Set(treatmentIds);
    const chosen = (await this.treatmentsService.findAll()).filter((t) =>
      wanted.has(t.id),
    );
    const expired = chosen.some(
      (t) =>
        t.activePromotion?.endsAt && bogotaDay(t.activePromotion.endsAt) < day,
    );
    const promotion = expired ? { promocion: EXPIRED_PROMOTION } : {};
    const assessed = chosen
      .filter((t) => t.requiresPriorAssessment)
      .map((t) => t.id);
    if (assessed.length === 0) return promotion;
    const phone = req.conduitContact?.phone;
    if (phone && hasVerifiedIdentity(req)) {
      const quoted = new Set(
        (await this.teamQuotes.activeFor(phone)).map((q) => q.treatmentId),
      );
      if (assessed.every((id) => quoted.has(id))) return promotion;
    }
    return { ...promotion, valoracion: ASSESSMENT_CHOICE };
  }

  @Post('reservations')
  async create(
    @Body() dto: ConduitCreateReservationDto,
    @Req() req: RequestWithConduitContact,
  ) {
    const treatments = await this.resolveTreatmentIds(dto);
    const phone = req.conduitContact?.phone;
    await this.consulted.assertConsulted(phone, new Date(dto.scheduledStart));
    const quotes =
      phone && hasVerifiedIdentity(req)
        ? (await this.teamQuotes.activeFor(phone)).filter((q) =>
            treatments.includes(q.treatmentId),
          )
        : [];
    try {
      const result = await this.createReservation.execute(
        {
          client: dto.client,
          dependent: dto.dependent,
          treatments,
          scheduledStart: dto.scheduledStart,
          channel: ReservationChannel.WHATSAPP,
        },
        {
          trustedIdentity: hasVerifiedIdentity(req),
          priceOverrides: new Map(
            quotes.map((q) => [q.treatmentId, priceUnitsOf(q.price)]),
          ),
        },
      );
      await this.recordTermsAcceptance(result.reservations[0]?.clientId);
      await this.teamQuotes.markUsed(
        quotes.flatMap((q) => {
          const reservation = result.reservations.find(
            (r) => r.treatmentId === q.treatmentId,
          );
          return reservation
            ? [{ quoteId: q.id, reservationId: reservation.id }]
            : [];
        }),
      );
      return result;
    } catch (error) {
      throw await this.withAlternatives(error, treatments, dto.scheduledStart);
    }
  }

  /**
   * Confirmar la reserva por el chat es la aceptación de los términos del
   * servicio (el bot los menciona en la pregunta de confirmación mientras no
   * estén aceptados): queda guardada una sola vez y no se vuelve a pedir. Un
   * fallo aquí no debe tumbar una reserva ya creada.
   */
  private async recordTermsAcceptance(
    clientId: string | undefined,
  ): Promise<void> {
    if (!clientId) return;
    try {
      await this.consentService.ensureTermsConsent(clientId, {
        accepted: true,
        policyVersion: TERMS_POLICY_VERSION,
      });
    } catch (error) {
      this.logger.warn(
        `No se pudo registrar la aceptación de términos de la reserva: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  @ConduitToolOptionsMeta({ requiresVerifiedContact: true })
  @Get('reservations/upcoming')
  async findUpcoming(
    @Query() _query: ConduitUpcomingReservationsQueryDto,
    @VerifiedPhone() phone: string,
  ) {
    return withLocalTimes(
      await this.cancelReservation.listUpcomingByPhone(phone),
    );
  }

  @ConduitToolOptionsMeta({ requiresVerifiedContact: true })
  @Get('reservations/cancellation-link')
  async cancellationLink(
    @Query() _query: ConduitUpcomingReservationsQueryDto,
    @VerifiedPhone() phone: string,
  ) {
    const { days } = await this.cancelReservation.listUpcomingByPhone(phone);
    const next = days[0]?.reservations[0];
    if (!next) return { hasUpcoming: false as const };

    const issued = await this.cancellationLinks.issue(next.reservationId, {
      send: false,
    });
    return {
      hasUpcoming: true as const,
      reservationId: next.reservationId,
      url: issued.url,
      treatment: next.treatment,
      scheduledStart: next.scheduledStart,
      expiresAt: issued.expiresAt,
      sameDayCount: days[0].reservations.length,
      upcomingDays: days.length,
    };
  }

  @ConduitToolOptionsMeta({ requiresVerifiedContact: true })
  @HttpCode(HttpStatus.OK)
  @Post('reservations/cancel')
  cancel(
    @Body() dto: ConduitCancelReservationDto,
    @VerifiedPhone() phone: string,
  ) {
    return this.cancelReservation.executeVerifiedByPhone({
      reservationId: dto.reservationId,
      phone,
      scope: dto.scope,
      channel: 'WHATSAPP',
      reason: dto.reason,
    });
  }

  /** Reagendar desde el bot: misma lógica y eventos que el reagendamiento público. */
  @ConduitToolOptionsMeta({ requiresVerifiedContact: true })
  @HttpCode(HttpStatus.OK)
  @Post('reservations/reschedule')
  async reschedule(
    @Body() dto: ConduitRescheduleReservationDto,
    @VerifiedPhone() phone: string,
  ) {
    const reservation = await this.rescheduleReservation.execute(
      dto.reservationId,
      phone,
      new Date(dto.newScheduledStart),
    );
    return {
      ...reservation,
      customerConfirmation: buildRescheduleConfirmation({
        scheduledStart: reservation.scheduledStart,
        status: reservation.status,
        forDependent: reservation.dependentId !== null,
      }),
    };
  }

  private async resolveTreatmentIds(
    dto: ConduitCreateReservationDto,
  ): Promise<string[]> {
    const ids = dto.treatments ?? [];
    const names = dto.treatmentNames ?? [];
    if (ids.length === 0 && names.length === 0) {
      throw new BadRequestException(
        'Indica los servicios con treatments (ids) o treatmentNames (nombres).',
      );
    }
    if (names.length === 0) return ids;

    const catalog = await this.treatmentsService.findAll();
    const resolved = [...ids];
    for (const name of names) {
      const match = matchTreatment(name, catalog);
      if (match.status === 'found') {
        resolved.push(match.treatment.id);
      } else if (match.status === 'ambiguous') {
        throw new BadRequestException(
          `El servicio "${name}" coincide con varios (${match.options.map((t) => t.name).join(', ')}). Pregúntale a la clienta cuál es.`,
        );
      } else {
        throw new BadRequestException(
          `No encontré el servicio "${name}" en el catálogo.`,
        );
      }
    }
    return [...new Set(resolved)];
  }

  /**
   * Si el horario pedido no está disponible, el error lleva los próximos
   * horarios libres para que el bot los ofrezca sin consultar de nuevo.
   */
  private async withAlternatives(
    error: unknown,
    treatments: string[],
    scheduledStart: string,
  ): Promise<unknown> {
    if (!(error instanceof AppException) || !SLOT_ERRORS.has(error.code)) {
      return error;
    }
    try {
      const from = scheduledStart.slice(0, 10);
      const to = new Date(`${from}T00:00:00Z`);
      to.setUTCDate(to.getUTCDate() + 8);
      const calendar = await this.reservationsService.getAvailabilityCalendar({
        treatmentIds: treatments,
        from,
        to: to.toISOString().slice(0, 10),
      });
      const alternatives = calendar.days
        .filter((day) => day.available && day.slots.length > 0)
        .slice(0, 3)
        .map((day) => ({
          date: day.date,
          times: onePerHour(day.slots)
            .slice(0, 4)
            .map((slot) => slot.localTime),
        }));
      if (alternatives.length === 0) return error;
      return new AppException(error.code, {
        details: { ...error.details, alternatives },
      });
    } catch {
      return error;
    }
  }
}
