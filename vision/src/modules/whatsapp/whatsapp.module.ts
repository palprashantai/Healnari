import { Global, Module } from '@nestjs/common';
import { SupabaseModule } from '@/core/supabase/supabase.module';
import { WhatsAppService } from './whatsapp.service';
import { WhatsAppController } from './whatsapp.controller';

@Global()
@Module({
  imports: [SupabaseModule],
  controllers: [WhatsAppController],
  providers: [WhatsAppService],
  exports: [WhatsAppService],
})
export class WhatsAppModule {}
