import {
  EmailHeading,
  EmailInfoCard,
  EmailParagraph,
  EmailPrimaryButton,
  EmailStatusBadge,
  type EmailBadgeTone,
} from './email-design-system';

export type EmailAudience =
  'Patient' | 'Doctor' | 'Staff' | 'Admin' | 'General';

export type EmailPreferenceCategory =
  | 'transactional'
  | 'appointment_reminders'
  | 'medication_reminders'
  | 'health_reminders'
  | 'marketing';

export interface FallbackTemplate {
  name: string;
  audience: EmailAudience;
  category:
    | EmailPreferenceCategory
    | 'auth'
    | 'booking'
    | 'billing'
    | 'records'
    | 'compliance'
    | 'staff'
    | 'admin';
  preferenceGroup: EmailPreferenceCategory;
  subject: string;
  preheader: string;
  roleTag: string;
  variablesHint: string[];
  content: string;
}

function tpl(opts: {
  name: string;
  audience: EmailAudience;
  category: FallbackTemplate['category'];
  preferenceGroup?: EmailPreferenceCategory;
  badge?: string;
  tone?: EmailBadgeTone;
  heading: string;
  subject: string;
  preheader: string;
  roleTag?: string;
  intro: string[];
  cardTitle?: string;
  cardRows?: Array<{ label: string; value?: string }>;
  ctaLabel?: string;
  ctaHref?: string;
  closing?: string;
  variablesHint: string[];
}): FallbackTemplate {
  const badgeHtml = opts.badge
    ? EmailStatusBadge({ label: opts.badge, tone: opts.tone || 'info' })
    : '';
  const headingHtml = EmailHeading(opts.heading);
  const introHtml = opts.intro.map((p) => EmailParagraph(p)).join('');
  const cardHtml =
    opts.cardRows && opts.cardRows.length
      ? EmailInfoCard({
          title: opts.cardTitle,
          rows: opts.cardRows,
          tone: opts.tone || 'info',
        })
      : '';
  const ctaHtml =
    opts.ctaLabel && opts.ctaHref
      ? EmailPrimaryButton({ href: opts.ctaHref, label: opts.ctaLabel })
      : '';
  const closingHtml = opts.closing ? EmailParagraph(opts.closing, true) : '';

  return {
    name: opts.name,
    audience: opts.audience,
    category: opts.category,
    preferenceGroup: opts.preferenceGroup || 'transactional',
    subject: opts.subject,
    preheader: opts.preheader,
    roleTag:
      opts.roleTag ||
      (opts.audience === 'Doctor'
        ? 'HealNari Clinician Portal'
        : opts.audience === 'Staff'
          ? 'HealNari Clinic Staff Portal'
          : opts.audience === 'Admin'
            ? 'HealNari Operations Console'
            : "Women's Healthcare, With Care"),
    variablesHint: opts.variablesHint,
    content: `${badgeHtml}${headingHtml}${introHtml}${cardHtml}${ctaHtml}${closingHtml}`,
  };
}

export const FALLBACK_EMAIL_TEMPLATES: Record<string, FallbackTemplate> = {
  // ═══════════════════════════════════════════════════════════════
  // 1. PATIENT AUTHENTICATION, SECURITY & ACCOUNT
  // ═══════════════════════════════════════════════════════════════
  patient_welcome: tpl({
    name: 'Patient Welcome Email',
    audience: 'Patient',
    category: 'auth',
    badge: 'Welcome to HealNari',
    tone: 'success',
    heading: 'Your HealNari care account is ready',
    subject: 'Welcome to HealNari — Access Your Patient Portal',
    preheader:
      'Manage consultations, care documents, and health tracking in one private portal.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Welcome to HealNari. Your secure patient portal account is active so you can book consultations, view prescriptions and wellness plans, and stay connected with your specialist.',
    ],
    cardTitle: 'Account Overview',
    cardRows: [
      { label: 'Registered Email', value: '{{email}}' },
      { label: 'Portal Access', value: 'Password protected' },
    ],
    ctaLabel: 'Open Patient Portal',
    ctaHref: '{{loginUrl}}',
    closing:
      'For your security, HealNari never sends passwords in email. If you need to create or reset a password, use Forgot Password on the sign-in screen.',
    variablesHint: ['patientName', 'email', 'loginUrl'],
  }),

  patient_account_setup: tpl({
    name: 'Patient Account Password Setup',
    audience: 'Patient',
    category: 'auth',
    badge: 'Account Setup',
    tone: 'info',
    heading: 'Set up your HealNari patient password',
    subject: 'Set up your HealNari patient account',
    preheader: 'Use your one-time setup link to choose a secure password.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'A clinic created your HealNari patient profile so you can access appointments and care documents online. Choose a personal password using the secure link below.',
    ],
    ctaLabel: 'Set Your Password',
    ctaHref: '{{setupUrl}}',
    closing:
      'This one-time link expires automatically. If it has expired, choose Forgot Password on the sign-in page to request a fresh link.',
    variablesHint: ['patientName', 'setupUrl'],
  }),

  patient_email_verification: tpl({
    name: 'Patient Email Verification',
    audience: 'Patient',
    category: 'auth',
    badge: 'Verify Email',
    tone: 'info',
    heading: 'Confirm your email address',
    subject: 'Verify your HealNari email address',
    preheader: 'One quick step to finish securing your HealNari account.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Please verify that <strong>{{email}}</strong> is your email address to protect your account and receive appointment confirmations.',
    ],
    ctaLabel: 'Verify Email Address',
    ctaHref: '{{verificationUrl}}',
    closing:
      'If you did not create a HealNari account, you can safely ignore this message.',
    variablesHint: ['patientName', 'email', 'verificationUrl'],
  }),

  patient_password_reset: tpl({
    name: 'Password Reset Request',
    audience: 'Patient',
    category: 'auth',
    badge: 'Security Request',
    tone: 'warning',
    heading: 'Reset your HealNari password',
    subject: 'Reset your HealNari password',
    preheader: 'A password reset was requested for your HealNari account.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'We received a request to reset the password for your HealNari account. Click the button below to choose a new password.',
    ],
    ctaLabel: 'Reset Password',
    ctaHref: '{{resetUrl}}',
    closing:
      'This link expires in {{expiresIn}} minutes. If you did not request a password reset, no action is needed and your current password remains active.',
    variablesHint: ['patientName', 'resetUrl', 'expiresIn'],
  }),

  patient_password_changed: tpl({
    name: 'Password Changed Confirmation',
    audience: 'Patient',
    category: 'auth',
    badge: 'Security Notice',
    tone: 'success',
    heading: 'Your HealNari password was updated',
    subject: 'Security confirmation: Your HealNari password changed',
    preheader: 'Your account password has been updated successfully.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'This is a confirmation that your HealNari account password was changed on <strong>{{changedAt}}</strong>.',
    ],
    ctaLabel: 'Review Security Settings',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'If you did not make this change, contact HealNari Care Support immediately so we can lock and protect your account.',
    variablesHint: ['patientName', 'changedAt', 'dashboardUrl'],
  }),

  patient_security_alert: tpl({
    name: 'Login or Account Security Alert',
    audience: 'General',
    category: 'auth',
    badge: 'Security Alert',
    tone: 'danger',
    heading: 'Unusual account activity detected',
    subject: 'HealNari security alert for your account',
    preheader: 'Please verify recent sign-in activity on your account.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'A new sign-in or sensitive account action occurred on your HealNari account: <strong>{{activitySummary}}</strong>.',
    ],
    cardTitle: 'Activity Summary',
    cardRows: [
      { label: 'Time', value: '{{occurredAt}}' },
      { label: 'Device / Location', value: '{{deviceInfo}}' },
    ],
    ctaLabel: 'Check Account Security',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'If this was not you, reset your password immediately and notify support.',
    variablesHint: [
      'patientName',
      'activitySummary',
      'occurredAt',
      'deviceInfo',
      'dashboardUrl',
    ],
  }),

  patient_account_deactivated: tpl({
    name: 'Account Deactivation Confirmation',
    audience: 'Patient',
    category: 'auth',
    badge: 'Account Closed',
    tone: 'warning',
    heading: 'Your HealNari account has been deactivated',
    subject: 'Confirmation: Your HealNari account is deactivated',
    preheader: 'Your account deactivation request has been completed.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your HealNari account has been deactivated as requested. You will no longer receive appointment reminders or non-essential emails.',
    ],
    closing:
      'If you ever want to reactivate your care records or need assistance, reach out to our support team.',
    variablesHint: ['patientName'],
  }),

  // ═══════════════════════════════════════════════════════════════
  // 2. PATIENT APPOINTMENTS & ENGAGEMENT
  // ═══════════════════════════════════════════════════════════════
  consultation_request_received: tpl({
    name: 'Public Consultation Request Received',
    audience: 'Patient',
    category: 'booking',
    badge: 'Request Received',
    tone: 'info',
    heading: 'We received your consultation request',
    subject: 'Consultation Request Received — Dr. {{doctorName}}',
    preheader: 'Dr. {{doctorName}} has received your preferred slot request.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Thank you for requesting a consultation with <strong>Dr. {{doctorName}}</strong>. We have forwarded your requested slot for clinical review.',
    ],
    cardTitle: 'Requested Consultation',
    cardRows: [
      { label: 'Doctor', value: 'Dr. {{doctorName}}' },
      { label: 'Preferred Date', value: '{{scheduledDate}}' },
      { label: 'Preferred Time', value: '{{scheduledTime}}' },
    ],
    ctaLabel: 'View Request Status',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'Once accepted, we will send a payment link to confirm your consultation slot.',
    variablesHint: [
      'patientName',
      'doctorName',
      'scheduledDate',
      'scheduledTime',
      'dashboardUrl',
    ],
  }),

  consultation_request_accepted: tpl({
    name: 'Consultation Request Accepted — Complete Payment',
    audience: 'Patient',
    category: 'booking',
    badge: 'Slot Approved',
    tone: 'success',
    heading: 'Complete payment to confirm your consultation',
    subject:
      'Action Needed: Dr. {{doctorName}} accepted your appointment request',
    preheader: 'Complete your consultation payment to lock in your time slot.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      '<strong>Dr. {{doctorName}}</strong> accepted your consultation request. Please complete your payment below to confirm the appointment and receive your joining details.',
    ],
    cardTitle: 'Approved Appointment Summary',
    cardRows: [
      { label: 'Specialist', value: 'Dr. {{doctorName}}' },
      { label: 'Date', value: '{{scheduledDate}}' },
      { label: 'Time', value: '{{scheduledTime}}' },
      { label: 'Consultation Fee', value: '{{amount}}' },
    ],
    ctaLabel: 'Pay & Confirm Appointment',
    ctaHref: '{{paymentUrl}}',
    closing:
      'Appointments remain tentative until consultation payment is settled.',
    variablesHint: [
      'patientName',
      'doctorName',
      'scheduledDate',
      'scheduledTime',
      'amount',
      'paymentUrl',
    ],
  }),

  consultation_request_rejected: tpl({
    name: 'Consultation Request Unavailable',
    audience: 'Patient',
    category: 'booking',
    badge: 'Schedule Update',
    tone: 'rose',
    heading: 'Requested consultation time is unavailable',
    subject: 'Update on your consultation request with Dr. {{doctorName}}',
    preheader:
      'The requested time slot is unavailable — browse other open slots.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Unfortunately, <strong>Dr. {{doctorName}}</strong> is unavailable for your requested time on <strong>{{preferredDate}}</strong>.',
      'You can select another available time or explore verified HealNari specialists with open slots.',
    ],
    ctaLabel: 'Find Available Specialists',
    ctaHref: '{{findDoctorUrl}}',
    variablesHint: [
      'patientName',
      'doctorName',
      'preferredDate',
      'findDoctorUrl',
    ],
  }),

  appointment_requested_patient: tpl({
    name: 'Appointment Request Submitted (Patient)',
    audience: 'Patient',
    category: 'booking',
    badge: 'Pending Doctor Review',
    tone: 'info',
    heading: 'Your appointment request is awaiting review',
    subject: 'Appointment request submitted for {{when}}',
    preheader: 'We have notified Dr. {{doctorName}} of your booking request.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your request for a <strong>{{label}}</strong> with <strong>Dr. {{doctorName}}</strong> has been sent to the clinic.',
    ],
    cardTitle: 'Booking Request Details',
    cardRows: [
      { label: 'Specialist', value: 'Dr. {{doctorName}}' },
      { label: 'Consultation Type', value: '{{label}}' },
      { label: 'Requested Date & Time', value: '{{when}}' },
    ],
    ctaLabel: 'View My Appointments',
    ctaHref: '{{dashboardUrl}}',
    closing: 'You will be notified by email as soon as your slot is approved.',
    variablesHint: [
      'patientName',
      'doctorName',
      'label',
      'when',
      'dashboardUrl',
    ],
  }),

  appointment_approved: tpl({
    name: 'Appointment Approved — Complete Payment',
    audience: 'Patient',
    category: 'booking',
    badge: 'Payment Needed',
    tone: 'warning',
    heading: 'Your slot is approved — complete payment to confirm',
    subject: 'Appointment approved with Dr. {{doctorName}} — complete payment',
    preheader: 'Complete online or desk payment to confirm your booking.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      '<strong>Dr. {{doctorName}}</strong> approved your <strong>{{label}}</strong>. Please complete payment now so your booking moves to Confirmed status.',
    ],
    cardTitle: 'Slot Reserved Pending Payment',
    cardRows: [
      { label: 'Doctor', value: 'Dr. {{doctorName}}' },
      { label: 'Date & Time', value: '{{when}}' },
      { label: 'Format', value: '{{label}}' },
      { label: 'Fee', value: '{{amount}}' },
    ],
    ctaLabel: 'Pay & Confirm Booking',
    ctaHref: '{{paymentUrl}}',
    closing:
      'For in-clinic visits, payment can also be completed at the front desk before check-in.',
    variablesHint: [
      'patientName',
      'doctorName',
      'when',
      'label',
      'amount',
      'paymentUrl',
    ],
  }),

  appointment_confirmed: tpl({
    name: 'Appointment Confirmed',
    audience: 'Patient',
    category: 'booking',
    badge: 'Confirmed',
    tone: 'success',
    heading: 'Your HealNari appointment is confirmed',
    subject: 'Your HealNari appointment with Dr. {{doctorName}} is confirmed',
    preheader:
      'Confirmed for {{when}}. View joining or clinic check-in instructions.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your <strong>{{label}}</strong> with <strong>Dr. {{doctorName}}</strong> is confirmed.',
    ],
    cardTitle: 'Appointment Summary',
    cardRows: [
      { label: 'Specialist', value: 'Dr. {{doctorName}}' },
      { label: 'Format', value: '{{label}}' },
      { label: 'Date & Time', value: '{{when}}' },
      { label: 'Queue Token', value: '{{queueNumber}}' },
      { label: 'Reference ID', value: '{{appointmentId}}' },
    ],
    ctaLabel: 'View Appointment & Instructions',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'For video consultations, please open your appointment 5 minutes early from the portal with camera/mic enabled. For clinic visits, check in at the reception desk upon arrival.',
    variablesHint: [
      'patientName',
      'doctorName',
      'label',
      'when',
      'queueNumber',
      'appointmentId',
      'dashboardUrl',
    ],
  }),

  appointment_rescheduled: tpl({
    name: 'Appointment Rescheduled',
    audience: 'Patient',
    category: 'booking',
    badge: 'Rescheduled',
    tone: 'info',
    heading: 'Your appointment schedule has been updated',
    subject: 'Your HealNari appointment has been rescheduled to {{newWhen}}',
    preheader: 'Updated time for your consultation with Dr. {{doctorName}}.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your <strong>{{label}}</strong> with <strong>Dr. {{doctorName}}</strong> has been moved to a new date and time.',
    ],
    cardTitle: 'Updated Schedule',
    cardRows: [
      { label: 'Previous Slot', value: '{{oldWhen}}' },
      { label: 'New Confirmed Slot', value: '{{newWhen}}' },
      { label: 'Specialist', value: 'Dr. {{doctorName}}' },
      { label: 'Reason / Note', value: '{{reason}}' },
    ],
    ctaLabel: 'View Updated Appointment',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'patientName',
      'doctorName',
      'label',
      'oldWhen',
      'newWhen',
      'reason',
      'dashboardUrl',
    ],
  }),

  appointment_cancelled: tpl({
    name: 'Appointment Cancelled',
    audience: 'Patient',
    category: 'booking',
    badge: 'Cancelled',
    tone: 'danger',
    heading: 'Your appointment was cancelled',
    subject: 'Appointment cancellation notice — {{when}}',
    preheader:
      'Details regarding your cancelled appointment and refund status.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your <strong>{{label}}</strong> with <strong>Dr. {{doctorName}}</strong> scheduled for <strong>{{when}}</strong> has been cancelled.',
    ],
    cardTitle: 'Cancellation Summary',
    cardRows: [
      { label: 'Original Slot', value: '{{when}}' },
      { label: 'Reason', value: '{{cancellationReason}}' },
    ],
    ctaLabel: 'Book Another Consultation',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'If you already paid for this consultation, your refund request is automatically queued for processing to your original payment method.',
    variablesHint: [
      'patientName',
      'doctorName',
      'label',
      'when',
      'cancellationReason',
      'dashboardUrl',
    ],
  }),

  appointment_unpaid_cancelled: tpl({
    name: 'Unpaid Appointment Released',
    audience: 'Patient',
    category: 'booking',
    badge: 'Slot Released',
    tone: 'warning',
    heading: 'Pending slot released due to incomplete payment',
    subject: 'Pending HealNari appointment slot released ({{when}})',
    preheader:
      'Your reserved slot expired because payment was not completed in time.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your reserved <strong>{{label}}</strong> with <strong>Dr. {{doctorName}}</strong> for <strong>{{when}}</strong> was released because payment remained incomplete.',
    ],
    ctaLabel: 'Choose a New Slot',
    ctaHref: '{{findDoctorUrl}}',
    variablesHint: [
      'patientName',
      'doctorName',
      'label',
      'when',
      'findDoctorUrl',
    ],
  }),

  appointment_reminder_upcoming: tpl({
    name: 'Upcoming Appointment Reminder',
    audience: 'Patient',
    category: 'booking',
    preferenceGroup: 'appointment_reminders',
    badge: 'Reminder',
    tone: 'info',
    heading: 'Your appointment is coming up in {{timeRemaining}}',
    subject: 'Your appointment reminder from HealNari — {{when}}',
    preheader: 'Upcoming {{label}} with Dr. {{doctorName}}.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'This is a friendly reminder for your upcoming <strong>{{label}}</strong> with <strong>Dr. {{doctorName}}</strong>.',
    ],
    cardTitle: 'Appointment Details',
    cardRows: [
      { label: 'Starts In', value: '{{timeRemaining}}' },
      { label: 'Scheduled Time', value: '{{when}}' },
      { label: 'Format', value: '{{label}}' },
    ],
    ctaLabel: 'Open Appointment Room',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'For video consultations, log in 5 minutes early to check audio and camera access.',
    variablesHint: [
      'patientName',
      'doctorName',
      'label',
      'when',
      'timeRemaining',
      'dashboardUrl',
    ],
  }),

  appointment_delay_notice: tpl({
    name: 'Appointment Delay Update',
    audience: 'Patient',
    category: 'booking',
    badge: 'Queue Update',
    tone: 'warning',
    heading: 'Schedule update for your consultation today',
    subject: 'Schedule update from Dr. {{doctorName}} clinic',
    preheader: 'Estimated queue timing update for your consultation.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      '<strong>Dr. {{doctorName}}</strong> is currently running approximately <strong>{{delayMinutes}} minutes</strong> behind schedule while giving full attention to an earlier consultation.',
    ],
    cardTitle: 'Queue Status',
    cardRows: [
      { label: 'Estimated Delay', value: '~{{delayMinutes}} minutes' },
      { label: 'Original Time', value: '{{scheduledTime}}' },
    ],
    ctaLabel: 'Track Live Queue',
    ctaHref: '{{dashboardUrl}}',
    closing:
      'Thank you for your patience. We will notify you as soon as your turn begins.',
    variablesHint: [
      'patientName',
      'doctorName',
      'delayMinutes',
      'scheduledTime',
      'dashboardUrl',
    ],
  }),

  appointment_completed_followup: tpl({
    name: 'Appointment Completed & Feedback',
    audience: 'Patient',
    category: 'booking',
    preferenceGroup: 'health_reminders',
    badge: 'Visit Completed',
    tone: 'success',
    heading: 'Thank you for visiting HealNari',
    subject: 'Your HealNari consultation is complete — share feedback',
    preheader:
      'View any post-visit documents and let us know how your consultation went.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your consultation with <strong>Dr. {{doctorName}}</strong> has been marked complete. Any prescriptions, lifestyle plans, or notes shared by your clinician are available in your secure portal.',
    ],
    ctaLabel: 'View Portal & Share Feedback',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['patientName', 'doctorName', 'dashboardUrl'],
  }),

  // ═══════════════════════════════════════════════════════════════
  // 3. PATIENT BILLING, RECEIPTS & REFUNDS
  // ═══════════════════════════════════════════════════════════════
  payment_receipt: tpl({
    name: 'Payment Receipt & Invoice',
    audience: 'Patient',
    category: 'billing',
    badge: 'Payment Successful',
    tone: 'success',
    heading: 'Your payment receipt is ready',
    subject: 'Your HealNari payment receipt ({{amount}})',
    preheader: 'Payment confirmation for {{service}}.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Thank you. Your payment for <strong>{{service}}</strong>{{doctorInfo}} has been recorded successfully.',
    ],
    cardTitle: 'Payment Receipt Summary',
    cardRows: [
      { label: 'Service', value: '{{service}}' },
      { label: 'Amount Paid', value: '{{amount}}' },
      { label: 'Transaction Reference', value: '{{transactionId}}' },
      { label: 'Status', value: 'Paid' },
    ],
    ctaLabel: 'Download Invoice & Receipt',
    ctaHref: '{{invoiceUrl}}',
    closing:
      'Your PDF invoice is attached or accessible anytime in your Billing history.',
    variablesHint: [
      'patientName',
      'service',
      'doctorInfo',
      'amount',
      'transactionId',
      'invoiceUrl',
    ],
  }),

  payment_pending: tpl({
    name: 'Pending Payment Reminder',
    audience: 'Patient',
    category: 'billing',
    badge: 'Payment Pending',
    tone: 'warning',
    heading: 'Complete your pending consultation payment',
    subject: 'Action Needed: Payment pending for your HealNari consultation',
    preheader:
      'Complete your fee settlement of {{amount}} to confirm your appointment.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your payment of <strong>{{amount}}</strong> for <strong>{{service}}</strong> is still pending.',
    ],
    ctaLabel: 'Complete Payment',
    ctaHref: '{{paymentUrl}}',
    variablesHint: ['patientName', 'amount', 'service', 'paymentUrl'],
  }),

  payment_failed: tpl({
    name: 'Payment Attempt Unsuccessful',
    audience: 'Patient',
    category: 'billing',
    badge: 'Payment Failed',
    tone: 'danger',
    heading: 'Your recent payment did not complete',
    subject: 'HealNari payment update: Transaction unsuccessful',
    preheader:
      'No worries — you can retry payment securely to keep your booking.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'We could not complete your payment of <strong>{{amount}}</strong> for <strong>{{service}}</strong>.',
      'If any amount was debited by your bank, it is automatically reversed within 5–7 business days.',
    ],
    ctaLabel: 'Retry Payment Safely',
    ctaHref: '{{paymentUrl}}',
    variablesHint: ['patientName', 'amount', 'service', 'paymentUrl'],
  }),

  refund_initiated: tpl({
    name: 'Refund Request Received',
    audience: 'Patient',
    category: 'billing',
    badge: 'Refund Initiated',
    tone: 'info',
    heading: 'Your refund request is under review',
    subject: 'HealNari refund initiated ({{amount}})',
    preheader: 'We received your refund request for {{amount}}.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'A refund request for <strong>{{amount}}</strong> has been logged for your payment{{serviceInfo}}.',
    ],
    cardTitle: 'Refund Status',
    cardRows: [
      { label: 'Amount', value: '{{amount}}' },
      { label: 'Status', value: 'Refund Pending' },
      { label: 'Reason', value: '{{reason}}' },
    ],
    ctaLabel: 'View Billing History',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'patientName',
      'amount',
      'serviceInfo',
      'reason',
      'dashboardUrl',
    ],
  }),

  refund_completed: tpl({
    name: 'Refund Completed',
    audience: 'Patient',
    category: 'billing',
    badge: 'Refund Processed',
    tone: 'success',
    heading: 'Your refund has been processed',
    subject: 'Your HealNari refund ({{amount}}) is processed',
    preheader: 'Refund processed to your original payment method.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Your refund of <strong>{{amount}}</strong> has been processed. Depending on your bank or UPI provider, funds typically reflect within 3–7 business days.',
    ],
    cardTitle: 'Refund Receipt',
    cardRows: [
      { label: 'Refunded Amount', value: '{{amount}}' },
      { label: 'Reference', value: '{{referenceId}}' },
      { label: 'Status', value: 'Processed' },
    ],
    ctaLabel: 'View Billing History',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['patientName', 'amount', 'referenceId', 'dashboardUrl'],
  }),

  // ═══════════════════════════════════════════════════════════════
  // 4. PATIENT PRESCRIPTIONS, LIFESTYLE & CARE (PHI-MINIMAL SUBJECTS!)
  // ═══════════════════════════════════════════════════════════════
  prescription_issued: tpl({
    name: 'Prescription Ready Notification',
    audience: 'Patient',
    category: 'records',
    badge: 'Care Document Ready',
    tone: 'success',
    heading: 'A new prescription is available in your portal',
    subject: 'New care document available on HealNari',
    preheader: 'Sign in securely to view and download your latest document.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      '<strong>{{doctorName}}</strong> has published a new medical prescription to your HealNari account.',
      'For your privacy, clinical details and medication schedules are never included in emails. Please sign in to review or download your A4 PDF.',
    ],
    ctaLabel: 'View Prescription Securely',
    ctaHref: '{{recordsUrl}}',
    variablesHint: ['patientName', 'doctorName', 'recordsUrl'],
  }),

  lifestyle_plan_issued: tpl({
    name: 'Lifestyle & Wellness Plan Available',
    audience: 'Patient',
    category: 'records',
    badge: 'Wellness Plan Ready',
    tone: 'success',
    heading: 'Your personalized lifestyle & wellness plan is ready',
    subject: 'Your personalized HealNari wellness plan is ready',
    preheader:
      'Log in to review your nutrition, movement, and follow-up guidance.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      '<strong>{{doctorName}}</strong> shared a personalized nutrition, movement, and lifestyle guidance plan in your HealNari portal.',
    ],
    ctaLabel: 'Open Lifestyle Plan',
    ctaHref: '{{recordsUrl}}',
    closing:
      'Your medical prescription and lifestyle plan are kept separate for clarity.',
    variablesHint: ['patientName', 'doctorName', 'recordsUrl'],
  }),

  prescription_refill_reminder: tpl({
    name: 'Prescription Refill Reminder',
    audience: 'Patient',
    category: 'records',
    preferenceGroup: 'medication_reminders',
    badge: 'Care Reminder',
    tone: 'info',
    heading: 'Time to review your ongoing prescription',
    subject: 'Friendly care reminder from HealNari',
    preheader:
      'Check your active prescription refills or schedule a follow-up.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'This is a reminder that your current prescription issued by <strong>{{doctorName}}</strong> may be nearing completion.',
      'Review your active prescription in your portal to request a refill or book a follow-up visit if advised.',
    ],
    ctaLabel: 'Review My Prescriptions',
    ctaHref: '{{recordsUrl}}',
    variablesHint: ['patientName', 'doctorName', 'recordsUrl'],
  }),

  patient_followup_reminder: tpl({
    name: 'Patient Follow-Up Care Reminder',
    audience: 'Patient',
    category: 'records',
    preferenceGroup: 'health_reminders',
    badge: 'Follow-Up Reminder',
    tone: 'info',
    heading: 'Time to schedule your recommended follow-up',
    subject: 'Follow-up care reminder from HealNari',
    preheader: 'Stay on track with your scheduled review consultation.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Dr. <strong>{{doctorName}}</strong> recommended a follow-up check-in to review your progress.',
    ],
    ctaLabel: 'Schedule Follow-Up Visit',
    ctaHref: '{{findDoctorUrl}}',
    variablesHint: ['patientName', 'doctorName', 'findDoctorUrl'],
  }),

  support_request_confirmation: tpl({
    name: 'Patient Support Request Confirmation',
    audience: 'Patient',
    category: 'booking',
    badge: 'Support Logged',
    tone: 'info',
    heading: 'We received your support inquiry',
    subject: 'HealNari Support: Request received ({{ticketId}})',
    preheader: 'Our care support desk will reply within 1 business day.',
    intro: [
      'Hello <strong>{{patientName}}</strong>,',
      'Thank you for reaching out to HealNari Care Support. Your inquiry has been logged and assigned to a team specialist.',
    ],
    cardTitle: 'Ticket Reference',
    cardRows: [{ label: 'Reference ID', value: '{{ticketId}}' }],
    ctaLabel: 'Visit HealNari Portal',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['patientName', 'ticketId', 'dashboardUrl'],
  }),

  // ═══════════════════════════════════════════════════════════════
  // 5. DOCTOR TEMPLATES
  // ═══════════════════════════════════════════════════════════════
  doctor_welcome_credentials: tpl({
    name: 'Doctor Onboarding & Account Ready',
    audience: 'Doctor',
    category: 'compliance',
    badge: 'Clinician Onboarding',
    tone: 'success',
    heading: 'Welcome to the HealNari clinical network',
    subject: 'Welcome to HealNari — Access Your Clinician Account',
    preheader: 'Set up your password and configure your consultation schedule.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'Your HealNari clinician profile has been provisioned. {{accountMessage}}',
    ],
    cardTitle: 'Practice Account',
    cardRows: [{ label: 'Clinician Email', value: '{{email}}' }],
    ctaLabel: '{{buttonLabel}}',
    ctaHref: '{{credentialUrl}}',
    closing:
      'Complete your schedule and bank/payout details inside Profile Settings before accepting bookings.',
    variablesHint: [
      'doctorName',
      'email',
      'accountMessage',
      'buttonLabel',
      'credentialUrl',
    ],
  }),

  doctor_email_verification: tpl({
    name: 'Doctor Email Verification',
    audience: 'Doctor',
    category: 'compliance',
    badge: 'Verify Clinician Email',
    tone: 'info',
    heading: 'Verify your HealNari clinician email',
    subject: 'Verify your HealNari clinician email address',
    preheader: 'Confirm your email address to activate booking alerts.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'Please verify <strong>{{email}}</strong> so patient consultation requests, queue alerts, and payout notices reach you reliably.',
    ],
    ctaLabel: 'Verify Clinician Email',
    ctaHref: '{{verificationUrl}}',
    variablesHint: ['doctorName', 'email', 'verificationUrl'],
  }),

  doctor_profile_submitted: tpl({
    name: 'Doctor Profile Submitted for Verification',
    audience: 'Doctor',
    category: 'compliance',
    badge: 'Verification Pending',
    tone: 'info',
    heading: 'We received your credentials for review',
    subject: 'HealNari verification update: Credentials received',
    preheader: 'Our clinical compliance team is reviewing your submission.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'Thank you for submitting your medical registration credentials. Our verification team is reviewing your profile and will notify you once approved.',
    ],
    ctaLabel: 'View Profile Status',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['doctorName', 'dashboardUrl'],
  }),

  doctor_kyc_approved: tpl({
    name: 'Doctor Profile Approved & Live',
    audience: 'Doctor',
    category: 'compliance',
    badge: 'Credentials Verified',
    tone: 'success',
    heading: 'Your clinician profile is verified and active',
    subject: 'Your HealNari doctor profile has been verified',
    preheader:
      'Publish your availability slots and start receiving consultations.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'Your medical registration and credentials have been verified. Patients can now discover your profile and book online or clinic appointments.',
    ],
    ctaLabel: 'Manage Availability & Schedule',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['doctorName', 'dashboardUrl'],
  }),

  doctor_kyc_rejected: tpl({
    name: 'Doctor Verification Action Required',
    audience: 'Doctor',
    category: 'compliance',
    badge: 'Action Required',
    tone: 'danger',
    heading: 'Additional verification details required',
    subject: 'HealNari Verification Update: Documentation needed',
    preheader:
      'Please review the verification note and re-upload required details.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'Our verification team requires updated credential documentation before activating your public clinical listing.',
    ],
    cardTitle: 'Reviewer Guidance',
    cardRows: [{ label: 'Feedback', value: '{{reason}}' }],
    ctaLabel: 'Update Profile Documentation',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['doctorName', 'reason', 'dashboardUrl'],
  }),

  consultation_request_doctor: tpl({
    name: 'New Consultation Request (Doctor)',
    audience: 'Doctor',
    category: 'booking',
    badge: 'New Request',
    tone: 'info',
    heading: 'New consultation request from {{patientName}}',
    subject: 'New consultation request: {{patientName}} ({{scheduledDate}})',
    preheader: 'Review and respond to this patient booking request.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      '<strong>{{patientName}}</strong> submitted a consultation request for your clinic.',
    ],
    cardTitle: 'Request Summary',
    cardRows: [
      { label: 'Patient', value: '{{patientName}}' },
      { label: 'Requested Date', value: '{{scheduledDate}}' },
      { label: 'Preferred Time', value: '{{scheduledTime}}' },
      { label: 'Summary Note', value: '{{concern}}' },
    ],
    ctaLabel: 'Review Request',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'scheduledDate',
      'scheduledTime',
      'concern',
      'dashboardUrl',
    ],
  }),

  appointment_requested: tpl({
    name: 'New Appointment Request (Doctor)',
    audience: 'Doctor',
    category: 'booking',
    badge: 'Action Required',
    tone: 'warning',
    heading: 'New appointment booking awaiting confirmation',
    subject: 'New booking request from {{patientName}} for {{when}}',
    preheader: 'Approve or adjust the requested appointment slot.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      '<strong>{{patientName}}</strong> requested a <strong>{{label}}</strong> on <strong>{{when}}</strong>.',
    ],
    cardTitle: 'Booking Details',
    cardRows: [
      { label: 'Patient', value: '{{patientName}}' },
      { label: 'Format', value: '{{label}}' },
      { label: 'Date & Time', value: '{{when}}' },
    ],
    ctaLabel: 'Open Appointments Queue',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'label',
      'when',
      'dashboardUrl',
    ],
  }),

  doctor_new_appointment: tpl({
    name: 'New Confirmed Appointment (Doctor)',
    audience: 'Doctor',
    category: 'booking',
    badge: 'Confirmed Booking',
    tone: 'success',
    heading: 'New confirmed appointment added to your calendar',
    subject: 'Confirmed booking: {{patientName}} on {{when}}',
    preheader: 'Payment completed — added to your upcoming consultations.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'A confirmed <strong>{{label}}</strong> with <strong>{{patientName}}</strong> has been added to your schedule.',
    ],
    cardTitle: 'Confirmed Slot',
    cardRows: [
      { label: 'Patient', value: '{{patientName}}' },
      { label: 'Date & Time', value: '{{when}}' },
      { label: 'Queue Token', value: '{{queueNumber}}' },
    ],
    ctaLabel: 'View Schedule',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'label',
      'when',
      'queueNumber',
      'dashboardUrl',
    ],
  }),

  appointment_cancelled_doctor: tpl({
    name: 'Appointment Cancelled Notification (Doctor)',
    audience: 'Doctor',
    category: 'booking',
    badge: 'Cancelled',
    tone: 'rose',
    heading: 'Patient cancelled an upcoming consultation',
    subject: 'Appointment cancelled: {{patientName}} ({{when}})',
    preheader: 'Slot freed on your schedule for {{when}}.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      '<strong>{{patientName}}</strong> cancelled their <strong>{{label}}</strong> scheduled for <strong>{{when}}</strong>.',
    ],
    cardTitle: 'Cancelled Slot',
    cardRows: [
      { label: 'Patient', value: '{{patientName}}' },
      { label: 'Original Slot', value: '{{when}}' },
      { label: 'Reason', value: '{{cancellationReason}}' },
    ],
    ctaLabel: 'Open Doctor Calendar',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'label',
      'when',
      'cancellationReason',
      'dashboardUrl',
    ],
  }),

  appointment_rescheduled_doctor: tpl({
    name: 'Appointment Rescheduled Notification (Doctor)',
    audience: 'Doctor',
    category: 'booking',
    badge: 'Rescheduled',
    tone: 'info',
    heading: 'Consultation moved to a new slot',
    subject: 'Appointment rescheduled: {{patientName}} to {{newWhen}}',
    preheader: 'Calendar updated for {{newWhen}}.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'The consultation with <strong>{{patientName}}</strong> has been rescheduled.',
    ],
    cardTitle: 'Updated Time',
    cardRows: [
      { label: 'Previous Slot', value: '{{oldWhen}}' },
      { label: 'New Slot', value: '{{newWhen}}' },
    ],
    ctaLabel: 'View Schedule',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'oldWhen',
      'newWhen',
      'dashboardUrl',
    ],
  }),

  doctor_patient_arrived: tpl({
    name: 'Patient Checked In / Waiting (Doctor)',
    audience: 'Doctor',
    category: 'booking',
    badge: 'Patient Waiting',
    tone: 'success',
    heading: 'Patient checked in and ready in queue',
    subject: 'Patient ready: {{patientName}} ({{queueNumber}})',
    preheader: 'Checked in at reception / lobby for your queue.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      '<strong>{{patientName}}</strong> has checked in and is now waiting in your live consultation queue.',
    ],
    cardTitle: 'Queue Details',
    cardRows: [
      { label: 'Queue Token', value: '{{queueNumber}}' },
      { label: 'Time', value: '{{scheduledTime}}' },
    ],
    ctaLabel: 'Open Live Queue',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'queueNumber',
      'scheduledTime',
      'dashboardUrl',
    ],
  }),

  doctor_payment_received: tpl({
    name: 'Payment Received Notice (Doctor)',
    audience: 'Doctor',
    category: 'billing',
    badge: 'Payment Credited',
    tone: 'success',
    heading: 'Consultation fee settled',
    subject: 'Payment received: {{amount}} for {{service}}',
    preheader: 'Recorded cleanly in your clinic billing ledger.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'A consultation payment of <strong>{{amount}}</strong> from <strong>{{patientName}}</strong> has been marked Paid.',
    ],
    cardTitle: 'Transaction Summary',
    cardRows: [
      { label: 'Service', value: '{{service}}' },
      { label: 'Amount', value: '{{amount}}' },
      { label: 'Reference', value: '{{referenceId}}' },
    ],
    ctaLabel: 'View Earnings & Ledger',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'patientName',
      'service',
      'amount',
      'referenceId',
      'dashboardUrl',
    ],
  }),

  doctor_daily_agenda: tpl({
    name: 'Doctor Daily Clinical Digest',
    audience: 'Doctor',
    category: 'booking',
    preferenceGroup: 'appointment_reminders',
    badge: 'Morning Schedule',
    tone: 'info',
    heading: "Today's clinic agenda ({{formattedDate}})",
    subject:
      'Your HealNari schedule for {{formattedDate}} ({{totalPatients}} visits)',
    preheader:
      '{{totalPatients}} consultations scheduled today, starting at {{firstTime}}.',
    intro: [
      'Good morning, Dr. <strong>{{doctorName}}</strong>.',
      'Here is your clinic consultation summary for <strong>{{formattedDate}}</strong>.',
    ],
    cardTitle: 'Day Overview',
    cardRows: [
      { label: 'Total Consultations', value: '{{totalPatients}}' },
      { label: 'Video Sessions', value: '{{videoCount}}' },
      { label: 'First Consultation', value: '{{firstTime}}' },
    ],
    ctaLabel: 'Open Queue Management',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'formattedDate',
      'totalPatients',
      'videoCount',
      'firstTime',
      'dashboardUrl',
    ],
  }),

  doctor_payout_settlement: tpl({
    name: 'Doctor Payout Settlement Notice',
    audience: 'Doctor',
    category: 'billing',
    badge: 'Payout Processed',
    tone: 'success',
    heading: 'Your practice payout has been disbursed',
    subject: 'HealNari payout disbursed: {{amount}}',
    preheader: 'Settlement reference {{referenceId}}.',
    intro: [
      'Dear Dr. <strong>{{doctorName}}</strong>,',
      'Your clinic payout settlement of <strong>{{amount}}</strong> has been processed to your registered payout account.',
    ],
    cardTitle: 'Settlement Receipt',
    cardRows: [
      { label: 'Disbursed Amount', value: '{{amount}}' },
      { label: 'UTR / Reference', value: '{{referenceId}}' },
      { label: 'Settlement Date', value: '{{settlementDate}}' },
    ],
    ctaLabel: 'View Billing & Payouts',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'doctorName',
      'amount',
      'referenceId',
      'settlementDate',
      'dashboardUrl',
    ],
  }),

  // ═══════════════════════════════════════════════════════════════
  // 6. CLINIC STAFF & RECEPTIONIST TEMPLATES
  // ═══════════════════════════════════════════════════════════════
  staff_invitation: tpl({
    name: 'Clinic Staff & Receptionist Invitation',
    audience: 'Staff',
    category: 'staff',
    badge: 'Clinic Invitation',
    tone: 'info',
    heading: "You're invited to join {{clinicName}} on HealNari",
    subject: 'A new staff invitation from HealNari ({{clinicName}})',
    preheader: '{{doctorName}} invited you to join their clinic staff portal.',
    intro: [
      'Hello <strong>{{staffName}}</strong>,',
      '<strong>{{doctorName}}</strong> ({{clinicName}}) has invited you to join their HealNari clinic workspace as <strong>{{designation}}</strong>.',
      'To protect clinic accounts, you will verify this email address and create your own personal login password when accepting.',
    ],
    cardTitle: 'Invitation Details',
    cardRows: [
      { label: 'Clinic / Doctor', value: '{{clinicName}}' },
      { label: 'Assigned Role', value: '{{roleName}}' },
      { label: 'Invitation Expires', value: '{{expiresIn}}' },
    ],
    ctaLabel: 'Accept Invitation & Create Password',
    ctaHref: '{{invitationUrl}}',
    closing:
      'For security, never share invitation links or credentials. Contact {{doctorName}} if this invitation was unexpected.',
    variablesHint: [
      'staffName',
      'doctorName',
      'clinicName',
      'designation',
      'roleName',
      'expiresIn',
      'invitationUrl',
    ],
  }),

  staff_invitation_accepted: tpl({
    name: 'Staff Invitation Accepted (Doctor & Staff Confirmation)',
    audience: 'Staff',
    category: 'staff',
    badge: 'Access Activated',
    tone: 'success',
    heading: 'Staff portal membership is now active',
    subject: 'HealNari staff access active for {{clinicName}}',
    preheader: 'You can now sign in with your email and personal password.',
    intro: [
      'Hello <strong>{{recipientName}}</strong>,',
      '<strong>{{staffName}}</strong> has accepted the clinic invitation for <strong>{{clinicName}}</strong> under role <strong>{{roleName}}</strong>.',
    ],
    ctaLabel: 'Open Portal',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'recipientName',
      'staffName',
      'clinicName',
      'roleName',
      'dashboardUrl',
    ],
  }),

  staff_account_deactivated: tpl({
    name: 'Staff Access Deactivated',
    audience: 'Staff',
    category: 'staff',
    badge: 'Access Updated',
    tone: 'warning',
    heading: 'Your clinic staff access was deactivated',
    subject: 'Clinic access update from {{clinicName}}',
    preheader:
      'Your staff workspace permissions for {{clinicName}} are no longer active.',
    intro: [
      'Hello <strong>{{staffName}}</strong>,',
      'Your staff portal access for <strong>{{clinicName}}</strong> has been deactivated by the managing doctor.',
    ],
    closing:
      'Please contact your clinic administrator if you believe this change was made in error.',
    variablesHint: ['staffName', 'clinicName'],
  }),

  staff_role_updated: tpl({
    name: 'Staff Role or Permissions Updated',
    audience: 'Staff',
    category: 'staff',
    badge: 'Permissions Updated',
    tone: 'info',
    heading: 'Your clinic role & permissions were updated',
    subject: 'Role update for {{clinicName}} on HealNari',
    preheader: 'Updated role: {{roleName}}.',
    intro: [
      'Hello <strong>{{staffName}}</strong>,',
      'Your clinic workspace role for <strong>{{clinicName}}</strong> has been updated by <strong>{{doctorName}}</strong>.',
    ],
    cardTitle: 'Updated Access',
    cardRows: [
      { label: 'Clinic', value: '{{clinicName}}' },
      { label: 'Assigned Role', value: '{{roleName}}' },
      { label: 'Account Status', value: '{{statusLabel}}' },
    ],
    ctaLabel: 'Open Staff Workspace',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'staffName',
      'clinicName',
      'doctorName',
      'roleName',
      'statusLabel',
      'dashboardUrl',
    ],
  }),

  staff_leave_status: tpl({
    name: 'Staff Leave Request Decision',
    audience: 'Staff',
    category: 'staff',
    badge: 'Leave Update',
    tone: 'info',
    heading: 'Your leave request is {{leaveStatus}}',
    subject: 'Leave request {{leaveStatus}} — {{clinicName}}',
    preheader: '{{leaveType}} ({{fromDate}} to {{toDate}}).',
    intro: [
      'Hello <strong>{{staffName}}</strong>,',
      'Your leave request for <strong>{{clinicName}}</strong> has been reviewed and marked <strong>{{leaveStatus}}</strong>.',
    ],
    cardTitle: 'Leave Details',
    cardRows: [
      { label: 'Leave Type', value: '{{leaveType}}' },
      { label: 'Dates', value: '{{fromDate}} to {{toDate}}' },
      { label: 'Reviewer Note', value: '{{reviewerNote}}' },
    ],
    ctaLabel: 'View My Leaves',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'staffName',
      'clinicName',
      'leaveStatus',
      'leaveType',
      'fromDate',
      'toDate',
      'reviewerNote',
      'dashboardUrl',
    ],
  }),

  staff_ops_notification: tpl({
    name: 'Clinic Desk Operational Update (PHI-Free)',
    audience: 'Staff',
    category: 'staff',
    badge: 'Clinic Desk Alert',
    tone: 'info',
    heading: '{{eventTitle}}',
    subject: 'Clinic desk update: {{eventTitle}}',
    preheader: '{{summaryLine}}',
    intro: ['Hello <strong>{{staffName}}</strong>,', '{{summaryLine}}'],
    cardTitle: 'Operational Details',
    cardRows: [
      { label: 'Queue Token', value: '{{queueNumber}}' },
      { label: 'Slot Time', value: '{{scheduledTime}}' },
      { label: 'Payment Status', value: '{{paymentStatus}}' },
    ],
    ctaLabel: 'Open Staff Queue Desk',
    ctaHref: '{{dashboardUrl}}',
    closing: 'Clinical records remain restricted inside the HealNari portal.',
    variablesHint: [
      'staffName',
      'eventTitle',
      'summaryLine',
      'queueNumber',
      'scheduledTime',
      'paymentStatus',
      'dashboardUrl',
    ],
  }),

  // ═══════════════════════════════════════════════════════════════
  // 7. ADMIN OPERATIONAL & SECURITY TEMPLATES
  // ═══════════════════════════════════════════════════════════════
  admin_provider_application: tpl({
    name: 'New Doctor Application (Admin)',
    audience: 'Admin',
    category: 'admin',
    badge: 'New Provider Application',
    tone: 'info',
    heading: 'New specialist application received',
    subject: 'New doctor registration to review: {{applicantName}}',
    preheader: 'Specialty: {{specialty}}. Ready for KYC review.',
    intro: [
      'Hello Admin,',
      'A healthcare professional submitted a new registration application to join HealNari.',
    ],
    cardTitle: 'Applicant Overview',
    cardRows: [
      { label: 'Name', value: '{{applicantName}}' },
      { label: 'Specialty', value: '{{specialty}}' },
      { label: 'Registration No.', value: '{{regNo}}' },
    ],
    ctaLabel: 'Review Verification Queue',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['applicantName', 'specialty', 'regNo', 'dashboardUrl'],
  }),

  admin_doctor_kyc_escalation: tpl({
    name: 'Pending KYC SLA Alert (Admin)',
    audience: 'Admin',
    category: 'admin',
    badge: 'SLA Escalation',
    tone: 'warning',
    heading: '{{pendingCount}} clinician verifications awaiting review',
    subject: 'Admin alert: {{pendingCount}} doctor verifications pending > 24h',
    preheader: 'Please review aged credential applications.',
    intro: [
      'Hello Admin,',
      'There are currently <strong>{{pendingCount}}</strong> pending clinician KYC submissions older than 24 hours.',
    ],
    ctaLabel: 'Open Verification Dashboard',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['pendingCount', 'dashboardUrl'],
  }),

  admin_daily_revenue_reconciliation: tpl({
    name: 'Daily Platform Settlement Summary (Admin)',
    audience: 'Admin',
    category: 'admin',
    badge: 'Daily Reconciliation',
    tone: 'success',
    heading: 'Platform revenue summary for {{date}}',
    subject: 'HealNari daily revenue summary ({{date}})',
    preheader: 'Gross volume: {{gross}} | Net commission: {{commission}}.',
    intro: [
      'Hello <strong>{{adminName}}</strong>,',
      'Here is yesterday&apos;s reconciled platform settlement report.',
    ],
    cardTitle: 'Settlement Figures',
    cardRows: [
      { label: 'Report Date', value: '{{date}}' },
      { label: 'Gross Paid Volume', value: '{{gross}}' },
      { label: 'Platform Commission', value: '{{commission}}' },
      { label: 'Net Provider Payouts', value: '{{netPayouts}}' },
      { label: 'Transactions', value: '{{count}}' },
    ],
    ctaLabel: 'Open Revenue Analytics',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: [
      'adminName',
      'date',
      'gross',
      'commission',
      'netPayouts',
      'count',
      'dashboardUrl',
    ],
  }),

  admin_payment_failure_alert: tpl({
    name: 'Payment Failure Escalation (Admin)',
    audience: 'Admin',
    category: 'admin',
    badge: 'Investigation Needed',
    tone: 'danger',
    heading: 'Payment gateway transaction failure detected',
    subject:
      'Admin alert: Payment transaction requires review ({{transactionId}})',
    preheader: 'Review payment status and reconciliation details.',
    intro: [
      'Hello Admin,',
      'A payment failure or discrepancy was recorded and flagged for operational investigation.',
    ],
    cardTitle: 'Transaction Flags',
    cardRows: [
      { label: 'Transaction ID', value: '{{transactionId}}' },
      { label: 'Amount', value: '{{amount}}' },
      { label: 'Failure Reason', value: '{{reason}}' },
    ],
    ctaLabel: 'Inspect Billing Logs',
    ctaHref: '{{dashboardUrl}}',
    variablesHint: ['transactionId', 'amount', 'reason', 'dashboardUrl'],
  }),
};
