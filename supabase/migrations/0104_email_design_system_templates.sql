-- ============================================================================
-- Migration 0104: Email Design System Upgrade, Retry Columns & Security Hygiene
-- ============================================================================
-- 1) Ensures email_logs carries persistent retry queue columns cleanly.
-- 2) Updates legacy system email templates to HealNari Calm & Care tokens
--    (#244C40, #F6F4EC, #FFFFFF, #E5E9E3, #26352F) and removes plaintext
--    {{password}} exposure from patient_welcome in message_templates.
-- ============================================================================

alter table public.email_logs
  add column if not exists retry_attempts integer not null default 0,
  add column if not exists next_retry_at timestamptz,
  add column if not exists payload jsonb;

create index if not exists idx_email_logs_retry_due
  on public.email_logs (status, next_retry_at)
  where status = 'PENDING_RETRY';

-- Replace legacy plaintext-password template & purple-theme subjects on untouched system rows
insert into public.message_templates (
  slug,
  name,
  type,
  audience,
  category,
  subject,
  preheader,
  description,
  is_system,
  variables_hint,
  content
)
values
(
  'patient_welcome',
  'Patient Welcome Email',
  'email',
  'Patient',
  'auth',
  'Welcome to HealNari — Access Your Patient Portal',
  'Manage consultations, care documents, and health tracking in one private portal.',
  'Sent to newly registered patients without plaintext credentials.',
  true,
  '["patientName", "email", "loginUrl"]'::jsonb,
  '<h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#26352F;">Your HealNari care account is ready</h1><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;">Hello <strong>{{patientName}}</strong>,</p><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;">Welcome to HealNari. Access appointments, care documents, and consultations anytime from your secure patient portal ({{email}}).</p><p><a href="{{loginUrl}}" style="display:inline-block;background-color:#244C40;color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:700;">Open Patient Portal</a></p>'
),
(
  'prescription_issued',
  'Prescription Ready Notification',
  'email',
  'Patient',
  'records',
  'New care document available on HealNari',
  'Sign in securely to view and download your latest document.',
  'PHI-safe notification alerting patient when clinician publishes a prescription.',
  true,
  '["patientName", "doctorName", "recordsUrl"]'::jsonb,
  '<h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#26352F;">A new prescription is available in your portal</h1><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;">Hello <strong>{{patientName}}</strong>,</p><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;"><strong>{{doctorName}}</strong> has published a new medical prescription to your HealNari account. For your privacy, clinical details remain inside the portal.</p><p><a href="{{recordsUrl}}" style="display:inline-block;background-color:#244C40;color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:700;">View Prescription Securely</a></p>'
),
(
  'lifestyle_plan_issued',
  'Lifestyle & Wellness Plan Available',
  'email',
  'Patient',
  'records',
  'Your personalized HealNari wellness plan is ready',
  'Log in to review your nutrition, movement, and follow-up guidance.',
  'Sent separately when a clinician issues a nutrition or lifestyle plan.',
  true,
  '["patientName", "doctorName", "recordsUrl"]'::jsonb,
  '<h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#26352F;">Your personalized lifestyle &amp; wellness plan is ready</h1><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;">Hello <strong>{{patientName}}</strong>,</p><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;"><strong>{{doctorName}}</strong> shared a personalized nutrition and movement plan in your HealNari portal.</p><p><a href="{{recordsUrl}}" style="display:inline-block;background-color:#244C40;color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:700;">Open Lifestyle Plan</a></p>'
),
(
  'staff_invitation',
  'Clinic Staff & Receptionist Invitation',
  'email',
  'Staff',
  'staff',
  'A new staff invitation from HealNari ({{clinicName}})',
  '{{doctorName}} invited you to join their clinic staff portal.',
  'Doctor-owned clinic invitation with 7-day expiring link.',
  true,
  '["staffName", "doctorName", "clinicName", "designation", "roleName", "expiresIn", "invitationUrl"]'::jsonb,
  '<h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#26352F;">You''re invited to join {{clinicName}} on HealNari</h1><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;">Hello <strong>{{staffName}}</strong>, <strong>{{doctorName}}</strong> invited you as <strong>{{roleName}}</strong> ({{designation}}). Invitation expires in {{expiresIn}}.</p><p><a href="{{invitationUrl}}" style="display:inline-block;background-color:#244C40;color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:700;">Accept Invitation &amp; Create Password</a></p>'
),
(
  'refund_completed',
  'Refund Completed Notification',
  'email',
  'Patient',
  'billing',
  'Your HealNari refund ({{amount}}) is processed',
  'Refund processed to your original payment method.',
  'Sent to patient after admin completes refund disbursement.',
  true,
  '["patientName", "amount", "referenceId", "dashboardUrl"]'::jsonb,
  '<h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#26352F;">Your refund has been processed</h1><p style="margin:0 0 14px 0;font-size:15px;color:#26352F;">Hello <strong>{{patientName}}</strong>, your refund of <strong>{{amount}}</strong> (Ref: {{referenceId}}) has been processed.</p><p><a href="{{dashboardUrl}}" style="display:inline-block;background-color:#244C40;color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:700;">View Billing History</a></p>'
)
on conflict (slug) do update set
  name = excluded.name,
  audience = excluded.audience,
  category = excluded.category,
  subject = excluded.subject,
  preheader = excluded.preheader,
  description = excluded.description,
  variables_hint = excluded.variables_hint,
  content = excluded.content
where public.message_templates.is_system = true;
