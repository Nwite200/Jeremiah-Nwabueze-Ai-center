'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BrainCircuit,
  FolderGit2,
  Mic,
  MicOff,
  Route,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface AgentChatMessage {
  id: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  taskId: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

const SUGGESTIONS = [
  'What needs my approval?',
  'Investigate the login problem on Elpis Property',
  'Summarise what the departments completed today',
  'Plan next week’s LinkedIn posts',
];

const THINKING_STAGES = [
  'Reading the thread',
  'Recalling verified memory',
  'Choosing the department',
  'Building the plan',
  'Checking the approval gate',
  'Composing the reply',
];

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

function planSteps(meta: Record<string, unknown>): Array<{ title: string; requiresApproval?: boolean }> {
  const steps = meta.steps;
  if (!Array.isArray(steps)) return [];
  const out: Array<{ title: string; requiresApproval?: boolean }> = [];
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const record = step as { title?: unknown; requiresApproval?: unknown };
    const title = String(record.title ?? '');
    if (!title) continue;
    out.push({ title, requiresApproval: Boolean(record.requiresApproval) });
  }
  return out;
}

export function AgentConversation({
  initialMessages,
  ownerFirstName,
  ownerFullName,
  projects,
  providerLabel,
  workerOnline,
  approvalsPending,
  budgetLabel,
}: {
  initialMessages: AgentChatMessage[];
  ownerFirstName: string;
  ownerFullName: string;
  projects: Array<{ id: string; name: string; repo: string | null }>;
  providerLabel: string;
  workerOnline: boolean;
  approvalsPending: number;
  budgetLabel: string;
}) {
  const [messages, setMessages] = useState<AgentChatMessage[]>(initialMessages);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [stage, setStage] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(true);
  const [projectId, setProjectId] = useState('');
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem('aria-voice-out');
    if (stored === 'off') setVoiceOut(false);
  }, []);

  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, sending]);

  useEffect(() => {
    if (!sending) {
      setStage(0);
      return;
    }
    const id = window.setInterval(() => {
      setStage((current) => (current + 1) % THINKING_STAGES.length);
    }, 1500);
    return () => window.clearInterval(id);
  }, [sending]);

  function toggleVoice() {
    const next = !voiceOut;
    setVoiceOut(next);
    window.localStorage.setItem('aria-voice-out', next ? 'on' : 'off');
    if (!next && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function speak(text: string) {
    if (!voiceOut || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const clean = text
      .replace(/[•—]/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 640);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'en-NG';
    utterance.rate = 1;
    utterance.pitch = 0.98;
    window.speechSynthesis.speak(utterance);
  }

  async function sendMessage(raw?: string) {
    const text = (raw ?? input).trim();
    if (!text || sending) return;

    const optimistic: AgentChatMessage = {
      id: `local-user-${Date.now()}`,
      role: 'user',
      content: text,
      taskId: null,
      meta: {},
      createdAt: new Date().toISOString(),
    };

    setMessages((current) => [...current, optimistic]);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, projectId: projectId || undefined }),
      });
      const data = await res.json();

      if (!res.ok || !data.agentMessage) {
        throw new Error(data.error ?? 'The core did not answer.');
      }

      setMessages((current) => [
        ...current.filter((message) => message.id !== optimistic.id),
        data.userMessage ?? optimistic,
        data.agentMessage as AgentChatMessage,
      ]);
      speak((data.agentMessage as AgentChatMessage).content);
    } catch (err) {
      const content =
        err instanceof Error && err.message.includes('wait')
          ? err.message
          : 'I am still here, but I could not reach the core just now. Nothing was executed. Try again in a moment.';
      setMessages((current) => [
        ...current,
        {
          id: `local-agent-${Date.now()}`,
          role: 'agent',
          content,
          taskId: null,
          meta: { kind: 'error', degraded: true },
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }

  function startVoiceInput() {
    if (typeof window === 'undefined') return;
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!Ctor) {
      setMessages((current) => [
        ...current,
        {
          id: `local-voice-${Date.now()}`,
          role: 'agent',
          content:
            'Voice capture is not available in this browser. You can still type to me — Chrome or Android Chrome supports speech input.',
          taskId: null,
          meta: { kind: 'system' },
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    const recognition = new Ctor() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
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
        setInput(transcript);
        void sendMessage(transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  function handleComposerKey(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <div className="agent-grid">
      <section className="agent-chat" aria-label="Conversation with ARIA">
        <header className="agent-chat-head">
          <div className="agent-chat-id">
            <span className="agent-chat-avatar">
              <img src="/media/aria-avatar.jpg" alt="" width={48} height={48} />
              <i data-online={workerOnline} />
            </span>
            <span>
              <b>ARIA</b>
              <i>Executive agent · digital chief of staff</i>
            </span>
          </div>
          <div className="agent-chat-actions">
            <button
              type="button"
              className="agent-icon-btn"
              data-on={voiceOut}
              onClick={toggleVoice}
              aria-label={voiceOut ? 'Turn spoken replies off' : 'Turn spoken replies on'}
              title={voiceOut ? 'Spoken replies on' : 'Spoken replies off'}
            >
              {voiceOut ? <Volume2 size={15} strokeWidth={1.5} /> : <VolumeX size={15} strokeWidth={1.5} />}
            </button>
            <span className={`agent-presence ${workerOnline ? 'is-online' : ''}`}>
              <span className="md-live-dot" />
              {workerOnline ? 'Core online' : 'Core standby'}
            </span>
          </div>
        </header>

        <div className="agent-thread" ref={threadRef} aria-live="polite">
          {messages.length === 0 && (
            <div className="agent-empty">
              <span className="agent-empty-orb">
                <Sparkles size={18} strokeWidth={1.4} />
              </span>
              <p className="md-eyebrow">Always listening</p>
              <h2>What should we move first?</h2>
              <p>
                Ask me to investigate, plan, dispatch or report. I will think it through, route it
                to the right department, hold anything risky at your gate, and always answer you.
              </p>
            </div>
          )}

          {messages.map((message) => {
            const steps = planSteps(message.meta);
            const requiresApproval = Boolean(message.meta.requiresApproval);
            const isAgent = message.role !== 'user';
            return (
              <article
                key={message.id}
                className={`agent-msg ${isAgent ? 'agent-msg-agent' : 'agent-msg-user'}`}
              >
                {isAgent && (
                  <span className="agent-msg-avatar">
                    <img src="/media/aria-avatar.jpg" alt="" width={34} height={34} />
                  </span>
                )}
                <div className="agent-msg-body">
                  <div className="agent-msg-meta">
                    <b>{isAgent ? 'ARIA' : 'You'}</b>
                    <span>{clock(message.createdAt)}</span>
                    {typeof message.meta.provider === 'string' &&
                      message.meta.provider !== 'local_reply_composer' && (
                        <em>
                          {String(message.meta.provider) === 'local_deterministic_planner'
                            ? 'Local core'
                            : String(message.meta.provider).replace(/_/g, ' ')}
                        </em>
                      )}
                  </div>
                  <p className="agent-msg-text">{message.content}</p>

                  {steps.length > 0 && (
                    <ol className="agent-plan">
                      {steps.map((step, index) => (
                        <li key={`${message.id}-${index}`} data-gate={step.requiresApproval}>
                          <span>{String(index + 1).padStart(2, '0')}</span>
                          {step.title}
                        </li>
                      ))}
                    </ol>
                  )}

                  {requiresApproval && (
                    <span className="agent-gate">
                      <ShieldCheck size={12} strokeWidth={1.6} /> Held at the approval gate
                    </span>
                  )}
                  {message.meta.degraded === true && (
                    <span className="agent-gate agent-gate-error">Degraded reply · retry recommended</span>
                  )}
                </div>
              </article>
            );
          })}

          {sending && (
            <div className="agent-msg agent-msg-agent agent-thinking" role="status">
              <span className="agent-msg-avatar">
                <img src="/media/aria-avatar.jpg" alt="" width={34} height={34} />
              </span>
              <div className="agent-msg-body">
                <div className="agent-msg-meta">
                  <b>ARIA</b>
                  <span>thinking</span>
                </div>
                <div className="agent-thinking-line">
                  <span className="agent-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {THINKING_STAGES[stage]}…
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="agent-context">
          <label className="agent-context-label" htmlFor="agent-project">
            <FolderGit2 size={12} strokeWidth={1.5} />
            Project context
          </label>
          <select
            id="agent-project"
            className="agent-context-select"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
          >
            <option value="">Auto-detect from the request</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.repo ? ` · ${project.repo}` : ' · no repository'}
              </option>
            ))}
          </select>
          {projects.length === 0 && (
            <a className="agent-context-link" href="/projects">
              Link a project
            </a>
          )}
        </div>

        <div className="agent-suggestions" aria-label="Suggested requests">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="agent-suggestion"
              disabled={sending}
              onClick={() => void sendMessage(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>

        <form
          className="agent-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void sendMessage();
          }}
        >
          <button
            type="button"
            className="agent-mic"
            data-listening={listening}
            onClick={startVoiceInput}
            aria-label={listening ? 'Listening' : 'Speak to ARIA'}
          >
            {listening ? <MicOff size={17} strokeWidth={1.5} /> : <Mic size={17} strokeWidth={1.5} />}
          </button>
          <textarea
            ref={inputRef}
            className="agent-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleComposerKey}
            rows={1}
            placeholder={listening ? 'Listening…' : 'Tell ARIA what needs to move…'}
            aria-label="Message ARIA"
          />
          <button
            type="submit"
            className="agent-send"
            disabled={sending || input.trim().length === 0}
            aria-label="Send message"
          >
            <span>{sending ? 'Thinking' : 'Send'}</span>
            <ArrowUpRight size={15} strokeWidth={1.7} />
          </button>
        </form>

        <p className="agent-disclaimer">
          ARIA plans and queues work; risky actions stop at the approval gate. Nothing is deployed
          or published without you.
        </p>
      </section>

      <aside className="agent-rail" aria-label="Agent identity and status">
        <figure className="agent-portrait">
          <img
            src="/media/aria-portrait-4x5.jpg"
            alt="Jeremiah Nwabueze Nwite speaking at DevFest Onitsha 2026"
            width={800}
            height={1000}
          />
          <span className="agent-portrait-tag">Digital presence</span>
          <figcaption>
            <span>Represented by ARIA</span>
            <b>Jeremiah Nwabueze Nwite</b>
            <i>Owner · DevFest Onitsha 2026</i>
          </figcaption>
        </figure>

        <section className="agent-rail-card">
          <p className="md-eyebrow">Capabilities</p>
          <ul className="agent-capabilities">
            <li>
              <BrainCircuit size={15} strokeWidth={1.4} />
              <span>
                <b>Think</b>
                Reads context, reasons through trade-offs, explains before acting.
              </span>
            </li>
            <li>
              <Route size={15} strokeWidth={1.4} />
              <span>
                <b>Plan &amp; route</b>
                Builds a department plan with explicit verification steps.
              </span>
            </li>
            <li>
              <Sparkles size={15} strokeWidth={1.4} />
              <span>
                <b>Execute</b>
                Queues durable work and tracks every step in the ledger.
              </span>
            </li>
            <li>
              <ShieldCheck size={15} strokeWidth={1.4} />
              <span>
                <b>Guard</b>
                Production, money and announcements wait for your approval.
              </span>
            </li>
          </ul>
        </section>

        <section className="agent-rail-card agent-rail-status">
          <p className="md-eyebrow">Operating posture</p>
          <div className="agent-status-rows">
            <div>
              <span>Provider</span>
              <b>{providerLabel}</b>
            </div>
            <div>
              <span>Worker</span>
              <b data-tone={workerOnline ? 'ok' : 'warn'}>{workerOnline ? 'Online' : 'Standby'}</b>
            </div>
            <div>
              <span>Approval gates</span>
              <b data-tone={approvalsPending > 0 ? 'warn' : 'ok'}>{approvalsPending}</b>
            </div>
            <div>
              <span>Monthly cap</span>
              <b>{budgetLabel}</b>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
