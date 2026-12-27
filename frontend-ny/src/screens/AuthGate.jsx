import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  ShieldCheck,
  Sparkles,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { apiCall } from '../api/client';
import { APP_CONFIG } from '../config/appConfig';
import { PARTY_CONTENT } from '../config/partyContent';
import { detectDeviceHint } from '../utils/browser';
import PhotoUploader from '../components/PhotoUploader';
import FestiveEffects from '../components/FestiveEffects';
import NewYearCountdown from '../components/NewYearCountdown';

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,23}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeDigits(raw) {
  return String(raw || '').replace(/\D+/g, '');
}

function AvailabilityBadge({ status }) {
  if (!status) return null;
  if (status === 'available') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-mint">
        <CheckCircle2 className="h-3 w-3" /> free
      </span>
    );
  }
  if (status === 'taken') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-red-300">
        <XCircle className="h-3 w-3" /> taken
      </span>
    );
  }
  return <span className="font-mono text-[10px] text-white/60">check format</span>;
}

function VerifyEmailStep({ user, initialOtpInfo, onVerified, onLogout, onToast }) {
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  // Only start the 60s resend cooldown if the server ACTUALLY sent the code!
  const [cooldown, setCooldown] = useState(initialOtpInfo?.sent ? 60 : 0);
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState(user.email || '');
  const [error, setError] = useState(
    initialOtpInfo && initialOtpInfo.sent === false
      ? initialOtpInfo.emailError || initialOtpInfo.error || 'Could not send code yet — tap Send code below.'
      : ''
  );

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  async function handleVerify(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiCall('auth.verifyEmailOtp', { otp: otp.trim() });
      onToast({ type: 'success', message: 'Email verified!' });
      onVerified(data.state);
    } catch (err) {
      setError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (cooldown > 0 || busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiCall('auth.sendVerificationOtp');
      if (res.sent) {
        setCooldown(60);
        onToast({ type: 'success', message: 'Fresh 6-digit code sent!' });
      } else {
        setCooldown(0);
        const msg = res.emailError || `Email status: ${res.emailStatus || 'pending'}. Try again in a moment.`;
        setError(msg);
        onToast({ type: 'warning', message: msg });
      }
    } catch (err) {
      setError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateEmail(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiCall('auth.updatePendingEmail', { email: newEmail.trim() });
      setEditingEmail(false);
      setOtp('');
      setCooldown(60);
      onToast({ type: 'success', message: 'Email updated — new code sent!' });
      onVerified(data.state);
    } catch (err) {
      setError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10 safe-top safe-bottom">
      <FestiveEffects mode="start" />
      <div className="relative z-10 mb-6 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-festiveGreen/25 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white">
          <Mail className="h-3.5 w-3.5 text-mint" />
          Check your email
        </div>
        <h1 className="mt-3 font-display text-3xl font-extrabold text-white">
          Enter the 6-digit code
        </h1>
        <p className="mt-2 text-sm text-white/75">
          Sent to <span className="font-mono font-bold text-mint">{user.email}</span>
        </p>
      </div>

      <div className="glass animate-pop-in relative z-10 rounded-[28px] p-5 shadow-2xl">
        {error && (
          <div className="mb-4 rounded-2xl border border-red-400/50 bg-festiveRed/20 px-3.5 py-2.5 text-xs text-white">
            {error}
          </div>
        )}

        {editingEmail ? (
          <form onSubmit={handleUpdateEmail} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/70">
                Fix email address
              </label>
              <input
                type="email"
                inputMode="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="input-festive"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingEmail(false)}
                className="btn-ghost flex-1"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-green flex-1">
                Save &amp; send code
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="space-y-4">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              placeholder="000000"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="input-festive text-center font-mono text-2xl font-bold tracking-[0.45em] text-white"
            />
            <button type="submit" disabled={busy || otp.length !== 6} className="btn-green w-full">
              <ShieldCheck className="h-4 w-4" />
              {busy ? 'Checking…' : 'Verify email'}
            </button>

            <div className="flex items-center justify-between text-xs text-white/75">
              <button
                type="button"
                onClick={() => setEditingEmail(true)}
                className="inline-flex items-center gap-1 hover:text-white"
              >
                <Pencil className="h-3 w-3" />
                Wrong email?
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={handleResend}
                className="font-semibold text-mint hover:underline disabled:opacity-45"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        <p className="mt-4 text-center text-[11px] text-white/55">
          Code expires in 10 min • Check Spam if you don’t see it.
        </p>

        <button
          type="button"
          onClick={onLogout}
          className="mt-3 flex w-full items-center justify-center gap-1.5 text-xs text-white/60 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );
}

export default function AuthGate({
  pendingVerifyUser,
  initialOtpInfo,
  pendingPhotoUser,
  serverNowIso,
  countdownTargetIso,
  onAuthenticated,
  onVerified,
  onPhotoCompleted,
  onLogout,
  onToast,
}) {
  const [tab, setTab] = useState('login'); // 'login' | 'register' | 'reset'
  const [resetStep, setResetStep] = useState('email'); // 'email' | 'confirm'
  const [loading, setLoading] = useState(false);
  const [bigFireworks, setBigFireworks] = useState(false);

  // Login form
  const [identifier, setIdentifier] = useState('');
  const [loginPin, setLoginPin] = useState('');

  // Register form
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [regPin, setRegPin] = useState('');
  const [availability, setAvailability] = useState({});
  const [formError, setFormError] = useState('');

  // Reset form
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPin, setNewPin] = useState('');

  // Live debounced uniqueness checks during registration
  useEffect(() => {
    if (tab !== 'register' || pendingPhotoUser || pendingVerifyUser) return;
    const cleanUser = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const digits = normalizeDigits(phone);

    const payload = {};
    if (cleanUser) {
      if (USERNAME_RE.test(cleanUser)) payload.username = cleanUser;
      else setAvailability((prev) => ({ ...prev, username: 'invalid' }));
    }
    if (cleanEmail) {
      if (EMAIL_RE.test(cleanEmail)) payload.email = cleanEmail;
      else setAvailability((prev) => ({ ...prev, email: 'invalid' }));
    }
    if (digits.length >= 10) payload.phone = digits;
    else if (digits.length > 0) setAvailability((prev) => ({ ...prev, phone: 'invalid' }));

    if (Object.keys(payload).length === 0) return;

    const timer = window.setTimeout(async () => {
      try {
        const res = await apiCall('auth.checkAvailability', payload, { token: '' });
        setAvailability((prev) => ({
          ...prev,
          ...(res.username ? { username: res.username.available ? 'available' : 'taken' } : {}),
          ...(res.email ? { email: res.email.available ? 'available' : 'taken' } : {}),
          ...(res.phone ? { phone: res.phone.available ? 'available' : 'taken' } : {}),
        }));
      } catch {
        // Server strictly validates on submit
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [tab, pendingPhotoUser, pendingVerifyUser, username, email, phone]);

  async function handleLogin(e) {
    e.preventDefault();
    setFormError('');
    setLoading(true);
    try {
      const data = await apiCall(
        'auth.login',
        {
          identifier: identifier.trim(),
          pin: loginPin.trim(),
          deviceHint: detectDeviceHint(),
        },
        { token: '' }
      );
      if (data.requiresEmailVerification) {
        const sentOk = Boolean(data.otpInfo?.sent);
        onToast({
          type: sentOk ? 'info' : 'warning',
          message: sentOk
            ? 'One-time step: check your email for the 6-digit code.'
            : data.otpInfo?.emailError || 'Please tap Resend code on the next screen to verify your email.',
        });
      }
      onAuthenticated(data.token, data.state, data.otpInfo || null);
    } catch (err) {
      setFormError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterStart(e) {
    e.preventDefault();
    setFormError('');

    const cleanUser = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const digits = normalizeDigits(phone);

    if (!USERNAME_RE.test(cleanUser)) {
      setFormError('Username: 3–24 chars (lowercase letters, numbers, . _ -).');
      return;
    }
    if (digits.length < 10 || digits.length > 15) {
      setFormError('Enter a valid phone number.');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (regPin.length < APP_CONFIG.pin.minLength || regPin.length > APP_CONFIG.pin.maxLength) {
      setFormError(`PIN must be ${APP_CONFIG.pin.minLength}–${APP_CONFIG.pin.maxLength} digits.`);
      return;
    }

    setLoading(true);
    try {
      const data = await apiCall(
        'auth.registerStart',
        {
          username: cleanUser,
          phone: phone.trim(),
          email: cleanEmail,
          pin: regPin.trim(),
          deviceHint: detectDeviceHint(),
        },
        { token: '' }
      );
      if (data.requiresEmailVerification) {
        const sentOk = Boolean(data.otpInfo?.sent);
        onToast({
          type: sentOk ? 'success' : 'warning',
          message: sentOk
            ? '6-digit code sent to your email!'
            : data.otpInfo?.emailError || 'Account saved! Tap Resend code to send your OTP.',
        });
      } else {
        onToast({ type: 'success', message: 'Welcome back! Upload your photo to finish.' });
      }
      onAuthenticated(data.token, data.state, data.otpInfo || null);
    } catch (err) {
      if (err.details?.fields) {
        const nextAvail = { ...availability };
        if (err.details.fields.username) nextAvail.username = 'taken';
        if (err.details.fields.email) nextAvail.email = 'taken';
        if (err.details.fields.phone) nextAvail.phone = 'taken';
        setAvailability(nextAvail);
      }
      setFormError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handlePhotoUpload(processed) {
    setLoading(true);
    try {
      const data = await apiCall('photo.upload', {
        dataUrl: processed.dataUrl,
        thumbDataUrl: processed.thumbDataUrl,
      });
      onToast({ type: 'success', message: 'You’re in! Welcome email sent.' });
      onPhotoCompleted(data.state);
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleResetRequest(e) {
    e.preventDefault();
    setFormError('');
    setLoading(true);
    try {
      await apiCall('auth.requestPinReset', { email: resetEmail.trim() }, { token: '' });
      setResetStep('confirm');
      onToast({ type: 'success', message: 'If registered, a reset code is on its way.' });
    } catch (err) {
      setFormError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleResetConfirm(e) {
    e.preventDefault();
    setFormError('');
    setLoading(true);
    try {
      const data = await apiCall(
        'auth.confirmPinReset',
        {
          email: resetEmail.trim(),
          otp: resetOtp.trim(),
          newPin: newPin.trim(),
          deviceHint: detectDeviceHint(),
        },
        { token: '' }
      );
      onToast({ type: 'success', message: 'PIN updated!' });
      onAuthenticated(data.token, data.state);
    } catch (err) {
      setFormError(err.message);
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  if (pendingVerifyUser) {
    return (
      <VerifyEmailStep
        user={pendingVerifyUser}
        initialOtpInfo={initialOtpInfo}
        onVerified={onVerified}
        onLogout={onLogout}
        onToast={onToast}
      />
    );
  }

  if (pendingPhotoUser) {
    return (
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10 safe-top safe-bottom">
        <FestiveEffects mode="start" />
        <div className="relative z-10 mb-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-festiveGreen/25 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white">
            <Sparkles className="h-3.5 w-3.5 text-mint" />
            Last step
          </div>
          <h1 className="mt-3 font-display text-3xl font-extrabold text-white">
            Add a photo, {pendingPhotoUser.username}
          </h1>
          <p className="mt-2 text-sm text-white/75">Everything else is saved.</p>
        </div>

        <div className="glass animate-pop-in relative z-10 rounded-[28px] p-5 shadow-2xl">
          <PhotoUploader
            busy={loading}
            onUpload={handlePhotoUpload}
            onToast={onToast}
            initialLabel="Save photo & enter"
          />
          <button
            type="button"
            disabled={loading}
            onClick={onLogout}
            className="mt-4 flex w-full items-center justify-center gap-1.5 text-xs text-white/60 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out &amp; finish later
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-8 safe-top safe-bottom">
      <FestiveEffects mode={bigFireworks ? 'finale' : 'start'} />

      <div className="relative z-10 mb-5 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-festiveRed/25 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white">
          <Sparkles className="h-3.5 w-3.5 text-mint" />
          {PARTY_CONTENT.brand.badge}
        </div>
        <h1 className="mt-3 font-display text-5xl font-extrabold leading-none tracking-tight text-white">
          {PARTY_CONTENT.brand.headlineTop}{' '}
          <span className="text-red-400">{PARTY_CONTENT.brand.headlineAccent}</span>
        </h1>
        <p className="mt-2 text-sm text-white/80">{PARTY_CONTENT.brand.tagline}</p>
      </div>

      <div className="relative z-10 mb-4">
        <NewYearCountdown
          serverNowIso={serverNowIso}
          targetIso={countdownTargetIso}
          variant="compact"
          onZero={() => setBigFireworks(true)}
        />
      </div>

      <div className="glass animate-pop-in relative z-10 rounded-[28px] p-5 shadow-2xl">
        <div className="mb-5 grid grid-cols-3 gap-1 rounded-2xl bg-black/45 p-1">
          {[
            { id: 'login', label: 'Sign In' },
            { id: 'register', label: 'Register' },
            { id: 'reset', label: 'Reset PIN' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setFormError('');
                setResetStep('email');
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                tab === item.id
                  ? 'bg-festiveRed text-white shadow-sm'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {formError && (
          <div className="mb-4 rounded-2xl border border-red-400/50 bg-festiveRed/20 px-3.5 py-2.5 text-xs text-white">
            {formError}
          </div>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/75">
                Phone or Email
              </label>
              <input
                type="text"
                autoComplete="username"
                required
                placeholder="98765 43210 or you@gmail.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="input-festive"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/75">
                PIN (4–6 digits)
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                required
                placeholder="••••"
                value={loginPin}
                onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="input-festive text-center font-mono text-xl tracking-[0.5em]"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-green w-full">
              <KeyRound className="h-4 w-4" />
              {loading ? 'Checking…' : 'Sign in'}
            </button>
            <p className="text-center text-xs text-white/65">
              Forgot PIN?{' '}
              <button
                type="button"
                onClick={() => {
                  setTab('reset');
                  setFormError('');
                }}
                className="font-semibold text-mint underline"
              >
                Reset it
              </button>
            </p>
          </form>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegisterStart} className="space-y-3.5">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-white/75">
                  Username
                </label>
                <AvailabilityBadge status={availability.username} />
              </div>
              <input
                type="text"
                autoComplete="username"
                required
                maxLength={24}
                placeholder="e.g., sarath"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''));
                  setAvailability((prev) => ({ ...prev, username: undefined }));
                }}
                className="input-festive"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-white/75">
                  Phone
                </label>
                <AvailabilityBadge status={availability.phone} />
              </div>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setAvailability((prev) => ({ ...prev, phone: undefined }));
                }}
                className="input-festive"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-white/75">
                  Email
                </label>
                <AvailabilityBadge status={availability.email} />
              </div>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setAvailability((prev) => ({ ...prev, email: undefined }));
                }}
                className="input-festive"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/75">
                Create PIN (4–6 digits)
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                required
                placeholder="••••"
                value={regPin}
                onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="input-festive text-center font-mono text-xl tracking-[0.5em]"
              />
            </div>

            <button type="submit" disabled={loading} className="btn-green w-full">
              <UserPlus className="h-4 w-4" />
              {loading ? 'Sending code…' : 'Next'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {tab === 'reset' && resetStep === 'email' && (
          <form onSubmit={handleResetRequest} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/75">
                Your Email
              </label>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                placeholder="you@gmail.com"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                className="input-festive"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-green w-full">
              <Mail className="h-4 w-4" />
              {loading ? 'Sending…' : 'Send code'}
            </button>
          </form>
        )}

        {tab === 'reset' && resetStep === 'confirm' && (
          <form onSubmit={handleResetConfirm} className="space-y-4">
            <div className="rounded-2xl border border-green-400/35 bg-festiveGreen/15 px-3.5 py-2.5 text-xs text-white">
              Code sent to <span className="font-mono font-bold text-mint">{resetEmail}</span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              placeholder="000000"
              value={resetOtp}
              onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="input-festive text-center font-mono text-2xl font-bold tracking-[0.45em]"
            />
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              required
              placeholder="New PIN"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="input-festive text-center font-mono text-xl tracking-[0.5em]"
            />
            <button type="submit" disabled={loading || resetOtp.length !== 6} className="btn-green w-full">
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'Saving…' : 'Save new PIN'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
