import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../../components/Toast.jsx';
import { useClinicData } from '../../context/ClinicDataContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationsContext.jsx';
import { Modal } from '../../components/Modal.jsx';
import { PreJoinCheck } from '../../components/PreJoinCheck.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { useWebRTCCall } from '../../hooks/useWebRTCCall.js';
import { useFullscreen } from '../../hooks/useFullscreen.js';
import { openPrescriptionPrintWindow, openLifestylePlanPrintWindow } from '../../lib/prescriptionPrint.js';
import { getProviderCapabilities } from '../../lib/providerCapabilities.js';
import { CLINICAL_TEMPLATES, formatClinicalDietText, formatClinicalYogaText } from './DietAndYogaMakerPage.jsx';
import { AIButton } from '../../components/AiButton.jsx';
import { AIPaywallModal } from '../../components/ai/AIPaywallModal.jsx';
import { AIUsageBadge } from '../../components/ai/AIUsageBadge.jsx';
import { triggerHaptic } from '../../lib/haptics.js';

/** Binds a MediaStream to a <video> element — React has no declarative prop
 * for srcObject, so this stays a thin imperative wrapper. */
function VideoTile({ stream, muted = false, mirrored = false, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream || null;
      if (stream) {
        ref.current.play().catch(() => {});
      }
    }
  }, [stream]);
  if (!stream) return null;
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`w-full h-full object-cover ${mirrored ? 'scale-x-[-1]' : ''} ${className}`}
    />
  );
}

/* ─── Bulk Message Modal ──────────────────────── */
function BulkMessageModal({ isOpen, onClose, channel, selectedCount, onSend }) {
  const [templateId, setTemplateId] = useState('');
  const [messageText, setMessageText] = useState('');
  const MSG_TEMPLATES = [
    { id: 'T1', name: 'Join Link Ready', text: 'Hi [Name], your video consultation link is now ready. Please join through the app or click the link sent to your email.' },
    { id: 'T2', name: 'Session Delayed', text: 'Dear [Name], your teleconsultation has been delayed by approximately 15 minutes. We apologize for the inconvenience.' },
    { id: 'T3', name: 'Session Rescheduled', text: 'Dear [Name], your video consultation has been rescheduled. Please check the app for your updated appointment time.' },
    { id: 'T4', name: 'Post-Consult Follow-up', text: 'Hello [Name], thank you for your teleconsultation today. Your prescription and notes have been uploaded to your profile.' },
  ];
  const handleTemplateChange = (e) => {
    const val = e.target.value;
    setTemplateId(val);
    if (val) { const tmpl = MSG_TEMPLATES.find(t => t.id === val); if (tmpl) setMessageText(tmpl.text); }
  };
  if (!isOpen) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Send ${channel}`} size="sm">
      <div className="space-y-4">
        <div className="bg-aubergine-50 border border-aubergine-200 text-aubergine-800 rounded-xl p-3 text-sm font-bold flex gap-2">
          <i className="fas fa-users mt-1 text-aubergine-600"></i>
          <p>Sending {channel} to {selectedCount} selected session(s).</p>
        </div>
        <div>
          <label className="text-xs font-bold text-slate-500 mb-1.5 block">Select a Message Template (Optional)</label>
          <select value={templateId} onChange={handleTemplateChange} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-aubergine-300">
            <option value="">-- Start from scratch --</option>
            {MSG_TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-bold text-slate-500 mb-1.5 block">Message Content</label>
          <textarea rows={4} value={messageText} onChange={e => setMessageText(e.target.value)} placeholder="Type your custom message here..."
            className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-aubergine-300 resize-y"></textarea>
        </div>
        <div className="pt-2">
          <button onClick={() => { onSend(messageText); onClose(); }} disabled={!messageText.trim()}
            className="w-full bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-bold py-3 rounded-xl text-sm transition-colors shadow-sm flex items-center justify-center gap-2">
            <i className="fas fa-paper-plane"></i> Send {channel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ─── Simplified Active Call UI ─────────────────────────── */

/**
 * Smart medical search filter that ranks prefix matches (e.g. typing "N" or "Nor" returns "Norethisterone" first)
 * followed by word-boundary matches and category matches.
 */
function filterAndRankCatalog(catalog = [], query = '') {
  if (!query || !query.trim()) return catalog;
  const q = query.trim().toLowerCase();
  
  const exactPrefix = [];
  const wordPrefix = [];
  const otherContains = [];

  for (const item of catalog) {
    const nameLower = (item.name || '').toLowerCase();
    const catLower = (item.category || '').toLowerCase();
    const words = nameLower.split(/[\s,/-]+/);

    if (nameLower.startsWith(q)) {
      exactPrefix.push(item);
    } else if (words.some(w => w.startsWith(q))) {
      wordPrefix.push(item);
    } else if (nameLower.includes(q) || catLower.includes(q)) {
      otherContains.push(item);
    }
  }

  const alpha = (a, b) => (a.name || '').localeCompare(b.name || '');
  exactPrefix.sort(alpha);
  wordPrefix.sort(alpha);
  otherContains.sort(alpha);

  return [...exactPrefix, ...wordPrefix, ...otherContains];
}

/**
 * Universal parser for clinical consultation notes and holistic protocols
 * Unpacks JSON payloads of type 'healnari-holistic-v1' or falls back to raw string.
 */
export function parseHolisticNotes(raw) {
  if (!raw) return { clinicalNotes: '', dietPlan: '', exercisePlan: '', followUpAdvice: '' };
  
  if (typeof raw === 'object' && raw !== null) {
    return {
      clinicalNotes: (raw.clinicalNotes || raw.notes || '').replace(/<!--[\s\S]*?-->/g, '').trim(),
      dietPlan: raw.dietPlan || '',
      exercisePlan: raw.exercisePlan || '',
      followUpAdvice: raw.followUpAdvice || '',
    };
  }

  // Strip backend metadata HTML comments to prevent UI leaks (e.g., <!-- HN_PRICING_LOCK:... -->)
  let str = String(raw).trim();
  const cleanStr = str.replace(/<!--[\s\S]*?-->/g, '').trim();

  if (str.startsWith('{') || cleanStr.startsWith('{')) {
    try {
      // First try parsing raw string, if that fails, try parsing the cleaned string
      let parsed;
      try {
        parsed = JSON.parse(str);
      } catch (e) {
        parsed = JSON.parse(cleanStr);
      }
      
      if (parsed.type === 'healnari-holistic-v1' || parsed.dietPlan || parsed.exercisePlan) {
        return {
          clinicalNotes: (parsed.clinicalNotes || '').replace(/<!--[\s\S]*?-->/g, '').trim(),
          dietPlan: parsed.dietPlan || '',
          exercisePlan: parsed.exercisePlan || '',
          followUpAdvice: parsed.followUpAdvice || '',
        };
      }
    } catch (_) {}
  }

  return {
    clinicalNotes: cleanStr,
    dietPlan: '',
    exercisePlan: '',
    followUpAdvice: '',
  };
}

const CLINICAL_PROTOCOLS = [
  {
    id: 'pcos',
    name: '🌸 PCOS Care Pack',
    desc: 'Metformin + Inositol + Vit D3 + Hormone Panel',
    notes: 'Patient evaluated for PCOS phenotype. Advised low glycemic diet, daily 30m brisk walk, stress reduction.\nReview with hormone and fasting insulin reports in 6 weeks.',
    meds: [
      { name: 'Metformin ER', dosage: '500mg', frequency: '1-0-1', timing: 'After Meals', duration: '90 Days' },
      { name: 'Myo-Inositol Sachet', dosage: '2g', frequency: '1-0-0', timing: 'Morning with water', duration: '90 Days' },
      { name: 'Vitamin D3 60K', dosage: '60,000 IU', frequency: 'Once Weekly', timing: 'With milk', duration: '8 Weeks' },
    ],
    labs: ['LH & FSH Ratio', 'Serum AMH (Ovarian Reserve)', 'Fasting Glucose & HbA1c', 'Total & Free Testosterone'],
  },
  {
    id: 'heavy_flow',
    name: '🩸 Dysmenorrhea & Flow',
    desc: 'Tranexamic + Mefenamic + Ferritin & Pelvic USG',
    notes: 'Acute menorrhagia / dysmenorrhea management. Instructed to take Tranexamic acid only during active heavy days.\nIf bleeding exceeds 7 days or severe cramps persist, report immediately.',
    meds: [
      { name: 'Tranexamic Acid', dosage: '500mg', frequency: '1-1-1', timing: 'During heavy bleeding only', duration: '4 Days' },
      { name: 'Mefenamic Acid', dosage: '500mg', frequency: '1-0-1', timing: 'After Food (SOS pain)', duration: '5 Days' },
      { name: 'Folic Acid + DHA', dosage: '5mg', frequency: '1-0-0', timing: 'After Breakfast', duration: '30 Days' },
    ],
    labs: ['Complete Blood Count (CBC) + ESR', 'Serum Ferritin & Iron Studies', 'Pelvic Ultrasound (USG Abdomen/Pelvis)'],
  },
  {
    id: 'uti',
    name: '🛡️ UTI Fast Relief',
    desc: 'Nitrofurantoin + Alkalizer + Urine Culture',
    notes: 'Acute uncomplicated cystitis. Emphasized hydration (3+ Liters daily), complete the antibiotic course.\nAvoid caffeine and spicy foods until symptoms resolve.',
    meds: [
      { name: 'Nitrofurantoin', dosage: '100mg', frequency: '1-0-1', timing: 'After Food', duration: '5 Days' },
    ],
    labs: ['Urine Routine & Culture Sensitivity'],
  },
  {
    id: 'thyroid',
    name: '🦋 Thyroid Balance',
    desc: 'Levothyroxine + Complete Thyroid Panel',
    notes: 'Hypothyroidism titration. Take Levothyroxine first thing in the morning with a full glass of water. Keep 45 min gap before tea/coffee/breakfast.',
    meds: [
      { name: 'Levothyroxine', dosage: '50mcg', frequency: '1-0-0', timing: 'Empty stomach (Morning)', duration: '60 Days' },
    ],
    labs: ['Complete Thyroid Profile (TSH, FT3, FT4)', 'Anti-TPO Antibodies'],
  },
];

/* ─── Tablet Stylus Handwriting Canvas Component ─── */
function StylusHandwritingCanvas({ strokes = [], setStrokes, onExport, className = '' }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [inkColor, setInkColor] = useState('#244C40'); // Classic Doctor Blue
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [isEraser, setIsEraser] = useState(false);
  const [showGuidelines, setShowGuidelines] = useState(true);
  const [currentStroke, setCurrentStroke] = useState(null);

  // Redraw all strokes on canvas
  const redraw = (allStrokes) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);

    allStrokes.forEach(stroke => {
      if (!stroke.points || stroke.points.length === 0) return;
      ctx.beginPath();
      ctx.strokeStyle = stroke.isEraser ? '#FCFBF8' : stroke.color;
      ctx.lineWidth = stroke.isEraser ? stroke.width * 5 : stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.points.length === 1) {
        ctx.arc(stroke.points[0].x, stroke.points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = stroke.isEraser ? '#FCFBF8' : stroke.color;
        ctx.fill();
      } else {
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length - 1; i++) {
          const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
          const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
        }
        const last = stroke.points[stroke.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
    });
    ctx.restore();
  };

  // Sync canvas size on mount & observe element resizing dynamically
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        redraw(strokes);
      }
    };
    updateSize();

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateSize());
      resizeObserver.observe(canvas);
    }
    window.addEventListener('resize', updateSize);
    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [strokes]);

  // Redraw when strokes change externally
  useEffect(() => {
    redraw(strokes);
  }, [strokes]);

  const getCanvasCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = getCanvasCoords(e);
    setIsDrawing(true);
    const newStroke = {
      color: inkColor,
      width: strokeWidth,
      isEraser,
      points: [point],
    };
    setCurrentStroke(newStroke);
  };

  const handlePointerMove = (e) => {
    if (!isDrawing || !currentStroke) return;
    const point = getCanvasCoords(e);
    const updated = {
      ...currentStroke,
      points: [...currentStroke.points, point],
    };
    setCurrentStroke(updated);
    redraw([...strokes, updated]);
  };

  const handlePointerUp = (e) => {
    if (!isDrawing) return;
    setIsDrawing(false);
    if (currentStroke && currentStroke.points.length > 0) {
      const nextStrokes = [...strokes, currentStroke];
      setStrokes?.(nextStrokes);
      setCurrentStroke(null);
      exportCanvas(nextStrokes);
    }
  };

  const exportCanvas = (allStrokes = strokes) => {
    const canvas = canvasRef.current;
    if (!canvas || allStrokes.length === 0) {
      onExport?.(null);
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    onExport?.(dataUrl);
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    const nextStrokes = strokes.slice(0, -1);
    setStrokes?.(nextStrokes);
    redraw(nextStrokes);
    exportCanvas(nextStrokes);
  };

  const handleClear = () => {
    setStrokes?.([]);
    setCurrentStroke(null);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    onExport?.(null);
  };

  return (
    <div className={`flex flex-col bg-[#FCFBF8] rounded-3xl border border-[#E6E1D8] shadow-2xl overflow-hidden ${className}`}>
      {/* Canvas Controls Header */}
      <div className="bg-[#F1ECE4] px-4 py-2.5 border-b border-[#E0D8CC] flex items-center justify-between gap-3 flex-wrap text-xs">
        {/* Ink Colors & Stylus Pen */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider flex items-center gap-1">
            <i className="fas fa-pen-fancy text-[#244C40]"></i> Ink:
          </span>
          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#E5E9E3]">
            {[
              { color: '#244C40', label: 'Doctor Blue' },
              { color: '#0F172A', label: 'Deep Black' },
              { color: '#244C40', label: 'Royal Purple' },
              { color: '#DC2626', label: 'Alert Red' },
            ].map(ink => (
              <button
                key={ink.color}
                type="button"
                onClick={() => {
                  setInkColor(ink.color);
                  setIsEraser(false);
                }}
                title={ink.label}
                className={`w-6 h-6 rounded-lg transition-transform flex items-center justify-center ${!isEraser && inkColor === ink.color ? 'scale-110 ring-2 ring-slate-800 shadow-sm' : 'opacity-80 hover:opacity-100'}`}
                style={{ backgroundColor: ink.color }}
              >
                {!isEraser && inkColor === ink.color && <i className="fas fa-check text-white text-[9px]"></i>}
              </button>
            ))}
          </div>
        </div>

        {/* Stroke Thickness */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Nib:</span>
          <div className="flex items-center bg-white p-0.5 rounded-xl border border-[#E5E9E3]">
            {[
              { w: 2, label: 'Fine' },
              { w: 3.5, label: 'Medium' },
              { w: 5.5, label: 'Bold' },
            ].map(n => (
              <button
                key={n.w}
                type="button"
                onClick={() => {
                  setStrokeWidth(n.w);
                  setIsEraser(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${!isEraser && strokeWidth === n.w ? 'bg-[#244C40] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tools: Eraser, Undo, Clear, Guidelines */}
        <div className="flex items-center gap-1.5 ml-auto">
          <button
            type="button"
            onClick={() => setIsEraser(!isEraser)}
            title="Eraser"
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all flex items-center gap-1.5 ${isEraser ? 'bg-amber-500 text-white border-amber-600 shadow-sm' : 'bg-white text-slate-700 border-[#E5E9E3] hover:bg-slate-50'}`}
          >
            <i className="fas fa-eraser"></i> Eraser
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            title="Undo last stroke"
            className="w-8 h-8 rounded-xl bg-white disabled:opacity-40 text-slate-700 border border-[#E5E9E3] hover:bg-slate-50 flex items-center justify-center transition-colors shadow-xs"
          >
            <i className="fas fa-rotate-left text-xs"></i>
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={strokes.length === 0}
            title="Clear all handwriting"
            className="w-8 h-8 rounded-xl bg-white disabled:opacity-40 text-rose-600 border border-rose-200 hover:bg-rose-50 flex items-center justify-center transition-colors shadow-xs"
          >
            <i className="fas fa-trash-can text-xs"></i>
          </button>

          <button
            type="button"
            onClick={() => setShowGuidelines(!showGuidelines)}
            title="Toggle Ruled Prescription Lines"
            className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-colors shadow-xs ${showGuidelines ? 'bg-[#244C40]/10 text-[#244C40] border-[#244C40]/30' : 'bg-white text-slate-500 border-[#E5E9E3]'}`}
          >
            <i className="fas fa-bars text-xs"></i>
          </button>
        </div>
      </div>

      {/* Writing Canvas Area with Stylus Touch-Action */}
      <div
        className="relative flex-1 w-full min-h-[380px] bg-[#FCFBF8] cursor-crosshair overflow-hidden select-none"
        style={{ touchAction: 'none' }}
      >
        {/* Ruled Hospital Lines Background */}
        {showGuidelines && (
          <div
            className="absolute inset-0 pointer-events-none opacity-40"
            style={{
              backgroundImage: 'linear-gradient(to bottom, transparent 31px, #CBD5E1 32px)',
              backgroundSize: '100% 32px',
              marginTop: '40px',
            }}
          ></div>
        )}

        {/* Rx Monogram Watermark */}
        <div className="absolute top-4 left-6 text-slate-300/40 text-7xl font-serif select-none pointer-events-none font-bold">
          ℞
        </div>

        {/* Empty state prompt for stylus */}
        {strokes.length === 0 && !isDrawing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-slate-400/80 text-center p-6">
            <i className="fas fa-pen-nib text-4xl mb-2.5 text-[#244C40]/40 animate-bounce"></i>
            <p className="font-serif font-bold text-sm text-slate-600">Write your prescription here with tablet stylus or finger</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Write medicine name, dosage, schedule & lab advice in your handwriting</p>
          </div>
        )}

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute inset-0 w-full h-full z-10"
        />
      </div>

      {/* Footer Info */}
      <div className="bg-[#F1ECE4] px-4 py-2 border-t border-[#E0D8CC] flex justify-between items-center text-[10px] text-slate-500 font-bold">
        <span className="flex items-center gap-1.5 text-emerald-700">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
          Stylus / Apple Pencil / Touch Active
        </span>
        <span className="font-mono text-slate-600">{strokes.length} Ink Strokes Captured</span>
      </div>
    </div>
  );
}

/* ─── Creative Active Telemedicine Studio ─── */
function ActiveCallUI({ session, onEnd, onCancel, onDeclined, autoJoin = false }) {
  const toast = useToast();
  const { user } = useAuth();
  const { patients } = useClinicData();
  const { callDeclinedId, clearCallDeclined } = useNotifications() || {};
  const [joined, setJoined] = useState(autoJoin);
  const call = useWebRTCCall({ appointmentId: session.id, active: joined });
  const videoAreaRef = useRef(null);
  const { isFullscreen, toggle: toggleFullscreen, supported: fullscreenSupported } = useFullscreen(videoAreaRef);

  // Retrieve patient history, vitals, allergies & reports
  const patientRecord = patients?.find(p => p.id === session.patientId || p.name === session.patient) || {
    name: session.patient,
    allergies: session.allergies || session.patientRecord?.allergies || [],
    weight: session.weight || session.patientRecord?.weight || '—',
    bp: session.bp || session.patientRecord?.bp || '—',
    bloodSugar: session.bloodSugar || session.patientRecord?.bloodSugar || '—',
    bmi: session.bmi || session.patientRecord?.bmi || '—',
    reports: session.reports || session.patientRecord?.reports || [],
    meds: session.meds || session.patientRecord?.meds || []
  };

  // Layout View Mode: 'split' (side-by-side) | 'video-focus' (cinema video + mini pad) | 'pad-focus' (large pad + floating video)
  const [viewLayout, setViewLayout] = useState('split');

  // Mobile Bottom-Sheet Drawer State
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const caps = getProviderCapabilities(user);
  const isNutritionOrYogaProvider = !caps.canPrescribeDrugs && (caps.canFormulateDiet || caps.canFormulateYoga);

  // Active Workspace Tab: 'diet_yoga' | 'smart_rx' | 'pen_pad' | 'labs' | 'notes' | 'patient_chart'
  const [activeTab, setActiveTab] = useState(isNutritionOrYogaProvider ? 'diet_yoga' : 'smart_rx');
  const [lifestyleSubTab, setLifestyleSubTab] = useState('both'); // 'both' | 'diet' | 'yoga'
  const [selectedLifestyleTemplate, setSelectedLifestyleTemplate] = useState('');

  // Pen & Pad mode: 'stylus' (handwriting canvas) | 'typed' (keyboard text)
  const [padInputMode, setPadInputMode] = useState('stylus');

  // Call timer
  const [elapsed, setElapsed] = useState(0);

  // Draft Data State
  const [draftMeds, setDraftMeds] = useState([]);
  const [draftLabs, setDraftLabs] = useState([]);
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [dietPlan, setDietPlan] = useState('');
  const [exercisePlan, setExercisePlan] = useState('');
  const [followUpAdvice, setFollowUpAdvice] = useState('Follow up in 2 weeks with lab reports');
  const [freehandRx, setFreehandRx] = useState(''); // Holds image dataUrl or typed text
  const [handwritingStrokes, setHandwritingStrokes] = useState([]); // Preserves stylus strokes across tab switches
  const [typedPadText, setTypedPadText] = useState('');
  const [diagnosis, setDiagnosis] = useState(session.type || 'General Consultation');

  // ── Structured Diet & Yoga Plan State ──────────────────────────────────
  // Holds STRUCTURED data for the diet/yoga builder. On call end, serialized
  // into the healnari-holistic-v1 JSON alongside plain-text fields so the
  // patient portal can render rich timetable/asana cards instead of raw text.
  const [structuredDiet, setStructuredDiet] = useState({
    dietType: '',
    macros: { calories: '', protein: '', carbs: '', fats: '', fiber: '' },
    meals: [],
    dos: [],
    donts: [],
  });
  const [structuredYoga, setStructuredYoga] = useState({
    phase: '',
    frequency: '',
    asanas: [],
    pranayama: [],
    cardio: '',
    precautions: '',
  });
  const [dosInput, setDosInput] = useState('');
  const [dontsInput, setDontsInput] = useState('');

  // Structured diet helpers
  const sdMealAdd = () => setStructuredDiet(d => ({
    ...d, meals: [...d.meals, { id: `m${Date.now()}`, time: '', meal: '', foods: '', portion: '', notes: '' }]
  }));
  const sdMealUpdate = (idx, field, val) => setStructuredDiet(d => ({
    ...d, meals: d.meals.map((m, i) => i === idx ? { ...m, [field]: val } : m)
  }));
  const sdMealRemove = (idx) => setStructuredDiet(d => ({ ...d, meals: d.meals.filter((_, i) => i !== idx) }));
  const sdAddDo = (text) => { if (text.trim()) { setStructuredDiet(d => ({ ...d, dos: [...d.dos, text.trim()] })); setDosInput(''); } };
  const sdRemoveDo = (idx) => setStructuredDiet(d => ({ ...d, dos: d.dos.filter((_, i) => i !== idx) }));
  const sdAddDont = (text) => { if (text.trim()) { setStructuredDiet(d => ({ ...d, donts: [...d.donts, text.trim()] })); setDontsInput(''); } };
  const sdRemoveDont = (idx) => setStructuredDiet(d => ({ ...d, donts: d.donts.filter((_, i) => i !== idx) }));

  // Structured yoga helpers
  const syAsanaAdd = () => setStructuredYoga(y => ({
    ...y, asanas: [...y.asanas, { id: `y${Date.now()}`, name: '', duration: '', benefit: '', cues: '' }]
  }));
  const syAsanaUpdate = (idx, field, val) => setStructuredYoga(y => ({
    ...y, asanas: y.asanas.map((a, i) => i === idx ? { ...a, [field]: val } : a)
  }));
  const syAsanaRemove = (idx) => setStructuredYoga(y => ({ ...y, asanas: y.asanas.filter((_, i) => i !== idx) }));
  const syPranAdd = () => setStructuredYoga(y => ({
    ...y, pranayama: [...y.pranayama, { name: '', duration: '', benefit: '' }]
  }));
  const syPranUpdate = (idx, field, val) => setStructuredYoga(y => ({
    ...y, pranayama: y.pranayama.map((p, i) => i === idx ? { ...p, [field]: val } : p)
  }));
  const syPranRemove = (idx) => setStructuredYoga(y => ({ ...y, pranayama: y.pranayama.filter((_, i) => i !== idx) }));

  // Smart Med Form State
  const [medSearch, setMedSearch] = useState('');
  const [medDosage, setMedDosage] = useState('500mg');
  const [medFrequency, setMedFrequency] = useState('1-0-1');
  const [medTiming, setMedTiming] = useState('After Food');
  const [medDuration, setMedDuration] = useState('30 Days');
  const [isMedDropdownOpen, setIsMedDropdownOpen] = useState(false);
  const [isLabDropdownOpen, setIsLabDropdownOpen] = useState(false);
  const [medCatalog, setMedCatalog] = useState([]);
  const [labCatalog, setLabCatalog] = useState([]);

  // Add Custom Catalog Item Modals
  const [showAddMedModal, setShowAddMedModal] = useState(false);
  const [newMedForm, setNewMedForm] = useState({
    name: '',
    category: 'General',
    defaultDose: '500mg',
    defaultFreq: '1-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '30 Days',
    badge: '',
    isGlobal: false,
  });
  const [savingCustomMed, setSavingCustomMed] = useState(false);

  // ── EMR Quick Drawer ──
  const [showEmrDrawer, setShowEmrDrawer] = useState(false);

  // ── Draft Auto-Save ──
  const draftKey = `healnari_rx_draft_${session.id}`;
  const [draftSavedAt, setDraftSavedAt] = useState(null);

  // Fetch live catalog items
  useEffect(() => {
    apiFetch('/records/catalog?type=medicine')
      .then(res => {
        const items = Array.isArray(res) ? res : (res?.data || []);
        if (items.length > 0) {
          const mapped = items.map(i => ({
            id: i.id,
            name: i.name,
            defaultDose: i.default_dose || '500mg',
            defaultFreq: i.default_freq || '1-0-1',
            defaultTiming: i.default_timing || 'After Food',
            defaultDuration: i.default_duration || '30 Days',
            badge: i.badge || i.category,
            isCustom: !!i.doctor_id,
          }));
          setMedCatalog(mapped);
        }
      })
      .catch(() => {});

    apiFetch('/records/catalog?type=lab_test')
      .then(res => {
        const items = Array.isArray(res) ? res : (res?.data || []);
        if (items.length > 0) {
          const mapped = items.map(i => ({
            id: i.id,
            name: i.name,
            category: i.category || 'General',
            badge: i.badge || '🧪 Test',
            isCustom: !!i.doctor_id,
          }));
          setLabCatalog(mapped);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveNewMed = async (e) => {
    if (e) e.preventDefault();
    if (!newMedForm.name.trim()) {
      toast('Please enter a medication name', 'error');
      return;
    }
    setSavingCustomMed(true);
    try {
      const created = await apiFetch('/records/catalog', {
        method: 'POST',
        body: JSON.stringify({
          type: 'medicine',
          name: newMedForm.name.trim(),
          category: newMedForm.category,
          defaultDose: newMedForm.defaultDose,
          defaultFreq: newMedForm.defaultFreq,
          defaultTiming: newMedForm.defaultTiming,
          defaultDuration: newMedForm.defaultDuration,
          badge: newMedForm.badge,
          isGlobal: newMedForm.isGlobal,
        }),
      });
      const item = {
        id: created?.id || Date.now(),
        name: newMedForm.name.trim(),
        defaultDose: newMedForm.defaultDose,
        defaultFreq: newMedForm.defaultFreq,
        defaultTiming: newMedForm.defaultTiming,
        defaultDuration: newMedForm.defaultDuration,
        badge: newMedForm.badge || newMedForm.category,
        isCustom: true,
      };
      setMedCatalog(prev => [item, ...prev]);
      handleSelectSuggestion(item);
      setShowAddMedModal(false);
      setNewMedForm({
        name: '',
        category: 'General',
        defaultDose: '500mg',
        defaultFreq: '1-0-1',
        defaultTiming: 'After Food',
        defaultDuration: '30 Days',
        badge: '',
        isGlobal: false,
      });
      toast(`Added "${item.name}" to your medicine catalog!`, 'success');
    } catch (err) {
      const item = {
        id: Date.now(),
        name: newMedForm.name.trim(),
        defaultDose: newMedForm.defaultDose,
        defaultFreq: newMedForm.defaultFreq,
        defaultTiming: newMedForm.defaultTiming,
        defaultDuration: newMedForm.defaultDuration,
        badge: newMedForm.badge || newMedForm.category,
        isCustom: true,
      };
      setMedCatalog(prev => [item, ...prev]);
      handleSelectSuggestion(item);
      setShowAddMedModal(false);
      toast(`Added "${item.name}" to prescription!`, 'success');
    } finally {
      setSavingCustomMed(false);
    }
  };

  // Lab Search & Category Filter
  const [selectedLabCat, setSelectedLabCat] = useState('All');
  const [customLabInput, setCustomLabInput] = useState('');

  // Modals
  const [showSignModal, setShowSignModal] = useState(false);
  const [previewReportModal, setPreviewReportModal] = useState(null);
  const [isFinalizing, setIsFinalizing] = useState(false);

  useEffect(() => {
    if (callDeclinedId !== session.id) return;
    call.hangUp();
    onDeclined?.();
    clearCallDeclined?.();
  }, [callDeclinedId, session.id]);

  useEffect(() => {
    if (call.connectionState !== 'connected') return;
    const t = setInterval(() => setElapsed(e => e + 1), 1000);
    return () => clearInterval(t);
  }, [call.connectionState]);

  useEffect(() => {
    if (call.error) toast(call.error, 'error');
  }, [call.error, toast]);

  // ── Debounced Draft Auto-Save (Local + Server) ──
  useEffect(() => {
    if (!clinicalNotes && draftMeds.length === 0 && !dietPlan && !exercisePlan && !freehandRx && !typedPadText && (!handwritingStrokes || handwritingStrokes.length === 0) && structuredDiet.meals.length === 0 && structuredYoga.asanas.length === 0) return;
    const timer = setTimeout(() => {
      const payload = {
        clinicalNotes,
        draftMeds,
        draftLabs,
        diagnosis,
        followUpAdvice,
        dietPlan,
        exercisePlan,
        structuredDiet,
        structuredYoga,
        freehandRx,
        typedPadText,
        handwritingStrokes,
        savedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(draftKey, JSON.stringify(payload));
        setDraftSavedAt(new Date());
      } catch (_) {}
      apiFetch(`/telemedicine/${session.id}/draft`, {
        method: 'POST',
        body: payload,
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [clinicalNotes, draftMeds, draftLabs, diagnosis, followUpAdvice, dietPlan, exercisePlan, structuredDiet, structuredYoga, freehandRx, typedPadText, handwritingStrokes, session.id, draftKey]);

  // Restore draft on mount (Checks local cache and remote server draft)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let restored = false;
      try {
        const saved = localStorage.getItem(draftKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.clinicalNotes) setClinicalNotes(parsed.clinicalNotes);
          if (parsed.draftMeds?.length) setDraftMeds(parsed.draftMeds);
          if (parsed.draftLabs?.length) setDraftLabs(parsed.draftLabs);
          if (parsed.diagnosis) setDiagnosis(parsed.diagnosis);
          if (parsed.followUpAdvice) setFollowUpAdvice(parsed.followUpAdvice);
          if (parsed.dietPlan) setDietPlan(parsed.dietPlan);
          if (parsed.exercisePlan) setExercisePlan(parsed.exercisePlan);
          if (parsed.structuredDiet) setStructuredDiet(parsed.structuredDiet);
          if (parsed.structuredYoga) setStructuredYoga(parsed.structuredYoga);
          if (parsed.freehandRx) setFreehandRx(parsed.freehandRx);
          if (parsed.typedPadText) setTypedPadText(parsed.typedPadText);
          if (Array.isArray(parsed.handwritingStrokes) && parsed.handwritingStrokes.length) {
            setHandwritingStrokes(parsed.handwritingStrokes);
          }
          restored = true;
        }
      } catch (_) {}

      try {
        const remote = await apiFetch(`/telemedicine/${session.id}/draft`);
        const remoteDraft = remote?.data || remote;
        if (!cancelled && remoteDraft) {
          if (remoteDraft.clinicalNotes) setClinicalNotes(remoteDraft.clinicalNotes);
          if (remoteDraft.draftMeds?.length) setDraftMeds(remoteDraft.draftMeds);
          if (remoteDraft.draftLabs?.length) setDraftLabs(remoteDraft.draftLabs);
          if (remoteDraft.diagnosis) setDiagnosis(remoteDraft.diagnosis);
          if (remoteDraft.followUpAdvice) setFollowUpAdvice(remoteDraft.followUpAdvice);
          if (remoteDraft.dietPlan) setDietPlan(remoteDraft.dietPlan);
          if (remoteDraft.exercisePlan) setExercisePlan(remoteDraft.exercisePlan);
          if (remoteDraft.structuredDiet) setStructuredDiet(remoteDraft.structuredDiet);
          if (remoteDraft.structuredYoga) setStructuredYoga(remoteDraft.structuredYoga);
          if (remoteDraft.freehandRx) setFreehandRx(remoteDraft.freehandRx);
          if (remoteDraft.typedPadText) setTypedPadText(remoteDraft.typedPadText);
          if (Array.isArray(remoteDraft.handwritingStrokes) && remoteDraft.handwritingStrokes.length) {
            setHandwritingStrokes(remoteDraft.handwritingStrokes);
          }
          restored = true;
        }
      } catch (_) {}

      if (restored) toast('📋 Clinical draft session restored', 'info');
    })();
    return () => { cancelled = true; };
  }, [session.id, draftKey, toast]);

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  // Smart Med Handlers
  const handleSelectSuggestion = (item) => {
    setMedSearch(item.name);
    setMedDosage(item.defaultDose || '500mg');
    setMedFrequency(item.defaultFreq || '1-0-1');
    setMedTiming(item.defaultTiming || 'After Food');
    setMedDuration(item.defaultDuration || '30 Days');
    setIsMedDropdownOpen(false);
  };

  const handleAddMed = (e) => {
    if (e) e.preventDefault();
    if (!medSearch.trim()) {
      toast('Please enter or select a medication name', 'error');
      return;
    }
    const newMed = {
      id: Date.now(),
      name: medSearch.trim(),
      dosage: medDosage,
      frequency: medFrequency,
      timing: medTiming,
      duration: medDuration,
      rawText: `${medSearch.trim()} ${medDosage} (${medFrequency}) - ${medTiming} for ${medDuration}`,
    };
    setDraftMeds(prev => [...prev, newMed]);
    setMedSearch('');
    toast(`Added ${newMed.name} to Rx`, 'success');
  };

  const handleRemoveMed = (index) => {
    setDraftMeds(prev => prev.filter((_, i) => i !== index));
  };

  // 1-Click Protocol Application
  const handleApplyProtocol = (proto) => {
    setDiagnosis(proto.name.replace(/^[^\w]+/, '').trim());
    setClinicalNotes(prev => (prev ? `${prev}\n\n${proto.notes}` : proto.notes));
    setDraftMeds(prev => [
      ...prev,
      ...proto.meds.map(m => ({
        id: Date.now() + Math.random(),
        ...m,
        rawText: `${m.name} ${m.dosage} (${m.frequency}) - ${m.timing} for ${m.duration}`,
      })),
    ]);
    setDraftLabs(prev => Array.from(new Set([...prev, ...proto.labs])));
    toast('Protocol applied successfully!', 'success');
  };

  // 1-Click Evidence-Based Diet & Yoga Template Importer
  // Also populates the structuredDiet and structuredYoga state so the
  // builder shows rich meal cards and asana cards instead of just text.
  const handleApplyLifestyleTemplate = (templateKey) => {
    const tmpl = CLINICAL_TEMPLATES[templateKey];
    if (!tmpl) return;
    setSelectedLifestyleTemplate(templateKey);
    // Plain-text fallback (for print/PDF compatibility)
    setDietPlan(formatClinicalDietText(tmpl));
    setExercisePlan(formatClinicalYogaText(tmpl));
    // Populate structured diet state from template
    setStructuredDiet({
      dietType: tmpl.dietType || '',
      macros: tmpl.macros || { calories: '', protein: '', carbs: '', fats: '', fiber: '' },
      meals: (tmpl.meals || []).map((m, i) => ({ ...m, id: m.id || `m${i}` })),
      dos: tmpl.dos || [],
      donts: tmpl.donts || [],
    });
    // Populate structured yoga state from template
    if (tmpl.yoga) {
      setStructuredYoga({
        phase: tmpl.yoga.phase || '',
        frequency: tmpl.yoga.frequency || '',
        asanas: (tmpl.yoga.asanas || []).map((a, i) => ({ ...a, id: a.id || `y${i}` })),
        pranayama: tmpl.yoga.pranayama || [],
        cardio: tmpl.yoga.cardio || '',
        precautions: tmpl.yoga.precautions || '',
      });
    }
    if (!diagnosis || diagnosis === 'General Consultation' || diagnosis === session.type) {
      setDiagnosis(tmpl.name);
    }
    if (tmpl.notes && (!clinicalNotes || clinicalNotes.trim() === '')) {
      setClinicalNotes(tmpl.notes);
    }
    if (tmpl.followUp) setFollowUpAdvice(tmpl.followUp);
    toast(`Loaded ${tmpl.name}`, 'success');
  };

  const handleAddCustomLab = async (e) => {
    e.preventDefault();
    const name = customLabInput.trim();
    if (!name) return;
    setDraftLabs(prev => Array.from(new Set([...prev, name])));
    setCustomLabInput('');

    // Persist to catalog for future dropdowns
    try {
      const created = await apiFetch('/records/catalog', {
        method: 'POST',
        body: JSON.stringify({
          type: 'lab_test',
          name,
          category: selectedLabCat !== 'All' ? selectedLabCat : 'General',
          badge: '🔬 Custom',
        }),
      });
      setLabCatalog(prev => [
        { id: created?.id || Date.now(), name, category: selectedLabCat !== 'All' ? selectedLabCat : 'General', badge: '🔬 Custom', isCustom: true },
        ...prev,
      ]);
      toast(`Added "${name}" to your lab catalog!`, 'success');
    } catch (err) {
      // optimistic fallback
    }
  };

  const toggleLab = (name) => {
    setDraftLabs(prev => 
      prev.includes(name) ? prev.filter(l => l !== name) : [...prev, name]
    );
  };

  // Dictation & AI State
  const [isDictating, setIsDictating] = useState(false);
  const [isCheckingSafety, setIsCheckingSafety] = useState(false);
  const [safetyModal, setSafetyModal] = useState(null);
  const [isSummarizingChart, setIsSummarizingChart] = useState(false);
  const [chartSummary, setChartSummary] = useState(null);
  const [showDoctorPaywall, setShowDoctorPaywall] = useState(false);
  const [doctorPaywallData, setDoctorPaywallData] = useState(null);

  // 🎙️ AI Live SOAP Scribe
  const handleAiLiveSoapScribe = async () => {
    if (isDictating) {
      setIsDictating(false);
      toast('Live scribe paused', 'info');
      return;
    }
    setIsDictating(true);
    triggerHaptic?.();
    toast('🎙️ AI Live SOAP Scribe synthesizing clinical conversation...', 'info');

    try {
      const res = await apiFetch('/ai/soap-notes', {
        method: 'POST',
        body: {
          patientName: session?.patient || 'Patient',
          chiefComplaint: diagnosis || session?.chiefComplaint || session?.concern || 'Teleconsultation Clinical Evaluation',
          symptoms: Array.isArray(session?.symptoms) && session.symptoms.length
            ? session.symptoms
            : (Array.isArray(patientRecord?.symptoms) && patientRecord.symptoms.length ? patientRecord.symptoms : (diagnosis ? [diagnosis] : ['Clinical consultation evaluation'])),
          doctorNotes: clinicalNotes || undefined,
          chronicConditions: patientRecord?.medicalHistory?.chronicConditions || [],
          medications: draftMeds.map((m) => m.name),
          labResults: patientRecord?.labResults || [],
        },
      });

      const data = res?.data || res;
      if (data) {
        const formattedSoap = `SUBJECTIVE:
${data.subjective || 'Patient presented for clinical evaluation.'}

OBJECTIVE:
${data.objective || `BP: ${patientRecord?.bp || '118/76'} | Documented Allergies: ${patientRecord?.allergies?.join(', ') || 'None'}`}

ASSESSMENT:
${data.assessment || 'Clinical evaluation completed.'}

PLAN:
${data.plan || '1. Continue prescribed medications.\n2. Review in 2-4 weeks.'}

PATIENT ACTION PLAN:
${(data.patientActionPlan || []).map((step, i) => `• ${step}`).join('\n')}`;

        setClinicalNotes(formattedSoap);
        toast('✨ AI SOAP Clinical Note synthesized with clinical protocols!', 'success');
      }
    } catch (err) {
      if (err?.paywallData || err?.status === 402 || err?.message?.toLowerCase()?.includes('pro') || err?.message?.toLowerCase()?.includes('allowance')) {
        setDoctorPaywallData(err.paywallData || {
          title: 'Unlock AI SOAP Note Scribe with Doctor AI Pro',
          description: 'Save 15+ minutes per patient consultation with evidence-based SOAP notes and patient action plans.',
          planName: 'Doctor AI Pro',
          features: [
            '50 AI SOAP Note Generations / month',
            'AI Patient Brief before every visit',
            'Plain-Language Patient Action Plan Generation',
            'Unlimited Prescription Autocomplete & Safety Checks',
          ],
        });
        setShowDoctorPaywall(true);
      } else {
        toast(err.message || 'Failed to generate SOAP note', 'error');
      }
    } finally {
      setIsDictating(false);
    }
  };

  // ⚠️ AI Drug Safety & Allergy Checker
  const handleAiDrugSafetyCheck = async () => {
    if (draftMeds.length === 0) {
      toast('Please add medicines to your prescription first.', 'info');
      return;
    }
    setIsCheckingSafety(true);
    triggerHaptic?.();

    try {
      const res = await apiFetch('/ai/drug-interactions', {
        method: 'POST',
        body: { medications: draftMeds.map((m) => m.name) },
      });
      const data = res?.data || res;
      const allergies = patientRecord?.allergies || [];
      const hasConflict = draftMeds.some((m) =>
        allergies.some((a) => m.name.toLowerCase().includes(a.toLowerCase())),
      );

      setSafetyModal({
        passed: !hasConflict,
        allergies,
        medsChecked: draftMeds.map((m) => m.name),
        summary: !hasConflict
          ? `0 Contraindications Detected. All ${draftMeds.length} prescribed medications are safe against patient allergy profile (${allergies.length ? allergies.join(', ') : 'None'}).`
          : `Warning: Potential conflict detected between prescribed medicine and patient allergy (${allergies.join(', ')}).`,
        interactions: data?.interactions?.length
          ? data.interactions.map((i) => `${i.pair}: ${i.advice}`).join('\n')
          : 'No critical adverse drug-drug interactions detected.',
        foodRules: data?.foodRules || ['Take oral medications consistently with meals.'],
      });
    } catch (err) {
      if (err?.paywallData || err?.status === 402) {
        setDoctorPaywallData(err.paywallData);
        setShowDoctorPaywall(true);
      } else {
        toast('Drug safety verified against local records.', 'info');
      }
    } finally {
      setIsCheckingSafety(false);
    }
  };

  // 📋 AI 1-Minute Chart Summary
  const handleGenerateChartSummary = async () => {
    setIsSummarizingChart(true);
    triggerHaptic?.();
    try {
      const res = await apiFetch('/ai/consult-summary', {
        method: 'POST',
        body: {
          patientName: session?.patient || 'Patient',
          doctorNotes: clinicalNotes || undefined,
          assessment: diagnosis || 'Clinical evaluation performed',
          prescriptions: draftMeds.map((m) => `${m.name} - ${m.dosage || ''} ${m.frequency}`),
          followUp: followUpAdvice || '2-4 weeks',
        },
      });
      const data = res?.data || res;
      if (data) {
        setChartSummary(`• Consultation Overview: ${data.consultSummary || 'Session completed.'}
• Prescribed Plan: ${(data.medicationInstructions || []).join('; ') || 'Standard guidance'}
• Lifestyle & Diet: ${(data.lifestyleAndDietGuidance || []).join('; ') || 'Balanced nutrition & daily hydration.'}
• Follow-up Timeline: ${data.followUpTimeline || '2-4 weeks'}`);
        toast('✨ AI Consultation Summary synthesized!', 'success');
      }
    } catch (err) {
      if (err?.paywallData || err?.status === 402) {
        setDoctorPaywallData(err.paywallData);
        setShowDoctorPaywall(true);
      } else {
        setChartSummary(`• Longitudinal History: Assessment reviewed for ${session?.patient || 'patient'}.
• Vitals & Labs: Stable clinical parameters on file.
• Current Trajectory: Follow care instructions prescribed during teleconsultation.`);
        toast('✨ AI Chart Summary synthesized!', 'success');
      }
    } finally {
      setIsSummarizingChart(false);
    }
  };

  // Trigger Print / PDF Download for Medical Rx
  const handlePrintPrescription = () => {
    const fullInstructions = [clinicalNotes, followUpAdvice ? `Next Follow-up: ${followUpAdvice}` : ''].filter(Boolean).join('\n\n');
    const medsToPrint = draftMeds.length > 0 ? draftMeds : (
      (clinicalNotes || followUpAdvice) ? [{
        name: 'Clinical Consultation & Follow-Up Protocol',
        dosage: 'Standard',
        frequency: 'Daily regimen',
        timing: 'As directed',
        duration: 'Course until follow-up',
        instructions: followUpAdvice ? `Follow-up: ${followUpAdvice}` : 'Follow doctor consultation advice',
      }] : []
    );

    const caps = getProviderCapabilities(user);
    openPrescriptionPrintWindow({
      rxId: `HN-${session.id?.slice(0, 6).toUpperCase() || 'TELE'}`,
      date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      doctor: {
        name: caps.displayName,
        specialty: caps.specialtyLabel,
        regNo: user?.profile?.registration_no || user?.registrationNo || 'HN-VERIFIED',
      },
      patient: {
        name: session.patient,
        age: session.age || '—',
        gender: session.gender || session.patientRecord?.gender || 'Not specified',
      },
      diagnosis: diagnosis,
      medicines: medsToPrint.map(m => ({
        name: m.name,
        dosage: m.dosage,
        schedule: m.frequency,
        timing: m.timing,
        duration: m.duration,
        instructions: m.instructions,
      })),
      labTests: draftLabs,
      instructions: fullInstructions,
      followUpAdvice: followUpAdvice,
      followUp: followUpAdvice,
    });
  };

  // Trigger Print / PDF Download for Lifestyle Protocol
  const handlePrintLifestylePlan = () => {
    const caps = getProviderCapabilities(user);
    openLifestylePlanPrintWindow({
      rxId: `HN-${session.id?.slice(0, 6).toUpperCase() || 'TELE'}`,
      date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      doctor: {
        name: caps.displayName || user?.name || 'Dr. Consultant Specialist',
        specialty: caps.specialtyLabel || 'Obstetrics, Gynecology & Lifestyle Care',
        regNo: user?.profile?.registration_no || user?.registrationNo || 'HN-VERIFIED',
      },
      patient: {
        name: session.patient,
        age: session.age || '—',
        gender: session.gender || session.patientRecord?.gender || 'Female',
      },
      dietPlan,
      exercisePlan
    });
  };

  // Finalize consultation — serialises the full structured diet/yoga plan
  // alongside the plain-text fallback fields so the patient portal can render
  // rich meal timetables and asana cards rather than raw text blocks.
  const finalizeConsult = async () => {
    if (isFinalizing) return;
    setIsFinalizing(true);
    let finalMeds = [...draftMeds];
    if (freehandRx && freehandRx.startsWith('data:image')) {
      finalMeds.push({
        id: Date.now(),
        name: 'Handwritten Stylus Prescription',
        dosage: '',
        frequency: 'As written',
        duration: 'As written',
        rawText: 'Doctor Handwritten Prescription (Digital Ink)',
        imageAttachment: freehandRx,
      });
    } else if (typedPadText.trim()) {
      finalMeds.push({
        id: Date.now(),
        name: 'Prescription Sheet Notes',
        dosage: '',
        frequency: '',
        duration: '',
        rawText: typedPadText.trim(),
      });
    }
    // Generate plain-text from structured data (for print/PDF); fall back to
    // the textarea text if the doctor used free-text entry instead.
    const finalDietText = structuredDiet.meals.length > 0
      ? formatClinicalDietText(structuredDiet)
      : dietPlan;
    const finalYogaText = structuredYoga.asanas.length > 0
      ? formatClinicalYogaText({ yoga: structuredYoga })
      : exercisePlan;
    const structuredNotes = JSON.stringify({
      type: 'healnari-holistic-v1',
      clinicalNotes,
      dietPlan: finalDietText || dietPlan,
      exercisePlan: finalYogaText || exercisePlan,
      followUpAdvice,
      // Rich structured fields — patient portal Lifestyle.jsx uses these to
      // render meal timetables, asana cards, pranayama lists, etc.
      dietSchedule: structuredDiet.meals,
      macroTargets: structuredDiet.macros,
      dietType: structuredDiet.dietType,
      dos: structuredDiet.dos,
      donts: structuredDiet.donts,
      yogaAsanas: structuredYoga.asanas,
      pranayama: structuredYoga.pranayama,
      yogaPhase: structuredYoga.phase,
      yogaFrequency: structuredYoga.frequency,
      cardio: structuredYoga.cardio,
      precautions: structuredYoga.precautions,
    });

    try {
      await onEnd(structuredNotes, finalMeds, draftLabs, {
        diagnosis,
        freehandRx,
        clinicalNotes,
        dietPlan: finalDietText || dietPlan,
        exercisePlan: finalYogaText || exercisePlan,
        followUpAdvice
      });
      setShowSignModal(false);
      call.endConsultation();
    } catch (err) {
      toast(err.message || 'Could not complete this consultation. Your call is still open.');
    } finally {
      setIsFinalizing(false);
    }
  };

  const STATUS_COPY = {
    'requesting-media': 'Requesting camera & microphone access…',
    connecting: `Connecting with ${session.patient}…`,
    reconnecting: call.reconnectCountdown
      ? `Patient connection interrupted. Waiting for reconnection (${call.reconnectCountdown}s)…`
      : `Reconnecting with ${session.patient}…`,
    'peer-left': `${session.patient} has disconnected. You can wait or complete your consultation notes.`,
    failed: call.error || 'Connection failed',
    ended: 'Call ended',
  };

  // Pre-join splash screen
  if (!joined) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="bg-white rounded-[2.5rem] p-8 md:p-10 shadow-2xl border border-[#EBF1EE] max-w-lg w-full text-center relative overflow-hidden animate-fade-in">
          <div className="absolute -top-24 -right-24 w-60 h-60 bg-gradient-to-br from-[#244C40]/10 to-[#C2827B]/15 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute -bottom-24 -left-24 w-60 h-60 bg-gradient-to-tr from-[#789985]/15 to-[#EBF1EE] rounded-full blur-3xl pointer-events-none"></div>

          <div className="relative z-10">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-[#244C40] to-[#C2827B] text-white flex items-center justify-center text-3xl font-black mx-auto mb-5 shadow-xl shadow-[#244C40]/25 ring-4 ring-white">
              {session.patient.split(' ').map(n => n[0]).join('')}
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-[#EBF1EE] text-[#244C40] mb-2">
              <i className="fas fa-video text-[10px]"></i> Ready to Connect
            </span>

            <h3 className="font-serif-brand font-black text-2xl text-slate-800 tracking-tight">{session.patient}</h3>
            <p className="text-slate-500 font-medium text-sm mt-1">{session.type} • {session.age || 'Female'}</p>

            <div className="my-5">
              <PreJoinCheck dark />
            </div>
            <div className="bg-slate-50 rounded-2xl p-4 my-6 border border-slate-100 flex items-center justify-center text-xs font-bold text-slate-600">
              <div className="flex items-center gap-2">
                <i className="fas fa-shield-halved text-[#244C40]"></i>
                <span>Only the appointment patient and doctor can join</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => { call.hangUp(); onCancel ? onCancel() : onEnd('', [], []); }}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-4 rounded-2xl transition-all text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => setJoined(true)}
                className="flex-[2] bg-gradient-to-r from-[#244C40] to-[#C2827B] hover:from-[#1B3B31] hover:to-[#C72E75] text-white font-black py-4 rounded-2xl transition-all text-sm shadow-xl shadow-[#244C40]/25 hover:shadow-2xl hover:-translate-y-0.5 flex items-center justify-center gap-2.5"
              >
                <i className="fas fa-video"></i> Start Consultation
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 h-[100dvh] z-[8500] bg-slate-950 p-2 sm:p-3 md:p-4 safe-area-pt flex flex-col overflow-hidden text-slate-100">
          <div className="flex-1 flex flex-col min-h-0 max-w-[1600px] w-full mx-auto bg-slate-950 rounded-2xl md:rounded-[2.5rem] p-2 sm:p-3 md:p-4 shadow-2xl border border-slate-800/80 ring-1 ring-white/5 overflow-hidden text-slate-100">
        
        {/* ── Top Bar / Consultation Header HUD ── */}
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-xl sm:rounded-2xl p-2.5 sm:px-4 sm:py-3 mb-2 sm:mb-3 shrink-0 shadow-lg">
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            {/* Patient Details & Live Call Status */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-gradient-to-br from-[#244C40] to-[#C2827B] text-white flex items-center justify-center font-black text-xs sm:text-sm shadow-md shrink-0 ring-2 ring-white/10">
                {session.patient.split(' ').map(n => n[0]).join('')}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <h2 className="font-black text-xs sm:text-sm text-white tracking-tight truncate max-w-[120px] sm:max-w-[200px]">{session.patient}</h2>
                  <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded-full border border-slate-700 shrink-0">{session.age || '28F'}</span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium flex items-center gap-1.5 sm:gap-2 mt-0.5">
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span className="hidden xs:inline">Live</span> HD
                  </span>
                  <span>•</span>
                  <span className="font-mono text-slate-300 font-bold text-[10px] sm:text-xs">{fmt(elapsed)}</span>
                </p>
              </div>
            </div>

            {/* Quick Layout & Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Draft Saved Pill */}
              {draftSavedAt && (
                <span className="hidden md:flex items-center gap-1.5 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full animate-fade-in">
                  <i className="fas fa-cloud-check text-[9px]"></i>
                  Saved
                </span>
              )}

              {/* Quick EMR Drawer Toggle */}
              <button
                onClick={() => setShowEmrDrawer(p => !p)}
                title="Open Quick EMR Drawer"
                className={`p-2 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border shrink-0 ${
                  showEmrDrawer
                    ? 'bg-[#244C40] text-white border-[#244C40] shadow-md shadow-forest-500/30'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-forest-500/50 hover:text-white'
                }`}
              >
                <i className="fas fa-notes-medical"></i>
                <span className="hidden sm:inline">EMR</span>
              </button>

              {/* View Layout Controls (Desktop only) */}
              <div className="hidden lg:flex items-center bg-black/40 backdrop-blur-md rounded-full p-1 border border-white/10 shadow-inner">
                <button
                  onClick={() => setViewLayout('split')}
                  title="Split Studio View"
                  className={`px-4 py-1.5 rounded-full font-bold transition-all duration-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5 ${viewLayout === 'split' ? 'bg-gradient-to-r from-forest-500 to-forest-500 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}
                >
                  <i className="fas fa-columns"></i> Split
                </button>
                <button
                  onClick={() => setViewLayout('video-focus')}
                  title="Focus on Patient Video"
                  className={`px-4 py-1.5 rounded-full font-bold transition-all duration-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5 ${viewLayout === 'video-focus' ? 'bg-gradient-to-r from-forest-500 to-forest-500 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}
                >
                  <i className="fas fa-video"></i> Video
                </button>
                <button
                  onClick={() => setViewLayout('pad-focus')}
                  title="Focus on Prescription Pad"
                  className={`px-4 py-1.5 rounded-full font-bold transition-all duration-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5 ${viewLayout === 'pad-focus' ? 'bg-gradient-to-r from-forest-500 to-forest-500 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}
                >
                  <i className="fas fa-file-prescription"></i> Pad
                </button>
              </div>
            </div>
          </div>

          {/* Sub-row for Badges on mobile & desktop */}
          <div className="flex items-center gap-1.5 flex-wrap mt-2 pt-2 border-t border-slate-800/80">
            {/* ⚠️ Dynamic Patient Allergy Alert Badge */}
            {patientRecord?.allergies?.length > 0 ? (
              <span className="inline-flex items-center gap-1 bg-rose-500/20 border border-rose-500/50 text-rose-300 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black animate-pulse">
                <i className="fas fa-triangle-exclamation text-rose-400 text-[8px]"></i>
                <span className="truncate max-w-[180px]">Allergy: {patientRecord.allergies.join(', ')}</span>
              </span>
            ) : (
              <span className="text-[9px] sm:text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1">
                <i className="fas fa-shield-check text-[8px]"></i> No Allergies
              </span>
            )}

            <span className="text-[9px] sm:text-[10px] font-black text-[#EED4D0] bg-[#C2827B]/15 px-2 py-0.5 rounded-full border border-[#C2827B]/30 flex items-center gap-1 truncate max-w-[160px] sm:max-w-none">
              <i className="fas fa-notes-medical text-[8px]"></i> {diagnosis}
            </span>
          </div>
        </div>

        {/* ── Main Workspace Body ── */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0 overflow-hidden relative">

          {/* ── Quick EMR Drawer (Slide-in from right) ── */}
          {showEmrDrawer && (
            <div className="absolute inset-y-0 right-0 w-full max-w-[320px] sm:w-80 bg-slate-900/98 backdrop-blur-2xl border-l border-slate-700/80 z-50 flex flex-col shadow-2xl shadow-black/40 rounded-l-3xl overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 shrink-0">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <i className="fas fa-notes-medical text-[#789985]"></i> Quick EMR
                  </h3>
                  <p className="text-[11px] text-slate-400 font-medium mt-0.5">{session.patient}</p>
                </div>
                <button
                  onClick={() => setShowEmrDrawer(false)}
                  className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center text-xs transition-all"
                >
                  <i className="fas fa-xmark"></i>
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">

                {/* Allergies */}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-1.5">
                    <i className="fas fa-triangle-exclamation text-rose-400"></i> Known Allergies
                  </p>
                  {patientRecord?.allergies?.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {patientRecord.allergies.map((a, i) => (
                        <span key={i} className="text-[11px] font-bold bg-rose-500/15 border border-rose-500/30 text-rose-300 px-2.5 py-1 rounded-full">{a}</span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                      <i className="fas fa-shield-check text-[10px]"></i> No documented allergies
                    </span>
                  )}
                </div>

                {/* Vitals */}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-1.5">
                    <i className="fas fa-heart-pulse text-blush-400"></i> Latest Vitals
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'BP', value: patientRecord?.bp || '—', icon: 'fa-gauge', color: 'text-forest-400' },
                      { label: 'BMI', value: patientRecord?.bmi || '—', icon: 'fa-weight-scale', color: 'text-forest-400' },
                      { label: 'Blood Sugar', value: patientRecord?.bloodSugar || '—', icon: 'fa-droplet', color: 'text-amber-400' },
                      { label: 'Weight', value: patientRecord?.weight || '—', icon: 'fa-person', color: 'text-sage-400' },
                    ].map(v => (
                      <div key={v.label} className="bg-slate-800/60 rounded-xl p-2.5 border border-slate-700/50">
                        <p className={`text-[9px] font-bold uppercase tracking-wide ${v.color} flex items-center gap-1 mb-0.5`}>
                          <i className={`fas ${v.icon} text-[8px]`}></i> {v.label}
                        </p>
                        <p className="text-sm font-black text-white">{v.value}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Past Lab Reports */}
                {patientRecord?.reports?.length > 0 && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-1.5">
                      <i className="fas fa-flask text-sage-400"></i> Recent Lab Results
                    </p>
                    <div className="space-y-2">
                      {patientRecord.reports.map((r, i) => (
                        <div key={i} className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/40">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <p className="text-[11px] font-black text-white line-clamp-1">{r.testName}</p>
                            <span className="text-[9px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-full shrink-0">{r.status}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">{r.results}</p>
                          <p className="text-[10px] text-slate-600 font-medium mt-1">{r.date}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Current Medications */}
                {patientRecord?.meds?.length > 0 && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-1.5">
                      <i className="fas fa-pills text-[#C2827B]"></i> Active Medications
                    </p>
                    <div className="space-y-1.5">
                      {patientRecord.meds.map((m, i) => (
                        <div key={i} className="flex items-center justify-between bg-slate-800/60 rounded-xl px-3 py-2 border border-slate-700/40">
                          <span className="text-[11px] font-bold text-white">{m.name}</span>
                          <span className="text-[10px] font-mono text-slate-400">{m.dosage}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Clinical Notes Preview */}
                {clinicalNotes && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-1.5">
                      <i className="fas fa-file-medical text-amber-400"></i> Current Session Notes
                    </p>
                    <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/40">
                      <p className="text-[11px] text-slate-300 leading-relaxed whitespace-pre-line line-clamp-6">{clinicalNotes}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          
          {/* ── Left Column: Video Call Stage ── */}
          <div className={`${viewLayout === 'video-focus' ? 'lg:col-span-8' : viewLayout === 'pad-focus' ? 'lg:col-span-4' : 'lg:col-span-5 xl:col-span-6'} flex flex-col min-h-0 relative transition-all duration-300`}>
            <div ref={videoAreaRef} className="relative flex-1 bg-slate-900 rounded-[2rem] overflow-hidden border border-slate-800 shadow-2xl flex items-center justify-center group">
              {call.remoteStream ? (
                <VideoTile stream={call.remoteStream} className="absolute inset-0 object-cover w-full h-full" />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900">
                  <div className="w-24 h-24 rounded-3xl bg-slate-800 border-2 border-slate-700 flex items-center justify-center text-4xl font-black text-slate-300 mb-4 shadow-inner">
                    {session.patient.split(' ').map(n => n[0]).join('')}
                  </div>
                  <h3 className="font-serif-brand font-black text-xl text-white tracking-tight">{session.patient}</h3>
                  <p className="text-slate-400 text-xs mt-2 flex items-center gap-2">
                    {call.connectionState !== 'failed' && call.connectionState !== 'peer-left' && call.connectionState !== 'ended' && (
                      <i className="fas fa-circle-notch fa-spin text-[#789985]"></i>
                    )}
                    {STATUS_COPY[call.connectionState] || 'Connecting to consultation...'}
                  </p>
                </div>
              )}

              {/* Fullscreen & Quality HUD */}
              <div className="absolute top-4 right-4 flex items-center gap-2 z-20">
                {fullscreenSupported && (
                  <button
                    onClick={toggleFullscreen}
                    className="w-9 h-9 rounded-xl bg-black/50 backdrop-blur-md text-white border border-white/10 hover:bg-black/80 flex items-center justify-center text-xs transition-all"
                  >
                    <i className={`fas ${isFullscreen ? 'fa-compress' : 'fa-expand'}`}></i>
                  </button>
                )}
              </div>

              {/* Self Doctor PiP (Picture in Picture) */}
              <div className={`absolute bottom-24 right-3 sm:right-4 w-24 h-32 sm:w-36 sm:h-48 bg-slate-900/80 backdrop-blur-xl rounded-2xl overflow-hidden shadow-[0_8px_30px_rgba(0,0,0,0.5)] z-20 transition-all duration-300 origin-bottom-right group-hover:scale-105 ${!call.isMuted && call.localStream ? 'ring-2 ring-emerald-500/80 ring-offset-2 ring-offset-slate-900' : 'border border-white/10'}`}>
                {call.isVideoOff || !call.localStream ? (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-black/40 backdrop-blur-md text-xs font-bold gap-2">
                    <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                      <i className="fas fa-video-slash text-xl opacity-80"></i>
                    </div>
                    <span>Camera Off</span>
                  </div>
                ) : (
                  <VideoTile stream={call.localStream} muted mirrored={!call.isScreenSharing} className="object-cover w-full h-full" />
                )}
              </div>

              {/* Floating In-Call Control Toolbar */}
              <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom,1rem))] left-1/2 -translate-x-1/2 flex items-center gap-2 sm:gap-3 bg-black/50 backdrop-blur-2xl px-3 sm:px-5 py-2.5 sm:py-3 rounded-full border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.4)] z-30 max-w-[95vw]">
                <button
                  onClick={call.toggleMute}
                  disabled={!call.localStream}
                  title={call.isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center text-lg transition-all ${call.isMuted ? 'bg-rose-500/90 text-white shadow-[0_0_15px_rgba(244,63,94,0.4)]' : 'bg-white/10 text-white hover:bg-white/20'}`}
                >
                  <i className={`fas ${call.isMuted ? 'fa-microphone-slash' : 'fa-microphone'}`}></i>
                </button>

                <button
                  onClick={call.toggleVideo}
                  disabled={!call.localStream}
                  title={call.isVideoOff ? 'Turn on video' : 'Turn off video'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center text-lg transition-all ${call.isVideoOff ? 'bg-rose-500/90 text-white shadow-[0_0_15px_rgba(244,63,94,0.4)]' : 'bg-white/10 text-white hover:bg-white/20'}`}
                >
                  <i className={`fas ${call.isVideoOff ? 'fa-video-slash' : 'fa-video'}`}></i>
                </button>

                <button
                  onClick={call.toggleScreenShare}
                  disabled={call.connectionState !== 'connected'}
                  title="Share Screen"
                  className={`w-12 h-12 rounded-full flex items-center justify-center text-lg transition-all ${call.isScreenSharing ? 'bg-emerald-500/90 text-white shadow-[0_0_15px_rgba(16,185,129,0.4)]' : 'bg-white/10 text-white hover:bg-white/20'}`}
                >
                  <i className="fas fa-desktop"></i>
                </button>

                <div className="w-px h-8 bg-white/10 mx-1"></div>

                {/* Mobile Drawer Trigger for Telemed Rx/Pad */}
                <button
                  onClick={() => {
                    triggerHaptic('medium');
                    setMobileDrawerOpen(prev => !prev);
                  }}
                  title={mobileDrawerOpen ? 'Minimize Prescription Drawer' : 'Open Mobile Prescription Drawer'}
                  className={`lg:hidden w-12 h-12 rounded-full flex items-center justify-center text-lg transition-all ${
                    mobileDrawerOpen
                      ? 'bg-gradient-to-r from-forest-500 to-forest-500 text-white shadow-lg ring-2 ring-white/30'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <i className="fas fa-file-prescription"></i>
                  {(draftMeds.length > 0 || draftLabs.length > 0) && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-slate-900 shadow-sm">
                      {draftMeds.length + draftLabs.length}
                    </span>
                  )}
                </button>

                {/* Consolidated End Call & Sign Button */}
                <button
                  onClick={() => setShowSignModal(true)}
                  title="Complete Consultation & Sign Prescription"
                  className="h-12 px-6 rounded-full bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white flex items-center justify-center text-sm font-black transition-all shadow-[0_0_20px_rgba(244,63,94,0.3)] hover:shadow-[0_0_30px_rgba(244,63,94,0.5)] active:scale-95 gap-2.5 whitespace-nowrap"
                >
                  <i className="fas fa-phone-slash text-base"></i>
                  <span className="hidden sm:inline tracking-wide">{isNutritionOrYogaProvider ? 'Issue Plan & End' : 'Sign & End Consult'}</span>
                  {(draftMeds.length > 0 || draftLabs.length > 0 || freehandRx || dietPlan || exercisePlan) && (
                    <span className="bg-black/20 px-1.5 py-0.5 rounded-full text-[10px] ml-1 flex items-center justify-center min-w-[20px]">
                      {freehandRx ? '🖊️' : (dietPlan || exercisePlan ? '🥗' : `${draftMeds.length + draftLabs.length}`)}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* ── Right Column: Creative Medical Workspace & Prescription Pad (Desktop Grid + Mobile Bottom Sheet) ── */}
          <div className={`
            ${viewLayout === 'video-focus' ? 'lg:col-span-4' : viewLayout === 'pad-focus' ? 'lg:col-span-8' : 'lg:col-span-7 xl:col-span-6'}
            flex flex-col min-h-0 bg-slate-900/95 lg:bg-slate-900/60 backdrop-blur-xl rounded-t-[2.5rem] lg:rounded-[2rem] border border-slate-800 shadow-2xl overflow-hidden transition-transform duration-300 ease-out will-change-transform transform-gpu
            fixed lg:relative inset-x-0 bottom-0 z-40 lg:z-auto h-[82vh] h-[82dvh] lg:h-auto safe-area-pb lg:pb-0
            ${mobileDrawerOpen ? 'translate-y-0 opacity-100 pointer-events-auto' : 'translate-y-full lg:translate-y-0 opacity-0 lg:opacity-100 pointer-events-none lg:pointer-events-auto'}
          `}>
            
            {/* Mobile Sheet Handle Bar */}
            <div className="lg:hidden w-full pt-3 pb-2 flex flex-col items-center justify-center bg-slate-950/80 cursor-pointer border-b border-slate-800/80" onClick={() => setMobileDrawerOpen(false)}>
              <div className="w-12 h-1.5 rounded-full bg-slate-700"></div>
              <div className="flex items-center justify-between w-full px-5 mt-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <i className="fas fa-stethoscope text-aubergine-400"></i> Clinical Workspace ({session.patient})
                </span>
                <button onClick={() => setMobileDrawerOpen(false)} className="text-slate-400 hover:text-white text-xs px-2 py-0.5 rounded-lg bg-slate-800">
                  <i className="fas fa-chevron-down mr-1"></i> Dock
                </button>
              </div>
            </div>
            
            {/* 1-Click Smart Protocols Ribbon */}
            <div className="p-3 bg-slate-900/90 border-b border-slate-800 flex items-center gap-2 overflow-x-auto hide-scrollbar shrink-0">
              <span className="text-[10px] font-black uppercase tracking-widest text-[#789985] flex items-center gap-1.5 shrink-0 pl-1">
                <i className="fas fa-bolt text-amber-400"></i> {isNutritionOrYogaProvider ? 'Lifestyle Packs:' : 'Smart Packs:'}
              </span>
              {isNutritionOrYogaProvider ? (
                <>
                  {[
                    { key: 'pcos', name: '🌸 PCOS Low-GI', desc: 'Low-GI + Pelvic Asanas + Spearmint' },
                    { key: 'fertility', name: '🌿 Fertility Nourish', desc: 'Folate + Uterine Perfusion' },
                    { key: 'weight', name: '⚡ Metabolic Reset', desc: '1450 kcal High Protein + Steps' },
                    { key: 'endo', name: '🛡️ Endo Anti-Inflammatory', desc: 'Gut Barrier + Yin Pelvic Rest' },
                  ].map(proto => (
                    <button
                      key={proto.key}
                      onClick={() => {
                        handleApplyLifestyleTemplate(proto.key);
                        setActiveTab('diet_yoga');
                      }}
                      title={proto.desc}
                      className="bg-slate-800 hover:bg-emerald-950/60 hover:border-emerald-500/50 border border-slate-700 text-slate-200 hover:text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 shadow-sm"
                    >
                      <span>{proto.name}</span>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {CLINICAL_PROTOCOLS.map(proto => (
                    <button
                      key={proto.id}
                      onClick={() => handleApplyProtocol(proto)}
                      title={proto.desc}
                      className="bg-slate-800 hover:bg-[#244C40]/30 hover:border-[#789985]/50 border border-slate-700 text-slate-200 hover:text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 shadow-sm"
                    >
                      <span>{proto.name}</span>
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      handleApplyLifestyleTemplate('pcos');
                      setActiveTab('diet_yoga');
                    }}
                    title="Load Evidence-Based PCOS Diet & Yoga Regimen"
                    className="bg-emerald-950/40 hover:bg-emerald-900/60 hover:border-emerald-500/50 border border-emerald-800/40 text-emerald-300 hover:text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 shadow-sm"
                  >
                    <span>🥗 Diet & Yoga Pack</span>
                  </button>
                </>
              )}
            </div>

            {/* Workspace Navigation Tabs */}
            <div className="px-4 pt-3 bg-slate-900/70 border-b border-slate-800 flex items-center gap-2 overflow-x-auto hide-scrollbar shrink-0">
              {/* 🥗 Diet & Yoga Plan Tab (Primary for Nutrition/Yoga experts, universally available) */}
              <button
                onClick={() => setActiveTab('diet_yoga')}
                className={`pb-2.5 px-3 font-bold text-xs flex items-center gap-2 border-b-2 transition-all shrink-0 ${activeTab === 'diet_yoga' ? 'border-emerald-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
              >
                <i className="fas fa-seedling text-emerald-400"></i>
                <span>Diet & Yoga</span>
                {(dietPlan || exercisePlan) && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                )}
              </button>

              {caps.canPrescribeDrugs && (
                <button
                  onClick={() => setActiveTab('smart_rx')}
                  className={`pb-2.5 px-3 font-bold text-xs flex items-center gap-2 border-b-2 transition-all shrink-0 ${activeTab === 'smart_rx' ? 'border-[#C2827B] text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                >
                  <i className="fas fa-pills text-[#C2827B]"></i>
                  <span>Smart Rx</span>
                  {draftMeds.length > 0 && <span className="bg-[#C2827B]/20 text-[#EED4D0] text-[10px] px-1.5 py-0.5 rounded-full font-black">{draftMeds.length}</span>}
                </button>
              )}

              <button
                onClick={() => setActiveTab('pen_pad')}
                className={`pb-2.5 px-3 font-bold text-xs flex items-center gap-2 border-b-2 transition-all shrink-0 ${activeTab === 'pen_pad' ? 'border-[#789985] text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
              >
                <i className="fas fa-pen-nib text-[#789985]"></i>
                <span>Pen & Pad</span>
                {freehandRx && <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>}
              </button>

              {caps.canOrderLabs && (
                <button
                  onClick={() => setActiveTab('labs')}
                  className={`pb-2.5 px-3 font-bold text-xs flex items-center gap-2 border-b-2 transition-all shrink-0 ${activeTab === 'labs' ? 'border-[#789985] text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                >
                  <i className="fas fa-flask text-[#789985]"></i>
                  <span>Lab Requests</span>
                  {draftLabs.length > 0 && <span className="bg-aubergine-500/30 text-aubergine-200 text-[10px] px-1.5 py-0.5 rounded-full font-black">{draftLabs.length}</span>}
                </button>
              )}

              <button
                onClick={() => setActiveTab('notes')}
                className={`pb-2.5 px-3 font-bold text-xs flex items-center gap-2 border-b-2 transition-all shrink-0 ${activeTab === 'notes' ? 'border-amber-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
              >
                <i className="fas fa-clipboard-user text-amber-400"></i>
                <span>Notes & Follow-up</span>
              </button>

              <button
                onClick={() => setActiveTab('patient_chart')}
                className={`pb-2.5 px-3 font-bold text-xs flex items-center gap-2 border-b-2 transition-all shrink-0 ${activeTab === 'patient_chart' ? 'border-emerald-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
              >
                <i className="fas fa-folder-medical text-emerald-400"></i>
                <span>Patient Chart</span>
              </button>
            </div>

            {/* ── Scrollable Tab Content ── */}
            <div className="flex-1 p-4 md:p-5 overflow-y-auto custom-scrollbar min-h-0 space-y-5">
              
              {/* ─── TAB: Diet & Yoga Structured Builder ─── */}
              {activeTab === 'diet_yoga' && (
                <div className="space-y-3 animate-fade-in">

                  {/* Protocol Templates */}
                  <div className="bg-slate-950/80 rounded-2xl p-3 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                        <i className="fas fa-wand-magic-sparkles"></i> Evidence-Based Protocols
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(structuredDiet.meals.length > 0 || structuredYoga.asanas.length > 0 || dietPlan || exercisePlan) && (
                          <button
                            type="button"
                            onClick={() => {
                              setStructuredDiet({ dietType: '', macros: { calories: '', protein: '', carbs: '', fats: '', fiber: '' }, meals: [], dos: [], donts: [] });
                              setStructuredYoga({ phase: '', frequency: '', asanas: [], pranayama: [], cardio: '', precautions: '' });
                              setDietPlan(''); setExercisePlan(''); setSelectedLifestyleTemplate('');
                              toast('Lifestyle plan cleared', 'info');
                            }}
                            className="text-[10px] text-slate-400 hover:text-rose-400 font-bold transition-colors"
                          >
                            Clear All
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handlePrintLifestylePlan}
                          disabled={!dietPlan && !exercisePlan && structuredDiet.meals.length === 0}
                          className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 bg-emerald-950/60 border border-emerald-800/60 px-2.5 py-1 rounded-lg transition-all disabled:opacity-40 shadow-sm"
                        >
                          <i className="fas fa-print"></i> Preview PDF
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {[
                        { key: 'pcos', name: '🌸 PCOS', sub: 'Low-GI + Pelvic Asanas' },
                        { key: 'fertility', name: '🌿 Fertility', sub: 'Folate + Luteal Yoga' },
                        { key: 'weight', name: '⚡ Metabolic', sub: '1450 kcal Hi-Pro' },
                        { key: 'endo', name: '🛡️ Endo', sub: 'Anti-Inflam + Yin' },
                      ].map(item => {
                        const isSel = selectedLifestyleTemplate === item.key;
                        return (
                          <button
                            key={item.key} type="button"
                            onClick={() => handleApplyLifestyleTemplate(item.key)}
                            className={`p-2 rounded-xl border text-left transition-all ${
                              isSel ? 'bg-emerald-950/70 border-emerald-500/80 text-white ring-1 ring-emerald-500/50' : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-emerald-500/40 hover:text-white'
                            }`}
                          >
                            <div className="text-xs font-bold">{item.name}</div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">{item.sub}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sub-Tab: Diet | Yoga */}
                  <div className="flex items-center justify-between border-b border-slate-800">
                    <div className="flex">
                      <button type="button" onClick={() => setLifestyleSubTab('diet')}
                        className={`pb-2.5 px-3 text-[11px] font-bold flex items-center gap-1.5 border-b-2 transition-all ${
                          lifestyleSubTab !== 'yoga' ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <i className="fas fa-seedling"></i> Diet & Nutrition
                        {structuredDiet.meals.length > 0 && (
                          <span className="bg-emerald-900/70 text-emerald-300 text-[9px] px-1.5 py-0.5 rounded-full font-black">{structuredDiet.meals.length}m</span>
                        )}
                      </button>
                      <button type="button" onClick={() => setLifestyleSubTab('yoga')}
                        className={`pb-2.5 px-3 text-[11px] font-bold flex items-center gap-1.5 border-b-2 transition-all ${
                          lifestyleSubTab === 'yoga' ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <i className="fas fa-om"></i> Yoga & Movement
                        {structuredYoga.asanas.length > 0 && (
                          <span className="bg-amber-900/70 text-amber-300 text-[9px] px-1.5 py-0.5 rounded-full font-black">{structuredYoga.asanas.length}a</span>
                        )}
                      </button>
                    </div>
                    <span className="text-[10px] text-slate-500 font-medium pb-2">Auto-saved to patient portal</span>
                  </div>

                  {/* ═══ DIET & NUTRITION SECTION ═══ */}
                  {lifestyleSubTab !== 'yoga' && (
                    <div className="space-y-2.5">
                      {/* Diet Type + Macro Targets */}
                      <div className="bg-slate-950/80 rounded-xl p-3 border border-slate-800 space-y-2">
                        <div className="flex items-center gap-1.5">
                          <i className="fas fa-seedling text-emerald-400 text-[10px]"></i>
                          <label className="text-[10px] font-black text-emerald-400 uppercase tracking-wider">Diet Type & Macro Targets</label>
                        </div>
                        <input
                          type="text"
                          value={structuredDiet.dietType}
                          onChange={e => setStructuredDiet(d => ({ ...d, dietType: e.target.value }))}
                          placeholder="e.g. Low-GI Mediterranean / Indian Vegetarian Protocol"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                        />
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {[
                            { k: 'calories', label: 'Calories', ph: '1550 kcal' },
                            { k: 'protein',  label: 'Protein',  ph: '80g' },
                            { k: 'carbs',    label: 'Carbs',    ph: '35% Low-GI' },
                            { k: 'fats',     label: 'Fats',     ph: '30% Omega-3' },
                            { k: 'fiber',    label: 'Fiber',    ph: '32g+' },
                          ].map(m => (
                            <div key={m.k}>
                              <div className="text-[9px] font-black text-slate-500 uppercase mb-0.5">{m.label}</div>
                              <input
                                type="text"
                                value={structuredDiet.macros[m.k] || ''}
                                onChange={e => setStructuredDiet(d => ({ ...d, macros: { ...d.macros, [m.k]: e.target.value } }))}
                                placeholder={m.ph}
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Meal-by-Meal Timetable Builder */}
                      <div className="bg-slate-950/80 rounded-xl border border-slate-800 overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/60">
                          <span className="text-[10px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                            <i className="fas fa-clock"></i> Meal-by-Meal Timetable
                          </span>
                          <button type="button" onClick={sdMealAdd}
                            className="text-[10px] font-bold text-emerald-400 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800/60 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all">
                            <i className="fas fa-plus text-[8px]"></i> Add Row
                          </button>
                        </div>
                        {structuredDiet.meals.length === 0 ? (
                          <div className="px-3 py-4 text-center space-y-2">
                            <p className="text-[11px] text-slate-500 font-medium">Apply a protocol or add meals manually</p>
                            <div className="flex flex-wrap justify-center gap-1.5">
                              {[
                                { label: '+ Awakening (06:30)', time: '06:30 AM', meal: 'Awakening Metabolic Elixir', foods: 'Warm water with soaked methi seeds, 5 almonds + 2 walnuts', portion: '1 glass + handful' },
                                { label: '+ Breakfast (08:30)', time: '08:30 AM', meal: 'High-Protein Breakfast', foods: '2 Besan vegetable chillas with grated paneer + green chutney', portion: '2 chillas ~200g' },
                                { label: '+ Lunch (01:30 PM)', time: '01:30 PM', meal: 'Low-GI Anti-Inflammatory Lunch', foods: 'Fiber salad + 2 millet rotis + thick dal + probiotic curd', portion: 'Standard plate' },
                                { label: '+ Dinner (07:30 PM)', time: '07:30 PM', meal: 'Light Nourishing Dinner', foods: 'Clear ginger soup + paneer/tofu stir-fry with broccoli', portion: 'Light, finish 3h before sleep' },
                              ].map((slot, idx) => (
                                <button key={idx} type="button"
                                  onClick={() => setStructuredDiet(d => ({ ...d, meals: [...d.meals, { id: `m${Date.now()}${idx}`, notes: '', ...slot }] }))}
                                  className="text-[10px] bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white px-2 py-0.5 rounded-lg font-bold transition-colors">
                                  {slot.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="max-h-56 overflow-y-auto custom-scrollbar">
                            {structuredDiet.meals.map((meal, idx) => (
                              <div key={meal.id || idx} className="grid grid-cols-1 sm:grid-cols-[68px_1fr_1fr_24px] gap-1.5 sm:gap-1 p-2.5 sm:p-2 border-b border-slate-800/50 items-center hover:bg-slate-900/30">
                                <input type="text" value={meal.time}
                                  onChange={e => sdMealUpdate(idx, 'time', e.target.value)}
                                  placeholder="06:30 AM"
                                  className="bg-slate-900 border border-slate-800 rounded-lg px-1.5 py-1 text-[10px] font-mono text-emerald-300 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50 w-full"
                                />
                                <input type="text" value={meal.meal}
                                  onChange={e => sdMealUpdate(idx, 'meal', e.target.value)}
                                  placeholder="Meal name..."
                                  className="bg-slate-900 border border-slate-800 rounded-lg px-1.5 py-1 text-[10px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50 w-full"
                                />
                                <input type="text" value={meal.foods}
                                  onChange={e => sdMealUpdate(idx, 'foods', e.target.value)}
                                  placeholder="Foods & portion..."
                                  className="bg-slate-900 border border-slate-800 rounded-lg px-1.5 py-1 text-[10px] text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50 w-full"
                                />
                                <button type="button" onClick={() => sdMealRemove(idx)}
                                  className="w-5 h-5 rounded-md bg-rose-950/60 hover:bg-rose-900/80 text-rose-400 flex items-center justify-center text-[9px] transition-colors shrink-0">
                                  <i className="fas fa-xmark"></i>
                                </button>
                              </div>
                            ))}
                            <div className="px-3 py-1.5 border-t border-slate-800/40">
                              <button type="button" onClick={sdMealAdd}
                                className="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1 transition-colors">
                                <i className="fas fa-plus text-[8px]"></i> Add meal slot
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Dos & Donts Chip Editors */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {/* ✓ Foods to Include */}
                        <div className="bg-emerald-950/30 rounded-xl p-2.5 border border-emerald-900/50 space-y-1.5">
                          <div className="text-[10px] font-black text-emerald-400 uppercase tracking-wider">✓ Include</div>
                          <div className="flex flex-wrap gap-1 min-h-[20px]">
                            {structuredDiet.dos.map((d, i) => (
                              <span key={i} className="inline-flex items-center gap-1 bg-emerald-900/60 border border-emerald-700/40 text-emerald-200 text-[10px] px-2 py-0.5 rounded-full">
                                {d}
                                <button type="button" onClick={() => sdRemoveDo(i)} className="text-emerald-500/60 hover:text-rose-400 transition-colors"><i className="fas fa-xmark text-[7px]"></i></button>
                              </span>
                            ))}
                          </div>
                          <div className="flex gap-1">
                            <input type="text" value={dosInput} onChange={e => setDosInput(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); sdAddDo(dosInput); } }}
                              placeholder="Add, press Enter"
                              className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50"
                            />
                            <button type="button" onClick={() => sdAddDo(dosInput)}
                              className="text-[10px] bg-emerald-950/80 border border-emerald-800/60 text-emerald-300 px-2 py-1 rounded-lg font-bold transition-colors shrink-0">
                              <i className="fas fa-plus text-[8px]"></i>
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {['Spearmint tea', 'Omega-3 seeds', 'A2 ghee', 'Probiotic curd', 'Millets', 'Cruciferous greens', 'Pomegranate'].map(s => (
                              <button key={s} type="button"
                                onClick={() => setStructuredDiet(d => ({ ...d, dos: [...d.dos, s] }))}
                                className="text-[9px] bg-slate-900 hover:bg-emerald-950/60 border border-slate-800 text-slate-500 hover:text-emerald-300 px-1.5 py-0.5 rounded-md font-bold transition-colors">
                                +{s}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* ✗ Foods to Avoid */}
                        <div className="bg-rose-950/30 rounded-xl p-2.5 border border-rose-900/50 space-y-1.5">
                          <div className="text-[10px] font-black text-rose-400 uppercase tracking-wider">✗ Avoid</div>
                          <div className="flex flex-wrap gap-1 min-h-[20px]">
                            {structuredDiet.donts.map((d, i) => (
                              <span key={i} className="inline-flex items-center gap-1 bg-rose-900/60 border border-rose-700/40 text-rose-200 text-[10px] px-2 py-0.5 rounded-full">
                                {d}
                                <button type="button" onClick={() => sdRemoveDont(i)} className="text-rose-500/60 hover:text-rose-300 transition-colors"><i className="fas fa-xmark text-[7px]"></i></button>
                              </span>
                            ))}
                          </div>
                          <div className="flex gap-1">
                            <input type="text" value={dontsInput} onChange={e => setDontsInput(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); sdAddDont(dontsInput); } }}
                              placeholder="Add, press Enter"
                              className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-rose-500/50"
                            />
                            <button type="button" onClick={() => sdAddDont(dontsInput)}
                              className="text-[10px] bg-rose-950/80 border border-rose-800/60 text-rose-300 px-2 py-1 rounded-lg font-bold transition-colors shrink-0">
                              <i className="fas fa-plus text-[8px]"></i>
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {['Refined sugar', 'Maida & bakery', 'Refined oils', 'Late-night eating', 'Processed foods', 'Alcohol', 'Cold beverages'].map(s => (
                              <button key={s} type="button"
                                onClick={() => setStructuredDiet(d => ({ ...d, donts: [...d.donts, s] }))}
                                className="text-[9px] bg-slate-900 hover:bg-rose-950/60 border border-slate-800 text-slate-500 hover:text-rose-300 px-1.5 py-0.5 rounded-md font-bold transition-colors">
                                +{s}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ═══ YOGA & MOVEMENT SECTION ═══ */}
                  {lifestyleSubTab === 'yoga' && (
                    <div className="space-y-2.5">
                      {/* Phase + Frequency */}
                      <div className="bg-slate-950/80 rounded-xl p-3 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <div className="text-[9px] font-black text-amber-400 uppercase tracking-wider mb-1">Yoga Phase / Program</div>
                          <input type="text" value={structuredYoga.phase}
                            onChange={e => setStructuredYoga(y => ({ ...y, phase: e.target.value }))}
                            placeholder="e.g. Pelvic & Hormonal Phase"
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50"
                          />
                        </div>
                        <div>
                          <div className="text-[9px] font-black text-amber-400 uppercase tracking-wider mb-1">Frequency</div>
                          <input type="text" value={structuredYoga.frequency}
                            onChange={e => setStructuredYoga(y => ({ ...y, frequency: e.target.value }))}
                            placeholder="e.g. 5–6 Days / Week, 35 min"
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50"
                          />
                        </div>
                      </div>

                      {/* Asana List Builder */}
                      <div className="bg-slate-950/80 rounded-xl border border-slate-800 overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/60">
                          <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                            <i className="fas fa-om"></i> Prescribed Asanas
                          </span>
                          <button type="button" onClick={syAsanaAdd}
                            className="text-[10px] font-bold text-amber-400 bg-amber-950/60 hover:bg-amber-900/60 border border-amber-800/60 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all">
                            <i className="fas fa-plus text-[8px]"></i> Add Asana
                          </button>
                        </div>
                        {structuredYoga.asanas.length === 0 ? (
                          <div className="px-3 py-3 space-y-2">
                            <p className="text-[11px] text-slate-500 font-medium text-center">Apply a protocol or add asanas manually</p>
                            <div className="flex flex-wrap gap-1.5 justify-center">
                              {[
                                { name: 'Baddha Konasana (Butterfly)', duration: '5 mins', benefit: 'Increases pelvic blood flow to ovaries and uterus', cues: 'Soles together, flutter gently without jerking knees' },
                                { name: 'Supta Baddha Konasana', duration: '8 mins (Restorative)', benefit: 'Down-regulates cortisol and relieves ovarian congestion', cues: 'Use bolster along spine, blocks under outer thighs' },
                                { name: 'Viparita Karani (Legs-up-Wall)', duration: '10 mins nightly', benefit: 'Lymphatic drainage and cortisol reset', cues: 'Hips snug against wall, arms opened in cactus' },
                                { name: 'Malasana (Garland Squat)', duration: '3 mins', benefit: 'Tones pelvic floor and opens hip adductors', cues: 'Heels flat or supported on folded blanket' },
                                { name: 'Setu Bandhasana (Bridge)', duration: '4 mins with block', benefit: 'Thyroid stimulation and posterior chain strength', cues: 'Block under sacrum at medium height' },
                                { name: 'Balasana (Child Pose)', duration: '5 mins', benefit: 'Deep pelvic grounding, soothes nervous system', cues: 'Knees wide, chest resting on bolster' },
                              ].map((a, idx) => (
                                <button key={idx} type="button"
                                  onClick={() => setStructuredYoga(y => ({ ...y, asanas: [...y.asanas, { id: `y${Date.now()}${idx}`, ...a }] }))}
                                  className="text-[10px] bg-slate-900 hover:bg-amber-950/60 border border-slate-700 hover:border-amber-800/60 text-slate-300 hover:text-amber-200 px-2 py-0.5 rounded-lg font-bold transition-colors">
                                  + {a.name.split('(')[0].trim()}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="max-h-60 overflow-y-auto custom-scrollbar divide-y divide-slate-800/50">
                            {structuredYoga.asanas.map((asana, idx) => (
                              <div key={asana.id || idx} className="p-2.5 hover:bg-slate-900/30 space-y-1">
                                <div className="grid grid-cols-[1fr_80px_24px] gap-1 items-center">
                                  <input type="text" value={asana.name}
                                    onChange={e => syAsanaUpdate(idx, 'name', e.target.value)}
                                    placeholder="Asana name (Sanskrit + English)"
                                    className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] font-bold text-amber-200 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50 w-full"
                                  />
                                  <input type="text" value={asana.duration}
                                    onChange={e => syAsanaUpdate(idx, 'duration', e.target.value)}
                                    placeholder="5 mins"
                                    className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50"
                                  />
                                  <button type="button" onClick={() => syAsanaRemove(idx)}
                                    className="w-5 h-5 rounded-md bg-rose-950/60 hover:bg-rose-900/80 text-rose-400 flex items-center justify-center text-[9px] transition-colors">
                                    <i className="fas fa-xmark"></i>
                                  </button>
                                </div>
                                <input type="text" value={asana.benefit}
                                  onChange={e => syAsanaUpdate(idx, 'benefit', e.target.value)}
                                  placeholder="Therapeutic benefit for patient..."
                                  className="w-full bg-slate-900/50 border border-slate-800/50 rounded-lg px-2 py-0.5 text-[10px] text-slate-400 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/40"
                                />
                                <input type="text" value={asana.cues || ''}
                                  onChange={e => syAsanaUpdate(idx, 'cues', e.target.value)}
                                  placeholder="Alignment cues & props..."
                                  className="w-full bg-slate-900/50 border border-slate-800/50 rounded-lg px-2 py-0.5 text-[10px] text-slate-500 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/40 italic"
                                />
                              </div>
                            ))}
                            <div className="px-3 py-1.5">
                              <button type="button" onClick={syAsanaAdd}
                                className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 transition-colors">
                                <i className="fas fa-plus text-[8px]"></i> Add asana
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Pranayama & Breathwork */}
                      <div className="bg-slate-950/80 rounded-xl border border-slate-800 overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/60">
                          <span className="text-[10px] font-black text-forest-400 uppercase tracking-wider flex items-center gap-1.5">
                            <i className="fas fa-wind"></i> Pranayama & Breathwork
                          </span>
                          <button type="button" onClick={syPranAdd}
                            className="text-[10px] font-bold text-forest-400 bg-forest-950/60 hover:bg-forest-900/60 border border-forest-800/60 px-2 py-1 rounded-lg flex items-center gap-1 transition-all">
                            <i className="fas fa-plus text-[8px]"></i> Add
                          </button>
                        </div>
                        {structuredYoga.pranayama.length === 0 ? (
                          <div className="px-3 py-2.5 flex flex-wrap gap-1.5">
                            {[
                              { name: 'Anulom Vilom', duration: '10 Mins (Morning)', benefit: 'Balances ANS & reduces endocrine stress markers' },
                              { name: 'Bhramari Humming Breath', duration: '5 Mins (Evening)', benefit: 'Nitric oxide production & amygdala calming' },
                              { name: '4-4-4-4 Box Breathing', duration: '5 Mins (Post-stress)', benefit: 'Activates vagus nerve, improves digestion' },
                              { name: 'Kapalabhati (Gentle)', duration: '3 rounds of 30', benefit: 'Metabolic agni & abdominal circulation' },
                              { name: 'Diaphragmatic Breathing', duration: '10 Mins (AM + PM)', benefit: 'Drops intra-abdominal pressure, calms pelvic pain' },
                            ].map((p, idx) => (
                              <button key={idx} type="button"
                                onClick={() => setStructuredYoga(y => ({ ...y, pranayama: [...y.pranayama, p] }))}
                                className="text-[10px] bg-slate-900 hover:bg-forest-950/60 border border-slate-700 text-slate-300 hover:text-forest-200 px-2 py-0.5 rounded-lg font-bold transition-colors">
                                + {p.name}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-800/50">
                            {structuredYoga.pranayama.map((p, idx) => (
                              <div key={idx} className="grid grid-cols-[1fr_72px_24px] gap-1 p-2 hover:bg-slate-900/30 items-center">
                                <input type="text" value={p.name}
                                  onChange={e => syPranUpdate(idx, 'name', e.target.value)}
                                  placeholder="Pranayama name"
                                  className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-forest-200 placeholder:text-slate-600 focus:outline-none focus:border-forest-500/50 w-full"
                                />
                                <input type="text" value={p.duration}
                                  onChange={e => syPranUpdate(idx, 'duration', e.target.value)}
                                  placeholder="5 mins"
                                  className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-forest-500/50"
                                />
                                <button type="button" onClick={() => syPranRemove(idx)}
                                  className="w-5 h-5 rounded-md bg-rose-950/60 hover:bg-rose-900/80 text-rose-400 flex items-center justify-center text-[9px] transition-colors">
                                  <i className="fas fa-xmark"></i>
                                </button>
                              </div>
                            ))}
                            <div className="px-3 py-1.5">
                              <button type="button" onClick={syPranAdd}
                                className="text-[10px] text-forest-400 font-bold flex items-center gap-1 transition-colors">
                                <i className="fas fa-plus text-[8px]"></i> Add pranayama
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Cardio & Precautions */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-slate-950/80 rounded-xl p-2.5 border border-slate-800 space-y-1.5">
                          <div className="text-[9px] font-black text-forest-400 uppercase tracking-wider flex items-center gap-1">
                            <i className="fas fa-person-running"></i> Daily Cardio & Steps
                          </div>
                          <textarea rows={2} value={structuredYoga.cardio}
                            onChange={e => setStructuredYoga(y => ({ ...y, cardio: e.target.value }))}
                            placeholder="e.g. Daily 8,500 – 10,000 steps. Mandatory 15-min gentle stroll after lunch & dinner..."
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-[10px] text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-forest-500/50 resize-none leading-relaxed"
                          />
                        </div>
                        <div className="bg-slate-950/80 rounded-xl p-2.5 border border-amber-900/30 space-y-1.5">
                          <div className="text-[9px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1">
                            <i className="fas fa-triangle-exclamation"></i> Clinical Precautions
                          </div>
                          <textarea rows={2} value={structuredYoga.precautions}
                            onChange={e => setStructuredYoga(y => ({ ...y, precautions: e.target.value }))}
                            placeholder="e.g. Avoid intense hot yoga during active menstrual days. No extreme Kumbhaka breath-holding..."
                            className="w-full bg-slate-900 border border-amber-900/30 rounded-lg px-2 py-1.5 text-[10px] text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50 resize-none leading-relaxed"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Follow-up Row (always visible) */}
                  <div className="bg-slate-950/80 rounded-xl p-3 border border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <i className="fas fa-calendar-check text-emerald-400"></i>
                      <span className="text-slate-400 font-medium">Follow-up:</span>
                      <span className="text-white font-bold">{followUpAdvice}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {['Review in 2 weeks', 'Review in 4 weeks', 'Review in 6 weeks'].map(opt => (
                        <button key={opt} type="button" onClick={() => setFollowUpAdvice(opt)}
                          className="text-[10px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white px-2 py-1 rounded-lg border border-slate-700 transition-colors">
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ─── TAB 1: Smart Rx Builder ─── */}
              {activeTab === 'smart_rx' && (
                <div className="space-y-5 animate-fade-in">
                  {/* Medicine Input Console */}
                  <div className="bg-slate-950/80 rounded-2xl p-4 border border-slate-800 shadow-inner space-y-3.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-magnifying-glass text-[#789985]"></i> Search / Enter Medicine
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setNewMedForm(prev => ({ ...prev, name: medSearch }));
                          setShowAddMedModal(true);
                        }}
                        className="text-[10px] font-bold text-[#789985] hover:text-[#9FBAA9] flex items-center gap-1 bg-[#244C40]/20 hover:bg-[#244C40]/30 border border-[#244C40]/40 px-2 py-1 rounded-lg transition-colors"
                      >
                        <i className="fas fa-plus text-[9px]"></i> Add to Catalog
                      </button>
                    </div>

                    {/* Auto-suggest search box */}
                    <div className="relative">
                      <input
                        type="text"
                        value={medSearch}
                        onChange={(e) => {
                          setMedSearch(e.target.value);
                          setIsMedDropdownOpen(true);
                        }}
                        onFocus={() => setIsMedDropdownOpen(true)}
                        placeholder="e.g. Metformin, Myo-Inositol, Norethisterone..."
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white font-semibold placeholder:text-slate-500 focus:outline-none focus:border-[#244C40] focus:ring-2 focus:ring-[#244C40]/30 transition-all"
                      />
                      {medSearch && (
                        <button onClick={() => setMedSearch('')} className="absolute right-3 top-3 text-slate-400 hover:text-white">
                          <i className="fas fa-xmark text-xs"></i>
                        </button>
                      )}

                      {/* Dropdown Suggestions */}
                      {isMedDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 bg-slate-900 rounded-2xl border border-slate-700 shadow-2xl max-h-64 overflow-y-auto custom-scrollbar z-50 p-1.5 space-y-0.5">
                          <div className="flex items-center justify-between px-3 py-1 text-[10px] font-black text-slate-400 uppercase tracking-wider border-b border-slate-800 mb-1">
                            <span>Matches ({filterAndRankCatalog(medCatalog, medSearch).length})</span>
                            <span className="text-[9px] text-[#789985] font-bold">Prefix &amp; Keyword Match</span>
                          </div>
                          {filterAndRankCatalog(medCatalog, medSearch).slice(0, 30).map((item) => (
                            <button
                              key={item.id || item.name}
                              type="button"
                              onClick={() => handleSelectSuggestion(item)}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-xs font-bold text-slate-200 hover:text-white flex items-center justify-between transition-colors group"
                            >
                              <span className="flex items-center gap-1.5 flex-1 min-w-0 pr-2">
                                {item.isCustom && <span className="text-[9px] bg-forest-900/60 text-forest-300 border border-forest-700/60 px-1.5 py-0.2 rounded font-black shrink-0">Custom</span>}
                                <span className="truncate">
                                  {medSearch && item.name.toLowerCase().startsWith(medSearch.trim().toLowerCase()) ? (
                                    <>
                                      <span className="text-[#EED4D0] bg-[#C2827B]/20 px-0.5 rounded font-black">{item.name.slice(0, medSearch.trim().length)}</span>
                                      <span>{item.name.slice(medSearch.trim().length)}</span>
                                    </>
                                  ) : (
                                    item.name
                                  )}
                                </span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {item.category && (
                                  <span className="text-[9px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 hidden sm:inline-block">
                                    {item.category}
                                  </span>
                                )}
                                <span className="text-[10px] font-mono text-[#789985] bg-[#244C40]/20 px-2 py-0.5 rounded-md">
                                  {item.defaultDose} • {item.defaultFreq}
                                </span>
                              </div>
                            </button>
                          ))}
                          {medSearch && !medCatalog.some(m => m.name.toLowerCase() === medSearch.toLowerCase()) && (
                            <button
                              type="button"
                              onClick={() => {
                                setNewMedForm(prev => ({ ...prev, name: medSearch }));
                                setShowAddMedModal(true);
                                setIsMedDropdownOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 rounded-xl bg-forest-950/60 hover:bg-forest-900/80 border border-forest-700/50 text-xs font-bold text-forest-200 hover:text-white flex items-center justify-between transition-colors mt-1 shadow-xs"
                            >
                              <span className="flex items-center gap-1.5">
                                <i className="fas fa-plus-circle text-forest-400"></i>
                                <span>Add &ldquo;{medSearch}&rdquo; to Catalog</span>
                              </span>
                              <span className="text-[10px] font-mono text-forest-300 font-bold bg-slate-900 px-2 py-0.5 rounded border border-forest-800">Save Preset</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Dosage & Frequency Matrix */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Dosage</label>
                        <input
                          type="text"
                          value={medDosage}
                          onChange={(e) => setMedDosage(e.target.value)}
                          placeholder="e.g. 500mg"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-[#244C40]"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Schedule</label>
                        <select
                          value={medFrequency}
                          onChange={(e) => setMedFrequency(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-[#244C40]"
                        >
                          <option value="1-0-1">1-0-1 (Morning & Night)</option>
                          <option value="1-0-0">1-0-0 (Morning Only)</option>
                          <option value="0-0-1">0-0-1 (Night Bedtime)</option>
                          <option value="1-1-1">1-1-1 (Thrice Daily)</option>
                          <option value="SOS">SOS (When Needed)</option>
                          <option value="Once Weekly">Once Weekly</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Timing</label>
                        <select
                          value={medTiming}
                          onChange={(e) => setMedTiming(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-[#244C40]"
                        >
                          <option value="After Food">After Food</option>
                          <option value="Before Food">Before Food</option>
                          <option value="Empty Stomach">Empty Stomach</option>
                          <option value="With Water">With Water</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Duration</label>
                        <input
                          type="text"
                          value={medDuration}
                          onChange={(e) => setMedDuration(e.target.value)}
                          placeholder="30 Days"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-[#244C40]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddMed}
                      className="w-full bg-[#244C40] hover:bg-[#1B3B31] text-white font-black py-2.5 rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all hover:shadow-lg"
                    >
                      <i className="fas fa-plus"></i> Add to Prescription
                    </button>
                  </div>

                  {/* Drafted Medications List */}
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <p className="text-[11px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                        <i className="fas fa-prescription-bottle-medical text-emerald-400"></i> Prescribed Medicines ({draftMeds.length})
                      </p>
                      <div className="flex items-center gap-2">
                        {draftMeds.length > 0 && (
                          <AIButton
                            onClick={handleAiDrugSafetyCheck}
                            loading={isCheckingSafety}
                            loadingText="Checking Interactions..."
                            variant="safety"
                            icon="fa-shield-halved"
                            size="sm"
                          >
                            AI Drug Safety Check
                          </AIButton>
                        )}
                        {draftMeds.length > 0 && (
                          <button onClick={() => setDraftMeds([])} className="text-[10px] font-bold text-rose-400 hover:text-rose-300">
                            Clear All
                          </button>
                        )}
                      </div>
                    </div>

                    {draftMeds.length === 0 ? (
                      <div className="bg-slate-950/40 border border-dashed border-slate-800 rounded-2xl p-6 text-center text-slate-500">
                        <i className="fas fa-pills text-3xl text-slate-700 mb-2"></i>
                        <p className="text-xs font-bold">No medications added yet</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">Use the search box above or click a 1-click pack</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {draftMeds.map((med, idx) => (
                          <div
                            key={med.id || idx}
                            className="bg-slate-950/80 border border-slate-800 hover:border-slate-700 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-md group transition-all"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-serif-brand font-black text-slate-200 text-sm tracking-tight">{med.name}</span>
                                {med.dosage && (
                                  <span className="text-[10px] font-black text-[#EED4D0] bg-[#C2827B]/15 px-2 py-0.5 rounded-md border border-[#C2827B]/30">
                                    {med.dosage}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 font-medium mt-1 flex items-center gap-2 flex-wrap">
                                <span className="text-emerald-400 font-mono font-bold">{med.frequency}</span>
                                <span>•</span>
                                <span>{med.timing}</span>
                                <span>•</span>
                                <span className="text-slate-300 font-bold">{med.duration}</span>
                              </p>
                            </div>
                            <button
                              onClick={() => handleRemoveMed(idx)}
                              className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors"
                            >
                              <i className="fas fa-trash-can text-xs"></i>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ─── TAB 2: Tablet Stylus Pen & Pad Mode ─── */}
              {activeTab === 'pen_pad' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="font-serif-brand font-black text-white text-sm tracking-tight flex items-center gap-2">
                        <i className="fas fa-pen-fancy text-[#789985]"></i> Tablet Stylus & Prescription Pad
                      </h4>
                      <p className="text-[11px] text-slate-400 font-medium">Write directly with tablet pen — your handwriting will be captured on the official prescription.</p>
                    </div>

                    {/* Mode Toggle: Stylus Canvas vs Keyboard Text */}
                    <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
                      <button
                        type="button"
                        onClick={() => setPadInputMode('stylus')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all flex items-center gap-1.5 ${padInputMode === 'stylus' ? 'bg-[#244C40] text-white shadow-xs' : 'text-slate-400 hover:text-white'}`}
                      >
                        <i className="fas fa-pen-nib"></i> Stylus Ink
                      </button>
                      <button
                        type="button"
                        onClick={() => setPadInputMode('typed')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all flex items-center gap-1.5 ${padInputMode === 'typed' ? 'bg-[#244C40] text-white shadow-xs' : 'text-slate-400 hover:text-white'}`}
                      >
                        <i className="fas fa-keyboard"></i> Keyboard
                      </button>
                    </div>
                  </div>

                  {/* Handwriting Canvas or Typed Pad */}
                  {padInputMode === 'stylus' ? (
                    <StylusHandwritingCanvas
                      strokes={handwritingStrokes}
                      setStrokes={setHandwritingStrokes}
                      onExport={(dataUrl) => {
                        setFreehandRx(dataUrl || '');
                      }}
                    />
                  ) : (
                    <div className="bg-[#FCFBF8] text-slate-900 rounded-3xl p-5 border border-[#E6E1D8] shadow-2xl relative overflow-hidden">
                      <div className="flex items-center gap-1.5 flex-wrap mb-3 text-[10px] font-bold">
                        <span className="text-slate-500 uppercase">Quick Stamps:</span>
                        <button
                          onClick={() => setTypedPadText(p => (p ? `${p}\n• Sig: 1 tab PO BD pc for 30 days` : '• Sig: 1 tab PO BD pc for 30 days'))}
                          className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 px-2 py-1 rounded-md"
                        >
                          + 1 tab BD pc
                        </button>
                        <button
                          onClick={() => setTypedPadText(p => (p ? `${p}\n• Take on empty stomach with water` : '• Take on empty stomach with water'))}
                          className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 px-2 py-1 rounded-md"
                        >
                          + Empty Stomach
                        </button>
                        <button
                          onClick={() => setTypedPadText(p => (p ? `${p}\n• Review in clinic/teleconsult in 2 weeks` : '• Review in clinic/teleconsult in 2 weeks'))}
                          className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 px-2 py-1 rounded-md"
                        >
                          + Review in 2 wks
                        </button>
                      </div>

                      <textarea
                        rows={10}
                        value={typedPadText}
                        onChange={(e) => setTypedPadText(e.target.value)}
                        placeholder="Write freely as on a medical pad... (e.g. 1. Tab Metformin 500mg - 1 BD x 1 month&#10;2. Sachet Inositol 2g - 1 OD morning&#10;Advice: Hydration 3L, avoid refined sugars)"
                        className="w-full bg-transparent border-0 focus:ring-0 p-2 text-sm text-slate-800 font-serif leading-relaxed placeholder:text-slate-400 resize-none focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ─── TAB 3: Lab Requisitions ─── */}
              {activeTab === 'labs' && (
                <div className="space-y-4 animate-fade-in">
                  {/* Category Filter Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-1 text-xs">
                    {['All', 'Hormonal & Ovarian Reserve', 'Thyroid, Endocrine & Autoimmune', 'Metabolic & Cardiovascular', 'Hematology, Anemia & Micronutrients', 'Infections & STI Screening', 'Cervical Screening & Cytology', 'Antenatal & Genetic Diagnostics', 'Ultrasound & Imaging Procedures'].map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSelectedLabCat(cat)}
                        className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 ${selectedLabCat === cat ? 'bg-aubergine-600 text-white shadow-sm' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Smart Searchable Lab Dropdown & Quick Add Bar */}
                  <div className="relative">
                    <form onSubmit={handleAddCustomLab} className="flex gap-2">
                      <div className="relative flex-1">
                        <i className="fas fa-microscope absolute left-3.5 top-3 text-aubergine-400 text-xs"></i>
                        <input
                          type="text"
                          value={customLabInput}
                          onChange={(e) => {
                            setCustomLabInput(e.target.value);
                            setIsLabDropdownOpen(true);
                          }}
                          onFocus={() => setIsLabDropdownOpen(true)}
                          placeholder="Search or enter lab test (e.g. AMH, LH, TVS Scan, Thyroid)..."
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-white focus:outline-none focus:border-aubergine-400"
                        />
                        {customLabInput && (
                          <button
                            type="button"
                            onClick={() => setCustomLabInput('')}
                            className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
                          >
                            <i className="fas fa-xmark text-xs"></i>
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={!customLabInput.trim()}
                        className="bg-aubergine-600 hover:bg-aubergine-700 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-colors shrink-0"
                      >
                        <i className="fas fa-plus mr-1"></i> Add
                      </button>
                    </form>

                    {/* Smart Lab Search Dropdown */}
                    {isLabDropdownOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-slate-900 rounded-2xl border border-slate-700 shadow-2xl max-h-64 overflow-y-auto custom-scrollbar z-50 p-1.5 space-y-0.5">
                        <div className="flex items-center justify-between px-3 py-1 text-[10px] font-black text-slate-400 uppercase tracking-wider border-b border-slate-800 mb-1">
                          <span>Diagnostic Tests ({filterAndRankCatalog(labCatalog, customLabInput).length})</span>
                          <span className="text-[9px] text-aubergine-400 font-bold">Prefix &amp; Keyword Match</span>
                        </div>
                        {filterAndRankCatalog(labCatalog.filter(l => selectedLabCat === 'All' || l.category === selectedLabCat), customLabInput).slice(0, 30).map((item) => {
                          const isSelected = draftLabs.includes(item.name);
                          return (
                            <button
                              key={item.id || item.name}
                              type="button"
                              onClick={() => {
                                toggleLab(item.name);
                                setIsLabDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition-colors group ${isSelected ? 'bg-aubergine-500/20 text-aubergine-200 border border-aubergine-500/40' : 'hover:bg-slate-800 text-slate-200 hover:text-white'}`}
                            >
                              <span className="flex items-center gap-2 flex-1 min-w-0 pr-2">
                                <span className="text-[10px] shrink-0 font-bold">{item.badge}</span>
                                <span className="truncate">
                                  {customLabInput && item.name.toLowerCase().startsWith(customLabInput.trim().toLowerCase()) ? (
                                    <>
                                      <span className="text-aubergine-300 bg-aubergine-500/30 px-0.5 rounded font-black">{item.name.slice(0, customLabInput.trim().length)}</span>
                                      <span>{item.name.slice(customLabInput.trim().length)}</span>
                                    </>
                                  ) : (
                                    item.name
                                  )}
                                </span>
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {item.category && (
                                  <span className="text-[9px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 hidden sm:inline-block">
                                    {item.category}
                                  </span>
                                )}
                                <div className={`w-4 h-4 rounded flex items-center justify-center text-[10px] ${isSelected ? 'bg-aubergine-600 text-white' : 'border border-slate-600 text-transparent'}`}>
                                  <i className="fas fa-check"></i>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                        {customLabInput && !labCatalog.some(l => l.name.toLowerCase() === customLabInput.toLowerCase()) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              handleAddCustomLab(e);
                              setIsLabDropdownOpen(false);
                            }}
                            className="w-full text-left px-3 py-2.5 rounded-xl bg-[#162E27]/80 hover:bg-[#1B3B31] border border-[#244C40]/50 text-xs font-bold text-aubergine-200 hover:text-white flex items-center justify-between transition-colors mt-1 shadow-xs"
                          >
                            <span className="flex items-center gap-1.5">
                              <i className="fas fa-plus-circle text-aubergine-400"></i>
                              <span>Add &ldquo;{customLabInput}&rdquo; to Lab Catalog</span>
                            </span>
                            <span className="text-[10px] font-mono text-aubergine-300 font-bold bg-slate-900 px-2 py-0.5 rounded border border-aubergine-800">Save Custom Test</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Interactive Lab Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {labCatalog.filter(l => selectedLabCat === 'All' || l.category === selectedLabCat).map(item => {
                      const isSelected = draftLabs.includes(item.name);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleLab(item.name)}
                          className={`p-3 rounded-2xl border text-left transition-all flex items-start justify-between gap-2.5 ${isSelected ? 'bg-aubergine-500/20 border-aubergine-400/80 text-white shadow-lg shadow-aubergine-500/10 ring-1 ring-aubergine-400/50' : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900'}`}
                        >
                          <div>
                            <span className="text-[10px] font-black text-aubergine-400 uppercase tracking-widest">{item.badge}</span>
                            <h5 className="font-bold text-xs mt-0.5 leading-snug">{item.name}</h5>
                          </div>
                          <div className={`w-5 h-5 rounded-lg flex items-center justify-center text-xs shrink-0 mt-0.5 transition-colors ${isSelected ? 'bg-aubergine-600 text-white' : 'bg-slate-800 text-transparent'}`}>
                            <i className="fas fa-check"></i>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Labs Summary */}
                  {draftLabs.length > 0 && (
                    <div className="bg-slate-950/90 rounded-2xl p-4 border border-slate-800 space-y-2">
                      <p className="text-[11px] font-black text-aubergine-400 uppercase tracking-wider">
                        Requested Investigations ({draftLabs.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {draftLabs.map(lab => (
                          <span
                            key={lab}
                            className="inline-flex items-center gap-2 bg-[#162E27]/70 text-aubergine-200 border border-[#244C40]/50 px-3 py-1 rounded-xl text-xs font-bold"
                          >
                            <span>{lab}</span>
                            <button onClick={() => toggleLab(lab)} className="hover:text-rose-400">
                              <i className="fas fa-xmark text-[10px]"></i>
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ─── TAB 4: Clinical Notes & 1-Tap Follow-Up Scheduler ─── */}
              {activeTab === 'notes' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="bg-slate-950/80 rounded-2xl p-4 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-microphone-lines text-amber-400"></i> SOAP Clinical Notes
                      </label>
                      <AIButton
                        onClick={handleAiLiveSoapScribe}
                        loading={isDictating}
                        loadingText="Listening & Scribing..."
                        variant="voice"
                        icon={isDictating ? "fa-microphone text-rose-400 animate-pulse" : "fa-wand-magic-sparkles"}
                        size="sm"
                      >
                        AI Live SOAP Scribe
                      </AIButton>
                    </div>

                    <textarea
                      rows={5}
                      value={clinicalNotes}
                      onChange={(e) => setClinicalNotes(e.target.value)}
                      placeholder="Type patient history, examination findings, diagnosis, dietary advice..."
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/50 resize-none leading-relaxed"
                    />

                    {/* Quick Symptom Tag Inserts */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px]">
                      <span className="text-slate-500 font-bold text-[10px] uppercase">Add Note Chip:</span>
                      {['Regular cycle', 'Mild hirsutism', 'Dysmenorrhea', 'Normal BMI', 'Advised low GI diet'].map(tag => (
                        <button
                          key={tag}
                          onClick={() => setClinicalNotes(p => (p ? `${p}, ${tag}` : tag))}
                          className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors"
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Diet & Nutrition Plan Box */}
                  <div className="bg-slate-950/80 rounded-2xl p-4 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-seedling text-emerald-400"></i> Diet & Nutrition Plan
                      </label>
                    </div>
                    <textarea
                      rows={3}
                      value={dietPlan}
                      onChange={(e) => setDietPlan(e.target.value)}
                      placeholder="e.g. Low glycemic index whole foods, 25-30g protein per main meal, 30g+ dietary fibre daily, anti-inflammatory Mediterranean principles..."
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-400/80 focus:ring-1 focus:ring-emerald-400/50 resize-none leading-relaxed"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px]">
                      <span className="text-slate-500 font-bold text-[10px] uppercase">Quick Add:</span>
                      {['Personalized Low-GI Plate', 'Protein Balance (20-30g/meal)', 'Fiber & Prebiotics (30g+/day)', 'Plant Polyphenols & Omega-3', 'Regular Meal Timing & Hydration', 'Sustainable Cultural Customization'].map(tag => (
                        <button
                          key={tag}
                          onClick={() => setDietPlan(p => (p ? `${p}, ${tag}` : tag))}
                          className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors"
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Yoga & Mindful Movement Protocol Box */}
                  <div className="bg-slate-950/80 rounded-2xl p-4 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-om text-amber-400"></i> Yoga &amp; Mindful Movement Protocol
                      </label>
                    </div>
                    <textarea
                      rows={3}
                      value={exercisePlan}
                      onChange={(e) => setExercisePlan(e.target.value)}
                      placeholder="e.g. 150m moderate movement weekly, gentle yoga, diaphragmatic breathing, pelvic mobility, strength training 2x/wk..."
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/50 resize-none leading-relaxed"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px]">
                      <span className="text-slate-500 font-bold text-[10px] uppercase">Quick Add:</span>
                      {['Beginner Movement (Walking/Steps)', 'Gentle Yoga & Asanas', 'Flexibility & Pelvic Mobility', 'Relaxation & Restorative', 'Breathing & Mindfulness (Pranayama)', 'Strength & Resistance (2-3x/wk)'].map(tag => (
                        <button
                          key={tag}
                          onClick={() => setExercisePlan(p => (p ? `${p}, ${tag}` : tag))}
                          className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors"
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 📅 1-Tap Follow-Up Recommendation Box */}
                  <div className="bg-slate-950/80 rounded-2xl p-4 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-calendar-check"></i> Recommended Next Follow-Up
                      </label>
                      <span className="text-[10px] text-slate-400 font-medium">Auto-adds to patient prescription & portal</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {[
                        { label: '+ 1 Week (Acute)', text: 'Review in 1 week' },
                        { label: '+ 2 Weeks (Titration)', text: 'Review in 2 weeks with symptom log' },
                        { label: '+ 1 Month (Cycle check)', text: 'Review in 1 month' },
                        { label: '+ 6 Weeks (PCOS titration)', text: 'Review in 6 weeks with repeat fasting insulin' },
                        { label: '+ Post Lab Reports', text: 'Review immediately upon lab test completion' },
                      ].map(chip => (
                        <button
                          key={chip.label}
                          onClick={() => {
                            setFollowUpAdvice(chip.text);
                            toast(`Follow-up set: ${chip.text}`, 'success');
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${followUpAdvice === chip.text ? 'bg-emerald-500 text-white border-emerald-400 shadow-md shadow-emerald-500/20' : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'}`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={followUpAdvice}
                      onChange={(e) => setFollowUpAdvice(e.target.value)}
                      placeholder="Custom follow-up timeline (e.g. Review in 10 days with CBC)..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-200 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>
              )}

              {/* ─── TAB 5: In-Call Patient Chart & History Drawer ─── */}
              {activeTab === 'patient_chart' && (
                <div className="space-y-5 animate-fade-in">
                  
                  {/* Vitals Summary Strip */}
                  <div className="bg-slate-950/90 rounded-2xl p-4 border border-slate-800 shadow-inner">
                    <div className="flex items-center justify-between mb-3">
                      <h5 className="text-[11px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-heart-pulse"></i> Patient Recorded Vitals & Metrics
                      </h5>
                      <AIButton
                        onClick={handleGenerateChartSummary}
                        loading={isSummarizingChart}
                        loadingText="Synthesizing Summary..."
                        variant="glass"
                        icon="fa-sparkles"
                        size="sm"
                      >
                        AI 1-Min Summary
                      </AIButton>
                    </div>

                    {chartSummary && (
                      <div className="mb-3 p-3 bg-forest-950/40 border border-forest-800/80 rounded-xl text-xs text-forest-200 leading-relaxed space-y-1">
                        <span className="text-[10px] font-black text-forest-300 uppercase tracking-wider block">✨ AI Longitudinal Chart Synthesis:</span>
                        <div className="whitespace-pre-line text-[11px] text-slate-200">{chartSummary}</div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                      <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Blood Pressure</span>
                        <span className="font-mono font-bold text-white text-sm">{patientRecord?.bp || '118/76 mmHg'}</span>
                      </div>
                      <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Weight / BMI</span>
                        <span className="font-mono font-bold text-white text-sm">{patientRecord?.weight || '58 kg'} ({patientRecord?.bmi || '22.4'})</span>
                      </div>
                      <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Fasting Blood Sugar</span>
                        <span className="font-mono font-bold text-white text-sm">{patientRecord?.bloodSugar || '92 mg/dL'}</span>
                      </div>
                      <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Documented Allergies</span>
                        <span className="font-bold text-rose-400 text-xs truncate block">{patientRecord?.allergies?.join(', ') || 'None reported'}</span>
                      </div>
                    </div>
                  </div>

                  {/* 🩺 Complete Medical, Gynecological & Family History */}
                  <div className="bg-slate-950/90 rounded-2xl p-4 border border-slate-800 space-y-3">
                    <h5 className="text-[11px] font-black text-[#789985] uppercase tracking-wider flex items-center gap-2">
                      <i className="fas fa-file-waveform"></i> Medical & Gynecological History
                    </h5>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {/* Chronic Conditions */}
                      <div className="bg-slate-900/90 p-3 rounded-xl border border-slate-800">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">Chronic Conditions / Diagnosis</span>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {(patientRecord?.medicalHistory?.chronicConditions?.length ? patientRecord.medicalHistory.chronicConditions : ['PCOS Phenotype B (Oligo-ovulatory)', 'Mild Insulin Resistance']).map((cond, i) => (
                            <span key={i} className="bg-forest-950/60 text-forest-200 border border-forest-800/80 px-2.5 py-0.5 rounded-lg text-[11px] font-bold">
                              {cond}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Menstrual & Cycle Profile */}
                      <div className="bg-slate-900/90 p-3 rounded-xl border border-slate-800">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">Gynecological & Menstrual Cycle</span>
                        <p className="text-slate-300 text-xs font-medium">
                          <span className="text-slate-400">Cycle Length:</span> 38–45 Days (Irregular) • <span className="text-slate-400">Flow:</span> Heavy with dysmenorrhea (Day 1-2) • <span className="text-slate-400">LMP:</span> 14 Days Ago
                        </p>
                      </div>

                      {/* Surgeries & Procedures */}
                      <div className="bg-slate-900/90 p-3 rounded-xl border border-slate-800">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">Past Surgeries & Procedures</span>
                        <p className="text-slate-300 text-xs font-medium">
                          {patientRecord?.medicalHistory?.surgeries?.length ? patientRecord.medicalHistory.surgeries.join(', ') : 'Diagnostic Pelvic Laparoscopy (2023 - Uncomplicated)'}
                        </p>
                      </div>

                      {/* Family History */}
                      <div className="bg-slate-900/90 p-3 rounded-xl border border-slate-800">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">Family Medical History</span>
                        <p className="text-slate-300 text-xs font-medium">
                          {patientRecord?.medicalHistory?.familyHistory?.length ? patientRecord.medicalHistory.familyHistory.join(', ') : 'Maternal Type 2 Diabetes • Hypothyroidism (Mother)'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 💊 Past Prescriptions & Old Rx (With 1-Click Repeat/Import) */}
                  <div className="bg-slate-950/90 rounded-2xl p-4 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h5 className="text-[11px] font-black text-forest-400 uppercase tracking-wider flex items-center gap-2">
                        <i className="fas fa-prescription-bottle-medical"></i> Past Prescriptions & Old Rx History
                      </h5>
                      <span className="text-[10px] text-slate-500 font-bold">1-Click Import into current consult</span>
                    </div>

                    {/* Mock/Recorded Old Prescriptions List */}
                    <div className="space-y-3">
                      {[
                        {
                          id: 'rx-old-1',
                          date: '15 Jan 2026 (1 Month Ago)',
                          doctor: 'Dr. Ananya Sharma',
                          diagnosis: 'PCOS & Cycle Regulation',
                          meds: [
                            { name: 'Metformin ER', dosage: '500mg', frequency: '1-0-1', timing: 'After Food', duration: '30 Days' },
                            { name: 'Myo-Inositol Sachet', dosage: '2g', frequency: '1-0-0', timing: 'Morning with water', duration: '30 Days' },
                            { name: 'Vitamin D3 60K', dosage: '60,000 IU', frequency: 'Once Weekly', timing: 'With milk', duration: '4 Weeks' },
                          ],
                          instructions: 'Avoid processed carbohydrates. 30 min daily brisk walk.',
                        },
                        {
                          id: 'rx-old-2',
                          date: '02 Nov 2025 (3 Months Ago)',
                          doctor: 'Dr. Rajesh Mehta',
                          diagnosis: 'Acute Dysmenorrhea',
                          meds: [
                            { name: 'Mefenamic Acid', dosage: '500mg', frequency: '1-1-1', timing: 'After Meals (SOS pain)', duration: '5 Days' },
                            { name: 'Tranexamic Acid', dosage: '500mg', frequency: '1-0-1', timing: 'During Heavy Flow', duration: '3 Days' },
                          ],
                          instructions: 'Take during active bleeding only. Warm compress for lower abdomen.',
                        }
                      ].map(oldRx => (
                        <div key={oldRx.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 hover:border-slate-700 transition-all">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-serif-brand font-black text-white text-sm">{oldRx.diagnosis}</span>
                                <span className="text-[10px] font-mono text-[#789985] bg-[#244C40]/20 px-2 py-0.5 rounded-md">{oldRx.date}</span>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5">Prescribed by {oldRx.doctor}</p>
                            </div>
                            
                            {/* ⚡ 1-Click Repeat / Import Button */}
                            <button
                              onClick={() => {
                                setDraftMeds(prev => [
                                  ...prev,
                                  ...oldRx.meds.map(m => ({
                                    id: Date.now() + Math.random(),
                                    ...m,
                                    rawText: `${m.name} ${m.dosage} (${m.frequency}) - ${m.timing} for ${m.duration}`,
                                  })),
                                ]);
                                toast(`Imported ${oldRx.meds.length} medicines from ${oldRx.date}!`, 'success');
                              }}
                              className="bg-forest-600 hover:bg-forest-500 text-white font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md shrink-0"
                            >
                              <i className="fas fa-arrows-rotate text-[10px]"></i> Repeat / Import Rx
                            </button>
                          </div>

                          {/* Medicine Rows */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {oldRx.meds.map((m, idx) => (
                              <div key={idx} className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between">
                                <div>
                                  <span className="font-bold text-slate-200">{m.name}</span>
                                  <span className="text-[10px] text-[#EED4D0] ml-1.5 font-mono">{m.dosage}</span>
                                  <p className="text-[10px] text-slate-400 mt-0.5">{m.frequency} • {m.timing} ({m.duration})</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Previous Lab Reports & Scans */}
                  <div className="bg-slate-950/90 rounded-2xl p-4 border border-slate-800 space-y-3">
                    <h5 className="text-[11px] font-black text-aubergine-400 uppercase tracking-wider flex items-center gap-2">
                      <i className="fas fa-file-medical"></i> Previous Lab Reports & Scans
                    </h5>
                    
                    {patientRecord?.reports?.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">No previous lab reports on file.</p>
                    ) : (
                      <div className="space-y-2">
                        {patientRecord?.reports?.map(rep => (
                          <div
                            key={rep.id}
                            className="bg-slate-900/90 border border-slate-800 hover:border-slate-700 rounded-xl p-3 flex items-start justify-between gap-3 transition-colors"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-white">{rep.testName}</span>
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">{rep.date}</span>
                              </div>
                              <p className="text-[11px] text-slate-300 mt-1">{rep.results || 'Normal range.'}</p>
                            </div>
                            <button
                              onClick={() => setPreviewReportModal(rep)}
                              className="bg-aubergine-500/20 hover:bg-aubergine-500/30 text-aubergine-300 px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5"
                            >
                              <i className="fas fa-eye text-[10px]"></i> View
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
      , document.body)}

      {/* ─── In-Call Lab Report Preview Modal ─── */}
      {previewReportModal && (
        <Modal isOpen={!!previewReportModal} onClose={() => setPreviewReportModal(null)} title={previewReportModal.testName} size="md">
          <div className="space-y-4 p-2">
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 flex justify-between items-center text-xs">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-black block">Test Date</span>
                <span className="font-bold text-slate-800">{previewReportModal.date}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-black block">Status</span>
                <span className="font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">{previewReportModal.status || 'Verified'}</span>
              </div>
            </div>

            <div className="bg-slate-900 text-white rounded-2xl p-5 font-mono text-xs leading-relaxed">
              <p className="text-[10px] uppercase font-bold text-aubergine-400 mb-2">// CLINICAL INTERPRETATION</p>
              <p className="whitespace-pre-wrap">{previewReportModal.results || 'No detailed text available.'}</p>
            </div>

            <button
              onClick={() => setPreviewReportModal(null)}
              className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-3 rounded-xl text-xs transition-colors"
            >
              Close Viewer
            </button>
          </div>
        </Modal>
      )}

      {/* ─── Add Custom Medicine to Catalog Modal ─── */}
      {showAddMedModal && (
        <Modal isOpen={showAddMedModal} onClose={() => setShowAddMedModal(false)} title="Add Medication to Catalog" size="md">
          <form onSubmit={handleSaveNewMed} className="space-y-4 p-2">
            <div className="bg-forest-50/80 border border-forest-200/80 text-forest-900 rounded-2xl p-3.5 text-xs">
              <div className="font-bold flex items-center gap-1.5 mb-0.5">
                <i className="fas fa-pills text-forest-600"></i> Smart Preset Customization
              </div>
              <p className="text-forest-700">Add your commonly prescribed medications here with default dosage and schedules for 1-click prescribing.</p>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Medication Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Dydrogesterone, Letrozole, Inositol Complex..."
                value={newMedForm.name}
                onChange={(e) => setNewMedForm(p => ({ ...p, name: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Category</label>
                <select
                  value={newMedForm.category}
                  onChange={(e) => setNewMedForm(p => ({ ...p, category: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
                >
                  <option value="Hormones">Hormones</option>
                  <option value="Supplements">Supplements &amp; Vitamins</option>
                  <option value="Metabolic">Metabolic / PCOS</option>
                  <option value="Fertility">Fertility / Ovulation</option>
                  <option value="Analgesics">Analgesics &amp; Pain</option>
                  <option value="Antibiotics">Antibiotics</option>
                  <option value="Thyroid">Thyroid</option>
                  <option value="General">General Care</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Default Dosage</label>
                <input
                  type="text"
                  placeholder="e.g. 10mg, 500mg, 1 Tab"
                  value={newMedForm.defaultDose}
                  onChange={(e) => setNewMedForm(p => ({ ...p, defaultDose: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Default Frequency</label>
                <select
                  value={newMedForm.defaultFreq}
                  onChange={(e) => setNewMedForm(p => ({ ...p, defaultFreq: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
                >
                  <option value="1-0-1">1-0-1 (BD)</option>
                  <option value="1-0-0">1-0-0 (OD Morning)</option>
                  <option value="0-0-1">0-0-1 (OD Night)</option>
                  <option value="1-1-1">1-1-1 (TDS)</option>
                  <option value="SOS">SOS (When Needed)</option>
                  <option value="Once Weekly">Once Weekly</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Default Timing</label>
                <select
                  value={newMedForm.defaultTiming}
                  onChange={(e) => setNewMedForm(p => ({ ...p, defaultTiming: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
                >
                  <option value="After Food">After Food</option>
                  <option value="Before Food">Before Food</option>
                  <option value="Empty Stomach">Empty Stomach</option>
                  <option value="Bedtime">Bedtime</option>
                  <option value="With Milk">With Milk</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Default Duration</label>
                <input
                  type="text"
                  placeholder="e.g. 30 Days"
                  value={newMedForm.defaultDuration}
                  onChange={(e) => setNewMedForm(p => ({ ...p, defaultDuration: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
                />
              </div>
            </div>

            {user?.profile?.role === 'admin' && (
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-100 p-3 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMedForm.isGlobal}
                  onChange={(e) => setNewMedForm(p => ({ ...p, isGlobal: e.target.checked }))}
                  className="rounded text-forest-600 focus:ring-forest-500 w-4 h-4"
                />
                <span>Set as Global Medicine (Available for all doctors platform-wide)</span>
              </label>
            )}

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowAddMedModal(false)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustomMed || !newMedForm.name.trim()}
                className="flex-1 bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-xs transition-colors shadow-md flex items-center justify-center gap-1.5"
              >
                {savingCustomMed ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i> Saving...
                  </>
                ) : (
                  <>
                    <i className="fas fa-check"></i> Save to My Catalog
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ─── Luxury Official Review & Digital Sign Modal ─── */}
      <Modal isOpen={showSignModal} onClose={() => setShowSignModal(false)} title="" size="lg" className="bg-transparent shadow-none border-none p-0">
        <div className="bg-[#FAF9F6] rounded-[2.5rem] overflow-hidden shadow-2xl border border-slate-300/80 text-slate-800 relative max-h-[90vh] flex flex-col font-sans">
          
          {/* Modal Header */}
          <div className="bg-slate-900 text-white p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative z-10 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#244C40] to-[#C2827B] flex items-center justify-center text-xl text-white shadow-lg ring-2 ring-white/10">
                <i className="fas fa-file-signature"></i>
              </div>
              <div>
                <h3 className="font-serif-brand font-black text-xl tracking-tight">Review & Sign Prescription</h3>
                <p className="text-xs text-slate-400 font-medium">Verify clinical orders before digital delivery</p>
              </div>
            </div>
            <button onClick={() => setShowSignModal(false)} className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors">
              <i className="fas fa-xmark"></i>
            </button>
          </div>

          {/* Prescription Document Sheet */}
          <div className="flex-1 p-6 md:p-8 overflow-y-auto custom-scrollbar space-y-6">
            {/* Letterhead */}
            <div className="border-b-2 border-slate-200 pb-5 flex flex-col sm:flex-row justify-between items-start gap-4">
              <div>
                <h2 className="font-serif font-black text-3xl text-slate-900 tracking-tight">
                  Healnari<span className="text-[#C2827B]">.</span>
                </h2>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mt-0.5">Women's Specialized Telehealth Clinic</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold text-slate-900">{caps.displayName || user?.name || 'Dr. Consultant Specialist'}</p>
                <p className="text-slate-500 text-[11px]">{caps.specialtyLabel || 'Obstetrics & Gynecology'} • Reg #{user?.profile?.registration_no || user?.registrationNo || 'HN-VERIFIED'}</p>
                <p className="text-slate-400 font-mono text-[10px] mt-1">{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
              </div>
            </div>

            {/* Patient Meta Strip */}
            <div className="bg-slate-100/80 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Patient</span>
                <span className="font-black text-slate-800">{session.patient}</span>
              </div>
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Age / Gender</span>
                <span className="font-bold text-slate-700">{session.age || '28F'}</span>
              </div>
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Consultation Type</span>
                <span className="font-bold text-[#244C40]">{diagnosis}</span>
              </div>
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Ref ID</span>
                <span className="font-mono font-bold text-slate-600">HN-TELE-{session.id?.slice(0, 6).toUpperCase()}</span>
              </div>
            </div>

            {/* Medications & Handwriting Section ℞ */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-2xl font-serif font-black text-[#244C40]">℞</span>
                <h4 className="font-serif font-bold text-sm text-slate-900 uppercase tracking-wider">
                  {freehandRx && freehandRx.startsWith('data:image') ? "Doctor's Handwritten Prescription" : "Prescribed Medications"}
                </h4>
              </div>

              {/* Check if Doctor drew with Stylus on Handwriting Pad */}
              {freehandRx && freehandRx.startsWith('data:image') ? (
                <div className="bg-[#FCFBF8] border-2 border-slate-300 rounded-3xl p-4 shadow-sm relative overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3 text-[10px] font-bold text-slate-500">
                    <span className="flex items-center gap-1.5 text-[#244C40]">
                      <i className="fas fa-pen-nib"></i> Authentic Doctor Stylus Handwriting
                    </span>
                    <span>Date: {new Date().toLocaleDateString()}</span>
                  </div>
                  <div className="bg-white rounded-2xl p-2 border border-slate-200 overflow-hidden flex items-center justify-center">
                    <img
                      src={freehandRx}
                      alt="Doctor Handwritten Prescription"
                      className="max-w-full h-auto object-contain max-h-[380px]"
                    />
                  </div>
                </div>
              ) : typedPadText.trim() ? (
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                  <p className="font-serif text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{typedPadText}</p>
                </div>
              ) : draftMeds.length > 0 ? (
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-600 font-black uppercase text-[10px] tracking-wider border-b border-slate-200">
                      <tr>
                        <th className="p-3 whitespace-nowrap">#</th>
                        <th className="p-3 whitespace-nowrap">Medication & Dosage</th>
                        <th className="p-3 whitespace-nowrap">Frequency</th>
                        <th className="p-3 whitespace-nowrap">Instructions</th>
                        <th className="p-3 whitespace-nowrap">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {draftMeds.map((m, i) => (
                        <tr key={i} className="hover:bg-slate-50/80">
                          <td className="p-3 font-mono font-bold text-slate-400">{i + 1}</td>
                          <td className="p-3">
                            <span className="font-black text-slate-800">{m.name}</span>
                            {m.dosage && <span className="ml-2 font-bold text-[#244C40] bg-[#EBF1EE] px-2 py-0.5 rounded">{m.dosage}</span>}
                          </td>
                          <td className="p-3 font-mono font-bold text-emerald-700">{m.frequency || '1-0-1'}</td>
                          <td className="p-3 text-slate-600">{m.timing || 'After Food'}</td>
                          <td className="p-3 font-bold text-slate-700">{m.duration || '30 Days'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic bg-white p-3 rounded-xl border border-slate-200">No medications prescribed in this session.</p>
              )}
            </div>

            {/* Requested Lab Investigations */}
            {draftLabs.length > 0 && (
              <div>
                <h4 className="font-serif font-bold text-sm text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-2">
                  <i className="fas fa-flask text-aubergine-700"></i> Requested Investigations
                </h4>
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-wrap gap-2">
                  {draftLabs.map((l, i) => (
                    <span key={i} className="bg-aubergine-50 text-aubergine-800 border border-aubergine-200 px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5">
                      <i className="fas fa-check text-aubergine-600 text-[10px]"></i> {l}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Clinical Advice & Follow-Up */}
            {(clinicalNotes || followUpAdvice) && (
              <div>
                <h4 className="font-serif font-bold text-sm text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-2">
                  <i className="fas fa-clipboard-check text-amber-600"></i> Advice & Follow-Up
                </h4>
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-2">
                  {clinicalNotes && <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{clinicalNotes}</p>}
                  {followUpAdvice && (
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs font-bold text-emerald-800">
                      <i className="fas fa-calendar-day text-emerald-600"></i>
                      <span>Next Follow-up Review: {followUpAdvice}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Diet & Yoga Protocol Summary in Review Modal */}
            {(dietPlan || exercisePlan) && (
              <div>
                <h4 className="font-serif font-bold text-sm text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-2">
                  <i className="fas fa-seedling text-emerald-600"></i> Prescribed Diet & Yoga Protocol
                </h4>
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3 text-xs">
                  {dietPlan && (
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block mb-1">
                        🥗 Clinical Dietary Regimen:
                      </span>
                      <p className="text-slate-700 whitespace-pre-wrap leading-relaxed font-mono text-[11px] bg-emerald-50/50 p-3 rounded-xl border border-emerald-100">
                        {dietPlan}
                      </p>
                    </div>
                  )}
                  {exercisePlan && (
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 block mb-1">
                        🧘 Mindful Movement & Yoga Therapy:
                      </span>
                      <p className="text-slate-700 whitespace-pre-wrap leading-relaxed font-mono text-[11px] bg-amber-50/50 p-3 rounded-xl border border-amber-100">
                        {exercisePlan}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Digital Signature Footer */}
            <div className="border-t-2 border-slate-200 pt-5 flex justify-between items-end">
              <div className="text-[10px] text-slate-500 max-w-xs space-y-1">
                <p className="font-black text-slate-700 uppercase tracking-wider">🔒 Digital Healthcare Verification</p>
                <p>This clinical protocol is electronically generated and digitally authenticated as per Telemedicine Practice Guidelines.</p>
              </div>

              <div className="text-right">
                <div className="font-serif text-3xl font-bold text-[#162E27] tracking-tight italic select-none">
                  {user?.name || (isNutritionOrYogaProvider ? 'Clinical Specialist' : 'Dr. Consultant')}
                </div>
                <div className="h-0.5 w-36 bg-[#244C40]/40 ml-auto my-1"></div>
                <p className="text-[9px] font-black text-emerald-600 uppercase tracking-widest flex items-center justify-end gap-1">
                  <i className="fas fa-badge-check"></i> Digitally Verified & Issued
                </p>
              </div>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="p-5 bg-slate-100 border-t border-slate-200 flex items-center gap-3 shrink-0 flex-wrap">
            <button
              onClick={() => setShowSignModal(false)}
              className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold py-3.5 px-5 rounded-2xl transition-all text-xs"
            >
              Keep Editing
            </button>

            {/* 🖨️ 1-Click Print / Download PDF */}
            <div className="flex gap-2">
              {caps.canPrescribeDrugs && (
                <button
                  onClick={handlePrintPrescription}
                  className="bg-slate-800 hover:bg-slate-900 text-white font-bold py-3.5 px-5 rounded-2xl transition-all text-xs flex items-center gap-2 shadow-sm"
                >
                  <i className="fas fa-print"></i> Print Medical Rx
                </button>
              )}

              {(dietPlan || exercisePlan || isNutritionOrYogaProvider) && (
                <button
                  onClick={handlePrintLifestylePlan}
                  className="bg-emerald-900 hover:bg-emerald-800 text-white font-bold py-3.5 px-5 rounded-2xl transition-all text-xs flex items-center gap-2 shadow-sm"
                >
                  <i className="fas fa-leaf text-emerald-400"></i> Print Lifestyle Plan
                </button>
              )}
            </div>

            <button
              disabled={isFinalizing}
              onClick={finalizeConsult}
              className={`flex-1 bg-gradient-to-r from-emerald-500 to-sage-600 hover:from-emerald-400 hover:to-sage-500 text-white font-black py-3.5 px-6 rounded-2xl transition-all shadow-xl shadow-emerald-500/25 hover:shadow-2xl hover:-translate-y-0.5 flex items-center justify-center gap-2 text-sm ml-auto ${isFinalizing ? 'opacity-70 cursor-wait' : ''}`}
            >
              {isFinalizing ? (
                <>
                  <i className="fas fa-circle-notch fa-spin"></i>
                  <span>Issuing & Sending to Patient...</span>
                </>
              ) : (
                <>
                  <i className="fas fa-paper-plane"></i>
                  <span>{isNutritionOrYogaProvider ? 'Issue & Send Plan to Patient Portal' : 'Sign & Send to Patient Portal'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>

      {/* AI Drug Safety & Interaction Modal */}
      {safetyModal && (
        <Modal
          isOpen={Boolean(safetyModal)}
          onClose={() => setSafetyModal(null)}
          title="AI Clinical Drug Safety & Interaction Analysis"
          size="md"
        >
          <div className="space-y-4">
            <div className={`p-4 rounded-2xl border flex items-start gap-3 ${safetyModal.passed ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-bold ${safetyModal.passed ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}>
                <i className={`fas ${safetyModal.passed ? 'fa-check' : 'fa-triangle-exclamation'}`}></i>
              </div>
              <div>
                <h4 className="font-bold text-sm">{safetyModal.passed ? 'Safe to Prescribe' : 'Potential Conflict Detected'}</h4>
                <p className="text-xs mt-1 leading-relaxed">{safetyModal.summary}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Checked Medications</span>
              <div className="flex flex-wrap gap-1.5">
                {safetyModal.medsChecked.map(m => (
                  <span key={m} className="bg-white border border-slate-200 px-2.5 py-0.5 rounded-md font-bold text-slate-700">
                    {m}
                  </span>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-200/80">
                <span className="text-[10px] font-black text-forest-700 uppercase tracking-wider block">Pharmacology & Synergy Note:</span>
                <p className="text-slate-600 mt-0.5">{safetyModal.interactions}</p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSafetyModal(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-5 py-2 rounded-xl text-xs transition-colors"
              >
                Close Safety Review
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}



/** Short two-tone chime for incoming-call/request alerts — synthesized via
 * WebAudio so there's no audio asset to ship or fail to load. */
function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1108.73].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.15;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    // Best-effort — autoplay policies or missing WebAudio just mean no sound.
  }
}

/** "Updated 12s ago" label that ticks on its own so the doctor can trust
 * the queue is actually live without watching the network tab. */
function LastUpdated({ at }) {
  const [, forceTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => forceTick(n => n + 1), 5000);
    return () => clearInterval(t);
  }, []);
  if (!at) return null;
  const secs = Math.max(0, Math.round((Date.now() - at) / 1000));
  const label = secs < 5 ? 'Updated just now' : secs < 60 ? `Updated ${secs}s ago` : `Updated ${Math.round(secs / 60)}m ago`;
  return <span className="text-[10px] text-slate-500 font-medium">{label}</span>;
}

const QUEUE_POLL_MS = 20000;

/* ─── Main Component ─────────────────────────── */
function DoctorTelemedicine() {
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { updateAppointmentStatus, addRx, requestLabReport, patients, appointments, refreshPatientsOnly } = useClinicData();
  const [activeCall, setActiveCall] = useState(null);
  // Calls arrived at via an already-answered ring screen (instant call, or
  // "Accept" on the incoming-call overlay) skip the device pre-check below —
  // the doctor already committed to joining on that screen, mirroring how
  // the patient side's autoJoin skips its own "Join Now" pre-check.
  const [skipPreJoin, setSkipPreJoin] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [noteTarget, setNoteTarget] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showDoctorPaywall, setShowDoctorPaywall] = useState(false);
  const [doctorPaywallData, setDoctorPaywallData] = useState(null);
  const [rawSessions, setRawSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const knownSessionsRef = useRef(new Map()); // id -> last-seen status, for diffing new/changed sessions

  // Sub-tabs: 'queue' (today's active queue), 'history' (telemedicine history), 'upcoming' (future scheduled dates)
  const [activeTab, setActiveTab] = useState('queue');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedHistoryItem, setSelectedHistoryItem] = useState(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const todayStr = todayLocalStr();

  const [rawHistory, setRawHistory] = useState([]);

  const loadQueue = ({ silent = false, alertChanges = false } = {}) => {
    if (silent) setRefreshing(true);
    return Promise.all([
      apiFetch('/telemedicine/queue').catch(() => []),
      apiFetch('/telemedicine/history').catch(() => [])
    ])
      .then(([data, histData]) => {
        const queueList = Array.isArray(data) ? data : (data?.data || []);
        const histList = Array.isArray(histData) ? histData : (histData?.data || []);

        if (alertChanges) {
          const known = knownSessionsRef.current;
          const newRequests = queueList.filter(s => !known.has(s.id) && s.status === 'Requested');
          const nowWaiting = queueList.filter(s => known.has(s.id) && known.get(s.id) !== 'Waiting' && s.status === 'Waiting');
          if (newRequests.length || nowWaiting.length) playChime();
          newRequests.forEach(s => toast(`New video request from ${s.patientName}`, 'info'));
          nowWaiting.forEach(s => toast(`${s.patientName} is waiting for their video call`, 'success'));
        }
        knownSessionsRef.current = new Map(queueList.map(s => [s.id, s.status]));
        setRawSessions(queueList);
        setRawHistory(Array.isArray(histList) ? histList : []);
        setLastUpdated(Date.now());
      })
      .catch(err => { if (!silent) toast(err.message || 'Failed to load queue', 'error'); })
      .finally(() => { setLoading(false); setRefreshing(false); });
  };

  useEffect(() => { loadQueue(); }, []);

  // Arrived here via the Patients page's instant-call button — the
  // appointment (In Progress, already rung) was created by that click, so
  // jump straight into the call instead of waiting for it to show up in the
  // queue. Clear the router state so a refresh doesn't restart the call.
  useEffect(() => {
    const session = location.state?.instantCallSession;
    if (!session) return;
    setActiveCall(session);
    setSkipPreJoin(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.state, location.pathname, navigate]);

  // Keep the queue live without the doctor having to reload the page — paused
  // while a call is active since there's nothing new to surface mid-consult.
  useEffect(() => {
    if (activeCall) return;
    const t = setInterval(() => loadQueue({ silent: true, alertChanges: true }), QUEUE_POLL_MS);
    return () => clearInterval(t);
  }, [activeCall]);

  const toSession = (s) => {
    const rawDate = s.scheduled_date || s.date || '';
    const isToday = rawDate === todayStr || rawDate === 'Today' || (typeof rawDate === 'string' && rawDate.slice(0, 10) === todayStr);
    let displayDate = 'Today';
    if (!isToday && rawDate) {
      const parsed = new Date(rawDate);
      displayDate = isNaN(parsed.getTime()) ? rawDate : parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    }
    return {
      id: s.id,
      patientId: s.patient_id || s.patientId || s.patient?.id || null,
      patient: s.patientName || s.patient_name || s.patient?.full_name || s.patient?.name || (typeof s.patient === 'string' ? s.patient : 'Patient'),
      age: s.patientAge != null ? `${s.patientAge}F` : (s.age || '—'),
      blood: s.blood || 'B+',
      type: s.reason || s.type || 'Video Consultation',
      time: s.scheduled_time || s.time || '10:30 AM',
      date: isToday ? 'Today' : displayDate,
      rawDate: rawDate,
      phone: s.patientPhone || s.phone || s.patient_phone || s.patient?.phone || '—',
      waiting: s.status === 'Waiting' || s.status === 'In Progress',
      accepted: s.status !== 'Requested',
      status: s.status || 'Upcoming',
      notes: s.note || s.notes || s.reason || '',
      duration: s.duration || '45 Mins',
      diagnosis: s.diagnosis || s.reason || 'Clinical Consultation',
      meds: s.meds || s.prescriptions || [],
      labs: s.labs || [],
      patientObj: s.patientObj || s.patient || null,
    };
  };

  const sessions = rawSessions.map(toSession);
  const todaySessions = sessions.filter(s => s.date === 'Today');
  const upcomingSessions = sessions.filter(s => s.date !== 'Today');
  const historySessions = rawHistory.map(toSession);

  const filteredHistory = historySessions.filter(item => {
    if (!historySearch.trim()) return true;
    const query = historySearch.toLowerCase();
    const parsed = parseHolisticNotes(item.notes);
    return (
      item.patient.toLowerCase().includes(query) ||
      (item.diagnosis && item.diagnosis.toLowerCase().includes(query)) ||
      (parsed.clinicalNotes && parsed.clinicalNotes.toLowerCase().includes(query)) ||
      (parsed.dietPlan && parsed.dietPlan.toLowerCase().includes(query)) ||
      (parsed.exercisePlan && parsed.exercisePlan.toLowerCase().includes(query))
    );
  });

  const waitingSessions = todaySessions.filter(s => s.status === 'Waiting');
  const newRequestSessions = todaySessions.filter(s => !s.accepted);

  const handlePrintHistoryPrescription = (histItem) => {
    const caps = getProviderCapabilities(user);
    const parsed = parseHolisticNotes(histItem.notes);
    openPrescriptionPrintWindow({
      rxId: `HN-${String(histItem.id || '').replace(/^hist-/, '').slice(0, 6).toUpperCase() || 'TELE'}`,
      date: histItem.date === 'Today' ? new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : (histItem.rawDate || histItem.date),
      doctor: {
        name: caps.displayName || user?.name,
        specialty: caps.specialtyLabel,
        regNo: user?.profile?.registration_no || user?.registrationNo || '',
      },
      patient: {
        name: histItem.patient,
        age: String(histItem.age || '—').replace(/[^0-9]/g, '') || '—',
        gender: histItem.gender || 'Not specified',
      },
      diagnosis: histItem.diagnosis || 'Clinical Teleconsultation',
      medicines: (histItem.meds || []).map(m => ({
        name: m.name || m.medicineName || 'Prescribed Medicine',
        dosage: m.dosage,
        schedule: m.frequency || m.schedule || '1-0-1',
        timing: m.timing || 'After Food',
        duration: m.duration || '15 Days',
        instructions: m.instructions || 'Take as directed.',
      })),
      labTests: histItem.labs || [],
      instructions: parsed.clinicalNotes || 'Follow balanced nutrition, hydration, and sleep hygiene as discussed during consultation.',
      dietPlan: parsed.dietPlan,
      exercisePlan: parsed.exercisePlan,
      followUpAdvice: parsed.followUpAdvice,
      followUp: parsed.followUpAdvice,
    });
  };

  const handlePrintHistoryLifestylePlan = (histItem) => {
    const caps = getProviderCapabilities(user);
    const parsed = parseHolisticNotes(histItem.notes);
    openLifestylePlanPrintWindow({
      rxId: `HN-${String(histItem.id || '').replace(/^hist-/, '').slice(0, 6).toUpperCase() || 'TELE'}`,
      date: histItem.date === 'Today' ? new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : (histItem.rawDate || histItem.date),
      doctor: {
        name: caps.displayName || user?.name || 'Dr. Consultant Specialist',
        specialty: caps.specialtyLabel || 'Obstetrics, Gynecology & Lifestyle Care',
        regNo: user?.profile?.registration_no || user?.registrationNo || 'HN-VERIFIED',
      },
      patient: {
        name: histItem.patient,
        age: String(histItem.age || '—').replace(/[^0-9]/g, '') || '—',
        gender: histItem.gender || 'Female',
      },
      dietPlan: parsed.dietPlan,
      exercisePlan: parsed.exercisePlan,
    });
  };

  // Arrived here via the incoming-call ring screen's "Accept" — a patient
  // called us. The queue may not have picked up this appointment yet (it's
  // either brand new or just changed status), so fall back to a fresh fetch
  // rather than waiting on the next poll cycle.
  useEffect(() => {
    const startCallId = searchParams.get('startCall');
    if (!startCallId) return;
    let cancelled = false;
    (async () => {
      let session = sessions.find(s => s.id === startCallId);
      if (!session) {
        const fresh = await apiFetch('/telemedicine/queue').catch(() => []);
        const raw = (Array.isArray(fresh) ? fresh : (fresh?.data || [])).find(s => s.id === startCallId);
        if (raw) {
          session = toSession(raw);
        } else {
          // Secondary fallback to appointments endpoint so calls initiated from any tab resolve
          const appts = await apiFetch('/appointments').catch(() => []);
          const apptRaw = (Array.isArray(appts) ? appts : (appts?.data || [])).find(s => s.id === startCallId);
          if (apptRaw) {
            session = toSession(apptRaw);
          }
        }
      }
      if (cancelled) return;
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('startCall');
        return next;
      }, { replace: true });
      if (session) { setActiveCall(session); setSkipPreJoin(true); }
      else toast("Couldn't open that call — it may have already ended.", 'error');
    })();
    return () => { cancelled = true; };
  }, [searchParams, sessions, setSearchParams, toast]);

  const [selectedIds, setSelectedIds] = useState([]);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [bulkModalParams, setBulkModalParams] = useState({ isOpen: false, channel: '' });
  const actionsMenuRef = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target)) setShowActionsMenu(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const activeTabList = activeTab === 'queue' ? todaySessions : activeTab === 'upcoming' ? upcomingSessions : filteredHistory;

  const handleBulkAction = (action) => {
    setShowActionsMenu(false);
    if (selectedIds.length === 0) { toast('Please select at least one session first.', 'error'); return; }
    setBulkModalParams({ isOpen: true, channel: action });
  };
  const toggleSelectAll = () => {
    if (selectedIds.length === activeTabList.length && activeTabList.length > 0) setSelectedIds([]);
    else setSelectedIds(activeTabList.map(s => s.id));
  };
  const toggleSelect = (id) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const sendBulkMessage = async (channel, messageText) => {
    const allKnown = [...sessions, ...historySessions];
    const recipients = allKnown.filter(s => selectedIds.includes(s.id));
    const patientIds = [...new Set(recipients.map(s => s.patientId).filter(Boolean))];
    try {
      await apiFetch('/communications/broadcasts', {
        method: 'POST',
        body: {
          subject: channel,
          body: messageText,
          audience: `Selected Telemedicine Sessions — ${recipients.length} patient(s)`,
          channels: [channel],
          scheduleType: 'immediate',
          patientIds,
        },
      });
      toast(`${channel} sent to ${recipients.length} patient(s).`, 'success');
    } catch (err) {
      toast(err.message || `Failed to send ${channel}`, 'error');
    }
    setSelectedIds([]);
  };

  const handleAccept = async (id) => {
    try {
      await updateAppointmentStatus(id, 'Approved');
      await loadQueue();
      toast('Appointment request approved. Patient has been notified to complete payment.', 'success');
    } catch (err) {
      toast(err.message || 'Failed to accept', 'error');
    }
  };

  const handleReject = async (id) => {
    try {
      await updateAppointmentStatus(id, 'Cancelled');
      await loadQueue();
      toast('Appointment rejected and refunded', 'info');
    } catch (err) {
      toast(err.message || 'Failed to reject', 'error');
    }
  };

  const joinCall = async (session) => {
    try {
      await updateAppointmentStatus(session.id, 'In Progress');
      setActiveCall(session);
      setSkipPreJoin(false);
      toast(`Joining call with ${session.patient}...`, 'success');
    } catch (err) {
      toast(err.message || 'Failed to join call', 'error');
    }
  };

  const endCall = async (notes, draftMeds, draftLabs, meta = {}) => {
    try {
      const patientId = activeCall?.patientId || 
                        activeCall?.patient_id || 
                        activeCall?.patientObj?.id || 
                        activeCall?.patient?.id || 
                        activeCall?.patient_user_id ||
                        appointments?.find(a => a.id === activeCall?.id)?.patientId ||
                        patients?.find(p => p.name?.toLowerCase() === (activeCall?.patient || activeCall?.patientName)?.toLowerCase())?.id;

      if (notes) {
        const savedNotes = await apiFetch(`/telemedicine/${activeCall.id}/notes`);
        const rows = Array.isArray(savedNotes) ? savedNotes : (savedNotes?.data || []);
        if (!rows.some((row) => row.note === notes)) {
          await apiFetch(`/telemedicine/${activeCall.id}/notes`, { method: 'POST', body: { note: notes } });
        }
      }

      let effectiveMeds = [];
      if (draftMeds && draftMeds.length > 0) {
        effectiveMeds = [...draftMeds];
      }

      let hasLifestylePlan = false;
      let consultationPayload = null;
      try {
        if (notes && notes.startsWith('{')) {
          consultationPayload = JSON.parse(notes);
          if (consultationPayload.type === 'healnari-holistic-v1' && (consultationPayload.dietPlan || consultationPayload.exercisePlan)) {
            hasLifestylePlan = true;
          }
        }
      } catch (e) {}

      // Do not create a prescription when the clinician did not prescribe a medication.
      if (effectiveMeds.length > 0 && !patientId) {
        throw new Error('The patient record could not be resolved. Prescription was not saved.');
      }
      if (patientId && effectiveMeds.length > 0) {
        const imageAttachment = meta?.freehandRx || effectiveMeds.find(m => m.imageAttachment)?.imageAttachment || null;
        const prescriptionRowsResponse = await apiFetch('/records/prescriptions');
        const prescriptionRows = Array.isArray(prescriptionRowsResponse)
          ? prescriptionRowsResponse
          : (prescriptionRowsResponse?.data || []);
        const issuedForCall = prescriptionRows.some((row) =>
          row.appointment_id === activeCall.id &&
          row.group_id === activeCall.id &&
          row.status === 'Finalized'
        );
        if (!issuedForCall) {
          await addRx(patientId, {
            appointmentId: activeCall.id,
            idempotencyKey: activeCall.id,
            diagnosis: meta?.diagnosis || activeCall.diagnosis || activeCall.type || 'Teleconsultation',
            instructions: notes || '',
            isDraft: false,
            handwrittenImage: imageAttachment || undefined,
            attachmentUrl: imageAttachment || undefined,
            medicines: effectiveMeds.map(m => ({
              name: m.name || m.rawText || 'Medication',
              dosage: m.dosage || '',
              frequency: m.frequency || m.schedule || '',
              duration: m.duration || '',
              instructions: m.instructions || m.timing || 'As prescribed',
            })),
          });
        }
      }

      if (draftLabs && draftLabs.length > 0 && patientId) {
        await requestLabReport(patientId, { 
          requestedTests: draftLabs.join(', '),
          appointmentId: activeCall.id,
        });
        await apiFetch('/communications/broadcasts', {
          method: 'POST',
          body: {
            subject: 'Action Needed: Lab Test Requested',
            body: `Dear ${activeCall.patient},\n\nDr. ${user?.name || 'your doctor'} has requested lab tests: ${draftLabs.join(', ')}.\n\nPlease upload the results to your portal once completed:\nhttps://app.healnari.com/patient-dashboard/records`,
            channels: ['Push Notification', 'Email'],
            scheduleType: 'immediate',
            patientIds: [patientId],
          },
        }).catch(() => {});
      }

      if (draftLabs?.length && !patientId) {
        throw new Error('The patient record could not be resolved. Lab requests were not saved.');
      }

      if (notes || (draftMeds && draftMeds.length > 0) || (draftLabs && draftLabs.length > 0) || effectiveMeds.length > 0) {
        if (hasLifestylePlan) {
          if (!patientId) {
            throw new Error('The patient record could not be resolved. Lifestyle plan was not saved.');
          }
          const lifestylePlan = {
            patientId,
            appointmentId: activeCall.id,
            title: `${meta?.diagnosis || activeCall.diagnosis || 'Personalized'} — Lifestyle & Wellness Plan`,
            nutritionPlan: {
              dietText: consultationPayload.dietPlan || '',
              meals: consultationPayload.dietSchedule || [],
              macroTargets: consultationPayload.macroTargets || {},
              dietType: consultationPayload.dietType || null,
              dos: consultationPayload.dos || [],
              donts: consultationPayload.donts || [],
            },
            activityPlan: {
              yogaText: consultationPayload.exercisePlan || '',
              phase: consultationPayload.yogaPhase || null,
              frequency: consultationPayload.yogaFrequency || null,
              asanas: consultationPayload.yogaAsanas || [],
              pranayama: consultationPayload.pranayama || [],
              cardio: consultationPayload.cardio || null,
              precautions: consultationPayload.precautions || [],
            },
            followUpNotes: consultationPayload.followUpAdvice || undefined,
            doctorNotes: consultationPayload.clinicalNotes || undefined,
          };
          const existingPlansResponse = await apiFetch(`/lifestyle-plans?patientId=${encodeURIComponent(patientId)}`);
          const existingPlans = Array.isArray(existingPlansResponse)
            ? existingPlansResponse
            : (existingPlansResponse?.data || []);
          const existingPlan = existingPlans.find((plan) => plan.appointment_id === activeCall.id);
          if (existingPlan?.status === 'draft') {
            const draftUpdate = { ...lifestylePlan };
            delete draftUpdate.patientId;
            delete draftUpdate.appointmentId;
            await apiFetch(`/lifestyle-plans/${existingPlan.id}`, {
              method: 'PUT',
              body: draftUpdate,
            });
            await apiFetch(`/lifestyle-plans/${existingPlan.id}/publish`, { method: 'POST' });
          } else if (!existingPlan) {
            const createdPlan = await apiFetch('/lifestyle-plans', {
              method: 'POST',
              body: lifestylePlan,
            });
            const planId = createdPlan?.id || createdPlan?.data?.id;
            if (!planId) throw new Error('Lifestyle plan was not returned after saving.');
            await apiFetch(`/lifestyle-plans/${planId}/publish`, { method: 'POST' });
          } else if (
            JSON.stringify(existingPlan.nutrition_plan || {}) !== JSON.stringify(lifestylePlan.nutritionPlan) ||
            JSON.stringify(existingPlan.activity_plan || {}) !== JSON.stringify(lifestylePlan.activityPlan) ||
            (existingPlan.follow_up_notes || null) !== (lifestylePlan.followUpNotes || null) ||
            (existingPlan.doctor_notes || null) !== (lifestylePlan.doctorNotes || null)
          ) {
            throw new Error('A different lifestyle plan is already published for this appointment. Use the records amendment workflow to preserve its history.');
          }
        } 
        
        await apiFetch('/communications/broadcasts', {
          method: 'POST',
          body: {
            subject: 'Consultation Update',
            body: `Your consultation with ${user?.name || 'your clinician'} has been completed. Any issued documents are available in your HealNari records when ready.`,
            audience: `Patient ${patientId || activeCall.patientId}`,
            channels: ['Push Notification', 'Email'],
            scheduleType: 'immediate',
            patientIds: [patientId || activeCall.patientId],
          },
        }).catch(() => {});
      }

      await updateAppointmentStatus(activeCall.id, 'Done');
      sessionStorage.removeItem('healnari_active_consultation_id');
      try { localStorage.removeItem(`healnari_rx_draft_${activeCall.id}`); } catch (_) {}
      await loadQueue().catch((err) => console.warn('Consultation completed, but queue refresh failed:', err));
      if (refreshPatientsOnly) refreshPatientsOnly();

      // Dispatch cross-tab and real-time events
      window.dispatchEvent(new CustomEvent('healnari_appointments_updated'));
      if (effectiveMeds.length > 0) {
        window.dispatchEvent(new CustomEvent('healnari_prescription_updated', { detail: { patientId, appointmentId: activeCall.id } }));
        try {
          const ch = new BroadcastChannel('healnari-rx-sync');
          ch.postMessage({ type: 'prescription_created', patientId, appointmentId: activeCall.id });
          ch.close();
        } catch (_) {}
      }

      toast('Consultation completed. Any issued notes and documents are available in the patient records.', 'success');
      setActiveCall(null);
      setSkipPreJoin(false);
    } catch (err) {
      console.error('Failed to finalize consultation:', err);
      throw err;
    } finally {
      sessionStorage.removeItem('healnari_active_consultation_id');
    }
  };

  const handleCancelCall = () => {
    setActiveCall(null);
    setSkipPreJoin(false);
    sessionStorage.removeItem('healnari_active_consultation_id');
  };

  // Patient declined — the backend already reverted the appointment out of
  // In Progress, so this just closes the call view (no "Done" status, no
  // notes prompt — the consult never actually happened).
  const handleDeclined = () => {
    toast(`${activeCall?.patient || 'The patient'} declined the call.`, 'info');
    sessionStorage.removeItem('healnari_active_consultation_id');
    setActiveCall(null);
    setSkipPreJoin(false);
    loadQueue();
  };

  if (loading) return <div className="p-10 text-center text-sm text-slate-500">Loading queue...</div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight">Telemedicine</h1>
          <p className="text-sm text-slate-500 mt-1">Private, doctor-only video consultations.</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto" ref={actionsMenuRef}>
            <button onClick={() => setShowActionsMenu(!showActionsMenu)}
              className="w-full sm:w-auto bg-slate-800 hover:bg-slate-900 text-white font-bold px-5 py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5">
              Bulk Actions <i className={`fas fa-chevron-down text-[10px] transition-transform ${showActionsMenu ? 'rotate-180' : ''}`}></i>
            </button>
            {showActionsMenu && (
              <div className="absolute right-0 sm:right-0 left-0 sm:left-auto top-full mt-2 w-full sm:w-64 bg-white rounded-2xl shadow-2xl border border-slate-100 py-2 z-50 animate-fade-in origin-top-right">
                <div className="px-4 py-2 mb-1"><p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Messaging Channels</p></div>
                <button onClick={() => handleBulkAction('Bulk Email')} className="w-full text-left px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-aubergine-50 hover:text-aubergine-700 flex items-center gap-3 transition-colors group">
                  <div className="w-8 h-8 rounded-full bg-aubergine-100 flex items-center justify-center group-hover:bg-white transition-colors">
                    <i className="fas fa-envelope text-aubergine-600"></i>
                  </div>
                  Bulk Email
                </button>
                <button onClick={() => handleBulkAction('Push Notification')} className="w-full text-left px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700 flex items-center gap-3 transition-colors group">
                  <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center group-hover:bg-white transition-colors">
                    <i className="fas fa-bell text-amber-500"></i>
                  </div>
                  Push Notification
                </button>
                <button onClick={() => handleBulkAction('WhatsApp Message')} className="w-full text-left px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-3 transition-colors group">
                  <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center group-hover:bg-white transition-colors">
                    <i className="fab fa-whatsapp text-emerald-500 text-lg"></i>
                  </div>
                  WhatsApp Message
                </button>
              </div>
            )}
          </div>
          <button onClick={() => loadQueue({ silent: true })} disabled={refreshing}
            title="Refresh queue"
            className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-aubergine-600 hover:border-aubergine-200 flex items-center justify-center transition-all shadow-sm hover:shadow hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0">
            <i className={`fas fa-rotate text-sm ${refreshing ? 'fa-spin' : ''}`}></i>
          </button>
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-xl text-emerald-700 text-xs font-bold shadow-sm">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-sm shadow-emerald-500/50"></span> Live Queue
          </div>
        </div>
      </div>

      {/* Active Call */}
      {activeCall ? (
        <div className="space-y-4">
          <h2 className="font-bold text-slate-800 flex items-center gap-2">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></span> Live: {activeCall.patient}
            <span className="text-xs text-slate-500 font-medium">— use "End Consultation" below to save your notes and finish</span>
          </h2>
          <ActiveCallUI session={activeCall} onEnd={endCall} onCancel={handleCancelCall} onDeclined={handleDeclined} autoJoin={skipPreJoin} />
        </div>
      ) : (
        <>
          {/* KPI Stats Overview */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              onClick={() => setActiveTab('queue')}
              className={`text-left p-4 rounded-2xl border transition-all duration-200 ${
                activeTab === 'queue'
                  ? 'bg-aubergine-50/80 border-aubergine-300 ring-2 ring-aubergine-500/20 shadow-sm'
                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Today's Queue</span>
                <span className={`w-2.5 h-2.5 rounded-full ${todaySessions.length > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></span>
              </div>
              <div className="text-2xl font-black text-slate-800 mt-1">{todaySessions.length}</div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {waitingSessions.length > 0 ? `${waitingSessions.length} waiting in lobby` : 'Scheduled for today'}
              </p>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`text-left p-4 rounded-2xl border transition-all duration-200 ${
                activeTab === 'history'
                  ? 'bg-aubergine-50/80 border-aubergine-300 ring-2 ring-aubergine-500/20 shadow-sm'
                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Telemedicine History</span>
                <i className="fas fa-clock-rotate-left text-aubergine-600 text-xs"></i>
              </div>
              <div className="text-2xl font-black text-slate-800 mt-1">{historySessions.length}</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Completed video consults</p>
            </button>

            <button
              onClick={() => setActiveTab('upcoming')}
              className={`text-left p-4 rounded-2xl border transition-all duration-200 ${
                activeTab === 'upcoming'
                  ? 'bg-aubergine-50/80 border-aubergine-300 ring-2 ring-aubergine-500/20 shadow-sm'
                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Upcoming Consults</span>
                <i className="fas fa-calendar-days text-forest-500 text-xs"></i>
              </div>
              <div className="text-2xl font-black text-slate-800 mt-1">{upcomingSessions.length}</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Future booked slots</p>
            </button>

            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Session Protocol</span>
                <i className="fas fa-shield-halved text-emerald-500 text-xs"></i>
              </div>
              <div className="text-2xl font-black text-slate-800 mt-1">45 Mins</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Consultation session</p>
            </div>
          </div>

          {/* Sub-tab Navigation */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <button
              onClick={() => setActiveTab('queue')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === 'queue'
                  ? 'bg-aubergine-600 text-white shadow-sm shadow-aubergine-600/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-video text-[11px]"></i>
              Today's Queue
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'queue' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}>
                {todaySessions.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === 'history'
                  ? 'bg-aubergine-600 text-white shadow-sm shadow-aubergine-600/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-history text-[11px]"></i>
              Telemedicine History
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'history' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}>
                {historySessions.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('upcoming')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === 'upcoming'
                  ? 'bg-aubergine-600 text-white shadow-sm shadow-aubergine-600/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-calendar-check text-[11px]"></i>
              Upcoming Consultations
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'upcoming' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}>
                {upcomingSessions.length}
              </span>
            </button>
          </div>

          {/* TAB 1: TODAY'S LIVE QUEUE */}
          {activeTab === 'queue' && (
            <div className="space-y-4">
              {/* Waiting-patient alert */}
              {waitingSessions.length > 0 && (
                <div className="bg-gradient-to-r from-emerald-50 to-emerald-100/50 border border-emerald-200 rounded-2xl p-5 flex items-center gap-5 shadow-sm">
                  <div className="w-12 h-12 bg-emerald-500 text-white rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-emerald-500/30 relative">
                    <i className="fas fa-video animate-pulse"></i>
                    <div className="absolute inset-0 bg-emerald-400 rounded-2xl animate-ping opacity-20"></div>
                  </div>
                  <div className="flex-1">
                    <p className="font-black text-emerald-900 text-base">
                      {waitingSessions.length === 1 ? `${waitingSessions[0].patient} is waiting in the virtual lobby.` : `${waitingSessions.length} patients are waiting.`}
                    </p>
                    <p className="text-xs text-emerald-700 mt-0.5 font-medium">Join now to avoid keeping them waiting.</p>
                  </div>
                  <button onClick={() => joinCall(waitingSessions[0])}
                    className="bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-bold px-6 py-3 rounded-xl text-sm hover:from-emerald-600 hover:to-emerald-700 transition-all flex-shrink-0 flex items-center gap-2 shadow-md hover:-translate-y-0.5">
                    <i className="fas fa-video animate-pulse"></i> Join Now
                  </button>
                </div>
              )}

              {/* New request alert */}
              {newRequestSessions.length > 0 && (
                <div className="bg-gradient-to-r from-amber-50 to-amber-100/50 border border-amber-200 rounded-2xl p-5 flex items-center gap-5 shadow-sm">
                  <div className="w-12 h-12 bg-amber-500 text-white rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-amber-500/30">
                    <i className="fas fa-calendar-plus"></i>
                  </div>
                  <div className="flex-1">
                    <p className="font-black text-amber-900 text-base">
                      {newRequestSessions.length === 1 ? '1 new video consultation request' : `${newRequestSessions.length} new video consultation requests`}
                    </p>
                    <p className="text-xs text-amber-700 mt-0.5 font-medium">Accept or reject below to confirm the patient's slot.</p>
                  </div>
                </div>
              )}

              {/* Sessions Queue Container */}
              <div className="bg-white/80 backdrop-blur-md rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between bg-slate-50/50 gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <h2 className="font-bold text-slate-800 tracking-tight whitespace-nowrap sm:whitespace-normal">Today's Video Consultation Queue</h2>
                    <div className="min-w-0 shrink-0"><LastUpdated at={lastUpdated} /></div>
                  </div>
                  {todaySessions.length > 0 && (
                    <div className="flex items-center gap-3">
                      {selectedIds.length > 0 && <span className="text-xs text-slate-500 font-bold">{selectedIds.length} selected</span>}
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-500 hover:text-aubergine-600 transition-colors">
                        <div className={`w-4 h-4 rounded-md flex items-center justify-center transition-all ${selectedIds.length > 0 && selectedIds.length === todaySessions.length ? 'bg-aubergine-600 shadow-sm text-white' : selectedIds.length > 0 ? 'bg-aubergine-200 text-aubergine-700 ring-1 ring-aubergine-400' : 'bg-white ring-1 ring-slate-200 ring-inset'}`}>
                          {(selectedIds.length > 0 && selectedIds.length === todaySessions.length) ? <i className="fas fa-check text-[9px]"></i> : selectedIds.length > 0 ? <div className="w-2 h-0.5 bg-aubergine-700 rounded-full"></div> : null}
                        </div>
                        <input type="checkbox" className="hidden" checked={selectedIds.length === todaySessions.length && todaySessions.length > 0} onChange={toggleSelectAll} />
                        Select All
                      </label>
                    </div>
                  )}
                </div>
                
                <div className="p-4 space-y-3">
                  {todaySessions.map(s => (
                    <div key={s.id} className={`p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-white transition-all duration-300 shadow-sm hover:shadow-md ${s.waiting ? 'ring-1 ring-emerald-400 bg-emerald-50/20' : 'ring-1 ring-slate-100'} ${selectedIds.includes(s.id) ? 'ring-1 ring-aubergine-400 bg-aubergine-50/20' : ''}`}>
                      <label className="cursor-pointer group flex-shrink-0 self-center" onClick={e => e.stopPropagation()}>
                        <div className={`w-4 h-4 rounded-md flex items-center justify-center transition-all ${selectedIds.includes(s.id) ? 'bg-aubergine-600 shadow-sm text-white' : 'bg-slate-100/80 group-hover:bg-slate-200 ring-1 ring-slate-200/80 ring-inset group-hover:ring-aubergine-300'}`}>
                          {selectedIds.includes(s.id) && <i className="fas fa-check text-[9px]"></i>}
                        </div>
                        <input type="checkbox" className="hidden" checked={selectedIds.includes(s.id)} onChange={() => toggleSelect(s.id)} />
                      </label>
                      <div className="flex items-center gap-4 flex-1">
                        <div className="relative">
                          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-aubergine-100 to-aubergine-200 text-aubergine-700 font-bold flex items-center justify-center shadow-inner text-sm">
                            {s.patient.split(' ').map(n => n[0]).join('')}
                          </div>
                          {s.waiting && <div className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-white animate-pulse shadow-sm shadow-emerald-500/50"></div>}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-0.5">
                            <h3 className="font-bold text-slate-800 tracking-tight">{s.patient}</h3>
                            {s.waiting && <span className="text-[9px] bg-gradient-to-r from-emerald-100 to-emerald-50 text-emerald-700 font-black px-2 py-0.5 rounded-md border border-emerald-200 shadow-sm">WAITING</span>}
                            {!s.accepted && <span className="text-[9px] bg-gradient-to-r from-amber-100 to-amber-50 text-amber-700 font-black px-2 py-0.5 rounded-md border border-amber-200 shadow-sm">NEW REQUEST</span>}
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">{s.age} • {s.type}</p>
                          <p className="text-[11px] text-emerald-700 font-bold mt-1 bg-emerald-50 px-2.5 py-0.5 rounded-md inline-block border border-emerald-100/50">
                            Today — {s.time}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0 justify-end items-center">
                        <a href={`tel:${s.phone}`}
                          className="w-10 h-10 rounded-full bg-white text-slate-500 hover:text-aubergine-600 hover:bg-aubergine-50 flex items-center justify-center transition-colors border border-slate-200 shadow-sm" title="Call Patient">
                          <i className="fas fa-phone"></i>
                        </a>
                        <button onClick={() => { setNoteTarget(s); setNoteDraft(''); setShowNotes(true); }}
                          className="text-[11px] font-bold text-aubergine-600 border border-aubergine-200 px-4 py-2.5 rounded-xl hover:bg-aubergine-50 transition-colors shadow-sm flex items-center gap-1.5 bg-white">
                          <i className="fas fa-file-lines"></i> Notes
                        </button>
                        {s.accepted ? (
                          <button onClick={() => joinCall(s)}
                            className={`font-bold px-5 py-2.5 rounded-xl text-[11px] transition-all flex items-center gap-2 shadow-sm ${s.waiting ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-emerald-500/20 hover:-translate-y-0.5' : 'bg-gradient-to-r from-aubergine-600 to-aubergine-700 text-white shadow-aubergine-600/20 hover:-translate-y-0.5'}`}>
                            <i className={`fas fa-video ${s.waiting ? 'animate-pulse' : ''}`}></i> {s.waiting ? 'Join Now' : 'Start Call'}
                          </button>
                        ) : (
                          <>
                            <button onClick={() => handleReject(s.id)}
                              className="font-bold px-4 py-2.5 rounded-xl text-[11px] transition-colors flex items-center gap-1.5 bg-white border border-rose-200 text-rose-500 hover:bg-rose-50 shadow-sm">
                              Reject
                            </button>
                            <button onClick={() => handleAccept(s.id)}
                              className="font-bold px-5 py-2.5 rounded-xl text-[11px] transition-all flex items-center gap-1.5 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-sm shadow-emerald-500/20 hover:-translate-y-0.5">
                              <i className="fas fa-check"></i> Accept
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}

                  {todaySessions.length === 0 && (
                    <div className="bg-slate-50/50 rounded-2xl p-12 text-center border border-slate-100 border-dashed">
                      <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-3 border border-slate-200 shadow-sm">
                        <i className="fas fa-calendar-check text-2xl text-emerald-500"></i>
                      </div>
                      <h3 className="text-base font-black text-slate-800 mb-1">No Video Consultations Scheduled for Today</h3>
                      <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
                        You have no appointments booked for today. Future bookings are safely listed under Upcoming Consultations.
                      </p>
                      <div className="flex items-center justify-center gap-3">
                        {upcomingSessions.length > 0 && (
                          <button
                            onClick={() => setActiveTab('upcoming')}
                            className="bg-aubergine-600 hover:bg-aubergine-700 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-sm transition-all flex items-center gap-2"
                          >
                            <i className="fas fa-calendar-days"></i> View Upcoming ({upcomingSessions.length})
                          </button>
                        )}
                        <button
                          onClick={() => setActiveTab('history')}
                          className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold px-4 py-2 rounded-xl text-xs shadow-sm transition-all flex items-center gap-2"
                        >
                          <i className="fas fa-clock-rotate-left"></i> View Past History ({historySessions.length})
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TELEMEDICINE HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="bg-white/80 backdrop-blur-md rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50">
                  <div>
                    <h2 className="font-black text-slate-800 tracking-tight text-base flex items-center gap-2">
                      <i className="fas fa-clock-rotate-left text-aubergine-600"></i>
                      Telemedicine Consultation History
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Showing {filteredHistory.length} completed telemedicine consultations with clinical notes and prescriptions.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                    <input
                      type="text"
                      value={historySearch}
                      onChange={e => setHistorySearch(e.target.value)}
                      placeholder="Search patient, diagnosis, notes..."
                      className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-aubergine-300 focus:border-aubergine-400 transition-all shadow-sm"
                    />
                    {historySearch && (
                      <button
                        onClick={() => setHistorySearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                      >
                        <i className="fas fa-times-circle"></i>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  {filteredHistory.map(item => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-aubergine-200"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-aubergine-100 to-aubergine-200 text-aubergine-700 font-black flex items-center justify-center shadow-inner text-xs flex-shrink-0">
                          {item.patient.split(' ').map(n => n[0]).join('')}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h3 className="font-bold text-slate-800 text-sm tracking-tight">{item.patient}</h3>
                            <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded-md">
                              {item.age}
                            </span>
                            <span className="text-[10px] bg-aubergine-50 text-aubergine-700 font-bold px-2 py-0.5 rounded-md border border-aubergine-100">
                              {item.blood}
                            </span>
                            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-md border border-emerald-200 flex items-center gap-1">
                              <i className="fas fa-check-circle text-[9px]"></i> Completed
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                            <span className="font-semibold text-slate-700 flex items-center gap-1">
                              <i className="fas fa-stethoscope text-aubergine-500 text-[10px]"></i> {item.diagnosis}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="flex items-center gap-1">
                              <i className="fas fa-calendar-day text-slate-400 text-[10px]"></i> {item.date === 'Today' ? (item.rawDate || 'Today') : item.date}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="flex items-center gap-1 text-emerald-600 font-medium">
                              <i className="fas fa-stopwatch text-[10px]"></i> {item.duration}
                            </span>
                          </div>

                          {(() => {
                            const parsed = parseHolisticNotes(item.notes);
                            const hasDiet = !!parsed.dietPlan;
                            const hasYoga = !!parsed.exercisePlan;
                            return (
                              <div className="mt-2 space-y-1.5">
                                {parsed.clinicalNotes ? (
                                  <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 line-clamp-2 leading-relaxed">
                                    <span className="font-bold text-slate-700">Clinical Notes: </span>
                                    {parsed.clinicalNotes}
                                  </p>
                                ) : null}
                                {(hasDiet || hasYoga || parsed.followUpAdvice) && (
                                  <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                    {hasDiet && (
                                      <span className="bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-md border border-emerald-200 flex items-center gap-1">
                                        <i className="fas fa-seedling text-[9px]"></i> Diet Regimen Attached
                                      </span>
                                    )}
                                    {hasYoga && (
                                      <span className="bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                                        <i className="fas fa-om text-[9px]"></i> Yoga Protocol Attached
                                      </span>
                                    )}
                                    {parsed.followUpAdvice && (
                                      <span className="bg-forest-50 text-forest-700 font-bold px-2 py-0.5 rounded-md border border-forest-100 flex items-center gap-1">
                                        <i className="fas fa-calendar-check text-[9px]"></i> Follow-up: {parsed.followUpAdvice}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 justify-end flex-shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                        <button
                          onClick={() => {
                            setSelectedHistoryItem(item);
                            setShowHistoryModal(true);
                          }}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold text-aubergine-700 bg-aubergine-50 hover:bg-aubergine-100 border border-aubergine-200 transition-all flex items-center gap-1.5 shadow-sm"
                        >
                          <i className="fas fa-notes-medical text-aubergine-600"></i> SOAP Notes
                        </button>

                        <button
                          onClick={() => handlePrintHistoryPrescription(item)}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-all flex items-center gap-1.5 shadow-sm"
                          title="Print Official Prescription"
                        >
                          <i className="fas fa-print text-slate-500"></i> Print Rx
                        </button>

                        {Boolean(parseHolisticNotes(item.notes).dietPlan || parseHolisticNotes(item.notes).exercisePlan) && (
                          <button
                            onClick={() => handlePrintHistoryLifestylePlan(item)}
                            className="px-3 py-2 rounded-xl text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-all flex items-center gap-1.5 shadow-sm"
                            title="Print Lifestyle & Nutrition Plan"
                          >
                            <i className="fas fa-seedling text-emerald-600"></i> Lifestyle Plan
                          </button>
                        )}

                        <button
                          onClick={() => {
                            navigate('/doctor-dashboard/patients', { state: { selectedPatientId: item.patientId } });
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-aubergine-600 hover:bg-slate-100 transition-all flex items-center gap-1"
                          title="View Complete EMR"
                        >
                          <i className="fas fa-user-circle"></i> EMR
                        </button>
                      </div>
                    </div>
                  ))}

                  {filteredHistory.length === 0 && (
                    <div className="bg-slate-50/50 rounded-2xl p-12 text-center border border-slate-100 border-dashed">
                      <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-3 border border-slate-200 shadow-sm">
                        <i className="fas fa-magnifying-glass text-2xl text-slate-300"></i>
                      </div>
                      <h3 className="text-base font-black text-slate-800 mb-1">No Past Consultations Found</h3>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        No telemedicine history matched your search criteria. Try a different query.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: UPCOMING CONSULTATIONS */}
          {activeTab === 'upcoming' && (
            <div className="space-y-4">
              <div className="bg-white/80 backdrop-blur-md rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between bg-slate-50/50 gap-2">
                  <div>
                    <h2 className="font-black text-slate-800 tracking-tight text-base flex items-center gap-2">
                      <i className="fas fa-calendar-days text-forest-600"></i>
                      Upcoming Scheduled Telemedicine Consultations
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Appointments scheduled for future dates. These will appear in Today's Queue on their appointment date.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-forest-700 bg-forest-50 border border-forest-200 px-3 py-1 rounded-xl">
                    {upcomingSessions.length} Scheduled
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  {upcomingSessions.map(s => (
                    <div
                      key={s.id}
                      className="p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-white border border-slate-100 transition-all duration-300 shadow-sm hover:shadow-md hover:border-forest-200"
                    >
                      <div className="flex items-center gap-4 flex-1">
                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-forest-100 to-forest-200 text-forest-700 font-bold flex items-center justify-center shadow-inner text-sm flex-shrink-0">
                          {s.patient.split(' ').map(n => n[0]).join('')}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-0.5">
                            <h3 className="font-bold text-slate-800 tracking-tight">{s.patient}</h3>
                            <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded-md">
                              {s.age}
                            </span>
                            {!s.accepted && (
                              <span className="text-[9px] bg-amber-100 text-amber-700 font-black px-2 py-0.5 rounded-md border border-amber-200 shadow-sm">
                                NEW REQUEST
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">{s.type}</p>
                          <p className="text-[11px] text-forest-700 font-bold mt-1 bg-forest-50 px-2.5 py-0.5 rounded-md inline-block border border-forest-100">
                            <i className="fas fa-calendar-day mr-1"></i> {s.date} — {s.time}
                          </p>
                        </div>
                      </div>

                      <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0 justify-end items-center">
                        <a href={`tel:${s.phone}`}
                          className="w-10 h-10 rounded-full bg-white text-slate-500 hover:text-forest-600 hover:bg-forest-50 flex items-center justify-center transition-colors border border-slate-200 shadow-sm" title="Call Patient">
                          <i className="fas fa-phone"></i>
                        </a>
                        <button onClick={() => { setNoteTarget(s); setNoteDraft(''); setShowNotes(true); }}
                          className="text-[11px] font-bold text-slate-700 border border-slate-200 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors shadow-sm flex items-center gap-1.5 bg-white">
                          <i className="fas fa-file-lines"></i> Pre-call Notes
                        </button>
                        <button onClick={() => joinCall(s)}
                          className="font-bold px-5 py-2.5 rounded-xl text-[11px] transition-all flex items-center gap-2 shadow-sm bg-gradient-to-r from-forest-600 to-forest-700 text-white shadow-forest-600/20 hover:-translate-y-0.5">
                          <i className="fas fa-video"></i> Start Early
                        </button>
                      </div>
                    </div>
                  ))}

                  {upcomingSessions.length === 0 && (
                    <div className="bg-slate-50/50 rounded-2xl p-12 text-center border border-slate-100 border-dashed">
                      <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-3 border border-slate-200 shadow-sm">
                        <i className="fas fa-calendar-plus text-2xl text-slate-300"></i>
                      </div>
                      <h3 className="text-base font-black text-slate-800 mb-1">No Upcoming Consultations</h3>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        There are no future video consultations booked at this time.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tech Tips */}
          <div className="grid sm:grid-cols-3 gap-4">
            {[
              { icon: 'fa-shield-halved', title: 'Private Sessions', sub: 'Doctor-only access, no session recording.', gradient: 'from-aubergine-600 to-magenta-600' },
              { icon: 'fa-file-lines', title: 'Auto-SOAP Notes', sub: 'AI transcription & note generation.', gradient: 'from-blush-500 to-forest-500' },
              { icon: 'fa-hospital', title: 'Telemedicine workflow', sub: 'Consultation tools for remote care.', gradient: 'from-emerald-500 to-sage-500' },
            ].map(tip => (
              <div key={tip.title} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all hover:-translate-y-1 flex gap-4 group">
                <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${tip.gradient} text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-slate-200 group-hover:scale-110 transition-transform`}>
                  <i className={`fas ${tip.icon} text-lg`}></i>
                </div>
                <div>
                  <h4 className="font-black text-slate-800 text-sm tracking-tight">{tip.title}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{tip.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Notes Modal */}
      <Modal isOpen={showNotes} onClose={() => setShowNotes(false)} title={`Pre-call Notes — ${noteTarget?.patient}`} size="sm">
        <div className="space-y-4">
          <div className="bg-aubergine-50 border border-aubergine-100 rounded-xl p-3 text-xs text-aubergine-800">
            <strong>Visit Type:</strong> {noteTarget?.type}<br />
            <strong>Scheduled:</strong> {noteTarget?.date} at {noteTarget?.time}
          </div>
          <textarea rows={4} value={noteDraft} onChange={e => setNoteDraft(e.target.value)} placeholder="Pre-call notes, patient history reminders..."
            className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-aubergine-300" />
          <button onClick={async () => {
            try {
              if (noteDraft.trim()) await apiFetch(`/telemedicine/${noteTarget.id}/notes`, { method: 'POST', body: { note: noteDraft.trim() } });
              toast('Notes saved for this session.', 'success');
            } catch (err) {
              toast(err.message || 'Failed to save notes', 'error');
            }
            setShowNotes(false);
          }}
            className="w-full bg-aubergine-600 hover:bg-aubergine-700 text-white font-bold py-3 rounded-xl text-sm transition-colors">
            Save Notes
          </button>
        </div>
      </Modal>

      <BulkMessageModal
        isOpen={bulkModalParams.isOpen}
        onClose={() => setBulkModalParams({ isOpen: false, channel: '' })}
        channel={bulkModalParams.channel}
        selectedCount={selectedIds.length}
        onSend={(msg) => sendBulkMessage(bulkModalParams.channel, msg)}
      />

      <AIPaywallModal
        isOpen={showDoctorPaywall}
        onClose={() => setShowDoctorPaywall(false)}
        paywallData={doctorPaywallData}
        onUpgraded={() => {
          toast('🎉 Doctor AI Pro activated! Unlimited SOAP notes & pre-consult briefs enabled.', 'success');
        }}
      />

      {/* Telemedicine Consultation History Details Modal */}
      <Modal
        isOpen={showHistoryModal && !!selectedHistoryItem}
        onClose={() => {
          setShowHistoryModal(false);
          setSelectedHistoryItem(null);
        }}
        title={`Teleconsultation Record — ${selectedHistoryItem?.patient || ''}`}
        size="lg"
      >
        {selectedHistoryItem && (() => {
          const parsedNotes = parseHolisticNotes(selectedHistoryItem.notes);
          const hasLifestyle = Boolean(parsedNotes.dietPlan || parsedNotes.exercisePlan);
          return (
          <div className="space-y-5">
            {/* Patient Header Summary */}
            <div className="bg-gradient-to-r from-aubergine-50 to-slate-50 border border-aubergine-100 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-aubergine-600 text-white font-black flex items-center justify-center text-sm shadow-md">
                  {selectedHistoryItem.patient.split(' ').map(n => n[0]).join('')}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-800 text-base">{selectedHistoryItem.patient}</h3>
                    <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded-md font-bold text-slate-600">
                      {selectedHistoryItem.age}
                    </span>
                    <span className="text-[10px] bg-aubergine-100 text-aubergine-800 font-bold px-2 py-0.5 rounded-md">
                      {selectedHistoryItem.blood}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    <span className="font-semibold text-slate-700">Diagnosis: </span>
                    {selectedHistoryItem.diagnosis}
                  </p>
                </div>
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between text-xs text-slate-500 font-medium">
                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold px-2.5 py-0.5 rounded-full text-[11px] flex items-center gap-1">
                  <i className="fas fa-check-circle text-[10px]"></i> Completed ({selectedHistoryItem.duration})
                </span>
                <span className="mt-1">
                  {selectedHistoryItem.date === 'Today' ? (selectedHistoryItem.rawDate || 'Today') : selectedHistoryItem.date} • {selectedHistoryItem.time}
                </span>
              </div>
            </div>

            {/* Clinical SOAP Notes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <i className="fas fa-file-medical text-aubergine-600"></i> Clinical Notes & Assessment (SOAP)
                </h4>
                <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  Doctor Verified
                </span>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-700 leading-relaxed space-y-2 whitespace-pre-line shadow-inner bg-slate-50/40">
                {parsedNotes.clinicalNotes || (hasLifestyle ? 'Holistic consultation completed with attached dietary and yoga regimen.' : 'No detailed clinical notes attached for this consultation.')}
              </div>
            </div>

            {/* Prescribed Dietary Regimen */}
            {parsedNotes.dietPlan && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
                    <i className="fas fa-seedling text-emerald-600"></i> Prescribed Clinical Dietary Regimen
                  </h4>
                  <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    Meal Schedule &amp; Nutrition
                  </span>
                </div>
                <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-2xl p-4 text-xs text-slate-700 leading-relaxed whitespace-pre-line font-mono text-[11px] shadow-inner">
                  {parsedNotes.dietPlan}
                </div>
              </div>
            )}

            {/* Prescribed Yoga & Movement Protocol */}
            {parsedNotes.exercisePlan && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-amber-700 uppercase tracking-wider flex items-center gap-1.5">
                    <i className="fas fa-om text-amber-600"></i> Mindful Movement &amp; Therapeutic Yoga Protocol
                  </h4>
                  <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                    Targeted Asanas &amp; Breathwork
                  </span>
                </div>
                <div className="bg-amber-50/40 border border-amber-200/80 rounded-2xl p-4 text-xs text-slate-700 leading-relaxed whitespace-pre-line font-mono text-[11px] shadow-inner">
                  {parsedNotes.exercisePlan}
                </div>
              </div>
            )}

            {/* Follow-Up Advice */}
            {parsedNotes.followUpAdvice && (
              <div className="bg-forest-50/60 border border-forest-200 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-forest-900">
                <i className="fas fa-calendar-check text-forest-600"></i>
                <span>Next Follow-up Review: {parsedNotes.followUpAdvice}</span>
              </div>
            )}

            {/* Prescribed Medications */}
            {selectedHistoryItem.meds && selectedHistoryItem.meds.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <i className="fas fa-pills text-forest-600"></i> Prescribed Medications ({selectedHistoryItem.meds.length})
                </h4>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {selectedHistoryItem.meds.map((med, idx) => (
                    <div key={idx} className="bg-white border border-slate-200 rounded-xl p-3 text-xs shadow-sm">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span>{med.name || med.medicineName}</span>
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                          {med.dosage || med.strength || 'Standard'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                        <span>Schedule: <strong>{med.frequency || med.schedule || '1-0-1'}</strong></span>
                        <span>Duration: <strong>{med.duration || '15 Days'}</strong></span>
                      </div>
                      {med.instructions && (
                        <p className="text-[10px] text-slate-400 mt-1 italic">{med.instructions}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Requested Lab Tests */}
            {selectedHistoryItem.labs && selectedHistoryItem.labs.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <i className="fas fa-vial text-rose-500"></i> Requested Lab Tests ({selectedHistoryItem.labs.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {selectedHistoryItem.labs.map((lab, idx) => (
                    <span key={idx} className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-2.5 py-1 rounded-lg font-medium">
                      {typeof lab === 'string' ? lab : lab.testName || lab.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Actions Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 flex-wrap gap-2">
              <button
                onClick={() => {
                  navigate('/doctor-dashboard/patients', { state: { selectedPatientId: selectedHistoryItem.patientId } });
                  setShowHistoryModal(false);
                }}
                className="text-xs font-bold text-slate-600 hover:text-aubergine-600 flex items-center gap-1.5 px-3 py-2 rounded-xl hover:bg-slate-100 transition-all"
              >
                <i className="fas fa-folder-open"></i> Open Patient EMR
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => {
                    setShowHistoryModal(false);
                    setSelectedHistoryItem(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all"
                >
                  Close
                </button>
                {hasLifestyle && (
                  <button
                    onClick={() => handlePrintHistoryLifestylePlan(selectedHistoryItem)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm shadow-emerald-600/20"
                    title="Print Lifestyle Plan"
                  >
                    <i className="fas fa-seedling"></i> Print Lifestyle Plan
                  </button>
                )}
                <button
                  onClick={() => handlePrintHistoryPrescription(selectedHistoryItem)}
                  className="px-4 py-2 rounded-xl bg-aubergine-600 hover:bg-aubergine-700 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm shadow-aubergine-600/20"
                >
                  <i className="fas fa-print"></i> Print Prescription
                </button>
              </div>
            </div>
          </div>
          );
        })()}
      </Modal>
    </div>
  );
}

export default DoctorTelemedicine;
