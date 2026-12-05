'use client';

import { useState } from 'react';
import {
  ArrowUpRight,
  FileBarChart2,
  GraduationCap,
  Mail,
  PenTool,
  Terminal,
  Video,
} from 'lucide-react';
import type { AgentNetworkEdge, AgentNodeTelemetry } from '@/lib/dashboard/service';
import { CoreOrb } from './CoreOrb';

interface AgentInterconnectionMapProps {
  nodes: AgentNodeTelemetry[];
  edges: AgentNetworkEdge[];
  activeTasksTotal: number;
  monthlyBudgetNgn: number;
  workerOnline: boolean;
  pendingApprovalsTotal: number;
  onSelectAgentForCommand: (agentCode: string, agentName: string) => void;
}

const SHORT_LABEL: Record<string, string> = {
  'work-agent': 'Work & engineering',
  'brand-agent': 'Brand & publishing',
  'meeting-agent': 'Meetings & representation',
  'academy-agent': 'Academy & mentorship',
  'assistant-agent': 'Personal assistant',
  'intelligence-agent': 'Intelligence & reporting',
};

const SHORT_ROLE: Record<string, string> = {
  'work-agent': 'Repositories, tests, PRs',
  'brand-agent': 'Content memory, channels',
  'meeting-agent': 'Briefings, minutes',
  'academy-agent': 'Lessons, student progress',
  'assistant-agent': 'Calendar, email, reminders',
  'intelligence-agent': 'Audit, budget, reporting',
};

const DEPARTMENT_ORDER = [
  'work-agent',
  'brand-agent',
  'meeting-agent',
  'academy-agent',
  'assistant-agent',
  'intelligence-agent',
];

const ORBIT: Array<{ x: number; y: number }> = [
  { x: 50, y: 12 },
  { x: 85, y: 31 },
  { x: 85, y: 71 },
  { x: 50, y: 87 },
  { x: 15, y: 71 },
  { x: 15, y: 31 },
];

function orderIndex(code: string): number {
  const index = DEPARTMENT_ORDER.indexOf(code);
  return index === -1 ? DEPARTMENT_ORDER.length : index;
}

function DeptGlyph({ code, size = 20 }: { code: string; size?: number }) {
  const props = { size, strokeWidth: 1.25, color: 'currentColor' } as const;
  switch (code) {
    case 'work-agent':
      return <Terminal {...props} />;
    case 'brand-agent':
      return <PenTool {...props} />;
    case 'meeting-agent':
      return <Video {...props} />;
    case 'academy-agent':
      return <GraduationCap {...props} />;
    case 'assistant-agent':
      return <Mail {...props} />;
    default:
      return <FileBarChart2 {...props} />;
  }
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
  const orderedNodes = [...nodes].sort((a, b) => orderIndex(a.code) - orderIndex(b.code));
  const [selectedCode, setSelectedCode] = useState<string>(
    nodes.find((node) => node.code === 'work-agent')?.code ?? orderedNodes[0]?.code ?? 'work-agent',
  );
  const selectedNode = nodes.find((node) => node.code === selectedCode) ?? orderedNodes[0];
  const connected = edges.filter(
    (edge) => edge.from === selectedCode || edge.to === selectedCode,
  );

  const positionFor = (code: string): { x: number; y: number } => {
    const index = orderIndex(code);
    return ORBIT[index % ORBIT.length] ?? { x: 50, y: 52 };
  };

  const visibleEdges = edges.flatMap((edge) => {
    const from = positionFor(edge.from);
    const to = positionFor(edge.to);
    if (!from || !to) return [];
    return [{ edge, from, to }];
  });

  return (
    <section className="md-panel md-map-panel" aria-label="Agent constellation and handoffs">
      <div className="md-map-main">
        <div className="md-map-head">
          <div>
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">02</span> Agent constellation
            </p>
            <h2 className="md-h2">One core. Six departments.</h2>
          </div>
          <p className="md-map-note">
            {activeTasksTotal} active · {pendingApprovalsTotal} gates · cap ₦
            {monthlyBudgetNgn.toLocaleString('en-NG')}
            <br />
            {workerOnline ? 'Worker online' : 'Worker standby'}
          </p>
        </div>

        <div className="md-map-canvas">
          <span className="md-map-halo" aria-hidden="true" />
          <svg className="md-map-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <g className="md-map-spokes">
              {ORBIT.map((point, index) => {
                const isSelected = orderedNodes[index]?.code === selectedCode;
                return (
                  <line
                    key={`spoke-${index}`}
                    x1="50"
                    y1="52"
                    x2={point.x}
                    y2={point.y}
                    className="md-map-spoke"
                    data-selected={isSelected}
                  />
                );
              })}
            </g>
            <g className="md-map-edges">
              {visibleEdges.map(({ edge, from, to }, index) => {
                const isSelected = edge.from === selectedCode || edge.to === selectedCode;
                return (
                  <line
                    key={`edge-${index}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    className="md-map-edge"
                    data-selected={isSelected}
                  />
                );
              })}
            </g>
          </svg>

          <div className="md-map-core-slot">
            <CoreOrb count={nodes.length || 6} />
          </div>

          {orderedNodes.map((node) => {
            const point = positionFor(node.code);
            return (
              <div
                key={node.code}
                className="md-node-wrap"
                style={{ left: `${point.x}%`, top: `${point.y}%` }}
              >
                <button
                  type="button"
                  className="md-node"
                  data-selected={node.code === selectedCode}
                  data-paused={!node.isEnabled}
                  onClick={() => setSelectedCode(node.code)}
                  aria-pressed={node.code === selectedCode}
                  aria-label={`${SHORT_LABEL[node.code] ?? node.name}, ${node.activeTasks} active tasks`}
                >
                  <span className="md-node-ring" />
                  <span className="md-node-glyph">
                    <DeptGlyph code={node.code} size={21} />
                  </span>
                  <span className="md-node-dot" data-active={node.activeTasks > 0 && node.isEnabled} />
                </button>
                <span className="md-node-label">
                  <b>{SHORT_LABEL[node.code] ?? node.name.replace(/^AI\s+/, '')}</b>
                  <i>{SHORT_ROLE[node.code] ?? node.description}</i>
                </span>
              </div>
            );
          })}
        </div>

        <ul className="md-map-list">
          {orderedNodes.map((node) => (
            <li key={node.code}>
              <button
                type="button"
                className="md-map-list-row"
                data-selected={node.code === selectedCode}
                onClick={() => setSelectedCode(node.code)}
                aria-pressed={node.code === selectedCode}
              >
                <span className="md-map-list-icon">
                  <DeptGlyph code={node.code} size={16} />
                </span>
                <span className="md-map-list-copy">
                  <b>{SHORT_LABEL[node.code] ?? node.name.replace(/^AI\s+/, '')}</b>
                  <i>{SHORT_ROLE[node.code] ?? node.description}</i>
                </span>
                <span className="md-map-list-meta mono">
                  {node.activeTasks} / {node.completedTasks}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {selectedNode && (
        <aside className="md-map-detail" aria-live="polite">
          <div className="md-map-detail-top">
            <span className="md-map-detail-glyph">
              <DeptGlyph code={selectedNode.code} size={22} />
            </span>
            <span className="md-map-detail-state" data-online={selectedNode.isEnabled}>
              <span className="md-live-dot" />
              {selectedNode.isEnabled
                ? selectedNode.activeTasks > 0
                  ? 'Running'
                  : 'Ready'
                : 'Paused'}
            </span>
          </div>

          <h3 className="md-map-detail-name">
            {SHORT_LABEL[selectedNode.code] ?? selectedNode.name}
          </h3>
          <p className="md-map-detail-copy">
            {SHORT_ROLE[selectedNode.code] ?? selectedNode.description}
          </p>

          <div className="md-map-stats">
            <div>
              <span>Active</span>
              <b>{selectedNode.activeTasks}</b>
            </div>
            <div>
              <span>Done</span>
              <b>{selectedNode.completedTasks}</b>
            </div>
            <div>
              <span>Gates</span>
              <b data-warn={selectedNode.pendingApprovals > 0}>{selectedNode.pendingApprovals}</b>
            </div>
          </div>

          <div className="md-map-handoff">
            <span className="md-map-handoff-label">Handoff protocol</span>
            <p>{selectedNode.handoffLabel}</p>
          </div>

          <div className="md-map-linked">
            <span className="md-map-handoff-label">Interlocked with</span>
            <div className="md-map-linked-chips">
              {connected.length === 0 ? (
                <span className="md-chip-quiet">No linked agents</span>
              ) : (
                connected
                  .map((edge) =>
                    edge.from === selectedNode.code ? edge.to : edge.from,
                  )
                  .filter((value, index, list) => list.indexOf(value) === index)
                  .map((peer) => (
                    <button
                      key={peer}
                      type="button"
                      className="md-chip-quiet"
                      onClick={() => setSelectedCode(peer)}
                    >
                      {SHORT_LABEL[peer]?.split(' & ')[0] ?? peer.replace('-agent', '')}
                    </button>
                  ))
              )}
            </div>
          </div>

          <button
            type="button"
            className="md-btn md-btn-ember md-map-route"
            onClick={() => onSelectAgentForCommand(selectedNode.code, selectedNode.name)}
          >
            <span>Route work here</span>
            <ArrowUpRight size={14} strokeWidth={1.6} />
          </button>
        </aside>
      )}
    </section>
  );
}
