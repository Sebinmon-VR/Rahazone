import { useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { G, Line as SvgLine, Path, Rect, Text as SvgText } from 'react-native-svg';

import { compact, money } from '@/lib/format';
import { useColors } from '@/lib/theme';

import { T, toneOf } from './ui';

export interface ChartPoint {
  key: string;
  /** Short label under the bar */
  label: string;
  /** Full label for the readout above the chart */
  title: string;
  income: number;
  expense: number;
}

const PAD_L = 38, PAD_R = 2, PAD_T = 6, PAD_B = 22;
const BAR_MAX = 22, RADIUS = 4;
/** Phones draw SVG text in the system font already; a browser needs to be told. */
const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' : undefined;

/** Rounds up to 1, 2 or 5 times a power of ten. */
function nice(v: number) {
  if (v <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/**
 * Net profit for each period as one bar: up for a profit, down for a loss. Tapping a bar shows
 * that period's income, expenses and net above the plot.
 */
export function NetChart({ data, height = 170 }: { data: ChartPoint[]; height?: number }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  if (data.length === 0) return <T v="small" dim={3} style={{ paddingVertical: 24 }}>Nothing recorded for this period yet.</T>;

  const nets = data.map(d => d.income - d.expense);
  const sel = data.find(d => d.key === picked) ?? data[data.length - 1];
  const selNet = sel.income - sel.expense;
  const top = nice(Math.max(1, ...nets));
  const bottom = -nice(Math.max(0, ...nets.map(n => -n)));
  const plotW = Math.max(0, width - PAD_L - PAD_R);
  const plotH = height - PAD_T - PAD_B;
  const y = (v: number) => PAD_T + ((top - v) / (top - bottom)) * plotH;
  const zero = y(0);
  const slot = plotW / data.length;
  const barW = Math.min(BAR_MAX, Math.max(3, slot - 8));
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(plotW / 38))));

  /** A bar from the zero line to `v`, rounded at the far end only. */
  const bar = (cx: number, v: number) => {
    const h = Math.abs(y(v) - zero);
    if (h < 0.5) return null;
    const r = Math.min(RADIUS, h, barW / 2);
    const x = cx - barW / 2;
    const d = v >= 0
      ? `M${x},${zero} V${zero - h + r} a${r},${r} 0 0 1 ${r},${-r} h${barW - 2 * r} a${r},${r} 0 0 1 ${r},${r} V${zero} Z`
      : `M${x},${zero} V${zero + h - r} a${r},${r} 0 0 0 ${r},${r} h${barW - 2 * r} a${r},${r} 0 0 0 ${r},${-r} V${zero} Z`;
    return <Path d={d} fill={c.bar} />;
  };

  const ticks = bottom < 0 ? [top, 0, bottom] : [top, top / 2, 0];

  return (
    <View>
      <View style={{ marginBottom: 12 }}>
        <T v="small" dim={3}>{sel.title}</T>
        <T v="heading" tone={toneOf(selNet)} style={{ fontVariant: ['tabular-nums'], marginTop: 1 }}>{money(selNet)}</T>
        <T v="small" dim={2} style={{ fontVariant: ['tabular-nums'], marginTop: 1 }}>
          Income {money(sel.income)}  ·  Expenses {money(sel.expense)}
        </T>
      </View>

      <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height} accessibilityRole="image"
            accessibilityLabel={`Net profit for ${data.length} periods. Tap a bar for its figures.`}>
            {ticks.map(t => (
              <SvgLine key={`g${t}`} x1={PAD_L} x2={width - PAD_R} y1={y(t)} y2={y(t)} stroke={c.line} strokeWidth={1} />
            ))}
            {ticks.filter(t => t === 0 || Math.abs(y(t) - zero) >= 12).map(t => (
              <SvgText key={`t${t}`} x={PAD_L - 6} y={y(t) + 3.5} textAnchor="end" fontFamily={FONT} fontSize={10} fill={c.ink3}>{compact(t)}</SvgText>
            ))}
            {data.map((d, i) => d.key === sel.key && (
              <Rect key={`band-${d.key}`} x={PAD_L + slot * i + 1} y={PAD_T} width={Math.max(0, slot - 2)} height={plotH} rx={4} fill={c.barBand} />
            ))}
            {data.map((d, i) => {
              const cx = PAD_L + slot * i + slot / 2;
              const on = d.key === sel.key;
              return (
                <G key={d.key}>
                  {bar(cx, nets[i])}
                  {(i % labelEvery === 0 || on) && (
                    <SvgText x={cx} y={height - 6} textAnchor="middle" fontFamily={FONT} fontSize={10}
                      fill={on ? c.ink : c.ink3} fontWeight={on ? '700' : '400'}>{d.label}</SvgText>
                  )}
                </G>
              );
            })}
            {/* Tap targets cover the whole column, so thin bars are still easy to hit */}
            {data.map((d, i) => (
              <Rect key={`hit-${d.key}`} x={PAD_L + slot * i} y={0} width={slot} height={height} fill="transparent" onPress={() => setPicked(d.key)} />
            ))}
          </Svg>
        )}
      </View>
    </View>
  );
}
