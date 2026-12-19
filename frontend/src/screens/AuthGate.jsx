import React, { useState } from 'react';
import { ArrowRight, KeyRound, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { apiCall } from '../api/client';

export default function AuthGate({ onAuthenticated, onToast, onTrackEvent }) {
  const [mode, setMode] = useState('signup'); // 'signup' | 'login' | 'pin'
  const [step, setStep] = useState('details'); // 'details' | 'otp'
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleRequestOtp(e) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiCall('auth.requestOtp', {
        mode,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
      });
      setStep('otp');
      onToast({
        type: 'success',
        message: '6-digit code sent! Check your inbox (and spam folder just in case).',
      });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiCall('auth.verifyOtp', {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        otp: otp.trim(),
      });
      onTrackEvent?.('otp_verified');
      onAuthenticated(data.token, data.state, data.isNewUser);
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handlePinLogin(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiCall('auth.loginPin', {
        phone: phone.trim(),
        pin: pin.trim(),
      });
      onTrackEvent?.('pin_login');
      onAuthenticated(data.token, data.state, false);
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10 safe-top safe-bottom">
      <div className="mb-7 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
          <Sparkles className="h-3.5 w-3.5" />
          Dec 22 • ₹800 Cap
        </div>
        <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.06] tracking-tight text-white">
          SANTA at <span className="text-candy">ESHWARA</span> Nilayam
        </h1>
        <p className="mt-2.5 text-sm text-white/65">
          Sign in to drop your wishlist, spin the Dec 22 wheel, and send anonymous Elf Pings.
        </p>
      </div>

      <div className="glass animate-pop-in rounded-[28px] p-5 shadow-2xl">
        {/* Mode pills */}
        <div className="mb-5 grid grid-cols-3 gap-1 rounded-2xl bg-black/35 p-1">
          {[
            { id: 'signup', label: 'New Participant' },
            { id: 'login', label: 'Email OTP' },
            { id: 'pin', label: 'PIN Login' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setStep('details');
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                mode === tab.id ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === 'pin' ? (
          <form onSubmit={handlePinLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
                Mobile Number
              </label>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-velvet"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
                4-Digit Backup PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="input-velvet text-center font-mono text-xl tracking-[0.6em]"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-emerald w-full">
              <KeyRound className="h-4 w-4" />
              {loading ? 'Adarsh NRG is thinking…' : 'Enter Elf HQ'}
            </button>
            <p className="text-center text-xs text-white/45">
              Never set a PIN? Use <button type="button" onClick={() => setMode('login')} className="text-gold underline">Email OTP</button> instead.
            </p>
          </form>
        ) : step === 'details' ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
                    Your Name
                  </label>
                  <input
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={60}
                    placeholder="e.g., Sarath"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input-velvet"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
                    WhatsApp Number
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    placeholder="98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="input-velvet"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
                Email (for 6-digit OTP)
              </label>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-velvet"
              />
            </div>

            <button type="submit" disabled={loading} className="btn-candy w-full">
              <Mail className="h-4 w-4" />
              {loading ? 'Adarsh NRG is thinking…' : 'Send 6-Digit OTP'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="rounded-2xl border border-emerald-neon/25 bg-emerald-neon/10 px-3.5 py-2.5 text-xs text-white/80">
              Code sent to <span className="font-mono font-bold text-emerald-neon">{email}</span>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
                Enter 6-Digit OTP
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                placeholder="000000"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="input-velvet text-center font-mono text-2xl font-bold tracking-[0.45em] text-gold"
              />
            </div>
            <button type="submit" disabled={loading || otp.length !== 6} className="btn-emerald w-full">
              <ShieldCheck className="h-5 w-5" />
              {loading ? 'Adarsh NRG is thinking…' : 'Verify & Join Waiting List'}
            </button>
            <div className="flex items-center justify-between text-xs text-white/50">
              <button
                type="button"
                onClick={() => {
                  setStep('details');
                  setOtp('');
                }}
                className="hover:text-white"
              >
                ← Change email
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleRequestOtp}
                className="text-gold hover:underline disabled:opacity-40"
              >
                Resend code
              </button>
            </div>
          </form>
        )}
      </div>

      <p className="mt-6 text-center text-[11px] text-white/35">
        Zero passwords leaked • Private Eshwara Nilayam circle
      </p>
    </div>
  );
}
