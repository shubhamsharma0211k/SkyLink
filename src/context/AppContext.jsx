import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { uid, fareFor } from '../lib/utils';
import { apiFetch } from '../lib/api';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

const LS_SESSION = 'skylink_session';

export const DEFAULT_SETTINGS = {
  businessName: 'SkyLink',
  supportEmail: 'wskylink07@gmail.com',
  supportPhone: '',
  businessAddress: '',
  notifyNewBooking: true,
  notifyCancellation: true,
  notifyNewUser: true,
  emailjsServiceId: 'service_yq0ctlc',
  emailjsTemplateId: 'template_uzu5a6j',
  emailjsPublicKey: '7JUA5HW3OAuM6AvXZ',
  cancellationFeePercent: 20,
  cancellationCutoffHours: 3,
};

function loadSession() {
  try {
    const raw = localStorage.getItem(LS_SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(value) {
  try {
    if (value) localStorage.setItem(LS_SESSION, JSON.stringify(value));
    else localStorage.removeItem(LS_SESSION);
  } catch { /* storage unavailable */ }
}

export function AppProvider({ children }) {
  const [users, setUsers] = useState([]);
  const [audit, setAudit] = useState([]);
  const [messages, setMessages] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [flights, setFlights] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [session, setSession] = useState(() => loadSession());
  const [currentUserState, setCurrentUserState] = useState(null);
  const [superAdminExists, setSuperAdminExists] = useState(true);
  const [loading, setLoading] = useState(true);

  const [pendingBooking, setPendingBooking] = useState(null);
  const [authModal, setAuthModal] = useState(null);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => saveSession(session), [session]);

  const bootstrap = useCallback(async (userId) => {
    const data = await apiFetch('/api/bootstrap', { userId });
    if (data.ok) {
      setFlights(data.flights || []);
      setSettings({ ...DEFAULT_SETTINGS, ...(data.settings || {}) });
      setSuperAdminExists(Boolean(data.hasSuperAdmin));
      setCurrentUserState(data.currentUser || null);
      setBookings(data.bookings || []);
      setUsers(data.users || []);
      setAudit(data.audit || []);
      setMessages(data.messages || []);
      if (userId && !data.currentUser) {
        setSession(null);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    bootstrap(session?.userId);
  }, [bootstrap, session?.userId]);

  // Keep bookings, flights, and users synced across browser tabs (e.g. customer booking -> admin view).
  useEffect(() => {
    const onStorage = (e) => {
      if (!e.key || e.key.startsWith('skylink_')) {
        bootstrap(session?.userId);
      }
    };
    const onFocus = () => bootstrap(session?.userId);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [bootstrap, session?.userId]);

  const currentUser = useMemo(() => {
    if (session?.type !== 'user') return null;
    return users.find((u) => u.id === session.userId) || currentUserState;
  }, [session, users, currentUserState]);

  function notify(message, tone = 'ok') {
    setToast({ message, tone, key: uid('t') });
    window.clearTimeout(notify._t);
    notify._t = window.setTimeout(() => setToast(null), 3800);
  }

  async function sendRegisterOtp(form) {
    return apiFetch('/api/auth/send-otp', { method: 'POST', body: form });
  }

  async function register(form) {
    const res = await apiFetch('/api/auth/register', { method: 'POST', body: form });
    if (res.ok && res.user) {
      setCurrentUserState(res.user);
      setSession({ type: 'user', userId: res.user.id });
    }
    return res;
  }

  async function login(email, password) {
    const res = await apiFetch('/api/auth/login', { method: 'POST', body: { email, password } });
    if (res.ok && res.user) {
      setCurrentUserState(res.user);
      setSession({ type: 'user', userId: res.user.id });
    }
    return res;
  }

  async function logout() {
    if (session?.userId) {
      await apiFetch('/api/auth/logout', { method: 'POST', userId: session.userId });
    }
    setSession(null);
    setCurrentUserState(null);
    setUsers([]);
    setAudit([]);
    setMessages([]);
    setBookings([]);
    setProfileOpen(false);
  }

  async function claimReward(milestonePts) {
    const res = await apiFetch('/api/auth/claim-reward', {
      method: 'POST',
      userId: session?.userId,
      body: { milestonePts },
    });
    if (res.ok && res.user) {
      setCurrentUserState(res.user);
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
    }
    return res;
  }

  async function adminSetFlightStatus(flightId, payload) {
    const res = await apiFetch(`/api/admin/flights/${encodeURIComponent(flightId)}/status`, {
      method: 'POST',
      userId: session?.userId,
      body: payload,
    });
    if (res.ok && res.flight) {
      setFlights((prev) => prev.map((f) => (f.id === flightId ? res.flight : f)));
      if (res.bookings) setBookings(res.bookings);
      if (res.users) {
        setUsers(res.users);
        const me = res.users.find((u) => u.id === session?.userId);
        if (me) setCurrentUserState(me);
      }
      pushAudit(res.log);
    }
    return res;
  }

  async function adminDelayFlight(flightId, { delayMinutes, delayReason }) {
    const res = await apiFetch(`/api/admin/flights/${encodeURIComponent(flightId)}/delay`, {
      method: 'POST',
      userId: session?.userId,
      body: { delayMinutes, delayReason },
    });
    if (res.ok && res.flight) {
      setFlights((prev) => prev.map((f) => (f.id === flightId ? res.flight : f)));
      if (res.users) {
        setUsers(res.users);
        const me = res.users.find((u) => u.id === session?.userId);
        if (me) setCurrentUserState(me);
      }
      pushAudit(res.log);
    }
    return res;
  }

  async function updateProfile(profile) {
    const res = await apiFetch('/api/auth/profile', {
      method: 'PATCH',
      userId: session?.userId,
      body: profile,
    });
    if (res.ok && res.user) {
      setCurrentUserState(res.user);
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
    }
    return res;
  }

  async function resetPassword(email, newPassword, confirmPassword) {
    return apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: { email, newPassword, confirmPassword },
    });
  }

  function searchFlights({ from, to, date }) {
    const f = (from || '').trim().toUpperCase();
    const t = (to || '').trim().toUpperCase();
    const matches = flights.filter((fl) => (!f || fl.from === f) && (!t || fl.to === t));
    if (!date) return matches;
    const exact = matches.filter((fl) => fl.departDate === date);
    if (exact.length) return exact;
    return matches.map((fl) => ({ ...fl, departDate: date, seatsBooked: [] }));
  }

  function seatsTaken(flightId) {
    const fl = flights.find((f) => f.id === flightId);
    return fl ? fl.seatsBooked : [];
  }

  async function createBooking({ flightId, departDate, cls, seats, passengers, contact, amount, voucherId, useFreeFlightVoucher }) {
    const res = await apiFetch('/api/bookings', {
      method: 'POST',
      userId: session?.userId,
      body: { flightId, departDate, cls, seats, passengers, contact, amount, voucherId, useFreeFlightVoucher },
    });
    if (res.ok && res.booking) {
      if (res.flight) {
        setFlights((prev) => {
          const exists = prev.some((f) => f.id === res.flight.id);
          return exists ? prev.map((f) => (f.id === res.flight.id ? res.flight : f)) : [res.flight, ...prev];
        });
      } else {
        setFlights((prev) =>
          prev.map((f) => (f.id === flightId ? { ...f, seatsBooked: res.seatsBooked || [...f.seatsBooked, ...seats] } : f))
        );
      }
      setBookings((prev) => [res.booking, ...prev]);
      if (res.user) {
        setCurrentUserState(res.user);
        setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      }
    }
    return res;
  }

  async function getBookingByPNR(pnr) {
    const clean = encodeURIComponent((pnr || '').trim().toUpperCase());
    return apiFetch(`/api/bookings/pnr/${clean}`, { userId: session?.userId });
  }

  async function cancelBooking(bookingId) {
    const res = await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      userId: session?.userId,
    });
    if (res.ok) {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId ? { ...b, status: 'Cancelled', refund: res.refund, cancelledAt: res.cancelledAt } : b
        )
      );
      if (res.flightId && res.seatsBooked) {
        setFlights((prev) =>
          prev.map((f) => (f.id === res.flightId ? { ...f, seatsBooked: res.seatsBooked } : f))
        );
      }
      if (res.user) {
        setCurrentUserState(res.user);
        setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      }
    }
    return res;
  }

  function myBookings() {
    if (!currentUser) return [];
    return bookings
      .filter((b) => b.userId === currentUser.id)
      .sort((a, b) => new Date(b.bookedAt) - new Date(a.bookedAt));
  }

  function hasSuperAdmin() {
    return superAdminExists;
  }

  async function setupSuperAdmin(form) {
    const res = await apiFetch('/api/auth/setup-superadmin', { method: 'POST', body: form });
    if (res.ok && res.user) {
      setSuperAdminExists(true);
      setCurrentUserState(res.user);
      setSession({ type: 'user', userId: res.user.id });
    }
    return res;
  }

  function pushAudit(log) {
    if (log) setAudit((prev) => [log, ...prev].slice(0, 2000));
  }

  async function adminCreateSuperAdmin(form) {
    const res = await apiFetch('/api/admin/users/superadmin', {
      method: 'POST',
      userId: session?.userId,
      body: form,
    });
    if (res.ok && res.user) {
      setUsers((prev) => [res.user, ...prev]);
      pushAudit(res.log);
    }
    return res;
  }

  async function adminUpdateUser(userId, payload) {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      userId: session?.userId,
      body: payload,
    });
    if (res.ok && res.user) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
      if (session?.userId === userId) setCurrentUserState(res.user);
      pushAudit(res.log);
    }
    return res;
  }

  async function adminSetUserStatus(userId, status) {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      userId: session?.userId,
      body: { status },
    });
    if (res.ok) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status } : u)));
      pushAudit(res.log);
    }
    return res;
  }

  async function adminSetUserRole(userId, role) {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      userId: session?.userId,
      body: { role },
    });
    if (res.ok) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
      pushAudit(res.log);
    }
    return res;
  }

  async function adminAdjustUserLoyalty(userId, payload) {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/loyalty`, {
      method: 'POST',
      userId: session?.userId,
      body: payload,
    });
    if (res.ok && res.user) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
      if (session?.userId === userId) setCurrentUserState(res.user);
      pushAudit(res.log);
    }
    return res;
  }

  async function adminDeleteUser(userId) {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      userId: session?.userId,
    });
    if (res.ok) {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      pushAudit(res.log);
    }
    return res;
  }

  async function adminUpdateBooking(bookingId, payload) {
    const res = await apiFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      userId: session?.userId,
      body: payload,
    });
    if (res.ok) {
      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId) return b;
          const next = { ...b, status: res.nextStatus, contact: res.nextContact };
          if (res.cancelledAt) next.cancelledAt = res.cancelledAt;
          else delete next.cancelledAt;
          if (res.refund != null) next.refund = res.refund;
          else delete next.refund;
          return next;
        })
      );
      if (res.flightId && res.seatsBooked) {
        setFlights((prev) =>
          prev.map((f) => (f.id === res.flightId ? { ...f, seatsBooked: res.seatsBooked } : f))
        );
      }
      pushAudit(res.log);
    }
    return res;
  }

  async function adminDeleteBooking(bookingId) {
    const res = await apiFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'DELETE',
      userId: session?.userId,
    });
    if (res.ok) {
      setBookings((prev) => prev.filter((b) => b.id !== bookingId));
      if (res.flightId && res.seatsBooked) {
        setFlights((prev) =>
          prev.map((f) => (f.id === res.flightId ? { ...f, seatsBooked: res.seatsBooked } : f))
        );
      }
      pushAudit(res.log);
    }
    return res;
  }

  async function adminSaveFlight(data, flightId) {
    const isEdit = Boolean(flightId);
    const res = await apiFetch(
      isEdit ? `/api/admin/flights/${encodeURIComponent(flightId)}` : '/api/admin/flights',
      {
        method: isEdit ? 'PUT' : 'POST',
        userId: session?.userId,
        body: data,
      }
    );
    if (res.ok && res.flight) {
      if (isEdit) {
        setFlights((prev) => prev.map((f) => (f.id === flightId ? res.flight : f)));
      } else {
        setFlights((prev) => [res.flight, ...prev]);
      }
      pushAudit(res.log);
    }
    return res;
  }

  async function adminDeleteFlight(flightId) {
    const res = await apiFetch(`/api/admin/flights/${encodeURIComponent(flightId)}`, {
      method: 'DELETE',
      userId: session?.userId,
    });
    if (res.ok) {
      setFlights((prev) => prev.filter((f) => f.id !== flightId));
      pushAudit(res.log);
    }
    return res;
  }

  async function adminSaveSettings(patch) {
    const res = await apiFetch('/api/admin/settings', {
      method: 'PATCH',
      userId: session?.userId,
      body: patch,
    });
    if (res.ok && res.settings) {
      setSettings(res.settings);
      pushAudit(res.log);
    }
    return res;
  }

  const TOPICS = ['Booking help', 'Cancellations & refunds', 'Feedback', 'Other'];

  async function sendContactMessage(payload) {
    const res = await apiFetch('/api/messages', {
      method: 'POST',
      userId: session?.userId,
      body: payload,
    });
    if (res.ok && res.entry) {
      setMessages((prev) => [res.entry, ...prev].slice(0, 500));
    }
    return res;
  }

  async function adminSetMessageStatus(id, status) {
    const res = await apiFetch(`/api/admin/messages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      userId: session?.userId,
      body: { status },
    });
    if (res.ok) {
      setMessages((prev) => prev.map((x) => (x.id === id ? { ...x, status } : x)));
      pushAudit(res.log);
    }
    return res;
  }

  async function adminDeleteMessage(id) {
    const res = await apiFetch(`/api/admin/messages/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      userId: session?.userId,
    });
    if (res.ok) {
      setMessages((prev) => prev.filter((x) => x.id !== id));
      pushAudit(res.log);
    }
    return res;
  }

  const value = {
    loading,
    messages, contactTopics: TOPICS, sendContactMessage, adminSetMessageStatus, adminDeleteMessage,
    audit, settings, hasSuperAdmin, setupSuperAdmin,
    adminCreateSuperAdmin, adminUpdateUser, adminSetUserStatus, adminSetUserRole, adminAdjustUserLoyalty, adminDeleteUser,
    adminUpdateBooking, adminDeleteBooking, adminSaveFlight, adminDeleteFlight, adminDelayFlight, adminSetFlightStatus, adminSaveSettings,
    users, flights, bookings, session, currentUser,
    pendingBooking, setPendingBooking,
    authModal, setAuthModal,
    enquiryOpen, setEnquiryOpen,
    profileOpen, setProfileOpen,
    toast, notify,
    sendRegisterOtp, register, login, logout, resetPassword, updateProfile, claimReward,
    searchFlights, seatsTaken, createBooking, getBookingByPNR, cancelBooking,
    myBookings,
    fareFor,
  };

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
