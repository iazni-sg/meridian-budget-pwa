import { useId } from 'react';
import '../styles/wealth.css';

export interface SparklineProps {
  data: number[];
  positive: boolean;
  width?: number;
  height?: number;
  showArea?: boolean;
  id?: string;
}

export function Sparkline({
  data,
  positive,
  width = 84,
  height = 28,
  showArea = false,
  id,
}: SparklineProps) {
  const reactId = useId();
  const safeId = (id ?? reactId).replace(/[^a-zA-Z0-9_-]/g, '-');
  const gradientId = `spark-grad-${safeId}`;
  const strokeColor = positive ? '#00C896' : '#F43F5E';

  const finitePoints = data.filter((v) => Number.isFinite(v));

  if (finitePoints.length === 0) {
    const midY = (height / 2).toFixed(2);
    return (
      <svg
        className={showArea ? 'sparkline-svg sparkline-svg-fluid' : 'sparkline-svg'}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label="No price history available"
      >
        <line
          x1={2}
          y1={midY}
          x2={width - 2}
          y2={midY}
          stroke={strokeColor}
          strokeOpacity={0.45}
          strokeWidth={1.5}
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (finitePoints.length === 1) {
    const midY = height / 2;
    const midYStr = midY.toFixed(2);
    const areaPath = `M 2 ${midYStr} L ${width - 2} ${midYStr} L ${width - 2} ${height} L 2 ${height} Z`;

    return (
      <svg
        className={showArea ? 'sparkline-svg sparkline-svg-fluid' : 'sparkline-svg'}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={positive ? 'Flat positive price trend' : 'Flat negative price trend'}
      >
        {showArea && (
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
            </linearGradient>
          </defs>
        )}
        {showArea && <path d={areaPath} fill={`url(#${gradientId})`} />}
        <line
          x1={2}
          y1={midYStr}
          x2={width - 2}
          y2={midYStr}
          stroke={strokeColor}
          strokeWidth={1.75}
          strokeLinecap="round"
        />
        <circle cx={width - 2} cy={midY} r={showArea ? 3 : 2} fill={strokeColor} />
      </svg>
    );
  }

  const padX = 2;
  const padY = showArea ? 5 : 3;
  const minVal = Math.min(...finitePoints);
  const maxVal = Math.max(...finitePoints);
  const span = maxVal - minVal;
  const usableW = Math.max(1, width - padX * 2);
  const usableH = Math.max(1, height - padY * 2);

  const coords = finitePoints.map((val, idx) => {
    const x = padX + (idx / (finitePoints.length - 1)) * usableW;
    const y =
      span < 1e-9
        ? height / 2
        : padY + (1 - (val - minVal) / span) * usableH;
    return { x, y };
  });

  let linePath = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  if (coords.length === 2) {
    linePath += ` L ${coords[1].x.toFixed(2)} ${coords[1].y.toFixed(2)}`;
  } else {
    const firstMidX = ((coords[0].x + coords[1].x) / 2).toFixed(2);
    const firstMidY = ((coords[0].y + coords[1].y) / 2).toFixed(2);
    linePath += ` L ${firstMidX} ${firstMidY}`;

    for (let i = 1; i < coords.length - 1; i += 1) {
      const midX = ((coords[i].x + coords[i + 1].x) / 2).toFixed(2);
      const midY = ((coords[i].y + coords[i + 1].y) / 2).toFixed(2);
      linePath += ` Q ${coords[i].x.toFixed(2)} ${coords[i].y.toFixed(2)} ${midX} ${midY}`;
    }

    const last = coords[coords.length - 1];
    linePath += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  }

  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath = `${linePath} L ${last.x.toFixed(2)} ${height} L ${first.x.toFixed(2)} ${height} Z`;

  return (
    <svg
      className={showArea ? 'sparkline-svg sparkline-svg-fluid' : 'sparkline-svg'}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={positive ? 'Upward 30-day price sparkline' : 'Downward 30-day price sparkline'}
    >
      {showArea && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={0.26} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
          </linearGradient>
        </defs>
      )}
      {showArea && <path d={areaPath} fill={`url(#${gradientId})`} />}
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={showArea ? 2.2 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {showArea && (
        <circle cx={last.x} cy={last.y} r={3.25} fill={strokeColor} />
      )}
    </svg>
  );
}

export default Sparkline;
