import React, { useState } from 'react';
import { Check, Eye, EyeOff, Lock, Minus, Pencil, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PERMISSION_LABELS, PERMS, ROLE_LABEL, can, fullName } from '../../lib/admin';
import { Card, Field, Modal, PageHeader, Pill } from '../ui';

export default function SettingsPage() {
  const app = useApp();
  const { settings, users, currentUser } = app;
  const [s, setS] = useState({ ...settings });
  const [error, setError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editAdmin, setEditAdmin] = useState(null);
  const sensitiveOk = can(currentUser, 'settings.sensitive');
  const superOk = can(currentUser, 'users.role');
  const set = (k) => (e) => setS((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const dirty = JSON.stringify(s) !== JSON.stringify(settings);

  async function save(e) {
    e.preventDefault();
    setError('');
    const r = await app.adminSaveSettings(s);
    if (!r.ok) return setError(r.message);
    app.notify(r.unchanged ? 'No changes to save.' : 'Settings saved.');
  }

  const admins = users.filter((u) => u.role !== 'user');

  return (
    <>
      <PageHeader title="Settings" subtitle="Business details, notifications and operating policy." />
      <form onSubmit={save} noValidate>
        <Card title="Business information">
          <div className="adm-grid-2">
            <Field label="Business name"><input className="field-input" value={s.businessName} onChange={set('businessName')} /></Field>
            <Field label="Support email"><input className="field-input" type="email" value={s.supportEmail} onChange={set('supportEmail')} /></Field>
            <Field label="Support phone"><input className="field-input" value={s.supportPhone} onChange={set('supportPhone')} /></Field>
            <Field label="Address"><input className="field-input" value={s.businessAddress} onChange={set('businessAddress')} maxLength={200} /></Field>
          </div>
        </Card>

        <Card title="OTP Email Delivery (EmailJS)" className="adm-gap">
          <p className="adm-muted">Connect a free EmailJS account (linked to {s.supportEmail || 'wskylink07@gmail.com'}) to send real 6-digit OTP emails when users register. Template variables: <code>{'{{to_email}}'}</code>, <code>{'{{to_name}}'}</code>, <code>{'{{otp_code}}'}</code>.</p>
          <div className="adm-grid-2">
            <Field label="EmailJS Service ID"><input className="field-input" value={s.emailjsServiceId || ''} onChange={set('emailjsServiceId')} placeholder="service_xxxxxxx" /></Field>
            <Field label="EmailJS Template ID"><input className="field-input" value={s.emailjsTemplateId || ''} onChange={set('emailjsTemplateId')} placeholder="template_xxxxxxx" /></Field>
            <Field label="EmailJS Public Key"><input className="field-input" value={s.emailjsPublicKey || ''} onChange={set('emailjsPublicKey')} placeholder="xxxxxxxxxxxxxxx" /></Field>
          </div>
        </Card>

        <Card title="Notification preferences" className="adm-gap">
          <p className="adm-muted">Choose which events appear in the Overview activity feed.</p>
          {[['notifyNewBooking', 'New bookings'], ['notifyCancellation', 'Cancellations'], ['notifyNewUser', 'New user registrations']].map(([k, label]) => (
            <label key={k} className="adm-check"><input type="checkbox" checked={!!s[k]} onChange={set(k)} /> {label}</label>
          ))}
        </Card>

        <Card title="Operational settings" className="adm-gap">
          {!sensitiveOk && <p className="adm-note"><Lock size={13} /> Only a Super Admin can change the cancellation policy.</p>}
          <div className="adm-grid-2">
            <Field label="Cancellation fee (%)" hint="Deducted from the refund when a customer cancels."><input className="field-input" type="number" min="0" max="100" value={s.cancellationFeePercent} onChange={set('cancellationFeePercent')} disabled={!sensitiveOk} /></Field>
            <Field label="Cancellation cutoff (hours before departure)" hint="Customers can't cancel inside this window."><input className="field-input" type="number" min="0" max="720" value={s.cancellationCutoffHours} onChange={set('cancellationCutoffHours')} disabled={!sensitiveOk} /></Field>
          </div>
        </Card>

        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="adm-save-row">
          <button type="button" className="adm-btn" disabled={!dirty} onClick={() => { setS({ ...settings }); setError(''); }}>Reset</button>
          <button type="submit" className="adm-btn adm-btn--primary" disabled={!dirty}>Save settings</button>
        </div>
      </form>

      <Card title="Roles & permissions" className="adm-gap">
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Permission</th><th>Admin</th><th>Super Admin</th></tr></thead>
            <tbody>
              {Object.entries(PERMISSION_LABELS).map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  {['admin', 'superadmin'].map((r) => (<td key={r}>{PERMS[r].includes(k) ? <Check size={15} className="adm-yes" aria-label="Allowed" /> : <Minus size={15} className="adm-no" aria-label="Not allowed" />}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '18px', marginBottom: '8px' }}>
          <h3 className="adm-subhead" style={{ margin: 0 }}>Administrator accounts</h3>
          {superOk && (
            <button type="button" className="adm-btn adm-btn--primary" onClick={() => setAddOpen(true)}>
              <UserPlus size={14} /> Add Super Admin
            </button>
          )}
        </div>
        <ul className="adm-mini-list">
          {admins.map((u) => (
            <li key={u.id}>
              <b>{fullName(u)}{u.username ? ` (@${u.username})` : ''}</b>
              <span>{u.email}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Pill tone={u.role === 'superadmin' ? 'accent' : 'info'}>{ROLE_LABEL[u.role]}</Pill>
                {superOk && (
                  <button
                    type="button"
                    className="adm-icon-btn"
                    onClick={() => setEditAdmin(u)}
                    aria-label={`Edit ${fullName(u)}`}
                    title="Edit details"
                  >
                    <Pencil size={14} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {superOk && <p className="adm-muted">Change a role from Users → View profile.</p>}
      </Card>

      {addOpen && <AddSuperAdminModal onClose={() => setAddOpen(false)} />}
      {editAdmin && <EditAdminModal admin={editAdmin} onClose={() => setEditAdmin(null)} />}
    </>
  );
}

function EditAdminModal({ admin, onClose }) {
  const app = useApp();
  const [form, setForm] = useState({
    firstName: admin.firstName || '',
    lastName: admin.lastName || '',
    username: admin.username || '',
    email: admin.email || '',
    password: '',
  });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    const res = await app.adminUpdateUser(admin.id, form);
    setBusy(false);
    if (!res.ok) return setErr(res.message);
    app.notify(`Updated ${fullName(res.user)}.`);
    onClose();
  }

  return (
    <Modal
      title={`Edit ${ROLE_LABEL[admin.role] || 'Admin'} Details`}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="edit-admin-form" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? 'Saving...' : 'Save Changes'}
          </button>
        </>
      )}
    >
      <form id="edit-admin-form" onSubmit={submit} noValidate>
        <div className="adm-grid-2">
          <Field label="First name"><input className="field-input" required value={form.firstName} onChange={set('firstName')} autoComplete="given-name" /></Field>
          <Field label="Last name"><input className="field-input" required value={form.lastName} onChange={set('lastName')} autoComplete="family-name" /></Field>
        </div>
        <div className="adm-grid-2">
          <Field label="Username" hint="Used to sign in without typing an email."><input className="field-input" value={form.username} onChange={set('username')} placeholder="e.g. admin" autoComplete="username" /></Field>
          <Field label="Email"><input className="field-input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" /></Field>
        </div>
        <Field label="New Password (optional)" hint="Leave blank to keep the current password.">
          <div className="password-field">
            <input className="field-input" type={show ? 'text' : 'password'} value={form.password} onChange={set('password')} autoComplete="new-password" placeholder="••••••••" />
            <button type="button" className="password-toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </Field>
        {err && <div className="form-error" role="alert">{err}</div>}
      </form>
    </Modal>
  );
}

function AddSuperAdminModal({ onClose }) {
  const app = useApp();
  const [form, setForm] = useState({ firstName: '', lastName: '', username: '', email: '', password: '', confirmPassword: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    const res = await app.adminCreateSuperAdmin(form);
    setBusy(false);
    if (!res.ok) return setErr(res.message);
    app.notify(`Super Admin ${fullName(res.user)} created.`);
    onClose();
  }

  return (
    <Modal
      title="Add New Super Admin"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="add-superadmin-form" className="adm-btn adm-btn--primary" disabled={busy}>
            {busy ? 'Creating...' : 'Create Super Admin'}
          </button>
        </>
      )}
    >
      <form id="add-superadmin-form" onSubmit={submit} noValidate>
        <p className="adm-muted" style={{ marginTop: 0 }}>
          A Super Admin has full access to all admin features, including managing roles, deleting accounts, and editing cancellation policies.
        </p>
        <div className="adm-grid-2">
          <Field label="First name"><input className="field-input" required value={form.firstName} onChange={set('firstName')} autoComplete="given-name" /></Field>
          <Field label="Last name"><input className="field-input" required value={form.lastName} onChange={set('lastName')} autoComplete="family-name" /></Field>
        </div>
        <div className="adm-grid-2">
          <Field label="Username" hint="Used to sign in without typing an email."><input className="field-input" required value={form.username} onChange={set('username')} placeholder="e.g. superadmin2" autoComplete="username" /></Field>
          <Field label="Email"><input className="field-input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" /></Field>
        </div>
        <Field label="Password" hint="8+ characters with an uppercase letter, a number and a special character.">
          <div className="password-field">
            <input className="field-input" type={show ? 'text' : 'password'} required value={form.password} onChange={set('password')} autoComplete="new-password" />
            <button type="button" className="password-toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </Field>
        <Field label="Confirm password">
          <input className="field-input" type={show ? 'text' : 'password'} required value={form.confirmPassword} onChange={set('confirmPassword')} autoComplete="new-password" />
        </Field>
        {err && <div className="form-error" role="alert">{err}</div>}
      </form>
    </Modal>
  );
}
