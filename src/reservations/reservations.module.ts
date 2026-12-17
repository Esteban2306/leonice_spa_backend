import { Module } from '@nestjs/common';
import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';
import { AvailabilityRepository } from './repositories/availability.repository';
import { ReservationsRepository } from './repositories/reservations.repository';
import { CreateReservationOrchestrator } from './orchestrators/create-reservation.orchestrator';
import { CancelReservationOrchestrator } from './orchestrators/cancel-reservation.orchestrator';
import { RescheduleReservationOrchestrator } from './orchestrators/reschedule-reservation.orchestrator';
import { CheckInReservationOrchestrator } from './orchestrators/check-in-reservation.orchestrator';
import { CompleteReservationOrchestrator } from './orchestrators/complete-reservation.orchestrator';
import { ConfirmDepositOrchestrator } from './orchestrators/confirm-deposit.orchestrator';
import { MarkNoShowOrchestrator } from './orchestrators/mark-no-show.orchestrator';
import { AutoCompleteReservationOrchestrator } from './orchestrators/auto-complete-reservation.orchestrator';
import { ClientsModule } from '../clients/clients.module';
import { ConfirmValoracionOrchestrator } from './orchestrators/confirm-valoracion.orchestrator';
import { AdminRescheduleReservationOrchestrator } from './orchestrators/admin-reservartion.orchestator';
import { AdminCancelReservationOrchestrator } from './orchestrators/admin-cancel-reservation.orchestrator';
import { PromotionsModule } from 'src/promotions/promotions.module';
import { ReviveReservationOrchestrator } from './orchestrators/revive-reservation.orchestrator';
import { PlacementCheckService } from './service/placement-check.service';
import { ReservationRescheduler } from './service/reservation-rescheduler.service';
import { DepositCreditService } from './service/deposit-credit.service';
import { OperatingScheduleRepository } from './repositories/operating-schedule.repository';
import { OperatingScheduleService } from './service/operating-schedule.service';
import { DepositDeadlineService } from './service/deposit-deadline.service';
import { CancellationLinkService } from './service/cancellation-link.service';
import { ReservationSettlementService } from './service/reservation-settlement.service';
import { GhostSlotService } from './service/ghost-slot.service';
import { CancellationLinksController } from './cancellation-links.controller';

@Module({
  imports: [ClientsModule, PromotionsModule],
  controllers: [ReservationsController, CancellationLinksController],
  providers: [
    ReservationsService,
    AvailabilityRepository,
    ReservationsRepository,
    OperatingScheduleRepository,
    OperatingScheduleService,
    DepositDeadlineService,
    CancellationLinkService,
    CreateReservationOrchestrator,
    CancelReservationOrchestrator,
    RescheduleReservationOrchestrator,
    CheckInReservationOrchestrator,
    CompleteReservationOrchestrator,
    AdminRescheduleReservationOrchestrator,
    ConfirmDepositOrchestrator,
    ConfirmValoracionOrchestrator,
    MarkNoShowOrchestrator,
    AutoCompleteReservationOrchestrator,
    AdminCancelReservationOrchestrator,
    ReviveReservationOrchestrator,
    PlacementCheckService,
    ReservationRescheduler,
    ReviveReservationOrchestrator,
    DepositCreditService,
    ReservationSettlementService,
    GhostSlotService,
  ],
  exports: [
    ReservationsService,
    AvailabilityRepository,
    ReservationsRepository,
    OperatingScheduleRepository,
    OperatingScheduleService,
    DepositDeadlineService,
    DepositCreditService,
    CancellationLinkService,
    CreateReservationOrchestrator,
    CancelReservationOrchestrator,
    MarkNoShowOrchestrator,
    AutoCompleteReservationOrchestrator,
    ConfirmDepositOrchestrator,
    AdminCancelReservationOrchestrator,
    RescheduleReservationOrchestrator,
    GhostSlotService,
  ],
})
export class ReservationsModule {}
