import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useColors, useIsDark } from '@/lib/theme';

/** How far the tint reaches down the page before it has faded into the background. */
const REACH = 340;
/** Extra tint above the page, so pulling down to refresh does not show a hard edge. */
const OVERSCROLL = 400;

/** A soft wash of the chart blue behind the top of a page, fading out into the background. */
export function TopGlow() {
  const c = useColors();
  const strength = useIsDark() ? 0.3 : 0.2;
  const solid = OVERSCROLL / (OVERSCROLL + REACH);
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="top-glow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={c.bar} stopOpacity={strength} />
            <Stop offset={solid} stopColor={c.bar} stopOpacity={strength} />
            <Stop offset={solid + (1 - solid) * 0.5} stopColor={c.bar} stopOpacity={strength * 0.35} />
            <Stop offset={1} stopColor={c.bar} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#top-glow)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, top: -OVERSCROLL, height: OVERSCROLL + REACH },
});
