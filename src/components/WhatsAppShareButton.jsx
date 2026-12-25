import React, { useState } from 'react';
import { apiFetch } from '../lib/apiClient.js';
import { useToast } from './Toast.jsx';

/**
 * Reusable manual WhatsApp share button for prescriptions, invoices, and appointments.
 * Uses the backend whatsapp-web.js session when connected, and automatically falls back
 * to opening wa.me with a pre-filled non-PHI message when the server bot is offline.
 */
export function WhatsAppShareButton({
  type,
  resourceId,
  label = 'WhatsApp',
  title = 'Share via WhatsApp',
  className = '',
  compact = false,
}) {
  const toast = useToast();
  const [sending, setSending] = useState(false);

  const handleShare = async (e) => {
    e?.stopPropagation?.();
    if (!resourceId || sending) return;

    const payload =
      type === 'prescription'
        ? { groupId: String(resourceId) }
        : type === 'invoice'
          ? { paymentId: String(resourceId) }
          : { appointmentId: String(resourceId) };

    setSending(true);
    try {
      const res = await apiFetch(`/whatsapp/share/${type}`, {
        method: 'POST',
        body: payload,
      });
      if (res?.sent) {
        toast('Sent via WhatsApp!', 'success');
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast('Opening WhatsApp to share…', 'info');
      } else {
        toast(res?.reason || 'Could not share via WhatsApp.', 'warning');
      }
    } catch (err) {
      toast(err?.message || 'Failed to share via WhatsApp.', 'error');
    } finally {
      setSending(false);
    }
  };

  const baseClass = compact
    ? 'inline-flex items-center justify-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 hover:underline disabled:opacity-50'
    : 'inline-flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 sm:px-3.5 py-2 rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap';

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={sending || !resourceId}
      title={title}
      className={className || baseClass}
    >
      <i className={sending ? 'fas fa-spinner fa-spin' : 'fab fa-whatsapp text-sm'} aria-hidden="true" />
      <span>{sending ? 'Sending…' : label}</span>
    </button>
  );
}
