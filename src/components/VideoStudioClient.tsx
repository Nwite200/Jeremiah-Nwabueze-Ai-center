'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Film, Mic, Sparkles, Volume2 } from 'lucide-react';

const PRESETS = [
  {
    label: 'AI in engineering',
    title: 'AI is not replacing engineers. It is raising the floor.',
    script:
      'The engineers who will lead the next decade are not the ones who type the fastest. They are the ones who can direct intelligent systems, verify their work, and own the outcome. Use AI to remove the repetitive work, then spend that time on judgement, architecture and the client relationship.',
  },
  {
    label: 'Cloudflare lesson',
    title: 'We deployed to Cloudflare without buying a domain.',
    script:
      'A domain is not a prerequisite for shipping. Cloudflare Pages gives every project a secure preview URL the moment it deploys. Buy the domain when the product earns it. Until then, ship, verify, and keep the feedback loop short.',
  },
  {
    label: 'Mentorship',
    title: 'Teach the thinking, not just the syntax.',
    script:
      'A student who memorises a framework will be outdated in two years. A student who learns to read systems, ask better questions and verify their own work will keep compounding for a lifetime. That is the standard for the Academy.',
  },
];

interface RenderedVideo {
  id: string;
  url: string;
  durationSeconds: number;
  voice: boolean;
  width: number;
  height: number;
}

export function VideoStudioClient() {
  const [title, setTitle] = useState(PRESETS[0]!.title);
  const [script, setScript] = useState(PRESETS[0]!.script);
  const [voice, setVoice] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [stage, setStage] = useState(0);
  const [video, setVideo] = useState<RenderedVideo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!rendering) return;
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsed(Math.round((Date.now() - start) / 1000));
      setStage((current) => (current + 1) % 4);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [rendering]);

  async function render(event: React.FormEvent) {
    event.preventDefault();
    if (rendering) return;
    setRendering(true);
    setError(null);
    setVideo(null);
    setStage(0);
    setElapsed(0);

    try {
      const response = await fetch('/api/video/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, script, voice }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Render failed.');
      setVideo(data.video as RenderedVideo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Render failed.');
    } finally {
      setRendering(false);
    }
  }

  const stages = ['Composing the frame', 'Writing the voiceover', 'Rendering the motion', 'Finalising the MP4'];

  return (
    <div className="vs-grid">
      <form className="vs-form" onSubmit={render}>
        <div className="vs-form-head">
          <p className="md-eyebrow">
            <span className="md-eyebrow-index">01</span> Script to video
          </p>
          <h2 className="md-h2">One idea in. A branded short out.</h2>
          <p className="vs-lede">
            FFmpeg and the local voice engine build a 1080 × 1920 MP4 with your approved palette.
            No paid video API, no watermark, no upload to a third party.
          </p>
        </div>

        <label className="vs-field">
          <span>Headline</span>
          <input
            className="cc-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={90}
            required
          />
        </label>

        <label className="vs-field">
          <span>Script / talking points</span>
          <textarea
            className="cc-input vs-textarea"
            value={script}
            onChange={(event) => setScript(event.target.value)}
            maxLength={1200}
            rows={7}
            required
          />
          <em>{script.trim().split(/\s+/).filter(Boolean).length} words · about {Math.max(12, Math.round(script.trim().split(/\s+/).filter(Boolean).length / 2.5 + 5))}s</em>
        </label>

        <button
          type="button"
          className="vs-voice"
          data-on={voice}
          onClick={() => setVoice((current) => !current)}
          aria-pressed={voice}
        >
          <span className="vs-voice-icon">
            {voice ? <Volume2 size={15} strokeWidth={1.5} /> : <Mic size={15} strokeWidth={1.5} />}
          </span>
          <span>
            <b>{voice ? 'Voiceover on' : 'Silent video'}</b>
            <i>{voice ? 'Local voice engine · no cloud call' : 'Motion and captions only'}</i>
          </span>
        </button>

        <div className="vs-presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setTitle(preset.title);
                setScript(preset.script);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button type="submit" className="md-btn md-btn-solid vs-render" disabled={rendering}>
          {rendering ? (
            <>
              <span className="vs-spinner" /> Rendering · {elapsed}s
            </>
          ) : (
            <>
              <Film size={15} strokeWidth={1.6} /> Render video <ArrowUpRight size={14} strokeWidth={1.7} />
            </>
          )}
        </button>

        {rendering && (
          <p className="vs-stage" role="status">
            {stages[stage]}…
          </p>
        )}
        {error && (
          <div role="alert" className="md-inline-alert">
            {error}
          </div>
        )}
      </form>

      <aside className="vs-preview">
        <div className="vs-preview-head">
          <p className="md-eyebrow">
            <span className="md-eyebrow-index">02</span> Output
          </p>
          <span className="vs-spec">1080 × 1920 · MP4</span>
        </div>

        <div className="vs-frame" data-empty={!video}>
          {rendering ? (
            <div className="vs-frame-loading">
              <span className="vs-orb" />
              <b>{stages[stage]}…</b>
              <i>{elapsed}s elapsed</i>
            </div>
          ) : video ? (
            <video
              key={video.id}
              src={video.url}
              controls
              playsInline
              preload="metadata"
              className="vs-video"
            />
          ) : (
            <div className="vs-frame-empty">
              <span className="vs-empty-icon">
                <Sparkles size={20} strokeWidth={1.4} />
              </span>
              <b>Your short will appear here</b>
              <i>9:16 · branded · ready for Reels, Shorts and TikTok</i>
            </div>
          )}
        </div>

        {video && (
          <div className="vs-result">
            <div>
              <span>Duration</span>
              <b>{video.durationSeconds}s</b>
            </div>
            <div>
              <span>Voice</span>
              <b>{video.voice ? 'Included' : 'Silent'}</b>
            </div>
            <div>
              <span>Format</span>
              <b>H.264 / AAC</b>
            </div>
            <a className="md-btn vs-download" href={video.url} download={`jnn-${video.id}.mp4`}>
              <ArrowUpRight size={14} strokeWidth={1.6} /> Download
            </a>
          </div>
        )}

        <p className="vs-note">
          Rendered locally on the worker host. The file is stored under{' '}
          <span className="mono">/generated/videos</span> and is never sent to a paid provider.
        </p>
      </aside>
    </div>
  );
}
