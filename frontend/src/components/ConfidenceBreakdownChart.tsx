import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-basic-dist-min';
import type { ConfidenceBreakdown } from '../types';

export const ConfidenceBreakdownChart: React.FC<{ breakdown: ConfidenceBreakdown }> = ({ breakdown }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const labels = [
      'Evidence Quality',
      'Source Reliability',
      'Consistency',
      'Source Coverage',
      'Contradiction Pen.',
      'Missing Ev. Pen.',
    ];
    const values = [
      breakdown.evidence_quality * 100,
      breakdown.source_reliability * 100,
      breakdown.consistency_score * 100,
      breakdown.coverage_score * 100,
      -breakdown.contradiction_penalty * 100,
      -breakdown.missing_evidence_penalty * 100,
    ];
    const barColors = ['#1d4ed8', '#0891b2', '#0b1f3a', '#3b82f6', '#dc2626', '#d97706'];

    Plotly.newPlot(
      ref.current,
      [
        {
          type: 'bar',
          x: labels,
          y: values,
          marker: { color: barColors },
          text: values.map((v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`),
          textposition: 'outside',
        },
      ],
      {
        margin: { t: 24, r: 16, b: 64, l: 44 },
        yaxis: { title: 'Contribution (%)', range: [-40, 118], zeroline: true, zerolinecolor: '#94a3b8' },
        xaxis: { tickangle: -18, tickfont: { size: 10.5 } },
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: '#f8fafc',
        font: { family: 'Inter, sans-serif', color: '#1e293b', size: 11 },
      },
      { displayModeBar: false, responsive: true },
    );
    return () => {
      if (ref.current) Plotly.purge(ref.current);
    };
  }, [breakdown]);

  return <div ref={ref} className="w-full h-[250px]" />;
};
