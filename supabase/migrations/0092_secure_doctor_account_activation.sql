-- Replace the legacy welcome email that exposed a temporary password.
-- New doctor accounts now receive a one-time Supabase recovery/setup link.
UPDATE public.message_templates
SET
  description = 'Sent when an administrator approves a pre-registration application. New accounts receive a one-time password setup link.',
  variables_hint = '["doctorName", "email", "accountMessage", "buttonLabel", "credentialUrl"]'::jsonb,
  content = '<div style="margin-bottom:20px"><h2>Welcome to HealNari Provider Network</h2><p>Dear Dr. <strong>{{doctorName}}</strong>,</p><p>Your specialist provider application has been approved.</p><p><strong>Login email:</strong> {{email}}</p><p>{{accountMessage}}</p><p style="text-align:center;margin:26px 0"><a href="{{credentialUrl}}" style="background:#6B46C1;color:#fff;text-decoration:none;padding:14px 32px;border-radius:10px;font-weight:700;display:inline-block">{{buttonLabel}}</a></p></div>',
  updated_at = now()
WHERE slug = 'doctor_welcome_credentials';
