"use client";

export function wrapAxisLabelLines(
  rawText: string,
  maxCharsPerLine: number
): string[] {
  const clean = String(rawText ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const safeMax = Math.max(8, Math.floor(maxCharsPerLine));
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      if (word.length <= safeMax) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += safeMax) {
          lines.push(word.slice(i, i + safeMax));
        }
        current = "";
      }
      continue;
    }

    const candidate = `${current} ${word}`;
    if (candidate.length <= safeMax) {
      current = candidate;
    } else {
      lines.push(current);
      if (word.length <= safeMax) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += safeMax) {
          lines.push(word.slice(i, i + safeMax));
        }
        current = "";
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [clean];
}

export function computeWrappedBarChartHeight(
  labels: string[],
  maxCharsPerLine: number,
  minHeight = 250,
  minRowHeight = 40
): number {
  if (labels.length === 0) return minHeight;
  const lineHeight = 13.5;
  let total = 28;
  for (const lbl of labels) {
    const lineCount = wrapAxisLabelLines(lbl, maxCharsPerLine).length;
    total += Math.max(minRowHeight, lineCount * lineHeight + 14);
  }
  return Math.max(minHeight, Math.ceil(total));
}

export function WrappedYAxisTick({
  x = 0,
  y = 0,
  payload,
  fill = "#334155",
  fontSize = 11,
  maxCharsPerLine = 26,
  lineHeight = 13,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
  fill?: string;
  fontSize?: number;
  maxCharsPerLine?: number;
  lineHeight?: number;
}) {
  const text = String(payload?.value ?? "");
  const lines = wrapAxisLabelLines(text, maxCharsPerLine);
  const startOffset = -((lines.length - 1) * lineHeight) / 2;

  return (
    <g transform={`translate(${x},${y})`}>
      <title>{text}</title>
      <text
        x={-6}
        y={0}
        textAnchor="end"
        fill={fill}
        fontSize={fontSize}
        fontWeight={500}
      >
        {lines.map((line, idx) => (
          <tspan
            key={`${idx}-${line}`}
            x={-6}
            dy={idx === 0 ? startOffset + 3.5 : lineHeight}
          >
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}
