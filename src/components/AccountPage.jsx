import React, { useEffect, useState } from 'react';
import { ArrowLeft, Award, Calendar, Check, CheckCircle2, Clock, Gift, Lock, Mail, Pencil, Phone, Plane, ShieldAlert, ShieldCheck, Ticket, UserCheck, UserRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isAdmin, ROLE_LABEL, fmtDay, fmtDateTime } from '../lib/admin';
import { formatDate, formatINR } from '../lib/utils';
import { useLang } from '../i18n';

const MILESTONES = [
  { pts: 250, title: 'Welcome Bonus · ₹500 Off', perk: 'Claim a ₹500 flight discount voucher' },
  { pts: 1000, title: 'Gold Tier · ₹2,000 Off', perk: 'Claim a ₹2,000 flight discount voucher + priority check-in' },
  { pts: 2500, title: 'Explorer · ₹5,000 Off', perk: 'Claim a ₹5,000 flight discount voucher' },
  { pts: 4500, title: '₹50,000 Business Discount or Free Ticket', perk: 'Get ₹50,000 off Business Class or a free ticket worth up to ₹50,000' },
  { pts: 7500, title: 'Frequent Flyer · ₹60,000 Off', perk: 'Claim a ₹60,000 flight discount voucher' },
  { pts: 10000, title: 'SkyLink Elite · ₹75,000 Off', perk: 'Claim a ₹75,000 flight discount voucher + lounge access' },
  { pts: 15000, title: 'Diamond · ₹1,00,000 Off', perk: 'Claim a ₹1,00,000 flight discount voucher on any booking' },
  { pts: 25000, title: 'SkyLink Legend · ₹1,50,000 Off', perk: 'Claim a ₹1,50,000 flight discount voucher on any booking' },
];

function loyaltyTier(points) {
  if (points >= 25000) return 'SkyLink Legend';
  if (points >= 15000) return 'Diamond';
  if (points >= 10000) return 'SkyLink Elite';
  if (points >= 4500) return 'Platinum';
  if (points >= 1000) return 'Gold';
  return 'Silver';
}

function AccountShell({ active, title, children }) {
  const app = useApp();
  const { t } = useLang();
  const user = app.currentUser;

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${t(title)} · SkyLink`;
    return () => { document.title = t('SkyLink — Fly further. Live closer.'); };
  }, [t, title]);

  if (!user) {
    return (
      <div className="status-page">
        <div className="glass status-page__card">
          <h1 className="status-page__title">{t('Sign in required')}</h1>
          <p className="status-page__text">{t('Please sign in to access your bookings, milestones, and travel profile.')}</p>
          <div className="status-page__actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => { window.location.hash = '#'; app.setAuthModal('signin'); }}
            >
              {t('Sign In')}
            </button>
            <a className="btn-outline" href="#">{t('Back to home')}</a>
          </div>
        </div>
      </div>
    );
  }

  const points = user.loyaltyPoints ?? 0;
  const tier = loyaltyTier(points);
  const adminUser = isAdmin(user);

  return (
    <>
      <header className="info-header">
        <a className="info-header__back" href="#" style={{ textDecoration: 'underline', textUnderlineOffset: '4px' }}>
          <ArrowLeft size={14} /> {t('Back to SkyLink')}
        </a>
        <a className="site-header__brand" href="#"><Plane size={17} className="icon-ice" /> SkyLink</a>
      </header>
      <div className="info-page" style={{ maxWidth: '960px', paddingTop: '32px' }}>
        <main>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', marginBottom: '20px' }}>
          <div>
            <span className="label-eyebrow">{t(adminUser ? 'Administrator Account' : 'Member Account')}</span>
            <h1 className="info-title" style={{ marginBottom: '6px' }}>{user.firstName} {user.lastName}</h1>
            <div style={{ fontSize: '13px', color: '#9fb0c7', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
              <span><Mail size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {user.email}</span>
              {adminUser ? (
                <span><ShieldCheck size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {t('Role')}: <b>{t(ROLE_LABEL[user.role] || 'Admin')}</b></span>
              ) : (
                <>
                  <span><ShieldCheck size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {t('Member ID')}: <b>{user.memberId || 'SLM-100001'}</b></span>
                  <span><Award size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {t('Tier')}: <b>{t(tier)}</b></span>
                </>
              )}
            </div>
          </div>
          {!adminUser && (
            <div className="glass" style={{ padding: '14px 20px', borderRadius: '14px', textAlign: 'right' }}>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#9fb0c7' }}>{t('Points Balance')}</div>
              <div style={{ fontSize: '26px', fontWeight: 700, color: '#74c6e0' }}>{points.toLocaleString()} <span style={{ fontSize: '13px', fontWeight: 500 }}>{t('pts')}</span></div>
            </div>
          )}
        </div>

        <nav className="auth-tabs" style={{ marginBottom: '24px', borderRadius: '12px', overflow: 'hidden' }} aria-label={t('Account sections')}>
          {!adminUser && (
            <>
              <a href="#/bookings" className={`auth-tab ${active === 'bookings' ? 'auth-tab--active' : ''}`} style={{ textAlign: 'center', textDecoration: 'none' }}>{t('My Bookings')}</a>
              <a href="#/milestones" className={`auth-tab ${active === 'milestones' ? 'auth-tab--active' : ''}`} style={{ textAlign: 'center', textDecoration: 'none' }}>{t('Rewards & Milestones')}</a>
            </>
          )}
          {adminUser && (
            <a href="#/admin" className="auth-tab" style={{ textAlign: 'center', textDecoration: 'none' }}>{t('Admin Dashboard')}</a>
          )}
        </nav>

        {children}
        </main>
      </div>
    </>
  );
}

export function BookingsPage() {
  const app = useApp();
  const { t } = useLang();
  const [msg, setMsg] = useState('');
  const bookings = app.myBookings();

  if (isAdmin(app.currentUser)) {
    return (
      <AccountShell active="bookings" title="My Bookings">
        <div className="glass" style={{ padding: '24px', borderRadius: '14px', textAlign: 'center' }}>
          <ShieldAlert size={28} className="icon-ice" style={{ marginBottom: '10px' }} />
          <h2 style={{ marginBottom: '8px' }}>{t('Bookings Restricted for Admins')}</h2>
          <p style={{ fontSize: '13px', color: '#9fb0c7', marginBottom: '16px' }}>
            {t('Admin accounts can browse the website and view flights, but cannot book flights for themselves.')}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a className="btn-primary" href="#/profile">{t('View My Profile')}</a>
            <a className="btn-outline" href="#/admin">{t('Open Admin Dashboard')}</a>
          </div>
        </div>
      </AccountShell>
    );
  }

  async function handleCancel(bookingId) {
    setMsg('');
    const res = await app.cancelBooking(bookingId);
    if (!res.ok) return setMsg(t(res.message));
    const ptsText = res.pointsDeducted ? ` · ${res.pointsDeducted} pts returned` : '';
    setMsg(t('Cancelled. Refund of {0} will be processed.', formatINR(res.refund)) + ptsText);
  }

  return (
    <AccountShell active="bookings" title="My Bookings">
      {msg && <div className="info-banner" style={{ marginBottom: '20px' }}>{msg}</div>}
      <section className="info-block">
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Ticket size={18} className="icon-ice" /> {t('My Bookings & Points Earned')} ({bookings.length})
        </h2>
        <p style={{ fontSize: '13px', color: '#9fb0c7', marginBottom: '16px' }}>
          {t('Earn 1 SkyLink point for every ₹100 spent. Points are returned if a booking is cancelled.')}
        </p>
        {bookings.length === 0 ? (
          <div className="glass" style={{ padding: '22px', borderRadius: '14px', textAlign: 'center', color: '#9fb0c7' }}>
            <p style={{ marginBottom: '12px' }}>{t('No bookings yet — book a flight to start earning SkyLink points (1 pt per ₹100).')}</p>
            <a className="btn-primary" href="#flights">{t('Search Flights')}</a>
          </div>
        ) : (
          <div className="booking-list">
            {bookings.map((b) => {
              const flight = app.flights.find((f) => f.id === b.flightId);
              const earned = b.pointsEarned ?? Math.floor(Number(b.amount || 0) / 100);
              return (
                <div className="booking-card glass" key={b.id}>
                  <div className="booking-card__top">
                    <b className="booking-card__pnr">{b.pnr}</b>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      {b.status === 'Confirmed' && earned > 0 && (
                        <span style={{ fontSize: '12px', fontWeight: 600, color: '#74c6e0' }}>+{earned} {t('pts earned')}</span>
                      )}
                      {b.status === 'Cancelled' && earned > 0 && (
                        <span style={{ fontSize: '12px', color: '#9fb0c7' }}>-{earned} {t('pts returned')}</span>
                      )}
                      <span className={`booking-status ${b.status === 'Cancelled' ? 'booking-status--cancelled' : ''}`}>{t(b.status)}</span>
                    </div>
                  </div>
                  {flight ? (
                    <p className="booking-card__line">{flight.flightNo} · {flight.from} → {flight.to} · {formatDate(flight.departDate)} {flight.departTime}</p>
                  ) : <p className="booking-card__line">{t('Flight details unavailable.')}</p>}
                  {flight?.delayed && b.status === 'Confirmed' && (
                    <p style={{ fontSize: '12px', color: '#f59e0b', margin: '4px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Clock size={13} /> {t('Flight Delayed (+{0} mins: {1}) — +100 free pts awarded!', flight.delayMinutes || 60, flight.delayReason || 'Operational delay')}
                    </p>
                  )}
                  <p className="booking-card__sub">
                    {t(b.cls)} · {t('Seats')} {b.seats.join(', ')} · {t('Paid')} {formatINR(b.amount)}
                    {b.discountApplied > 0 ? ` (${t('Voucher')}: -${formatINR(b.discountApplied)})` : ''}
                    {b.refund ? ` · ${t('Refunded')} ${formatINR(b.refund)}` : ''}
                  </p>
                  {b.status === 'Confirmed' && (
                    <button className="btn-link booking-card__cancel" onClick={() => handleCancel(b.id)}>{t('Cancel Booking')}</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </AccountShell>
  );
}

export function MilestonesPage() {
  const app = useApp();
  const { t } = useLang();
  const user = app.currentUser;
  const [msg, setMsg] = useState('');

  if (isAdmin(user)) {
    return (
      <AccountShell active="milestones" title="Rewards & Milestones">
        <div className="glass" style={{ padding: '24px', borderRadius: '14px', textAlign: 'center' }}>
          <ShieldAlert size={28} className="icon-ice" style={{ marginBottom: '10px' }} />
          <h2 style={{ marginBottom: '8px' }}>{t('Milestones Unavailable for Admins')}</h2>
          <p style={{ fontSize: '13px', color: '#9fb0c7', marginBottom: '16px' }}>
            {t('Rewards and milestones are only available for customer accounts.')}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a className="btn-primary" href="#/profile">{t('View My Profile')}</a>
            <a className="btn-outline" href="#/admin">{t('Open Admin Dashboard')}</a>
          </div>
        </div>
      </AccountShell>
    );
  }

  const points = user?.loyaltyPoints ?? 0;
  const claimed = Array.isArray(user?.claimedRewards) ? user.claimedRewards : [];
  const vouchers = Array.isArray(user?.vouchers) ? user.vouchers : [];
  const nextMilestone = MILESTONES.find((m) => points < m.pts) || null;
  const progressPct = nextMilestone ? Math.min(100, Math.round((points / nextMilestone.pts) * 100)) : 100;

  async function handleClaim(pts) {
    setMsg('');
    const res = await app.claimReward(pts);
    if (!res.ok) return setMsg(t(res.message));
    if (res.voucher) {
      setMsg(t('{0} ({1}) claimed! You can apply it at checkout.', res.voucher.title, res.voucher.code));
    } else {
      setMsg(t('Milestone reward claimed!'));
    }
  }

  return (
    <AccountShell active="milestones" title="Rewards & Milestones">
      {msg && <div className="info-banner" style={{ marginBottom: '20px' }}>{msg}</div>}

      <section className="info-block" style={{ marginBottom: '28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          <h2 style={{ margin: 0 }}>{t('Rewards & Milestones')}</h2>
          <span style={{ fontSize: '13px', color: '#9fb0c7' }}>
            {nextMilestone
              ? t('{0} pts to {1}', (nextMilestone.pts - points).toLocaleString(), t(nextMilestone.title))
              : t('All milestones unlocked!')}
          </span>
        </div>

        <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden', marginBottom: '18px' }}>
          <div style={{ width: `${progressPct}%`, height: '100%', background: '#74c6e0', transition: 'width 0.3s ease' }} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
          {MILESTONES.map((m) => {
            const unlocked = points >= m.pts;
            const isClaimed = claimed.includes(m.pts);
            return (
              <div
                key={m.pts}
                className="glass"
                style={{
                  padding: '16px',
                  borderRadius: '14px',
                  border: unlocked ? '1px solid rgba(116, 198, 224, 0.45)' : '1px solid rgba(255,255,255,0.08)',
                  opacity: unlocked ? 1 : 0.72,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <b style={{ fontSize: '14px', color: unlocked ? '#74c6e0' : '#e6edf6' }}>{m.pts.toLocaleString()} {t('pts')}</b>
                    {unlocked
                      ? <span style={{ fontSize: '11px', color: '#22c55e', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><CheckCircle2 size={13} /> {t('Unlocked')}</span>
                      : <span style={{ fontSize: '11px', color: '#9fb0c7', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Lock size={12} /> {t('{0} pts left', (m.pts - points).toLocaleString())}</span>}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '15px', marginBottom: '4px' }}>{t(m.title)}</div>
                  <div style={{ fontSize: '12px', color: '#9fb0c7', lineHeight: 1.45 }}>{t(m.perk)}</div>
                </div>

                {unlocked && (
                  isClaimed ? (
                    <span style={{ fontSize: '12px', color: '#22c55e', fontWeight: 600 }}>{t('Reward Claimed')}</span>
                  ) : (
                    <button type="button" className="btn-primary" style={{ padding: '7px 12px', fontSize: '12px' }} onClick={() => handleClaim(m.pts)}>
                      <Gift size={13} /> {t('Claim Reward')}
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      </section>

      {vouchers.length > 0 && (
        <section className="info-block">
          <h2>{t('Your Claimed Flight Vouchers')}</h2>
          <div style={{ display: 'grid', gap: '10px' }}>
            {vouchers.map((v) => (
              <div key={v.id} className="glass" style={{ padding: '14px 16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <b>{v.title}</b>
                  <div style={{ fontSize: '12px', color: '#9fb0c7' }}>{t('Code')}: <b>{v.code}</b> · {t('Up to {0}', formatINR(v.maxAmount))}</div>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600, color: v.used ? '#9fb0c7' : '#22c55e' }}>
                  {v.used ? t('Used') : t('Available at Checkout')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </AccountShell>
  );
}

export function TravelProfilePage() {
  const app = useApp();
  const { t } = useLang();
  const user = app.currentUser;
  const [msg, setMsg] = useState('');
  const [accountMsg, setAccountMsg] = useState('');
  const [accountErr, setAccountErr] = useState('');
  const [editingDetails, setEditingDetails] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);

  const tp = user?.travelProfile || {};

  const [detailsForm, setDetailsForm] = useState({
    title: user?.title || '',
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    username: user?.username || '',
    email: user?.email || '',
    phone: user?.phone || '',
    dob: user?.dob || '',
  });

  const [profile, setProfile] = useState({
    passportNumber: tp.passportNumber || '',
    nationality: tp.nationality || '',
    passportExpiry: tp.passportExpiry || '',
    mealPreference: tp.mealPreference || 'Standard',
  });

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${t('My Profile')} · SkyLink`;
    return () => { document.title = t('SkyLink — Fly further. Live closer.'); };
  }, [t]);

  useEffect(() => {
    if (!user) return;
    setDetailsForm({
      title: user.title || '',
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      username: user.username || '',
      email: user.email || '',
      phone: user.phone || '',
      dob: user.dob || '',
    });
    const p = user.travelProfile || {};
    setProfile({
      passportNumber: p.passportNumber || '',
      nationality: p.nationality || '',
      passportExpiry: p.passportExpiry || '',
      mealPreference: p.mealPreference || 'Standard',
    });
  }, [user]);

  if (!user) {
    return (
      <div className="status-page">
        <div className="glass status-page__card">
          <h1 className="status-page__title">{t('Sign in required')}</h1>
          <p className="status-page__text">{t('Please sign in to view and edit your profile.')}</p>
          <div className="status-page__actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => { window.location.hash = '#'; app.setAuthModal('signin'); }}
            >
              {t('Sign In')}
            </button>
            <a className="btn-outline" href="#">{t('Back to home')}</a>
          </div>
        </div>
      </div>
    );
  }

  const minExpiry = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  })();

  const setD = (k) => (e) => setDetailsForm((prev) => ({ ...prev, [k]: e.target.value }));
  const setP = (k) => (e) => setProfile((prev) => ({ ...prev, [k]: e.target.value }));

  async function saveAccountDetails(e) {
    e.preventDefault();
    setAccountErr('');
    setAccountMsg('');
    setSavingDetails(true);
    const res = await app.updateProfile(detailsForm);
    setSavingDetails(false);
    if (!res.ok) return setAccountErr(t(res.message));
    setEditingDetails(false);
    setAccountMsg(t('Profile details updated successfully.'));
  }

  async function saveProfile(e) {
    e.preventDefault();
    setMsg('');
    const res = await app.updateProfile(profile);
    if (!res.ok) return setMsg(t(res.message));
    setMsg(t('Travel profile saved. Passenger details will auto-fill at checkout.'));
  }

  const adminUser = isAdmin(user);
  const fullName = `${user.title ? `${user.title} ` : ''}${user.firstName || ''} ${user.lastName || ''}`.trim();
  const accountDetails = [
    { icon: UserRound, label: t('Full Name'), value: fullName || '—' },
    ...(adminUser || user.username ? [{ icon: UserRound, label: t('Username'), value: user.username || '—' }] : []),
    { icon: Mail, label: t('Registered Email'), value: user.email || '—' },
    { icon: Phone, label: t('Phone Number'), value: user.phone || '—' },
    { icon: Calendar, label: t('Date of Birth'), value: user.dob ? formatDate(user.dob) : '—' },
    { icon: ShieldCheck, label: t('Account Type'), value: t(ROLE_LABEL[user.role] || 'User') },
    ...(!adminUser ? [{ icon: Award, label: t('Member ID'), value: user.memberId || 'SLM-100001' }] : []),
    ...(user.createdAt ? [{ icon: Clock, label: t('Registered On'), value: fmtDay(user.createdAt) }] : []),
    { icon: Clock, label: t('Last Login'), value: fmtDateTime(user.lastLoginAt) },
  ];

  return (
    <>
      <header className="info-header">
        <a className="info-header__back" href="#" style={{ textDecoration: 'underline', textUnderlineOffset: '4px' }}>
          <ArrowLeft size={14} /> {t('Back to SkyLink')}
        </a>
        <a className="site-header__brand" href="#"><Plane size={17} className="icon-ice" /> SkyLink</a>
      </header>
      <div className="info-page" style={{ maxWidth: '960px', paddingTop: '32px' }}>
        <main>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', marginBottom: '26px' }}>
            <div>
              <span className="label-eyebrow">{t(adminUser ? 'Administrator Profile' : 'My Profile')}</span>
              <h1 className="info-title" style={{ marginBottom: '6px' }}>{fullName || user.email}</h1>
              <div style={{ fontSize: '13px', color: '#9fb0c7', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                <span><Mail size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {user.email}</span>
                <span><ShieldCheck size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {t(ROLE_LABEL[user.role] || 'User')}</span>
                {!adminUser && <span><Award size={14} className="icon-ice" style={{ verticalAlign: '-2px' }} /> {t('Member ID')}: <b>{user.memberId || 'SLM-100001'}</b></span>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {adminUser && (
                <a href="#/admin" className="btn-outline" style={{ padding: '8px 14px', fontSize: '13px' }}>
                  {t('Admin Dashboard')}
                </a>
              )}
              {!editingDetails && (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '8px 16px', fontSize: '13px' }}
                  onClick={() => { setEditingDetails(true); setAccountErr(''); setAccountMsg(''); }}
                >
                  <Pencil size={14} /> {t('Edit Profile')}
                </button>
              )}
            </div>
          </div>

          {accountMsg && <div className="info-banner" style={{ marginBottom: '20px' }}>{accountMsg}</div>}
          {accountErr && <div className="form-error" style={{ marginBottom: '20px' }}>{accountErr}</div>}

          <section className="info-block" style={{ marginBottom: '28px' }}>
            <h2>{t('Account & Registration Details')}</h2>
            <p style={{ fontSize: '13px', color: '#9fb0c7', marginBottom: '16px' }}>
              {t('View and update your personal details and registered email on SkyLink.')}
            </p>

            {!editingDetails ? (
              <div className="glass" style={{ padding: '22px', borderRadius: '14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '18px' }}>
                {accountDetails.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#9fb0c7', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Icon size={12} className="icon-ice" /> {item.label}
                      </span>
                      <b style={{ fontSize: '14px', color: '#e6edf6', wordBreak: 'break-word' }}>{item.value}</b>
                    </div>
                  );
                })}
              </div>
            ) : (
              <form className="glass auth-form" style={{ padding: '22px', borderRadius: '14px' }} onSubmit={saveAccountDetails}>
                <div className="auth-form__grid">
                  <label>
                    <span className="field-label">{t('Title')}</span>
                    <select className="field-input" value={detailsForm.title} onChange={setD('title')}>
                      <option value="">{t('None')}</option>
                      <option value="Mr">Mr</option>
                      <option value="Ms">Ms</option>
                      <option value="Mrs">Mrs</option>
                      <option value="Dr">Dr</option>
                    </select>
                  </label>
                  <label>
                    <span className="field-label">{t('First Name')}</span>
                    <input className="field-input" required value={detailsForm.firstName} onChange={setD('firstName')} />
                  </label>
                  <label>
                    <span className="field-label">{t('Last Name')}</span>
                    <input className="field-input" required value={detailsForm.lastName} onChange={setD('lastName')} />
                  </label>
                  {adminUser && (
                    <label>
                      <span className="field-label">{t('Username')}</span>
                      <input className="field-input" value={detailsForm.username} onChange={setD('username')} placeholder="e.g. admin" />
                    </label>
                  )}
                  <label>
                    <span className="field-label">{t('Registered Email')}</span>
                    <input type="email" className="field-input" required value={detailsForm.email} onChange={setD('email')} />
                  </label>
                  <label>
                    <span className="field-label">{t('Phone Number')}</span>
                    <input type="tel" className="field-input" value={detailsForm.phone} onChange={setD('phone')} placeholder="10-digit mobile number" />
                  </label>
                  <label>
                    <span className="field-label">{t('Date of Birth')}</span>
                    <input type="date" className="field-input" value={detailsForm.dob} onChange={setD('dob')} />
                  </label>
                </div>
                <div className="auth-form__actions">
                  <button type="submit" className="btn-primary" disabled={savingDetails}>
                    <Check size={14} /> {savingDetails ? t('Saving...') : t('Save Changes')}
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => {
                      setEditingDetails(false);
                      setAccountErr('');
                      setDetailsForm({
                        title: user.title || '',
                        firstName: user.firstName || '',
                        lastName: user.lastName || '',
                        username: user.username || '',
                        email: user.email || '',
                        phone: user.phone || '',
                        dob: user.dob || '',
                      });
                    }}
                  >
                    {t('Cancel')}
                  </button>
                </div>
              </form>
            )}
          </section>

          {!adminUser && (
            <section className="info-block">
              <h2>{t('Travel Profile & Preferences')}</h2>
              <p style={{ fontSize: '13px', color: '#9fb0c7', marginBottom: '16px' }}>
                {t('Save your passport and travel preferences to auto-fill passenger details at checkout.')}
              </p>
              {msg && <div className="info-banner" style={{ marginBottom: '16px' }}>{msg}</div>}
              <form className="glass auth-form" style={{ padding: '20px', borderRadius: '14px' }} onSubmit={saveProfile}>
                <div className="auth-form__grid">
                  <label>
                    <span className="field-label">{t('Passport / ID Number')}</span>
                    <input className="field-input" value={profile.passportNumber} onChange={setP('passportNumber')} placeholder="e.g. Z1234567" />
                  </label>
                  <label>
                    <span className="field-label">{t('Nationality')}</span>
                    <input className="field-input" value={profile.nationality} onChange={setP('nationality')} placeholder="e.g. Indian" />
                  </label>
                  <label>
                    <span className="field-label">{t('Passport Expiry')}</span>
                    <input type="date" min={minExpiry} className="field-input" value={profile.passportExpiry} onChange={setP('passportExpiry')} />
                  </label>
                  <label>
                    <span className="field-label">{t('Meal Preference')}</span>
                    <select className="field-input" value={profile.mealPreference} onChange={setP('mealPreference')}>
                      <option value="Standard">{t('Standard')}</option>
                      <option value="Vegetarian">{t('Vegetarian')}</option>
                      <option value="Vegan">{t('Vegan')}</option>
                      <option value="Jain">{t('Jain')}</option>
                      <option value="Gluten-Free">{t('Gluten-Free')}</option>
                    </select>
                  </label>
                </div>
                <div className="auth-form__actions">
                  <button type="submit" className="btn-primary"><UserCheck size={14} /> {t('Save Travel Profile')}</button>
                </div>
              </form>
            </section>
          )}
        </main>
      </div>
    </>
  );
}
