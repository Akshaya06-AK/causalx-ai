import React, { useMemo } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import type { GraphPayload } from '../types';

export const ProvenanceGraphView: React.FC<{ graph: GraphPayload }> = ({ graph }) => {
  const { nodes, edges } = useMemo(() => {
    if (!graph?.nodes?.length) return { nodes: [] as Node[], edges: [] as Edge[] };

    const evNodes = graph.nodes.filter((n) => n.node_type === 'evidence');
    const hypNodes = graph.nodes.filter((n) => n.node_type === 'hypothesis');
    const claimNodes = graph.nodes.filter((n) => n.node_type === 'claim');

    const rfNodes: Node[] = [];
    evNodes.forEach((n, i) => {
      const isContra = n.status === 'degraded';
      rfNodes.push({
        id: n.id,
        position: { x: 20, y: i * 82 + 20 },
        data: {
          label: (
            <div className="text-left">
              <div className="text-[10px] font-bold uppercase text-cyan-700">Evidence</div>
              <div className="text-[11px] font-semibold font-mono text-slate-800 truncate">{n.label}</div>
            </div>
          ),
        },
        style: {
          background: isContra ? '#fffbeb' : '#ecfeff',
          border: `1.5px solid ${isContra ? '#d97706' : '#0891b2'}`,
          borderRadius: 8,
          padding: '7px 10px',
          width: 190,
        },
      });
    });

    hypNodes.forEach((n, i) => {
      const selected = n.status === 'origin';
      rfNodes.push({
        id: n.id,
        position: { x: 300, y: i * 115 + 45 },
        data: {
          label: (
            <div className="text-left">
              <div className="text-[10px] font-bold uppercase text-blue-700">
                {selected ? 'Selected Hypothesis' : 'Competing Hypothesis'}
              </div>
              <div className="text-xs font-semibold text-slate-900 leading-snug">{n.label}</div>
            </div>
          ),
        },
        style: {
          background: selected ? '#eff6ff' : '#f8fafc',
          border: `2px solid ${selected ? '#1d4ed8' : '#94a3b8'}`,
          borderRadius: 10,
          padding: '9px 11px',
          width: 240,
        },
      });
    });

    claimNodes.forEach((n, i) => {
      const fp = n.status === 'healthy';
      rfNodes.push({
        id: n.id,
        position: { x: 630, y: Math.max(90, (hypNodes.length * 115) / 2 - 20) + i * 100 },
        data: {
          label: (
            <div className="text-left">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/90">
                {fp ? 'Verified Benign' : 'Final Root-Cause Claim'}
              </div>
              <div className="text-xs font-bold text-white leading-snug mt-0.5">{n.label}</div>
            </div>
          ),
        },
        style: {
          background: fp ? '#0891b2' : '#0b1f3a',
          border: '2px solid #061326',
          borderRadius: 10,
          padding: '12px 14px',
          width: 230,
          boxShadow: '0 4px 10px rgba(11,31,58,0.18)',
        },
      });
    });

    const rfEdges: Edge[] = graph.edges.map((e) => {
      const isContra = e.edge_type === 'contradicts';
      const isVerify = e.edge_type === 'verifies';
      const color = isContra ? '#dc2626' : isVerify ? '#1d4ed8' : e.edge_type === 'supports' ? '#0891b2' : '#94a3b8';
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        animated: isVerify,
        labelStyle: { fontSize: 9.5, fill: color, fontWeight: 600 },
        labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
        style: {
          stroke: color,
          strokeWidth: isVerify ? 2.5 : 1.5,
          strokeDasharray: e.edge_type === 'correlated_with' ? '4 4' : undefined,
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [graph]);

  if (!nodes.length) {
    return (
      <div className="h-[340px] flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
        No evidence provenance links recorded yet.
      </div>
    );
  }

  return (
    <div className="h-[360px] w-full rounded-lg border border-slate-200 bg-slate-50/70 overflow-hidden">
      <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.2 }}>
        <Background color="#cbd5e1" gap={18} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};
