'use client';

import { useState } from 'react';
import { ArrowUpRight, Cpu, Link2, ShieldCheck } from 'lucide-react';
import type { AgentNetworkEdge, AgentNodeTelemetry } from '@/lib/dashboard/service';

interface AgentInterconnectionMapProps {
  nodes: AgentNodeTelemetry[];
  edges: AgentNetworkEdge[];
  activeTasksTotal: number;
  monthlyBudgetNgn: number;
  workerOnline: boolean;
  pendingApprovalsTotal: number;
  onSelectAgentForCommand: (agentCode: string, agentName: string) => void;
}

const CX = 340;
const CY = 270;
const INNER_R = 112;
const OUTER_R = 205;

const AGENT_POSITIONS: Record<string, { angleDeg: number; shortLabel: string; subLabel: string }> = {
  'work-agent': { angleDeg: -90, shortLabel: 'Work & Dev', subLabel: 'Repos & Deploys' },
  'brand-agent': { angleDeg: -30, shortLabel: 'Brand & Social', subLabel: 'Content & Publish' },
  'meeting-agent': { angleDeg: 30, shortLabel: 'Meetings', subLabel: 'Observer & Rep' },
  'academy-agent': { angleDeg: 90, shortLabel: 'AI Academy', subLabel: 'Assist & Teach' },
  'assistant-agent': { angleDeg: 150, shortLabel: 'Assistant', subLabel: 'Email & Events' },
  'intelligence-agent': { angleDeg: 210, shortLabel: 'Intelligence', subLabel: 'Audit & Reports' },
};

const GOVERNANCE_NODES = [
  { id: 'gov-budget', label: 'Budget Guard', angleDeg: -135, detail: '₦0 Cap' },
  { id: 'gov-worker', label: 'Cloud Worker', angleDeg: -45, detail: 'Durable' },
  { id: 'gov-approvals', label: 'Approval Gate', angleDeg: 45, detail: 'Escalation' },
  { id: 'gov-vault', label: 'Secrets Vault', angleDeg: 135, detail: 'AES-256' },
];

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function AgentInterconnectionMap({
  nodes,
  edges,
  activeTasksTotal,
  monthlyBudgetNgn,
  workerOnline,
  pendingApprovalsTotal,
  onSelectAgentForCommand,
}: AgentInterconnectionMapProps) {
  const [selectedCode, setSelectedCode] = useState<string>(nodes[0]?.code ?? 'work-agent');

  const nodeByCode = new Map(nodes.map((n) => [n.code, n]));
  const selectedNode = nodeByCode.get(selectedCode) ?? nodes[0];

  const connectedEdges = edges.filter(
    (e) => e.from === selectedCode || e.to === selectedCode,
  );

  return (
    <div className="cc-bezel" style={{ boxShadow: 'var(--glow-sapphire)' }}>
      <div className="cc-bezel-inner" style={{ padding: '18px 16px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 8,
          }}
        >
          <div>
            <span className="cc-pill cc-pill-accent" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
              Neural Interconnection Matrix
            </span>
            <h2 style={{ margin: '6px 0 0', fontSize: 17, fontWeight: 700, letterSpacing: '-0.015em' }}>
              Central Orchestrator &amp; Six Department Constellation
            </h2>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className={`cc-pill ${workerOnline ? 'cc-pill-ok' : 'cc-pill-warn'} mono`}>
              {workerOnline ? 'Worker Online' : 'Worker Standby'}
            </span>
            <span className="cc-pill cc-pill-violet mono">
              {nodes.length} Agents Linked
            </span>
          </div>
        </div>

        {/* SVG Orbital Interconnection Graph (Image 2 + Image 1 Fusion) */}
        <div style={{ width: '100%', overflow: 'hidden', borderRadius: 18 }}>
          <svg
            viewBox="0 0 680 540"
            role="img"
            aria-label="Interactive orbital interconnection diagram of all six AI department agents"
            style={{ width: '100%', height: 'auto', display: 'block' }}
          >
            <defs>
              <radialGradient id="coreHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
                <stop offset="55%" stopColor="#6366F1" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#03060E" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="coreFill" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.95" />
                <stop offset="55%" stopColor="#2563EB" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id="violetRim" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="50%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
              <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Ambient Core Halo */}
            <circle cx={CX} cy={CY} r="235" fill="url(#coreHalo)" />

            {/* Outer Amethyst Orbital Track */}
            <circle
              cx={CX}
              cy={CY}
              r={OUTER_R}
              fill="none"
              stroke="url(#violetRim)"
              strokeWidth="1.6"
              strokeOpacity="0.55"
            />
            <circle
              cx={CX}
              cy={CY}
              r={OUTER_R + 7}
              fill="none"
              stroke="#A855F7"
              strokeWidth="0.8"
              strokeOpacity="0.22"
              strokeDasharray="4 8"
            />

            {/* Inner Sapphire Governance Ring */}
            <circle
              cx={CX}
              cy={CY}
              r={INNER_R}
              fill="none"
              stroke="#38BDF8"
              strokeWidth="1.3"
              strokeOpacity="0.45"
            />

            {/* Cross-Department Inter-Agent Synaptic Arcs */}
            {edges.map((edge, idx) => {
              const fromPosMeta = AGENT_POSITIONS[edge.from];
              const toPosMeta = AGENT_POSITIONS[edge.to];
              if (!fromPosMeta || !toPosMeta) return null;
              const p1 = polarToCartesian(CX, CY, OUTER_R, fromPosMeta.angleDeg);
              const p2 = polarToCartesian(CX, CY, OUTER_R, toPosMeta.angleDeg);
              const isHighlighted = edge.from === selectedCode || edge.to === selectedCode;
              const midX = (p1.x + p2.x) / 2 + (CX - (p1.x + p2.x) / 2) * 0.35;
              const midY = (p1.y + p2.y) / 2 + (CY - (p1.y + p2.y) / 2) * 0.35;

              return (
                <path
                  key={`${edge.from}-${edge.to}-${idx}`}
                  d={`M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`}
                  fill="none"
                  stroke={isHighlighted ? '#38BDF8' : '#8B5CF6'}
                  strokeWidth={isHighlighted ? 2 : 0.9}
                  strokeOpacity={isHighlighted ? 0.85 : 0.22}
                  className={isHighlighted ? 'cc-orbit-beam' : undefined}
                />
              );
            })}

            {/* Radial Beams from Center Core to Each Department Agent */}
            {Object.entries(AGENT_POSITIONS).map(([code, meta]) => {
              const outerPt = polarToCartesian(CX, CY, OUTER_R, meta.angleDeg);
              const isSelected = code === selectedCode;
              const isPeer = selectedNode?.interconnectsWith.includes(code) ?? false;
              return (
                <g key={`beam-${code}`}>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={outerPt.x}
                    y2={outerPt.y}
                    stroke={isSelected ? '#38BDF8' : isPeer ? '#A855F7' : '#3B82F6'}
                    strokeWidth={isSelected ? 2.2 : isPeer ? 1.5 : 1}
                    strokeOpacity={isSelected ? 0.9 : isPeer ? 0.55 : 0.25}
                  />
                  {/* Synaptic junction node on Inner Ring */}
                  {(() => {
                    const midPt = polarToCartesian(CX, CY, INNER_R, meta.angleDeg);
                    return (
                      <circle
                        cx={midPt.x}
                        cy={midPt.y}
                        r={isSelected ? 4.5 : 3}
                        fill={isSelected ? '#38BDF8' : '#60A5FA'}
                        filter="url(#softGlow)"
                      />
                    );
                  })()}
                </g>
              );
            })}

            {/* Inner Ring Governance Nodes */}
            {GOVERNANCE_NODES.map((gov) => {
              const pt = polarToCartesian(CX, CY, INNER_R, gov.angleDeg);
              const detail =
                gov.id === 'gov-budget'
                  ? `₦${monthlyBudgetNgn} Cap`
                  : gov.id === 'gov-approvals'
                    ? `${pendingApprovalsTotal} Pending`
                    : gov.detail;
              return (
                <g key={gov.id} transform={`translate(${pt.x}, ${pt.y})`}>
                  <circle
                    r="30"
                    fill="#081229"
                    stroke="#38BDF8"
                    strokeWidth="1.25"
                    strokeOpacity="0.72"
                  />
                  <circle
                    r="25"
                    fill="none"
                    stroke="#93C5FD"
                    strokeWidth="0.6"
                    strokeOpacity="0.28"
                  />
                  <text
                    y="-3"
                    textAnchor="middle"
                    fill="#E2EEFF"
                    fontSize="8.8"
                    fontWeight="700"
                  >
                    {gov.label}
                  </text>
                  <text
                    y="10"
                    textAnchor="middle"
                    fill="#38BDF8"
                    fontSize="8"
                    fontFamily="ui-monospace, monospace"
                  >
                    {detail}
                  </text>
                </g>
              );
            })}

            {/* Central JNN Orchestrator Core */}
            <g transform={`translate(${CX}, ${CY})`} className="cc-core-pulse" style={{ transformOrigin: `${CX}px ${CY}px` }}>
              <circle r="64" fill="none" stroke="#38BDF8" strokeWidth="1.2" strokeOpacity="0.45" />
              <circle r="56" fill="url(#coreFill)" filter="url(#softGlow)" />
              <circle r="50" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" />
              <text
                y="-12"
                textAnchor="middle"
                fill="#E0F2FE"
                fontSize="8.5"
                fontWeight="700"
                letterSpacing="1.6"
              >
                CENTRAL CORE
              </text>
              <text
                y="5"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="13.5"
                fontWeight="800"
                letterSpacing="0.4"
              >
                JNN AI OS
              </text>
              <text
                y="22"
                textAnchor="middle"
                fill="#BAE6FD"
                fontSize="9"
                fontFamily="ui-monospace, monospace"
              >
                {activeTasksTotal} ACTIVE JOBS
              </text>
            </g>

            {/* Outer Ring: 6 Department Agent Nodes */}
            {Object.entries(AGENT_POSITIONS).map(([code, meta]) => {
              const pt = polarToCartesian(CX, CY, OUTER_R, meta.angleDeg);
              const node = nodeByCode.get(code);
              const isSelected = code === selectedCode;
              const isPeer = selectedNode?.interconnectsWith.includes(code) ?? false;
              const activeCount = node?.activeTasks ?? 0;

              return (
                <g
                  key={code}
                  transform={`translate(${pt.x}, ${pt.y})`}
                  onClick={() => setSelectedCode(code)}
                  style={{ cursor: 'pointer' }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${meta.shortLabel} agent`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCode(code);
                    }
                  }}
                >
                  {isSelected && (
                    <circle
                      r="52"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.6"
                      strokeOpacity="0.7"
                      filter="url(#softGlow)"
                    />
                  )}
                  <circle
                    r="44"
                    fill={isSelected ? '#101F44' : '#091128'}
                    stroke={isSelected ? '#38BDF8' : isPeer ? '#C084FC' : '#8B5CF6'}
                    strokeWidth={isSelected ? 2 : 1.4}
                    strokeOpacity={isSelected ? 1 : 0.78}
                  />
                  <circle
                    r="38"
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="0.7"
                  />
                  <text
                    y="-5"
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize="10.2"
                    fontWeight="700"
                  >
                    {meta.shortLabel}
                  </text>
                  <text
                    y="9"
                    textAnchor="middle"
                    fill="#A5B4FC"
                    fontSize="8.2"
                  >
                    {meta.subLabel}
                  </text>
                  <text
                    y="23"
                    textAnchor="middle"
                    fill={activeCount > 0 ? '#34D399' : '#94A3B8'}
                    fontSize="8"
                    fontFamily="ui-monospace, monospace"
                  >
                    {activeCount} active
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Agent Neural Inspector */}
        {selectedNode && (
          <div
            className="cc-card-elevated"
            style={{
              marginTop: 12,
              borderColor: 'rgba(56, 189, 248, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, rgba(56,189,248,0.22), rgba(168,85,247,0.22))',
                    border: '1px solid rgba(56,189,248,0.35)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Cpu size={17} strokeWidth={1.4} color="#38BDF8" />
                </div>
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 700 }}>{selectedNode.name}</div>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {selectedNode.code} · {selectedNode.activeTasks} active · {selectedNode.completedTasks} completed · {selectedNode.pendingApprovals} approvals
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="cc-btn cc-btn-primary"
                onClick={() => onSelectAgentForCommand(selectedNode.code, selectedNode.name)}
                style={{ minHeight: 36, fontSize: 12.5, padding: '0 8px 0 14px', gap: 10 }}
              >
                <span>Route Command</span>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.18)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <ArrowUpRight size={13} strokeWidth={1.8} />
                </span>
              </button>
            </div>

            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              {selectedNode.description}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 600, color: 'var(--accent)' }}>
                <Link2 size={13} strokeWidth={1.5} />
                <span>Cross-Agent Interconnection: {selectedNode.handoffLabel}</span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {connectedEdges.map((edge, i) => (
                  <button
                    key={`${edge.from}-${edge.to}-${i}`}
                    type="button"
                    onClick={() =>
                      setSelectedCode(edge.from === selectedNode.code ? edge.to : edge.from)
                    }
                    className="cc-pill cc-pill-violet"
                    style={{ cursor: 'pointer' }}
                  >
                    {edge.from.replace('-agent', '')} → {edge.to.replace('-agent', '')}: {edge.protocol}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <ShieldCheck size={13} strokeWidth={1.5} color="var(--ok)" />
              {Object.entries(selectedNode.authorityPolicy).map(([key, val]) => (
                <span key={key} className="cc-pill mono" style={{ fontSize: 10.5 }}>
                  {key}: {String(val)}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
