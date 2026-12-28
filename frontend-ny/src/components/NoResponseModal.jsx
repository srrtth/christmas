import React, { useState } from 'react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bottleDark/90 p-5">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm border border-white/25 bg-bottle p-6 text-white"
        style={{ borderRadius: '2px' }}
      >
        <div className="mb-5 flex items-center justify-between border-b border-white/20 pb-3">
          <span className="text-xs font-light text-white/70">{actConfig.title}</span>
          <button
            type="button"
            onClick={() => setShowTranslate((v) => !v)}
            className="border-b border-white/40 pb-0.5 text-xs text-white hover:border-white"
          >
            {copy.translateButtonLabel}
          </button>
        </div>

        {!showSarathReply ? (
          <div className="space-y-5">
            <h2 className="font-display text-3xl font-normal leading-tight text-white">
              {copy.exactMessage}
            </h2>

            {showTranslate && (
              <div className="space-y-3 border-t border-white/15 pt-4">
                <div className="flex gap-5 border-b border-white/15 pb-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedLang('en')}
                    className={`-mb-[9px] pb-2 ${
                      selectedLang === 'en'
                        ? 'border-b-2 border-crimson font-medium text-white'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLang('hi')}
                    className={`-mb-[9px] pb-2 ${
                      selectedLang === 'hi'
                        ? 'border-b-2 border-crimson font-medium text-white'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    Hindi
                  </button>
                </div>
                <p className="text-sm font-light leading-relaxed text-white/90">
                  {copy.translations[selectedLang]}
                </p>
              </div>
            )}

            <p className="border-l-2 border-emeraldLux pl-3 text-xs font-light text-white/75">
              {emailNote}
            </p>

            {/* Small red Retry/Sorry button */}
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowSarathReply(true)}
                className="bg-crimson px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                style={{ borderRadius: '2px' }}
              >
                {copy.apologyButton}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm font-medium text-white">{copy.sarathReplyHeading}</p>
            <blockquote className="border-l-2 border-emeraldLux pl-4 font-display text-lg font-normal italic leading-relaxed text-white">
              “{copy.sarathReply}”
            </blockquote>
            <button
              type="button"
              disabled={busy}
              onClick={onApologizeRestart}
              className="btn-secondary w-full py-3 text-sm"
            >
              {copy.continueButton}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
