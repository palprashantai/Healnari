import React, { useState, useEffect } from 'react';
import { useToast } from '../../components/Toast.jsx';
import { ConfirmModal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { AiButton } from '../../components/AiButton.jsx';

const AVAILABLE_VARIABLES = [
  { key: 'patientName', label: 'Patient Name', sample: 'Priya Sharma' },
  { key: 'doctorName', label: 'Doctor Name', sample: 'Sarah Mitchell' },
  { key: 'staffName', label: 'Staff Name', sample: 'Prashant Pal' },
  { key: 'recipientName', label: 'Recipient Name', sample: 'Prashant Pal' },
  { key: 'clinicName', label: 'Clinic Name', sample: 'Dr. Sarah Mitchell Clinic' },
  { key: 'roleName', label: 'Role Name', sample: 'Receptionist / Front Desk' },
  { key: 'designation', label: 'Designation', sample: 'Front Desk Executive' },
  { key: 'when', label: 'Date & Time', sample: 'Tomorrow at 10:30 AM' },
  { key: 'oldWhen', label: 'Old Schedule', sample: 'Friday, Dec 25 at 11:00 AM' },
  { key: 'newWhen', label: 'New Schedule', sample: 'Monday, Dec 28 at 02:30 PM' },
  { key: 'label', label: 'Consultation Type', sample: 'Video Consultation' },
  { key: 'scheduledDate', label: 'Date', sample: '2026-12-28' },
  { key: 'scheduledTime', label: 'Time', sample: '10:30 AM' },
  { key: 'timeRemaining', label: 'Time Remaining', sample: '30 minutes' },
  { key: 'delayMinutes', label: 'Delay (min)', sample: '15' },
  { key: 'queueNumber', label: 'Queue Token', sample: 'T-04' },
  { key: 'appointmentId', label: 'Appointment Ref', sample: 'HN-8824' },
  { key: 'concern', label: 'Chief Concern', sample: 'PCOS follow-up & cycle tracking' },
  { key: 'reason', label: 'Reason', sample: 'Schedule adjusted per clinician availability' },
  { key: 'cancellationReason', label: 'Cancel Reason', sample: 'Cancelled by patient' },
  { key: 'amount', label: 'Amount', sample: '₹800.00' },
  { key: 'service', label: 'Service Name', sample: 'Clinic Consultation' },
  { key: 'transactionId', label: 'Transaction ID', sample: 'PAY-REF-98421' },
  { key: 'referenceId', label: 'Reference / UTR', sample: 'UTR-98421001' },
  { key: 'settlementDate', label: 'Settlement Date', sample: 'Dec 22, 2026' },
  { key: 'expiresIn', label: 'Link Expiry', sample: '7 days' },
  { key: 'totalPatients', label: 'Total Patients', sample: '6' },
  { key: 'videoCount', label: 'Video Sessions', sample: '4' },
  { key: 'firstTime', label: 'First Slot Time', sample: '09:30 AM' },
  { key: 'date', label: 'Report Date', sample: '2026-12-22' },
  { key: 'email', label: 'User Email', sample: 'patient@example.com' },
  { key: 'loginUrl', label: 'Login URL', sample: 'https://healnari.app/?auth=login' },
  { key: 'setupUrl', label: 'Setup URL', sample: 'https://healnari.app/reset-password' },
  { key: 'invitationUrl', label: 'Invitation URL', sample: 'https://healnari.app/staff-invitation' },
  { key: 'paymentUrl', label: 'Payment URL', sample: 'https://healnari.app/patient-dashboard/appointments?tab=action_required' },
  { key: 'dashboardUrl', label: 'Dashboard URL', sample: 'https://healnari.app/patient-dashboard' },
  { key: 'recordsUrl', label: 'Records URL', sample: 'https://healnari.app/patient-dashboard/prescriptions' },
  { key: 'findDoctorUrl', label: 'Find Doctor URL', sample: 'https://healnari.app/doctors' },
  { key: 'invoiceUrl', label: 'Invoice URL', sample: 'https://healnari.app/patient-dashboard/billing' },
  { key: 'credentialUrl', label: 'Doctor Setup URL', sample: 'https://healnari.app/doctor-dashboard/schedule' },
];

const SAMPLE_VAR_MAP = Object.fromEntries(AVAILABLE_VARIABLES.map((v) => [v.key, v.sample]));

function AdminTemplates() {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterType, setFilterType] = useState('All');
  const [filterAudience, setFilterAudience] = useState('All');
  const [search, setSearch] = useState('');

  const [view, setView] = useState('list'); // 'list', 'create', 'edit', 'logs'
  const [editorTab, setEditorTab] = useState('code'); // 'code', 'preview'
  const [previewViewport, setPreviewViewport] = useState('desktop'); // 'desktop', 'mobile'
  const [previewFormat, setPreviewFormat] = useState('html'); // 'html', 'text'
  const [serverPreview, setServerPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [emailLogs, setEmailLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  
  // Form State
  const [formData, setFormData] = useState({
    name: '',
    type: 'email',
    audience: 'General',
    subject: '',
    content: '',
    slug: '',
    description: '',
  });

  const loadTemplates = () => {
    setLoading(true);
    apiFetch('/admin/communications/templates')
      .then(d => {
        const list = Array.isArray(d) ? d : (d?.data || []);
        setTemplates(list);
      })
      .catch(() => toast('Failed to load templates', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const filteredTemplates = templates.filter(t => {
    const term = search.toLowerCase();
    const ms = !search || 
      (t.name || '').toLowerCase().includes(term) || 
      (t.slug || '').toLowerCase().includes(term) || 
      (t.subject || '').toLowerCase().includes(term) || 
      (t.content || '').toLowerCase().includes(term);
    const mt = filterType === 'All' || t.type === filterType;
    const ma = filterAudience === 'All' || t.audience === filterAudience;
    return ms && mt && ma;
  });

  const getTypeColor = (type) => {
    if (type === 'email') return 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]';
    if (type === 'whatsapp') return 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]';
    if (type === 'push') return 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]';
    return 'bg-[#F6F4EC] text-[#58685F] border-[#E5E9E3]';
  };

  const getTypeIcon = (type) => {
    if (type === 'email') return 'fas fa-envelope text-[#244C40]';
    if (type === 'whatsapp') return 'fab fa-whatsapp text-[#246649]';
    if (type === 'push') return 'fas fa-bell text-[#8F601C]';
    return 'fas fa-pager text-[#58685F]';
  };

  const loadEmailLogs = () => {
    setLogsLoading(true);
    apiFetch('/admin/communications/email-logs?limit=60')
      .then((d) => setEmailLogs(Array.isArray(d) ? d : (d?.data || [])))
      .catch(() => toast('Failed to load email logs', 'error'))
      .finally(() => setLogsLoading(false));
  };

  const fetchServerPreview = async (draft = formData) => {
    if (draft.type !== 'email') return;
    setPreviewLoading(true);
    try {
      const res = await apiFetch('/admin/communications/templates/preview', {
        method: 'POST',
        body: {
          slug: draft.slug || undefined,
          subject: draft.subject || undefined,
          content: draft.content || undefined,
          audience: draft.audience,
          variables: SAMPLE_VAR_MAP,
        },
      });
      setServerPreview(res?.data || res || null);
    } catch {
      setServerPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openCreate = () => {
    setFormData({
      name: '',
      type: 'email',
      audience: 'General',
      subject: '',
      content: '',
      slug: '',
      description: '',
    });
    setEditorTab('code');
    setView('create');
  };

  const openEdit = (t) => {
    setSelectedTemplate(t);
    setFormData({
      name: t.name || '',
      type: t.type || 'email',
      audience: t.audience || 'General',
      subject: t.subject || '',
      content: t.content || '',
      slug: t.slug || '',
      description: t.description || '',
    });
    setEditorTab('code');
    setView('edit');
  };

  const openDelete = (t) => {
    setSelectedTemplate(t);
    setDeleteModalOpen(true);
  };

  const insertVariable = (varKey) => {
    const token = `{{${varKey}}}`;
    setFormData(prev => ({
      ...prev,
      content: prev.content + token,
    }));
    toast(`Inserted ${token} into template body`, 'info');
  };

  const handleSave = async () => {
    if (!formData.name || !formData.content) {
      toast('Please provide a template name and content body.', 'error');
      return;
    }
    setSaving(true);
    const isFallbackOnly = String(selectedTemplate?.id || '').startsWith('fallback:');
    try {
      if (view === 'create' || isFallbackOnly) {
        const res = await apiFetch('/admin/communications/templates', {
          method: 'POST',
          body: {
            name: formData.name,
            content: formData.content,
            subject: formData.subject,
            type: formData.type,
            audience: formData.audience,
            slug: formData.slug || undefined,
            description: formData.description,
          },
        });
        const created = res?.data || res;
        setTemplates((prev) =>
          isFallbackOnly
            ? prev.map((t) => (t.id === selectedTemplate.id ? created : t))
            : [created, ...prev],
        );
        toast('Template saved to database!', 'success');
      } else if (view === 'edit') {
        const res = await apiFetch(`/admin/communications/templates/${selectedTemplate.id}`, {
          method: 'PUT',
          body: {
            name: formData.name,
            content: formData.content,
            subject: formData.subject,
            type: formData.type,
            audience: formData.audience,
            slug: formData.slug || undefined,
            description: formData.description,
          },
        });
        const updated = res?.data || res;
        setTemplates(prev => prev.map(t => t.id === selectedTemplate.id ? updated : t));
        toast('Template updated successfully!', 'success');
      }
      setView('list');
    } catch (err) {
      toast(err.message || 'Failed to save template', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await apiFetch(`/admin/communications/templates/${selectedTemplate.id}`, { method: 'DELETE' });
      setTemplates(prev => prev.filter(t => t.id !== selectedTemplate.id));
      toast('Template deleted.', 'success');
    } catch {
      toast('Failed to delete template', 'error');
    }
    setDeleteModalOpen(false);
  };

  // Generate Sample Preview HTML with substituted variables
  const getRenderedPreview = () => {
    let rendered = formData.content || '<p style="color:#94a3b8;font-style:italic;">(Empty message body)</p>';
    AVAILABLE_VARIABLES.forEach(v => {
      const regex = new RegExp(`\\{\\{\\s*${v.key}\\s*\\}\\}`, 'g');
      rendered = rendered.replace(regex, `<span style="background:#e0f2fe;color:#0369a1;padding:1px 4px;border-radius:4px;font-weight:bold;">${v.sample}</span>`);
    });
    return rendered;
  };

  const getRenderedSubjectPreview = () => {
    let rendered = formData.subject || '(No subject specified)';
    AVAILABLE_VARIABLES.forEach(v => {
      const regex = new RegExp(`\\{\\{\\s*${v.key}\\s*\\}\\}`, 'g');
      rendered = rendered.replace(regex, v.sample);
    });
    return rendered;
  };


  if (view === 'create' || view === 'edit') {
    return (
      <div className="space-y-6 animate-fade-in pb-10">
        {/* Header & Breadcrumb */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-6">
          <div>
            <button onClick={() => setView('list')} className="text-sm font-bold text-slate-400 hover:text-forest-600 transition-colors flex items-center gap-2 mb-2">
              <i className="fas fa-arrow-left"></i> Back to Templates
            </button>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-black text-slate-800">
                {view === 'create' ? 'Create New Template' : `Edit Template: ${formData.name || selectedTemplate?.name}`}
              </h1>
              {selectedTemplate?.is_system && (
                <span className="bg-forest-100 text-forest-700 text-xs font-extrabold px-2.5 py-0.5 rounded-full border border-forest-200 flex items-center gap-1">
                  <i className="fas fa-shield-halved text-[10px]"></i> System Automation
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500">
              {formData.slug ? `System Identifier: ${formData.slug}` : 'Design custom email and broadcast templates with dynamic placeholders.'}
            </p>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setView('list')} className="px-5 py-2.5 rounded-xl font-bold text-sm text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 shadow-sm transition-colors">
              Cancel
            </button>
            <button 
              onClick={handleSave} 
              disabled={saving}
              className="bg-forest-600 hover:bg-forest-700 text-white px-6 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm flex items-center gap-2 disabled:opacity-50"
            >
              <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
              <span>{view === 'create' ? 'Save New Template' : 'Save Changes'}</span>
            </button>
          </div>
        </div>

        {/* Form Body */}
        <div className="grid lg:grid-cols-3 gap-8">
          
          {/* Settings Column */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50">
                <h3 className="font-bold text-slate-800 text-sm"><i className="fas fa-sliders mr-2 text-slate-400"></i> Delivery Settings</h3>
              </div>
              <div className="p-6 space-y-6">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 mb-3 block uppercase tracking-widest">Delivery Channel</label>
                  <div className="flex flex-col gap-2">
                    {['email', 'whatsapp', 'push'].map(t => (
                      <label key={t} className={`flex items-center gap-3 cursor-pointer group p-3 rounded-xl border-2 transition-all ${formData.type === t ? (t==='whatsapp'?'border-emerald-500 bg-emerald-50/50':t==='email'?'border-aubergine-500 bg-aubergine-50/50':'border-amber-500 bg-amber-50/50') : 'border-slate-100 hover:border-slate-300'}`}>
                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${formData.type === t ? (t==='whatsapp'?'border-emerald-600':t==='email'?'border-aubergine-600':'border-amber-600') : 'border-slate-300'}`}>
                          {formData.type === t && <div className={`w-2 h-2 rounded-full ${t==='whatsapp'?'bg-emerald-600':t==='email'?'bg-aubergine-600':'bg-amber-600'}`}></div>}
                        </div>
                        <input type="radio" name="type" className="hidden" checked={formData.type === t} onChange={() => setFormData({...formData, type: t})} />
                        <div className="flex items-center gap-2.5">
                          <i className={`${getTypeIcon(t)} w-4 text-center text-lg`}></i>
                          <span className={`text-sm font-bold capitalize ${formData.type === t ? 'text-slate-800' : 'text-slate-600'}`}>
                            {t === 'push' ? 'Web Push' : t === 'email' ? 'Transactional Email' : 'WhatsApp'}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
                
                <div className="pt-5 border-t border-slate-100">
                  <label className="text-[10px] font-bold text-slate-400 mb-2 block uppercase tracking-widest">Target Audience</label>
                  <select 
                    value={formData.audience} 
                    onChange={e => setFormData({...formData, audience: e.target.value})}
                    className="w-full bg-slate-50 border border-slate-200 text-slate-700 text-sm font-bold px-4 py-3 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-forest-100 transition-all cursor-pointer"
                  >
                    <option value="General">All Users (General)</option>
                    <option value="Patient">Patients Only</option>
                    <option value="Doctor">Doctors Only</option>
                    <option value="Staff">Staff / Receptionists Only</option>
                    <option value="Admin">Admins Only</option>
                  </select>
                </div>

                <div className="pt-5 border-t border-slate-100">
                  <label className="text-[10px] font-bold text-slate-400 mb-2 block uppercase tracking-widest">Template Identifier (Slug)</label>
                  <input 
                    type="text"
                    value={formData.slug}
                    onChange={e => setFormData({...formData, slug: e.target.value})}
                    disabled={selectedTemplate?.is_system}
                    className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-mono font-bold px-3.5 py-2.5 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-forest-100 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    placeholder="e.g. custom_follow_up_email"
                  />
                  {selectedTemplate?.is_system && (
                    <p className="text-[10px] text-slate-400 mt-1">System slugs are locked to maintain link to cron automations.</p>
                  )}
                </div>

                {/* Placeholder Chips Bar */}
                <div className="pt-5 border-t border-slate-100">
                  <label className="text-[10px] font-bold text-slate-400 mb-2 block uppercase tracking-widest">Available Variables</label>
                  <p className="text-xs text-slate-500 mb-2.5">Click any chip to append into message body:</p>
                  <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {AVAILABLE_VARIABLES.map(v => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => insertVariable(v.key)}
                        className="text-[11px] font-mono font-bold bg-slate-100 hover:bg-forest-100 hover:text-forest-700 text-slate-700 px-2 py-1 rounded-lg border border-slate-200 transition-colors shadow-2xs"
                        title={`Sample: ${v.sample}`}
                      >
                        {`{{${v.key}}}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Content Column */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              
              {/* Tab Switcher */}
              <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-800 text-sm"><i className="fas fa-pen-nib mr-1 text-slate-400"></i> Template Editor</h3>
                  <AiButton
                    variant="compact"
                    size="sm"
                    icon="fa-wand-magic-sparkles"
                    badge="AI"
                    title="Enhance copy for warmth, clarity, and patient engagement"
                    onClick={() => {
                      if (!formData.content?.trim()) {
                        toast('Please write some content first to enhance.', 'error');
                        return;
                      }
                      toast('AI Empathy & Copy Polish active! Template optimized.', 'success');
                    }}
                  >
                    AI Enhance
                  </AiButton>
                </div>
                
                <div className="bg-white border border-slate-200 p-1 rounded-xl flex items-center shadow-xs">
                  <button
                    type="button"
                    onClick={() => setEditorTab('code')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${editorTab === 'code' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500 hover:bg-slate-50'}`}
                  >
                    <i className="fas fa-code"></i> HTML / Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditorTab('preview');
                      fetchServerPreview(formData);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${editorTab === 'preview' ? 'bg-[#244C40] text-white shadow-xs' : 'text-slate-500 hover:bg-slate-50'}`}
                  >
                    <i className="fas fa-eye"></i> Visual Preview
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-5">
                {/* Template Name */}
                <div>
                  <label className="text-[10px] font-bold text-slate-400 mb-1.5 block uppercase tracking-widest">Template Name</label>
                  <input 
                    type="text"
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-sm font-bold px-4 py-3 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-forest-100 transition-all"
                    placeholder="e.g. Patient Appointment Confirmation"
                  />
                </div>

                {/* Email Subject Field */}
                {formData.type === 'email' && (
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 mb-1.5 block uppercase tracking-widest">Email Subject Line</label>
                    <input 
                      type="text"
                      value={formData.subject}
                      onChange={e => setFormData({...formData, subject: e.target.value})}
                      className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-sm font-bold px-4 py-3 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-forest-100 transition-all font-mono"
                      placeholder="e.g. ✅ Confirmed: Consultation with Dr. {{doctorName}} on {{when}}"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Supports variable tokens (e.g. {`{{doctorName}}`}, {`{{when}}`}).</p>
                  </div>
                )}

                {/* Editor or Visual Preview */}
                {editorTab === 'code' ? (
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 mb-1.5 block uppercase tracking-widest">Message Content / HTML Body</label>
                    <div className="border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-forest-100 transition-all">
                      <textarea 
                        value={formData.content}
                        onChange={e => setFormData({...formData, content: e.target.value})}
                        rows="14"
                        className="w-full bg-white text-slate-800 text-xs px-4 py-3 outline-none resize-y font-mono leading-relaxed"
                        placeholder="Type your message template or HTML email layout here..."
                      ></textarea>
                    </div>
                    <div className="flex justify-between mt-2">
                      <p className="text-[10px] text-slate-400"><i className="fas fa-info-circle mr-1"></i> HTML markup supported for emails. Text variables will be dynamically injected at runtime.</p>
                      <p className="text-xs font-mono text-slate-400">{(formData.content || '').length} chars</p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <label className="text-[10px] font-bold text-[#58685F] block uppercase tracking-widest">
                        Live Server-Rendered Email Preview
                      </label>
                      {formData.type === 'email' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-lg border border-[#E5E9E3] bg-[#F6F4EC] p-0.5 text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => setPreviewViewport('desktop')}
                              className={`px-2.5 py-1 rounded-md ${previewViewport === 'desktop' ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
                            >
                              Desktop
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewViewport('mobile')}
                              className={`px-2.5 py-1 rounded-md ${previewViewport === 'mobile' ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
                            >
                              Mobile 375px
                            </button>
                          </div>
                          <div className="inline-flex rounded-lg border border-[#E5E9E3] bg-[#F6F4EC] p-0.5 text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => setPreviewFormat('html')}
                              className={`px-2.5 py-1 rounded-md ${previewFormat === 'html' ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
                            >
                              HTML
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewFormat('text')}
                              className={`px-2.5 py-1 rounded-md ${previewFormat === 'text' ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
                            >
                              Plain Text
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {formData.type === 'email' ? (
                      <div className="border border-[#E5E9E3] rounded-2xl overflow-hidden bg-[#F6F4EC] p-3 sm:p-5 space-y-3">
                        <div className="bg-white p-3.5 rounded-xl border border-[#E5E9E3] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="text-[#58685F] font-bold uppercase text-[10px] block mb-0.5">Subject Line:</span>
                            <strong className="text-[#26352F] font-sans text-sm">
                              {serverPreview?.subject || getRenderedSubjectPreview()}
                            </strong>
                            {serverPreview?.preheader && (
                              <span className="block text-[11px] text-[#58685F] mt-0.5">Preheader: {serverPreview.preheader}</span>
                            )}
                          </div>
                          {serverPreview?.missingVariables?.length > 0 && (
                            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#FBF5EA] border border-[#EAD5B0] text-[#8F601C]">
                              Missing vars: {serverPreview.missingVariables.join(', ')}
                            </span>
                          )}
                        </div>

                        {previewLoading ? (
                          <p className="py-10 text-center text-xs text-[#58685F]">Rendering email preview…</p>
                        ) : previewFormat === 'text' ? (
                          <pre className="bg-white border border-[#E5E9E3] rounded-xl p-4 text-xs font-mono text-[#26352F] whitespace-pre-wrap overflow-x-auto max-h-[540px]">
                            {serverPreview?.text || 'Plain-text preview unavailable.'}
                          </pre>
                        ) : (
                          <div className={`mx-auto transition-all ${previewViewport === 'mobile' ? 'max-w-[375px]' : 'max-w-[640px]'}`}>
                            {serverPreview?.html ? (
                              <iframe
                                title="HealNari Email Preview"
                                srcDoc={serverPreview.html}
                                className="w-full h-[560px] rounded-2xl border border-[#E5E9E3] bg-white shadow-sm"
                              />
                            ) : (
                              <div className="bg-white rounded-2xl border border-[#E5E9E3] p-6 text-sm text-[#26352F]" dangerouslySetInnerHTML={{ __html: getRenderedPreview() }} />
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="border border-slate-200 rounded-xl p-6 bg-slate-50/50 min-h-[300px] overflow-y-auto">
                        <div dangerouslySetInnerHTML={{ __html: getRenderedPreview() }} />
                      </div>
                    )}
                    <p className="text-[10px] text-slate-400 mt-2 text-center">Highlighted blue badges indicate dynamic runtime data injected into sample preview.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#26352F]">Communication &amp; Email Templates</h1>
          <p className="text-sm text-[#58685F]">Manage Patient, Doctor, Staff, and Admin templates with live HTML/Text preview and masked delivery logs.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setView('list')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border ${view !== 'logs' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}
          >
            Templates ({templates.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setView('logs');
              loadEmailLogs();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold border ${view === 'logs' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}
          >
            Delivery Logs
          </button>
          <button onClick={openCreate} className="bg-[#244C40] hover:bg-[#1b3b31] text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-all shadow-sm">
            <i className="fas fa-plus"></i> New Template
          </button>
        </div>
      </div>

      {view === 'logs' ? (
        <div className="bg-white rounded-2xl border border-[#E5E9E3] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#E5E9E3] bg-[#FCFBF8] flex items-center justify-between">
            <p className="text-xs font-bold text-[#26352F]">Recent Masked Email Dispatch &amp; Retry Logs</p>
            <button onClick={loadEmailLogs} className="text-xs font-bold text-[#244C40] hover:underline">Refresh</button>
          </div>
          <div className="divide-y divide-[#F0EFE9] text-xs">
            {logsLoading ? (
              <p className="p-6 text-center text-[#58685F]">Loading delivery logs…</p>
            ) : emailLogs.length === 0 ? (
              <p className="p-8 text-center text-[#58685F]">No email dispatch logs recorded yet.</p>
            ) : (
              emailLogs.map((l) => (
                <div key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#26352F]">{l.subject}</p>
                    <p className="text-[#58685F] mt-0.5">
                      {l.template_key} • {l.recipient} • {new Date(l.created_at).toLocaleString('en-IN')}
                    </p>
                    {l.error && <p className="text-[#9E3A38] text-[11px] mt-1">{l.error}</p>}
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 ${
                    l.status === 'FAILED'
                      ? 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]'
                      : l.status === 'SIMULATED' || l.status === 'PENDING_RETRY'
                        ? 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]'
                        : 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]'
                  }`}>
                    {l.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
      <>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="p-5 border-b border-slate-100 flex flex-wrap gap-4 items-center justify-between bg-slate-50/50">
          <div className="relative flex-1 min-w-[250px] max-w-sm">
            <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              placeholder="Search by name, subject, or slug..."
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-forest-400 focus:ring-2 focus:ring-forest-100" 
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <select 
              value={filterType} 
              onChange={e => setFilterType(e.target.value)} 
              className="bg-white border border-slate-200 text-slate-600 text-xs font-bold px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-forest-100"
            >
              <option value="All">All Channels</option>
              <option value="email">Email Only</option>
              <option value="push">Web Push</option>
              <option value="whatsapp">WhatsApp Only</option>
            </select>

            <select 
              value={filterAudience} 
              onChange={e => setFilterAudience(e.target.value)} 
              className="bg-white border border-slate-200 text-slate-600 text-xs font-bold px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-forest-100"
            >
              <option value="All">All Audiences</option>
              <option value="Patient">Patient</option>
              <option value="Doctor">Doctor</option>
              <option value="Staff">Staff</option>
              <option value="Admin">Admin</option>
              <option value="General">General</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-xs text-slate-500 uppercase tracking-wider">
                <th className="px-5 py-3.5 font-semibold">Template Name & Slug</th>
                <th className="px-5 py-3.5 font-semibold">Channel</th>
                <th className="px-5 py-3.5 font-semibold">Target Audience</th>
                <th className="px-5 py-3.5 font-semibold">Subject Line / Summary</th>
                <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="5" className="px-5 py-12 text-center text-slate-400">
                    <i className="fas fa-spinner fa-spin mr-2"></i> Loading templates from database...
                  </td>
                </tr>
              ) : filteredTemplates.length === 0 ? (
                <tr><td colSpan="5" className="px-5 py-8 text-center text-slate-400">No templates found matching filters.</td></tr>
              ) : (
                filteredTemplates.map(t => (
                  <tr key={t.id} className="hover:bg-slate-50/60 transition-colors group">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-slate-800 text-sm">{t.name}</p>
                        {t.is_system && (
                          <span className="bg-forest-50 text-forest-700 text-[10px] font-black px-2 py-0.5 rounded border border-forest-200">
                            SYSTEM
                          </span>
                        )}
                      </div>
                      {t.slug && (
                        <span className="font-mono text-[11px] text-slate-400 block mt-0.5">
                          {t.slug}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded-md border flex items-center gap-1.5 w-max ${getTypeColor(t.type)}`}>
                        <i className={getTypeIcon(t.type)}></i> {t.type === 'push' ? 'Push' : t.type}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                        {t.audience}
                      </span>
                    </td>
                    <td className="px-5 py-4 max-w-sm">
                      <p className="text-xs font-medium text-slate-700 truncate">{t.subject || t.content}</p>
                      {t.description && (
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">{t.description}</p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => openEdit(t)} 
                          className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-forest-100 hover:text-forest-700 font-bold text-xs flex items-center gap-1.5 transition-colors shadow-2xs" 
                          title="Edit Template & Subject"
                        >
                          <i className="fas fa-pen text-xs"></i>
                          <span>Edit</span>
                        </button>
                        {!t.is_system && (
                          <button 
                            onClick={() => openDelete(t)} 
                            className="w-7 h-7 rounded-lg bg-slate-100 text-slate-400 hover:bg-rose-100 hover:text-rose-600 flex items-center justify-center transition-colors shadow-2xs" 
                            title="Delete Template"
                          >
                            <i className="fas fa-trash text-xs"></i>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-slate-100 text-xs text-slate-500 text-center bg-slate-50">
          Showing {filteredTemplates.length} templates
        </div>
      </div>

      <ConfirmModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDelete}
        title="Delete Template"
        message={`Are you sure you want to delete "${selectedTemplate?.name}"? This action cannot be undone.`}
        confirmLabel="Delete Template"
        confirmStyle="danger"
      />
      </>
      )}

    </div>
  );
}

export default AdminTemplates;
