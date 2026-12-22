import { Module } from '@nestjs/common';
import { StaffService } from '@/modules/staff/services/staff.service';
import { StaffController } from '@/modules/staff/controllers/staff.controller';
import { SupabaseModule } from '@/core/supabase/supabase.module';
import { EmailModule } from '@/core/email/email.module';
import { NotificationsModule } from '@/modules/notifications/notifications.module';

@Module({
  imports: [SupabaseModule, EmailModule, NotificationsModule],
  controllers: [StaffController],
  providers: [StaffService],
  exports: [StaffService],
})
export class StaffModule {}
