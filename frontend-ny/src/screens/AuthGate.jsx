import React, { useEffect, useState } from 'react';
import { apiCall } from '../api/client';
import { APP_CONFIG } from '../config/appConfig';
import { detectDeviceHint } from '../utils/browser';
import PhotoUploader from '../components/PhotoUploader';
import FestiveEffects from '../components/FestiveEffects';
import NewYearCountdown from '../components/NewYearCountdown';

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeDigits(raw) {
  return String(raw || '').replace(/\D+/g, '');
}

function AvailabilityLabel({ status }) {
  if (!status) return null;
  if (status === 'available') {
    return <span className="text-xs font-medium text-emeraldLux">Available</span>;
  }
  if (status === 'taken') {
    return <span className="text-xs font-medium text-crimson">Taken</span>;
  }
  return <span className="text-xs font-light text-bottle/55">Check format</span>;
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
      ? initialOtpInfo.emailError || initialOtpInfo.error || 'Could not send code yet — tap Resend code below.'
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
    <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white">
      <FestiveEffects mode="subtle" />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between border-b border-white/20 px-6 py-5 md:px-12">
        <span className="font-display text-lg text-white">Sree Eshwara Nilayam</span>
        <button
          type="button"
          onClick={onLogout}
          className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
        >
          Sign out
        </button>
      </header>

      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-73px)] max-w-md flex-col justify-center px-5 py-10">
        <p className="text-sm font-light text-white/75">Check your email</p>
        <h1 className="mt-2 font-display text-4xl font-normal leading-tight text-white">
          Enter the 6-digit code
        </h1>
        <p className="mt-2 text-sm font-light text-white/80">
          Sent to <span className="font-normal text-white">{user.email}</span>
        </p>

        <section className="lux-light mt-7 p-7">
          {error && (
            <div className="mb-5 border-l-2 border-crimson bg-crimson/10 px-3 py-2 text-xs text-bottle">
              {error}
            </div>
          )}

          {editingEmail ? (
            <form onSubmit={handleUpdateEmail} className="space-y-6">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                  Fix email address
                </label>
                <input
                  type="email"
                  inputMode="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="input-light"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingEmail(false)}
                  className="flex-1 border border-bottle/30 py-3 text-sm text-bottle hover:border-bottle"
                  style={{ borderRadius: '2px' }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="btn-primary flex-1">
                  Save &amp; send code
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="space-y-6">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                  Six-digit code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="input-light text-center font-display text-3xl tracking-[0.4em]"
                />
              </div>

              <button type="submit" disabled={busy || otp.length !== 6} className="btn-primary w-full">
                {busy ? 'Checking…' : 'Verify email'}
              </button>

              <div className="flex items-center justify-between border-t border-bottle/15 pt-4 text-xs">
                <button
                  type="button"
                  onClick={() => setEditingEmail(true)}
                  className="border-b border-bottle/30 pb-0.5 text-bottle/75 hover:border-bottle hover:text-bottle"
                >
                  Wrong email?
                </button>
                <button
                  type="button"
                  disabled={cooldown > 0 || busy}
                  onClick={handleResend}
                  className="font-medium text-emeraldLux hover:underline disabled:opacity-45"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                </button>
              </div>
            </form>
          )}

          <p className="mt-5 text-xs font-light text-bottle/60">
            Code expires in 10 minutes. Check Spam if you don’t see it.
          </p>
        </section>
      </main>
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
  const [tab, setTab] = useState('register'); // 'register' | 'login' | 'reset'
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
      setFormError('Username: 3–32 chars (lowercase letters, numbers, . _ -).');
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
      <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white">
        <FestiveEffects mode="subtle" />

        <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between border-b border-white/20 px-6 py-5 md:px-12">
          <span className="font-display text-lg text-white">Sree Eshwara Nilayam</span>
          <button
            type="button"
            disabled={loading}
            onClick={onLogout}
            className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
          >
            Sign out
          </button>
        </header>

        <main className="relative z-10 mx-auto flex min-h-[calc(100vh-73px)] max-w-md flex-col justify-center px-5 py-10">
          <p className="text-sm font-light text-white/75">Last step</p>
          <h1 className="mt-2 font-display text-4xl font-normal leading-tight text-white">
            Add a photo, {pendingPhotoUser.username}
          </h1>
          <p className="mt-2 text-sm font-light text-white/80">Everything else is already saved.</p>

          <section className="lux-light mt-7 p-6 md:p-7">
            <PhotoUploader
              busy={loading}
              tone="light"
              onUpload={handlePhotoUpload}
              onToast={onToast}
              initialLabel="Save photo & enter"
            />
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white safe-top safe-bottom">
      <FestiveEffects mode={bigFireworks ? 'barrage' : 'rich'} />

      {/* Top minimal hairline header */}
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between border-b border-white/20 px-6 py-5 md:px-12">
        <span className="font-display text-lg text-white">Sree Eshwara Nilayam</span>
        <span className="text-sm font-light text-white/80">31 December</span>
      </header>

      {/* Main editorial composition */}
      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-73px)] max-w-6xl flex-col justify-between px-6 pb-10 pt-14 md:grid md:grid-cols-12 md:items-end md:gap-16 md:px-12 md:pb-16 md:pt-20">
        {/* Left / Top: Title & quiet countdown over fireworks */}
        <section className="md:col-span-7 md:pb-4">
          <p className="mb-4 text-sm font-light tracking-wide text-white/80">
            New Year’s Eve house party
          </p>
          <h1 className="font-display text-[56px] font-normal leading-[0.98] tracking-[-0.02em] text-white md:text-[96px]">
            New Year
            <br />
            <span className="italic">2027</span>
          </h1>
          <div className="mt-8">
            <NewYearCountdown
              serverNowIso={serverNowIso}
              targetIso={countdownTargetIso}
              variant="minimal"
              onZero={() => setBigFireworks(true)}
            />
          </div>
        </section>

        {/* Right / Bottom: Soft white #F4F6F3 contrast panel */}
        <section className="lux-light mt-12 w-full md:col-span-5 md:mt-0">
          <div className="p-7 md:p-9">
            <div className="mb-7 flex items-center gap-6 border-b border-bottle/15 pb-3 text-sm">
              {[
                { id: 'register', label: 'Register' },
                { id: 'login', label: 'Sign in' },
                { id: 'reset', label: 'Reset pin' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setFormError('');
                    setResetStep('email');
                  }}
                  className={`-mb-[13px] pb-3 transition-colors ${
                    tab === item.id
                      ? 'border-b-2 border-crimson font-medium text-bottle'
                      : 'text-bottle/55 hover:text-bottle'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {formError && (
              <div className="mb-5 border-l-2 border-crimson bg-crimson/10 px-3 py-2 text-xs text-bottle">
                {formError}
              </div>
            )}

            {tab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-6">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                    Phone or email
                  </label>
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    placeholder="98765 43210 or you@gmail.com"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="input-light"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                    Pin (4–6 digits)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    maxLength={6}
                    required
                    placeholder="Four to six digits"
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="input-light tracking-[0.25em]"
                  />
                </div>
                <button type="submit" disabled={loading} className="btn-primary mt-2 w-full">
                  {loading ? 'Checking…' : 'Sign in'}
                </button>
                <p className="text-xs font-light text-bottle/65">
                  Forgot your pin?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('reset');
                      setFormError('');
                    }}
                    className="border-b border-bottle/35 font-normal text-bottle hover:border-bottle"
                  >
                    Reset it
                  </button>
                </p>
              </form>
            )}

            {tab === 'register' && (
              <form onSubmit={handleRegisterStart} className="space-y-5">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-bottle/75">Username</label>
                    <AvailabilityLabel status={availability.username} />
                  </div>
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    maxLength={32}
                    placeholder="e.g., the_complete_actor_mohanlal"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''));
                      setAvailability((prev) => ({ ...prev, username: undefined }));
                    }}
                    className="input-light"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-bottle/75">Phone</label>
                    <AvailabilityLabel status={availability.phone} />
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
                    className="input-light"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-bottle/75">Email</label>
                    <AvailabilityLabel status={availability.email} />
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
                    className="input-light"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-bottle/75">
                    Create pin (4–6 digits)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    required
                    placeholder="Four to six digits"
                    value={regPin}
                    onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="input-light tracking-[0.25em]"
                  />
                </div>

                <button type="submit" disabled={loading} className="btn-primary mt-2 w-full">
                  {loading ? 'Sending code…' : 'Continue'}
                </button>
              </form>
            )}

            {tab === 'reset' && resetStep === 'email' && (
              <form onSubmit={handleResetRequest} className="space-y-6">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                    Your email
                  </label>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    placeholder="you@gmail.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="input-light"
                  />
                </div>
                <button type="submit" disabled={loading} className="btn-primary w-full">
                  {loading ? 'Sending…' : 'Send code'}
                </button>
              </form>
            )}

            {tab === 'reset' && resetStep === 'confirm' && (
              <form onSubmit={handleResetConfirm} className="space-y-5">
                <div className="border-l-2 border-emeraldLux bg-emeraldLux/10 px-3 py-2 text-xs text-bottle">
                  Code sent to <span className="font-medium">{resetEmail}</span>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                    Six-digit code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    placeholder="000000"
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="input-light text-center font-display text-3xl tracking-[0.4em]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                    New pin (4–6 digits)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    required
                    placeholder="Four to six digits"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="input-light tracking-[0.25em]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || resetOtp.length !== 6}
                  className="btn-primary w-full"
                >
                  {loading ? 'Saving…' : 'Save new pin'}
                </button>
              </form>
            )}

            {tab !== 'reset' && (
              <p className="mt-5 text-xs font-light text-bottle/65">
                Sign up, check your email, and answer your invite.
              </p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
