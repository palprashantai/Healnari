import { Module } from '@nestjs/common';
import { RecordsService } from '@/modules/records/services/records.service';
import { LifestylePlansService } from '@/modules/records/services/lifestyle-plans.service';
import { PrescriptionsCronService } from '@/modules/records/services/prescriptions-cron.service';
import { RecordsController } from '@/modules/records/controllers/records.controller';
import { LifestylePlansController } from '@/modules/records/controllers/lifestyle-plans.controller';
import { SupabaseModule } from '@/core/supabase/supabase.module';
import { NotificationsModule } from '@/modules/notifications/notifications.module';
import { EmailModule } from '@/core/email/email.module';

@Module({
  imports: [SupabaseModule, NotificationsModule, EmailModule],
  controllers: [RecordsController, LifestylePlansController],
  providers: [RecordsService, LifestylePlansService, PrescriptionsCronService],
  exports: [RecordsService, LifestylePlansService],
})
export class RecordsModule {}
