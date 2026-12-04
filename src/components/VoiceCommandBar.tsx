'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, X } from 'lucide-react';

interface QueuedTaskPreview {
  id: string;
  status: string;
  title: string;
  category: string;
  agentCode: string;
  steps: Array<{ title: string }>;
}

const EXAMPLE_COMMANDS = [
  'Check my Elpis Property project and fix the issue with the payment page.',
  'Prepare my LinkedIn posts for the next seven days.',
  'Join my mentoring session as my AI assistant and teach the approved JavaScript lesson if I am unavailable.',
  'Attend the project meeting, introduce yourself as my AI representative, and prepare a report.',
  'Give me a summary of what you completed today.',
];

export function VoiceCommandBar({
  onTaskQueued,
  targetAgent,
  onClearTargetAgent,
  externalCommandSeed,
}: {
  onTaskQueued?: () => void;
  targetAgent?: { code: string; name: string } | null;
  onClearTargetAgent?: () => void;
  externalCommandSeed?: { text: string; nonce: number } | null;
}) {
  const [commandText, setCommandText] = useState('');
  const [listening, setListening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedTask, setQueuedTask] = useState<QueuedTaskPreview | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (externalCommandSeed?.text) {
      setCommandText(externalCommandSeed.text);
      inputRef.current?.focus();
    }
  }, [externalCommandSeed]);

  useEffect(() => {
    if (targetAgent) {
      inputRef.current?.focus();
    }
  }, [targetAgent]);

  function startVoiceInput() {
    if (typeof window === 'undefined') return;
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setError('Voice recognition is unavailable in this browser. Type your command below.');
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

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setCommandText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture audio. Please type your command.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  }

  async function submitCommand(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = commandText.trim();
    if (trimmed.length < 3) return;
    setSubmitting(true);
    setError(null);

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
      } else {
        setQueuedTask(data.task);
        setCommandText('');
        onTaskQueued?.();
      }
    } catch {
      setError('Network error while dispatching command.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="cc-bezel"
      aria-label="Executive Voice and Text Command Core"
      style={{ boxShadow: 'var(--glow-violet)' }}
    >
      <div className="cc-bezel-inner">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={startVoiceInput}
              aria-label={listening ? 'Voice listening active' : 'Tap to speak voice command'}
              style={{
                width: 46,
                height: 46,
                borderRadius: 999,
                border: '1.5px solid rgba(196, 181, 253, 0.5)',
                background: listening
                  ? 'linear-gradient(135deg, #ef4444, #a855f7)'
                  : 'linear-gradient(135deg, #2563eb, #6366f1 55%, #a855f7)',
                boxShadow: listening
                  ? '0 0 28px rgba(239, 68, 68, 0.55)'
                  : '0 0 26px rgba(99, 102, 241, 0.55)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
                color: '#fff',
                flexShrink: 0,
              }}
            >
              {listening ? <MicOff size={18} strokeWidth={1.6} /> : <Mic size={18} strokeWidth={1.6} />}
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={14} strokeWidth={1.5} color="#38BDF8" />
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                  {listening ? 'Listening... Speak Now' : 'Voice & Text Command Core'}
                </h2>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Tap the orbital mic or type to dispatch across the six agents
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {targetAgent && (
              <span className="cc-pill cc-pill-violet">
                Target: {targetAgent.code}
                {onClearTargetAgent && (
                  <button
                    type="button"
                    onClick={onClearTargetAgent}
                    aria-label="Clear targeted agent"
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      display: 'inline-flex',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </span>
            )}
            <span className="cc-pill cc-pill-accent" style={{ fontSize: 11 }}>
              Durable Queue
            </span>
          </div>
        </div>

        <form onSubmit={submitCommand} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
            <input
              ref={inputRef}
              type="text"
              className="cc-input"
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              placeholder={
                targetAgent
                  ? `Command ${targetAgent.name}...`
                  : 'Command Work, Brand, Meetings, Academy, Assistant, or Reports...'
              }
              aria-label="Command input"
            />
            <button
              type="submit"
              className="cc-btn cc-btn-primary"
              disabled={submitting || commandText.trim().length < 3}
            >
              <Send size={14} strokeWidth={1.6} />
              <span>{submitting ? 'Queuing' : 'Dispatch'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {EXAMPLE_COMMANDS.slice(0, 3).map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setCommandText(sample)}
                style={{
                  background: 'rgba(13, 24, 50, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 999,
                  padding: '5px 11px',
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                {sample.length > 56 ? `${sample.slice(0, 53)}...` : sample}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div
            role="alert"
            style={{
              marginTop: 10,
              padding: '9px 12px',
              borderRadius: 12,
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {queuedTask && (
          <div
            className="cc-card-elevated"
            style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Dispatched to <span className="mono">{queuedTask.agentCode}</span>
              </span>
              <span className="cc-pill cc-pill-ok mono">{queuedTask.status}</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Plan: {queuedTask.steps.map((s) => s.title).join(' → ')}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
