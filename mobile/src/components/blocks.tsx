import { Ionicons } from '@expo/vector-icons';
import { useId, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { T, type IconName, type Tone } from '@/components/ui';
import { initials } from '@/lib/format';
import type { ApiState } from '@/lib/store';
import { GUTTER, NAVY, SKY, SKY_LIGHT, useColors } from '@/lib/theme';

/**
 * The larger pieces a screen is composed from: the photograph across its top, the figure it is
 * about, the tabs and the lines of facts. Everything sits straight on the page, ruled apart by
 * hairlines: there are no boxes. The plain building blocks (text, rows, buttons, fields) are in ui.tsx.
 */

/** Text and marks set over a photograph. */
export const ON_DARK = '#ffffff';

// ----- Brand -----

/** The three rising bars of the Rahazone mark. */
export function Logo({ size = 28 }: { size?: number }) {
  const bar = size * 0.24;
  const round = bar * 0.28;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: size * 0.14, height: size }} accessibilityLabel="Rahazone">
      <View style={{ width: bar, height: '48%', borderRadius: round, backgroundColor: SKY_LIGHT }} />
      <View style={{ width: bar, height: '74%', borderRadius: round, backgroundColor: SKY }} />
      <View style={{ width: bar, height: '100%', borderRadius: round, backgroundColor: ON_DARK }} />
    </View>
  );
}

/** A person's initials in a circle. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.slab, borderWidth: 1, borderColor: c.slabLine, alignItems: 'center', justifyContent: 'center' }}>
      <T v={size >= 56 ? 'heading' : 'smallStrong'} style={{ color: ON_DARK, fontSize: size >= 56 ? undefined : Math.round(size * 0.34) }}>{initials(name)}</T>
    </View>
  );
}

/** A person's initials in a rounded square with a rim of the page colour, to sit over a cover photograph. */
export function SquareAvatar({ name, size = 88 }: { name: string; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.26, backgroundColor: c.slab, borderWidth: 3, borderColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
      <T v="title" style={{ color: ON_DARK, fontSize: size * 0.34, lineHeight: size * 0.42 }}>{initials(name)}</T>
    </View>
  );
}

/** Who built the app, at the foot of a screen. The name opens their website. */
export function Credit({ align = 'center', style }: { align?: 'left' | 'center'; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={() => { void Linking.openURL('https://hamdaz.com'); }} hitSlop={8} accessibilityRole="link"
      accessibilityLabel="Developed by Hamdaz Technologies, hamdaz.com" style={({ pressed }) => [{ opacity: pressed ? 0.55 : 1 }, style]}>
      <T v="small" dim={3} style={{ textAlign: align }}>
        Developed by Hamdaz Technologies  ·  <T v="small" tone="link">hamdaz.com</T>
      </T>
    </Pressable>
  );
}

export type TabItem<K extends string> = { key: K; label: string };

/** Sections of one screen, switched by the words across the top; the open one is underlined. */
export function TabBar<K extends string>({ tabs, value, onChange }: { tabs: TabItem<K>[]; value: K; onChange: (k: K) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: c.line }} accessibilityRole="tablist">
      {tabs.map(t => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} onPress={() => onChange(t.key)} hitSlop={6} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ paddingTop: 10, paddingBottom: 12, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: on ? c.ink : 'transparent' }}>
            <T v="body" dim={on ? 1 : 2} style={{ fontWeight: on ? '600' : '400' }}>{t.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Lets a photograph fade into the page below it: nothing over its upper part, then the page's own
 * colour coming up smoothly until, at the foot, only the page is left. `shade` also darkens the
 * very top a little, for a status bar or a mark set over the picture.
 */
export function Fade({ shade = true }: { shade?: boolean }) {
  const c = useColors();
  // Each drawing names its own gradient, so several on one web page cannot pick up each other's.
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={NAVY} stopOpacity={shade ? 0.3 : 0} />
            <Stop offset={0.3} stopColor={NAVY} stopOpacity={0} />
            <Stop offset={0.42} stopColor={c.bg} stopOpacity={0} />
            <Stop offset={0.58} stopColor={c.bg} stopOpacity={0.16} />
            <Stop offset={0.72} stopColor={c.bg} stopOpacity={0.46} />
            <Stop offset={0.86} stopColor={c.bg} stopOpacity={0.82} />
            <Stop offset={0.95} stopColor={c.bg} stopOpacity={0.97} />
            <Stop offset={1} stopColor={c.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/**
 * A photograph across the top of a screen that fades into the page below it. Without a picture
 * it is a shorter band of the brand's navy, which fades into the page the same way.
 */
export function Cover({ source, height = 250, children }: { source: ImageSourcePropType | null | undefined; height?: number; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const pictured = !!source && !failed;
  return (
    <View style={{ height: pictured ? height : Math.round(height * 0.62), backgroundColor: NAVY, overflow: 'hidden' }}>
      {pictured ? <Image source={source} resizeMode="cover" onError={() => setFailed(true)} style={styles.fill} accessibilityIgnoresInvertColors /> : null}
      <Fade />
      {children}
    </View>
  );
}

type CoverPageProps = {
  /** The photograph across the top; without one the page simply starts with its title */
  source: ImageSourcePropType | null | undefined;
  overline?: string;
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  state?: Pick<ApiState<unknown>, 'refreshing' | 'refresh'>;
  children: ReactNode;
};

/** A home screen: a photograph across the top fading into the page, the title over its foot, then the content. */
export function CoverPage({ source, overline, title, subtitle, right, state, children }: CoverPageProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(false);
  const pictured = !!source && !failed;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
      refreshControl={state ? <RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={c.ink3} colors={[c.ink]} /> : undefined}>
      {pictured ? (
        <View style={{ height: 190 + insets.top, backgroundColor: NAVY, overflow: 'hidden' }}>
          <Image source={source} resizeMode="cover" onError={() => setFailed(true)} style={styles.fill} accessibilityIgnoresInvertColors />
          <Fade />
        </View>
      ) : <View style={{ height: insets.top + 12 }} />}
      <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: GUTTER, marginTop: pictured ? -30 : 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 }}>
          <View style={{ flex: 1, gap: 2 }}>
            {overline ? <T v="body" dim={2}>{overline}</T> : null}
            <T v="title" numberOfLines={2} accessibilityRole="header">{title}</T>
            {subtitle ? <T v="small" dim={3} numberOfLines={2}>{subtitle}</T> : null}
          </View>
          {right}
        </View>
        {children}
        <Credit style={{ marginTop: 48 }} />
      </View>
    </ScrollView>
  );
}

// ----- The figure a screen is about -----

type FigureProps = {
  label: string;
  value: string;
  tone?: Tone;
  /** A line under the figure; may hold emphasised runs */
  children?: ReactNode;
};

/** What a screen is about, set large and straight on the page: the rent due, the profit to date. */
export function Figure({ label, value, tone, children }: FigureProps) {
  return (
    <View>
      <T v="label" dim={3}>{label}</T>
      <T v="display" tone={tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ marginTop: 6 }}>{value}</T>
      {children ? <T v="small" dim={2} style={{ marginTop: 4 }}>{children}</T> : null}
    </View>
  );
}

/** A plain line icon before a row's title. */
export function IconBox({ icon, size = 22 }: { icon: IconName; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: 28, alignItems: 'flex-start', justifyContent: 'center' }}>
      <Ionicons name={icon} size={size} color={c.ink2} />
    </View>
  );
}

/** A small outlined button that is only an icon, to sit beside the main button. */
export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 12, borderWidth: 1, borderColor: c.rule, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
      <Ionicons name={icon} size={21} color={c.ink} />
    </Pressable>
  );
}

// ----- Facts -----

export type FactItem = { label: string; value: string; tone?: Tone };

/** Labelled facts two to a line, ruled apart: the particulars of a lease or an account. */
export function Facts({ items }: { items: FactItem[] }) {
  const c = useColors();
  const lines: FactItem[][] = [];
  for (let i = 0; i < items.length; i += 2) lines.push(items.slice(i, i + 2));
  return (
    <View>
      {lines.map((pair, i) => (
        <View key={pair[0].label} style={{ flexDirection: 'row', paddingVertical: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.line }}>
          {pair.map((f, j) => (
            <View key={f.label} style={[{ flex: 1 }, j > 0 && { paddingLeft: 16, borderLeftWidth: 1, borderLeftColor: c.line }]}>
              <T v="label" dim={3} numberOfLines={1}>{f.label}</T>
              <T v="strong" tone={f.tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>{f.value}</T>
            </View>
          ))}
          {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** How far along something is, e.g. a lease between its first and last day. `value` is 0 to 1. */
export function Progress({ value, tone }: { value: number; tone?: Tone }) {
  const c = useColors();
  const part = Math.max(0, Math.min(1, value));
  const ink = tone === 'warn' ? c.warn : tone === 'neg' ? c.neg : tone === 'pos' ? c.pos : c.ink;
  return (
    <View style={{ height: 3, backgroundColor: c.line, overflow: 'hidden' }}
      accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}>
      <View style={{ width: `${part * 100}%`, height: '100%', backgroundColor: ink }} />
    </View>
  );
}

/** Something the person should know before going on: a few words between two hairlines. */
export function Notice({ title, text, tone }: { title: string; text: string; tone?: Tone }) {
  const c = useColors();
  const ink = tone === 'neg' ? c.neg : tone === 'pos' ? c.pos : tone === 'warn' ? c.warn : c.ink2;
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line }} accessibilityRole="alert">
      <Ionicons name={tone === 'neg' ? 'alert-circle-outline' : tone === 'pos' ? 'checkmark-circle-outline' : 'information-circle-outline'} size={22} color={ink} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong">{title}</T>
        <T v="small" dim={2}>{text}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // A photograph filling its frame. The size is spelled out because a picture bundled with the app
  // brings its own width and height, which pinning the four edges alone would not override.
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});
