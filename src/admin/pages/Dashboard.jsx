import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { formatCurrency } from '../../lib/currency.js';
import { DashboardFilterBar } from '../../components/dashboard/DashboardFilterBar.jsx';
import { KPITrendCard } from '../../components/dashboard/KPITrendCard.jsx';
import { DashboardEmptyState } from '../../components/dashboard/DashboardEmptyState.jsx';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ChartTooltip } from '../../components/charts/ChartTooltip.jsx';
import { standardCartesianGrid, standardXAxis, standardYAxis } from '../../components/charts/chartTheme.js';
import { useAdminScope } from '../../context/AdminScopeContext.jsx';

const COUNTRY_FLAGS = {
  IN: '🇮🇳',
  US: '🇺🇸',
};

const COUNTRY_NAMES = {
  IN: 'India',
  US: 'United States & International',
};

/* ─── Modals ─────────────────────────────────── */
function DocumentViewerModal({ isOpen, onClose, doctor, onResolve }) {
  const [reason, setReason] = useState('');
  if (!doctor) return null;
  const docs = doctor.docs || [];
  const primaryDoc = docs[0];
  const docUrl = doctor.licenseFileUrl || (typeof primaryDoc === 'object' ? primaryDoc?.url : null);
  const countryCode = doctor.country || 'IN';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Verify Medical Credentials — ${doctor.full_name || doctor.name}`} size="lg">
      <div className="space-y-4">
        <div className="flex items-center justify-between p-3.5 bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">{COUNTRY_FLAGS[countryCode] || '🌍'}</span>
            <div>
              <p className="text-xs font-bold text-[#26352F]">{COUNTRY_NAMES[countryCode] || 'Clinical Practice'}</p>
              <p className="text-[11px] text-[#244C40] font-semibold">Council: {doctor.medical_council || 'State Medical Licensing Board'}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-white text-[#244C40] border border-[#E5E9E3]">
            {doctor.verificationStatus || 'Submitted'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <div className="w-full sm:w-1/3 space-y-2">
            <h4 className="text-xs font-bold text-[#58685F] uppercase tracking-wider mb-2">Submitted Credentials</h4>
            {docs.length === 0 ? (
              <p className="text-xs text-[#58685F]">No files attached.</p>
            ) : (
              docs.map((d, i) => {
                const label = typeof d === 'string' ? d : d.name || 'Credential Document';
                return (
                  <div key={i} className="p-3 bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl">
                    <i className="fas fa-file-pdf text-rose-500 mr-2"></i>
                    <span className="text-xs font-bold text-[#26352F]">{label}</span>
                  </div>
                );
              })
            )}
          </div>
          <div className="w-full sm:w-2/3 bg-[#F6F4EC] rounded-2xl flex flex-col items-center justify-center min-h-[220px] border border-[#E5E9E3] p-6 text-center">
            {docUrl && docUrl.startsWith('http') ? (
              <a href={docUrl} target="_blank" rel="noreferrer" className="px-4 py-2.5 rounded-xl bg-[#244C40] text-white text-xs font-semibold hover:bg-[#1b3a30]">
                Open Uploaded Credential Document
              </a>
            ) : (
              <>
                <i className="fas fa-id-card text-[#244C40] text-3xl mb-3"></i>
                <span className="text-[#26352F] text-sm font-bold">Manual Registry Verification Required</span>
                <span className="text-[#58685F] text-xs mt-1">
                  Reg No: {doctor.registration_no || doctor.regNo || 'Not provided'} • {doctor.medical_council || 'State Medical Council'}
                </span>
              </>
            )}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-[#26352F] mb-1 block">Review Note / Rejection Reason</label>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Optional approval note or mandatory explanation if rejecting / requesting info..."
            className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-xs text-[#26352F]"
          />
        </div>

        <div className="flex flex-wrap gap-2.5 pt-3 border-t border-[#E5E9E3]">
          <button onClick={() => onResolve(doctor.id, 'needs_info', reason)} className="px-4 bg-amber-50 text-amber-800 hover:bg-amber-100 font-bold py-2.5 rounded-xl text-xs border border-amber-200 transition-colors">
            Request Info
          </button>
          <button onClick={() => onResolve(doctor.id, 'rejected', reason)} className="flex-1 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold py-2.5 rounded-xl text-xs border border-rose-200 transition-colors">
            Reject Credentials
          </button>
          <button onClick={() => onResolve(doctor.id, 'approved', reason)} className="flex-1 bg-[#244C40] hover:bg-[#1b3a30] text-white font-bold py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-2">
            <i className="fas fa-check-circle"></i> Approve &amp; Verify Doctor
          </button>
        </div>
      </div>
    </Modal>
  );
}

function RefundModal({ isOpen, onClose, refund, onProcess }) {
  if (!refund) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Process Multi-Currency Refund — ${refund.patient_name}`} size="sm">
      <div className="space-y-4">
        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3 text-sm">
          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-xs font-bold">Refund Amount</span>
            <span className="font-black text-lg text-slate-900 font-sans">
              {formatCurrency(refund.amount, refund.currency || 'INR')}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-xs font-bold">Cancellation Reason</span>
            <span className="font-bold text-slate-700 text-xs">{refund.reason || 'Patient cancelled session'}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-xs font-bold">Payment Rail</span>
            <span className="font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200 text-[10px]">
              <i className="fas fa-credit-card mr-1 text-aubergine-600"></i>{refund.gateway || 'Stripe Global / Cashfree'}
            </span>
          </div>
        </div>
        <button onClick={() => onProcess(refund.id)} 
          className="w-full bg-slate-900 hover:bg-aubergine-700 text-white font-bold py-3 rounded-xl text-sm transition-colors shadow-md flex items-center justify-center gap-2">
          <i className="fas fa-rotate-left"></i> Initiate Multi-Currency Reversal
        </button>
      </div>
    </Modal>
  );
}

function TicketModal({ isOpen, onClose, ticket, onResolve, toast }) {
  if (!ticket) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Support Inquiry #${String(ticket.id).slice(0, 8)}`} size="md">
      <div className="space-y-4">
        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-sm">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-800">{ticket.user_name}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-600 uppercase">{ticket.user_role}</span>
            </div>
            <span className="text-xs">{COUNTRY_FLAGS[ticket.country] || '🌍'}</span>
          </div>
          <p className="text-slate-700 text-xs mb-3">{ticket.issue}</p>
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Priority: <span className={ticket.priority === 'High' ? 'text-rose-600 font-bold' : 'font-bold text-slate-600'}>{ticket.priority}</span></span>
            <span>{new Date(ticket.created_at).toLocaleString()}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { toast('Ticket escalated to International Telehealth Ops.', 'info'); onClose(); }} className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-sm transition-colors border border-slate-200">
            Escalate
          </button>
          <button onClick={() => onResolve(ticket.id)} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-sm transition-colors shadow-md flex justify-center items-center gap-2">
            <i className="fas fa-check"></i> Mark Resolved
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ─── Main Admin Dashboard Component ─────────────────────────── */
function AdminDashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  const { scope, resetScope } = useAdminScope();

  // Filters & Reporting Currency
  const [reportingCurrency, setReportingCurrency] = useState('INR');
  const [dateRange, setDateRange] = useState('30D');
  const [selectedRegion, setSelectedRegion] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQueueTab, setActiveQueueTab] = useState('verifications'); // 'verifications' | 'refunds' | 'tickets'

  // Synchronize dashboard with active facility / practice domain scope
  useEffect(() => {
    if (!scope) return;
    if (scope.type === 'region') {
      setSelectedRegion(scope.country || 'ALL');
      if (scope.currency) setReportingCurrency(scope.currency);
    } else if (scope.type === 'specialty') {
      setSearchQuery(scope.label || '');
    } else if (scope.type === 'clinic') {
      setSearchQuery(scope.label || '');
    } else if (scope.type === 'global') {
      setSelectedRegion('ALL');
      setSearchQuery('');
    }
  }, [scope]);

  // Data states from backend API
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState([]);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [verifications, setVerifications] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [tickets, setTickets] = useState([]);
  
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [selectedRefund, setSelectedRefund] = useState(null);
  const [selectedTicket, setSelectedTicket] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    try {
      const qParams = new URLSearchParams({
        reportingCurrency,
        ...(dateRange && dateRange !== 'All' ? { range: dateRange } : {}),
      });
      const [dashStats, sysHealth, pendingVerifs, refundList, ticketList, analytics, scData] = await Promise.all([
        apiFetch(`/admin/dashboard?${qParams}`),
        apiFetch('/admin/system-health'),
        apiFetch('/admin/verifications'),
        apiFetch('/admin/refunds'),
        apiFetch('/admin/tickets'),
        apiFetch(`/admin/analytics?${qParams}`).catch(() => null),
        apiFetch(`/admin/analytics/scorecard?${qParams}`).catch(() => null),
      ]);
      setStats(dashStats);
      setHealth(sysHealth || []);
      setVerifications(pendingVerifs || []);
      setRefunds((refundList || []).filter(r => r.status === 'Pending'));
      setTickets((ticketList || []).filter(t => t.status !== 'Resolved'));
      setAnalyticsData(analytics);
      if (scData) setScorecard(scData);
    } catch (err) {
      console.error(err);
      toast(err.message || 'Failed to load admin telemetry', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast, reportingCurrency, dateRange]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
    toast('Global telemetry refreshed from backend API.', 'success');
  };

  const handleResolveVerification = async (id, status, reason) => {
    try {
      await apiFetch(`/admin/verifications/${id}`, {
        method: 'PUT',
        body: reason?.trim() ? { status, reason: reason.trim() } : { status },
      });
      toast(`Doctor verification updated (${status})`, 'success');
      setSelectedDoc(null);
      if (status === 'approved' || status === 'rejected') {
        setVerifications(prev => prev.filter(v => v.id !== id));
      }
      fetchDashboardData();
    } catch {
      toast('Failed to update verification', 'error');
    }
  };

  const handleProcessRefund = async (id) => {
    try {
      await apiFetch(`/admin/refunds/${id}/process`, { method: 'PUT' });
      toast(`Multi-currency refund reversed to card/wallet source.`, 'success');
      setSelectedRefund(null);
      setRefunds(prev => prev.filter(r => r.id !== id));
      fetchDashboardData();
    } catch {
      toast('Failed to process refund', 'error');
    }
  };

  const handleResolveTicket = async (id) => {
    try {
      await apiFetch(`/admin/tickets/${id}/resolve`, { method: 'PUT' });
      toast('Inquiry resolved and patient notified.', 'success');
      setSelectedTicket(null);
      setTickets(prev => prev.filter(t => t.id !== id));
      fetchDashboardData();
    } catch {
      toast('Failed to resolve ticket', 'error');
    }
  };

  // Filtered Queues
  const filteredVerifications = useMemo(() => {
    return verifications.filter(v => {
      const matchSearch = !searchQuery || (v.full_name || v.name || '').toLowerCase().includes(searchQuery.toLowerCase()) || (v.specialty || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchRegion = selectedRegion === 'ALL' || (v.country || 'US') === selectedRegion;
      return matchSearch && matchRegion;
    });
  }, [verifications, searchQuery, selectedRegion]);

  const filteredRefunds = useMemo(() => {
    return refunds.filter(r => {
      const matchSearch = !searchQuery || (r.patient_name || '').toLowerCase().includes(searchQuery.toLowerCase()) || (r.reason || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchRegion = selectedRegion === 'ALL' || (r.currency === 'USD' ? 'US' : 'IN') === selectedRegion;
      return matchSearch && matchRegion;
    });
  }, [refunds, searchQuery, selectedRegion]);

  const filteredTickets = useMemo(() => {
    return tickets.filter(t => {
      const matchSearch = !searchQuery || (t.user_name || '').toLowerCase().includes(searchQuery.toLowerCase()) || (t.issue || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchRegion = selectedRegion === 'ALL' || (t.country || 'US') === selectedRegion;
      return matchSearch && matchRegion;
    });
  }, [tickets, searchQuery, selectedRegion]);

  // Real consultation trend data from backend analytics or empty
  const consultationTrendData = useMemo(() => {
    if (analyticsData?.crossBorderTrends && analyticsData.crossBorderTrends.length > 0) {
      return analyticsData.crossBorderTrends.map(t => ({
        day: t.month,
        consults: (t.International || 0) + (t.Domestic || 0),
        international: t.International || 0,
        domestic: t.Domestic || 0,
      }));
    }
    return [];
  }, [analyticsData]);

  const totalAlertsCount = verifications.length + refunds.length + tickets.length;
  const totalRevenueNumber = Number(stats?.platformRevenue || 0);

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* ═══ ADMIN COMMAND CENTER HEADER ═══ */}
      <div className="relative rounded-2xl overflow-hidden bg-[#162E27] border border-[#244C40] shadow-card">
        <div className="relative z-10 px-6 py-6 sm:px-8 sm:py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 sm:gap-5">
            {/* Command Icon */}
            <div className="shrink-0 w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-2xl sm:text-3xl text-white">
              <i className="fas fa-shield-halved text-[#C8D9CE]"></i>
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="text-[10px] font-mono font-black tracking-widest text-forest-200/90 uppercase bg-white/10 px-2.5 py-0.5 rounded-full border border-white/15">
                  Admin Command Center
                </span>
                <span className="text-[10px] text-white/60 font-medium">• Live Telemetry</span>
                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-950/50 border border-emerald-400/40 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {reportingCurrency === 'INR' ? '🇮🇳 INR Settlement Active' : '🇺🇸 USD Settlement Active'}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-tight drop-shadow-sm flex items-center gap-2">
                <span>Global Telehealth Operations</span>
                <span className="inline-block">🌐</span>
              </h1>
              <p className="text-xs sm:text-sm text-forest-100/80 mt-0.5 font-medium">
                Cross-border clinical governance, physician credentialing &amp; multi-currency settlement.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            {/* Real-time Reporting Currency Switcher */}
            <div className="bg-white/15 backdrop-blur-sm p-1 rounded-2xl border border-white/25 flex items-center shadow-xs">
              <button
                type="button"
                onClick={() => setReportingCurrency('INR')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                  reportingCurrency === 'INR'
                    ? 'bg-white text-forest-950 shadow-md'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <span>🇮🇳</span> INR (₹)
              </button>
              <button
                type="button"
                onClick={() => setReportingCurrency('USD')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                  reportingCurrency === 'USD'
                    ? 'bg-white text-forest-950 shadow-md'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <span>🇺🇸</span> USD ($)
              </button>
            </div>

            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-2 bg-white text-forest-950 hover:bg-forest-50 disabled:opacity-50 font-black px-4 py-2.5 rounded-xl transition-all text-xs shadow-md active:scale-95"
            >
              <i className={`fas fa-rotate-right text-forest-600 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh Telemetry</span>
            </button>
          </div>
        </div>
      </div>

      {/* Active Scoped Facility Banner */}
      {scope && scope.type !== 'global' && (
        <div className="bg-aubergine-50/90 border border-aubergine-200/90 rounded-2xl p-3 px-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs text-aubergine-950 shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-aubergine-700 text-white flex items-center justify-center text-xs shadow-2xs">
              <i className={`fas ${scope.icon || 'fa-building-circle-check'}`}></i>
            </div>
            <div>
              <span className="text-slate-500 font-bold uppercase text-[10px] tracking-wider block">
                Scoped Facility Domain
              </span>
              <span className="font-extrabold text-sm text-aubergine-950">
                {scope.label}
              </span>
              {scope.sublabel && (
                <span className="text-slate-500 font-medium ml-2">({scope.sublabel})</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={resetScope}
            className="bg-white hover:bg-aubergine-100 text-aubergine-800 border border-aubergine-200 font-bold px-3 py-1.5 rounded-xl transition-colors shadow-2xs text-xs flex items-center gap-1.5"
          >
            <i className="fas fa-xmark text-[10px]"></i> Reset to All Facilities (Global)
          </button>
        </div>
      )}

      {/* Global Filter Bar */}
      <DashboardFilterBar
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search across verification queue, refunds, or support inquiries..."
        filters={[
          {
            key: 'currency',
            label: 'Currency',
            value: reportingCurrency,
            onChange: setReportingCurrency,
            options: [
              { label: '🇮🇳 India Base (INR ₹)', value: 'INR' },
              { label: '🇺🇸 US & Global (USD $)', value: 'USD' },
            ],
          },
          {
            key: 'region',
            label: 'Region',
            value: selectedRegion,
            onChange: setSelectedRegion,
            options: [
              { label: 'All Regions (Global)', value: 'ALL' },
              { label: '🇮🇳 India (INR)', value: 'IN' },
              { label: '🇺🇸 United States & International (USD)', value: 'US' },
            ],
          },
        ]}
        onReset={() => {
          setDateRange('30D');
          setSelectedRegion('ALL');
          setReportingCurrency('INR');
          setSearchQuery('');
        }}
      />

      {/* Operational Bottlenecks & Action Center Triage Bar */}
      {totalAlertsCount > 0 ? (
        <div className="bg-amber-50/90 border border-amber-300/80 rounded-2xl p-4.5 shadow-xs animate-fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black text-sm shadow-2xs">
                <i className="fas fa-triangle-exclamation"></i>
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  Operational Bottlenecks Pending
                  <span className="bg-amber-200/80 text-amber-900 text-[10px] font-black px-2 py-0.5 rounded-full">
                    {totalAlertsCount} Items Require Action
                  </span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {verifications.length} physician board verifications, {refunds.length} pending refunds, and {tickets.length} support inquiries require resolution.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setActiveQueueTab('verifications')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeQueueTab === 'verifications'
                    ? 'bg-aubergine-800 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Board Queue ({verifications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveQueueTab('refunds')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeQueueTab === 'refunds'
                    ? 'bg-aubergine-800 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Refunds ({refunds.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveQueueTab('tickets')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeQueueTab === 'tickets'
                    ? 'bg-aubergine-800 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Tickets ({tickets.length})
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl px-4 py-3 flex items-center justify-between text-xs text-emerald-800 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="font-bold">Platform Operations Healthy</span>
            <span className="text-emerald-700/80 hidden sm:inline">— 0 pending physician verifications, 0 refund disputes, all payment &amp; compliance rails running normally.</span>
          </div>
          <span className="text-[11px] font-bold text-emerald-700 bg-white border border-emerald-200 px-2.5 py-0.5 rounded-full">
            All Systems Nominal
          </span>
        </div>
      )}

      {/* Product Health & Marketplace Decision Engine */}
      {scorecard?.diagnosis && (
        <div className="bg-gradient-to-r from-slate-900 via-aubergine-950 to-slate-900 border border-aubergine-800/80 rounded-2xl p-5 shadow-lg text-white space-y-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg font-black ${
                scorecard.diagnosis.bottleneck === 'HEALTHY'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              }`}>
                {scorecard.diagnosis.bottleneck === 'HEALTHY' ? '✓' : '⚡'}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-aubergine-300">Marketplace Health Diagnosis</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    scorecard.diagnosis.bottleneck === 'HEALTHY' ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'
                  }`}>
                    {scorecard.diagnosis.bottleneck}
                  </span>
                </div>
                <h3 className="text-base font-black text-white mt-0.5">{scorecard.diagnosis.headline}</h3>
              </div>
            </div>
            <div className="bg-white/10 px-3.5 py-1.5 rounded-xl border border-white/10 text-xs flex items-center gap-2 self-stretch md:self-auto">
              <span className="text-aubergine-300 font-bold">Action:</span>
              <span className="font-semibold text-slate-100">{scorecard.diagnosis.primaryAction}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-2.5 pt-3 border-t border-white/10 text-xs">
            <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
              <span className="text-slate-400 text-[10px] font-bold block">Patient/Doc Ratio</span>
              <span className="font-mono font-black text-white text-sm">{scorecard.dimensions.acquisition.patientToDoctorRatio}:1</span>
            </div>
            <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
              <span className="text-slate-400 text-[10px] font-bold block">Payment Conv.</span>
              <span className="font-mono font-black text-emerald-400 text-sm">{scorecard.dimensions.conversion.paymentConversionRate}</span>
            </div>
            <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
              <span className="text-slate-400 text-[10px] font-bold block">Clinical Completion</span>
              <span className="font-mono font-black text-sage-400 text-sm">{scorecard.dimensions.quality.completionRate}</span>
            </div>
            <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
              <span className="text-slate-400 text-[10px] font-bold block">No-Show Rate</span>
              <span className="font-mono font-black text-amber-300 text-sm">{scorecard.dimensions.quality.noShowRate}</span>
            </div>
            <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
              <span className="text-slate-400 text-[10px] font-bold block">Repeat Patients</span>
              <span className="font-mono font-black text-blush-300 text-sm">{scorecard.dimensions.retention.repeatPatientRate}</span>
            </div>
            <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
              <span className="text-slate-400 text-[10px] font-bold block">AI Credits Used</span>
              <span className="font-mono font-black text-forest-300 text-sm">{scorecard.dimensions.ai.totalCreditsConsumed.toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}

      {/* Level 1: Tier-1 Critical KPI Cards Grid (Real Backend Data) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard
          title="Global Patients"
          value={(stats?.totalPatients ?? 0).toLocaleString()}
          period="Total Registered Patient Base"
          icon="fa-globe"
          colorScheme="purple"
          drillDownLabel="View Directory"
          onDrillDown={() => navigate('/admin-dashboard/users')}
          loading={loading}
        />

        <KPITrendCard
          title="Licensed Specialists"
          value={(stats?.activeDoctors ?? 0).toLocaleString()}
          period="Active Verified Physicians"
          icon="fa-user-doctor"
          colorScheme="purple"
          badgeText={`${verifications.length} Pending`}
          drillDownLabel="Manage Doctors"
          onDrillDown={() => navigate('/admin-dashboard/doctors')}
          loading={loading}
        />

        <KPITrendCard
          title="Gross Platform Volume"
          value={formatCurrency(stats?.grossVolume ?? totalRevenueNumber, stats?.grossVolumeCurrency || reportingCurrency, { hideCode: true })}
          unit={stats?.grossVolumeCurrency || reportingCurrency}
          period={`Consultations & AI Plans (${stats?.grossVolumeCurrency || reportingCurrency})`}
          icon="fa-money-bill-trend-up"
          colorScheme="purple"
          badgeText={stats?.aiSubscriptionRevenue ? `+${formatCurrency(stats.aiSubscriptionRevenue, stats?.grossVolumeCurrency || reportingCurrency, { hideCode: true })} AI` : undefined}
          drillDownLabel="View Revenue"
          onDrillDown={() => navigate('/admin-dashboard/revenue')}
          loading={loading}
        />

        <KPITrendCard
          title="Platform Retained Revenue"
          value={formatCurrency(stats?.platformRevenue ?? 0, stats?.platformRevenueCurrency || reportingCurrency, { hideCode: true })}
          unit={stats?.platformRevenueCurrency || reportingCurrency}
          period={`Commission & 100% AI Plans (${stats?.platformRevenueCurrency || reportingCurrency})`}
          icon="fa-sack-dollar"
          colorScheme="purple"
          drillDownLabel="View Settlements"
          onDrillDown={() => navigate('/admin-dashboard/revenue')}
          loading={loading}
        />
      </div>

      {/* Real-Time Operational & Settlement Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Today's Appts", value: stats?.todayAppointments ?? 0, link: '/admin-dashboard/appointments' },
          { label: 'Verified Doctors', value: `${stats?.verifiedDoctors ?? 0} / ${stats?.registeredDoctors ?? stats?.activeDoctors ?? 0}`, link: '/admin-dashboard/doctors' },
          { label: 'Doctor Payable', value: formatCurrency(stats?.doctorPayableTotal ?? 0, stats?.platformRevenueCurrency || reportingCurrency, { hideCode: true }), link: '/admin-dashboard/revenue' },
          { label: 'Pending Payouts', value: `${stats?.pendingPayoutsCount ?? 0} (${formatCurrency(stats?.pendingPayoutsAmount ?? 0, stats?.platformRevenueCurrency || reportingCurrency, { hideCode: true })})`, link: '/admin-dashboard/revenue' },
          { label: 'Cancelled / No-Show', value: `${stats?.cancelledAppointments ?? 0} / ${stats?.noShowAppointments ?? 0}`, link: '/admin-dashboard/appointments' },
          { label: 'Failed Payments', value: stats?.failedPaymentsCount ?? 0, link: '/admin-dashboard/reports', warn: (stats?.failedPaymentsCount ?? 0) > 0 },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.link)}
            className="text-left bg-white border border-[#E5E9E3] hover:border-[#244C40] rounded-2xl p-3.5 transition-colors"
          >
            <p className="text-[11px] font-medium text-[#58685F]">{item.label}</p>
            <p className={`text-base font-bold mt-0.5 ${item.warn ? 'text-rose-600' : 'text-[#26352F]'}`}>
              {item.value}
            </p>
          </button>
        ))}
      </div>

      {/* Level 2: Real-time Telemetry Trend & SLA Health */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Monthly Patient Enrollment Trajectory (2 Cols) */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="flex justify-between items-center mb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-aubergine-600 animate-pulse"></span>
                <h2 className="font-black text-slate-900 text-base">Patient Enrollment Trajectory</h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">Monthly patient acquisition across international and domestic cohorts.</p>
            </div>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">
              Live Enrollment Telemetry
            </span>
          </div>

          {consultationTrendData.length === 0 ? (
            <DashboardEmptyState
              icon="fa-chart-area"
              title="No Patient Trends Recorded Yet"
              description="Historical monthly growth will display here once patient accounts are created."
            />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={consultationTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIntlDash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#789985" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="#789985" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorDomDash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#244C40" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="#244C40" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid {...standardCartesianGrid} />
                  <XAxis dataKey="day" {...standardXAxis} />
                  <YAxis {...standardYAxis} allowDecimals={false} />
                  <Tooltip content={<ChartTooltip unit="Signups" />} />
                  <Area type="monotone" dataKey="international" name="International Signups" stroke="#789985" strokeWidth={2.5} fillOpacity={1} fill="url(#colorIntlDash)" />
                  <Area type="monotone" dataKey="domestic" name="Domestic Signups" stroke="#244C40" strokeWidth={2.5} fillOpacity={1} fill="url(#colorDomDash)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2 justify-between items-center text-xs">
            <span className="text-slate-500 font-medium">Completed Consultations: <strong className="text-slate-900">{stats?.completedConsultations ?? 0}</strong></span>
            <span className="text-slate-500 font-medium">Total Sessions Booked: <strong className="text-slate-900">{stats?.totalAppointments ?? 0}</strong></span>
          </div>
        </div>

        {/* Global SLA Health Nodes (1 Col) - Real from /admin/system-health */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex flex-col justify-between">
          <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
            <h2 className="font-black text-slate-900 text-sm">System Health &amp; Nodes</h2>
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full border border-emerald-100">
              <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></div> OPERATIONAL
            </span>
          </div>

          <div className="p-5 space-y-3.5 flex-1">
            {health.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">Checking system health...</p>
            ) : (
              health.map((h, i) => (
                <div key={i} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span className="font-bold text-slate-700">{h.name}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-slate-900 font-mono text-[11px]">{h.ping || h.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-4 border-t border-slate-100 bg-slate-50 text-center">
            <button onClick={handleRefresh} className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5 w-full">
              <i className="fas fa-server text-[10px]"></i> Re-ping API Nodes
            </button>
          </div>
        </div>
      </div>

      {/* Level 4 & 5: Interactive Tabbed Action Queues & Investigation Tables */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {/* Table Header & Tabs */}
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveQueueTab('verifications')}
              className={`px-3.5 py-1.5 text-xs font-extrabold rounded-xl transition-all flex items-center gap-2 ${
                activeQueueTab === 'verifications'
                  ? 'bg-aubergine-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-user-doctor"></i>
              <span>Physician Onboarding &amp; Verification</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeQueueTab === 'verifications' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {verifications.length}
              </span>
            </button>

            <button
              onClick={() => setActiveQueueTab('refunds')}
              className={`px-3.5 py-1.5 text-xs font-extrabold rounded-xl transition-all flex items-center gap-2 ${
                activeQueueTab === 'refunds'
                  ? 'bg-aubergine-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-money-bill-transfer"></i>
              <span>Refund Clearance</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeQueueTab === 'refunds' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {refunds.length}
              </span>
            </button>

            <button
              onClick={() => setActiveQueueTab('tickets')}
              className={`px-3.5 py-1.5 text-xs font-extrabold rounded-xl transition-all flex items-center gap-2 ${
                activeQueueTab === 'tickets'
                  ? 'bg-aubergine-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-headset"></i>
              <span>Telehealth Inquiries</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeQueueTab === 'tickets' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {tickets.length}
              </span>
            </button>
          </div>

          <span className="text-xs text-slate-500 font-medium">
            {activeQueueTab === 'verifications' && `${filteredVerifications.length} specialists in queue`}
            {activeQueueTab === 'refunds' && `${filteredRefunds.length} reversal requests in queue`}
            {activeQueueTab === 'tickets' && `${filteredTickets.length} active inquiries in queue`}
          </span>
        </div>

        {/* Tab 1: Physician Verification Queue */}
        {activeQueueTab === 'verifications' && (
          <div className="divide-y divide-slate-100">
            {filteredVerifications.map(v => (
              <div key={v.id} className="px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-aubergine-50 text-aubergine-700 flex items-center justify-center font-black text-sm border border-aubergine-100">
                    {COUNTRY_FLAGS[v.country] || '👩‍⚕️'}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-extrabold text-slate-900 text-sm">{v.full_name || v.name || 'Dr. Specialist'}</p>
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                        {v.country || 'US'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {v.specialty || 'PCOS & Hormone Specialist'} • Council: <span className="font-semibold text-slate-700">{v.medical_council || 'State Board'}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                  <button 
                    onClick={() => setSelectedDoc(v)} 
                    className="bg-white border border-slate-200 hover:border-aubergine-500 hover:text-aubergine-700 text-slate-700 font-extrabold px-4 py-2 rounded-xl text-xs transition-all shadow-xs active:scale-95 flex items-center gap-1.5"
                  >
                    <i className="fas fa-file-shield text-aubergine-600"></i> Verify Credentials
                  </button>
                </div>
              </div>
            ))}

            {filteredVerifications.length === 0 && (
              <DashboardEmptyState
                icon="fa-circle-check"
                title="All Specialist Credentials Clear"
                description="No pending physician onboarding or board licensing applications requiring review."
              />
            )}
          </div>
        )}

        {/* Tab 2: Refund Clearance Queue */}
        {activeQueueTab === 'refunds' && (
          <div className="divide-y divide-slate-100">
            {filteredRefunds.map(r => (
              <div key={r.id} className="px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-extrabold text-slate-900 text-sm">{r.patient_name}</p>
                    <span className="text-[10px] font-mono px-2 py-0.5 bg-amber-50 text-amber-700 rounded border border-amber-200 font-bold">
                      {r.gateway || 'Stripe Global'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Reason: {r.reason || 'Session cancelled by patient'}</p>
                </div>

                <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                  <span className="font-black text-rose-600 font-sans text-base">
                    {formatCurrency(r.amount, r.currency || 'INR')}
                  </span>
                  <button 
                    onClick={() => setSelectedRefund(r)} 
                    className="bg-slate-900 hover:bg-aubergine-700 text-white font-extrabold px-4 py-2 rounded-xl text-xs transition-colors shadow-xs active:scale-95"
                  >
                    Process Reversal
                  </button>
                </div>
              </div>
            ))}

            {filteredRefunds.length === 0 && (
              <DashboardEmptyState
                icon="fa-circle-check"
                title="No Pending Reversals"
                description="All multi-currency refund requests have been settled."
              />
            )}
          </div>
        )}

        {/* Tab 3: Support Inquiries Queue */}
        {activeQueueTab === 'tickets' && (
          <div className="divide-y divide-slate-100">
            {filteredTickets.map(t => (
              <div key={t.id} className="px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <p className="font-extrabold text-slate-900 text-sm">{t.user_name}</p>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 uppercase">{t.user_role}</span>
                    <span className="text-xs">{COUNTRY_FLAGS[t.country] || '🌍'}</span>
                  </div>
                  <p className="text-xs text-slate-600 mb-1">{t.issue}</p>
                  <p className="text-[10px] text-slate-400">{new Date(t.created_at).toLocaleString()}</p>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                  <button onClick={() => setSelectedTicket(t)} className="bg-white border border-slate-200 hover:border-aubergine-400 hover:text-aubergine-700 text-slate-700 font-extrabold px-4 py-2 rounded-xl text-xs transition-all shadow-xs">
                    Review &amp; Act
                  </button>
                </div>
              </div>
            ))}

            {filteredTickets.length === 0 && (
              <DashboardEmptyState
                icon="fa-circle-check"
                title="All Inquiries Resolved"
                description="Patient and physician support tickets are fully up to date."
              />
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      <DocumentViewerModal isOpen={!!selectedDoc} onClose={() => setSelectedDoc(null)} doctor={selectedDoc} onResolve={handleResolveVerification} />
      <RefundModal isOpen={!!selectedRefund} onClose={() => setSelectedRefund(null)} refund={selectedRefund} onProcess={handleProcessRefund} />
      <TicketModal isOpen={!!selectedTicket} onClose={() => setSelectedTicket(null)} ticket={selectedTicket} onResolve={handleResolveTicket} toast={toast} />
    </div>
  );
}

export default AdminDashboard;
