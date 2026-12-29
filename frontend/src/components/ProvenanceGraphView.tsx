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
              <div
                className="text-[10px] font-bold uppercase"
                style={{ color: isContra ? '#944A18' : '#4E3299' }}
              >
                Evidence
              </div>
              <div className="text-[11px] font-semibold font-mono text-[#172B4D] truncate">{n.label}</div>
            </div>
          ),
        },
        style: {
          background: isContra ? '#FFF2E6' : '#F1ECFF',
          border: `1.5px solid ${isContra ? '#CC7636' : '#9B82E3'}`,
          borderRadius: 8,
          padding: '7px 10px',
          width: 190,
          boxShadow: '0 1px 4px rgba(23,43,77,0.05)',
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
              <div
                className="text-[10px] font-bold uppercase"
                style={{ color: selected ? '#1F4F9E' : '#526579' }}
              >
                {selected ? 'Selected Hypothesis' : 'Competing Hypothesis'}
              </div>
              <div className="text-xs font-semibold text-[#172B4D] leading-snug">{n.label}</div>
            </div>
          ),
        },
        style: {
          background: selected ? '#EAF3FF' : '#FFFFFF',
          border: `1.5px solid ${selected ? '#3977D5' : '#CBD5E1'}`,
          borderRadius: 10,
          padding: '9px 11px',
          width: 240,
          boxShadow: '0 1px 4px rgba(23,43,77,0.05)',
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
              <div
                className="text-[10px] font-bold uppercase tracking-wider"
                style={{ color: fp ? '#166047' : '#1F4F9E' }}
              >
                {fp ? 'Verified Benign' : 'Final Root-Cause Claim'}
              </div>
              <div className="text-xs font-bold text-[#172B4D] leading-snug mt-0.5">{n.label}</div>
            </div>
          ),
        },
        style: {
          background: fp ? '#E8F7F1' : '#EAF3FF',
          border: `2px solid ${fp ? '#2D9A72' : '#3977D5'}`,
          borderRadius: 10,
          padding: '12px 14px',
          width: 230,
          boxShadow: '0 3px 10px rgba(23,43,77,0.08)',
        },
      });
    });

    const rfEdges: Edge[] = graph.edges.map((e) => {
      const isContra = e.edge_type === 'contradicts';
      const isVerify = e.edge_type === 'verifies';
      const color = isContra ? '#C85078' : isVerify ? '#3977D5' : e.edge_type === 'supports' ? '#7254C7' : '#94A3B8';
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        animated: isVerify,
        labelStyle: { fontSize: 9.5, fill: color, fontWeight: 600 },
        labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.94 },
        style: {
          stroke: color,
          strokeWidth: isVerify ? 2.2 : 1.5,
          strokeDasharray: e.edge_type === 'correlated_with' ? '4 4' : undefined,
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [graph]);

  if (!nodes.length) {
    return (
      <div className="h-[340px] flex items-center justify-center text-sm text-[#526579] bg-[#F3FBF7] rounded-[10px] border border-dashed border-[#D8EAE1]">
        No evidence provenance links recorded yet.
      </div>
    );
  }

  return (
    <div className="h-[360px] w-full rounded-[10px] border border-[#D8EAE1] bg-[#F3FBF7] overflow-hidden">
      <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.2 }}>
        <Background color="#C9E2D6" gap={18} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};
