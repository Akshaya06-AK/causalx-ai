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
    const barColors = ['#5B90E0', '#8F73D4', '#49AE88', '#7FAEEA', '#D97B9A', '#E09A63'];
    const borderColors = ['#3977D5', '#7254C7', '#2D9A72', '#5A8FD4', '#C85078', '#CC7636'];

    Plotly.newPlot(
      ref.current,
      [
        {
          type: 'bar',
          x: labels,
          y: values,
          marker: {
            color: barColors,
            line: { color: borderColors, width: 1 },
          },
          text: values.map((v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`),
          textposition: 'outside',
          textfont: { color: '#172B4D', size: 10.5 },
        },
      ],
      {
        margin: { t: 28, r: 16, b: 68, l: 50 },
        yaxis: {
          title: { text: 'Contribution (%)', font: { size: 11, color: '#526579' } },
          range: [-42, 120],
          zeroline: true,
          zerolinecolor: '#B8D4C7',
          gridcolor: '#D8EAE1',
          tickfont: { size: 10, color: '#526579' },
        },
        xaxis: {
          tickangle: -16,
          tickfont: { size: 10.5, color: '#526579' },
          linecolor: '#D8EAE1',
        },
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: '#F3FBF7',
        font: { family: 'Inter, sans-serif', color: '#172B4D', size: 11 },
      },
      { displayModeBar: false, responsive: true },
    );
    return () => {
      if (ref.current) Plotly.purge(ref.current);
    };
  }, [breakdown]);

  return <div ref={ref} className="w-full h-[250px]" />;
};
