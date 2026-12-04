'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, X } from 'lucide-react';

interface QueuedTaskPreview {
  id: string;
  status: string;
  title: string;
  category: string;
  agentCode: string;
  steps: Array<{ title: string }>;
}

const EXAMPLE_COMMANDS = [
  'Check my Elpis Property project and fix the payment page issue.',
  'Prepare my LinkedIn posts for the next seven days.',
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
    if (targetAgent) inputRef.current?.focus();
  }, [targetAgent]);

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

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setCommandText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture audio. Type the command instead.');
    };
    recognition.onend = () => setListening(false);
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
    <section className="cc-command-dock cc-rise" aria-label="Command dispatch">
      <div className="cc-command-top">
        <div>
          <p className="cc-panel-eyebrow">Dispatch</p>
          <h2 className="cc-command-title">Tell the command centre what matters now.</h2>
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

      <form onSubmit={submitCommand}>
        <div className="cc-command-row">
          <button
            type="button"
            className="cc-mic"
            data-listening={listening}
            onClick={startVoiceInput}
            aria-label={listening ? 'Listening' : 'Speak a command'}
          >
            {listening ? <MicOff size={18} strokeWidth={1.5} /> : <Mic size={18} strokeWidth={1.5} />}
          </button>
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
    </section>
  );
}
