import React, { useState } from 'react';
import {
  ExternalLink,
  Gift,
  Lock,
  MessageCircleQuestion,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { apiCall } from '../api/client';
import SpinWheel from '../components/SpinWheel';

const GIFT_STAGES = [
  { id: 'STALKING', label: 'Stalking wishlist 👀' },
  { id: 'SECURED', label: 'Bag secured 🛍️' },
  { id: 'WRAPPED', label: 'Wrapped with questionable tape 🎁' },
  { id: 'DROPPED', label: 'Dropped at Eshwara Nilayam 🎄' },
];

export default function MissionHQ({ state, onStateUpdate, onToast, onTrackEvent }) {
  const { config, me, lobby, target, incomingSanta } = state;
  const [subTab, setSubTab] = useState('target'); // 'target' | 'santa'
  const [question, setQuestion] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [busy, setBusy] = useState(false);

  const isLive = config.phase === 'SPIN_LIVE';
  const isEnded = config.phase === 'ENDED';
  const canSpinNow = isLive && config.spinTimeUnlocked && !me.hasSpun;

  async function handleRequestSpin() {
    try {
      const data = await apiCall('wheel.spin', {});
      return data;
    } catch (err) {
      onToast({ type: 'error', message: err.message });
      throw err;
    }
  }

  function handleSpinComplete(result) {
    if (result?.state) {
      onStateUpdate(result.state);
    }
    onTrackEvent?.('wheel_spun');
    onToast({
      type: 'success',
      message: `Target locked: ${result?.target?.name || 'Your Elf'}! Keep it classified 🤫`,
    });
  }

  async function handleGiftStage(stageId) {
    if (!isLive) {
      return;
    }
    setBusy(true);
    try {
      const nextState = await apiCall('gift.updateStatus', { status: stageId });
      onStateUpdate(nextState);
      onToast({ type: 'success', message: 'Gift tracker updated for your recipient!' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSendPing(e) {
    e.preventDefault();
    if (!question.trim()) {
      return;
    }
    setBusy(true);
    try {
      const nextState = await apiCall('ping.send', { q: question.trim() });
      onStateUpdate(nextState);
      setQuestion('');
      onTrackEvent?.('elf_ping_sent');
      onToast({ type: 'success', message: 'Anonymous Elf Ping sent!' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleReplyPing(pingId) {
    const answer = (replyDrafts[pingId] || '').trim();
    if (!answer) {
      return;
    }
    setBusy(true);
    try {
      const nextState = await apiCall('ping.reply', { pingId, a: answer });
      onStateUpdate(nextState);
      setReplyDrafts((prev) => ({ ...prev, [pingId]: '' }));
      onToast({ type: 'success', message: 'Reply delivered to your secret Santa!' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Pre-Dec 22 vault state
  if (!me.hasSpun && !canSpinNow) {
    return (
      <div className="glass rounded-[28px] p-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gold/15 text-gold shadow-glowGold">
          <Lock className="h-8 w-8" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
          Mission Vault Sealed
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-white/65">
          {config.phase === 'ENDED'
            ? 'This year’s Secret Santa event has wrapped up. Drop your Vibe Check!'
            : 'The host is locking the roster and computing a zero-conflict derangement. Check back when the wheel goes live on Dec 22 (00:00 IST)!'}
        </p>
      </div>
    );
  }

  // Spin Wheel state
  if (!me.hasSpun && canSpinNow) {
    return (
      <div className="glass rounded-[28px] p-5">
        <div className="mb-4 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-candy/20 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-candy">
            <Sparkles className="h-3.5 w-3.5" />
            Wheel Unlocked
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-white">
            Reveal Your Target
          </h1>
          <p className="mt-1 text-xs text-white/60">
            Your match is pre-locked server-side — no repeats, no self-draws.
          </p>
        </div>

        <SpinWheel
          participants={lobby}
          onRequestSpin={handleRequestSpin}
          onComplete={handleSpinComplete}
          disabled={false}
        />
      </div>
    );
  }

  const currentStageIdx = Math.max(
    0,
    GIFT_STAGES.findIndex((s) => s.id === (target?.giftStatus || me.giftStatus))
  );
  const incomingStageIdx = Math.max(
    0,
    GIFT_STAGES.findIndex((s) => s.id === incomingSanta?.giftStatus)
  );

  return (
    <div className="space-y-4">
      {/* Split switcher */}
      <div className="glass grid grid-cols-2 gap-1 rounded-2xl p-1">
        <button
          type="button"
          onClick={() => setSubTab('target')}
          className={`rounded-xl py-2.5 text-sm font-bold transition ${
            subTab === 'target' ? 'bg-white/15 text-white' : 'text-white/55'
          }`}
        >
          🎯 My Target
        </button>
        <button
          type="button"
          onClick={() => setSubTab('santa')}
          className={`relative rounded-xl py-2.5 text-sm font-bold transition ${
            subTab === 'santa' ? 'bg-white/15 text-white' : 'text-white/55'
          }`}
        >
          🎅 My Santa
          {incomingSanta?.unansweredCount > 0 && (
            <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-candy px-1.5 font-mono text-[10px] font-bold text-white">
              {incomingSanta.unansweredCount}
            </span>
          )}
        </button>
      </div>

      {subTab === 'target' && target && (
        <>
          <div className="glass rounded-[28px] p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-candy/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-candy">
                <UserCheck className="h-3.5 w-3.5" />
                Classified Mission
              </span>
              <span className="font-mono text-xs text-white/45">ELF #{target.elfNumber}</span>
            </div>

            <h2 className="mt-3 font-display text-3xl font-extrabold text-white">
              {target.name}
            </h2>
            {target.vibeTag && (
              <p className="mt-0.5 text-sm font-medium text-emerald-neon">"{target.vibeTag}"</p>
            )}

            <div className="mt-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-white/50">
                Their Wishlist (₹{config.maxBudget} cap)
              </div>
              {target.wishlist.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-black/25 p-3 text-sm text-white/55">
                  No wishlist items yet — hit them with an anonymous Elf Ping below!
                </div>
              ) : (
                target.wishlist.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Gift className="h-4 w-4 shrink-0 text-gold" />
                      <span className="text-sm text-white">{w.item}</span>
                    </div>
                    {w.link && (
                      <a
                        href={w.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 rounded-lg bg-white/10 p-1.5 text-gold hover:bg-white/15"
                        aria-label="Open wishlist link"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>

            {target.ick && (
              <div className="mt-3 rounded-2xl border border-candy/30 bg-candy/10 px-3.5 py-2.5 text-xs text-white/90">
                <span className="font-bold text-candy">Hard No / Ick:</span> {target.ick}
              </div>
            )}
          </div>

          {/* Swiggy-style gift tracker (Santa updates) */}
          <div className="glass rounded-[28px] p-5">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-white/55">
              Gift Tracker (Anonymous to {target.name})
            </div>
            <div className="mt-3 space-y-2">
              {GIFT_STAGES.map((stage, idx) => {
                const done = idx <= currentStageIdx;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    disabled={busy || isEnded}
                    onClick={() => handleGiftStage(stage.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                      done
                        ? 'border-emerald-neon/45 bg-emerald-neon/15 text-white'
                        : 'border-white/10 bg-black/25 text-white/55 hover:bg-white/5'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        done ? 'bg-emerald-neon text-velvet' : 'bg-white/10 text-white/50'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="flex-1">{stage.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Anonymous Elf Pings (outgoing) */}
          <div className="glass rounded-[28px] p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/55">
                <MessageCircleQuestion className="h-4 w-4 text-gold" />
                Anonymous Elf Pings
              </div>
              <span className="font-mono text-xs text-gold">
                {target.pingsRemaining} left
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {target.pings.map((p) => (
                <div key={p.id} className="rounded-2xl border border-white/10 bg-black/30 p-3 text-sm">
                  <p className="font-medium text-white">Q: {p.q}</p>
                  <p className={`mt-1.5 text-xs ${p.a ? 'text-emerald-neon' : 'text-white/40'}`}>
                    {p.a ? `A: ${p.a}` : 'Waiting for reply…'}
                  </p>
                </div>
              ))}
            </div>

            {isLive && target.pingsRemaining > 0 && (
              <form onSubmit={handleSendPing} className="mt-3 flex gap-2">
                <input
                  type="text"
                  maxLength={280}
                  placeholder="Ask anonymously (e.g. T-shirt size?)"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  className="input-velvet flex-1 py-2.5"
                />
                <button
                  type="submit"
                  disabled={busy || !question.trim()}
                  className="btn-candy shrink-0 px-4 py-2.5"
                  aria-label="Send anonymous question"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </>
      )}

      {subTab === 'santa' && (
        <>
          <div className="glass rounded-[28px] p-5">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-gold">
              Live Delivery Status
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
              Your Secret Santa Is Cooking
            </h2>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-candy via-gold to-emerald-neon transition-all duration-500"
                style={{ width: `${((incomingStageIdx + 1) / GIFT_STAGES.length) * 100}%` }}
              />
            </div>
            <div className="mt-4 space-y-2">
              {GIFT_STAGES.map((stage, idx) => {
                const active = incomingSanta?.assigned && idx <= incomingStageIdx;
                return (
                  <div
                    key={stage.id}
                    className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-sm ${
                      active
                        ? 'border-gold/35 bg-gold/10 text-white'
                        : 'border-white/8 bg-black/25 text-white/40'
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        active ? 'bg-gold' : 'bg-white/20'
                      }`}
                    />
                    <span>{stage.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="glass rounded-[28px] p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/55">
              <MessageCircleQuestion className="h-4 w-4 text-candy" />
              Questions From Your Santa
            </div>

            {!incomingSanta?.pings?.length ? (
              <p className="mt-3 text-sm text-white/50">
                No pings yet — your Santa probably already nailed the brief.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {incomingSanta.pings.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                    <p className="text-sm font-medium text-white">“{p.q}”</p>
                    {p.a ? (
                      <p className="mt-2 rounded-xl bg-emerald-neon/10 px-3 py-2 text-xs text-emerald-neon">
                        You replied: {p.a}
                      </p>
                    ) : isLive ? (
                      <div className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          maxLength={280}
                          placeholder="Type your reply…"
                          value={replyDrafts[p.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="input-velvet flex-1 py-2"
                        />
                        <button
                          type="button"
                          disabled={busy || !(replyDrafts[p.id] || '').trim()}
                          onClick={() => handleReplyPing(p.id)}
                          className="btn-emerald shrink-0 px-4 py-2 text-sm"
                        >
                          Reply
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
