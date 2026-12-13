import { airports } from '../data/airports';
import { can, fullName, isAdmin } from './admin';
import { genPNR, hoursUntil, uid, validateEmail, validatePassword, validatePhone } from './utils';

function genMemberId() {
  return `SLM-${Math.floor(100000 + Math.random() * 900000)}`;
}
// Front-end only data layer backed by localStorage (no database connection).
// The SQL schema is preserved in server/schema.sql for reference.

const LS_KEYS = {
  users: 'skylink_users',
  flights: 'skylink_flights',
  bookings: 'skylink_bookings',
  audit: 'skylink_audit',
  messages: 'skylink_messages',
  settings: 'skylink_settings',
};

const AUDIT_LIMIT = 2000;
const TOPICS = ['Booking help', 'Cancellations & refunds', 'Feedback', 'Other'];
const BASIC_SETTING_KEYS = [
  'businessName', 'supportEmail', 'supportPhone', 'businessAddress',
  'notifyNewBooking', 'notifyCancellation', 'notifyNewUser',
  'emailjsServiceId', 'emailjsTemplateId', 'emailjsPublicKey',
];
const SENSITIVE_SETTING_KEYS = ['cancellationFeePercent', 'cancellationCutoffHours'];

const DEFAULT_SETTINGS = {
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

const pendingOtps = new Map();

export const DEMO_SUPERADMIN = {
  email: 'superadmin@skylink.com',
  password: 'SuperAdmin@123',
};

export const EXTRA_SUPERADMIN = {
  email: 'admin@skylink.com',
  username: 'admin',
  password: 'Admin@123',
};

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage unavailable */ }
}

function hashPwd(pwd) {
  return `sl:${btoa(unescape(encodeURIComponent(String(pwd || ''))))}`;
}

function verifyPwd(pwd, storedHash) {
  return hashPwd(pwd) === storedHash;
}

function stripUser(u) {
  if (!u) return null;
  const { passwordHash: _pw, ...safe } = u;
  return safe;
}

async function sendSupportEmailNotification({ to, subject, name, email, message, settings, extra = {} }) {
  if (!to || !validateEmail(to)) return { sent: false };

  const { emailjsServiceId, emailjsTemplateId, emailjsPublicKey } = settings || {};
  if (emailjsServiceId && emailjsTemplateId && emailjsPublicKey) {
    try {
      const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: emailjsServiceId.trim(),
          template_id: emailjsTemplateId.trim(),
          user_id: emailjsPublicKey.trim(),
          template_params: {
            to_email: to,
            email: to,
            to_name: 'SkyLink Support',
            otp_code: `${subject}\n\nFrom: ${name} (${email})\n\n${message}`,
            passcode: `${subject}\n\nFrom: ${name} (${email})\n\n${message}`,
            from_name: name || 'SkyLink Contact Form',
            reply_to: email || to,
          },
        }),
      });
      if (res.ok) return { sent: true };
    } catch { /* fall through to formsubmit */ }
  }

  try {
    const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(to)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        name: name || 'SkyLink User',
        email: email || to,
        _replyto: email || to,
        _subject: subject,
        _template: 'table',
        message,
        ...extra,
      }),
    });
    const data = await res.json().catch(() => ({}));
    return { sent: res.ok && (data.success === 'true' || data.success === true) };
  } catch {
    return { sent: false };
  }
}

async function sendOtpViaEmailJS({ toEmail, toName, otp, settings }) {
  const { emailjsServiceId, emailjsTemplateId, emailjsPublicKey } = settings || {};
  if (!emailjsServiceId || !emailjsTemplateId || !emailjsPublicKey) {
    return { sent: false, reason: 'not_configured' };
  }
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: emailjsServiceId.trim(),
        template_id: emailjsTemplateId.trim(),
        user_id: emailjsPublicKey.trim(),
        template_params: {
          to_email: toEmail,
          email: toEmail,
          to_name: toName,
          otp_code: otp,
          passcode: otp,
          from_name: settings.businessName || 'SkyLink',
          reply_to: settings.supportEmail || 'wskylink07@gmail.com',
        },
      }),
    });
    return { sent: res.ok, reason: res.ok ? 'sent' : 'failed' };
  } catch {
    return { sent: false, reason: 'network_error' };
  }
}

function distanceKm(a, b) {
  const R = 6371;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function pad2(n) { return String(n).padStart(2, '0'); }
function fmtTime(totalMinutes) {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}
function fmtDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${pad2(m)}m` : `${h}h`;
}

function generateSeedFlights() {
  const today = new Date();
  const d = (offset) => {
    const t = new Date(today);
    t.setDate(t.getDate() + offset);
    return t.toISOString().slice(0, 10);
  };

  const flights = [];
  let counter = 100;
  const dateOffsets = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 25, 28];
  const seatLetters = ['A', 'B', 'C', 'D', 'E', 'F'];

  for (const from of airports) {
    for (const to of airports) {
      if (from.code === to.code) continue;

      const km = distanceKm(from, to);
      const durationMins = Math.round((km / 830) * 60 + 35);
      const tzDiffMins = Math.round((to.tz - from.tz) * 60);

      const surcharge = km > 3000 ? 8000 + (km - 3000) * 1.0 : 0;
      const baseFare = 3200 + km * 3.6 + surcharge;
      const routeJitter = 0.9 + ((from.code.charCodeAt(0) + to.code.charCodeAt(1)) % 5) * 0.05;
      const flightCount = (from.code.charCodeAt(2) + to.code.charCodeAt(0)) % 2 === 0 ? 5 : 4;

      for (let i = 0; i < flightCount; i++) {
        counter += 1;
        const departHour = (5 + i * 4 + (from.code.charCodeAt(0) % 4)) % 24;
        const departMinute = [0, 15, 30, 45][(i + to.code.charCodeAt(1)) % 4];
        const departMins = departHour * 60 + departMinute;
        const arriveMins = departMins + durationMins + tzDiffMins;

        const economyPrice = Math.round((baseFare * routeJitter * (0.94 + i * 0.03)) / 100) * 100;
        const businessMultiplier = 2.3 + ((i + from.code.charCodeAt(1)) % 6) * 0.1;
        const businessPrice = Math.round((economyPrice * businessMultiplier) / 100) * 100;

        const seatsBooked = [];
        const bookedCount = (i + from.code.charCodeAt(0) + to.code.charCodeAt(2)) % 4 === 0 ? 2 : ((i + to.code.charCodeAt(0)) % 3 === 0 ? 1 : 0);
        for (let s = 0; s < bookedCount; s++) {
          const row = 1 + ((counter + s * 3) % 9);
          const letter = seatLetters[(counter + s * 2) % seatLetters.length];
          seatsBooked.push(`${row}${letter}`);
        }

        flights.push({
          id: uid('fl'),
          flightNo: `SL ${counter}`,
          from: from.code,
          to: to.code,
          fromCity: from.city,
          toCity: to.city,
          departDate: d(dateOffsets[counter % dateOffsets.length]),
          departTime: fmtTime(departMins),
          arriveTime: fmtTime(arriveMins),
          duration: fmtDuration(durationMins),
          economyPrice,
          businessPrice,
          seatsBooked,
        });
      }
    }
  }

  return flights;
}

function ensureInitialized() {
  let flights = readLS(LS_KEYS.flights, null);
  if (!Array.isArray(flights) || !flights.length) {
    flights = generateSeedFlights();
    writeLS(LS_KEYS.flights, flights);
  }

  let settings = readLS(LS_KEYS.settings, null);
  if (!settings || typeof settings !== 'object') {
    settings = { ...DEFAULT_SETTINGS };
    writeLS(LS_KEYS.settings, settings);
  } else {
    let changed = false;
    if (!settings.supportEmail || settings.supportEmail === 'wskylink@gmail.com') {
      settings.supportEmail = DEFAULT_SETTINGS.supportEmail;
      changed = true;
    }
    for (const k of ['emailjsServiceId', 'emailjsTemplateId', 'emailjsPublicKey']) {
      if (!settings[k]) {
        settings[k] = DEFAULT_SETTINGS[k];
        changed = true;
      }
    }
    if (changed) writeLS(LS_KEYS.settings, settings);
  }

  let users = readLS(LS_KEYS.users, null);
  if (!Array.isArray(users)) {
    users = [];
  }
  if (!users.some((u) => u.email?.toLowerCase() === DEMO_SUPERADMIN.email.toLowerCase())) {
    const now = new Date().toISOString();
    users = [
      {
        id: uid('usr'),
        title: '',
        firstName: 'Super',
        lastName: 'Admin',
        email: DEMO_SUPERADMIN.email,
        username: 'superadmin',
        passwordHash: hashPwd(DEMO_SUPERADMIN.password),
        dob: '',
        phone: '',
        role: 'superadmin',
        status: 'active',
        createdAt: now,
        lastLoginAt: null,
      },
      ...users,
    ];
    writeLS(LS_KEYS.users, users);
  }
  if (!users.some((u) => u.email?.toLowerCase() === EXTRA_SUPERADMIN.email.toLowerCase())) {
    const now = new Date().toISOString();
    users = [
      ...users,
      {
        id: uid('usr'),
        title: '',
        firstName: 'Admin',
        lastName: 'Super',
        email: EXTRA_SUPERADMIN.email,
        username: EXTRA_SUPERADMIN.username,
        passwordHash: hashPwd(EXTRA_SUPERADMIN.password),
        dob: '',
        phone: '',
        role: 'superadmin',
        status: 'active',
        createdAt: now,
        lastLoginAt: null,
      },
    ];
    writeLS(LS_KEYS.users, users);
  }

  if (!Array.isArray(readLS(LS_KEYS.bookings, null))) writeLS(LS_KEYS.bookings, []);
  if (!Array.isArray(readLS(LS_KEYS.audit, null))) writeLS(LS_KEYS.audit, []);
  if (!Array.isArray(readLS(LS_KEYS.messages, null))) writeLS(LS_KEYS.messages, []);
}

function getActor(userId) {
  if (!userId) return null;
  const users = readLS(LS_KEYS.users, []);
  const found = users.find((u) => u.id === userId);
  return found ? stripUser(found) : null;
}

function logAudit(action, { actor, target = '', details = '' } = {}) {
  const entry = {
    id: uid('log'),
    at: new Date().toISOString(),
    actorId: actor?.id || null,
    actorName: actor ? fullName(actor) : 'System',
    actorRole: actor?.role || null,
    action,
    target,
    details,
  };
  const logs = readLS(LS_KEYS.audit, []);
  writeLS(LS_KEYS.audit, [entry, ...logs].slice(0, AUDIT_LIMIT));
  return entry;
}

function validateFlightInput(data, flights, ignoreId) {
  const flightNo = (data.flightNo || '').trim().toUpperCase();
  const from = (data.from || '').trim().toUpperCase();
  const to = (data.to || '').trim().toUpperCase();
  const fromAp = airports.find((a) => a.code === from);
  const toAp = airports.find((a) => a.code === to);
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

  if (!/^[A-Z]{2}\s?\d{1,4}$/.test(flightNo)) return { ok: false, message: 'Flight number should look like "SL 101".' };
  const normalizedNo = flightNo.replace(/^([A-Z]{2})\s?/, '$1 ');

  const dup = flights.some(
    (f) => f.id !== ignoreId && f.flightNo.replace(/\s/g, '') === flightNo.replace(/\s/g, '') && f.departDate === (data.departDate || '')
  );
  if (dup) return { ok: false, message: 'That flight number already exists on this date.' };

  if (!fromAp) return { ok: false, message: 'Pick a valid origin airport code.' };
  if (!toAp) return { ok: false, message: 'Pick a valid destination airport code.' };
  if (from === to) return { ok: false, message: 'Origin and destination must be different.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.departDate || '') || isNaN(new Date(data.departDate))) return { ok: false, message: 'Enter a valid departure date.' };
  if (!timeRe.test(data.departTime || '') || !timeRe.test(data.arriveTime || '')) return { ok: false, message: 'Times must be in 24-hour HH:MM format.' };
  if (!(data.duration || '').trim()) return { ok: false, message: 'Enter the duration, e.g. "7h 30m".' };

  const eco = Number(data.economyPrice);
  const biz = Number(data.businessPrice);
  if (!Number.isFinite(eco) || eco <= 0) return { ok: false, message: 'Economy price must be greater than 0.' };
  if (!Number.isFinite(biz) || biz <= 0) return { ok: false, message: 'Business price must be greater than 0.' };
  if (biz < eco) return { ok: false, message: 'Business price should not be lower than economy.' };

  return {
    ok: true,
    clean: {
      flightNo: normalizedNo,
      from,
      to,
      fromCity: fromAp.city,
      toCity: toAp.city,
      departDate: data.departDate,
      departTime: data.departTime,
      arriveTime: data.arriveTime,
      duration: data.duration.trim(),
      economyPrice: Math.round(eco),
      businessPrice: Math.round(biz),
    },
  };
}

export async function apiFetch(path, { method = 'GET', body, userId } = {}) {
  ensureInitialized();
  const m = method.toUpperCase();
  const actor = getActor(userId);

  // Bootstrap
  if (m === 'GET' && path === '/api/bootstrap') {
    const flights = readLS(LS_KEYS.flights, []);
    const settings = readLS(LS_KEYS.settings, DEFAULT_SETTINGS);
    const allUsers = readLS(LS_KEYS.users, []);
    const allBookings = readLS(LS_KEYS.bookings, []);
    const hasSuperAdmin = allUsers.some((u) => u.role === 'superadmin');

    let bookings = [];
    let users = [];
    let audit = [];
    let messages = [];

    if (actor && can(actor, 'dashboard')) {
      bookings = [...allBookings].sort((a, b) => new Date(b.bookedAt) - new Date(a.bookedAt));
      users = allUsers.map(stripUser).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      audit = readLS(LS_KEYS.audit, []);
      messages = readLS(LS_KEYS.messages, []);
    } else if (actor) {
      bookings = allBookings
        .filter((b) => b.userId === actor.id)
        .sort((a, b) => new Date(b.bookedAt) - new Date(a.bookedAt));
    }

    return {
      ok: true,
      flights,
      settings,
      hasSuperAdmin,
      currentUser: actor,
      bookings,
      users,
      audit,
      messages,
    };
  }

  // Auth: Send Registration OTP
  if (m === 'POST' && path === '/api/auth/send-otp') {
    const { firstName, lastName, email, password, confirmPassword, dob, phone } = body || {};
    if (!firstName || !lastName) return { ok: false, message: 'Please enter your full name.' };
    if (!validateEmail(email)) return { ok: false, message: 'Please enter a valid email address.' };
    if (!validatePhone(phone)) return { ok: false, message: 'Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.' };
    if (!dob) return { ok: false, message: 'Please enter your date of birth.' };
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) return { ok: false, message: `Password needs ${pwCheck.errors.join(', ')}.` };
    if (password !== confirmPassword) return { ok: false, message: 'Passwords do not match.' };

    const users = readLS(LS_KEYS.users, []);
    const cleanEmail = email.trim().toLowerCase();
    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, message: 'An account with this email already exists.' };
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    pendingOtps.set(cleanEmail, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });

    const settings = readLS(LS_KEYS.settings, DEFAULT_SETTINGS);
    const emailRes = await sendOtpViaEmailJS({
      toEmail: email.trim(),
      toName: `${firstName.trim()} ${lastName.trim()}`,
      otp,
      settings,
    });

    return {
      ok: true,
      emailSent: emailRes.sent,
      demoOtp: emailRes.sent ? null : otp,
    };
  }

  // Auth: Register (requires verified OTP)
  if (m === 'POST' && path === '/api/auth/register') {
    const { title = '', firstName, lastName, email, password, confirmPassword, dob, phone, otp } = body || {};
    if (!firstName || !lastName) return { ok: false, message: 'Please enter your full name.' };
    if (!validateEmail(email)) return { ok: false, message: 'Please enter a valid email address.' };
    if (!validatePhone(phone)) return { ok: false, message: 'Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.' };
    if (!dob) return { ok: false, message: 'Please enter your date of birth.' };
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) return { ok: false, message: `Password needs ${pwCheck.errors.join(', ')}.` };
    if (password !== confirmPassword) return { ok: false, message: 'Passwords do not match.' };

    const cleanEmail = email.trim().toLowerCase();
    const record = pendingOtps.get(cleanEmail);
    if (!record) return { ok: false, message: 'Please request an OTP first.' };
    if (Date.now() > record.expiresAt) {
      pendingOtps.delete(cleanEmail);
      return { ok: false, message: 'OTP expired. Please request a new one.' };
    }
    if (String(otp || '').trim() !== record.otp) {
      return { ok: false, message: 'Invalid OTP code. Please check and try again.' };
    }
    pendingOtps.delete(cleanEmail);

    const users = readLS(LS_KEYS.users, []);
    if (users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      return { ok: false, message: 'An account with this email already exists.' };
    }

    const now = new Date().toISOString();
    const newUser = {
      id: uid('usr'),
      title,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      passwordHash: hashPwd(password),
      dob,
      phone,
      role: 'user',
      status: 'active',
      memberId: genMemberId(),
      loyaltyPoints: 100, // Welcome bonus
      claimedRewards: [],
      vouchers: [],
      travelProfile: {
        passportNumber: '',
        nationality: '',
        passportExpiry: '',
        preferredCabin: 'Economy',
        seatPreference: 'No preference',
        mealPreference: 'Standard',
      },
      createdAt: now,
      lastLoginAt: now,
    };
    writeLS(LS_KEYS.users, [newUser, ...users]);
    const safeUser = stripUser(newUser);
    const welcomeMessage = `Thanks for registering with SkyLink, ${safeUser.firstName}! Your registration for ${safeUser.email} is confirmed.`;

    return { ok: true, user: safeUser, welcomeMessage };
  }

  // Auth: Login
  if (m === 'POST' && path === '/api/auth/login') {
    const { email, password } = body || {};
    const users = readLS(LS_KEYS.users, []);
    const needle = (email || '').trim().toLowerCase();
    const idx = users.findIndex((u) =>
      u.email.toLowerCase() === needle
      || (u.username && u.username.toLowerCase() === needle)
      || (needle === 'admin' && u.email.toLowerCase() === EXTRA_SUPERADMIN.email.toLowerCase())
    );
    if (idx === -1) return { ok: false, message: 'No account found with that email or username.' };

    const target = users[idx];
    if (!verifyPwd(password || '', target.passwordHash)) return { ok: false, message: 'Incorrect password.' };
    if (target.status === 'inactive') return { ok: false, message: 'This account has been deactivated. Please contact support.' };

    const now = new Date().toISOString();
    users[idx] = { ...target, lastLoginAt: now };
    writeLS(LS_KEYS.users, users);

    const safeUser = stripUser(users[idx]);
    if (safeUser.role !== 'user') {
      logAudit('admin.login', { actor: safeUser, target: fullName(safeUser) });
    }
    return { ok: true, user: safeUser };
  }

  // Auth: Logout
  if (m === 'POST' && path === '/api/auth/logout') {
    if (actor && actor.role !== 'user') {
      logAudit('admin.logout', { actor, target: fullName(actor) });
    }
    return { ok: true };
  }

const MILESTONE_VOUCHERS = {
  250: { prefix: 'SL-500', title: '₹500 Flight Voucher', maxAmount: 500 },
  1000: { prefix: 'SL-2K', title: '₹2,000 Flight Voucher', maxAmount: 2000 },
  2500: { prefix: 'SL-5K', title: '₹5,000 Flight Voucher', maxAmount: 5000 },
  4500: { prefix: 'SL-FREE', title: '₹50,000 Business Discount / Free Ticket', maxAmount: 50000 },
  7500: { prefix: 'SL-60K', title: '₹60,000 Flight Voucher', maxAmount: 60000 },
  10000: { prefix: 'SL-75K', title: '₹75,000 Flight Voucher', maxAmount: 75000 },
  15000: { prefix: 'SL-100K', title: '₹1,00,000 Flight Voucher', maxAmount: 100000 },
  25000: { prefix: 'SL-150K', title: '₹1,50,000 Flight Voucher', maxAmount: 150000 },
};

  // Auth: Claim milestone reward
  if (m === 'POST' && path === '/api/auth/claim-reward') {
    if (!actor) return { ok: false, message: 'Please sign in first.' };
    if (isAdmin(actor)) return { ok: false, message: 'Milestones and rewards are not available for admin accounts.' };
    const { milestonePts } = body || {};
    const pts = Number(milestonePts);
    const rewardDef = MILESTONE_VOUCHERS[pts];
    if (!rewardDef) return { ok: false, message: 'Invalid milestone.' };

    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.id === actor.id);
    if (idx === -1) return { ok: false, message: 'User not found.' };

    const user = users[idx];
    const currentPts = user.loyaltyPoints || 0;
    if (currentPts < pts) return { ok: false, message: `You need ${pts.toLocaleString()} points to claim this reward.` };

    const claimed = Array.isArray(user.claimedRewards) ? user.claimedRewards : [];
    if (claimed.includes(pts)) return { ok: false, message: 'You have already claimed this reward.' };

    const vouchers = Array.isArray(user.vouchers) ? [...user.vouchers] : [];
    const newVoucher = {
      id: uid('vch'),
      milestonePts: pts,
      code: `${rewardDef.prefix}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      title: rewardDef.title,
      maxAmount: rewardDef.maxAmount,
      used: false,
      claimedAt: new Date().toISOString(),
    };
    vouchers.push(newVoucher);

    users[idx] = {
      ...user,
      claimedRewards: [...claimed, pts],
      vouchers,
    };
    writeLS(LS_KEYS.users, users);
    return { ok: true, user: stripUser(users[idx]), voucher: newVoucher };
  }

  // Auth: Update profile & personal details
  if (m === 'PATCH' && path === '/api/auth/profile') {
    if (!actor) return { ok: false, message: 'Please sign in first.' };
    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.id === actor.id);
    if (idx === -1) return { ok: false, message: 'User not found.' };

    const prev = users[idx];
    const hasPersonalFields = ['title', 'firstName', 'lastName', 'email', 'phone', 'dob', 'username'].some((k) => body?.[k] !== undefined);
    const hasTravelFields = ['passportNumber', 'nationality', 'passportExpiry', 'preferredCabin', 'seatPreference', 'mealPreference'].some((k) => body?.[k] !== undefined);

    let nextPersonal = {};
    if (hasPersonalFields) {
      const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 16) : (prev.title || '');
      const nextFirst = body.firstName !== undefined ? String(body.firstName).trim() : (prev.firstName || '');
      const nextLast = body.lastName !== undefined ? String(body.lastName).trim() : (prev.lastName || '');
      const nextEmail = body.email !== undefined ? String(body.email).trim() : (prev.email || '');
      const nextPhone = body.phone !== undefined ? String(body.phone).trim() : (prev.phone || '');
      const nextDob = body.dob !== undefined ? String(body.dob).trim().slice(0, 16) : (prev.dob || '');
      const nextUsername = body.username !== undefined ? String(body.username).trim() : (prev.username || '');

      if (!nextFirst || !nextLast) return { ok: false, message: 'Please enter your full name.' };
      if (!validateEmail(nextEmail)) return { ok: false, message: 'Please enter a valid email address.' };
      if (users.some((u) => u.id !== prev.id && u.email.toLowerCase() === nextEmail.toLowerCase())) {
        return { ok: false, message: 'An account with this email already exists.' };
      }
      if (nextUsername) {
        if (!/^[a-zA-Z0-9._-]{3,32}$/.test(nextUsername)) {
          return { ok: false, message: 'Username must be 3–32 characters (letters, numbers, ., _, -).' };
        }
        if (users.some((u) => u.id !== prev.id && u.username && u.username.toLowerCase() === nextUsername.toLowerCase())) {
          return { ok: false, message: 'An account with this username already exists.' };
        }
      }
      if (nextPhone && !validatePhone(nextPhone)) {
        return { ok: false, message: 'Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.' };
      }
      nextPersonal = {
        title: nextTitle,
        firstName: nextFirst,
        lastName: nextLast,
        email: nextEmail,
        phone: nextPhone,
        dob: nextDob,
        ...(body.username !== undefined ? { username: nextUsername } : {}),
      };
    }

    let nextTravelProfile = prev.travelProfile;
    if (hasTravelFields) {
      const { passportNumber = '', nationality = '', passportExpiry = '', preferredCabin = 'Economy', seatPreference = 'No preference', mealPreference = 'Standard' } = body || {};
      const exp = String(passportExpiry).trim().slice(0, 16);
      if (exp) {
        const today = new Date().toISOString().slice(0, 10);
        if (exp <= today) return { ok: false, message: 'Passport expiry date must be after today.' };
      }
      nextTravelProfile = {
        passportNumber: String(passportNumber).trim().toUpperCase().slice(0, 32),
        nationality: String(nationality).trim().slice(0, 64),
        passportExpiry: exp,
        preferredCabin: ['Economy', 'Business'].includes(preferredCabin) ? preferredCabin : 'Economy',
        seatPreference: ['No preference', 'Window', 'Aisle'].includes(seatPreference) ? seatPreference : 'No preference',
        mealPreference: ['Standard', 'Vegetarian', 'Vegan', 'Jain', 'Gluten-Free'].includes(mealPreference) ? mealPreference : 'Standard',
      };
    }

    users[idx] = {
      ...prev,
      ...nextPersonal,
      memberId: prev.memberId || genMemberId(),
      loyaltyPoints: prev.loyaltyPoints ?? 0,
      travelProfile: nextTravelProfile,
    };
    writeLS(LS_KEYS.users, users);
    return { ok: true, user: stripUser(users[idx]) };
  }

  // Auth: Reset password
  if (m === 'POST' && path === '/api/auth/reset-password') {
    const { email, newPassword, confirmPassword } = body || {};
    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.email.toLowerCase() === (email || '').trim().toLowerCase());
    if (idx === -1) return { ok: false, message: 'No account found with that email.' };

    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.valid) return { ok: false, message: `Password needs ${pwCheck.errors.join(', ')}.` };
    if (newPassword !== confirmPassword) return { ok: false, message: 'Passwords do not match.' };

    users[idx] = { ...users[idx], passwordHash: hashPwd(newPassword) };
    writeLS(LS_KEYS.users, users);
    return { ok: true };
  }

  // Auth: First-run Super Admin setup
  if (m === 'POST' && path === '/api/auth/setup-superadmin') {
    const { firstName, lastName, email, password, confirmPassword, phone = '' } = body || {};
    const users = readLS(LS_KEYS.users, []);
    if (users.some((u) => u.role === 'superadmin')) {
      return { ok: false, message: 'A Super Admin already exists.' };
    }
    if (!firstName?.trim() || !lastName?.trim()) return { ok: false, message: 'Please enter your full name.' };
    if (!validateEmail(email)) return { ok: false, message: 'Please enter a valid email address.' };
    if (users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      return { ok: false, message: 'An account with this email already exists.' };
    }
    const pw = validatePassword(password);
    if (!pw.valid) return { ok: false, message: `Password needs ${pw.errors.join(', ')}.` };
    if (password !== confirmPassword) return { ok: false, message: 'Passwords do not match.' };

    const now = new Date().toISOString();
    const newUser = {
      id: uid('usr'),
      title: '',
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      passwordHash: hashPwd(password),
      dob: '',
      phone,
      role: 'superadmin',
      status: 'active',
      createdAt: now,
      lastLoginAt: now,
    };
    writeLS(LS_KEYS.users, [newUser, ...users]);
    const safeUser = stripUser(newUser);
    logAudit('admin.setup', { actor: safeUser, target: fullName(safeUser), details: 'Initial Super Admin created' });
    return { ok: true, user: safeUser };
  }

  // Bookings: Create
  if (m === 'POST' && path === '/api/bookings') {
    if (actor && isAdmin(actor)) {
      return { ok: false, message: 'Admin accounts cannot book flights.' };
    }
    const { flightId, departDate, cls, seats, passengers, contact, amount, voucherId, useFreeFlightVoucher } = body || {};
    const flights = readLS(LS_KEYS.flights, []);
    let fIdx = flights.findIndex((f) => f.id === flightId);
    if (fIdx === -1) return { ok: false, message: 'Flight not found.' };

    // If booking was made for a specific searched date that differs from the template flight,
    // use or create a date-specific flight record so booking/admin dates match.
    if (departDate && flights[fIdx].departDate !== departDate) {
      const existingIdx = flights.findIndex(
        (f) => f.flightNo === flights[fIdx].flightNo && f.from === flights[fIdx].from && f.to === flights[fIdx].to && f.departDate === departDate
      );
      if (existingIdx !== -1) {
        fIdx = existingIdx;
      } else {
        const cloned = { ...flights[fIdx], id: uid('fl'), departDate, seatsBooked: [] };
        flights.unshift(cloned);
        fIdx = 0;
      }
    }

    const flight = flights[fIdx];
    const targetFlightId = flight.id;
    const clash = (seats || []).filter((s) => flight.seatsBooked.includes(s));
    if (clash.length) {
      return { ok: false, message: `Seat(s) ${clash.join(', ')} were just taken. Please pick another seat.` };
    }

    let finalAmount = Number(amount);
    let discountApplied = 0;
    let usedVoucherCode = null;
    const users = readLS(LS_KEYS.users, []);
    const uIdx = actor ? users.findIndex((u) => u.id === actor.id) : -1;

    if ((voucherId || useFreeFlightVoucher) && uIdx !== -1) {
      const vouchers = Array.isArray(users[uIdx].vouchers) ? [...users[uIdx].vouchers] : [];
      const vIdx = voucherId
        ? vouchers.findIndex((v) => v.id === voucherId && !v.used && v.maxAmount > 0)
        : vouchers.findIndex((v) => !v.used && v.maxAmount > 0);
      if (vIdx !== -1) {
        discountApplied = Math.min(finalAmount, vouchers[vIdx].maxAmount);
        finalAmount = Math.max(0, finalAmount - discountApplied);
        usedVoucherCode = vouchers[vIdx].code;
        vouchers[vIdx] = { ...vouchers[vIdx], used: true, usedAt: new Date().toISOString() };
        users[uIdx] = { ...users[uIdx], vouchers };
      }
    }

    const nextSeatsBooked = [...flight.seatsBooked, ...(seats || [])];
    flights[fIdx] = { ...flight, seatsBooked: nextSeatsBooked };
    writeLS(LS_KEYS.flights, flights);

    // 1 point per ₹100 spent
    const pointsEarned = Math.floor(finalAmount / 100);

    const booking = {
      id: uid('bk'),
      pnr: genPNR(),
      userId: actor?.id || null,
      flightId: targetFlightId,
      cls,
      seats: seats || [],
      passengers: passengers || [],
      contact: contact || {},
      amount: finalAmount,
      originalAmount: Number(amount),
      discountApplied,
      voucherCode: usedVoucherCode,
      pointsEarned,
      status: 'Confirmed',
      bookedAt: new Date().toISOString(),
    };
    const bookings = readLS(LS_KEYS.bookings, []);
    writeLS(LS_KEYS.bookings, [booking, ...bookings]);

    let updatedUser = null;
    if (uIdx !== -1) {
      users[uIdx] = {
        ...users[uIdx],
        memberId: users[uIdx].memberId || genMemberId(),
        loyaltyPoints: (users[uIdx].loyaltyPoints || 0) + pointsEarned,
      };
      writeLS(LS_KEYS.users, users);
      updatedUser = stripUser(users[uIdx]);
    }

    return { ok: true, booking, flight: flights[fIdx], seatsBooked: nextSeatsBooked, user: updatedUser };
  }

  // Bookings: Lookup by PNR
  if (m === 'GET' && path.startsWith('/api/bookings/pnr/')) {
    const pnr = decodeURIComponent(path.slice('/api/bookings/pnr/'.length)).trim().toUpperCase();
    const bookings = readLS(LS_KEYS.bookings, []);
    const booking = bookings.find((b) => b.pnr.toUpperCase() === pnr);
    if (!booking) return { ok: false, message: 'No booking found for that PNR.' };
    const flights = readLS(LS_KEYS.flights, []);
    const flight = flights.find((f) => f.id === booking.flightId) || null;
    return { ok: true, booking, flight };
  }

  // Bookings: Cancel
  const cancelMatch = path.match(/^\/api\/bookings\/([^/]+)\/cancel$/);
  if (m === 'POST' && cancelMatch) {
    const bookingId = decodeURIComponent(cancelMatch[1]);
    const bookings = readLS(LS_KEYS.bookings, []);
    const bIdx = bookings.findIndex((b) => b.id === bookingId);
    if (bIdx === -1) return { ok: false, message: 'Booking not found.' };
    const booking = bookings[bIdx];
    if (booking.status === 'Cancelled') return { ok: false, message: 'This booking is already cancelled.' };

    const flights = readLS(LS_KEYS.flights, []);
    const fIdx = flights.findIndex((f) => f.id === booking.flightId);
    const flight = fIdx !== -1 ? flights[fIdx] : null;
    const settings = readLS(LS_KEYS.settings, DEFAULT_SETTINGS);

    const hrs = flight ? hoursUntil(flight.departDate, flight.departTime) : 999;
    const cutoff = Number(settings.cancellationCutoffHours);
    if (hrs < cutoff) {
      return { ok: false, message: `Cancellation is only allowed up to ${cutoff} hour${cutoff === 1 ? '' : 's'} before departure.` };
    }

    const deductionRate = Number(settings.cancellationFeePercent) / 100;
    const refund = Math.round(booking.amount * (1 - deductionRate));
    const cancelledAt = new Date().toISOString();

    bookings[bIdx] = { ...booking, status: 'Cancelled', refund, cancelledAt };
    writeLS(LS_KEYS.bookings, bookings);

    let nextSeatsBooked = flight ? flight.seatsBooked : [];
    if (flight) {
      nextSeatsBooked = flight.seatsBooked.filter((s) => !booking.seats.includes(s));
      flights[fIdx] = { ...flight, seatsBooked: nextSeatsBooked };
      writeLS(LS_KEYS.flights, flights);
    }

    // Return points granted for this booking & restore voucher if one was used
    const pointsToReturn = booking.pointsEarned ?? Math.floor(Number(booking.amount || 0) / 100);
    let updatedUser = null;
    let voucherRestored = false;
    if (booking.userId && (pointsToReturn > 0 || booking.voucherCode)) {
      const users = readLS(LS_KEYS.users, []);
      const uIdx = users.findIndex((u) => u.id === booking.userId);
      if (uIdx !== -1) {
        const nextPoints = Math.max(0, (users[uIdx].loyaltyPoints || 0) - pointsToReturn);
        const nextUser = {
          ...users[uIdx],
          loyaltyPoints: nextPoints,
        };
        if (booking.voucherCode && Array.isArray(nextUser.vouchers)) {
          nextUser.vouchers = nextUser.vouchers.map((v) => {
            if (v.code === booking.voucherCode && v.used) {
              voucherRestored = true;
              const { usedAt: _ua, ...rest } = v;
              return { ...rest, used: false };
            }
            return v;
          });
        }
        // Revoke claimed rewards & unused vouchers if points drop below their threshold
        if (Array.isArray(nextUser.claimedRewards)) {
          nextUser.claimedRewards = nextUser.claimedRewards.filter((mPts) => nextPoints >= mPts);
        }
        if (Array.isArray(nextUser.vouchers)) {
          nextUser.vouchers = nextUser.vouchers.filter((v) => {
            if (v.used) return true;
            const reqPts = v.milestonePts ?? 4500;
            return nextPoints >= reqPts;
          });
          if (voucherRestored && !nextUser.vouchers.some((v) => v.code === booking.voucherCode && !v.used)) {
            voucherRestored = false;
          }
        }
        users[uIdx] = nextUser;
        writeLS(LS_KEYS.users, users);
        if (actor && actor.id === booking.userId) {
          updatedUser = stripUser(users[uIdx]);
        }
      }
    }

    return { ok: true, refund, cancelledAt, flightId: booking.flightId, seatsBooked: nextSeatsBooked, pointsDeducted: pointsToReturn, voucherRestored, user: updatedUser };
  }

  // Contact message
  if (m === 'POST' && path === '/api/messages') {
    const { name, email, topic, message, website } = body || {};
    if (website) return { ok: true, ref: 'SL-0000' };
    if (!name?.trim() || name.trim().length < 2) return { ok: false, message: 'Please enter your name.' };
    if (!validateEmail(email)) return { ok: false, message: 'Please enter a valid email address.' };
    if (!TOPICS.includes(topic)) return { ok: false, message: 'Please choose a topic.' };
    const text = (message || '').trim();
    if (text.length < 10) return { ok: false, message: 'Please write at least 10 characters.' };
    if (text.length > 1500) return { ok: false, message: 'Messages are limited to 1,500 characters.' };

    const messages = readLS(LS_KEYS.messages, []);
    const oneHourAgo = Date.now() - 3600000;
    const recentCount = messages.filter(
      (msg) => msg.email.toLowerCase() === email.trim().toLowerCase() && new Date(msg.at).getTime() > oneHourAgo
    ).length;
    if (recentCount >= 3) {
      return { ok: false, message: 'You have sent several messages recently. Please wait a while before sending another.' };
    }

    const ref = `SL-${Math.floor(1000 + Math.random() * 9000)}`;
    const entry = {
      id: uid('msg'),
      ref,
      at: new Date().toISOString(),
      name: name.trim(),
      email: email.trim(),
      topic,
      message: text,
      status: 'new',
      userId: actor?.id || null,
    };
    writeLS(LS_KEYS.messages, [entry, ...messages].slice(0, 500));

    const settings = readLS(LS_KEYS.settings, DEFAULT_SETTINGS);
    // Dispatch email notification in the background so the form responds instantly
    sendSupportEmailNotification({
      to: settings.supportEmail || DEFAULT_SETTINGS.supportEmail,
      subject: `[SkyLink ${ref}] ${topic} — from ${entry.name}`,
      name: entry.name,
      email: entry.email,
      message: entry.message,
      settings,
      extra: { Reference: ref, Topic: topic },
    });

    return { ok: true, ref, entry };
  }

  // Admin: Create a new Super Admin (Super Admin only)
  if (m === 'POST' && path === '/api/admin/users/superadmin') {
    if (!can(actor, 'users.role')) return { ok: false, message: 'Only a Super Admin can add a new Super Admin.' };
    const { firstName, lastName, username = '', email, password, confirmPassword } = body || {};
    if (!firstName?.trim() || !lastName?.trim()) return { ok: false, message: 'Please enter the full name.' };
    const cleanUsername = String(username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
      return { ok: false, message: 'Username must be 3–32 characters (letters, numbers, ., _, -).' };
    }
    if (!validateEmail(email)) return { ok: false, message: 'Please enter a valid email address.' };
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) return { ok: false, message: `Password needs ${pwCheck.errors.join(', ')}.` };
    if (password !== confirmPassword) return { ok: false, message: 'Passwords do not match.' };

    const users = readLS(LS_KEYS.users, []);
    const cleanEmail = email.trim().toLowerCase();
    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, message: 'An account with this email already exists.' };
    }
    if (users.some((u) => u.username && u.username.toLowerCase() === cleanUsername.toLowerCase())) {
      return { ok: false, message: 'An account with this username already exists.' };
    }

    const now = new Date().toISOString();
    const newSuper = {
      id: uid('usr'),
      title: '',
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      username: cleanUsername,
      email: email.trim(),
      passwordHash: hashPwd(password),
      dob: '',
      phone: '',
      role: 'superadmin',
      status: 'active',
      createdAt: now,
      lastLoginAt: null,
    };
    writeLS(LS_KEYS.users, [newSuper, ...users]);
    const safeUser = stripUser(newSuper);
    const log = logAudit('admin.superadmin_create', { actor, target: fullName(safeUser), details: safeUser.email });
    return { ok: true, user: safeUser, log };
  }

  // Admin: Edit admin/user details (Super Admin only)
  const userEditMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (m === 'PATCH' && userEditMatch) {
    if (!can(actor, 'users.role')) return { ok: false, message: 'Only a Super Admin can edit administrator details.' };
    const targetId = decodeURIComponent(userEditMatch[1]);
    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) return { ok: false, message: 'User not found.' };

    const target = users[idx];
    const { firstName, lastName, username = '', email, password = '' } = body || {};
    if (!firstName?.trim() || !lastName?.trim()) return { ok: false, message: 'Please enter the full name.' };
    if (!validateEmail(email)) return { ok: false, message: 'Please enter a valid email address.' };

    const cleanEmail = email.trim().toLowerCase();
    if (users.some((u) => u.id !== target.id && u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, message: 'An account with this email already exists.' };
    }

    const cleanUsername = String(username || '').trim();
    if (cleanUsername) {
      if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
        return { ok: false, message: 'Username must be 3–32 characters (letters, numbers, ., _, -).' };
      }
      if (users.some((u) => u.id !== target.id && u.username && u.username.toLowerCase() === cleanUsername.toLowerCase())) {
        return { ok: false, message: 'An account with this username already exists.' };
      }
    }

    let nextPasswordHash = target.passwordHash;
    if (password) {
      const pwCheck = validatePassword(password);
      if (!pwCheck.valid) return { ok: false, message: `Password needs ${pwCheck.errors.join(', ')}.` };
      nextPasswordHash = hashPwd(password);
    }

    users[idx] = {
      ...target,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      username: cleanUsername,
      email: email.trim(),
      passwordHash: nextPasswordHash,
    };
    writeLS(LS_KEYS.users, users);
    const safeUser = stripUser(users[idx]);
    const log = logAudit('admin.user_edit', { actor, target: fullName(safeUser), details: safeUser.email });
    return { ok: true, user: safeUser, log };
  }

  // Admin: User status
  const userStatusMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (m === 'PATCH' && userStatusMatch) {
    if (!can(actor, 'users.status')) return { ok: false, message: 'You do not have permission to do that.' };
    const { status } = body || {};
    if (!['active', 'inactive'].includes(status)) return { ok: false, message: 'Invalid status.' };

    const targetId = decodeURIComponent(userStatusMatch[1]);
    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) return { ok: false, message: 'User not found.' };
    const target = users[idx];

    if (target.id === actor.id) return { ok: false, message: 'You cannot change your own account status.' };
    if (target.role !== 'user' && actor.role !== 'superadmin') return { ok: false, message: 'Only a Super Admin can change an admin account.' };

    const activeSupers = users.filter((u) => u.role === 'superadmin' && u.status !== 'inactive').length;
    if (status === 'inactive' && target.role === 'superadmin' && activeSupers <= 1) {
      return { ok: false, message: 'At least one active Super Admin must remain.' };
    }
    if (target.status === status) return { ok: true };

    users[idx] = { ...target, status };
    writeLS(LS_KEYS.users, users);
    const log = logAudit(status === 'active' ? 'user.activate' : 'user.deactivate', { actor, target: `${fullName(target)} <${target.email}>` });
    return { ok: true, log };
  }

  // Admin: User role
  const userRoleMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
  if (m === 'PATCH' && userRoleMatch) {
    if (!can(actor, 'users.role')) return { ok: false, message: 'You do not have permission to do that.' };
    const { role } = body || {};
    if (!['user', 'admin', 'superadmin'].includes(role)) return { ok: false, message: 'Invalid role.' };

    const targetId = decodeURIComponent(userRoleMatch[1]);
    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) return { ok: false, message: 'User not found.' };
    const target = users[idx];

    if (target.id === actor.id) return { ok: false, message: 'You cannot change your own role.' };
    if (target.role === role) return { ok: true };

    const activeSupers = users.filter((u) => u.role === 'superadmin' && u.status !== 'inactive').length;
    if (target.role === 'superadmin' && activeSupers <= 1) {
      return { ok: false, message: 'At least one active Super Admin must remain.' };
    }

    users[idx] = { ...target, role };
    writeLS(LS_KEYS.users, users);
    const log = logAudit('user.role_change', { actor, target: `${fullName(target)} <${target.email}>`, details: `${target.role} → ${role}` });
    return { ok: true, log };
  }

  // Admin: Adjust user loyalty points or issue goodwill voucher (Super Admin only)
  const userLoyaltyMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/loyalty$/);
  if (m === 'POST' && userLoyaltyMatch) {
    if (actor?.role !== 'superadmin') return { ok: false, message: 'Only a Super Admin can adjust loyalty points or issue vouchers.' };
    const targetId = decodeURIComponent(userLoyaltyMatch[1]);
    const users = readLS(LS_KEYS.users, []);
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) return { ok: false, message: 'User not found.' };

    const { pointsDelta = 0, voucherAmount = 0, voucherTitle = '', reason = '' } = body || {};
    const delta = Math.round(Number(pointsDelta) || 0);
    const vAmt = Math.round(Number(voucherAmount) || 0);
    if (delta === 0 && vAmt <= 0) return { ok: false, message: 'Enter a points adjustment or a voucher amount.' };

    const target = users[idx];
    const nextPoints = Math.max(0, (target.loyaltyPoints || 0) + delta);
    const vouchers = Array.isArray(target.vouchers) ? [...target.vouchers] : [];
    const details = [];

    if (delta !== 0) details.push(`${delta > 0 ? '+' : ''}${delta} pts`);

    if (vAmt > 0) {
      const v = {
        id: uid('vch'),
        milestonePts: 0,
        code: `SL-GW-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        title: (voucherTitle || `₹${vAmt.toLocaleString('en-IN')} Goodwill Voucher`).trim(),
        maxAmount: vAmt,
        used: false,
        claimedAt: new Date().toISOString(),
      };
      vouchers.push(v);
      details.push(`voucher ${v.code} (₹${vAmt})`);
    }

    users[idx] = {
      ...target,
      memberId: target.memberId || genMemberId(),
      loyaltyPoints: nextPoints,
      vouchers,
    };
    writeLS(LS_KEYS.users, users);

    if (reason) details.push(String(reason).trim());
    const log = logAudit('user.loyalty_adjust', {
      actor,
      target: `${fullName(target)} <${target.email}>`,
      details: details.join(' · '),
    });
    return { ok: true, user: stripUser(users[idx]), log };
  }

  // Admin: Delete user
  const userDeleteMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (m === 'DELETE' && userDeleteMatch) {
    if (!can(actor, 'users.delete')) return { ok: false, message: 'You do not have permission to do that.' };
    const targetId = decodeURIComponent(userDeleteMatch[1]);
    const users = readLS(LS_KEYS.users, []);
    const target = users.find((u) => u.id === targetId);
    if (!target) return { ok: false, message: 'User not found.' };

    if (target.id === actor.id) return { ok: false, message: 'You cannot delete your own account.' };
    const activeSupers = users.filter((u) => u.role === 'superadmin' && u.status !== 'inactive').length;
    if (target.role === 'superadmin' && activeSupers <= 1) {
      return { ok: false, message: 'At least one active Super Admin must remain.' };
    }

    writeLS(LS_KEYS.users, users.filter((u) => u.id !== targetId));
    const log = logAudit('user.delete', { actor, target: `${fullName(target)} <${target.email}>`, details: 'Bookings were kept for record-keeping' });
    return { ok: true, log };
  }

  // Admin: Update booking
  const bookingPatchMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)$/);
  if (m === 'PATCH' && bookingPatchMatch) {
    if (!can(actor, 'bookings.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const bookingId = decodeURIComponent(bookingPatchMatch[1]);
    const bookings = readLS(LS_KEYS.bookings, []);
    const bIdx = bookings.findIndex((b) => b.id === bookingId);
    if (bIdx === -1) return { ok: false, message: 'Booking not found.' };
    const booking = bookings[bIdx];

    const { status, contact } = body || {};
    const nextContact = { ...booking.contact };

    if (contact) {
      if (contact.email !== undefined) {
        if (!validateEmail(contact.email)) return { ok: false, message: 'Please enter a valid contact email.' };
        nextContact.email = contact.email.trim();
      }
      if (contact.phone !== undefined) {
        if (!validatePhone(contact.phone)) return { ok: false, message: 'Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.' };
        nextContact.phone = contact.phone.replace(/\D/g, '');
      }
    }

    const nextStatus = status || booking.status;
    if (!['Confirmed', 'Cancelled'].includes(nextStatus)) return { ok: false, message: 'Invalid status.' };

    const flights = readLS(LS_KEYS.flights, []);
    const fIdx = flights.findIndex((f) => f.id === booking.flightId);
    const flight = fIdx !== -1 ? flights[fIdx] : null;
    let nextSeatsBooked = flight ? flight.seatsBooked : null;

    if (nextStatus !== booking.status) {
      if (nextStatus === 'Confirmed') {
        if (!flight) return { ok: false, message: 'The flight for this booking no longer exists.' };
        const clash = booking.seats.filter((s) => flight.seatsBooked.includes(s));
        if (clash.length) return { ok: false, message: `Seat(s) ${clash.join(', ')} are now held by another booking.` };
        nextSeatsBooked = [...flight.seatsBooked, ...booking.seats];
        flights[fIdx] = { ...flight, seatsBooked: nextSeatsBooked };
        writeLS(LS_KEYS.flights, flights);
      } else if (flight) {
        nextSeatsBooked = flight.seatsBooked.filter((s) => !booking.seats.includes(s));
        flights[fIdx] = { ...flight, seatsBooked: nextSeatsBooked };
        writeLS(LS_KEYS.flights, flights);
      }
    }

    let cancelledAt = booking.cancelledAt || null;
    let refund = booking.refund ?? null;
    if (nextStatus === 'Cancelled' && booking.status !== 'Cancelled') {
      cancelledAt = new Date().toISOString();
      refund = refund ?? 0;
    } else if (nextStatus === 'Confirmed') {
      cancelledAt = null;
      refund = null;
    }

    const updated = { ...booking, status: nextStatus, contact: nextContact };
    if (cancelledAt) updated.cancelledAt = cancelledAt;
    else delete updated.cancelledAt;
    if (refund != null) updated.refund = refund;
    else delete updated.refund;
    bookings[bIdx] = updated;
    writeLS(LS_KEYS.bookings, bookings);

    const changes = [];
    if (nextStatus !== booking.status) changes.push(`status ${booking.status} → ${nextStatus}`);
    if (nextContact.email !== booking.contact?.email || nextContact.phone !== booking.contact?.phone) changes.push('contact details');
    const log = logAudit('booking.update', { actor, target: booking.pnr, details: changes.join(', ') || 'no changes' });

    return { ok: true, nextStatus, nextContact, cancelledAt, refund, flightId: booking.flightId, seatsBooked: nextSeatsBooked, log };
  }

  // Admin: Delete booking
  const bookingDeleteMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)$/);
  if (m === 'DELETE' && bookingDeleteMatch) {
    if (!can(actor, 'bookings.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const bookingId = decodeURIComponent(bookingDeleteMatch[1]);
    const bookings = readLS(LS_KEYS.bookings, []);
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { ok: false, message: 'Booking not found.' };

    let nextSeatsBooked = null;
    if (booking.status === 'Confirmed') {
      const flights = readLS(LS_KEYS.flights, []);
      const fIdx = flights.findIndex((f) => f.id === booking.flightId);
      if (fIdx !== -1) {
        nextSeatsBooked = flights[fIdx].seatsBooked.filter((s) => !booking.seats.includes(s));
        flights[fIdx] = { ...flights[fIdx], seatsBooked: nextSeatsBooked };
        writeLS(LS_KEYS.flights, flights);
      }
    }

    writeLS(LS_KEYS.bookings, bookings.filter((b) => b.id !== bookingId));
    const log = logAudit('booking.delete', { actor, target: booking.pnr, details: `${booking.status}, ₹${booking.amount}` });
    return { ok: true, flightId: booking.flightId, seatsBooked: nextSeatsBooked, log };
  }

  // Admin: Create flight
  if (m === 'POST' && path === '/api/admin/flights') {
    if (!can(actor, 'flights.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const flights = readLS(LS_KEYS.flights, []);
    const v = validateFlightInput(body || {}, flights, null);
    if (!v.ok) return v;

    const flight = { id: uid('fl'), ...v.clean, seatsBooked: [] };
    writeLS(LS_KEYS.flights, [flight, ...flights]);
    const log = logAudit('flight.create', { actor, target: v.clean.flightNo, details: `${v.clean.from} → ${v.clean.to}, ${v.clean.departDate}` });
    return { ok: true, flight, log };
  }

  // Admin: Update flight
  const flightPutMatch = path.match(/^\/api\/admin\/flights\/([^/]+)$/);
  if (m === 'PUT' && flightPutMatch) {
    if (!can(actor, 'flights.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const flightId = decodeURIComponent(flightPutMatch[1]);
    const flights = readLS(LS_KEYS.flights, []);
    const fIdx = flights.findIndex((f) => f.id === flightId);
    if (fIdx === -1) return { ok: false, message: 'Flight not found.' };
    const existing = flights[fIdx];

    const v = validateFlightInput(body || {}, flights, flightId);
    if (!v.ok) return v;

    const routeChanged = existing.from !== v.clean.from || existing.to !== v.clean.to || existing.departDate !== v.clean.departDate;
    const bookings = readLS(LS_KEYS.bookings, []);
    const live = bookings.filter((b) => b.flightId === flightId && b.status === 'Confirmed').length;
    if (routeChanged && live > 0) {
      return { ok: false, message: `${live} confirmed booking(s) exist — route and date can't change. Edit times/prices only.` };
    }

    const updated = { ...existing, ...v.clean };
    flights[fIdx] = updated;
    writeLS(LS_KEYS.flights, flights);
    const log = logAudit('flight.update', { actor, target: v.clean.flightNo, details: `${v.clean.from} → ${v.clean.to}, ${v.clean.departDate}` });
    return { ok: true, flight: updated, log };
  }

  // Admin: Set flight status (On Time, Boarding, Delayed, Cancelled)
  const flightStatusMatch = path.match(/^\/api\/admin\/flights\/([^/]+)\/status$/);
  if (m === 'POST' && flightStatusMatch) {
    if (!can(actor, 'flights.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const flightId = decodeURIComponent(flightStatusMatch[1]);
    const flights = readLS(LS_KEYS.flights, []);
    const fIdx = flights.findIndex((f) => f.id === flightId);
    if (fIdx === -1) return { ok: false, message: 'Flight not found.' };

    const { status, delayMinutes = 60, delayReason = 'Operational delay' } = body || {};
    if (!['On Time', 'Boarding', 'Delayed', 'Cancelled'].includes(status)) {
      return { ok: false, message: 'Invalid flight status.' };
    }

    const flight = flights[fIdx];
    const bookings = readLS(LS_KEYS.bookings, []);
    const users = readLS(LS_KEYS.users, []);
    let rewardedCount = 0;
    let cancelledCount = 0;

    if (status === 'Delayed') {
      const registeredUserIds = [...new Set(
        bookings
          .filter((b) => b.flightId === flightId && b.status === 'Confirmed' && b.userId)
          .map((b) => b.userId)
      )];
      if (!flight.delayCompensated && registeredUserIds.length > 0) {
        for (let i = 0; i < users.length; i += 1) {
          if (registeredUserIds.includes(users[i].id)) {
            users[i] = { ...users[i], loyaltyPoints: (users[i].loyaltyPoints || 0) + 100 };
            rewardedCount += 1;
          }
        }
        writeLS(LS_KEYS.users, users);
      }
      flights[fIdx] = {
        ...flight,
        status: 'Delayed',
        delayed: true,
        delayMinutes: Number(delayMinutes) || 60,
        delayReason: String(delayReason || 'Operational delay').trim(),
        delayCompensated: true,
      };
    } else if (status === 'Cancelled') {
      const now = new Date().toISOString();
      for (let i = 0; i < bookings.length; i += 1) {
        const b = bookings[i];
        if (b.flightId === flightId && b.status === 'Confirmed') {
          cancelledCount += 1;
          const ptsBack = b.pointsEarned ?? Math.floor(Number(b.amount || 0) / 100);
          bookings[i] = { ...b, status: 'Cancelled', refund: b.amount, cancelledAt: now };
          if (b.userId) {
            const uIdx = users.findIndex((u) => u.id === b.userId);
            if (uIdx !== -1) {
              const nextPts = Math.max(0, (users[uIdx].loyaltyPoints || 0) - ptsBack);
              const nextVouchers = Array.isArray(users[uIdx].vouchers)
                ? users[uIdx].vouchers.map((v) => {
                  if (b.voucherCode && v.code === b.voucherCode && v.used) {
                    const { usedAt: _ua, ...rest } = v;
                    return { ...rest, used: false };
                  }
                  return v;
                }).filter((v) => v.used || nextPts >= (v.milestonePts ?? 4500))
                : [];
              const nextClaimed = Array.isArray(users[uIdx].claimedRewards)
                ? users[uIdx].claimedRewards.filter((mPts) => nextPts >= mPts)
                : [];
              users[uIdx] = { ...users[uIdx], loyaltyPoints: nextPts, vouchers: nextVouchers, claimedRewards: nextClaimed };
            }
          }
        }
      }
      writeLS(LS_KEYS.bookings, bookings);
      writeLS(LS_KEYS.users, users);
      flights[fIdx] = { ...flight, status: 'Cancelled', delayed: false, seatsBooked: [] };
    } else {
      flights[fIdx] = { ...flight, status, delayed: false };
    }

    writeLS(LS_KEYS.flights, flights);
    const updatedFlight = flights[fIdx];
    const log = logAudit('flight.status', {
      actor,
      target: updatedFlight.flightNo,
      details: status === 'Delayed'
        ? `Delayed +${updatedFlight.delayMinutes}m; +100 pts to ${rewardedCount} passenger(s)`
        : status === 'Cancelled'
          ? `Flight Cancelled; ${cancelledCount} booking(s) refunded 100%`
          : `Status → ${status}`,
    });

    return {
      ok: true,
      flight: updatedFlight,
      rewardedCount,
      cancelledCount,
      bookings,
      users: users.map(stripUser),
      log,
    };
  }

  // Admin: Mark flight delayed (+10 free pts to registered passengers)
  const flightDelayMatch = path.match(/^\/api\/admin\/flights\/([^/]+)\/delay$/);
  if (m === 'POST' && flightDelayMatch) {
    if (!can(actor, 'flights.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const flightId = decodeURIComponent(flightDelayMatch[1]);
    const flights = readLS(LS_KEYS.flights, []);
    const fIdx = flights.findIndex((f) => f.id === flightId);
    if (fIdx === -1) return { ok: false, message: 'Flight not found.' };

    const { delayMinutes = 60, delayReason = 'Operational delay' } = body || {};
    const flight = flights[fIdx];
    const alreadyCompensated = Boolean(flight.delayCompensated);

    const bookings = readLS(LS_KEYS.bookings, []);
    const registeredUserIds = [...new Set(
      bookings
        .filter((b) => b.flightId === flightId && b.status === 'Confirmed' && b.userId)
        .map((b) => b.userId)
    )];

    let rewardedCount = 0;
    const users = readLS(LS_KEYS.users, []);
    if (!alreadyCompensated && registeredUserIds.length > 0) {
      for (let i = 0; i < users.length; i += 1) {
        if (registeredUserIds.includes(users[i].id)) {
          users[i] = { ...users[i], loyaltyPoints: (users[i].loyaltyPoints || 0) + 10 };
          rewardedCount += 1;
        }
      }
      writeLS(LS_KEYS.users, users);
    }

    const updatedFlight = {
      ...flight,
      delayed: true,
      delayMinutes: Number(delayMinutes) || 60,
      delayReason: String(delayReason || 'Operational delay').trim(),
      delayCompensated: true,
    };
    flights[fIdx] = updatedFlight;
    writeLS(LS_KEYS.flights, flights);

    const log = logAudit('flight.delay', {
      actor,
      target: updatedFlight.flightNo,
      details: `Delayed by ${updatedFlight.delayMinutes}m (${updatedFlight.delayReason}); +100 pts awarded to ${rewardedCount} passenger(s)`,
    });
    return {
      ok: true,
      flight: updatedFlight,
      rewardedCount,
      users: users.map(stripUser),
      log,
    };
  }

  // Admin: Delete flight
  const flightDeleteMatch = path.match(/^\/api\/admin\/flights\/([^/]+)$/);
  if (m === 'DELETE' && flightDeleteMatch) {
    if (!can(actor, 'flights.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const flightId = decodeURIComponent(flightDeleteMatch[1]);
    const flights = readLS(LS_KEYS.flights, []);
    const flight = flights.find((f) => f.id === flightId);
    if (!flight) return { ok: false, message: 'Flight not found.' };

    const bookings = readLS(LS_KEYS.bookings, []);
    const live = bookings.filter((b) => b.flightId === flightId && b.status === 'Confirmed').length;
    if (live > 0) return { ok: false, message: `${live} confirmed booking(s) exist for this flight. Cancel them first.` };

    writeLS(LS_KEYS.flights, flights.filter((f) => f.id !== flightId));
    const log = logAudit('flight.delete', { actor, target: flight.flightNo, details: `${flight.from} → ${flight.to}, ${flight.departDate}` });
    return { ok: true, log };
  }

  // Admin: Save settings
  if (m === 'PATCH' && path === '/api/admin/settings') {
    if (!can(actor, 'settings.basic')) return { ok: false, message: 'You do not have permission to do that.' };
    const settings = readLS(LS_KEYS.settings, DEFAULT_SETTINGS);
    const next = { ...settings };
    const changed = [];

    for (const [k, raw] of Object.entries(body || {})) {
      const isBasic = BASIC_SETTING_KEYS.includes(k);
      const isSensitive = SENSITIVE_SETTING_KEYS.includes(k);
      if (!isBasic && !isSensitive) continue;
      if (isSensitive && !can(actor, 'settings.sensitive')) {
        if (String(raw) !== String(settings[k])) return { ok: false, message: 'Only a Super Admin can change the cancellation policy.' };
        continue;
      }

      let val = raw;
      if (k === 'businessName') {
        val = String(raw).trim();
        if (val.length < 2 || val.length > 60) return { ok: false, message: 'Business name must be 2–60 characters.' };
      } else if (k === 'supportEmail') {
        val = String(raw).trim();
        if (val && !validateEmail(val)) return { ok: false, message: 'Enter a valid support email.' };
      } else if (k === 'supportPhone') {
        val = String(raw).trim();
        if (val && !/^[0-9+()\-\s]{7,20}$/.test(val)) return { ok: false, message: 'Enter a valid support phone number.' };
      } else if (k === 'businessAddress') {
        val = String(raw).trim().slice(0, 200);
      } else if (['emailjsServiceId', 'emailjsTemplateId', 'emailjsPublicKey'].includes(k)) {
        val = String(raw).trim();
      } else if (k.startsWith('notify')) {
        val = Boolean(raw);
      } else if (k === 'cancellationFeePercent') {
        val = Number(raw);
        if (!Number.isFinite(val) || val < 0 || val > 100) return { ok: false, message: 'Cancellation fee must be between 0 and 100%.' };
      } else if (k === 'cancellationCutoffHours') {
        val = Number(raw);
        if (!Number.isFinite(val) || val < 0 || val > 720) return { ok: false, message: 'Cancellation cutoff must be between 0 and 720 hours.' };
      }

      if (val !== settings[k]) { next[k] = val; changed.push(k); }
    }

    if (!changed.length) return { ok: true, unchanged: true };

    writeLS(LS_KEYS.settings, next);
    const log = logAudit('settings.update', {
      actor,
      target: 'Application settings',
      details: changed.map((k) => `${k}: ${JSON.stringify(settings[k])} → ${JSON.stringify(next[k])}`).join('; '),
    });
    return { ok: true, settings: next, log };
  }

  // Admin: Update message status
  const msgPatchMatch = path.match(/^\/api\/admin\/messages\/([^/]+)$/);
  if (m === 'PATCH' && msgPatchMatch) {
    if (!can(actor, 'messages.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const { status } = body || {};
    if (!['new', 'resolved'].includes(status)) return { ok: false, message: 'Invalid status.' };

    const msgId = decodeURIComponent(msgPatchMatch[1]);
    const messages = readLS(LS_KEYS.messages, []);
    const idx = messages.findIndex((x) => x.id === msgId);
    if (idx === -1) return { ok: false, message: 'Message not found.' };

    messages[idx] = { ...messages[idx], status };
    writeLS(LS_KEYS.messages, messages);
    const log = logAudit('message.update', { actor, target: messages[idx].ref, details: `status → ${status}` });
    return { ok: true, log };
  }

  // Admin: Delete message
  const msgDeleteMatch = path.match(/^\/api\/admin\/messages\/([^/]+)$/);
  if (m === 'DELETE' && msgDeleteMatch) {
    if (!can(actor, 'messages.manage')) return { ok: false, message: 'You do not have permission to do that.' };
    const msgId = decodeURIComponent(msgDeleteMatch[1]);
    const messages = readLS(LS_KEYS.messages, []);
    const target = messages.find((x) => x.id === msgId);
    if (!target) return { ok: false, message: 'Message not found.' };

    writeLS(LS_KEYS.messages, messages.filter((x) => x.id !== msgId));
    const log = logAudit('message.delete', { actor, target: target.ref, details: target.topic });
    return { ok: true, log };
  }

  return { ok: false, message: `Unsupported route: ${m} ${path}` };
}
