import { LeadFollowUpService } from '../lead-follow-up.service';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import {
  AutomationExecutionResult,
  AutomationExecutionType,
  ReservationStatus,
} from '@prisma/client';
import {
  QUEUE_NAMES,
  JOB_NAMES,
} from '../../infrastructure/queue/queue.constants';
import { ReservationsRepository } from '../../reservations/repositories/reservations.repository';
import {
  ConduitApiClient,
  type ConduitSendContext,
} from '../../conduit/client/conduit-api.client';
import { conduitIdempotencyKey } from '../../conduit/client/conduit-idempotency-key';
import { formatNotificationDateTime } from '../utils/format-notification-date';
import { AutomationExecutionRepository } from '../repositories/automation-execution.repository';
import { MarketingFrequencyService } from '../../marketing/marketing-frequency.service';
import { cooldownReason } from '../../marketing/marketing-frequency';
import {
  buildFollowUpMessage,
  followUpCategory,
} from '../domain/follow-up-message';
import { assertMessageDelivered } from '../utils/assert-message-delivered';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { ReactivationJobData } from '../listeners/schedule-reactivation.listener';
import { ConsentService } from 'src/clients/consent/consent.service';
import { ConduitTemplateResolver } from '../../conduit/templates/conduit-template-resolver';
import { ConduitSystemPauseService } from '../../conduit/pause/conduit-system-pause.service';
import {
  AdminDepositTimeoutNoticeJobData,
  AdminClientCancellationNoticeJobData,
  AdminRescheduleNoticeJobData,
  AdminHandoffNoticeJobData,
  AdminInProgressNoticeJobData,
  ClientEventTicketNoticeJobData,
  AdminProductPurchaseNoticeJobData,
  AdminProductPaymentNoticeJobData,
  ClientProductPaymentNoticeJobData,
  AdminReceiptNoticeJobData,
  AdminStalledChatNoticeJobData,
  CancellationLinkNoticeJobData,
  ClientCancellationNoticeJobData,
  ClientCancelledByAdminNoticeJobData,
  ClientDepositRejectedNoticeJobData,
  ClientReservationConfirmedNoticeJobData,
  ClientDepositReminderJobData,
  RescheduleNoticeJobData,
} from '../domain/operational-notifications.constants';
import { OperationalNotificationsService } from '../operational-notifications.service';
import { ClientRetentionService } from '../../client-privacy/client-retention.service';

interface ReminderJobData {
  reservationId: string;
  scheduledStart?: string;
}

type AutomationJobData =
  | ReminderJobData
  | ReactivationJobData
  | AdminDepositTimeoutNoticeJobData
  | ClientDepositRejectedNoticeJobData
  | ClientReservationConfirmedNoticeJobData
  | ClientCancelledByAdminNoticeJobData
  | RescheduleNoticeJobData
  | AdminRescheduleNoticeJobData
  | ClientCancellationNoticeJobData
  | AdminClientCancellationNoticeJobData
  | CancellationLinkNoticeJobData
  | AdminHandoffNoticeJobData
  | AdminProductPurchaseNoticeJobData
  | AdminProductPaymentNoticeJobData
  | ClientProductPaymentNoticeJobData
  | AdminReceiptNoticeJobData
  | AdminStalledChatNoticeJobData
  | AdminInProgressNoticeJobData
  | ClientEventTicketNoticeJobData
  | ClientDepositReminderJobData;

const CLIENT_FACING_JOBS: ReadonlySet<string> = new Set([
  JOB_NAMES.RESERVATION_REMINDER_CHECK,
  JOB_NAMES.REACTIVATION_CHECK,
  JOB_NAMES.NOTIFY_CLIENT_DEPOSIT_REJECTED,
  JOB_NAMES.NOTIFY_CLIENT_RESERVATION_CONFIRMED,
  JOB_NAMES.SEND_CLIENT_DEPOSIT_REMINDER,
  JOB_NAMES.LEAD_FOLLOW_UP_SWEEP,
  JOB_NAMES.NOTIFY_CLIENT_CANCELLED_BY_ADMIN,
  JOB_NAMES.NOTIFY_CLIENT_RESCHEDULED,
  JOB_NAMES.NOTIFY_CLIENT_CANCELLATION_CONFIRMED,
  JOB_NAMES.SEND_CLIENT_CANCELLATION_LINK,
  JOB_NAMES.NOTIFY_CLIENT_EVENT_TICKET,
  JOB_NAMES.NOTIFY_CLIENT_EVENT_WINNER,
  JOB_NAMES.NOTIFY_CLIENT_PRODUCT_PAYMENT_REJECTED,
  JOB_NAMES.NOTIFY_CLIENT_PRODUCT_ORDER_READY,
]);

const PAUSED_REASON = 'Sistema en pausa: no se envió el mensaje';

@Processor(QUEUE_NAMES.AUTOMATION_COMMUNICATIONS)
export class AutomationCommunicationsProcessor extends WorkerHost {
  private readonly logger = new Logger(AutomationCommunicationsProcessor.name);

  constructor(
    private readonly reservationsRepository: ReservationsRepository,
    private readonly conduitApiClient: ConduitApiClient,
    private readonly executions: AutomationExecutionRepository,
    private readonly prisma: PrismaService,
    private readonly consentService: ConsentService,
    private readonly notifications: OperationalNotificationsService,
    private readonly templates: ConduitTemplateResolver,
    private readonly retention: ClientRetentionService,
    private readonly frequency: MarketingFrequencyService,
    private readonly systemPause: ConduitSystemPauseService,
    private readonly leadFollowUp: LeadFollowUpService,
  ) {
    super();
  }

  async process(job: Job<AutomationJobData>): Promise<void> {
    const ctx: ConduitSendContext = {
      idempotencyKey: conduitIdempotencyKey(job),
      companyEventId: `${job.name}:${job.id}`,
    };

    if (
      CLIENT_FACING_JOBS.has(job.name) &&
      (await this.systemPause.isPaused())
    ) {
      await this.skipWhilePaused(job);
      return;
    }

    switch (job.name) {
      case JOB_NAMES.RESERVATION_REMINDER_CHECK:
        return this.sendReminder(
          (job.data as ReminderJobData).reservationId,
          ctx,
          job.data as ReminderJobData,
          job.timestamp,
        );
      case JOB_NAMES.REACTIVATION_CHECK:
        return this.checkReactivation(job.data as ReactivationJobData, ctx);
      case JOB_NAMES.CLIENT_RETENTION_SWEEP:
        await this.retention.sweep();
        return;
      case JOB_NAMES.NOTIFY_ADMIN_DEPOSIT_TIMEOUT:
        return this.notifications.notifyAdminDepositTimeout(
          job.data as AdminDepositTimeoutNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_DEPOSIT_REJECTED:
        return this.notifications.notifyClientDepositRejected(
          job.data as ClientDepositRejectedNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_RESERVATION_CONFIRMED:
        return this.notifications.notifyClientReservationConfirmed(
          job.data as ClientReservationConfirmedNoticeJobData,
          ctx,
        );
      case JOB_NAMES.SEND_CLIENT_DEPOSIT_REMINDER:
        return this.notifications.notifyClientDepositReminder(
          job.data as ClientDepositReminderJobData,
          ctx,
        );
      case JOB_NAMES.LEAD_FOLLOW_UP_SWEEP:
        await this.leadFollowUp.sweep(ctx);
        return;
      case JOB_NAMES.NOTIFY_CLIENT_CANCELLED_BY_ADMIN:
        return this.notifications.notifyClientCancelledByAdmin(
          job.data as ClientCancelledByAdminNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_RESCHEDULED:
        return this.notifications.notifyClientRescheduled(
          job.data as RescheduleNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_RESCHEDULED:
        return this.notifications.notifyAdminRescheduled(
          job.data as AdminRescheduleNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_CANCELLATION_CONFIRMED:
        return this.notifications.notifyClientCancellationConfirmed(
          job.data as ClientCancellationNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_CLIENT_CANCELLED:
        return this.notifications.notifyAdminClientCancelled(
          job.data as AdminClientCancellationNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_HANDOFF:
        return this.notifications.notifyAdminHandoff(
          job.data as AdminHandoffNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_PRODUCT_PURCHASE:
        return this.notifications.notifyAdminProductPurchase(
          job.data as AdminProductPurchaseNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_PRODUCT_PAYMENT:
        return this.notifications.notifyAdminProductPayment(
          job.data as AdminProductPaymentNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_PRODUCT_PAYMENT_REJECTED:
        return this.notifications.notifyClientProductPaymentRejected(
          job.data as ClientProductPaymentNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_PRODUCT_ORDER_READY:
        return this.notifications.notifyClientProductOrderReady(
          job.data as ClientProductPaymentNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_EVENT_TICKET:
        return this.notifications.notifyClientEventTicket(
          job.data as ClientEventTicketNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_CLIENT_EVENT_WINNER:
        return this.notifications.notifyClientEventWinner(
          job.data as ClientEventTicketNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_IN_PROGRESS:
        return this.notifications.notifyAdminInProgress(
          job.data as AdminInProgressNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_RECEIPT_ISSUE:
        return this.notifications.notifyAdminReceiptIssue(
          job.data as AdminReceiptNoticeJobData,
          ctx,
        );
      case JOB_NAMES.NOTIFY_ADMIN_STALLED_CHAT:
        return this.notifications.notifyAdminStalledChat(
          job.data as AdminStalledChatNoticeJobData,
          ctx,
        );
      case JOB_NAMES.SEND_CLIENT_CANCELLATION_LINK:
        return this.notifications.sendClientCancellationLink(
          job.data as CancellationLinkNoticeJobData,
          ctx,
        );
      default:
        this.logger.warn(`Job desconocido recibido: ${job.name}`);
    }
  }

  private async skipWhilePaused(job: Job<AutomationJobData>): Promise<void> {
    const type = this.resolveExecutionType(job.name);
    if (!type) return;
    const data = job.data as { reservationId?: string; clientId?: string };
    await this.executions.log({
      type,
      result: AutomationExecutionResult.SKIPPED,
      reservationId: data.reservationId,
      clientId: data.clientId,
      reason: PAUSED_REASON,
    });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<AutomationJobData> | undefined, error: Error) {
    if (!job) return;

    const maxAttempts = job.opts.attempts ?? 1;
    const isFinal =
      error instanceof UnrecoverableError || job.attemptsMade >= maxAttempts;

    if (!isFinal) {
      this.logger.warn(
        `Intento ${job.attemptsMade}/${maxAttempts} fallido para "${job.name}" (${job.id}): ${error.message}`,
      );
      return;
    }

    this.logger.error(
      `"${job.name}" (${job.id}) falla permanente tras ${job.attemptsMade} intento(s): ${error.message}`,
      error.stack,
    );

    const type = this.resolveExecutionType(job.name);
    if (!type) return;

    await this.executions.log({
      type,
      result: AutomationExecutionResult.FAILED,
      reservationId: (job.data as { reservationId?: string }).reservationId,
      clientId: (job.data as { clientId?: string }).clientId,
      errorMessage: error.message,
    });
  }

  private resolveExecutionType(
    jobName: string,
  ): AutomationExecutionType | null {
    switch (jobName) {
      case JOB_NAMES.RESERVATION_REMINDER_CHECK:
        return AutomationExecutionType.RESERVATION_REMINDER;
      case JOB_NAMES.REACTIVATION_CHECK:
        return AutomationExecutionType.REACTIVATION;
      case JOB_NAMES.NOTIFY_ADMIN_DEPOSIT_TIMEOUT:
        return AutomationExecutionType.ADMIN_DEPOSIT_TIMEOUT_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_DEPOSIT_REJECTED:
        return AutomationExecutionType.CLIENT_DEPOSIT_REJECTED_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_RESERVATION_CONFIRMED:
        return AutomationExecutionType.CLIENT_RESERVATION_CONFIRMED_NOTICE;
      case JOB_NAMES.SEND_CLIENT_DEPOSIT_REMINDER:
        return AutomationExecutionType.CLIENT_DEPOSIT_REMINDER;
      case JOB_NAMES.NOTIFY_CLIENT_CANCELLED_BY_ADMIN:
        return AutomationExecutionType.CLIENT_CANCELLED_BY_ADMIN_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_RESCHEDULED:
        return AutomationExecutionType.CLIENT_RESCHEDULE_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_RESCHEDULED:
        return AutomationExecutionType.ADMIN_RESCHEDULE_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_CANCELLATION_CONFIRMED:
        return AutomationExecutionType.CLIENT_CANCELLATION_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_CLIENT_CANCELLED:
        return AutomationExecutionType.ADMIN_CLIENT_CANCELLATION_NOTICE;
      case JOB_NAMES.SEND_CLIENT_CANCELLATION_LINK:
        return AutomationExecutionType.CLIENT_CANCELLATION_LINK_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_HANDOFF:
        return AutomationExecutionType.ADMIN_HANDOFF_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_PRODUCT_PURCHASE:
        return AutomationExecutionType.ADMIN_PRODUCT_PURCHASE_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_PRODUCT_PAYMENT:
        return AutomationExecutionType.ADMIN_PRODUCT_PAYMENT_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_PRODUCT_PAYMENT_REJECTED:
        return AutomationExecutionType.CLIENT_PRODUCT_PAYMENT_REJECTED_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_PRODUCT_ORDER_READY:
        return AutomationExecutionType.CLIENT_PRODUCT_PAYMENT_VERIFIED_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_RECEIPT_ISSUE:
        return AutomationExecutionType.ADMIN_RECEIPT_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_STALLED_CHAT:
        return AutomationExecutionType.ADMIN_HANDOFF_NOTICE;
      case JOB_NAMES.NOTIFY_ADMIN_IN_PROGRESS:
        return AutomationExecutionType.ADMIN_IN_PROGRESS_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_EVENT_TICKET:
        return AutomationExecutionType.CLIENT_EVENT_TICKET_NOTICE;
      case JOB_NAMES.NOTIFY_CLIENT_EVENT_WINNER:
        return AutomationExecutionType.CLIENT_EVENT_WINNER_NOTICE;
      default:
        return null;
    }
  }

  private async checkReactivation(
    data: ReactivationJobData,
    ctx: ConduitSendContext,
  ) {
    const type = AutomationExecutionType.REACTIVATION;
    const base = {
      type,
      clientId: data.clientId,
      automationRuleId: data.automationRuleId,
    };

    const rule = await this.prisma.client.automationRule.findUnique({
      where: { id: data.automationRuleId },
      include: { promotion: true },
    });

    if (!rule || !rule.isActive || rule.reactivationDays === null) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: 'La regla ya no existe o está inactiva',
      });
      return;
    }

    const client = await this.prisma.client.client.findUnique({
      where: { id: data.clientId },
    });
    if (!client) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: 'El cliente ya no existe',
      });
      return;
    }

    const triggering = await this.reservationsRepository.findById(
      data.triggeringReservationId,
    );
    const since = triggering?.completedAt ?? new Date(0);
    const hasReturned = await this.reservationsRepository.hasMoreRecentActivity(
      data.clientId,
      since,
      {
        reservationId: data.triggeringReservationId,
        comboGroupId: triggering?.comboGroupId ?? null,
      },
    );
    if (hasReturned) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: 'La clienta ya agendó o tuvo una visita más reciente',
      });
      return;
    }

    if (
      await this.executions.hasExecutedForRule(
        type,
        data.clientId,
        data.automationRuleId,
        since,
      )
    ) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: 'Esta reactivación ya se envió antes',
      });
      return;
    }

    const hasMarketingConsent = await this.consentService.hasMarketingConsent(
      data.clientId,
    );
    if (!hasMarketingConsent) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: 'El cliente no ha dado consentimiento de marketing',
      });
      return;
    }

    const now = new Date();
    const waitUntil = await this.frequency.blockedUntil(data.clientId, now);
    if (waitUntil) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: cooldownReason(waitUntil),
      });
      return;
    }

    const promo = rule.promotion;
    const validPromo =
      promo?.isActive && promo.startsAt <= now && now <= promo.endsAt
        ? promo
        : null;
    const treatment = triggering
      ? await this.prisma.client.treatment.findUnique({
          where: { id: triggering.treatmentId },
          select: { name: true },
        })
      : null;

    const message = buildFollowUpMessage(
      {
        templateCode: rule.templateCode,
        reactivationDays: rule.reactivationDays,
      },
      {
        clientName: client.name,
        treatmentName: treatment?.name ?? 'tratamiento',
        promotion: validPromo,
      },
    );
    if ('skip' in message) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.SKIPPED,
        reason: message.skip,
      });
      return;
    }

    const result = await this.conduitApiClient.sendWhatsappMessage({
      ...ctx,
      category: followUpCategory(message.template.code),
      phone: client.phone,
      templateId: await this.requireTemplate(message.template.envKey),
      variables: message.variables,
    });

    try {
      assertMessageDelivered(result);
    } catch (error) {
      await this.executions.log({
        ...base,
        result: AutomationExecutionResult.FAILED,
        errorMessage: (error as Error).message,
      });
      throw error;
    }

    // Se registra EXECUTED solo tras el envío: si se registrara antes, un
    // fallo de Conduit dejaría el reintento convencido de que ya se envió.
    await this.executions.log({
      ...base,
      result: AutomationExecutionResult.EXECUTED,
      promotionId: validPromo?.id,
    });
  }

  private async sendReminder(
    reservationId: string,
    ctx: ConduitSendContext,
    reminder: ReminderJobData,
    queuedAt: number,
  ) {
    const type = AutomationExecutionType.RESERVATION_REMINDER;
    const reservation =
      await this.reservationsRepository.findByIdWithClientPhone(reservationId);

    if (!reservation || reservation.status !== ReservationStatus.CONFIRMADA) {
      await this.executions.log({
        type,
        result: AutomationExecutionResult.SKIPPED,
        reservationId,
        reason: reservation
          ? `Ya no está CONFIRMADA (está en ${reservation.status})`
          : 'La reserva ya no existe',
      });
      return;
    }

    if (
      reminder.scheduledStart &&
      new Date(reminder.scheduledStart).getTime() !==
        reservation.scheduledStart.getTime()
    ) {
      await this.executions.log({
        type,
        result: AutomationExecutionResult.SKIPPED,
        reservationId,
        reason:
          'La cita se reagendó; este recordatorio era para la fecha anterior',
      });
      return;
    }

    if (
      await this.executions.hasExecuted(
        type,
        reservationId,
        reminder.scheduledStart ? new Date(queuedAt) : undefined,
      )
    ) {
      await this.executions.log({
        type,
        result: AutomationExecutionResult.SKIPPED,
        reservationId,
        reason: 'El recordatorio ya se envió antes',
      });
      return;
    }

    const result = await this.conduitApiClient.sendWhatsappMessage({
      ...ctx,
      category: 'TRANSACTIONAL',
      phone: reservation.client.phone,
      templateId: await this.requireTemplate(
        'CONDUIT_TEMPLATE_RESERVATION_REMINDER',
      ),
      variables: {
        nombre: reservation.client.name,
        fecha: `${formatNotificationDateTime(reservation.scheduledStart)}${
          reservation.dependent
            ? ` (cita de ${reservation.dependent.name})`
            : ''
        }`,
      },
    });

    try {
      assertMessageDelivered(result);
    } catch (error) {
      await this.executions.log({
        type,
        result: AutomationExecutionResult.FAILED,
        reservationId,
        errorMessage: (error as Error).message,
      });
      throw error;
    }

    await this.executions.log({
      type,
      result: AutomationExecutionResult.EXECUTED,
      reservationId,
    });
  }

  private async requireTemplate(envKey: string): Promise<string> {
    const templateId = await this.templates.resolve(envKey);
    if (!templateId) {
      throw new UnrecoverableError(
        `No hay plantilla de Conduit para ${envKey}: créala con pnpm seed o define la variable`,
      );
    }
    return templateId;
  }
}
