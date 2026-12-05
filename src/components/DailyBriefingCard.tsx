'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, ListChecks, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { DailyBriefing } from '@/lib/agent/briefing';

function clock(value: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(value));
  } catch {
    return '';
  }
}

export function DailyBriefingCard({ briefing }: { briefing: DailyBriefing }) {
  const [speaking, setSpeaking] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const textRef = useRef(briefing.text);
  textRef.current = briefing.text;

  const speak = useCallback((force = false) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!force && window.localStorage.getItem('aria-voice-out') === 'off') return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textRef.current);
    utterance.lang = 'en-NG';
    utterance.rate = 1;
    utterance.pitch = 0.98;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }, []);

  const stop = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  // Welcome by voice once per day, after a normal gesture (scroll or a tap on the
  // briefing itself). Never hijack the composer or the microphone.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.localStorage.getItem('aria-voice-out') === 'off') return;
    const key = `aria-briefed:${briefing.dateLabel}`;
    if (window.sessionStorage.getItem(key)) return;

    let fired = false;
    const fire = () => {
      if (fired) return;
      fired = true;
      window.sessionStorage.setItem(key, '1');
      speak();
      cleanup();
    };
    const onScroll = () => {
      if (window.scrollY > 24) fire();
    };
    const card = cardRef.current;
    const onCardPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('button, a, select, input, textarea')) return;
      fire();
    };
    const cleanup = () => {
      window.removeEventListener('scroll', onScroll);
      card?.removeEventListener('pointerdown', onCardPointerDown);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    card?.addEventListener('pointerdown', onCardPointerDown);
    return cleanup;
  }, [briefing.dateLabel, speak]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return (
    <section className="briefing" ref={cardRef} aria-label="Daily briefing from ARIA">
      <div className="briefing-top">
        <div className="briefing-copy">
          <p className="md-eyebrow">
            <span className="md-live-dot" />
            ARIA · Executive agent
            <span className="md-eyebrow-sep">/</span>
            Daily briefing
            <span className="md-eyebrow-sep">/</span>
            {briefing.dateLabel}
          </p>
          <h2>
            Welcome, <span>{briefing.fullName}</span>.
          </h2>
          <p className="briefing-intro">
            I am <b>ARIA</b>, your executive agent. I think with you, plan across six departments,
            execute through the durable worker, guard your approval gate, and speak with you. Talk
            or type — I always answer.
          </p>
        </div>

        <button
          type="button"
          className="briefing-audio"
          onClick={speaking ? stop : () => speak(true)}
          aria-label={speaking ? 'Stop the spoken briefing' : 'Hear the daily briefing aloud'}
        >
          {speaking ? <VolumeX size={15} strokeWidth={1.5} /> : <Volume2 size={15} strokeWidth={1.5} />}
          <span>{speaking ? 'Stop briefing' : 'Hear briefing'}</span>
        </button>
      </div>

      <div className="briefing-grid">
        <div className="briefing-col">
          <p className="briefing-label">
            <CalendarDays size={12} strokeWidth={1.5} /> Today
          </p>
          {briefing.agendaToday.length === 0 ? (
            <p className="briefing-empty">Your schedule is clear today.</p>
          ) : (
            <ul className="briefing-list">
              {briefing.agendaToday.map((item) => (
                <li key={item.id} data-kind={item.kind}>
                  <span className="briefing-time mono">{item.time}</span>
                  <span>
                    <b>{item.title}</b>
                    <i>{item.sub}</i>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {briefing.comingUp.length > 0 && (
            <>
              <p className="briefing-label briefing-label-spaced">
                <Sparkles size={12} strokeWidth={1.5} /> Coming up
              </p>
              <ul className="briefing-list briefing-list-compact">
                {briefing.comingUp.slice(0, 3).map((item) => (
                  <li key={item.id} data-kind={item.kind}>
                    <span className="briefing-time mono">{item.dayLabel}</span>
                    <span>
                      <b>{item.title}</b>
                      <i>{item.time}</i>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="briefing-col">
          <p className="briefing-label">
            <ListChecks size={12} strokeWidth={1.5} /> Plans
          </p>

          {briefing.approvals.length > 0 && (
            <ul className="briefing-list briefing-gates">
              {briefing.approvals.slice(0, 3).map((item) => (
                <li key={item.id} data-kind="gate">
                  <span className="briefing-time mono">gate</span>
                  <span>
                    <b>{item.title}</b>
                    <i>{item.riskLevel} risk · awaiting you</i>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {briefing.plans.length === 0 && briefing.approvals.length === 0 ? (
            <p className="briefing-empty">
              No work is queued yet. Give me the first task and I will build the plan.
            </p>
          ) : (
            <ul className="briefing-list">
              {briefing.plans.slice(0, 4).map((item) => (
                <li key={item.id} data-kind="plan">
                  <span className="briefing-time mono">{item.status.replace(/_/g, ' ')}</span>
                  <span>
                    <b>{item.title}</b>
                    <i>{item.status === 'awaiting_approval' ? 'Held at the gate' : 'In the ledger'}</i>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="briefing-counts">
            <span>
              <b>{briefing.counts.completed}</b> completed
            </span>
            <span>
              <b>{briefing.counts.active}</b> active
            </span>
            <span data-tone={briefing.counts.running > 0 ? 'ok' : undefined}>
              <b>{briefing.counts.running}</b> running
            </span>
            <span data-tone={briefing.workerOnline ? 'ok' : 'warn'}>
              <i className="md-live-dot" />
              {briefing.workerOnline ? 'worker online' : 'worker standby'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
