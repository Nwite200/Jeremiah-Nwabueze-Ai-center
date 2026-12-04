'use client';

import { useState } from 'react';
import { Mic, MicOff, Send, Sparkles } from 'lucide-react';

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

export function VoiceCommandBar({ onTaskQueued }: { onTaskQueued?: () => void }) {
  const [commandText, setCommandText] = useState('');
  const [listening, setListening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedTask, setQueuedTask] = useState<QueuedTaskPreview | null>(null);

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
        body: JSON.stringify({ commandText: trimmed }),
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
      className="cc-card"
      aria-label="Executive Voice and Text Command Bar"
      style={{
        borderColor: 'color-mix(in srgb, var(--accent) 42%, var(--border-subtle))',
        background:
          'linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--bg-surface)), var(--bg-surface) 60%)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={17} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
            Issue Executive Command
          </h2>
        </div>
        <span className="cc-pill cc-pill-accent" style={{ fontSize: 11 }}>
          Durable Cloud Queue
        </span>
      </div>

      <form onSubmit={submitCommand} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
          <input
            type="text"
            className="cc-input"
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            placeholder="Command any department (Work, Brand, Meetings, Academy, Assistant, Reports)..."
            aria-label="Command input"
          />
          <button
            type="button"
            className="cc-btn"
            onClick={startVoiceInput}
            aria-label={listening ? 'Voice listening active' : 'Start voice dictation'}
            title="Voice Command"
          >
            {listening ? <MicOff size={17} color="var(--danger)" /> : <Mic size={17} />}
          </button>
          <button
            type="submit"
            className="cc-btn cc-btn-primary"
            disabled={submitting || commandText.trim().length < 3}
          >
            <Send size={15} />
            <span>{submitting ? 'Queuing' : 'Execute'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EXAMPLE_COMMANDS.slice(0, 3).map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setCommandText(sample)}
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 999,
                padding: '4px 10px',
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {sample.length > 58 ? `${sample.slice(0, 55)}...` : sample}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          style={{
            marginTop: 10,
            padding: '8px 12px',
            borderRadius: 8,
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
              Queued for <span className="mono">{queuedTask.agentCode}</span>
            </span>
            <span className="cc-pill cc-pill-ok mono">{queuedTask.status}</span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Plan: {queuedTask.steps.map((s) => s.title).join(' -> ')}
          </div>
        </div>
      )}
    </section>
  );
}
