import React, { useEffect, useState } from 'react';
import { Calendar, Check, Clock, Mail, Pencil, Phone, ShieldCheck, UserRound, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isAdmin, ROLE_LABEL, fmtDateTime, fmtDay } from '../lib/admin';
import { formatDate } from '../lib/utils';
import { useT } from '../i18n';

export default function ProfilePanel() {
  const app = useApp();
  const t = useT();
  const user = app.currentUser;

  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({
    title: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    dob: '',
  });

  useEffect(() => {
    if (!user || !app.profileOpen) return;
    setForm({
      title: user.title || '',
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      email: user.email || '',
      phone: user.phone || '',
      dob: user.dob || '',
    });
    setEditing(false);
    setError('');
    setSuccess('');
  }, [user, app.profileOpen]);

  if (!app.profileOpen || !user) return null;

  const adminUser = isAdmin(user);
  const fullName = `${user.title ? `${user.title} ` : ''}${user.firstName || ''} ${user.lastName || ''}`.trim();
  const set = (k) => (e) => setForm((prev) => ({ ...prev, [k]: e.target.value }));

  function close() {
    setEditing(false);
    setError('');
    setSuccess('');
    app.setProfileOpen(false);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    const res = await app.updateProfile(form);
    setBusy(false);
    if (!res.ok) {
      setError(t(res.message));
      return;
    }
    setEditing(false);
    setSuccess(t('Profile details updated successfully.'));
  }

  const details = [
    { icon: UserRound, label: t('Full Name'), value: fullName || '—' },
    { icon: Mail, label: t('Registered Email'), value: user.email || '—' },
    { icon: Phone, label: t('Phone Number'), value: user.phone || '—' },
    { icon: Calendar, label: t('Date of Birth'), value: user.dob ? formatDate(user.dob) : '—' },
    { icon: ShieldCheck, label: t('Account Type'), value: t(ROLE_LABEL[user.role] || 'User') },
    ...(!adminUser ? [{ icon: ShieldCheck, label: t('Member ID'), value: user.memberId || 'SLM-100001' }] : []),
    { icon: Clock, label: t('Registered On'), value: fmtDay(user.createdAt) },
    { icon: Clock, label: t('Last Login'), value: fmtDateTime(user.lastLoginAt) },
  ];

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="glass modal modal--md anim-pop-in">
        <div className="modal__body">
          <button className="modal__close" onClick={close} aria-label={t('Close')}>
            <X size={18} />
          </button>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', paddingRight: '32px', marginBottom: '16px' }}>
            <div>
              <span className="label-eyebrow">{t(adminUser ? 'Administrator Profile' : 'My Profile')}</span>
              <h3 className="modal__title" style={{ marginBottom: '4px' }}>
                <UserRound size={17} className="icon-ice" /> {fullName || user.email}
              </h3>
              <p className="modal__subtitle" style={{ margin: 0 }}>
                {user.email} · {t(ROLE_LABEL[user.role] || 'User')}
              </p>
            </div>

            {!editing && (
              <button
                type="button"
                className="btn-outline"
                style={{ padding: '7px 14px', fontSize: '12px' }}
                onClick={() => { setEditing(true); setError(''); setSuccess(''); }}
              >
                <Pencil size={13} /> {t('Edit Details')}
              </button>
            )}
          </div>

          {success && <div className="info-banner" style={{ marginBottom: '14px' }}>{success}</div>}
          {error && <div className="form-error" style={{ marginBottom: '14px' }}>{error}</div>}

          {!editing ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', padding: '16px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
              {details.map((item) => {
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
            <form className="auth-form" onSubmit={handleSave}>
              <div className="auth-form__grid">
                <label>
                  <span className="field-label">{t('Title')}</span>
                  <select className="field-input" value={form.title} onChange={set('title')}>
                    <option value="">{t('None')}</option>
                    <option value="Mr">Mr</option>
                    <option value="Ms">Ms</option>
                    <option value="Mrs">Mrs</option>
                    <option value="Dr">Dr</option>
                  </select>
                </label>
                <label>
                  <span className="field-label">{t('First Name')}</span>
                  <input className="field-input" required value={form.firstName} onChange={set('firstName')} />
                </label>
                <label>
                  <span className="field-label">{t('Last Name')}</span>
                  <input className="field-input" required value={form.lastName} onChange={set('lastName')} />
                </label>
                <label>
                  <span className="field-label">{t('Registered Email')}</span>
                  <input type="email" className="field-input" required value={form.email} onChange={set('email')} />
                </label>
                <label>
                  <span className="field-label">{t('Phone Number')}</span>
                  <input type="tel" className="field-input" value={form.phone} onChange={set('phone')} placeholder="10-digit mobile number" />
                </label>
                <label>
                  <span className="field-label">{t('Date of Birth')}</span>
                  <input type="date" className="field-input" value={form.dob} onChange={set('dob')} />
                </label>
              </div>
              <div className="auth-form__actions" style={{ marginTop: '16px' }}>
                <button type="submit" className="btn-primary" disabled={busy}>
                  <Check size={14} /> {busy ? t('Saving...') : t('Save Changes')}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    setEditing(false);
                    setError('');
                    setForm({
                      title: user.title || '',
                      firstName: user.firstName || '',
                      lastName: user.lastName || '',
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
        </div>
      </div>
    </div>
  );
}
