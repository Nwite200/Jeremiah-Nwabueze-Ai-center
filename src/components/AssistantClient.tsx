'use client';

import { useState } from 'react';
import { Brain, ChevronDown, ChevronUp, Cpu, KeyRound, RefreshCw, Trash2 } from 'lucide-react';
import { VoiceCommandBar } from './VoiceCommandBar';

interface TaskRow {
  id: string;
  category: string;
  title: string;
  command_text: string;
  status: string;
  current_step: string | null;
  result_summary: string | null;
  created_at: string;
}

interface TaskDetail {
  steps: Array<{ id: string; step_order: number; title: string; status: string }>;
  logs: Array<{ id: string; level: string; message: string; created_at: string }>;
}

interface MemoryItem {
  id: string;
  memoryScope: string;
  memoryKey: string;
  content: string;
  sourceRef: string | null;
  isVerified: boolean;
  createdAt: string;
}

interface ProviderRow {
  id: string;
  slug: string;
  display_name: string;
  is_free_tier_eligible: boolean;
  is_enabled: boolean;
  has_secret: boolean;
}

export function AssistantClient({
  initialTasks,
  initialMemories,
  initialProviders,
}: {
  initialTasks: TaskRow[];
  initialMemories: MemoryItem[];
  initialProviders: ProviderRow[];
}) {
  const [tasks, setTasks] = useState(initialTasks);
  const [memories, setMemories] = useState(initialMemories);
  const [providers, setProviders] = useState(initialProviders);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [taskDetail, setTaskDetail] = useState<TaskDetail | null>(null);

  const [memScope, setMemScope] = useState('project_context');
  const [memKey, setMemKey] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memSource, setMemSource] = useState('');

  const [geminiKey, setGeminiKey] = useState('');
  const [providerMessage, setProviderMessage] = useState<string | null>(null);

  async function refreshTasks() {
    const res = await fetch('/api/commands');
    if (res.ok) {
      const data = await res.json();
      setTasks(data.tasks ?? []);
    }
  }

  async function toggleTaskDetail(id: string) {
    if (expandedTaskId === id) {
      setExpandedTaskId(null);
      setTaskDetail(null);
      return;
    }
    setExpandedTaskId(id);
    const res = await fetch(`/api/tasks/${id}`);
    if (res.ok) {
      const data = await res.json();
      setTaskDetail({ steps: data.steps ?? [], logs: data.logs ?? [] });
    }
  }

  async function taskAction(id: string, action: 'retry' | 'cancel') {
    const res = await fetch(`/api/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await refreshTasks();
    }
  }

  async function handleAddMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!memKey.trim() || !memContent.trim()) return;
    const res = await fetch('/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memoryScope: memScope,
        memoryKey: memKey,
        content: memContent,
        sourceRef: memSource || undefined,
        isVerified: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setMemories((prev) => [data.memory, ...prev]);
      setMemKey('');
      setMemContent('');
      setMemSource('');
    }
  }

  async function handleDeleteMemory(id: string) {
    const res = await fetch(`/api/memory?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setMemories((prev) => prev.filter((m) => m.id !== id));
    }
  }

  async function saveFreeGeminiProvider(e: React.FormEvent) {
    e.preventDefault();
    setProviderMessage(null);
    const res = await fetch('/api/providers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: 'gemini',
        apiKey: geminiKey.trim() || undefined,
        isEnabled: true,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setGeminiKey('');
      setProviderMessage('Gemini free-tier key encrypted in SecretsVault and enabled.');
      const provRes = await fetch('/api/providers');
      if (provRes.ok) {
        setProviders((await provRes.json()).providers ?? []);
      }
    } else {
      setProviderMessage(data.error ?? 'Failed to update provider.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <VoiceCommandBar onTaskQueued={refreshTasks} />

      <div className="cc-grid-2">
        {/* Execution History & Step Inspector */}
        <section className="cc-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={16} strokeWidth={1.4} color="var(--accent)" />
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Execution History &amp; Logs</h2>
            </div>
            <button type="button" className="cc-btn" style={{ minHeight: 32, fontSize: 12 }} onClick={refreshTasks}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          </div>

          {tasks.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              No tasks executed yet. Issue a command above to watch the orchestrator and worker process it.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {tasks.map((t) => {
                const isOpen = expandedTaskId === t.id;
                return (
                  <div key={t.id} className="cc-card-elevated">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => toggleTaskDetail(t.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          textAlign: 'left',
                          cursor: 'pointer',
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {t.category} · {t.current_step ?? 'Queued'}
                          </div>
                        </div>
                      </button>
                      <span className="cc-pill mono">{t.status}</span>
                    </div>

                    {isOpen && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {t.result_summary && (
                          <pre
                            className="mono"
                            style={{
                              margin: 0,
                              padding: 10,
                              borderRadius: 10,
                              background: 'rgba(3,6,14,0.6)',
                              fontSize: 11.5,
                              whiteSpace: 'pre-wrap',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {t.result_summary}
                          </pre>
                        )}
                        {taskDetail && (
                          <>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>Steps</div>
                            {taskDetail.steps.map((s) => (
                              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                                <span>{s.step_order}. {s.title}</span>
                                <span className="mono" style={{ color: 'var(--text-muted)' }}>{s.status}</span>
                              </div>
                            ))}
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent-violet)' }}>Audit Logs</div>
                            {taskDetail.logs.map((l) => (
                              <div key={l.id} className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                [{l.level}] {l.message}
                              </div>
                            ))}
                          </>
                        )}
                        <div style={{ display: 'flex', gap: 6 }}>
                          {['failed', 'paused', 'cancelled'].includes(t.status) && (
                            <button type="button" className="cc-btn" style={{ minHeight: 30, fontSize: 12 }} onClick={() => taskAction(t.id, 'retry')}>
                              Retry
                            </button>
                          )}
                          {['queued', 'retrying', 'awaiting_approval', 'paused'].includes(t.status) && (
                            <button type="button" className="cc-btn" style={{ minHeight: 30, fontSize: 12 }} onClick={() => taskAction(t.id, 'cancel')}>
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Persistent Agent Memory & AI Provider Adapters */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="cc-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Brain size={16} strokeWidth={1.4} color="var(--accent-violet)" />
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Persistent Agent Memory</h2>
            </div>

            <form onSubmit={handleAddMemory} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              <div className="cc-grid-2">
                <select className="cc-select" value={memScope} onChange={(e) => setMemScope(e.target.value)}>
                  <option value="project_context">Project Context</option>
                  <option value="brand_identity">Brand Identity (Verified)</option>
                  <option value="meeting_context">Meeting Context</option>
                  <option value="academy_curriculum">Academy Curriculum</option>
                  <option value="execution_learning">Execution Learning</option>
                </select>
                <input
                  className="cc-input"
                  value={memKey}
                  onChange={(e) => setMemKey(e.target.value)}
                  placeholder="Key (e.g. elpis-property)"
                  required
                />
              </div>
              <input
                className="cc-input"
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Verified fact, rule, or project note..."
                required
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="cc-input"
                  value={memSource}
                  onChange={(e) => setMemSource(e.target.value)}
                  placeholder="Source ref (optional URL/doc)"
                />
                <button type="submit" className="cc-btn cc-btn-primary">
                  Store Memory
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {memories.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  No persistent memories stored yet.
                </p>
              ) : (
                memories.map((m) => (
                  <div key={m.id} className="cc-card-elevated" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                        [{m.memoryScope}] {m.memoryKey}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{m.content}</div>
                    </div>
                    <button
                      type="button"
                      className="cc-btn"
                      style={{ minHeight: 30, padding: '0 8px' }}
                      aria-label={`Delete memory ${m.memoryKey}`}
                      onClick={() => handleDeleteMemory(m.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="cc-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <KeyRound size={16} strokeWidth={1.4} color="var(--ok)" />
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>AI Provider Adapters (Zero-Budget Enforced)</h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              {providers.map((p) => (
                <div key={p.id} className="cc-card-elevated" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{p.display_name}</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {p.has_secret ? 'Encrypted Key Stored' : 'No Key Stored'}
                    </div>
                  </div>
                  <span className={`cc-pill ${p.is_enabled ? 'cc-pill-ok' : p.is_free_tier_eligible ? '' : 'cc-pill-danger'}`}>
                    {p.is_enabled ? 'Enabled' : p.is_free_tier_eligible ? 'Standby' : 'Blocked at ₦0'}
                  </span>
                </div>
              ))}
            </div>

            <form onSubmit={saveFreeGeminiProvider} style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                className="cc-input"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="Optional Gemini free-tier API key (AES-256 encrypted)"
              />
              <button type="submit" className="cc-btn cc-btn-primary">
                Save Key
              </button>
            </form>
            {providerMessage && (
              <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--accent)' }}>
                {providerMessage}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
