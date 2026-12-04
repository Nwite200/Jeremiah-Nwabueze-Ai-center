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

function stateLabel(enabled: boolean, active: number): string {
  if (!enabled) return 'Paused by owner';
  if (active > 0) return `${active} operation${active === 1 ? '' : 's'} running`;
  return 'Ready for dispatch';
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
    <section className="cc-panel" aria-label="Department network">
      <div className="cc-panel-head">
        <div>
          <p className="cc-panel-eyebrow">Department network</p>
          <h2 className="cc-panel-title">Six departments, one operating core</h2>
        </div>
        <p className="cc-panel-note">
          {workerOnline ? 'Worker online' : 'Worker standby'} · {activeTasksTotal} active ·{' '}
          {pendingApprovalsTotal} awaiting approval
        </p>
      </div>

      <div className="cc-dept-grid cc-stagger">
        {orderedNodes.map((node, index) => (
          <button
            key={node.code}
            type="button"
            className="cc-dept-card"
            data-selected={node.code === selectedCode}
            onClick={() => setSelectedCode(node.code)}
            aria-pressed={node.code === selectedCode}
          >
            <span className="cc-dept-index">{String(index + 1).padStart(2, '0')}</span>
            <span style={{ minWidth: 0 }}>
              <span className="cc-dept-name">
                {SHORT_LABEL[node.code] ?? node.name.replace(/^AI\s+/, '')}
              </span>
              <span className="cc-dept-role">{stateLabel(node.isEnabled, node.activeTasks)}</span>
            </span>
            <span className="cc-dept-stats">
              <b>{node.completedTasks}</b> done
              {node.pendingApprovals > 0 ? ` · ${node.pendingApprovals} gate` : ''}
            </span>
          </button>
        ))}
      </div>

      {selectedNode && (
        <div className="cc-dept-detail">
          <div className="cc-dept-detail-head">
            <div>
              <h3 className="cc-dept-detail-name">
                {SHORT_LABEL[selectedNode.code] ?? selectedNode.name}
              </h3>
              <p className="cc-dept-detail-desc">
                {SHORT_ROLE[selectedNode.code] ?? selectedNode.description}
              </p>
            </div>
            <button
              type="button"
              className="cc-btn cc-btn-primary"
              onClick={() => onSelectAgentForCommand(selectedNode.code, selectedNode.name)}
              style={{ minHeight: 38, fontSize: 12.5, padding: '0 8px 0 15px', gap: 10, flexShrink: 0 }}
            >
              <span>Route work</span>
              <span className="cc-send-icon" style={{ background: 'rgba(0,0,0,0.12)', color: 'inherit' }}>
                <ArrowUpRight size={13} strokeWidth={1.6} />
              </span>
            </button>
          </div>

          <div className="cc-dept-handoff">
            {selectedNode.handoffLabel}
            {connected.length > 0 && (
              <>
                {' '}
                Linked handoffs:{' '}
                {connected
                  .map((edge) => {
                    const peer = edge.from === selectedNode.code ? edge.to : edge.from;
                    return SHORT_LABEL[peer]?.toLowerCase() ?? peer.replace('-agent', '');
                  })
                  .filter((value, index, list) => list.indexOf(value) === index)
                  .join(', ')}
                .
              </>
            )}
            {' '}
            Budget cap ₦{monthlyBudgetNgn}. Every external action remains approval-gated where policy requires it.
          </div>
        </div>
      )}
    </section>
  );
}
