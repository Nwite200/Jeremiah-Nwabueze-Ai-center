'use client';

import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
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

const SHORT_LABEL: Record<string, string> = {
  'work-agent': 'Work & engineering',
  'brand-agent': 'Brand & publishing',
  'meeting-agent': 'Meetings & representation',
  'academy-agent': 'Academy & mentorship',
  'assistant-agent': 'Personal assistant',
  'intelligence-agent': 'Intelligence & reporting',
};

const SHORT_ROLE: Record<string, string> = {
  'work-agent': 'Repositories, tests, pull requests',
  'brand-agent': 'Content memory, calendars, channels',
  'meeting-agent': 'Briefings, minutes, follow-ups',
  'academy-agent': 'Lessons, rubrics, student progress',
  'assistant-agent': 'Calendar, email, reminders',
  'intelligence-agent': 'Audit, budget, executive reports',
};

const DEPARTMENT_ORDER = [
  'work-agent',
  'brand-agent',
  'meeting-agent',
  'academy-agent',
  'assistant-agent',
  'intelligence-agent',
];

function orderIndex(code: string): number {
  const index = DEPARTMENT_ORDER.indexOf(code);
  return index === -1 ? DEPARTMENT_ORDER.length : index;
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

  return (
    <section className="cc-panel" aria-label="Department operating matrix">
      <div className="cc-panel-head">
        <div>
          <p className="cc-panel-eyebrow">Operating matrix</p>
          <h2 className="cc-panel-title">Department load and handoffs</h2>
        </div>
        <p className="cc-panel-note">
          {workerOnline ? 'Worker online' : 'Worker standby'} · {activeTasksTotal} active ·{' '}
          {pendingApprovalsTotal} gates
        </p>
      </div>

      <div className="cc-matrix" role="table" aria-label="Six department operating matrix">
        <div className="cc-matrix-head" role="row">
          <span role="columnheader">Department</span>
          <span role="columnheader">Active</span>
          <span role="columnheader">Done</span>
          <span role="columnheader">Gates</span>
          <span role="columnheader">Posture</span>
        </div>

        {orderedNodes.map((node, index) => (
          <button
            key={node.code}
            type="button"
            className="cc-matrix-row"
            data-selected={node.code === selectedCode}
            onClick={() => setSelectedCode(node.code)}
            aria-pressed={node.code === selectedCode}
            role="row"
          >
            <span className="cc-matrix-dept" role="cell">
              <span className="cc-matrix-index">{String(index + 1).padStart(2, '0')}</span>
              <span>
                <span className="cc-matrix-name">
                  {SHORT_LABEL[node.code] ?? node.name.replace(/^AI\s+/, '')}
                </span>
                <span className="cc-matrix-role">
                  {SHORT_ROLE[node.code] ?? node.description}
                </span>
              </span>
            </span>
            <span className="cc-matrix-num" role="cell">
              {node.activeTasks}
            </span>
            <span className="cc-matrix-num" role="cell">
              {node.completedTasks}
            </span>
            <span className="cc-matrix-num" data-warn={node.pendingApprovals > 0} role="cell">
              {node.pendingApprovals}
            </span>
            <span className="cc-matrix-state" data-enabled={node.isEnabled} role="cell">
              <span className="cc-status-dot" data-status={node.activeTasks > 0 ? 'active' : 'completed'} />
              {node.isEnabled ? (node.activeTasks > 0 ? 'Running' : 'Ready') : 'Paused'}
            </span>
          </button>
        ))}
      </div>

      {selectedNode && (
        <div className="cc-matrix-detail">
          <div style={{ minWidth: 0 }}>
            <div className="cc-matrix-detail-title">
              {SHORT_LABEL[selectedNode.code] ?? selectedNode.name}
            </div>
            <p className="cc-matrix-detail-copy">
              {selectedNode.handoffLabel}
              {connected.length > 0 && (
                <>
                  {' '}
                  Linked: {connected
                    .map((edge) => {
                      const peer = edge.from === selectedNode.code ? edge.to : edge.from;
                      return SHORT_LABEL[peer]?.toLowerCase() ?? peer.replace('-agent', '');
                    })
                    .filter((value, index, list) => list.indexOf(value) === index)
                    .join(', ')}.
                </>
              )}{' '}
              Budget cap {monthlyBudgetNgn.toLocaleString('en-NG')} NGN.
            </p>
          </div>
          <button
            type="button"
            className="cc-btn cc-btn-primary"
            onClick={() => onSelectAgentForCommand(selectedNode.code, selectedNode.name)}
            style={{ minHeight: 36, fontSize: 12, padding: '0 7px 0 14px', gap: 9, flexShrink: 0 }}
          >
            <span>Route work</span>
            <span className="cc-send-icon" style={{ width: 26, height: 26, background: 'rgba(0,0,0,0.12)', color: 'inherit' }}>
              <ArrowUpRight size={12} strokeWidth={1.6} />
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
