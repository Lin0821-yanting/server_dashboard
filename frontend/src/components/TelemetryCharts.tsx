import React, { useMemo, useState } from "react";
import type { MetricPoint } from "../types";

export interface ChartSeries {
  key: string;
  label: string;
  unit?: string;
  color: string;
  fillColor?: string;
  getValue: (p: MetricPoint) => number | null;
}

interface TimeSeriesCardProps {
  title: string;
  unit: string;
  points: MetricPoint[];
  series: ChartSeries[];
  minY?: number;
  maxY?: number;
  formatTick?: (v: number) => string;
  showDateOnAxis?: boolean;
  wide?: boolean;
}

function defaultFormatTick(v: number): string {
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString();
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(1);
}

function formatTimeLabel(iso: string, showDate: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (showDate) {
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(
      d.getMinutes()
    ).padStart(2, "0")}`;
  }
  return d.toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function TimeSeriesCard({
  title,
  unit,
  points,
  series,
  minY = 0,
  maxY,
  formatTick = defaultFormatTick,
  showDateOnAxis = false,
  wide = false,
}: TimeSeriesCardProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = wide ? 960 : 520;
  const height = 210;
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { yMin, yMax, yTicks } = useMemo(() => {
    let computedMax = maxY ?? 100;
    if (maxY === undefined) {
      let peak = minY;
      for (const p of points) {
        for (const s of series) {
          const val = s.getValue(p);
          if (val !== null && val > peak) peak = val;
        }
      }
      computedMax = peak <= minY ? minY + 10 : Math.ceil(peak * 1.15);
    }
    const safeMax = computedMax <= minY ? minY + 1 : computedMax;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => minY + (safeMax - minY) * r);
    return { yMin: minY, yMax: safeMax, yTicks: ticks };
  }, [points, series, minY, maxY]);

  const toX = (idx: number): number => {
    if (points.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };

  const toY = (val: number): number => {
    const ratio = (val - yMin) / Math.max(yMax - yMin, 1e-6);
    const clamped = Math.min(Math.max(ratio, 0), 1);
    return padTop + plotH - clamped * plotH;
  };

  const xTickIndices = useMemo(() => {
    if (points.length === 0) return [];
    if (points.length === 1) return [0];
    if (points.length === 2) return [0, 1];
    return [0, Math.floor((points.length - 1) / 2), points.length - 1];
  }, [points.length]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const svg = e.currentTarget;
    const ctm = svg.getScreenCTM();
    let relX: number;
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      relX = pt.matrixTransform(ctm.inverse()).x;
    } else {
      const rect = svg.getBoundingClientRect();
      relX = ((e.clientX - rect.left) / rect.width) * width;
    }
    if (relX < padLeft || relX > width - padRight) {
      setHoverIdx(null);
      return;
    }
    if (points.length === 1) {
      setHoverIdx(0);
      return;
    }
    const ratio = (relX - padLeft) / plotW;
    const idx = Math.round(ratio * (points.length - 1));
    setHoverIdx(Math.min(Math.max(idx, 0), points.length - 1));
  };

  const hoveredPoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;
  const latestPoint = points.length > 0 ? points[points.length - 1] : null;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-100">{title}</h4>
          <span className="text-[11px] text-slate-500">單位：{unit}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {series.map((s) => {
            const val = latestPoint ? s.getValue(latestPoint) : null;
            return (
              <div key={s.key} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-0.5 rounded-full inline-block"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-slate-400">{s.label}:</span>
                <span className="font-mono font-semibold text-slate-200">
                  {val !== null ? `${formatTick(val)} ${s.unit ?? unit}` : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {points.length === 0 ? (
        <div className="h-[210px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
          尚無該時段歷史採樣資料，系統每 30 秒自動記錄一次（或可切換至「即時 Live」檢視）
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-52 select-none overflow-visible"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Horizontal grid lines & Y ticks */}
            {yTicks.map((tick, idx) => {
              const y = toY(tick);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="var(--chart-grid)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="var(--chart-tick)"
                  >
                    {formatTick(tick)}
                  </text>
                </g>
              );
            })}

            {/* X-axis baseline & time labels */}
            <line
              x1={padLeft}
              y1={padTop + plotH}
              x2={width - padRight}
              y2={padTop + plotH}
              stroke="var(--chart-axis)"
            />
            {xTickIndices.map((idx) => {
              const x = toX(idx);
              return (
                <text
                  key={idx}
                  x={x}
                  y={height - 8}
                  textAnchor={idx === 0 ? "start" : idx === points.length - 1 ? "end" : "middle"}
                  fontSize="10"
                  fill="var(--chart-tick-muted)"
                >
                  {formatTimeLabel(points[idx].timestamp, showDateOnAxis)}
                </text>
              );
            })}

            {/* Series paths */}
            {series.map((s) => {
              const coords: Array<{ x: number; y: number }> = [];
              points.forEach((p, idx) => {
                const v = s.getValue(p);
                if (v !== null) {
                  coords.push({ x: toX(idx), y: toY(v) });
                }
              });
              if (coords.length === 0) return null;

              if (coords.length === 1) {
                return (
                  <g key={s.key}>
                    <line
                      x1={padLeft}
                      y1={coords[0].y}
                      x2={width - padRight}
                      y2={coords[0].y}
                      stroke={s.color}
                      strokeWidth="2"
                    />
                    <circle cx={coords[0].x} cy={coords[0].y} r="3.5" fill={s.color} />
                  </g>
                );
              }

              const linePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
              const areaPath = `M ${coords[0].x} ${padTop + plotH} L ${coords
                .map((c) => `${c.x} ${c.y}`)
                .join(" L ")} L ${coords[coords.length - 1].x} ${padTop + plotH} Z`;

              return (
                <g key={s.key}>
                  {s.fillColor && <path d={areaPath} fill={s.fillColor} />}
                  <polyline
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={linePoints}
                  />
                </g>
              );
            })}

            {/* Hover crosshair & dots */}
            {hoverIdx !== null && hoveredPoint && (
              <g>
                <line
                  x1={toX(hoverIdx)}
                  y1={padTop}
                  x2={toX(hoverIdx)}
                  y2={padTop + plotH}
                  stroke="var(--chart-tick-muted)"
                  strokeDasharray="3 3"
                />
                {series.map((s) => {
                  const val = s.getValue(hoveredPoint);
                  if (val === null) return null;
                  return (
                    <circle
                      key={s.key}
                      cx={toX(hoverIdx)}
                      cy={toY(val)}
                      r="4"
                      fill={s.color}
                      stroke="var(--chart-dot-stroke)"
                      strokeWidth="1.5"
                    />
                  );
                })}
              </g>
            )}
          </svg>

          {hoverIdx !== null && hoveredPoint && (
            <div className="absolute top-2 right-3 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs shadow-xl pointer-events-none space-y-1">
              <div className="text-slate-400 font-mono">
                {formatTimeLabel(hoveredPoint.timestamp, true)}
              </div>
              {series.map((s) => {
                const val = s.getValue(hoveredPoint);
                return (
                  <div key={s.key} className="flex items-center justify-between gap-3">
                    <span style={{ color: s.color }}>{s.label}</span>
                    <span className="font-mono text-slate-100">
                      {val !== null ? `${formatTick(val)} ${s.unit ?? unit}` : "—"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface TelemetryChartsProps {
  points: MetricPoint[];
  vramTotalMb: number;
  gpuName: string;
  showDateOnAxis: boolean;
}

export function TelemetryCharts({
  points,
  vramTotalMb,
  gpuName,
  showDateOnAxis,
}: TelemetryChartsProps) {
  const safeVramMax = vramTotalMb > 0 ? vramTotalMb : 32768;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <TimeSeriesCard
        title={`GPU 顯存已用 (${gpuName})`}
        unit="MiB"
        points={points}
        minY={0}
        maxY={safeVramMax}
        showDateOnAxis={showDateOnAxis}
        series={[
          {
            key: "vram_used",
            label: "Memory Used",
            color: "#a78bfa",
            fillColor: "rgba(167, 139, 250, 0.14)",
            getValue: (p) => p.gpu_vram_used_mb,
          },
        ]}
      />

      <TimeSeriesCard
        title={`GPU 顯存剩餘 (${gpuName})`}
        unit="MiB"
        points={points}
        minY={0}
        maxY={safeVramMax}
        showDateOnAxis={showDateOnAxis}
        series={[
          {
            key: "vram_free",
            label: "Memory Free",
            color: "#38bdf8",
            fillColor: "rgba(56, 189, 248, 0.12)",
            getValue: (p) => p.gpu_vram_free_mb,
          },
        ]}
      />

      <TimeSeriesCard
        title="GPU 運算使用率 & 溫度"
        unit="%"
        points={points}
        minY={0}
        maxY={100}
        showDateOnAxis={showDateOnAxis}
        series={[
          {
            key: "gpu_util",
            label: "GPU (%)",
            color: "#34d399",
            fillColor: "rgba(52, 211, 153, 0.14)",
            getValue: (p) => p.gpu_util_percent,
          },
          {
            key: "gpu_temp",
            label: "Temp",
            unit: "°C",
            color: "#fb7185",
            getValue: (p) => p.gpu_temp_c,
          },
        ]}
      />

      <TimeSeriesCard
        title="CPU 與系統記憶體使用率"
        unit="%"
        points={points}
        minY={0}
        maxY={100}
        showDateOnAxis={showDateOnAxis}
        series={[
          {
            key: "cpu",
            label: "CPU (%)",
            color: "#38bdf8",
            fillColor: "rgba(56, 189, 248, 0.12)",
            getValue: (p) => p.cpu_percent,
          },
          {
            key: "ram",
            label: "RAM (%)",
            color: "#f59e0b",
            getValue: (p) => p.ram_percent,
          },
        ]}
      />
    </div>
  );
}
