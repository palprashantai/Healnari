import React, { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { DoseSchedule, parseDoseSchedule } from '../../components/DoseSchedule.jsx';
import { RxStatusBadge, resolveRxStatus, daysUntil } from '../../components/RxStatus.jsx';
import { useClinicData } from '../../context/ClinicDataContext.jsx';
import { openPrescriptionPrintWindow, openLifestylePlanPrintWindow } from '../../lib/prescriptionPrint.js';
import { apiFetch } from '../../lib/apiClient.js';
import { AIButton } from '../../components/AiButton.jsx';
import { RxInstructionsDisplay } from '../../components/RxInstructionsDisplay.jsx';
import { WhatsAppShareButton } from '../../components/WhatsAppShareButton.jsx';

/* ─── AI Food & Drug Safety Modal ────────────── */
function AiDrugSafetyModal({ rx, onClose }) {
  const [loading, setLoading] = useState(true);
  const [safetyData, setSafetyData] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  React.useEffect(() => {
    if (!rx) return;
    setLoading(true);
    setErrorMsg(null);
    const medList = (rx.medicines || []).map(m => m.name);
    apiFetch('/ai/drug-interactions', {
      method: 'POST',
      body: { medications: medList },
    })
      .then(res => {
        const data = res?.data || res;
        setSafetyData(data);
      })
      .catch(err => {
        setSafetyData(null);
        setErrorMsg(err?.message || 'Clinical interaction database is temporarily unreachable. Please consult your prescribing doctor or pharmacist before combining these medications.');
      })
      .finally(() => setLoading(false));
  }, [rx]);

  if (!rx) return null;

  return (
    <Modal isOpen={!!rx} onClose={onClose} title="AI Medication & Food Safety Guide" size="lg">
      <div className="space-y-4 text-sm">
        <div className="bg-gradient-to-br from-aubergine-900 to-aubergine-800 text-white rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center text-lg">
              <i className="fas fa-shield-virus"></i>
            </div>
            <div>
              <h3 className="font-black text-base">Clinical Safety Shield</h3>
              <p className="text-aubergine-200 text-xs">AI analysis for: {rx.diagnosis}</p>
            </div>
          </div>
          <p className="text-xs text-aubergine-100 mt-2 font-medium leading-relaxed">
            Medications: {rx.medicines.map(m => m.name).join(', ')}
          </p>
        </div>

        {loading ? (
          <div className="p-8 text-center space-y-3">
            <i className="fas fa-spinner fa-spin text-3xl text-forest-600"></i>
            <p className="text-xs text-slate-500 font-bold">Consulting clinical pharmacology protocols…</p>
          </div>
        ) : errorMsg ? (
          <div className="p-5 rounded-2xl border bg-amber-50 border-amber-200 text-amber-950 space-y-2">
            <div className="flex items-center gap-2 font-bold text-xs text-amber-800">
              <i className="fas fa-triangle-exclamation text-amber-600 text-sm"></i>
              <span>Clinical Interaction Check Notice</span>
            </div>
            <p className="text-xs leading-relaxed font-medium">{errorMsg}</p>
            <p className="text-[11px] text-amber-800/80 font-semibold pt-1 border-t border-amber-200/60">
              Patient Safety Tip: Always inform your pharmacist and doctor of all active medications, vitamins, and herbal supplements before taking new medicines together.
            </p>
          </div>
        ) : safetyData ? (
          <div className="space-y-4">
            {/* Pregnancy Safety Warning */}
            {safetyData.pregnancyWarning && (
              <div className="p-4 rounded-2xl border-2 bg-rose-50 border-rose-300 text-rose-950 flex items-start gap-3 shadow-sm">
                <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 text-sm mt-0.5">
                  <i className="fas fa-person-pregnant"></i>
                </div>
                <div>
                  <h4 className="font-black text-xs uppercase tracking-wider text-rose-800">Pregnancy Safety Alert</h4>
                  <p className="text-xs font-semibold text-rose-900 mt-0.5 leading-relaxed">{safetyData.pregnancyWarning}</p>
                </div>
              </div>
            )}

            {/* Lactation Safety Guidance */}
            {safetyData.lactationWarning && (
              <div className="p-4 rounded-2xl border bg-amber-50 border-amber-200 text-amber-950 flex items-start gap-3 shadow-xs">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 text-sm mt-0.5">
                  <i className="fas fa-baby"></i>
                </div>
                <div>
                  <h4 className="font-black text-xs uppercase tracking-wider text-amber-800">Breastfeeding &amp; Lactation Notice</h4>
                  <p className="text-xs font-medium text-amber-900 mt-0.5 leading-relaxed">{safetyData.lactationWarning}</p>
                </div>
              </div>
            )}

            <div className={`p-4 rounded-2xl border ${safetyData.hasInteractions ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
              <div className="flex items-center gap-2 font-bold text-xs mb-1">
                <i className={`fas ${safetyData.hasInteractions ? 'fa-triangle-exclamation text-amber-600' : 'fa-circle-check text-emerald-600'}`}></i>
                <span>{safetyData.hasInteractions ? 'Clinical Interaction Warning' : 'Safe to Take Together'}</span>
              </div>
              <p className="text-xs leading-relaxed">{safetyData.summary}</p>
            </div>

            {safetyData.foodGuidelines?.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wide mb-2 flex items-center gap-2">
                  <i className="fas fa-utensils text-forest-600"></i> Meal &amp; Absorption Guidelines
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {safetyData.foodGuidelines.map((guide, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <i className="fas fa-check text-emerald-600 text-[11px] mt-0.5 shrink-0"></i>
                      <span>{guide}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {safetyData.missedDoseAdvice && (
              <div className="bg-aubergine-50/70 border border-aubergine-200 rounded-2xl p-4 text-xs text-aubergine-900">
                <h4 className="font-bold text-aubergine-950 mb-1 flex items-center gap-2">
                  <i className="fas fa-clock text-aubergine-600"></i> If you miss a dose
                </h4>
                <p className="leading-relaxed">{safetyData.missedDoseAdvice}</p>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex justify-end pt-3 border-t border-slate-100">
          <button onClick={onClose} className="crm-btn-secondary text-xs">
            Close Guide
          </button>
        </div>
      </div>
    </Modal>
  );
}

const STATUS_TABS = ['All', 'Active', 'Expiring Soon', 'Completed', 'Expired'];

// Attention-worthy statuses surface first so the list is actually scannable
// once a patient has more than a couple of prescriptions on file.
const STATUS_PRIORITY = { 'Expiring Soon': 0, Active: 1, Completed: 2, Expired: 3 };

const STATUS_CARD_STYLE = {
  Active:          'bg-[#EBF1EE] text-[#244C40] border border-[#CFE0D5]',
  'Expiring Soon': 'bg-amber-50 text-amber-700 border border-amber-200',
  Expired:         'bg-slate-100 text-slate-500 border border-slate-200',
  Completed:       'bg-slate-100 text-slate-500 border border-slate-200',
};

function parseRxInstructions(rawInstructions) {
  let clinicalNotes = '';
  let followUpAdvice = '';
  let dietPlan = '';
  let exercisePlan = '';

  if (!rawInstructions) return { clinicalNotes, followUpAdvice, dietPlan, exercisePlan };

  if (typeof rawInstructions === 'string' && rawInstructions.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawInstructions.trim());
      if (parsed.type === 'healnari-holistic-v1') {
        clinicalNotes = parsed.clinicalNotes || '';
        followUpAdvice = parsed.followUpAdvice || '';
        dietPlan = parsed.dietPlan || '';
        exercisePlan = parsed.exercisePlan || '';
      }
    } catch {}
  }

  if (!clinicalNotes && !followUpAdvice) {
    clinicalNotes = String(rawInstructions).trim();
  }

  if (typeof clinicalNotes === 'string' && clinicalNotes) {
    const match = clinicalNotes.match(/(?:Next\s+)?Follow[- ]?up(?:\s+Review|\s+Consultation|\s+Advice|\s+Plan)?:\s*([^\n\r]+)/i);
    if (match) {
      if (!followUpAdvice) followUpAdvice = match[1].trim();
      clinicalNotes = clinicalNotes.replace(/(?:Next\s+)?Follow[- ]?up(?:\s+Review|\s+Consultation|\s+Advice|\s+Plan)?:\s*[^\n\r]+/gi, '').trim();
    }
  }

  return { clinicalNotes, followUpAdvice, dietPlan, exercisePlan };
}

/** One card per prescription — every medicine a doctor wrote together in the
 * same "Write Prescription" visit shares a group_id and is shown together,
 * instead of each medicine line rendering as its own separate prescription. */
function toRxCards(myPatient) {
  if (!myPatient) return [];
  const byGroup = new Map();
  (myPatient.meds || [])
    .filter(m => m.status !== 'Draft' && m.status !== 'Cancelled')
    .forEach(m => {
      const groupKey = m.groupId || m.id;
      if (!byGroup.has(groupKey)) byGroup.set(groupKey, []);
      byGroup.get(groupKey).push(m);
    });
  return [...byGroup.entries()].map(([groupId, meds]) => {
    const rawInstr = meds.find(m => m.instructions)?.instructions || '';
    const parsed = parseRxInstructions(rawInstr);
    return {
      id: groupId,
      doctorId: meds[0]?.doctorId || null,
      doctor: meds[0]?.doctor || 'Your Doctor',
      doctorSpecialty: meds[0]?.doctorSpecialty || '',
      doctorRegNo: meds[0]?.doctorRegNo || '',
      date: meds[0]?.prescribedOn,
      dateRaw: meds[0]?.prescribedOnRaw || meds[0]?.created_at || '',
      diagnosis: meds.find(m => m.diagnosis)?.diagnosis || (myPatient.diagnosis && myPatient.diagnosis !== 'Pending' ? myPatient.diagnosis : 'General'),
      status: meds[0]?.status || (meds.some(m => m.refillsLeft > 0) ? 'Active' : 'Expired') || 'Active',
      validTill: meds.reduce((latest, m) => (!latest || (m.validTill && m.validTill > latest)) ? m.validTill : latest, ''),
      version: meds[0]?.version || 1,
      amendedFromId: meds[0]?.amendedFromId || null,
      amendmentReason: meds[0]?.amendmentReason || '',
      signedAt: meds[0]?.signedAt || null,
      signatureHash: meds[0]?.signatureHash || null,
      medicines: meds.map(m => ({
        id: m.id,
        name: m.name,
        schedule: m.frequency,
        duration: m.duration,
        refills: m.refillsAuthorized !== undefined ? m.refillsAuthorized : (m.refillsLeft || 0),
        dosageForm: m.dosageForm || 'Tablet',
        strength: m.dosage || '',
        route: m.route || 'Oral',
        foodRelation: m.foodRelation || '',
        indication: m.indication || '',
        isSos: Boolean(m.isSos),
        quantity: m.quantity || '',
        instructions: m.instructions || '',
      })),
      instructions: rawInstr,
      clinicalNotes: parsed.clinicalNotes,
      followUpAdvice: parsed.followUpAdvice,
      dietPlan: parsed.dietPlan,
      exercisePlan: parsed.exercisePlan,
      refillRequested: meds.some(m => m.refillRequested),
      handwrittenImage: meds[0]?.attachmentUrl || meds[0]?.handwrittenImage || meds[0]?.file_url || null,
    };
  }).sort((a, b) => (new Date(b.dateRaw || b.date) - new Date(a.dateRaw || a.date)) || 0);
}

const DOSE_SLOT_DEFS = [
  { key: 'morning', label: 'Morning' },
  { key: 'afternoon', label: 'Afternoon' },
  { key: 'night', label: 'Night' },
];

/* ─── Prescription Detail Modal ─────────────── */
function PrescriptionModal({ rx, labRequests, onClose, onBookFollowUp }) {
  if (!rx) return null;
  const daysLeft = daysUntil(rx.validTill);
  const effectiveStatus = resolveRxStatus(rx);
  return (
    <Modal isOpen={!!rx} onClose={onClose} title={`Prescription — ${rx.diagnosis}`} size="lg">
      <div className="space-y-5">
        {/* Header info */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
            <p className="text-xs text-slate-500 font-bold mb-1">Prescribed By</p>
            <p className="font-bold text-slate-800">{rx.doctor}</p>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
            <p className="text-xs text-slate-500 font-bold mb-1">Date • Valid Till</p>
            <p className="font-bold text-slate-800">{rx.date} → {rx.validTill}</p>
            {effectiveStatus === 'Expiring Soon' && daysLeft !== null && (
              <p className="text-[11px] text-amber-600 font-bold mt-0.5">
                {daysLeft <= 0 ? 'Expires today' : `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}
              </p>
            )}
          </div>
        </div>

        <RxStatusBadge rx={rx} />

        {/* Handwritten Attachment Preview */}
        {rx.handwrittenImage && (
          <div>
            <h4 className="font-bold text-slate-700 text-sm mb-2">Handwritten Doctor Prescription</h4>
            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-[#FCFBF8] p-2">
              <img src={rx.handwrittenImage} alt="Doctor's Handwritten Prescription" className="w-full rounded-xl shadow-xs" />
            </div>
          </div>
        )}

        {/* Version & Amendment notice */}
        {rx.version > 1 && (
          <div className="bg-forest-50 border border-forest-200 rounded-xl p-3 text-xs text-forest-950 flex items-start gap-2.5">
            <i className="fas fa-code-commit text-forest-600 mt-0.5"></i>
            <div>
              <p className="font-black text-forest-900">Clinical Revision • Version {rx.version}</p>
              {rx.amendmentReason && (
                <p className="text-[11px] text-forest-800 font-medium mt-0.5">Reason: {rx.amendmentReason}</p>
              )}
            </div>
          </div>
        )}

        {/* Medicines */}
        <div>
          <h4 className="font-bold text-slate-700 text-sm mb-2">Prescribed Medicines</h4>
          <div className="space-y-3">
            {rx.medicines.map((m, i) => (
              <div key={i} className="border border-slate-200 rounded-2xl p-4 bg-slate-50 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-black text-slate-900 text-sm">{m.name}</span>
                      {m.dosageForm && (
                        <span className="text-[10px] uppercase font-bold bg-white text-aubergine-700 border border-aubergine-200 px-2 py-0.5 rounded-md">
                          {m.dosageForm}
                        </span>
                      )}
                      {m.isSos && (
                        <span className="text-[10px] uppercase font-bold bg-rose-100 text-rose-800 border border-rose-200 px-2 py-0.5 rounded-md">
                          SOS • As Needed
                        </span>
                      )}
                    </div>
                    {m.indication && (
                      <p className="text-xs text-aubergine-800 font-semibold mb-1">
                        <i className="fas fa-stethoscope text-[10px] mr-1 text-aubergine-600"></i>
                        Indication: {m.indication}
                      </p>
                    )}
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${m.refills > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-rose-50 text-rose-600 border-rose-100'}`}>
                    {m.refills > 0 ? `${m.refills} Refills Left` : 'No Refills Left'}
                  </span>
                </div>

                <DoseSchedule schedule={m.schedule} />

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-2 border-t border-slate-200/60 font-medium">
                  {m.foodRelation && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-800 font-bold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md text-[11px]">
                      <i className="fas fa-utensils text-[10px]"></i>
                      {m.foodRelation}
                    </span>
                  )}
                  <span><strong>Duration:</strong> {m.duration}</span>
                  {m.quantity && <span><strong>Dispense Qty:</strong> {m.quantity}</span>}
                  {m.route && m.route !== 'Oral' && <span><strong>Route:</strong> {m.route}</span>}
                </div>

                {m.instructions && !m.instructions.startsWith('{') && (
                  <p className="text-[11px] text-slate-600 italic bg-white p-2 rounded-lg border border-slate-200/60">
                    &ldquo;{m.instructions}&rdquo;
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Suggested Lab Tests */}
        {(() => {
          const matchingLabTests = (labRequests || []).filter(
            r => (r.created_at ? new Date(r.created_at).toLocaleDateString() : '') === rx.date
          );
          if (matchingLabTests.length === 0) return null;
          return (
            <div>
              <h4 className="font-bold text-slate-700 text-sm mb-2 mt-4">Suggested Lab Tests</h4>
              <div className="bg-aubergine-50/70 border border-aubergine-100 rounded-xl p-4 text-xs">
                <ul className="list-disc pl-4 space-y-1 text-aubergine-900 font-medium">
                  {matchingLabTests.map((req, i) => (
                    <li key={i}>{req.requested_tests}</li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })()}

        {/* Instructions */}
        {(rx.clinicalNotes || rx.instructions) && (
          <RxInstructionsDisplay instructions={rx.clinicalNotes || rx.instructions} />
        )}

        {/* Recommended Next Follow-Up */}
        {rx.followUpAdvice && (
          <div className="bg-forest-50/90 border border-forest-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-black text-forest-900 uppercase tracking-wide flex items-center gap-1.5">
                <i className="fas fa-calendar-check text-forest-600"></i> Recommended Next Follow-Up
              </p>
              {onBookFollowUp && (
                <button
                  onClick={() => {
                    onClose();
                    onBookFollowUp(rx.doctorId, rx.doctor);
                  }}
                  className="text-xs font-bold bg-forest-700 hover:bg-forest-800 text-white px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 shadow-xs"
                >
                  <i className="fas fa-calendar-plus"></i> Book Follow-Up
                </button>
              )}
            </div>
            <div className="text-sm font-bold text-forest-950 flex items-center gap-2">
              <span className="text-base">📅</span>
              <span>Review: {rx.followUpAdvice}</span>
            </div>
            <p className="text-[11px] text-forest-700 leading-relaxed">
              Schedule your follow-up review consultation with Dr. {rx.doctor} around this timeframe to evaluate treatment progress, review diagnostic reports, or titrate medications.
            </p>
          </div>
        )}

        <div className="flex gap-2 pt-2 border-t border-slate-100">
          <button onClick={onClose} className="flex-1 crm-btn-secondary">Close</button>
        </div>
      </div>
    </Modal>
  );
}

/* ─── Refill Modal ────────────────────────────── */
// Delivery method / urgency were previously collected here but had nowhere
// to go — prescriptions has no such columns and requestRefill() sends no
// body at all, so those choices were silently discarded while the success
// toast falsely confirmed them. Simplified to what the backend actually
// supports: a plain refill request.
function RefillModal({ rx, onClose, onSubmit, submitting }) {
  if (!rx) return null;
  return (
    <Modal isOpen={!!rx} onClose={onClose} title="Request Refill" size="sm">
      <div className="space-y-4">
        <div className="bg-aubergine-50 border border-aubergine-100 rounded-xl p-4 text-sm">
          <p className="font-bold text-slate-800">{rx.diagnosis}</p>
          <p className="text-xs text-slate-500 mt-0.5">{rx.medicines.map(m => m.name).join(', ')}</p>
        </div>
        <p className="text-[12px] text-slate-500">Your doctor will review this request and approve or decline it from their dashboard.</p>
        <button onClick={onSubmit} disabled={submitting} className="w-full crm-btn-primary disabled:opacity-60 bg-emerald-600 hover:bg-emerald-700 border-none shadow-none">
          <i className={`fas ${submitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'} mr-2`}></i> {submitting ? 'Submitting…' : 'Submit Refill Request'}
        </button>
      </div>
    </Modal>
  );
}

/* ─── Main Component ─────────────────────────── */
function PatientPrescriptions() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { patients, requestRefill, lifestyleLogs, refreshPatientsOnly } = useClinicData();
  const prescriptions = useMemo(() => toRxCards(patients[0]), [patients]);
  const [detailRx, setDetailRx] = useState(null);
  const [refillRx, setRefillRx] = useState(null);
  const [safetyTargetRx, setSafetyTargetRx] = useState(null);
  const [submittingRefill, setSubmittingRefill] = useState(false);
  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [expandedRxIds, setExpandedRxIds] = useState(() => new Set());
  const [labRequests, setLabRequests] = useState([]);

  React.useEffect(() => {
    const prescriptionId = searchParams.get('prescriptionId');
    if (!prescriptionId) return;
    const prescription = prescriptions.find((item) => item.id === prescriptionId);
    if (prescription) setDetailRx(prescription);
  }, [prescriptions, searchParams]);

  const { listLabReportRequests } = useClinicData();

  React.useEffect(() => {
    if (patients && patients[0]) {
      listLabReportRequests(patients[0].id).then(r => setLabRequests(r)).catch(() => {});
    }
  }, [patients, listLabReportRequests]);

  React.useEffect(() => {
    const handleUpdate = () => {
      if (refreshPatientsOnly) refreshPatientsOnly();
    };
    window.addEventListener('healnari_appointments_updated', handleUpdate);
    window.addEventListener('healnari_prescription_updated', handleUpdate);
    return () => {
      window.removeEventListener('healnari_appointments_updated', handleUpdate);
      window.removeEventListener('healnari_prescription_updated', handleUpdate);
    };
  }, [refreshPatientsOnly]);

  const tabFiltered = prescriptions
    .filter(rx => tab === 'All' || resolveRxStatus(rx) === tab)
    .filter(rx => {
      const term = search.trim().toLowerCase();
      return !term || [rx.diagnosis, rx.doctor, ...rx.medicines.map(m => m.name)]
        .some(value => String(value || '').toLowerCase().includes(term));
    })
    .sort((a, b) => {
      const diff = (STATUS_PRIORITY[resolveRxStatus(a)] ?? 4) - (STATUS_PRIORITY[resolveRxStatus(b)] ?? 4);
      return diff !== 0 ? diff : new Date(b.date) - new Date(a.date);
    });
  const tabCount = (t) => prescriptions.filter(rx => t === 'All' || resolveRxStatus(rx) === t).length;

  const handleRefillSubmit = async () => {
    setSubmittingRefill(true);
    try {
      // A prescription can carry several medicines — request a refill on
      // every one of them, not just the first (there's no single medicine
      // id to request against once a card represents the whole prescription).
      await Promise.all(refillRx.medicines.map(m => requestRefill(m.id)));
      toast('Refill requested. Your doctor will review it shortly.', 'success');
      setRefillRx(null);
    } catch (err) {
      toast(err.message || 'Failed to request refill', 'error');
    } finally {
      setSubmittingRefill(false);
    }
  };

  const handleDownload = (rx) => {
    let finalInstructions = rx.clinicalNotes || rx.instructions;
    let followUpAdvice = rx.followUpAdvice || '';
    try {
      if (rx.instructions && rx.instructions.startsWith('{')) {
        const parsed = JSON.parse(rx.instructions);
        if (parsed.type === 'healnari-holistic-v1') {
          finalInstructions = parsed.clinicalNotes || '';
          if (!followUpAdvice && parsed.followUpAdvice) followUpAdvice = parsed.followUpAdvice;
        }
      }
    } catch(e) {}

    const me = patients[0];
    const matchingLabTests = labRequests.filter(r => 
      (r.created_at ? new Date(r.created_at).toLocaleDateString() : '') === rx.date
    );
    openPrescriptionPrintWindow({
      rxId: `RX-${String(rx.id).slice(0, 8).toUpperCase()}`,
      date: rx.date,
      doctor: { name: rx.doctor, specialty: rx.doctorSpecialty, regNo: rx.doctorRegNo },
      patient: {
        name: me?.name,
        age: me?.age !== '—' ? me?.age : null,
        gender: me?.gender || '—',
        blood: me?.blood,
        mrn: me?.mrn,
        phone: me?.phone,
        allergies: me?.allergies,
      },
      diagnosis: rx.diagnosis,
      medicines: rx.medicines,
      labTests: matchingLabTests.map(r => r.requested_tests),
      instructions: finalInstructions,
      followUpAdvice: followUpAdvice,
      followUp: followUpAdvice,
      handwrittenImage: rx.handwrittenImage,
    });
  };

  const handleDownloadLifestyle = (rx) => {
    let parsedNotes = null;
    try {
      if (rx.instructions && rx.instructions.startsWith('{')) {
        const parsed = JSON.parse(rx.instructions);
        if (parsed.type === 'healnari-holistic-v1') parsedNotes = parsed;
      }
    } catch(e) {}

    if (!parsedNotes || (!parsedNotes.dietPlan && !parsedNotes.exercisePlan)) return;

    const me = patients[0];
    openLifestylePlanPrintWindow({
      rxId: `HN-${rx.id.slice(0, 8).toUpperCase()}`,
      date: rx.date,
      doctor: { name: rx.doctor, specialty: rx.doctorSpecialty, regNo: rx.doctorRegNo },
      patient: { name: me?.name, age: me?.age !== '—' ? me?.age : null },
      dietPlan: parsedNotes.dietPlan,
      exercisePlan: parsedNotes.exercisePlan
    });
  };

  // actual prescriptions.
  const doseSlots = useMemo(() => {
    const bySlot = { morning: [], afternoon: [], night: [] };
    prescriptions.filter(rx => resolveRxStatus(rx) === 'Active').forEach(rx => {
      rx.medicines.forEach(m => {
        const parsed = parseDoseSchedule(m.schedule);
        if (!parsed) return;
        DOSE_SLOT_DEFS.forEach((slot, i) => {
          if (parsed.doses[i] > 0) bySlot[slot.key].push(m.name);
        });
      });
    });
    return DOSE_SLOT_DEFS.map(s => ({ ...s, meds: bySlot[s.key] })).filter(s => s.meds.length > 0);
  }, [prescriptions]);

  // Real rolling 7-day adherence, read from the same daily "Took my
  // medicines" checkbox the Tracking page writes to — replaces a
  // permanently-hardcoded "71%" bar chart.
  const weekAdherence = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { key, label: d.toLocaleDateString('en-IN', { weekday: 'short' }), taken: !!lifestyleLogs[key]?.items?.meds, logged: !!lifestyleLogs[key] };
    });
    const pct = Math.round((days.filter(d => d.taken).length / days.length) * 100);
    return { days, pct };
  }, [lifestyleLogs]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between sm:justify-start gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-[#1E2E28] tracking-tight">My Care Plan</h1>
            <span className="inline-flex items-center gap-1.5 bg-[#EBF1EE] border border-[#CFE0D5] px-2.5 py-1 rounded-full text-[#244C40] text-[11px] font-bold shrink-0">
              <i className="fas fa-shield-halved text-[10px]"></i>
              Digitally Signed
            </span>
          </div>
          <p className="text-[13px] sm:text-sm text-[#58685F] mt-1 leading-snug">
            View prescriptions, diet &amp; yoga protocols, and request refills.
          </p>
        </div>
      </div>

      {/* Quick Banner to Diet & Yoga Plan */}
      <div className="bg-[#EBF1EE] border border-[#CFE0D5] rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#244C40] text-white flex items-center justify-center text-sm shadow-xs shrink-0">
            <i className="fas fa-seedling"></i>
          </div>
          <div className="min-w-0">
            <h4 className="text-[13px] font-extrabold text-[#162E27] leading-snug">Diet &amp; Yoga Regimen</h4>
            <p className="text-xs text-[#435B51] mt-0.5 leading-relaxed">
              Meal timing, macro targets, and cycle-aligned yoga routines from your doctor.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/patient-dashboard/lifestyle')}
          className="w-full sm:w-auto justify-center bg-[#244C40] hover:bg-[#1B3A31] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-colors flex items-center gap-1.5 shrink-0 active:scale-[0.98]"
        >
          <span>Open Diet &amp; Yoga Hub</span>
          <i className="fas fa-arrow-right text-[10px]"></i>
        </button>
      </div>

      {prescriptions.length > 0 && (
        <div className="space-y-2">
          <label className="relative block">
            <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A8C83] text-xs" aria-hidden="true"></i>
            <input value={search} onChange={event => setSearch(event.target.value)} type="search"
              placeholder="Search condition, medicine, doctor"
              aria-label="Search prescriptions"
              className="w-full min-h-11 rounded-xl border border-[#DCE3DE] bg-white pl-10 pr-4 text-sm text-[#1E2E28] placeholder:text-[#7A8C83] focus:border-[#244C40] focus:outline-none focus:ring-2 focus:ring-[#244C40]/15 shadow-2xs" />
          </label>
          <p className="text-[11px] font-medium text-[#58685F] px-0.5">
            {prescriptions.length} prescription{prescriptions.length === 1 ? '' : 's'} · {prescriptions.reduce((total, rx) => total + rx.medicines.length, 0)} medicines
          </p>
        </div>
      )}

      {/* Status filter tabs */}
      <div className="flex flex-nowrap gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mx-3.5 px-3.5 pb-0.5 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible" aria-label="Filter care plan prescriptions">
        {STATUS_TABS.map(t => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`min-h-9 shrink-0 text-xs font-bold px-3.5 py-1.5 rounded-full border transition-colors ${tab === t ? 'bg-[#244C40] text-white border-[#244C40] shadow-xs' : 'bg-white text-[#4E5F57] border-[#DCE3DE] hover:border-[#9FBAA9] hover:text-[#244C40]'}`}>
            {t} <span className={tab === t ? 'text-white/75' : 'text-[#7A8C83]'}>({tabCount(t)})</span>
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-5 sm:gap-6 min-w-0 w-full">
        {/* Prescription Cards */}
        <div className="lg:col-span-2 space-y-4 min-w-0 w-full">
          {tabFiltered.map(rx => {
            const effectiveStatus = resolveRxStatus(rx);
            const canRefill = effectiveStatus === 'Active' || effectiveStatus === 'Expiring Soon';
            const daysLeft = daysUntil(rx.validTill);
            const isExpanded = expandedRxIds.has(rx.id);
            return (
              <div key={rx.id} className="bg-white rounded-2xl shadow-xs border border-[#DCE3DE] overflow-hidden hover:border-[#B8CEC1] transition-all">
                {/* Card Header */}
                <div className="p-4 sm:p-5 border-b border-[#EDF1EE] flex items-start justify-between gap-3 bg-[#FCFBF8]">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${STATUS_CARD_STYLE[effectiveStatus] || STATUS_CARD_STYLE.Expired}`}>
                      <i className="fas fa-file-prescription text-base"></i>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-extrabold text-[#1E2E28] text-[15px] leading-snug">{rx.diagnosis}</h3>
                        {rx.version > 1 && (
                          <span className="text-[10px] font-bold bg-[#EBF1EE] text-[#244C40] border border-[#CFE0D5] px-1.5 py-0.5 rounded-md">
                            v{rx.version}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#58685F] mt-0.5 truncate">{rx.doctor} · {rx.date}</p>
                      <p className="text-[11px] font-semibold text-[#7A8C83] mt-1">{rx.medicines.length} medicine{rx.medicines.length === 1 ? '' : 's'} prescribed</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <RxStatusBadge rx={rx} />
                    {effectiveStatus === 'Expiring Soon' && daysLeft !== null && (
                      <p className="text-[10px] text-amber-600 font-bold mt-1 whitespace-nowrap">
                        {daysLeft <= 0 ? 'Expires today' : `${daysLeft}d left`}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedRxIds(current => {
                    const next = new Set(current);
                    if (next.has(rx.id)) next.delete(rx.id);
                    else next.add(rx.id);
                    return next;
                  })}
                  className="w-full min-h-12 px-4 sm:px-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest-500"
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-700">{isExpanded ? 'Hide prescription details' : 'View prescription details'}</span>
                    <span className="block mt-0.5 text-[11px] text-slate-500 truncate">
                      {rx.medicines.slice(0, 2).map(m => m.name).join(' · ')}
                      {rx.medicines.length > 2 ? ` · +${rx.medicines.length - 2} more` : ''}
                    </span>
                  </span>
                  <i className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-slate-400 text-xs shrink-0`} aria-hidden="true"></i>
                </button>

                {/* Medicines and actions are expanded only for the selected prescription. */}
                {isExpanded && <div className="p-4 sm:p-5 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                    {rx.medicines.map((m, i) => (
                      <div key={i} className="border border-slate-200 rounded-2xl p-3.5 sm:p-4 bg-slate-50 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              <span className="font-black text-slate-800 text-sm">{m.name}</span>
                              {m.dosageForm && (
                                <span className="text-[10px] uppercase font-bold bg-white text-aubergine-700 border border-aubergine-200 px-1.5 py-0.5 rounded">
                                  {m.dosageForm}
                                </span>
                              )}
                              {m.isSos && (
                                <span className="text-[10px] uppercase font-bold bg-rose-100 text-rose-800 border border-rose-200 px-1.5 py-0.5 rounded">
                                  SOS
                                </span>
                              )}
                            </div>
                            {m.indication && (
                              <p className="text-[11px] text-aubergine-800 font-medium mb-1">For: {m.indication}</p>
                            )}
                          </div>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${m.refills > 0 ? 'bg-aubergine-50 text-aubergine-700 border border-aubergine-100' : 'bg-rose-50 text-rose-600 border border-rose-100'}`}>
                            {m.refills > 0 ? `${m.refills}× Refill` : 'None left'}
                          </span>
                        </div>
                        <DoseSchedule schedule={m.schedule} />
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-medium pt-1.5 border-t border-slate-200/60">
                          {m.foodRelation && (
                            <span className="text-[11px] text-emerald-800 font-bold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <i className="fas fa-utensils text-[9px]"></i>
                              {m.foodRelation}
                            </span>
                          )}
                          <span>{m.duration}</span>
                          {m.quantity && <span>Qty: {m.quantity}</span>}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Recommended Follow-Up — shown prominently on card if doctor set a follow-up */}
                  {rx.followUpAdvice && (
                    <div className="mb-5 rounded-2xl bg-forest-50/90 border border-forest-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                      <div className="flex items-start sm:items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-forest-100 text-forest-700 flex items-center justify-center shrink-0">
                          <i className="fas fa-calendar-check text-lg"></i>
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-forest-700">Recommended Next Review</span>
                            <span className="bg-forest-200/70 text-forest-800 text-[10px] font-bold px-2 py-0.5 rounded-full">Follow-up</span>
                          </div>
                          <div className="text-xs font-black text-forest-950 mt-0.5">{rx.followUpAdvice}</div>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          navigate('/patient-dashboard/appointments', {
                            state: { doctorId: rx.doctorId, doctorName: rx.doctor, followUp: true }
                          });
                        }}
                        className="self-start sm:self-center text-xs font-bold bg-forest-700 hover:bg-forest-800 text-white px-3.5 py-2 rounded-xl transition-all shadow-xs flex items-center gap-1.5 shrink-0"
                      >
                        <i className="fas fa-calendar-plus"></i> Book Follow-up
                      </button>
                    </div>
                  )}

                  {/* Lifestyle Plan — shown inline if the doctor set one */}
                  {(() => {
                    try {
                      if (rx.instructions && rx.instructions.startsWith('{')) {
                        const parsed = JSON.parse(rx.instructions);
                        if (parsed.type === 'healnari-holistic-v1' && (parsed.dietPlan || parsed.exercisePlan)) {
                          return (
                            <div className="mb-5 space-y-3">
                              <div className="flex items-center gap-2 text-[11px] font-black text-slate-400 uppercase tracking-wider">
                                <i className="fas fa-spa text-emerald-500"></i> Your Personalised Lifestyle Protocol
                              </div>

                              {parsed.dietPlan && (
                                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4">
                                  <div className="flex items-center gap-2 mb-2">
                                    <span className="text-xl">🥗</span>
                                    <span className="text-xs font-black text-emerald-800 uppercase tracking-wider">Personalized Nutrition Plan</span>
                                  </div>
                                  <p className="text-sm text-emerald-900 leading-relaxed whitespace-pre-wrap font-medium">{parsed.dietPlan}</p>
                                </div>
                              )}

                              {parsed.exercisePlan && (
                                <div className="rounded-2xl bg-amber-50/70 border border-amber-100 p-4">
                                  <div className="flex items-center gap-2 mb-2">
                                    <span className="text-xl">🧘‍♀️</span>
                                    <span className="text-xs font-black text-amber-800 uppercase tracking-wider">Yoga &amp; Mindful Movement Protocol</span>
                                  </div>
                                  <p className="text-sm text-amber-900 leading-relaxed whitespace-pre-wrap font-medium">{parsed.exercisePlan}</p>
                                </div>
                              )}

                              <button
                                onClick={() => handleDownloadLifestyle(rx)}
                                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-aubergine-600 to-magenta-600 hover:opacity-95 text-white font-bold py-3 px-5 rounded-xl text-sm transition-all shadow-md shadow-aubergine-500/20"
                              >
                                <i className="fas fa-download"></i> Download Lifestyle Plan PDF
                              </button>
                            </div>
                          );
                        }
                      }
                    } catch(e) {}
                    return null;
                  })()}

                  {/* Actions */}
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-between sm:items-center gap-3 border-t border-slate-100 pt-4">
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => setDetailRx(rx)}
                        className="min-h-11 text-xs sm:text-sm font-bold text-slate-600 hover:text-slate-800 px-3 sm:px-4 py-2 rounded-xl hover:bg-slate-100 transition-colors flex items-center justify-center gap-1.5">
                        <i className="fas fa-eye"></i> View Details
                      </button>
                      <AIButton
                        variant="safety"
                        size="sm"
                        icon="fa-shield-virus"
                        className="min-h-11 w-full sm:w-auto"
                        onClick={() => setSafetyTargetRx(rx)}
                        title="View AI Food & Drug Safety Guide"
                      >
                        AI Safety Guide
                      </AIButton>
                    </div>
                    <div className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto">
                      <button onClick={() => handleDownload(rx)}
                        className="min-h-11 bg-aubergine-50 hover:bg-aubergine-100 text-aubergine-700 font-bold px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm shadow-sm transition-colors border border-aubergine-200 flex items-center justify-center gap-1.5">
                        <i className="fas fa-download"></i> Medical Rx PDF
                      </button>
                      <WhatsAppShareButton
                        type="prescription"
                        resourceId={rx.id}
                        label="WhatsApp"
                        className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm shadow-sm transition-colors border border-emerald-200 disabled:opacity-50"
                      />
                      {(() => {
                        try {
                          if (rx.instructions && rx.instructions.startsWith('{')) {
                            const parsed = JSON.parse(rx.instructions);
                            if (parsed.type === 'healnari-holistic-v1' && (parsed.dietPlan || parsed.exercisePlan)) {
                              return (
                                <button onClick={() => handleDownloadLifestyle(rx)}
                                  className="min-h-11 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm shadow-sm transition-colors border border-emerald-200 flex items-center justify-center gap-1.5">
                                  <i className="fas fa-leaf"></i> Lifestyle Plan
                                </button>
                              );
                            }
                          }
                        } catch(e) {}
                        return null;
                      })()}
                      {canRefill && rx.refillRequested && (
                        <span className="bg-amber-50 text-amber-700 font-bold px-4 py-2 rounded-xl text-sm border border-amber-200 flex items-center gap-1.5">
                          <i className="fas fa-clock"></i> Refill Requested
                        </span>
                      )}
                      {canRefill && !rx.refillRequested && (
                        <button onClick={() => setRefillRx(rx)}
                          className="min-h-11 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm shadow-sm transition-colors border border-emerald-200 flex items-center justify-center gap-1.5">
                          <i className="fas fa-pills"></i> Request Refill
                        </button>
                      )}
                    </div>
                  </div>
                </div>}
              </div>
            );
          })}
          {tabFiltered.length === 0 && prescriptions.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              {search.trim() ? 'No prescriptions match your search.' : 'No prescriptions in this category.'}
            </div>
          )}

          {prescriptions.length === 0 && (
            <div className="bg-white rounded-2xl shadow-card border border-slate-200 p-12 text-center">
              <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-100 shadow-sm">
                <i className="fas fa-file-prescription text-4xl text-slate-300"></i>
              </div>
              <h3 className="text-lg font-black text-slate-800 mb-1">No Active Prescriptions</h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mb-6">
                You do not have any active medication records. Any new prescriptions issued by your doctor will automatically appear here.
              </p>
            </div>
          )}
        </div>

        {/* Sidebar — real dosing schedule + adherence */}
        <div className="space-y-4">
          <div className="bg-gradient-to-br from-aubergine-900 to-aubergine-800 rounded-2xl shadow-sm border border-aubergine-800 p-6 text-white">
            <div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center text-xl mb-4">
              <i className="fas fa-clock"></i>
            </div>
            <h3 className="font-bold text-lg mb-1.5">Daily Dosing Schedule</h3>
            <p className="text-aubergine-200 text-xs mb-5 leading-relaxed">When to take your active medications, from your prescriptions.</p>

            {doseSlots.length === 0 ? (
              <p className="text-aubergine-200 text-xs">No timed dosing schedule on your active prescriptions yet.</p>
            ) : (
              <div className="space-y-3">
                {doseSlots.map(slot => (
                  <div key={slot.key} className="bg-white/10 rounded-xl p-3 border border-white/10">
                    <div className="text-xs font-bold uppercase tracking-wider text-aubergine-200 mb-1">{slot.label}</div>
                    <div className="text-sm font-semibold">{slot.meds.join(', ')}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Adherence card */}
          {prescriptions.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-card">
              <h4 className="font-bold text-slate-800 mb-3">This Week's Medicine Adherence</h4>
              <div className="flex gap-1 mb-3">
                {weekAdherence.days.map(d => (
                  <div key={d.key} className="flex-1 flex flex-col items-center gap-1">
                    <div className={`w-full aspect-square rounded-md text-[8px] flex items-center justify-center font-bold ${d.taken ? 'bg-emerald-500 text-white' : d.logged ? 'bg-rose-100 text-rose-500' : 'bg-slate-100 text-slate-500'}`}>
                      {d.taken ? '✓' : d.logged ? '✕' : '·'}
                    </div>
                    <span className="text-[9px] text-slate-500">{d.label}</span>
                  </div>
                ))}
              </div>
              <div className="text-xs text-slate-600 font-medium">
                <span className="font-black text-emerald-600">{weekAdherence.pct}%</span> adherence this week, based on your daily health checklist.
              </div>
            </div>
          )}

          {/* Holistic Care Reminder */}
          <div className="bg-gradient-to-br from-emerald-900 to-sage-900 rounded-2xl shadow-sm border border-emerald-800 p-6 text-white">
            <div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center text-xl mb-4">
              <i className="fas fa-spa"></i>
            </div>
            <h3 className="font-bold text-lg mb-1.5">Your Holistic Care</h3>
            <p className="text-emerald-200 text-xs mb-5 leading-relaxed">Your doctor may have prescribed Personalized Nutrition Support and a Mindful Movement Protocol alongside your medicines. Check your prescription cards for your individual lifestyle advice.</p>
            <div className="space-y-2">
              {[
                { icon: '🥗', label: 'Personalized Nutrition', desc: 'Sustainable, balanced nourishment' },
                { icon: '🧘‍♀️', label: 'Yoga & Mindful Movement', desc: 'Sustainable physical activity' },
                { icon: '💊', label: 'Medications', desc: 'Taken on schedule' }
              ].map(pillar => (
                <div key={pillar.label} className="flex items-center gap-3 bg-white/10 rounded-xl p-2.5 border border-white/10">
                  <span className="text-xl">{pillar.icon}</span>
                  <div>
                    <div className="text-xs font-black">{pillar.label}</div>
                    <div className="text-[11px] text-emerald-300">{pillar.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      <PrescriptionModal
        rx={detailRx}
        labRequests={labRequests}
        onClose={() => setDetailRx(null)}
        onBookFollowUp={(docId, docName) => {
          navigate('/patient-dashboard/appointments', {
            state: { doctorId: docId, doctorName: docName, followUp: true }
          });
        }}
      />
      <RefillModal rx={refillRx} onClose={() => setRefillRx(null)} onSubmit={handleRefillSubmit} submitting={submittingRefill} />
      <AiDrugSafetyModal rx={safetyTargetRx} onClose={() => setSafetyTargetRx(null)} />
    </div>
  );
}

export default PatientPrescriptions;
