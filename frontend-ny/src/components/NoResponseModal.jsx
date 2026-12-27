import React, { useState } from 'react';
import { Languages, Mail, Sparkles } from 'lucide-react';
import { PARTY_CONTENT } from '../config/partyContent';

export default function NoResponseModal({
  act,
  emailStatus,
  busy,
  onApologizeRestart,
}) {
  const actConfig = PARTY_CONTENT.acts[act] || PARTY_CONTENT.acts[1];
  const copy = PARTY_CONTENT.noResponse;

  const [showTranslate, setShowTranslate] = useState(false);
  const [selectedLang, setSelectedLang] = useState('en');
  const [showSarathReply, setShowSarathReply] = useState(false);

  const emailNote =
    emailStatus === 'sending'
      ? copy.emailSendingNote
      : emailStatus === 'already_sent'
        ? copy.emailAlreadySentNote
        : emailStatus === 'sent'
          ? copy.emailSentNote
          : copy.emailFailedNote;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        className={`animate-pop-in w-full max-w-sm rounded-[28px] border p-5 ${actConfig.theme.popupClass}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/65">
            {actConfig.title}
          </span>
          <button
            type="button"
            onClick={() => setShowTranslate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-white transition active:scale-95 hover:bg-white/20"
          >
            <Languages className="h-3.5 w-3.5" />
            {copy.translateButtonLabel}
          </button>
        </div>

        {!showSarathReply ? (
          <div className="space-y-4">
            <h2 className="font-display text-3xl font-extrabold leading-tight text-white">
              {copy.exactMessage}
            </h2>

            {showTranslate && (
              <div className="space-y-2 rounded-2xl border border-white/20 bg-black/45 p-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedLang('en')}
                    className={`rounded-xl px-3 py-1 text-xs font-bold transition ${
                      selectedLang === 'en' ? 'bg-white text-evergreen' : 'bg-white/10 text-white/80'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLang('hi')}
                    className={`rounded-xl px-3 py-1 text-xs font-bold transition ${
                      selectedLang === 'hi' ? 'bg-white text-evergreen' : 'bg-white/10 text-white/80'
                    }`}
                  >
                    Hindi
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-white">
                  {copy.translations[selectedLang]}
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-[11px] text-white/80">
              <Mail className="h-3.5 w-3.5 shrink-0 text-mint" />
              <span>{emailNote}</span>
            </div>

            {/* Smaller red Retry/Sorry button */}
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowSarathReply(true)}
                className="rounded-xl bg-festiveRed px-4 py-2 text-xs font-bold text-white shadow-glowRed transition-transform duration-75 hover:bg-red-500 active:scale-95"
              >
                {copy.apologyButton}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 text-sm font-bold text-mint">
              <Sparkles className="h-4 w-4 shrink-0" />
              {copy.sarathReplyHeading}
            </div>
            <blockquote className="rounded-2xl border border-white/25 bg-black/45 p-4 font-display text-base leading-relaxed text-white">
              “{copy.sarathReply}”
            </blockquote>
            <button
              type="button"
              disabled={busy}
              onClick={onApologizeRestart}
              className="btn-green w-full py-3 text-sm"
            >
              {copy.continueButton}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
