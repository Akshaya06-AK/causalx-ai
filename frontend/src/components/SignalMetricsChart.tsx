import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-basic-dist-min';
import type { MetricSummary } from '../types';

export const SignalMetricsChart: React.FC<{ metrics: MetricSummary[] }> = ({ metrics }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || !metrics?.length) return;
    const primary = metrics[0];
    const bLabels = primary.timestamps_baseline?.length
      ? primary.timestamps_baseline
      : primary.baseline_values.map((_, i) => `B${i + 1}`);
    const iLabels = primary.timestamps_incident?.length
      ? primary.timestamps_incident
      : primary.incident_values.map((_, i) => `T${i + 1}`);

    Plotly.newPlot(
      ref.current,
      [
        {
          type: 'scatter',
          mode: 'lines+markers',
          name: 'Baseline',
          x: bLabels,
          y: primary.baseline_values,
          line: { color: '#0891b2', width: 2.5 },
          marker: { size: 6 },
        },
        {
          type: 'scatter',
          mode: 'lines+markers',
          name: 'Incident Window',
          x: iLabels,
          y: primary.incident_values,
          line: { color: primary.is_anomalous ? '#dc2626' : '#16a34a', width: 2.5 },
          marker: { size: 7 },
        },
      ],
      {
        title: {
          text: `${primary.name} (${primary.unit}) • z=${primary.z_score}`,
          font: { size: 12.5, color: '#0b1f3a' },
          x: 0.02,
        },
        margin: { t: 40, r: 16, b: 44, l: 48 },
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: '#f8fafc',
        legend: { orientation: 'h', y: -0.25 },
        font: { family: 'Inter, sans-serif', color: '#334155', size: 11 },
      },
      { displayModeBar: false, responsive: true },
    );

    return () => {
      if (ref.current) Plotly.purge(ref.current);
    };
  }, [metrics]);

  if (!metrics?.length) {
    return (
      <div className="h-[240px] flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
        No time-series telemetry attached to this incident.
      </div>
    );
  }
  return <div ref={ref} className="w-full h-[250px]" />;
};
