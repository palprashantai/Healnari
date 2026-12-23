import React, { useState, useEffect } from 'react';
import { StepIndicator } from '../components/StepIndicator.jsx';
import { markLeadCaptured } from './leadCapture.js';
import { todayLocalStr } from '../lib/dateUtils.js';
import { apiFetch } from '../lib/apiClient.js';
import { COUNTRIES, COUNTRY_DIAL_CODES, getCountryByCode, detectUserCountry } from '../lib/countries.js';
import { formatCurrency } from '../lib/currency.js';
import { trackEvent, AnalyticsEvents } from '../lib/analytics.js';

const STEP_FIELDS = [
  ['doctorId', 'concern'],
  ['name', 'email', 'age', 'mobile'],
  ['date', 'time'],
];

function formatSchedules(schedules) {
  if (!schedules || schedules.length === 0) return 'Available upon request';
  const sorted = [...schedules].sort((a, b) => a.day_of_week - b.day_of_week);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const formatTime = (t) => {
    const [h, m] = t.split(':');
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const disp = hour % 12 || 12;
    return `${disp}:${m} ${ampm}`;
  };
  const startDay = days[sorted[0].day_of_week];
  const endDay = days[sorted[sorted.length - 1].day_of_week];
  const startTime = formatTime(sorted[0].start_time);
  const endTime = formatTime(sorted[0].end_time);
  return startDay === endDay 
    ? `${startDay} • ${startTime} - ${endTime}`
    : `${startDay}-${endDay} • ${startTime} - ${endTime}`;
}

function inferLeadSource(explicitSource) {
  if (explicitSource) return explicitSource;
  if (typeof window === 'undefined') return 'booking_modal';
  const p = window.location.pathname || '';
  if (p.includes('check-symptoms')) return 'symptom_checker';
  if (p.startsWith('/conditions')) return 'condition_page';
  if (p.startsWith('/guide') || p.startsWith('/learn')) return 'guide_page';
  if (p.startsWith('/dr/')) return 'doctor_profile';
  return 'booking_modal';
}

function getUtmAttribution() {
  if (typeof window === 'undefined') return {};
  try {
    const sp = new URLSearchParams(window.location.search || '');
    return {
      utmSource: sp.get('utm_source') || undefined,
      utmMedium: sp.get('utm_medium') || undefined,
      utmCampaign: sp.get('utm_campaign') || undefined,
    };
  } catch {
    return {};
  }
}

function BookingModal({ selectedDoc, source, onClose, onSuccess }) {
  const [step, setStep] = useState(1);
  const initialCountryCode = detectUserCountry();
  const [countryCode, setCountryCode] = useState(initialCountryCode);

  const currentCountry = getCountryByCode(countryCode);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    age: '',
    mobile: `${currentCountry.phonePrefix} `,
    doctorId: '',
    concern: '',
    date: '',
    time: ''
  });

  const [availableSlots, setAvailableSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotInfo, setSlotInfo] = useState({ reason: null, message: null, suggestedDates: [] });

  const [doctors, setDoctors] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isCheckingUser, setIsCheckingUser] = useState(false);
  const [existingAccountDetected, setExistingAccountDetected] = useState(false);

  const handleCountrySelect = (code) => {
    setCountryCode(code);
    const sel = getCountryByCode(code);
    setFormData(prev => ({
      ...prev,
      mobile: prev.mobile.includes(' ') ? `${sel.phonePrefix} ${prev.mobile.split(' ').slice(1).join(' ')}` : `${sel.phonePrefix} `
    }));
  };

  useEffect(() => {
    apiFetch('/doctors/search', { skipAuth: true })
      .then(list => {
        const docs = list || [];
        setDoctors(docs);
        if (selectedDoc) {
          const searchKey = String(selectedDoc).toLowerCase().trim();
          const match = docs.find(d => 
            String(d.id).toLowerCase() === searchKey ||
            String(d.id) === String(selectedDoc?.id) ||
            (d.full_name || '').toLowerCase() === searchKey ||
            (d.name || '').toLowerCase() === searchKey ||
            (d.full_name || '').toLowerCase().includes(searchKey) ||
            (d.name || '').toLowerCase().includes(searchKey) ||
            (d.specialty || '').toLowerCase().includes(searchKey)
          );
          if (match) setFormData(prev => ({ ...prev, doctorId: match.id }));
        }
      })
      .catch(() => setDoctors([]))
      .finally(() => setLoadingDoctors(false));
  }, [selectedDoc]);

  const todayStr = todayLocalStr();

  const concernsList = [
    'General Illness / Fever / Infections',
    'Skin, Acne & Complexion',
    'Hair Fall & Scalp Health',
    'Thyroid & Hormonal Health',
    'PCOS / PCOD & Cycle Regularity',
    'Diet, Gut Health & Metabolism',
    'Stress, Sleep & Somatic Wellness'
  ];



  useEffect(() => {
    if (formData.doctorId && formData.date) {
      setLoadingSlots(true);
      setSlotInfo({ reason: null, message: null, suggestedDates: [] });
      apiFetch(`/doctors/${formData.doctorId}/slots?date=${formData.date}`, { skipAuth: true })
        .then(res => {
          setAvailableSlots(res?.availableSlots || []);
          setSlotInfo({
            reason: res?.reason || null,
            message: res?.message || null,
            suggestedDates: res?.suggestedDates || []
          });
        })
        .catch(() => {
          setAvailableSlots([]);
          setSlotInfo({ reason: null, message: null, suggestedDates: [] });
        })
        .finally(() => setLoadingSlots(false));
    } else {
      setAvailableSlots([]);
      setSlotInfo({ reason: null, message: null, suggestedDates: [] });
    }
  }, [formData.doctorId, formData.date]);

  const FIELD_VALIDATORS = {
    name: () => (!formData.name.trim() ? 'Full name is required' : null),
    email: () => (!formData.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) ? 'Enter a valid email address' : null),
    age: () => (!formData.age || formData.age < 12 || formData.age > 100 ? 'Enter a valid age (12-100)' : null),
    mobile: () => (!formData.mobile.trim() || formData.mobile.replace(/[^0-9]/g, '').length < 7 ? 'Enter a valid contact number' : null),
    doctorId: () => (!formData.doctorId ? 'Please select a doctor' : null),
    concern: () => (!formData.concern ? 'Please select your primary concern' : null),
    date: () => (!formData.date ? 'Select an appointment date' : null),
    time: () => (!formData.time ? 'Select an appointment slot' : null),
  };

  const validateFields = (fields) => {
    const errs = {};
    fields.forEach((f) => {
      const msg = FIELD_VALIDATORS[f]();
      if (msg) errs[f] = msg;
    });
    setErrors((prev) => ({ ...prev, ...errs }));
    return Object.keys(errs).length === 0;
  };

  const handleBlurCheckUser = async () => {
    if (!formData.email && formData.mobile.replace(/[^0-9]/g, '').length < 7) return;
    setIsCheckingUser(true);
    try {
      const res = await apiFetch('/leads/check-existing', {
        method: 'POST',
        skipAuth: true,
        body: {
          email: formData.email || undefined,
          mobile: formData.mobile || undefined,
        },
      });
      setExistingAccountDetected(Boolean(res?.exists));
    } catch (e) {
      // Ignore errors if check fails
    } finally {
      setIsCheckingUser(false);
    }
  };

  const handleInputChange = (e) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
    if (errors[id]) {
      setErrors((prev) => ({ ...prev, [id]: null }));
    }
    if (id === 'date') {
      setFormData(prev => ({ ...prev, time: '' }));
    }
  };

  const selectDoctor = (id) => {
    setFormData((prev) => ({ ...prev, doctorId: id }));
    if (errors.doctorId) setErrors((prev) => ({ ...prev, doctorId: null }));
    trackEvent(AnalyticsEvents.BOOKING_DOCTOR_SELECTED, { doctorId: id });
  };

  const goNext = () => {
    if (validateFields(STEP_FIELDS[step - 1])) {
      trackEvent(AnalyticsEvents.BOOKING_STEP_COMPLETED, { step, concern: formData.concern });
      setStep((s) => s + 1);
    }
  };

  const goBack = () => setStep((s) => s - 1);

  const selectedDoctor = doctors.find(d => d.id === formData.doctorId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateFields(STEP_FIELDS[2])) return;

    const formattedDate = new Date(formData.date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });

    setSubmitting(true);
    setSubmitError('');
    trackEvent(AnalyticsEvents.BOOKING_SUBMITTED, {
      doctorId: formData.doctorId,
      concern: formData.concern,
      currency: currentCountry.currency,
      fee: currentCountry.defaultPatientFee
    });
    try {
      const utm = getUtmAttribution();
      const data = await apiFetch('/leads/consultation-request', {
        method: 'POST',
        skipAuth: true,
        body: {
          name: formData.name,
          email: formData.email,
          age: Number(formData.age),
          mobile: formData.mobile,
          concern: formData.concern,
          doctorId: formData.doctorId,
          preferredDate: formData.date,
          preferredTime: formData.time,
          country: currentCountry.code,
          currency: currentCountry.currency,
          fee: currentCountry.defaultPatientFee,
          source: inferLeadSource(source),
          ...utm,
        },
      });
      markLeadCaptured();
      const cleanDocName = selectedDoctor?.full_name
        ? (/^(Dr\.|Dt\.|Doctor)\s+/i.test(selectedDoctor.full_name) ? selectedDoctor.full_name : `Dr. ${selectedDoctor.full_name}`)
        : 'your doctor';
      trackEvent(AnalyticsEvents.BOOKING_SUCCESS, {
        doctor: cleanDocName,
        concern: formData.concern,
        currency: currentCountry.currency,
        fee: currentCountry.defaultPatientFee
      });
      onSuccess({
        doctor: cleanDocName,
        slot: `${formattedDate} at ${formData.time}`,
        name: formData.name,
        email: formData.email,
        fee: `${currentCountry.symbol}${currentCountry.defaultPatientFee} ${currentCountry.currency}`,
      });
    } catch (err) {
      setSubmitError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  React.useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const stepLabels = ['Doctor & Location', 'Your Details', 'Schedule & Payment'];

  return (
    <div
      className="fixed inset-0 z-[9000] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="bg-white rounded-t-[2rem] sm:rounded-3xl w-full max-w-md sm:mx-auto shadow-2xl overflow-hidden border-t sm:border border-slate-100 animate-slide-up flex flex-col my-auto max-h-[92dvh] sm:max-h-[92vh] safe-area-pb sm:pb-0">

        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 sm:px-6 py-3 sm:py-4 z-10">
          <div className="flex justify-between items-center">
            <div>
              <h3 id="booking-modal-title" className="font-bold text-lg sm:text-xl text-slate-800 font-display tracking-tight">
                Book Your Consultation
              </h3>
              <p className="text-slate-400 text-xs font-medium mt-0.5">
                45-minute clinical digital review
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close booking modal"
              className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-600 transition btn-interactive touch-target active:scale-95"
            >
              <i className="fas fa-times text-base"></i>
            </button>
          </div>

          <div className="mt-3.5 flex items-center justify-between bg-aubergine-50 border border-aubergine-100 rounded-xl px-3.5 py-2">
            <span className="text-[10px] font-semibold text-aubergine-700 uppercase tracking-wider">
              {currentCountry.flag} Consult Fee ({currentCountry.currency})
            </span>
            <span className="text-aubergine-800 text-base font-bold">
              {formatCurrency(currentCountry.defaultPatientFee, currentCountry.currency)}{' '}
              <span className="text-[10px] font-medium text-aubergine-600 normal-case">· incl. prescription &amp; chat</span>
            </span>
          </div>

          <div className="mt-4">
            <StepIndicator step={step} total={3} labels={stepLabels} />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-grow space-y-4">

          {step === 1 && (
            <>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                  Your Location &amp; Currency *
                </label>
                <select
                  value={countryCode}
                  onChange={e => handleCountrySelect(e.target.value)}
                  className="w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-brand-500 focus:outline-none bg-white border-slate-200 font-semibold"
                >
                  {COUNTRIES.map(c => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name} — {c.symbol}{c.defaultPatientFee} ({c.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1" id="choose-doctor-label">
                  Choose Your Doctor *
                </p>
                {loadingDoctors ? (
                  <div className="text-center py-6 text-sm text-slate-400"><i className="fas fa-spinner fa-spin mr-2"></i>Loading doctors…</div>
                ) : doctors.length === 0 ? (
                  <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    No doctors are available for booking right now. Please check back soon.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5" role="group" aria-labelledby="choose-doctor-label">
                    {doctors.map(d => (
                      <button type="button" key={d.id} onClick={() => selectDoctor(d.id)}
                        className={`w-full text-left border rounded-xl p-3 flex items-center justify-between transition-all ${formData.doctorId === d.id ? 'border-brand-500 bg-brand-50/40 ring-1 ring-brand-200' : 'border-slate-200 hover:border-brand-300'}`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-xs flex-shrink-0">
                            {(d.full_name || 'D').charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 text-sm truncate">
                              {/^(Dr\.|Dt\.|Doctor)\s+/i.test(d.full_name || '') ? d.full_name : `Dr. ${d.full_name || 'Specialist'}`}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate mb-0.5">{d.specialty || 'Verified Medical Specialist'}</p>
                            <div className="flex items-center gap-1 text-[10px] text-emerald-600 font-medium">
                              <i className="far fa-clock"></i>
                              <span>{formatSchedules(d.doctor_schedules)}</span>
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-aubergine-700 bg-white border border-aubergine-200 px-2 py-1 rounded-md shrink-0 ml-2">
                          {formatCurrency(currentCountry.defaultPatientFee, currentCountry.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {errors.doctorId && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.doctorId}</p>}
              </div>

              <div>
                <label htmlFor="concern" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                  Primary Concern *
                </label>
                <select
                  id="concern"
                  required
                  value={formData.concern}
                  onChange={handleInputChange}
                  className={`w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-aubergine-500 focus:outline-none bg-white ${errors.concern ? 'border-rose-400' : 'border-slate-200'
                    }`}
                >
                  <option value="" disabled>Select primary symptom</option>
                  {concernsList.map(concern => <option key={concern}>{concern}</option>)}
                </select>
                {errors.concern && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.concern}</p>}
              </div>

              <button type="button" onClick={goNext} disabled={doctors.length === 0}
                className="w-full bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-50 text-white font-semibold py-3.5 rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 text-base mt-2">
                Continue to Details <i className="fas fa-arrow-right text-sm"></i>
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <label htmlFor="email" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                  Email Address (For Prescription &amp; Link) *
                </label>
                <div className="relative">
                  <input
                    type="email"
                    id="email"
                    required
                    placeholder="jane@example.com"
                    value={formData.email}
                    onChange={handleInputChange}
                    onBlur={handleBlurCheckUser}
                    className={`w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-brand-500 focus:outline-none ${errors.email ? 'border-rose-400' : 'border-slate-200'} ${isCheckingUser ? 'pr-10' : ''}`}
                  />
                  {isCheckingUser && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-500">
                      <i className="fas fa-spinner fa-spin"></i>
                    </div>
                  )}
                </div>
                {errors.email && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.email}</p>}
                {existingAccountDetected && (
                  <p className="mt-1.5 text-[11px] font-medium text-[#244C40] bg-[#EBF1EE] border border-[#C8D9CE] rounded-lg px-2.5 py-1.5">
                    Existing HealNari account recognized — submitting this request routes it directly to your doctor without altering your password.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="mobile" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                  Phone Number *
                </label>
                <div className={`flex rounded-xl border bg-slate-50 focus-within:bg-white focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100 transition-all overflow-hidden ${errors.mobile ? 'border-rose-400' : 'border-slate-200'}`}>
                  <select
                    value={countryCode}
                    onChange={(e) => handleCountrySelect(e.target.value)}
                    className="px-2.5 py-3 bg-slate-100/90 hover:bg-slate-200/80 border-r border-slate-200 text-base sm:text-sm font-bold text-slate-700 outline-none cursor-pointer max-w-[110px] sm:max-w-[125px]"
                    aria-label="Country Dial Code"
                  >
                    {COUNTRY_DIAL_CODES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.flag} {item.dialCode}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    id="mobile"
                    required
                    placeholder="98765 43210"
                    value={formData.mobile.replace(/^\+\d+\s*/, '')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => ({ ...prev, mobile: `${currentCountry.phonePrefix} ${val}`.trim() }));
                      if (errors.mobile) setErrors(prev => ({ ...prev, mobile: null }));
                    }}
                    onBlur={handleBlurCheckUser}
                    className="flex-1 px-3.5 py-3 bg-transparent text-base sm:text-sm text-slate-800 outline-none placeholder:text-slate-400"
                  />
                </div>
                {errors.mobile && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.mobile}</p>}
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-3">
                  <label htmlFor="name" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    id="name"
                    required
                    placeholder="Jane Doe"
                    value={formData.name}
                    onChange={handleInputChange}
                    className={`w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-brand-500 focus:outline-none ${errors.name ? 'border-rose-400' : 'border-slate-200'
                      }`}
                  />
                  {errors.name && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.name}</p>}
                </div>
                <div className="col-span-1">
                  <label htmlFor="age" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                    Age *
                  </label>
                  <input
                    type="number"
                    id="age"
                    min="12"
                    max="100"
                    required
                    placeholder="26"
                    value={formData.age}
                    onChange={handleInputChange}
                    className={`w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-brand-500 focus:outline-none ${errors.age ? 'border-rose-400' : 'border-slate-200'
                      }`}
                  />
                  {errors.age && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.age}</p>}
                </div>
              </div>

              <div className="flex gap-3">
                <button type="button" onClick={goBack}
                  className="flex-1 border border-slate-200 text-slate-600 font-semibold py-3.5 rounded-xl text-sm hover:bg-slate-50 transition-colors">
                  <i className="fas fa-arrow-left text-sm mr-1.5"></i> Back
                </button>
                <button type="button" onClick={goNext}
                  className="flex-[2] bg-[#244C40] hover:bg-[#1B3B31] text-white font-semibold py-3.5 rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 text-base">
                  Continue <i className="fas fa-arrow-right text-sm"></i>
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="date" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                    Preferred Date *
                  </label>
                  <input
                    type="date"
                    id="date"
                    min={todayStr}
                    required
                    value={formData.date}
                    onChange={handleInputChange}
                    className={`w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-aubergine-500 focus:outline-none ${errors.date ? 'border-rose-400' : 'border-slate-200'
                      }`}
                  />
                  {errors.date && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.date}</p>}
                </div>

                <div>
                  <label htmlFor="time" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                    Time Slot *
                  </label>
                  <select
                    id="time"
                    required
                    value={formData.time}
                    onChange={handleInputChange}
                    disabled={loadingSlots || availableSlots.length === 0}
                    className={`w-full border rounded-xl p-3 text-base sm:text-sm focus:ring-2 focus:ring-aubergine-500 focus:outline-none bg-white ${errors.time ? 'border-rose-400' : availableSlots.length === 0 && formData.date && !loadingSlots ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'
                      }`}
                  >
                    {loadingSlots ? (
                      <option value="" disabled>Loading slots...</option>
                    ) : !formData.date ? (
                      <option value="" disabled>Pick a date first</option>
                    ) : availableSlots.length === 0 ? (
                      <option value="" disabled>No slots available</option>
                    ) : (
                      <>
                        <option value="" disabled>Select slot</option>
                        {availableSlots.map(slot => <option key={slot}>{slot}</option>)}
                      </>
                    )}
                  </select>
                  {errors.time && <p className="text-rose-500 text-[10px] font-bold mt-1">{errors.time}</p>}
                </div>
              </div>

              {/* Unavailability reason + suggested dates */}
              {!loadingSlots && formData.date && availableSlots.length === 0 && slotInfo.reason && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2.5 animate-slide-up">
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-200/70 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <i className={`fas text-amber-700 text-sm ${
                        slotInfo.reason === 'on_leave' ? 'fa-suitcase' :
                        slotInfo.reason === 'day_off' ? 'fa-calendar-xmark' :
                        slotInfo.reason === 'not_working' ? 'fa-moon' :
                        slotInfo.reason === 'fully_booked' ? 'fa-calendar-check' :
                        'fa-clock'
                      }`}></i>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-amber-800">
                        {slotInfo.reason === 'on_leave' && 'Doctor is on leave'}
                        {slotInfo.reason === 'day_off' && 'Day off'}
                        {slotInfo.reason === 'not_working' && 'Non-working day'}
                        {slotInfo.reason === 'fully_booked' && 'Fully booked'}
                        {slotInfo.reason === 'past_hours' && 'No more slots today'}
                      </p>
                      <p className="text-xs text-amber-700 mt-0.5">{slotInfo.message}</p>
                    </div>
                  </div>

                  {slotInfo.suggestedDates && slotInfo.suggestedDates.length > 0 && (
                    <div className="pt-2 border-t border-amber-200/60">
                      <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider mb-2">
                        <i className="fas fa-lightbulb mr-1"></i> Next available dates
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {slotInfo.suggestedDates.map(d => {
                          const dateObj = new Date(d + 'T00:00:00');
                          const label = dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => {
                                setFormData(prev => ({ ...prev, date: d, time: '' }));
                                if (errors.date) setErrors(prev => ({ ...prev, date: null }));
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:border-aubergine-400 hover:bg-aubergine-50 text-xs font-bold text-amber-800 hover:text-aubergine-700 transition-all shadow-sm"
                            >
                              <i className="far fa-calendar-check text-[10px]"></i>
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {slotInfo.suggestedDates && slotInfo.suggestedDates.length === 0 && (
                    <div className="pt-2 border-t border-amber-200/60">
                      <p className="text-xs text-amber-600">
                        <i className="fas fa-info-circle mr-1"></i>
                        No available dates found in the next 2 weeks. Please try a later date or contact the clinic.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 font-medium">Selected Specialist:</span>
                  <span className="font-bold text-slate-800">Dr. {selectedDoctor?.full_name || 'Assigned Specialist'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 font-medium">Total Amount:</span>
                  <span className="font-bold text-aubergine-700 text-sm">{formatCurrency(currentCountry.defaultPatientFee, currentCountry.currency)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200/80 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <i className="fas fa-shield-halved text-emerald-600"></i>
                  <span>{currentCountry.gatewayName}</span>
                </div>
              </div>

              {submitError && (
                <p className="text-rose-500 text-xs font-bold text-center">{submitError}</p>
              )}

              <div className="flex gap-3">
                <button type="button" onClick={goBack}
                  className="flex-1 border border-slate-200 text-slate-600 font-semibold py-3.5 rounded-xl text-sm hover:bg-slate-50 transition-colors">
                  <i className="fas fa-arrow-left text-sm mr-1.5"></i> Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-[2] bg-gradient-to-r from-aubergine-600 to-magenta-600 hover:opacity-95 disabled:opacity-60 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-aubergine-500/20 transition-all btn-interactive flex items-center justify-center gap-2 text-base"
                >
                  <i className={`fas ${submitting ? 'fa-spinner fa-spin' : 'fa-calendar-plus'} text-sm`}></i> {submitting ? 'Requesting...' : `Request Consultation`}
                </button>
              </div>
            </>
          )}

        </form>
      </div>
    </div>
  );
}

export default BookingModal;
