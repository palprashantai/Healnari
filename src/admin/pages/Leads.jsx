import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Phone,
  Mail,
  Plus,
  Download,
  Clock,
  AlertTriangle,
  CheckCircle2,
  UserPlus,
  Calendar,
  MessageSquare,
  SlidersHorizontal,
  Stethoscope,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { formatCurrency } from '../../lib/currency.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { KPITrendCard } from '../../components/dashboard/KPITrendCard.jsx';
import { DashboardFilterBar } from '../../components/dashboard/DashboardFilterBar.jsx';
import { TableSkeleton } from '../../components/ui/Skeletons.jsx';
import { Modal } from '../../components/Modal.jsx';

const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Follow Up', 'Converted', 'Closed'];
const OPEN_STATUSES = new Set(['New', 'Contacted', 'Qualified', 'Follow Up']);
const PRIORITY_OPTIONS = ['High', 'Normal', 'Low'];

const STATUS_BADGE = {
  New: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
  Contacted: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Qualified: 'bg-[#F0F4F1] text-[#244C40] border-[#789985]/40',
  'Follow Up': 'bg-[#FBF2F1] text-[#824B45] border-[#EED4D0]',
  Converted: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Closed: 'bg-[#F6F4EC] text-[#58685F] border-[#E5E9E3]',
};

const PRIORITY_BADGE = {
  High: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  Normal: 'bg-[#F6F4EC] text-[#58685F] border-[#E5E9E3]',
  Low: 'bg-[#FFFFFF] text-[#58685F] border-[#E5E9E3]',
};

const SOURCE_LABELS = {
  booking_modal: 'Booking Modal',
  symptom_checker: 'Symptom Checker',
  doctor_profile: 'Doctor Profile',
  doctor_directory: 'Doctor Directory',
  condition_page: 'Condition Page',
  guide_page: 'Health Guide',
  phone_inbound: 'Inbound Call',
  whatsapp: 'WhatsApp',
  admin_manual: 'Admin Manual',
  footer_newsletter: 'Footer Newsletter',
  exit_intent_guide: 'PCOS Guide Popup',
  website: 'Website',
};

function formatSourceLabel(src) {
  return SOURCE_LABELS[src] || String(src || 'Website').replace(/_/g, ' ');
}

function csvSafeCell(v) {
  const raw = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename, headers, rows) {
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...rows.map((row) => row.map(csvSafeCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function AdminLeads() {
  const toast = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('requests'); // 'requests' | 'newsletter' | 'providers'
  const [overview, setOverview] = useState(null);
  const [requests, setRequests] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [providerApps, setProviderApps] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [subFilter, setSubFilter] = useState('All'); // 'All' | 'Subscribed' | 'Unsubscribed'

  // Lead CRM Drawer / Modal state
  const [selectedLead, setSelectedLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [crmDraft, setCrmDraft] = useState({
    status: 'New',
    priority: 'Normal',
    doctorId: '',
    preferredDate: '',
    preferredTime: '',
    followUpAt: '',
    internalNotes: '',
    closedReason: '',
  });
  const [savingCrm, setSavingCrm] = useState(false);
  const [converting, setConverting] = useState(false);
  const [noteForm, setNoteForm] = useState({ activityType: 'call', note: '', followUpAt: '' });
  const [addingNote, setAddingNote] = useState(false);

  // Manual Lead Intake Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);
  const [newLead, setNewLead] = useState({
    name: '',
    mobile: '+91 ',
    email: '',
    age: '',
    concern: '',
    specialtyRecommendation: 'Gynaecology',
    doctorId: '',
    preferredDate: todayLocalStr(),
    preferredTime: '10:00 AM',
    source: 'phone_inbound',
    priority: 'Normal',
    notes: '',
  });

  const loadAll = useCallback(async (isBg = false) => {
    if (isBg) setRefreshing(true);
    else setLoading(true);
    try {
      const [ov, reqs, subs, provs, docs] = await Promise.all([
        apiFetch('/admin/leads/overview').catch(() => null),
        apiFetch('/admin/leads/consultation-requests'),
        apiFetch('/admin/leads/newsletter'),
        apiFetch('/admin/leads/provider-applications').catch(() => []),
        apiFetch('/doctors/search', { skipAuth: true }).catch(() => []),
      ]);
      setOverview(ov);
      setRequests(Array.isArray(reqs) ? reqs : []);
      setSubscribers(Array.isArray(subs) ? subs : []);
      setProviderApps(Array.isArray(provs) ? provs : []);
      setDoctors(Array.isArray(docs) ? docs : []);
    } catch {
      toast('Failed to load lead management pipeline', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const openLeadModal = async (lead) => {
    setSelectedLead(lead);
    setCrmDraft({
      status: lead.status || 'New',
      priority: lead.priority || 'Normal',
      doctorId: lead.doctor_id || '',
      preferredDate: lead.preferred_date || '',
      preferredTime: lead.preferred_time || '10:00 AM',
      followUpAt: lead.follow_up_at ? lead.follow_up_at.slice(0, 16) : '',
      internalNotes: lead.internal_notes || '',
      closedReason: lead.closed_reason || '',
    });
    setNoteForm({ activityType: 'call', note: '', followUpAt: '' });
    setLoadingActivities(true);
    try {
      const acts = await apiFetch(`/admin/leads/consultation-requests/${lead.id}/activities`);
      setActivities(Array.isArray(acts) ? acts : []);
    } catch {
      setActivities([]);
    } finally {
      setLoadingActivities(false);
    }
  };

  const handleQuickStatus = async (lead, nextStatus) => {
    const prevStatus = lead.status;
    if (prevStatus === nextStatus) return;
    setRequests((prev) => prev.map((r) => (r.id === lead.id ? { ...r, status: nextStatus } : r)));
    try {
      const updated = await apiFetch(`/admin/leads/consultation-requests/${lead.id}/status`, {
        method: 'PUT',
        body: { status: nextStatus },
      });
      setRequests((prev) => prev.map((r) => (r.id === lead.id ? { ...r, ...updated } : r)));
      apiFetch('/admin/leads/overview').then(setOverview).catch(() => {});
      toast(`Lead marked ${nextStatus}`, 'success');
    } catch (err) {
      toast(err.message || 'Failed to update lead status', 'error');
      setRequests((prev) => prev.map((r) => (r.id === lead.id ? { ...r, status: prevStatus } : r)));
    }
  };

  const handleSaveCrm = async (e) => {
    e.preventDefault();
    if (!selectedLead) return;
    setSavingCrm(true);
    try {
      const payload = {
        status: crmDraft.status,
        priority: crmDraft.priority,
        doctorId: crmDraft.doctorId || undefined,
        preferredDate: crmDraft.preferredDate || undefined,
        preferredTime: crmDraft.preferredTime || undefined,
        followUpAt: crmDraft.followUpAt ? new Date(crmDraft.followUpAt).toISOString() : '',
        internalNotes: crmDraft.internalNotes,
        closedReason: crmDraft.status === 'Closed' ? crmDraft.closedReason : '',
      };
      await apiFetch(`/admin/leads/consultation-requests/${selectedLead.id}`, {
        method: 'PUT',
        body: payload,
      });
      toast('Lead details updated', 'success');
      await loadAll(true);
      const acts = await apiFetch(`/admin/leads/consultation-requests/${selectedLead.id}/activities`).catch(() => []);
      setActivities(Array.isArray(acts) ? acts : []);
    } catch (err) {
      toast(err.message || 'Unable to save lead changes', 'error');
    } finally {
      setSavingCrm(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!selectedLead || !noteForm.note.trim()) return;
    setAddingNote(true);
    try {
      const acts = await apiFetch(`/admin/leads/consultation-requests/${selectedLead.id}/notes`, {
        method: 'POST',
        body: {
          note: noteForm.note.trim(),
          activityType: noteForm.activityType,
          followUpAt: noteForm.followUpAt ? new Date(noteForm.followUpAt).toISOString() : undefined,
        },
      });
      setActivities(Array.isArray(acts) ? acts : []);
      setNoteForm({ activityType: 'call', note: '', followUpAt: '' });
      toast('Follow-up activity logged', 'success');
      loadAll(true);
    } catch (err) {
      toast(err.message || 'Failed to add note', 'error');
    } finally {
      setAddingNote(false);
    }
  };

  const handleConvertLead = async (leadOverride) => {
    const target = leadOverride || selectedLead;
    if (!target) return;
    const doctorId = leadOverride ? target.doctor_id : crmDraft.doctorId || target.doctor_id;
    if (!doctorId) {
      toast('Assign a verified doctor before converting this lead.', 'error');
      if (leadOverride) openLeadModal(leadOverride);
      return;
    }
    setConverting(true);
    try {
      await apiFetch(`/admin/leads/consultation-requests/${target.id}/convert`, {
        method: 'POST',
        body: {
          doctorId,
          scheduledDate: !leadOverride && crmDraft.preferredDate ? crmDraft.preferredDate : target.preferred_date || undefined,
          scheduledTime: !leadOverride && crmDraft.preferredTime ? crmDraft.preferredTime : target.preferred_time || undefined,
        },
      });
      toast('Lead converted to approved appointment & patient notified.', 'success');
      setSelectedLead(null);
      await loadAll(true);
    } catch (err) {
      toast(err.message || 'Unable to convert lead', 'error');
    } finally {
      setConverting(false);
    }
  };

  const handleCreateManualLead = async (e) => {
    e.preventDefault();
    if (!newLead.name.trim() || !newLead.mobile.trim() || !newLead.concern.trim()) {
      toast('Please fill in visitor name, phone number, and primary concern.', 'error');
      return;
    }
    setCreatingLead(true);
    try {
      await apiFetch('/admin/leads/consultation-requests', {
        method: 'POST',
        body: {
          name: newLead.name.trim(),
          mobile: newLead.mobile.trim(),
          email: newLead.email.trim() || undefined,
          age: newLead.age ? Number(newLead.age) : undefined,
          concern: newLead.concern.trim(),
          specialtyRecommendation: newLead.specialtyRecommendation || undefined,
          doctorId: newLead.doctorId || undefined,
          preferredDate: newLead.preferredDate || undefined,
          preferredTime: newLead.preferredTime || undefined,
          source: newLead.source,
          priority: newLead.priority,
          notes: newLead.notes.trim() || undefined,
        },
      });
      toast('Manual lead logged in CRM pipeline', 'success');
      setCreateOpen(false);
      setNewLead({
        name: '',
        mobile: '+91 ',
        email: '',
        age: '',
        concern: '',
        specialtyRecommendation: 'Gynaecology',
        doctorId: '',
        preferredDate: todayLocalStr(),
        preferredTime: '10:00 AM',
        source: 'phone_inbound',
        priority: 'Normal',
        notes: '',
      });
      await loadAll(true);
    } catch (err) {
      toast(err.message || 'Failed to log inquiry', 'error');
    } finally {
      setCreatingLead(false);
    }
  };

  const handleToggleSubscriberStatus = async (sub) => {
    const nextStatus = sub.status === 'Unsubscribed' ? 'Subscribed' : 'Unsubscribed';
    setSubscribers((prev) => prev.map((s) => (s.id === sub.id ? { ...s, status: nextStatus } : s)));
    try {
      await apiFetch(`/admin/leads/newsletter/${sub.id}/status`, {
        method: 'PUT',
        body: { status: nextStatus },
      });
      toast(`Subscriber marked ${nextStatus}`, 'success');
    } catch (err) {
      toast(err.message || 'Could not update subscriber status', 'error');
      setSubscribers((prev) => prev.map((s) => (s.id === sub.id ? { ...s, status: sub.status } : s)));
    }
  };

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'All' && (r.status || 'New') !== statusFilter) return false;
      if (sourceFilter !== 'All' && (r.source || 'website') !== sourceFilter) return false;
      if (priorityFilter !== 'All' && (r.priority || 'Normal') !== priorityFilter) return false;
      if (overdueOnly && !r.is_overdue_sla && !r.is_follow_up_due) return false;
      if (!q) return true;
      return [r.name, r.email, r.mobile, r.concern, r.doctor_name, r.specialty_recommendation, r.source]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [requests, search, statusFilter, sourceFilter, priorityFilter, overdueOnly]);

  const filteredSubscribers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscribers.filter((s) => {
      const st = s.status || 'Subscribed';
      if (subFilter !== 'All' && st !== subFilter) return false;
      if (!q) return true;
      return [s.email, s.source, s.lead_magnet, s.name, s.concern]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [subscribers, search, subFilter]);

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providerApps.filter((p) => {
      if (!q) return true;
      return [p.full_name, p.email, p.phone, p.specialty, p.registration_no]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [providerApps, search]);

  const handleExportCsv = () => {
    if (tab === 'requests') {
      downloadCsv(
        `healnari-consultation-leads-${todayLocalStr()}.csv`,
        ['Name', 'Mobile', 'Email', 'Concern', 'Source', 'Priority', 'Doctor', 'Preferred Date', 'Preferred Time', 'Status', 'Created At'],
        filteredRequests.map((r) => [
          r.name,
          r.mobile,
          r.email || '',
          r.concern || '',
          formatSourceLabel(r.source),
          r.priority || 'Normal',
          r.doctor_name || r.specialty_recommendation || 'Unassigned',
          r.preferred_date || '',
          r.preferred_time || '',
          r.status,
          r.created_at || '',
        ]),
      );
      return;
    }
    if (tab === 'newsletter') {
      downloadCsv(
        `healnari-subscribers-${todayLocalStr()}.csv`,
        ['Email', 'Source', 'Lead Magnet', 'Status', 'Subscribed At'],
        filteredSubscribers.map((s) => [
          s.email,
          formatSourceLabel(s.source),
          s.lead_magnet || '',
          s.status || 'Subscribed',
          s.created_at || '',
        ]),
      );
      return;
    }
    downloadCsv(
      `healnari-provider-leads-${todayLocalStr()}.csv`,
      ['Doctor Name', 'Specialty', 'Email', 'Phone', 'Reg No', 'Status', 'Submitted At'],
      filteredProviders.map((p) => [
        p.full_name,
        p.specialty,
        p.email,
        p.phone,
        p.registration_no || '',
        p.status,
        p.submitted_at || '',
      ]),
    );
  };

  const sourceOptions = useMemo(() => {
    const keys = Array.from(new Set(requests.map((r) => r.source || 'website')));
    return [{ label: 'All Sources', value: 'All' }, ...keys.map((k) => ({ label: formatSourceLabel(k), value: k }))];
  }, [requests]);

  const computedStats = useMemo(() => {
    if (overview) return overview;
    const openLeads = requests.filter((r) => OPEN_STATUSES.has(r.status || 'New')).length;
    const convertedCount = requests.filter((r) => r.status === 'Converted').length;
    const totalLeads = requests.length;
    return {
      totalLeads,
      openLeads,
      newCount: requests.filter((r) => (r.status || 'New') === 'New').length,
      inFollowUpCount: requests.filter((r) => ['Contacted', 'Qualified', 'Follow Up'].includes(r.status)).length,
      convertedCount,
      conversionRate: totalLeads > 0 ? Number(((convertedCount / totalLeads) * 100).toFixed(1)) : 0,
      overdueSlaCount: requests.filter((r) => r.is_overdue_sla).length,
      activeSubscribers: subscribers.filter((s) => (s.status || 'Subscribed') !== 'Unsubscribed').length,
      providerApplicationsPending: providerApps.filter((p) => ['pending', 'reviewing'].includes(p.status)).length,
    };
  }, [overview, requests, subscribers, providerApps]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE] mb-1.5">
            Growth &amp; Patient Acquisition CRM
          </span>
          <h1 className="text-2xl font-bold text-[#26352F] font-display tracking-tight">Lead Management</h1>
          <p className="text-sm text-[#58685F] mt-0.5">
            Qualify consultation requests, assign doctors, log coordinator follow-ups, and track opt-in &amp; provider supply leads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => loadAll(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#F6F4EC] text-xs font-semibold text-[#26352F] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#F6F4EC] text-xs font-semibold text-[#26352F] transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#244C40]" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] text-white text-xs font-semibold transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> Log Inquiry
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPITrendCard
          loading={loading}
          title="Open Lead Pipeline"
          value={computedStats.openLeads}
          period={`${computedStats.newCount} new • ${computedStats.inFollowUpCount} in follow-up`}
          icon="fa-inbox"
          colorScheme="purple"
          badgeText={computedStats.overdueSlaCount > 0 ? `${computedStats.overdueSlaCount} SLA >24h` : 'On SLA'}
        />
        <KPITrendCard
          loading={loading}
          title="Lead Conversion Rate"
          value={`${computedStats.conversionRate}%`}
          period={`${computedStats.convertedCount} converted of ${computedStats.totalLeads} requests`}
          icon="fa-arrow-trend-up"
          colorScheme="emerald"
        />
        <KPITrendCard
          loading={loading}
          title="Subscribers & Guides"
          value={computedStats.activeSubscribers}
          period={`${subscribers.length} total captured emails`}
          icon="fa-envelope-open-text"
          colorScheme="magenta"
        />
        <KPITrendCard
          loading={loading}
          title="Specialist Supply Leads"
          value={computedStats.providerApplicationsPending}
          period="Pending verification applications"
          icon="fa-user-doctor"
          colorScheme="amber"
          drillDownLabel="Review Applications"
          onDrillDown={() => navigate('/admin-dashboard/verification')}
        />
      </div>

      {/* Tabs & SLA Alert */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`text-xs font-semibold px-3.5 py-2 rounded-xl border transition-colors ${
              tab === 'requests'
                ? 'bg-[#244C40] text-white border-[#244C40]'
                : 'bg-white text-[#58685F] border-[#E5E9E3] hover:text-[#26352F]'
            }`}
          >
            Consultation Leads ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('newsletter')}
            className={`text-xs font-semibold px-3.5 py-2 rounded-xl border transition-colors ${
              tab === 'newsletter'
                ? 'bg-[#244C40] text-white border-[#244C40]'
                : 'bg-white text-[#58685F] border-[#E5E9E3] hover:text-[#26352F]'
            }`}
          >
            Subscribers &amp; Guide Leads ({subscribers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('providers')}
            className={`text-xs font-semibold px-3.5 py-2 rounded-xl border transition-colors ${
              tab === 'providers'
                ? 'bg-[#244C40] text-white border-[#244C40]'
                : 'bg-white text-[#58685F] border-[#E5E9E3] hover:text-[#26352F]'
            }`}
          >
            Provider Applicants ({providerApps.length})
          </button>
        </div>

        {tab === 'requests' && (
          <button
            type="button"
            onClick={() => setOverdueOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border transition-colors self-start ${
              overdueOnly
                ? 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]'
                : 'bg-white text-[#58685F] border-[#E5E9E3] hover:text-[#26352F]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {overdueOnly ? 'Showing Overdue / Follow-up Due' : `Needs Urgent Action (${computedStats.overdueSlaCount})`}
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <DashboardFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={
          tab === 'requests'
            ? 'Search patient name, phone, email, concern, or doctor...'
            : tab === 'newsletter'
              ? 'Search subscriber email, source, or guide...'
              : 'Search applicant name, specialty, registration no...'
        }
        showDateFilter={false}
        filters={
          tab === 'requests'
            ? [
                {
                  key: 'status',
                  label: 'Stage',
                  value: statusFilter,
                  onChange: setStatusFilter,
                  options: [{ label: 'All Stages', value: 'All' }, ...LEAD_STATUSES.map((s) => ({ label: s, value: s }))],
                },
                {
                  key: 'source',
                  label: 'Source',
                  value: sourceFilter,
                  onChange: setSourceFilter,
                  options: sourceOptions,
                },
                {
                  key: 'priority',
                  label: 'Priority',
                  value: priorityFilter,
                  onChange: setPriorityFilter,
                  options: [{ label: 'All Priorities', value: 'All' }, ...PRIORITY_OPTIONS.map((p) => ({ label: `${p} Priority`, value: p }))],
                },
              ]
            : tab === 'newsletter'
              ? [
                  {
                    key: 'subStatus',
                    label: 'Subscription',
                    value: subFilter,
                    onChange: setSubFilter,
                    options: [
                      { label: 'All Subscribers', value: 'All' },
                      { label: 'Subscribed', value: 'Subscribed' },
                      { label: 'Unsubscribed', value: 'Unsubscribed' },
                    ],
                  },
                ]
              : []
        }
        onReset={() => {
          setSearch('');
          setStatusFilter('All');
          setSourceFilter('All');
          setPriorityFilter('All');
          setOverdueOnly(false);
          setSubFilter('All');
        }}
      />

      {/* Consultation Requests Tab */}
      {tab === 'requests' && (
        loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : filteredRequests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-12 text-center">
            <SlidersHorizontal className="w-8 h-8 text-[#789985] mx-auto mb-2" />
            <p className="text-sm font-bold text-[#26352F]">No consultation leads match these filters</p>
            <p className="text-xs text-[#58685F] mt-1">Clear filters or log an inbound phone/WhatsApp inquiry directly.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredRequests.map((r) => (
                <div key={r.id} className="bg-white rounded-2xl border border-[#E5E9E3] p-4 space-y-3 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[#26352F] text-sm truncate">
                        {r.name}{r.age ? `, ${r.age}` : ''}
                      </p>
                      <p className="text-xs text-[#58685F] truncate">{r.mobile}{r.email ? ` • ${r.email}` : ''}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${PRIORITY_BADGE[r.priority || 'Normal']}`}>
                      {r.priority || 'Normal'}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-[#244C40] bg-[#F6F4EC] px-3 py-2 rounded-xl">
                    {r.concern || 'General Inquiry'}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#58685F]">
                    <span className="px-2 py-0.5 rounded-md bg-[#F6F4EC] border border-[#E5E9E3]">
                      {formatSourceLabel(r.source)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#F6F4EC] border border-[#E5E9E3]">
                      {r.doctor_name ? `Dr. ${r.doctor_name}` : (r.specialty_recommendation || 'Needs Doctor Match')}
                    </span>
                    {(r.is_overdue_sla || r.is_follow_up_due) && (
                      <span className="px-2 py-0.5 rounded-md bg-[#FBF0F0] text-[#9E3A38] border border-[#ECCACA] font-semibold">
                        {r.is_follow_up_due ? 'Follow-up Due' : `Waiting ${r.age_hours}h`}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E9E3]">
                    <select
                      aria-label={`Status for ${r.name}`}
                      value={r.status || 'New'}
                      onChange={(e) => handleQuickStatus(r, e.target.value)}
                      className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border outline-none ${STATUS_BADGE[r.status || 'New'] || STATUS_BADGE.New}`}
                    >
                      {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <button
                      type="button"
                      onClick={() => openLeadModal(r)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#244C40] text-white text-xs font-semibold"
                    >
                      Manage Lead
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block bg-white rounded-2xl border border-[#E5E9E3] shadow-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E9E3] text-[11px] text-[#58685F] uppercase tracking-wider bg-[#F6F4EC]/70">
                      <th className="px-5 py-3 font-semibold">Lead &amp; Contact</th>
                      <th className="px-5 py-3 font-semibold">Concern &amp; Channel</th>
                      <th className="px-5 py-3 font-semibold">Assigned Specialist</th>
                      <th className="px-5 py-3 font-semibold">Preferred &amp; SLA</th>
                      <th className="px-5 py-3 font-semibold">Stage</th>
                      <th className="px-5 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFE9]">
                    {filteredRequests.map((r) => (
                      <tr key={r.id} className="hover:bg-[#FCFBF8] transition-colors">
                        <td className="px-5 py-4 align-top">
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-[#26352F]">{r.name}{r.age ? `, ${r.age}` : ''}</p>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${PRIORITY_BADGE[r.priority || 'Normal']}`}>
                              {r.priority || 'Normal'}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-xs text-[#58685F]">
                            <a href={`tel:${r.mobile}`} className="hover:text-[#244C40] inline-flex items-center gap-1">
                              <Phone className="w-3 h-3" /> {r.mobile}
                            </a>
                          </div>
                          {r.email && (
                            <a href={`mailto:${r.email}`} className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#58685F] hover:text-[#244C40]">
                              <Mail className="w-3 h-3" /> {r.email}
                            </a>
                          )}
                        </td>

                        <td className="px-5 py-4 align-top max-w-[260px]">
                          <p className="font-medium text-[#26352F] text-xs line-clamp-2">{r.concern || 'General Consultation'}</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F6F4EC] text-[#58685F] border border-[#E5E9E3]">
                              {formatSourceLabel(r.source)}
                            </span>
                            {r.utm_campaign && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#EBF1EE] text-[#244C40]">
                                {r.utm_campaign}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-4 align-top">
                          {r.doctor_name ? (
                            <div>
                              <p className="text-xs font-bold text-[#26352F]">{r.doctor_name}</p>
                              <p className="text-[11px] text-[#58685F]">{r.doctor_specialty || r.specialty_recommendation || 'Verified Specialist'}</p>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openLeadModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#FBF5EA] text-[#8F601C] border border-[#EAD5B0] hover:bg-[#F6EBD4]"
                            >
                              <Stethoscope className="w-3 h-3" />
                              {r.specialty_recommendation ? `Match (${r.specialty_recommendation})` : 'Assign Doctor'}
                            </button>
                          )}
                          {r.fee > 0 && (
                            <p className="text-[11px] text-[#58685F] mt-1">{formatCurrency(r.fee, r.currency || 'INR')}</p>
                          )}
                        </td>

                        <td className="px-5 py-4 align-top text-xs text-[#58685F]">
                          <p className="font-medium text-[#26352F]">{r.preferred_date || 'Flexible'} {r.preferred_time || ''}</p>
                          <p className="text-[11px] mt-0.5">
                            Received {r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}
                          </p>
                          {r.is_follow_up_due ? (
                            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FBF2F1] text-[#824B45] border border-[#EED4D0]">
                              <Clock className="w-3 h-3" /> Follow-up Due
                            </span>
                          ) : r.is_overdue_sla ? (
                            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FBF0F0] text-[#9E3A38] border border-[#ECCACA]">
                              <AlertTriangle className="w-3 h-3" /> Overdue ({r.age_hours}h)
                            </span>
                          ) : null}
                        </td>

                        <td className="px-5 py-4 align-top">
                          <select
                            aria-label={`Pipeline status for ${r.name}`}
                            value={r.status || 'New'}
                            onChange={(e) => handleQuickStatus(r, e.target.value)}
                            className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border outline-none cursor-pointer ${STATUS_BADGE[r.status || 'New'] || STATUS_BADGE.New}`}
                          >
                            {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </td>

                        <td className="px-5 py-4 align-top text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openLeadModal(r)}
                              className="px-3 py-1.5 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#F6F4EC] text-xs font-semibold text-[#26352F] transition-colors"
                            >
                              Manage
                            </button>
                            {OPEN_STATUSES.has(r.status || 'New') && r.doctor_id && r.email && (
                              <button
                                type="button"
                                disabled={converting}
                                onClick={() => handleConvertLead(r)}
                                className="px-3 py-1.5 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                              >
                                Convert
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      )}

      {/* Subscribers & Content Guide Leads Tab */}
      {tab === 'newsletter' && (
        loading ? (
          <TableSkeleton rows={5} cols={4} />
        ) : (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] shadow-card overflow-hidden">
            {filteredSubscribers.length === 0 ? (
              <p className="px-5 py-12 text-center text-[#58685F] text-sm">No subscribers match your search.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {filteredSubscribers.map((s) => {
                  const isSub = (s.status || 'Subscribed') !== 'Unsubscribed';
                  return (
                    <div key={s.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FCFBF8]">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#26352F] text-sm">{s.email}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F6F4EC] text-[#58685F] border border-[#E5E9E3]">
                            {formatSourceLabel(s.source)}
                          </span>
                          {s.lead_magnet && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]">
                              {s.lead_magnet}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#58685F]">
                          Captured {s.created_at ? new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 self-start sm:self-center">
                        <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${isSub ? STATUS_BADGE.Converted : STATUS_BADGE.Closed}`}>
                          {isSub ? 'Subscribed' : 'Unsubscribed'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleSubscriberStatus(s)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#F6F4EC] text-[#26352F] transition-colors"
                        >
                          {isSub ? 'Unsubscribe' : 'Re-subscribe'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}

      {/* Provider Applicants Tab */}
      {tab === 'providers' && (
        loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] shadow-card overflow-hidden">
            {filteredProviders.length === 0 ? (
              <p className="px-5 py-12 text-center text-[#58685F] text-sm">No provider applications yet.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {filteredProviders.map((p) => (
                  <div key={p.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FCFBF8]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#26352F] text-sm">{p.full_name}</span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">
                          {p.specialty}
                        </span>
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${p.status === 'approved' ? STATUS_BADGE.Converted : p.status === 'rejected' ? STATUS_BADGE.Closed : STATUS_BADGE.Contacted}`}>
                          {p.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#58685F]">
                        {p.email} • {p.phone} • Reg: <span className="font-mono font-semibold">{p.registration_no}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/admin-dashboard/verification')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C8D9CE] bg-[#EBF1EE] hover:bg-[#DCE7E1] text-[#244C40] text-xs font-semibold self-start sm:self-center"
                    >
                      Open Credential Review <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* Lead CRM Management Modal */}
      <Modal
        isOpen={Boolean(selectedLead)}
        onClose={() => setSelectedLead(null)}
        title={selectedLead ? `Lead CRM — ${selectedLead.name}` : 'Manage Lead'}
        size="xl"
      >
        {selectedLead && (
          <div className="space-y-5">
            {/* Summary Strip */}
            <div className="bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-bold text-[#26352F] text-sm">
                  {selectedLead.concern || 'General Consultation'}
                </p>
                <p className="text-xs text-[#58685F]">
                  {selectedLead.mobile} {selectedLead.email ? `• ${selectedLead.email}` : ''} • Source: <strong>{formatSourceLabel(selectedLead.source)}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`tel:${selectedLead.mobile}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E9E3] text-xs font-semibold text-[#26352F] hover:bg-[#EBF1EE]"
                >
                  <Phone className="w-3.5 h-3.5 text-[#244C40]" /> Call
                </a>
                {selectedLead.email && (
                  <a
                    href={`mailto:${selectedLead.email}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E9E3] text-xs font-semibold text-[#26352F] hover:bg-[#EBF1EE]"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#244C40]" /> Email
                  </a>
                )}
              </div>
            </div>

            {/* Editable CRM Fields */}
            <form onSubmit={handleSaveCrm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Pipeline Stage</label>
                  <select
                    value={crmDraft.status}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, status: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-semibold text-[#26352F] outline-none focus:border-[#244C40]"
                  >
                    {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Priority</label>
                  <select
                    value={crmDraft.priority}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, priority: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-semibold text-[#26352F] outline-none focus:border-[#244C40]"
                  >
                    {PRIORITY_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Assigned Specialist</label>
                  <select
                    value={crmDraft.doctorId}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, doctorId: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-semibold text-[#26352F] outline-none focus:border-[#244C40]"
                  >
                    <option value="">Unassigned</option>
                    {doctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.full_name} ({doc.specialty || 'Specialist'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Preferred Date</label>
                  <input
                    type="date"
                    value={crmDraft.preferredDate}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, preferredDate: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-medium text-[#26352F] outline-none focus:border-[#244C40]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Preferred Slot</label>
                  <input
                    type="text"
                    placeholder="10:00 AM"
                    value={crmDraft.preferredTime}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, preferredTime: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-medium text-[#26352F] outline-none focus:border-[#244C40]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Next Follow-Up Reminder</label>
                  <input
                    type="datetime-local"
                    value={crmDraft.followUpAt}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, followUpAt: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-medium text-[#26352F] outline-none focus:border-[#244C40]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Internal Care Coordinator Brief</label>
                <textarea
                  rows={2}
                  placeholder="Context for doctor & care team (never exposes sensitive medical diagnosis unless entered)..."
                  value={crmDraft.internalNotes}
                  onChange={(e) => setCrmDraft((d) => ({ ...d, internalNotes: e.target.value }))}
                  className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
                />
              </div>

              {crmDraft.status === 'Closed' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Closed / Drop-off Reason</label>
                  <input
                    type="text"
                    placeholder="e.g. Unreachable after 3 attempts, booked elsewhere..."
                    value={crmDraft.closedReason}
                    onChange={(e) => setCrmDraft((d) => ({ ...d, closedReason: e.target.value }))}
                    className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingCrm}
                  className="px-4 py-2 rounded-xl border border-[#C8D9CE] bg-[#EBF1EE] hover:bg-[#DCE7E1] text-[#244C40] text-xs font-semibold transition-colors"
                >
                  {savingCrm ? 'Saving...' : 'Save CRM Updates'}
                </button>

                {OPEN_STATUSES.has(selectedLead.status || 'New') && selectedLead.email && (
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => handleConvertLead(null)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {converting ? 'Converting...' : 'Convert to Patient & Appointment'}
                  </button>
                )}
              </div>
            </form>

            {/* Follow-up Activity Logger & Timeline */}
            <div className="border-t border-[#E5E9E3] pt-4 space-y-3">
              <h4 className="text-xs font-bold text-[#26352F] uppercase tracking-wider flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#244C40]" /> Follow-Up Log &amp; Timeline
              </h4>

              <form onSubmit={handleAddNote} className="flex flex-col sm:flex-row gap-2">
                <select
                  value={noteForm.activityType}
                  onChange={(e) => setNoteForm((n) => ({ ...n, activityType: e.target.value }))}
                  className="rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs font-semibold text-[#26352F] outline-none sm:w-40"
                >
                  <option value="call">Phone Call</option>
                  <option value="email">Email Sent</option>
                  <option value="note">Internal Note</option>
                  <option value="follow_up_scheduled">Follow-up Scheduled</option>
                </select>
                <input
                  type="text"
                  placeholder="Log outcome (e.g. Spoke with patient, confirmed preference for 6 PM)..."
                  value={noteForm.note}
                  onChange={(e) => setNoteForm((n) => ({ ...n, note: e.target.value }))}
                  className="flex-1 rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
                />
                <button
                  type="submit"
                  disabled={addingNote || !noteForm.note.trim()}
                  className="px-4 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                >
                  {addingNote ? 'Adding...' : 'Add Log'}
                </button>
              </form>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {loadingActivities ? (
                  <p className="text-xs text-[#58685F] py-3">Loading timeline...</p>
                ) : activities.length === 0 ? (
                  <p className="text-xs text-[#58685F] py-3">No follow-up events recorded yet.</p>
                ) : (
                  activities.map((act) => (
                    <div key={act.id} className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#244C40] capitalize">
                          {String(act.activity_type || 'note').replace(/_/g, ' ')}
                          {act.actor_name ? ` • ${act.actor_name}` : ''}
                        </span>
                        <span className="text-[10px] text-[#58685F]">
                          {act.created_at ? new Date(act.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                        </span>
                      </div>
                      {act.note && <p className="text-[#26352F] mt-0.5">{act.note}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Log Manual Inquiry Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Log Inbound Consultation Lead"
        size="lg"
      >
        <form onSubmit={handleCreateManualLead} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={newLead.name}
                onChange={(e) => setNewLead((l) => ({ ...l, name: e.target.value }))}
                placeholder="e.g. Meenakshi Verma"
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Phone / WhatsApp *</label>
              <input
                type="tel"
                required
                value={newLead.mobile}
                onChange={(e) => setNewLead((l) => ({ ...l, mobile: e.target.value }))}
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Email (Required to Convert)</label>
              <input
                type="email"
                value={newLead.email}
                onChange={(e) => setNewLead((l) => ({ ...l, email: e.target.value }))}
                placeholder="patient@example.com"
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Channel Source</label>
              <select
                value={newLead.source}
                onChange={(e) => setNewLead((l) => ({ ...l, source: e.target.value }))}
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs font-semibold text-[#26352F] outline-none"
              >
                <option value="phone_inbound">Inbound Phone Call</option>
                <option value="whatsapp">WhatsApp Desk</option>
                <option value="admin_manual">Care Team Manual Entry</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Assign Verified Doctor (Optional)</label>
              <select
                value={newLead.doctorId}
                onChange={(e) => setNewLead((l) => ({ ...l, doctorId: e.target.value }))}
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs font-semibold text-[#26352F] outline-none"
              >
                <option value="">Triage later (Specialty match)</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.full_name} — {d.specialty}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Priority</label>
              <select
                value={newLead.priority}
                onChange={(e) => setNewLead((l) => ({ ...l, priority: e.target.value }))}
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs font-semibold text-[#26352F] outline-none"
              >
                {PRIORITY_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Preferred Date</label>
              <input
                type="date"
                min={todayLocalStr()}
                value={newLead.preferredDate}
                onChange={(e) => setNewLead((l) => ({ ...l, preferredDate: e.target.value }))}
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs text-[#26352F] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Preferred Time</label>
              <input
                type="text"
                value={newLead.preferredTime}
                onChange={(e) => setNewLead((l) => ({ ...l, preferredTime: e.target.value }))}
                placeholder="10:00 AM"
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs text-[#26352F] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Primary Health Concern *</label>
            <textarea
              rows={2}
              required
              value={newLead.concern}
              onChange={(e) => setNewLead((l) => ({ ...l, concern: e.target.value }))}
              placeholder="PCOS symptoms, irregular cycle consultation inquiry..."
              className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2.5 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E5E9E3] text-xs font-semibold text-[#58685F] hover:bg-[#F6F4EC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingLead}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-60 text-white text-xs font-semibold"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {creatingLead ? 'Saving...' : 'Save Lead'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default AdminLeads;
