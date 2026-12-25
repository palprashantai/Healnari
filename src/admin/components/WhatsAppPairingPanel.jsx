import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  MessageSquare,
  Power,
  QrCode,
  RefreshCw,
  Send,
  WifiOff,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useToast } from '../../components/Toast.jsx';

const STATE_META = {
  disabled: {
    label: 'Disabled',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
  disconnected: {
    label: 'Disconnected',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
  },
  initializing: {
    label: 'Starting…',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500 animate-pulse',
  },
  qr: {
    label: 'Scan QR Code',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500 animate-pulse',
  },
  authenticated: {
    label: 'Authenticated',
    badge: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
    dot: 'bg-emerald-500 animate-pulse',
  },
  ready: {
    label: 'Connected',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  auth_failure: {
    label: 'Auth Failed',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-600',
  },
};

export function WhatsAppPairingPanel() {
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    'Hello from HealNari! Your WhatsApp notification channel is connected.',
  );
  const [sendingTest, setSendingTest] = useState(false);

  const loadStatus = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await apiFetch('/whatsapp/status');
      setStatus(data);
    } catch (err) {
      if (!silent) {
        toast(err?.message || 'Could not load WhatsApp status.', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Auto-poll while Chromium boots or awaits QR scan
  useEffect(() => {
    if (!status || (status.state !== 'initializing' && status.state !== 'qr' && status.state !== 'authenticated')) {
      return undefined;
    }
    const timer = setInterval(() => {
      loadStatus({ silent: true });
    }, 3000);
    return () => clearInterval(timer);
  }, [status, loadStatus]);

  const handleStart = async () => {
    setBusy(true);
    try {
      const data = await apiFetch('/whatsapp/start', { method: 'POST' });
      setStatus(data);
      toast('WhatsApp session starting — QR will appear in a few seconds.', 'info');
    } catch (err) {
      toast(err?.message || 'Failed to start WhatsApp session.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async (logout = false) => {
    setBusy(true);
    try {
      const data = await apiFetch('/whatsapp/disconnect', {
        method: 'POST',
        body: { logout },
      });
      setStatus(data);
      toast(logout ? 'WhatsApp session logged out.' : 'WhatsApp session disconnected.', 'info');
    } catch (err) {
      toast(err?.message || 'Failed to disconnect WhatsApp session.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async (e) => {
    e.preventDefault();
    if (!testPhone.trim() || !testMessage.trim()) {
      toast('Enter a phone number and message.', 'error');
      return;
    }
    setSendingTest(true);
    try {
      const res = await apiFetch('/whatsapp/send-test', {
        method: 'POST',
        body: { phone: testPhone.trim(), message: testMessage.trim() },
      });
      if (res?.sent) {
        toast('Test WhatsApp message sent!', 'success');
      } else {
        toast(res?.reason || 'WhatsApp message was skipped.', 'warning');
      }
    } catch (err) {
      toast(err?.message || 'Failed to send test message.', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const stateKey = status?.state || 'disconnected';
  const meta = STATE_META[stateKey] || STATE_META.disconnected;

  return (
    <div className="bg-white rounded-2xl border border-[#E5E9E3] shadow-sm overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-[#EDF1EE] bg-[#FCFBF8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE] flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-extrabold text-[#1E2E28] text-sm sm:text-base leading-tight">
              WhatsApp Outbound Pairing
            </h2>
            <p className="text-xs text-[#58685F] mt-0.5 leading-snug">
              Single HealNari number for non-PHI booking confirmations, reminders &amp; prescription links.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${meta.badge}`}>
            <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dot}`} />
            {loading ? 'Loading…' : meta.label}
          </span>
          <button
            type="button"
            onClick={() => loadStatus()}
            disabled={loading || busy}
            aria-label="Refresh WhatsApp status"
            className="w-9 h-9 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#F6F4EC] text-[#244C40] flex items-center justify-center transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-5">
        {!loading && status && !status.enabled && (
          <div className="p-3.5 rounded-xl bg-[#F8F5EC] border border-[#EAE3CE] text-xs text-[#5E4A22] leading-relaxed">
            <strong>WhatsApp transport is disabled.</strong> Set{' '}
            <code className="px-1.5 py-0.5 rounded bg-white border border-[#EAE3CE] font-mono text-[11px]">
              WHATSAPP_ENABLED=true
            </code>{' '}
            on your backend host (recommended ≥ 1 GB RAM + persistent disk for{' '}
            <code className="px-1.5 py-0.5 rounded bg-white border border-[#EAE3CE] font-mono text-[11px]">
              WHATSAPP_AUTH_DIR
            </code>
            ) and restart the API. Email and Web Push continue working normally.
          </div>
        )}

        {status?.lastError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {status.lastError}
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-5 items-start">
          {/* Pairing & Controls */}
          <div className="space-y-4">
            {status?.state === 'qr' && status.qrDataUrl ? (
              <div className="p-4 rounded-2xl border border-[#C8D9CE] bg-[#FCFBF8] flex flex-col items-center text-center">
                <img
                  src={status.qrDataUrl}
                  alt="Scan this QR code with WhatsApp"
                  className="w-56 h-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
                />
                <p className="text-xs font-bold text-[#1E2E28] mt-3">
                  Open WhatsApp → Linked Devices → Link a Device
                </p>
                <p className="text-[11px] text-[#58685F] mt-0.5">
                  QR refreshes automatically every few seconds.
                </p>
              </div>
            ) : status?.connected ? (
              <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-emerald-900">
                    Connected as {status.connectedName || 'HealNari'}
                  </p>
                  <p className="text-xs text-emerald-700 font-mono truncate">
                    {status.connectedNumber ? `+${status.connectedNumber}` : 'Ready to send notifications'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-2xl border border-dashed border-[#C8D9CE] bg-[#FCFBF8] text-center space-y-2">
                {status?.state === 'initializing' ? (
                  <>
                    <Loader2 className="w-7 h-7 text-[#244C40] animate-spin mx-auto" />
                    <p className="text-xs font-bold text-[#26352F]">Starting headless browser…</p>
                  </>
                ) : (
                  <>
                    <QrCode className="w-7 h-7 text-[#7A8C83] mx-auto" />
                    <p className="text-xs font-bold text-[#26352F]">No active WhatsApp session</p>
                    <p className="text-[11px] text-[#58685F]">
                      Start the session to generate a pairing QR code.
                    </p>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
              <button
                type="button"
                onClick={handleStart}
                disabled={busy || !status?.enabled || status?.connected || status?.state === 'initializing'}
                className="col-span-2 sm:col-span-1 sm:flex-1 sm:min-w-[140px] justify-center min-h-10 px-4 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3A31] text-white text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-45"
              >
                <Power className="w-3.5 h-3.5" />
                {status?.state === 'qr' ? 'Regenerate QR' : 'Start Session'}
              </button>
              <button
                type="button"
                onClick={() => handleDisconnect(false)}
                disabled={busy || !status?.enabled || status?.state === 'disconnected'}
                className="justify-center min-h-10 px-3.5 py-2 rounded-xl border border-[#DCE3DE] bg-white hover:bg-[#F6F4EC] text-[#26352F] text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-45"
              >
                <WifiOff className="w-3.5 h-3.5" /> Disconnect
              </button>
              <button
                type="button"
                onClick={() => handleDisconnect(true)}
                disabled={busy || !status?.enabled || !status?.connected}
                className="justify-center min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-45"
              >
                <LogOut className="w-3.5 h-3.5" /> Log Out
              </button>
            </div>
          </div>

          {/* Test Send Form */}
          <form onSubmit={handleSendTest} className="space-y-3 p-4 rounded-2xl bg-[#FCFBF8] border border-[#E5E9E3]">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#58685F]">
              Send Test Message
            </h3>
            <input
              type="tel"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="10-digit mobile or +91..."
              className="w-full bg-white border border-[#DCE3DE] rounded-xl px-3.5 py-2.5 text-sm text-[#1E2E28] placeholder:text-[#7A8C83] focus:outline-none focus:border-[#244C40]"
            />
            <textarea
              rows={3}
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              placeholder="Write a non-PHI test message…"
              className="w-full bg-white border border-[#DCE3DE] rounded-xl px-3.5 py-2.5 text-sm text-[#1E2E28] placeholder:text-[#7A8C83] focus:outline-none focus:border-[#244C40] resize-none"
            />
            <button
              type="submit"
              disabled={sendingTest || !status?.connected}
              className="w-full min-h-10 px-4 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3A31] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45"
            >
              {sendingTest ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {sendingTest ? 'Sending…' : 'Send Test WhatsApp'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
