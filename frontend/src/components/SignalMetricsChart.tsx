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
          line: { color: '#3977D5', width: 2.5 },
          marker: { size: 6, color: '#3977D5' },
          fill: 'tozeroy',
          fillcolor: 'rgba(234, 243, 255, 0.55)',
        },
        {
          type: 'scatter',
          mode: 'lines+markers',
          name: 'Incident Window',
          x: iLabels,
          y: primary.incident_values,
          line: { color: primary.is_anomalous ? '#C85078' : '#2D9A72', width: 2.5 },
          marker: { size: 7, color: primary.is_anomalous ? '#C85078' : '#2D9A72' },
          fill: 'tozeroy',
          fillcolor: primary.is_anomalous ? 'rgba(252, 236, 241, 0.55)' : 'rgba(232, 247, 241, 0.55)',
        },
      ],
      {
        title: {
          text: `${primary.name} (${primary.unit}) • z=${primary.z_score}`,
          font: { size: 12.5, color: '#172B4D' },
          x: 0.02,
          y: 0.96,
        },
        margin: { t: 44, r: 16, b: 56, l: 50 },
        xaxis: {
          gridcolor: '#D8EAE1',
          linecolor: '#D8EAE1',
          tickfont: { size: 10, color: '#526579' },
        },
        yaxis: {
          gridcolor: '#D8EAE1',
          tickfont: { size: 10, color: '#526579' },
        },
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: '#F3FBF7',
        legend: {
          orientation: 'h',
          x: 0,
          y: -0.28,
          font: { size: 11, color: '#172B4D' },
        },
        font: { family: 'Inter, sans-serif', color: '#526579', size: 11 },
      },
      { displayModeBar: false, responsive: true },
    );

    return () => {
      if (ref.current) Plotly.purge(ref.current);
    };
  }, [metrics]);

  if (!metrics?.length) {
    return (
      <div className="h-[250px] flex items-center justify-center text-sm text-[#526579] bg-[#F3FBF7] rounded-[10px] border border-dashed border-[#D8EAE1]">
        No time-series telemetry attached to this incident.
      </div>
    );
  }
  return <div ref={ref} className="w-full h-[250px]" />;
};
