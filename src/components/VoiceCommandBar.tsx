'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Mic, MicOff, Volume2, VolumeX, X } from 'lucide-react';

interface QueuedTaskPreview {
  id: string;
  status: string;
  title: string;
  category: string;
  agentCode: string;
  requiresApproval?: boolean;
  steps: Array<{ title: string }>;
}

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
    <section className="md-command" aria-label="Command dispatch and AI presence">
      <form onSubmit={submitCommand} className="md-command-form">
        <div className="md-command-field" data-state={presence}>
          <span className="md-command-presence">
            <span className="md-command-orb" data-state={presence} aria-hidden="true" />
            <span className="md-command-presence-label">
              <b>ARIA</b>
              <i>{stateLabel}</i>
            </span>
          </span>

          <input
            ref={inputRef}
            type="text"
            className="md-command-input"
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            placeholder={
              targetAgent
                ? `Command ${targetAgent.name}…`
                : 'What should the six departments handle next?'
            }
            aria-label="Command input"
          />

          <button
            type="button"
            className="md-command-icon"
            data-listening={listening}
            onClick={startVoiceInput}
            aria-label={listening ? 'Listening' : 'Speak to ARIA'}
          >
            {listening ? <MicOff size={16} strokeWidth={1.5} /> : <Mic size={16} strokeWidth={1.5} />}
          </button>

          <button
            type="submit"
            className="md-command-send"
            disabled={submitting || commandText.trim().length < 3}
          >
            <span>{submitting ? 'Dispatching' : 'Dispatch'}</span>
            <ArrowUpRight size={15} strokeWidth={1.7} />
          </button>
        </div>
      </form>

      <div className="md-command-meta">
        <span className="md-command-hint">Durable queue · approval-gated</span>
        <button
          type="button"
          className="md-command-audio"
          onClick={() => {
            if (audioEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
            setAudioEnabled((value) => !value);
          }}
          aria-label={audioEnabled ? 'Mute spoken replies' : 'Unmute spoken replies'}
        >
          {audioEnabled ? <Volume2 size={12} strokeWidth={1.5} /> : <VolumeX size={12} strokeWidth={1.5} />}
          {audioEnabled ? 'Voice on' : 'Voice off'}
        </button>
      </div>

      {targetAgent && (
        <div className="md-command-target">
          Routing to <b>{targetAgent.name}</b>
          {onClearTargetAgent && (
            <button type="button" onClick={onClearTargetAgent} aria-label="Clear targeted agent">
              <X size={11} />
            </button>
          )}
        </div>
      )}

      {assistantMessage && userMessage && (
        <p className="md-command-reply">
          <span>ARIA</span>
          <em>{assistantMessage}</em>
        </p>
      )}

      {error && (
        <div role="alert" className="md-inline-alert">
          {error}
        </div>
      )}

      {queuedTask && (
        <div className="md-command-result">
          <b>Queued with {queuedTask.agentCode}</b> · {queuedTask.status} · Plan:{' '}
          {queuedTask.steps.map((step) => step.title).join(' → ')}
        </div>
      )}
    </section>
  );
}
