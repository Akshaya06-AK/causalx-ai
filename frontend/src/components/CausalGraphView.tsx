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

const STATUS_STYLE: Record<string, { bg: string; border: string; text: string; badge: string }> = {
  origin: { bg: '#fef2f2', border: '#dc2626', text: '#7f1d1d', badge: 'ROOT ORIGIN' },
  affected: { bg: '#fffbeb', border: '#d97706', text: '#78350f', badge: 'AFFECTED' },
  degraded: { bg: '#f0f9ff', border: '#0284c7', text: '#0c4a6e', badge: 'DOWNSTREAM' },
  healthy: { bg: '#f0fdf4', border: '#16a34a', text: '#14532d', badge: 'HEALTHY' },
};

export const CausalGraphView: React.FC<{ graph: GraphPayload }> = ({ graph }) => {
  const { nodes, edges } = useMemo(() => {
    if (!graph?.nodes?.length) return { nodes: [] as Node[], edges: [] as Edge[] };

    // Simple layered BFS layout based on edge direction
    const inDeg = new Map<string, number>();
    const adj = new Map<string, string[]>();
    graph.nodes.forEach((n) => {
      inDeg.set(n.id, 0);
      adj.set(n.id, []);
    });
    graph.edges.forEach((e) => {
      if (adj.has(e.source) && inDeg.has(e.target)) {
        adj.get(e.source)!.push(e.target);
        inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1);
      }
    });

    const layer = new Map<string, number>();
    const queue: string[] = [];
    graph.nodes.forEach((n) => {
      if ((inDeg.get(n.id) || 0) === 0) {
        layer.set(n.id, 0);
        queue.push(n.id);
      }
    });
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const l = layer.get(curr) || 0;
      for (const next of adj.get(curr) || []) {
        if (!layer.has(next) || (layer.get(next) || 0) < l + 1) {
          layer.set(next, l + 1);
        }
        inDeg.set(next, (inDeg.get(next) || 1) - 1);
        if (inDeg.get(next) === 0) queue.push(next);
      }
    }
    graph.nodes.forEach((n, idx) => {
      if (!layer.has(n.id)) layer.set(n.id, idx % 3);
    });

    const buckets = new Map<number, typeof graph.nodes>();
    graph.nodes.forEach((n) => {
      const l = layer.get(n.id) || 0;
      if (!buckets.has(l)) buckets.set(l, []);
      buckets.get(l)!.push(n);
    });

    const rfNodes: Node[] = [];
    Array.from(buckets.entries())
      .sort(([a], [b]) => a - b)
      .forEach(([l, list]) => {
        list.forEach((n, rowIdx) => {
          const st = STATUS_STYLE[n.status] || STATUS_STYLE.degraded;
          const evList = (n.metadata?.evidence_ids as string[]) || [];
          rfNodes.push({
            id: n.id,
            position: { x: l * 265 + 24, y: rowIdx * 130 + 40 },
            data: {
              label: (
                <div className="text-left">
                  <div
                    className="text-[10px] font-bold uppercase tracking-wider mb-1"
                    style={{ color: st.border }}
                  >
                    {st.badge} • {n.node_type}
                  </div>
                  <div className="text-xs font-semibold leading-tight" style={{ color: st.text }}>
                    {n.label}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-1">
                    {evList.length > 0 ? evList.slice(0, 3).join(', ') : 'topology only'}
                  </div>
                </div>
              ),
            },
            style: {
              background: st.bg,
              border: `2px solid ${st.border}`,
              borderRadius: 10,
              padding: '10px 12px',
              width: 210,
              boxShadow: '0 2px 6px rgba(11,31,58,0.08)',
            },
          });
        });
      });

    const rfEdges: Edge[] = graph.edges.map((e) => {
      const isProp = e.edge_type === 'propagates_to';
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        animated: isProp,
        labelStyle: { fontSize: 10, fontWeight: 600, fill: isProp ? '#b91c1c' : '#475569' },
        labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
        style: {
          stroke: isProp ? '#dc2626' : '#64748b',
          strokeWidth: isProp ? 2.5 : 1.5,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isProp ? '#dc2626' : '#64748b',
        },
      };
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [graph]);

  if (!nodes.length) {
    return (
      <div className="h-[340px] flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
        No causal topology graph available for this incident.
      </div>
    );
  }

  return (
    <div className="h-[360px] w-full rounded-lg border border-slate-200 bg-slate-50/70 overflow-hidden">
      <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.25 }}>
        <Background color="#cbd5e1" gap={18} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};
