const toneByType = {
  appointment: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
  prescription: 'bg-[#FBF2F1] text-[#824B45] border-[#EED4D0]',
  lifestyle_plan: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  lab_report: 'bg-[#F0F4F1] text-[#496655] border-[#D0DFD5]',
};

const iconByType = {
  appointment: 'fa-calendar-check',
  prescription: 'fa-file-prescription',
  lifestyle_plan: 'fa-seedling',
  lab_report: 'fa-flask',
};

function event(type, id, date, title, status, provider, path, summary = '') {
  if (!id || !date || Number.isNaN(Date.parse(date))) return null;
  return {
    id: String(id),
    key: `${type}:${id}`,
    type,
    dateRaw: date,
    title,
    status: status || 'Status unavailable',
    provider: provider || 'Care team',
    summary,
    path,
    icon: iconByType[type],
    color: toneByType[type],
  };
}

/** Build a view model from authenticated source records. Does not persist or
 * infer clinical data; IDs and status values remain those of the source rows. */
export function buildPatientTimelineData({
  appointments = [],
  prescriptions = [],
  lifestylePlans = [],
  labReports = [],
} = {}) {
  const events = [];

  appointments.forEach((appointment) => {
    const date = appointment.scheduled_at || appointment.scheduledAt ||
      appointment.scheduled_date || appointment.date;
    const doctor = appointment.doctor_name || appointment.doctorName ||
      appointment.doctor?.full_name || appointment.doctor || 'Your doctor';
    const row = event(
      'appointment',
      appointment.id,
      date,
      `Consultation with ${String(doctor).startsWith('Dr.') ? doctor : `Dr. ${doctor}`}`,
      appointment.status,
      doctor,
      `/patient-dashboard/appointments?appointmentId=${encodeURIComponent(appointment.id)}`,
      appointment.type || appointment.consultation_type || 'Consultation',
    );
    if (row) events.push(row);
  });

  prescriptions.forEach((prescription) => {
    if (String(prescription.status || '').toLowerCase() === 'draft') return;
    const row = event(
      'prescription',
      prescription.id,
      prescription.signed_at || prescription.created_at || prescription.prescribed_at,
      prescription.status === 'Superseded' ? 'Prescription amended' : 'Prescription',
      prescription.status === 'Finalized'
        ? 'Finalized · Current version'
        : prescription.status === 'Superseded'
          ? 'Superseded · History retained'
          : prescription.status,
      prescription.doctor_name || prescription.profiles?.full_name || 'Your doctor',
      `/patient-dashboard/prescriptions?prescriptionId=${encodeURIComponent(prescription.group_id || prescription.id)}`,
      prescription.med_name || prescription.name || 'Clinician-issued document',
    );
    if (row) events.push(row);
  });

  lifestylePlans.forEach((plan) => {
    const row = event(
      'lifestyle_plan',
      plan.id,
      plan.signed_at || plan.created_at,
      plan.title || 'Lifestyle plan',
      plan.status,
      plan.doctor_name || plan.doctor?.full_name || 'Your doctor',
      `/patient-dashboard/lifestyle?planId=${encodeURIComponent(plan.id)}`,
      plan.follow_up_date ? `Follow-up: ${plan.follow_up_date}` : 'Clinician-issued lifestyle plan',
    );
    if (row) events.push(row);
  });

  labReports.forEach((report) => {
    const row = event(
      'lab_report',
      report.id,
      report.created_at || report.report_date,
      report.test_name || 'Lab report',
      report.status,
      report.doctor_name || 'Care team',
      '/patient-dashboard/records?tab=labReports',
      report.test_category || 'Lab report',
    );
    if (row) events.push(row);
  });

  return events.sort((a, b) => {
    const difference = Date.parse(b.dateRaw) - Date.parse(a.dateRaw);
    return difference || a.key.localeCompare(b.key);
  });
}

// Keep the doctor's EMR on the same event model while it migrates to loading
// the canonical source endpoints directly.
export function buildPatientTimeline(patient, appointments = []) {
  if (!patient) return [];
  const events = buildPatientTimelineData({
    appointments: appointments.map((appointment) => ({
      ...appointment,
      scheduled_date: appointment.scheduled_date || appointment.date,
      doctor_name: appointment.doctorName,
      consultation_type: appointment.type,
    })),
    prescriptions: (patient.meds || []).map((medicine) => ({
      id: medicine.id,
      group_id: medicine.groupId,
      signed_at: medicine.signedAt,
      created_at: medicine.prescribedOnRaw,
      status: medicine.status,
      doctor_name: medicine.doctor,
      med_name: medicine.name,
      appointment_id: medicine.appointmentId,
    })),
    labReports: (patient.reports || []).map((report) => ({
      id: report.id,
      created_at: report.dateRaw,
      test_name: report.testName,
      status: report.status,
      test_category: report.testCategory,
    })),
  });

  return [
    ...events.map((record) => ({
      ...record,
      detail: `${record.status}${record.summary ? ` · ${record.summary}` : ''}${record.provider ? ` · ${record.provider}` : ''}`,
    })),
    ...(patient.clinicalNotes || [])
      .filter((note) => note.dateRaw && !Number.isNaN(Date.parse(note.dateRaw)))
      .map((note) => ({
        key: `note:${note.id}`,
        dateRaw: note.dateRaw,
        icon: 'fa-notes-medical',
        color: 'bg-amber-50 text-amber-600 border-amber-100',
        title: `Doctor's note — ${note.author || 'Care team'}`,
        detail: note.text,
      })),
  ].sort((a, b) => Date.parse(b.dateRaw) - Date.parse(a.dateRaw));
}

export function formatTimelineDate(value, timezone = 'Asia/Kolkata') {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeZone: dateOnly ? 'UTC' : timezone,
  }).format(new Date(value));
}
