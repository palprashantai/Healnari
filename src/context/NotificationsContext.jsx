import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';
import { apiFetch, getTokens } from '../lib/apiClient.js';

import { playNotificationSoundForType } from '../lib/notificationAudio.js';

const RAW_API_URL = import.meta.env.VITE_API_URL;
const SOCKET_URL = RAW_API_URL ? RAW_API_URL.replace(/\/api\/?$/, '') : 'http://localhost:5000';

const NotificationsContext = createContext(null);

export function useNotifications() {
  return useContext(NotificationsContext);
}

/** Icon/colour presentation for each backend notification `type` — see
 * AppointmentsService.notifyStatusChange / callNext / CommunicationsService
 * on the vision backend for where these are emitted. */
export const NOTIFICATION_STYLE = {
  appointment_requested: { icon: 'fa-calendar-plus', color: 'text-amber-600 bg-amber-50' },
  appointment_approved:  { icon: 'fa-calendar-check', color: 'text-aubergine-600 bg-aubergine-50' },
  appointment_cancelled: { icon: 'fa-calendar-xmark', color: 'text-rose-600 bg-rose-50' },
  appointment_called:    { icon: 'fa-bell', color: 'text-emerald-600 bg-emerald-50' },
  appointment_delayed:   { icon: 'fa-clock', color: 'text-amber-600 bg-amber-50' },
  broadcast:              { icon: 'fa-bullhorn', color: 'text-sage-600 bg-sage-50' },
  payment_success:        { icon: 'fa-circle-check', color: 'text-emerald-600 bg-emerald-50' },
  payment_received:       { icon: 'fa-hand-holding-dollar', color: 'text-emerald-600 bg-emerald-50' },
  refund_processed:       { icon: 'fa-rotate-left', color: 'text-sage-600 bg-sage-50' },
};
export const DEFAULT_NOTIFICATION_STYLE = { icon: 'fa-bell', color: 'text-slate-600 bg-slate-100' };

// Cross-tab sync: accepting/declining a ringing call in one tab must silence
// it in every other open tab for the same login (same browser, same user).
const CALL_CHANNEL_NAME = 'healnari-call';

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const [notifications, setNotifications] = useState([]);
  const [incomingCall, setIncomingCall] = useState(null); // { appointmentId, title, message } | null
  // Set whenever a `call_cancelled' arrives, independent of `incomingCall` —
  // this is what an *active* call screen (the caller, still waiting for the
  // other side to pick up) watches to hang itself up when declined, not just
  // the ring screen.
  const [callDeclinedId, setCallDeclinedId] = useState(null);
  const socketRef = useRef(null);
  const callChannelRef = useRef(null);

  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const loadingMoreRef = useRef(false);
  const activeUserIdRef = useRef(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    let preferenceChanged = false;
    const applyPreferences = (event) => {
      preferenceChanged = true;
      const enabled = event.detail?.sound_enabled !== false;
      soundEnabledRef.current = enabled;
      setSoundEnabled(enabled);
    };
    window.addEventListener('healnari_notification_preferences_updated', applyPreferences);

    if (!user?.id) {
      soundEnabledRef.current = true;
      setSoundEnabled(true);
      return () => window.removeEventListener('healnari_notification_preferences_updated', applyPreferences);
    }

    apiFetch('/notifications/preferences')
      .then(preferences => {
        if (preferenceChanged) return;
        const enabled = preferences?.sound_enabled !== false;
        soundEnabledRef.current = enabled;
        setSoundEnabled(enabled);
      })
      .catch(() => {});

    return () => window.removeEventListener('healnari_notification_preferences_updated', applyPreferences);
  }, [user?.id]);

  const fetchNotifications = useCallback(async (pageNum = 1, append = false) => {
    if (append && loadingMoreRef.current) return;
    if (append) {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const res = await apiFetch(`/notifications?page=${pageNum}&limit=20`);
      const newItems = Array.isArray(res?.items) ? res.items : [];
      setNotifications(prev => {
        const merged = new Map();
        (append ? [...prev, ...newItems] : [...newItems, ...prev]).forEach(item => {
          if (item?.id && !merged.has(item.id)) merged.set(item.id, item);
        });
        return [...merged.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      });
      setHasMore(pageNum < (res.totalPages || 0));
      setPage(pageNum);
    } catch (error) {
      setLoadError(error?.message || 'Notifications could not be loaded.');
    }
    finally {
      if (append) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      } else setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) {
      activeUserIdRef.current = null;
      setNotifications([]);
      setHasMore(false);
      setLoadError(null);
      setLoading(false);
      setLoadingMore(false);
      loadingMoreRef.current = false;
      return;
    }
    if (activeUserIdRef.current !== user.id) {
      activeUserIdRef.current = user.id;
      setNotifications([]);
      setPage(1);
      setHasMore(false);
    }
    fetchNotifications(1);
  }, [user?.id, fetchNotifications]);

  const loadMore = useCallback(() => {
    if (hasMore) {
      fetchNotifications(page + 1, true);
    }
  }, [hasMore, page, fetchNotifications]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel(CALL_CHANNEL_NAME);
    callChannelRef.current = channel;
    channel.onmessage = (event) => {
      if (event.data?.type === 'clear') {
        setIncomingCall(prev => (prev?.appointmentId === event.data.appointmentId ? null : prev));
      }
    };
    return () => channel.close();
  }, []);

  useEffect(() => {
    if (!user) return;
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      auth: { token: getTokens()?.accessToken || null },
    });
    socketRef.current = socket;

    socket.on('notification', (notif) => {
      setNotifications(prev => {
        if (notif?.id && prev.some(item => item.id === notif.id)) return prev;
        return [notif, ...prev].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      });

      const appointmentId = notif.data?.appointmentId;
      if (notif.type === 'appointment_called' && appointmentId) {
        setIncomingCall(prev => (prev?.appointmentId === appointmentId ? prev : {
          appointmentId,
          title: notif.title,
          message: notif.message,
          avatarUrl: notif.data?.callerAvatarUrl || null,
        }));
        return; // ring screen covers this — skip the toast, it'd just be noise underneath it
      }
      if (notif.type === 'call_cancelled' && appointmentId) {
        setIncomingCall(prev => (prev?.appointmentId === appointmentId ? null : prev));
        setCallDeclinedId(appointmentId);
      }

      const isNegative = notif.type === 'appointment_cancelled' || notif.type === 'call_cancelled';
      toast(notif.title, isNegative ? 'warning' : 'success');

      // Broadcast event so ClinicDataContext and active views refresh appointments in real-time
      if ([
        'appointment_approved',
        'appointment_requested',
        'appointment_cancelled',
        'appointment_rescheduled',
        'appointment_confirmed',
        'payment_success',
        'payment_confirmed',
        'refund_processed'
      ].includes(notif.type) || appointmentId) {
        window.dispatchEvent(new CustomEvent('healnari_appointments_updated', { detail: notif }));
      }

      // Play calm healthcare notification chime
      if (notif.type !== 'call_cancelled' && soundEnabledRef.current) {
        playNotificationSoundForType(notif.type);
      }
    });

    return () => socket.disconnect();
  }, [user]);

  const clearIncomingCall = useCallback((appointmentId) => {
    setIncomingCall(null);
    callChannelRef.current?.postMessage({ type: 'clear', appointmentId });
  }, []);

  const acceptCall = useCallback((appointmentId) => {
    clearIncomingCall(appointmentId);
  }, [clearIncomingCall]);

  const declineCall = useCallback(() => {
    if (!incomingCall) return;
    const { appointmentId } = incomingCall;
    clearIncomingCall(appointmentId);
    // Tell the backend so it can ring off the caller's side too — otherwise
    // they're left staring at a "ringing…" screen that never resolves.
    apiFetch(`/appointments/${appointmentId}/decline-call`, { method: 'POST' }).catch(() => {});
  }, [incomingCall, clearIncomingCall]);

  const clearCallDeclined = useCallback(() => setCallDeclinedId(null), []);

  const markAllRead = useCallback(async () => {
    const previous = notifications;
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    try {
      await apiFetch('/notifications/read-all', { method: 'PUT' });
      setLoadError(null);
      return true;
    } catch (error) {
      setNotifications(previous);
      setLoadError(error?.message || 'Notifications could not be updated.');
      return false;
    }
  }, [notifications]);

  const markRead = useCallback(async (id) => {
    const previous = notifications.find(item => item.id === id);
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PUT' });
      setLoadError(null);
      return true;
    } catch (error) {
      if (previous) setNotifications(items => items.map(item => item.id === id ? previous : item));
      setLoadError(error?.message || 'Notification could not be updated.');
      return false;
    }
  }, [notifications]);

  const refreshNotifications = useCallback(() => fetchNotifications(1), [fetchNotifications]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const value = useMemo(() => ({
    notifications,
    unreadCount,
    loading,
    loadingMore,
    loadError,
    refreshNotifications,
    soundEnabled,
    markAllRead,
    markRead,
    incomingCall,
    acceptCall,
    declineCall,
    callDeclinedId,
    clearCallDeclined,
    loadMore,
    hasMore,
  }), [
    notifications,
    unreadCount,
    loading,
    loadingMore,
    loadError,
    refreshNotifications,
    soundEnabled,
    markAllRead,
    markRead,
    incomingCall,
    acceptCall,
    declineCall,
    callDeclinedId,
    clearCallDeclined,
    loadMore,
    hasMore,
  ]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
