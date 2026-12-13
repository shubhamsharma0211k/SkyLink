import React, { useState } from 'react';
import { X, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isAdmin } from '../lib/admin';
import { useT } from '../i18n';

export default function AuthModal() {
  const app = useApp();
  const t = useT();
  const initialTab = app.authModal === 'signup' ? 'signup' : 'signin';
  const [tab, setTab] = useState(initialTab);
  const [forgot, setForgot] = useState(false);

  if (!app.authModal) return null;

  function close() {
    app.setAuthModal(null);
    app.setPendingBooking(null);
    setForgot(false);
  }

  function afterLoginSuccess(loggedUser) {
    const hadPending = Boolean(app.pendingBooking);
    const pending = app.pendingBooking;
    close();
    if (hadPending) {
      if (isAdmin(loggedUser)) {
        app.notify('Signed in as Admin. Admin accounts cannot book flights.', 'info');
      } else {
        pending.resume();
      }
    } else {
      app.notify('Signed in successfully.');
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="glass modal modal--sm anim-pop-in">
        <button className="modal__close" onClick={close} aria-label={t('Close')}><X size={18} /></button>
        {!forgot ? (
          <>
            <div className="auth-tabs">
              <TabBtn active={tab === 'signin'} onClick={() => setTab('signin')}>{t('Login')}</TabBtn>
              <TabBtn active={tab === 'signup'} onClick={() => setTab('signup')}>{t('Register')}</TabBtn>
            </div>
            <div className="modal__body">
              {tab === 'signin' && <SignInForm onSuccess={afterLoginSuccess} onForgot={() => setForgot(true)} />}
              {tab === 'signup' && <SignUpForm onSuccess={afterLoginSuccess} onCancel={close} />}
            </div>
          </>
        ) : (
          <div className="modal__body">
            <ForgotPasswordForm onDone={() => setForgot(false)} />
          </div>
        )}
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, children }) {
  return (
    <button
      className={`auth-tab ${active ? 'auth-tab--active' : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Err({ children }) {
  if (!children) return null;
  return <div className="form-error">{children}</div>;
}

function PasswordField({ label, value, onChange, placeholder, id }) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  return (
    <label>
      <span className="field-label">{t(label)}</span>
      <div className="password-field">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className="field-input"
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t('Hide password') : t('Show password')}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </label>
  );
}

function SignInForm({ onSuccess, onForgot }) {
  const app = useApp();
  const t = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    const res = await app.login(email, password);
    if (!res.ok) return setError(t(res.message));
    onSuccess(res.user);
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <h3 className="auth-form__title">{t('Welcome back')}</h3>
      <p className="auth-form__subtitle">{t('Sign in to search fares, book seats and manage your trips.')}</p>
      <label><span className="field-label">{t('Email or Username')}</span><input type="text" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('you@example.com or admin username')} className="field-input" autoComplete="username" /></label>
      <PasswordField label="Password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="********" />
      <Err>{error}</Err>
      <div className="auth-form__actions">
        <button type="submit" className="btn-primary">{t('Login')}</button>
        <button type="button" className="btn-link" onClick={onForgot}>{t('Forgot Password?')}</button>
      </div>
      <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
        <span style={{ color: '#9fb0c7' }}>{t('Administrator?')}</span>
        <button
          type="button"
          className="btn-link"
          onClick={() => {
            app.setAuthModal(null);
            app.setPendingBooking(null);
            window.location.hash = '#/admin';
          }}
        >
          {t('Login as Super Admin →')}
        </button>
      </div>
    </form>
  );
}

function SignUpForm({ onSuccess, onCancel }) {
  const app = useApp();
  const t = useT();
  const [form, setForm] = useState({ title: 'Mr', firstName: '', lastName: '', email: '', password: '', confirmPassword: '', dob: '', phone: '' });
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [otpStep, setOtpStep] = useState(null); // { emailSent, demoOtp }
  const [otp, setOtp] = useState('');
  const [confirmed, setConfirmed] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function requestOtp(e) {
    if (e) e.preventDefault();
    setError('');
    if (!agreeTerms) return setError(t('Please agree to the Terms of Service and Privacy Notice.'));
    setBusy(true);
    const res = await app.sendRegisterOtp(form);
    setBusy(false);
    if (!res.ok) return setError(t(res.message));
    setOtpStep({ emailSent: res.emailSent, demoOtp: res.demoOtp });
  }

  async function verifyAndRegister(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await app.register({ ...form, otp });
    setBusy(false);
    if (!res.ok) return setError(t(res.message));
    setConfirmed({
      firstName: res.user.firstName,
      email: res.user.email,
      message: res.welcomeMessage || t('Thanks for registering with SkyLink! Your registration is confirmed.'),
    });
  }

  if (confirmed) {
    return (
      <div className="auth-form" role="status">
        <h3 className="auth-form__title">{t('Registration Confirmed')}</h3>
        <p className="auth-form__subtitle">
          {t('Thanks for registering with SkyLink, {0}! Your account ({1}) is now active and confirmed.', confirmed.firstName, confirmed.email)}
        </p>
        <div className="auth-form__actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              app.notify(t('Account created — welcome, {0}!', confirmed.firstName));
              onSuccess();
            }}
          >
            {t('Continue')}
          </button>
        </div>
      </div>
    );
  }

  if (otpStep) {
    return (
      <form className="auth-form" onSubmit={verifyAndRegister}>
        <h3 className="auth-form__title">{t('Verify your email')}</h3>
        <p className="auth-form__subtitle">
          {otpStep.emailSent
            ? t('We sent a 6-digit OTP to {0}. Enter it below to complete registration.', form.email)
            : t('Enter the 6-digit verification code for {0} to complete registration.', form.email)}
        </p>
        {otpStep.demoOtp && (
          <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(116, 198, 224, 0.1)', border: '1px solid rgba(116, 198, 224, 0.28)', fontSize: '12px', color: '#e6edf6' }}>
            {t('Demo OTP (configure EmailJS in Admin → Settings to send real emails):')} <b style={{ letterSpacing: '2px', fontSize: '14px' }}>{otpStep.demoOtp}</b>
          </div>
        )}
        <label>
          <span className="field-label">{t('6-digit OTP')}</span>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            className="field-input"
            style={{ letterSpacing: '4px', fontSize: '16px', fontWeight: 600 }}
          />
        </label>
        <Err>{error}</Err>
        <div className="auth-form__actions">
          <button type="submit" className="btn-primary" disabled={busy || otp.length < 6}>
            {busy ? t('Verifying…') : t('Verify & Register')}
          </button>
          <button type="button" className="btn-link" onClick={() => requestOtp()} disabled={busy}>
            {t('Resend OTP')}
          </button>
          <button type="button" className="btn-link" onClick={() => { setOtpStep(null); setOtp(''); setError(''); }}>
            {t('Back')}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="auth-form" onSubmit={requestOtp}>
      <h3 className="auth-form__title">{t('Create your account')}</h3>
      <p className="auth-form__subtitle">{t('Verify your email with a one-time OTP to complete registration.')}</p>
      <div className="auth-form__grid">
        <label><span className="field-label">{t('Title')}</span><select value={form.title} onChange={set('title')} className="field-input"><option value="Mr">{t('Mr')}</option><option value="Ms">{t('Ms')}</option><option value="Mrs">{t('Mrs')}</option></select></label>
        <label><span className="field-label">{t('First Name')}</span><input required value={form.firstName} onChange={set('firstName')} className="field-input" /></label>
        <label><span className="field-label">{t('Last Name')}</span><input required value={form.lastName} onChange={set('lastName')} className="field-input" /></label>
        <label><span className="field-label">{t('Email')}</span><input type="email" required value={form.email} onChange={set('email')} className="field-input" /></label>
        <PasswordField label="Password" value={form.password} onChange={set('password')} />
        <PasswordField label="Confirm Password" value={form.confirmPassword} onChange={set('confirmPassword')} />
        <label><span className="field-label">{t('Date of Birth')}</span><input type="date" required value={form.dob} onChange={set('dob')} className="field-input" /></label>
        <label><span className="field-label">{t('Phone Number')}</span><input required value={form.phone} onChange={set('phone')} placeholder={t('10-digit number')} className="field-input" /></label>
      </div>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '12px', color: '#9fb0c7', cursor: 'pointer', marginTop: '4px' }}>
        <input
          type="checkbox"
          checked={agreeTerms}
          onChange={(e) => setAgreeTerms(e.target.checked)}
          style={{ marginTop: '2px', accentColor: '#74c6e0' }}
        />
        <span>
          {t('I agree to the')}{' '}
          <a href="#/terms" onClick={onCancel} style={{ color: '#74c6e0', textDecoration: 'underline' }}>{t('Terms of Service')}</a>{' '}
          {t('and')}{' '}
          <a href="#/privacy" onClick={onCancel} style={{ color: '#74c6e0', textDecoration: 'underline' }}>{t('Privacy Notice')}</a>.
        </span>
      </label>
      <Err>{error}</Err>
      <div className="auth-form__actions">
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? t('Sending OTP…') : t('Send OTP')}</button>
        <button type="button" className="btn-link" onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </form>
  );
}

function ForgotPasswordForm({ onDone }) {
  const app = useApp();
  const t = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const res = await app.resetPassword(email, password, confirmPassword);
    if (!res.ok) return setError(t(res.message));
    setSuccess(true);
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <h3 className="auth-form__title">{t('Reset password')}</h3>
      {success ? (
        <>
          <p className="auth-form__subtitle">{t('Your password has been updated. You can now log in with your new password.')}</p>
          <div><button type="button" className="btn-primary" onClick={onDone}>{t('Back to Login')}</button></div>
        </>
      ) : (
        <>
          <p className="auth-form__subtitle">{t('Enter your account email and choose a new password.')}</p>
          <label><span className="field-label">{t('Email')}</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" /></label>
          <PasswordField label="New Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <PasswordField label="Confirm Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          <Err>{error}</Err>
          <div className="auth-form__actions">
            <button type="submit" className="btn-primary">{t('Update Password')}</button>
            <button type="button" className="btn-link" onClick={onDone}>{t('Back')}</button>
          </div>
        </>
      )}
    </form>
  );
}
