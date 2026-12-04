'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react';

interface QueuedTaskPreview {
  id: string;
  status: string;
  title: string;
  category: string;
  agentCode: string;
  requiresApproval?: boolean;
  steps: Array<{ title: string }>;
}

const EXAMPLE_COMMANDS = [
  'Check my Elpis Property project and fix the payment page issue.',
  'Prepare my LinkedIn posts for the next seven days.',
  'Give me a summary of what you completed today.',
];

const AGENT_LABELS: Record<string, string> = {
  'work-agent': 'Work & Engineering',
  'brand-agent': 'Brand & Publishing',
  'meeting-agent': 'Meetings & Representation',
  'academy-agent': 'Academy & Mentorship',
  'assistant-agent': 'Personal Assistant',
  'intelligence-agent': 'Intelligence & Reporting',
};

type PresenceState = 'idle' | 'listening' | 'thinking' | 'speaking';

function buildReply(task: QueuedTaskPreview): string {
  const department = AGENT_LABELS[task.agentCode] ?? 'the command centre';
  const firstStep = task.steps[0]?.title?.toLowerCase() ?? 'plan the work';
  if (task.requiresApproval) {
    return `I have planned this with ${department}. I will ${firstStep}, then pause at the approval gate before anything high-risk executes.`;
  }
  return `I have routed this to ${department}. I will ${firstStep} and keep the full execution trail in your operations ledger.`;
}

export function VoiceCommandBar({
  onTaskQueued,
  targetAgent,
  onClearTargetAgent,
  externalCommandSeed,
  welcomeMessage,
}: {
  onTaskQueued?: () => void;
  targetAgent?: { code: string; name: string } | null;
  onClearTargetAgent?: () => void;
  externalCommandSeed?: { text: string; nonce: number } | null;
  welcomeMessage?: string;
}) {
  const [commandText, setCommandText] = useState('');
  const [listening, setListening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedTask, setQueuedTask] = useState<QueuedTaskPreview | null>(null);
  const [presence, setPresence] = useState<PresenceState>('idle');
  const [userMessage, setUserMessage] = useState<string | null>(null);
  const [assistantMessage, setAssistantMessage] = useState<string | null>(
    welcomeMessage ?? 'I am ready. Speak or type a command and I will route it across the departments.',
  );
  const [audioEnabled, setAudioEnabled] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (externalCommandSeed?.text) {
      setCommandText(externalCommandSeed.text);
      inputRef.current?.focus();
    }
  }, [externalCommandSeed]);

  useEffect(() => {
    if (targetAgent) inputRef.current?.focus();
  }, [targetAgent]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function speak(text: string) {
    if (!audioEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setPresence('idle');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-NG';
    utterance.rate = 1;
    utterance.pitch = 0.95;
    utterance.onstart = () => setPresence('speaking');
    utterance.onend = () => setPresence('idle');
    utterance.onerror = () => setPresence('idle');
    window.speechSynthesis.speak(utterance);
  }

  function startVoiceInput() {
    if (typeof window === 'undefined') return;
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setError('Voice recognition is unavailable in this browser. Type the command instead.');
      return;
    }

    setError(null);
    const recognition = new SpeechRecognitionCtor() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    recognition.lang = 'en-NG';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    setPresence('listening');

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setUserMessage(transcript);
        setCommandText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setPresence('idle');
      setError('Could not capture audio. Type the command instead.');
    };
    recognition.onend = () => {
      setListening(false);
      setPresence((current) => (current === 'listening' ? 'idle' : current));
    };
    recognition.start();
  }

  async function submitCommand(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = commandText.trim();
    if (trimmed.length < 3) return;
    setSubmitting(true);
    setError(null);
    setUserMessage(trimmed);
    setAssistantMessage(null);
    setPresence('thinking');

    try {
      const res = await fetch('/api/commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commandText: trimmed,
          targetAgentCode: targetAgent?.code,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to queue command.');
        setPresence('idle');
      } else {
        const task = data.task as QueuedTaskPreview;
        const reply = buildReply(task);
        setQueuedTask(task);
        setAssistantMessage(reply);
        setCommandText('');
        onTaskQueued?.();
        speak(reply);
      }
    } catch {
      setError('Network error while dispatching command.');
      setPresence('idle');
    } finally {
      setSubmitting(false);
    }
  }

  const stateLabel =
    presence === 'listening'
      ? 'Listening'
      : presence === 'thinking'
        ? 'Planning'
        : presence === 'speaking'
          ? 'Replying'
          : 'Ready';

  return (
    <section className="cc-command-dock cc-rise" aria-label="Command dispatch and AI presence">
      <div className="cc-presence-grid">
        <aside className="cc-face-panel" aria-label="AI presence">
          <div className="cc-face-frame" data-state={presence}>
            <svg viewBox="0 0 180 220" className="cc-face-svg" data-state={presence} aria-hidden="true">
              <defs>
                <radialGradient id="faceGlow" cx="50%" cy="44%" r="58%">
                  <stop offset="0%" stopColor="#c8a96c" stopOpacity="0.22" />
                  <stop offset="60%" stopColor="#8fa99a" stopOpacity="0.07" />
                  <stop offset="100%" stopColor="#08090a" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="faceLine" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#e3ce9f" />
                  <stop offset="55%" stopColor="#c8a96c" />
                  <stop offset="100%" stopColor="#8fa99a" />
                </linearGradient>
              </defs>

              <circle cx="90" cy="92" r="78" fill="url(#faceGlow)" />
              <circle className="cc-face-halo" cx="90" cy="92" r="68" />
              <circle className="cc-face-halo cc-face-halo-inner" cx="90" cy="92" r="57" />

              <path
                d="M20 220 C30 178 58 158 90 158 C122 158 150 178 160 220"
                fill="none"
                stroke="url(#faceLine)"
                strokeOpacity="0.38"
                strokeWidth="1.2"
              />
              <path
                d="M90 34 C121 34 141 56 141 92 C141 130 119 157 90 157 C61 157 39 130 39 92 C39 56 59 34 90 34 Z"
                fill="#0b0d0f"
                stroke="url(#faceLine)"
                strokeWidth="1.4"
              />
              <path
                d="M90 34 C110 34 126 45 134 63 C124 54 108 48 90 48 C72 48 56 54 46 63 C54 45 70 34 90 34 Z"
                fill="#c8a96c"
                fillOpacity="0.1"
              />
              <path
                d="M90 45 L93.5 52 L90 59 L86.5 52 Z"
                fill="none"
                stroke="#c8a96c"
                strokeOpacity="0.65"
                strokeWidth="0.9"
              />

              <path className="cc-face-eye" d="M62 88 Q71 83 80 88" />
              <path className="cc-face-eye" d="M100 88 Q109 83 118 88" />
              <circle cx="71" cy="92" r="1.6" fill="#e3ce9f" />
              <circle cx="109" cy="92" r="1.6" fill="#e3ce9f" />

              <g className="cc-face-mouth">
                <rect x="78" y="119" width="2.2" height="11" rx="1.1" />
                <rect x="84" y="116" width="2.2" height="17" rx="1.1" />
                <rect x="88.9" y="118" width="2.2" height="13" rx="1.1" />
                <rect x="93.8" y="115" width="2.2" height="19" rx="1.1" />
                <rect x="99.8" y="120" width="2.2" height="9" rx="1.1" />
              </g>

              <path
                d="M52 100 C48 96 48 88 52 84"
                fill="none"
                stroke="#8fa99a"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              <path
                d="M128 100 C132 96 132 88 128 84"
                fill="none"
                stroke="#8fa99a"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              <line className="cc-face-scan" x1="46" y1="60" x2="134" y2="60" />
            </svg>
          </div>

          <div className="cc-face-meta">
            <div className="cc-face-name">ARIA</div>
            <div className="cc-face-state" data-state={presence}>
              <span className="cc-live-dot" />
              {stateLabel}
            </div>
          </div>

          <button
            type="button"
            className="cc-presence-mic"
            data-listening={listening}
            onClick={startVoiceInput}
            aria-label={listening ? 'Listening' : 'Speak to ARIA'}
          >
            {listening ? <MicOff size={18} strokeWidth={1.5} /> : <Mic size={18} strokeWidth={1.5} />}
            <span>{listening ? 'Listening' : 'Speak'}</span>
          </button>

          <button
            type="button"
            className="cc-presence-audio"
            onClick={() => {
              if (audioEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
              setAudioEnabled((value) => !value);
            }}
            aria-label={audioEnabled ? 'Mute spoken replies' : 'Unmute spoken replies'}
          >
            {audioEnabled ? <Volume2 size={12} strokeWidth={1.5} /> : <VolumeX size={12} strokeWidth={1.5} />}
            {audioEnabled ? 'Voice replies on' : 'Voice replies off'}
          </button>
        </aside>

        <div className="cc-presence-body">
          <div className="cc-command-top">
            <div>
              <p className="cc-panel-eyebrow">Command presence</p>
              <h2 className="cc-command-title">Speak or type. ARIA will route the work.</h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {targetAgent && (
                <span className="cc-command-target">
                  Routed to {targetAgent.code}
                  {onClearTargetAgent && (
                    <button type="button" onClick={onClearTargetAgent} aria-label="Clear targeted agent">
                      <X size={12} />
                    </button>
                  )}
                </span>
              )}
              <span className="cc-command-hint">Durable queue · approval-gated</span>
            </div>
          </div>

          {(userMessage || assistantMessage) && (
            <div className="cc-dialog">
              {userMessage && (
                <div className="cc-dialog-line cc-dialog-user">
                  <span>You</span>
                  <p>{userMessage}</p>
                </div>
              )}
              {assistantMessage && (
                <div className="cc-dialog-line cc-dialog-assistant">
                  <span>ARIA</span>
                  <p>{assistantMessage}</p>
                </div>
              )}
            </div>
          )}

          <form onSubmit={submitCommand}>
            <div className="cc-command-row">
              <input
                ref={inputRef}
                type="text"
                className="cc-input"
                value={commandText}
                onChange={(e) => setCommandText(e.target.value)}
                placeholder={
                  targetAgent
                    ? `Command ${targetAgent.name}...`
                    : 'What should the six departments handle next?'
                }
                aria-label="Command input"
              />
              <button
                type="submit"
                className="cc-btn cc-btn-primary"
                disabled={submitting || commandText.trim().length < 3}
              >
                <span>{submitting ? 'Dispatching' : 'Dispatch'}</span>
                <span className="cc-send-icon">
                  <Send size={14} strokeWidth={1.6} />
                </span>
              </button>
            </div>

            <div className="cc-command-examples">
              {EXAMPLE_COMMANDS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="cc-command-example"
                  onClick={() => setCommandText(sample)}
                >
                  {sample.length > 62 ? `${sample.slice(0, 59)}…` : sample}
                </button>
              ))}
            </div>
          </form>

          {error && (
            <div role="alert" className="cc-inline-alert">
              {error}
            </div>
          )}

          {queuedTask && (
            <div className="cc-command-result">
              <b>Queued with {queuedTask.agentCode}</b> · {queuedTask.status} · Plan:{' '}
              {queuedTask.steps.map((step) => step.title).join(' → ')}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
