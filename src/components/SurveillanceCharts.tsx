import React, { useState } from 'react';

export interface DailySeriesPoint {
  label: string;
  reports: number;
  peopleAffected: number;
  baseline: number;
  rainfallMm?: number;
}

export const DailyTrendChart: React.FC<{
  data: DailySeriesPoint[];
  height?: number;
  showRainfall?: boolean;
}> = ({ data, height = 220, showRainfall = false }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-sm text-[#5A6560]">
        No daily report observations in the selected window.
      </div>
    );
  }

  const width = 680;
  const padLeft = 40;
  const padRight = showRainfall ? 40 : 18;
  const padTop = 18;
  const padBottom = 32;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxY = Math.max(
    6,
    ...data.map((d) => Math.max(d.reports, d.baseline)),
  );
  const maxRain = Math.max(10, ...data.map((d) => d.rainfallMm ?? 0));

  const xAt = (i: number) =>
    data.length === 1 ? padLeft + innerW / 2 : padLeft + (i / (data.length - 1)) * innerW;
  const yAt = (v: number) => padTop + innerH - (v / maxY) * innerH;
  const yRainAt = (r: number) => padTop + innerH - (r / maxRain) * innerH;

  const reportsPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(d.reports).toFixed(1)}`)
    .join(' ');
  const baselinePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(d.baseline).toFixed(1)}`)
    .join(' ');
  const areaPath = `${reportsPath} L ${xAt(data.length - 1).toFixed(1)} ${(padTop + innerH).toFixed(
    1
  )} L ${xAt(0).toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const yTicks = [0, Math.round(maxY / 2), maxY];
  const barWidth = Math.max(8, Math.min(24, innerW / Math.max(data.length, 1) - 6));

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Daily symptom reporting trend chart"
      >
        {/* Horizontal gridlines */}
        {yTicks.map((tick) => {
          const y = yAt(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#E4E8E2"
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#5A6560] text-[10px] font-mono"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Optional rainfall bars */}
        {showRainfall &&
          data.map((d, i) => {
            const rain = d.rainfallMm ?? 0;
            const barH = padTop + innerH - yRainAt(rain);
            return (
              <rect
                key={`rain-${d.label}`}
                x={xAt(i) - barWidth / 2}
                y={yRainAt(rain)}
                width={barWidth}
                height={Math.max(0, barH)}
                fill="#BFD6D9"
                opacity={0.55}
                rx={1}
              />
            );
          })}

        {/* Area fill under reports line */}
        <path d={areaPath} fill="#267A70" opacity={0.1} />

        {/* Historical baseline dashed line */}
        <path
          d={baselinePath}
          fill="none"
          stroke="#7C8782"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />

        {/* Actual community reports line */}
        <path d={reportsPath} fill="none" stroke="#267A70" strokeWidth={2.2} />

        {/* Data points & interactive hover columns */}
        {data.map((d, i) => {
          const cx = xAt(i);
          const cy = yAt(d.reports);
          const isHovered = hoverIdx === i;
          const showLabel =
            data.length <= 8 || i === 0 || i === data.length - 1 || i % 2 === 0;
          return (
            <g key={d.label}>
              <circle
                cx={cx}
                cy={cy}
                r={isHovered ? 5 : 3}
                fill={d.reports > d.baseline * 1.5 ? '#C94B45' : '#267A70'}
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />
              {showLabel && (
                <text
                  x={cx}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-[#5A6560] text-[10px] font-mono"
                >
                  {d.label}
                </text>
              )}
              <rect
                x={cx - innerW / Math.max(data.length * 2, 2)}
                y={padTop}
                width={innerW / Math.max(data.length, 1)}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-crosshair"
              />
            </g>
          );
        })}

        {/* Right axis ticks for rainfall */}
        {showRainfall &&
          [0, Math.round(maxRain / 2), Math.round(maxRain)].map((rt) => (
            <text
              key={`rt-${rt}`}
              x={width - padRight + 6}
              y={yRainAt(rt) + 4}
              textAnchor="start"
              className="fill-[#4E6E73] text-[10px] font-mono"
            >
              {rt}mm
            </text>
          ))}
      </svg>

      {/* Legend & hover readout */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A6560] border-t border-[#ECEFE9] pt-2">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#267A70] inline-block" />
            Daily community reports
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t border-dashed border-[#7C8782] inline-block" />
            Expected city baseline
          </span>
          {showRainfall && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#BFD6D9] inline-block" />
              Rainfall (mm)
            </span>
          )}
        </div>
        {hoverIdx !== null && data[hoverIdx] && (
          <div className="font-mono text-xs text-[#252D2A] bg-[#F5F6F3] px-2 py-0.5 border border-[#DDE2DC] rounded-[3px]">
            {data[hoverIdx].label} · {data[hoverIdx].reports} reports ({data[hoverIdx].peopleAffected}{' '}
            affected) · baseline {data[hoverIdx].baseline.toFixed(1)}
            {showRainfall && data[hoverIdx].rainfallMm !== undefined
              ? ` · ${data[hoverIdx].rainfallMm} mm`
              : ''}
          </div>
        )}
      </div>
    </div>
  );
};

export interface HorizontalBarItem {
  label: string;
  value: number;
  secondaryValue?: number;
  secondaryLabel?: string;
  color?: string;
}

export const HorizontalBarChart: React.FC<{
  items: HorizontalBarItem[];
  unit?: string;
}> = ({ items, unit = '' }) => {
  const maxVal = Math.max(1, ...items.map((i) => Math.max(i.value, i.secondaryValue ?? 0)));

  if (items.length === 0) {
    return <div className="text-sm text-[#5A6560] py-6 text-center">No matching records.</div>;
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.min(100, (item.value / maxVal) * 100);
        const secPct =
          item.secondaryValue !== undefined
            ? Math.min(100, (item.secondaryValue / maxVal) * 100)
            : null;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#252D2A] truncate pr-3">{item.label}</span>
              <span className="font-mono text-[#252D2A] shrink-0">
                {item.value}
                {unit}
                {item.secondaryLabel ? (
                  <span className="text-[#5A6560] ml-2">({item.secondaryLabel})</span>
                ) : null}
              </span>
            </div>
            <div className="h-2.5 bg-[#EEF0EC] rounded-[2px] overflow-hidden relative">
              <div
                className="h-full rounded-[2px] transition-all duration-200"
                style={{
                  width: `${Math.max(2, pct)}%`,
                  backgroundColor: item.color ?? '#267A70',
                }}
              />
              {secPct !== null && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#252D2A]"
                  style={{ left: `${secPct}%` }}
                  title="Baseline reference"
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
