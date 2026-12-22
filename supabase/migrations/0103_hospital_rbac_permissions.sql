-- Expand seeded system role templates with granular Hospital Operations RBAC permissions:
-- Adds doctor_queue, patient_registration, clinical_records, vitals, payments,
-- refunds, receipts, and audit_logs alongside existing 14 HRMS/clinic modules.

INSERT INTO public.staff_roles (doctor_id, slug, name, description, is_system, permissions_map, data_scope, restrictions)
VALUES
  (
    NULL,
    'receptionist',
    'Receptionist / Front Desk',
    'Manages appointments, live doctor queue tokens, patient registration, offline payments, and receipts.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "create", "edit", "manage"],
      "doctor_queue": ["view", "create", "edit", "manage"],
      "patient_registration": ["view", "create"],
      "patients": ["view", "edit"],
      "doctor_calendar": ["view"],
      "billing": ["view"],
      "payments": ["view", "create", "edit"],
      "refunds": ["view", "create"],
      "receipts": ["view", "create", "download"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view", "create"]
    }'::jsonb,
    'scheduling_and_basic_intake',
    ARRAY[
      'No access to full medical records or private consultation notes',
      'No prescription creation or approval',
      'Cannot approve own refunds or alter doctor fees'
    ]
  ),
  (
    NULL,
    'clinic_assistant',
    'Clinic Assistant',
    'Assists with appointment preparation, queue check-in, and patient coordination.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "edit"],
      "doctor_queue": ["view", "edit"],
      "patients": ["view"],
      "consultations": ["view"],
      "doctor_calendar": ["view"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'scheduling_and_basic_intake',
    ARRAY[
      'No access to private consultation notes or prescriptions',
      'No financial or permission administration'
    ]
  ),
  (
    NULL,
    'clinic_manager',
    'Clinic Manager / Practice Manager',
    'Oversees clinic operations, staff scheduling, leave/attendance approvals, reports, and audit trails.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "create", "edit", "manage"],
      "doctor_queue": ["view", "manage"],
      "patients": ["view"],
      "doctor_calendar": ["view"],
      "billing": ["view", "export"],
      "payments": ["view", "export"],
      "refunds": ["view"],
      "receipts": ["view", "download"],
      "reports": ["view", "export", "download"],
      "staff_management": ["view", "edit"],
      "attendance": ["view", "edit", "approve", "manage"],
      "leave_management": ["view", "create", "approve", "manage"],
      "notifications": ["view", "create"],
      "audit_logs": ["view", "export"]
    }'::jsonb,
    'clinic_operations',
    ARRAY[
      'No clinical diagnosis, prescription approval, or consultation editing',
      'Adding staff or modifying RBAC security settings requires doctor authorization'
    ]
  ),
  (
    NULL,
    'nurse',
    'Nurse / Clinical Assistant',
    'Records triage vitals, prepares consultations, and views authorized care plans & issued Rx (read-only).',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "edit"],
      "doctor_queue": ["view"],
      "patients": ["view"],
      "consultations": ["view", "create"],
      "vitals": ["view", "create", "edit"],
      "clinical_records": ["view"],
      "prescriptions": ["view"],
      "lifestyle_plans": ["view", "download"],
      "doctor_calendar": ["view"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'assigned_clinical_support',
    ARRAY[
      'No independent diagnosis or prescription issuance/approval',
      'Cannot access unassigned patient charts or financial settings'
    ]
  ),
  (
    NULL,
    'billing',
    'Billing / Accounts Executive',
    'Manages clinic invoices, offline collections, payment verification, receipts, refunds, and reports.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view"],
      "patients": ["view"],
      "billing": ["view", "create", "edit", "download", "manage"],
      "payments": ["view", "create", "edit", "export"],
      "refunds": ["view", "create"],
      "receipts": ["view", "create", "download"],
      "reports": ["view", "export", "download"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'billing_records_only',
    ARRAY[
      'No access to clinical notes, vitals, or prescriptions',
      'Cannot approve own restricted refunds or manipulate online gateway status'
    ]
  ),
  (
    NULL,
    'patient_coordinator',
    'Patient Coordinator',
    'Coordinates follow-up bookings, patient reminders, intake coordination, and wellness plans.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "create", "edit"],
      "doctor_queue": ["view"],
      "patient_registration": ["view", "create"],
      "patients": ["view"],
      "consultations": ["view"],
      "lifestyle_plans": ["view"],
      "doctor_calendar": ["view"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view", "create"]
    }'::jsonb,
    'follow_up_coordination',
    ARRAY[
      'No independent medical advice or prescription modification',
      'No access to billing administration'
    ]
  )
ON CONFLICT (COALESCE(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(slug))
DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  permissions_map = EXCLUDED.permissions_map,
  data_scope = EXCLUDED.data_scope,
  restrictions = EXCLUDED.restrictions,
  updated_at = now();
