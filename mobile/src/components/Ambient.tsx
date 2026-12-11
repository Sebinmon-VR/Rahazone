import { useId, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useIsDark } from '@/lib/theme';

/**
 * The colour in the corners of the app: the brand's blue coming in from the top right and a
 * teal from the bottom left, each thinning out to nothing well before the middle of the screen.
 *
 * It is one still layer laid over the whole app, not a background behind each screen. That way
 * the bars, the photographs and the pages all sit in the same light and no edge shows where one
 * meets another. It is kept faint enough that words and figures under it read exactly as before.
 */

type Glow = { color: string; strength: number };

const LIGHT: { top: Glow; foot: Glow } = {
  top: { color: '#2a78d6', strength: 0.17 },
  foot: { color: '#0fa39a', strength: 0.13 },
};
const DARK: { top: Glow; foot: Glow } = {
  top: { color: '#2f7fe0', strength: 0.42 },
  foot: { color: '#12a79c', strength: 0.3 },
};

/** How a glow thins out from its corner: quickly at first, then a long tail, so it has no edge. */
const FALLOFF: [offset: number, part: number][] = [[0, 1], [0.15, 0.8], [0.3, 0.58], [0.45, 0.38], [0.6, 0.21], [0.75, 0.09], [0.9, 0.02], [1, 0]];

export function Ambient() {
  const dark = useIsDark();
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  // Each drawing names its own gradients, so two of them on a web page cannot pick up each other's.
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { width, height } = size;
  const tint = dark ? DARK : LIGHT;
  // Sized from the shorter side, so a phone on its side or a wide browser window gets the same corners.
  const reach = Math.min(width, height);

  const glows = [
    { key: 't', ...tint.top, cx: width + reach * 0.08, cy: -reach * 0.1, r: reach * 1.12 },
    { key: 'f', ...tint.foot, cx: -reach * 0.12, cy: height + reach * 0.06, r: reach * 1.02 },
  ];

  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}
      onLayout={e => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w > 0 && h > 0 && (Math.abs(w - width) > 1 || Math.abs(h - height) > 1)) setSize({ width: w, height: h });
      }}>
      <Svg width={width} height={height}>
        <Defs>
          {glows.map(g => (
            <RadialGradient key={g.key} id={`${id}${g.key}`} gradientUnits="userSpaceOnUse" cx={g.cx} cy={g.cy} fx={g.cx} fy={g.cy} r={g.r}>
              {FALLOFF.map(([offset, part]) => <Stop key={offset} offset={offset} stopColor={g.color} stopOpacity={g.strength * part} />)}
            </RadialGradient>
          ))}
        </Defs>
        {glows.map(g => <Rect key={g.key} x={0} y={0} width={width} height={height} fill={`url(#${id}${g.key})`} />)}
      </Svg>
    </View>
  );
}
