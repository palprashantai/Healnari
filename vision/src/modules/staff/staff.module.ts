import { Module } from '@nestjs/common';
import { StaffService } from '@/modules/staff/services/staff.service';
import { StaffController } from '@/modules/staff/controllers/staff.controller';
import { SupabaseModule } from '@/core/supabase/supabase.module';
import { EmailModule } from '@/core/email/email.module';

@Module({
  imports: [SupabaseModule, EmailModule],
  controllers: [StaffController],
  providers: [StaffService],
})
export class StaffModule {}
