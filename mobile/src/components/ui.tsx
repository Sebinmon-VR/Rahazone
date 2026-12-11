import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator, Animated, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { API_HOST } from '@/lib/config';
import type { ApiState } from '@/lib/store';
import { GUTTER, useColors, type Colors } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type Tone = 'pos' | 'neg' | 'warn' | 'link';

/** Green for a profit, red for a loss. */
export const toneOf = (n: number | null | undefined): Tone => ((Number(n) || 0) < 0 ? 'neg' : 'pos');

/** In a browser a text field's own fill marks it; the default focus box would cut across it. */
export const NO_OUTLINE: object = Platform.OS === 'web' ? { outlineStyle: 'none' } : {};

const toneInk = (c: Colors, tone: Tone) => (tone === 'pos' ? c.pos : tone === 'neg' ? c.neg : tone === 'warn' ? c.warn : c.link);

// ----- Text -----

const TEXT = StyleSheet.create({
  display: { fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  num: { fontSize: 16, lineHeight: 22, fontWeight: '500', fontVariant: ['tabular-nums'] },
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 0.9, textTransform: 'uppercase' },
  smallStrong: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
});

type TProps = TextProps & {
  v?: keyof typeof TEXT;
  /** Ink level: 1 primary, 2 secondary, 3 muted */
  dim?: 1 | 2 | 3;
  tone?: Tone;
};

export function T({ v = 'body', dim = 1, tone, style, ...rest }: TProps) {
  const c = useColors();
  const color = tone ? toneInk(c, tone) : dim === 3 ? c.ink3 : dim === 2 ? c.ink2 : c.ink;
  return <Text {...rest} style={[TEXT[v], { color }, style]} />;
}

// ----- Page -----

type PageProps = {
  children: ReactNode;
  /** Large title at the top of the content */
  title?: string;
  /** One quiet line above the title, e.g. a greeting */
  overline?: string | null;
  /** One quiet line under the title, e.g. where a project is */
  subtitle?: string | null;
  /** Sits opposite the title, e.g. the account button */
  right?: ReactNode;
  /** Pull-to-refresh */
  state?: Pick<ApiState<unknown>, 'refreshing' | 'refresh'>;
  /** Tab screens have no header, so they start below the status bar themselves */
  tab?: boolean;
  /** A photograph across the top, above the title, which scrolls away with the page */
  cover?: ReactNode;
};

export function Page({ children, title, overline, subtitle, right, state, tab, cover }: PageProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: (tab ? insets.top : 0) + 12, paddingBottom: 40 + (tab ? 0 : insets.bottom) }}
      keyboardShouldPersistTaps="handled"
      refreshControl={state ? <RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={c.ink3} colors={[c.ink]} /> : undefined}>
      {cover}
      <View style={styles.column}>
        {title ? (
          <View style={styles.titleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              {overline ? <T v="body" dim={2}>{overline}</T> : null}
              <T v="title" accessibilityRole="header">{title}</T>
              {subtitle ? <T v="small" dim={3}>{subtitle}</T> : null}
            </View>
            {right}
          </View>
        ) : null}
        {children}
      </View>
    </ScrollView>
  );
}

/** A titled block of content with air above it. */
export function Section({ title, action, onAction, children }: { title?: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={{ marginTop: 32 }}>
      {title ? (
        <View style={styles.sectionHead}>
          <T v="heading" style={{ flex: 1 }} accessibilityRole="header">{title}</T>
          {action && onAction ? (
            <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button">
              <T v="small" tone="link">{action}</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/**
 * The line between rows and blocks: one clear pixel that fades out towards both ends.
 * `solid` gives the full-width ink line that closes a statement.
 */
export function Divider({ style, solid }: { style?: StyleProp<ViewStyle>; solid?: boolean }) {
  const c = useColors();
  if (solid) return <View style={[{ height: 1.5, backgroundColor: c.ink }, style]} />;
  return (
    <View pointerEvents="none" style={[{ height: 1 }, style]}>
      <Svg width="100%" height="1" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="rule" x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor={c.rule} stopOpacity={0} />
            <Stop offset={0.14} stopColor={c.rule} stopOpacity={1} />
            <Stop offset={0.86} stopColor={c.rule} stopOpacity={1} />
            <Stop offset={1} stopColor={c.rule} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="1" fill="url(#rule)" />
      </Svg>
    </View>
  );
}

// ----- Figures -----

/** The one number a screen is about. */
export function Headline({ label, value, tone, note }: { label: string; value: string; tone?: Tone; note?: ReactNode }) {
  return (
    <View style={{ marginTop: 8 }}>
      <T v="small" dim={3}>{label}</T>
      <T v="display" tone={tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ marginTop: 2 }}>{value}</T>
      {note ? <View style={{ marginTop: 4 }}>{note}</View> : null}
    </View>
  );
}

export type StatItem = { label: string; value: string; tone?: Tone };

/** Two or three supporting figures in a row, between hairlines. */
export function Stats({ items }: { items: StatItem[] }) {
  const c = useColors();
  return (
    <View style={{ marginTop: 24 }}>
      <Divider />
      <View style={styles.stats}>
      {items.map((s, i) => (
        <View key={s.label} style={[{ flex: 1 }, i > 0 && { paddingLeft: 14, borderLeftWidth: 1, borderLeftColor: c.line }]}>
          <T v="small" dim={3} numberOfLines={1}>{s.label}</T>
          <T v="heading" tone={s.tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
            style={{ marginTop: 2, fontVariant: ['tabular-nums'] }}>{s.value}</T>
        </View>
      ))}
      </View>
      <Divider />
    </View>
  );
}

/** A label on the left and a figure on the right, as in a statement. */
export function Line({ label, value, note, tone, bold }: { label: string; value: string; note?: string; tone?: Tone; bold?: boolean }) {
  return (
    <View style={styles.line}>
      <T v={bold ? 'strong' : 'body'} dim={bold ? 1 : 2} style={{ flex: 1 }} numberOfLines={2}>{label}</T>
      {note ? <T v="small" dim={3} style={{ fontVariant: ['tabular-nums'] }}>{note}</T> : null}
      <T v="num" tone={tone} style={[styles.lineValue, bold && { fontWeight: '700' }]}>{value}</T>
    </View>
  );
}

// ----- Lists -----

type RowProps = {
  title: string; subtitle?: string | null; value?: string; valueTone?: Tone; valueNote?: string;
  onPress?: () => void; last?: boolean; accessory?: ReactNode;
  /** Sits before the title, e.g. a project's picture */
  leading?: ReactNode;
};

/** A flat list row: no card, just a hairline under it. */
export function Row({ title, subtitle, value, valueTone, valueNote, onPress, last, accessory, leading }: RowProps) {
  const c = useColors();
  const body = (
    <View>
    <View style={styles.row}>
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="body" numberOfLines={2} style={{ fontWeight: '500' }}>{title}</T>
        {subtitle ? <T v="small" dim={3} numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {value !== undefined ? (
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <T v="num" tone={valueTone}>{value}</T>
          {valueNote ? <T v="small" dim={3}>{valueNote}</T> : null}
        </View>
      ) : null}
      {accessory}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={c.ink3} /> : null}
    </View>
    {last ? null : <Divider />}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}>
      {body}
    </Pressable>
  );
}

/** A coloured dot and a word: quieter than a pill. */
export function Status({ label, tone }: { label: string; tone?: Tone }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone ? toneInk(c, tone) : c.ink3 }} />
      <T v="small" dim={2}>{label}</T>
    </View>
  );
}

// ----- Controls -----

export type Option<K extends string | number> = { key: K; label: string };

/** Horizontally scrolling filter chips that bleed to the screen edge. */
export function Chips<K extends string | number>({ options, value, onChange }: { options: Option<K>[]; value: K; onChange: (k: K) => void }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -GUTTER, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 8 }}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <Pressable key={String(o.key)} onPress={() => onChange(o.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={[styles.chip, { backgroundColor: on ? c.ink : c.fill }]}>
            <Text style={[styles.chipText, { color: on ? c.onInk : c.ink2 }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Equal-width switch between a few views. */
export function Segmented<K extends string>({ options, value, onChange }: { options: Option<K>[]; value: K; onChange: (k: K) => void }) {
  const c = useColors();
  return (
    <View style={[styles.segmented, { backgroundColor: c.fill }]}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={[styles.segment, on && { backgroundColor: c.bg }]}>
            <Text numberOfLines={1} style={[styles.chipText, { color: on ? c.ink : c.ink3 }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type ButtonProps = {
  title: string; onPress: () => void; kind?: 'primary' | 'plain' | 'danger';
  loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, kind = 'primary', loading, disabled, style }: ButtonProps) {
  const c = useColors();
  const off = disabled || loading;
  const fg = kind === 'primary' ? c.onBrand : kind === 'danger' ? c.neg : c.ink;
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [styles.button, { backgroundColor: kind === 'primary' ? c.brand : c.fill, opacity: off ? 0.35 : pressed ? 0.8 : 1 }, style]}>
      {loading ? <ActivityIndicator size="small" color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

type FieldProps = TextInputProps & {
  label: string; right?: ReactNode; style?: StyleProp<TextStyle>; ref?: Ref<ComponentRef<typeof TextInput>>;
  /** Sits before the text, e.g. an envelope on an email field */
  icon?: IconName;
};

export function Field({ label, style, right, ref, icon, ...rest }: FieldProps) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T v="small" dim={2} style={{ fontWeight: '500' }}>{label}</T>
      <View style={[styles.inputWrap, { backgroundColor: c.card, borderColor: focused ? c.ink : c.rule }, rest.multiline && { alignItems: 'flex-start' }]}>
        {icon ? <Ionicons name={icon} size={18} color={focused ? c.ink : c.ink3} style={{ marginRight: 10 }} /> : null}
        <TextInput ref={ref} placeholderTextColor={c.ink3} accessibilityLabel={label} {...rest}
          onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
          style={[styles.input, { color: c.ink }, rest.multiline && { minHeight: 96, textAlignVertical: 'top' }, style]} />
        {right}
      </View>
    </View>
  );
}

// ----- States -----

/** Grey bars standing in for content that is on its way. */
export function Skeleton({ rows = 4 }: { rows?: number }) {
  const c = useColors();
  const [pulse] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const bar = (width: `${number}%`, height: number, key?: number) =>
    <View key={key} style={{ width, height, borderRadius: 6, backgroundColor: c.fill }} />;
  return (
    <Animated.View style={{ opacity: pulse, gap: 14, marginTop: 12 }} accessibilityLabel="Loading">
      {bar('30%', 12)}
      {bar('62%', 38)}
      <View style={{ height: 14 }} />
      {Array.from({ length: rows }, (_, i) => bar(i % 2 ? '72%' : '100%', 16, i))}
    </Animated.View>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ paddingVertical: 28, gap: 4 }}>
      <T v="body" dim={2}>{title}</T>
      {hint ? <T v="small" dim={3}>{hint}</T> : null}
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return <T v="small" tone="neg" accessibilityRole="alert">{message}</T>;
}

/** True once `waiting` has lasted long enough that the person deserves to be told why. */
export function useSlow(waiting: boolean, afterMs = 8000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), afterMs);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [waiting, afterMs]);
  return waiting && slow;
}

/** What to say when the server is slow to answer: it is usually the database waking up. */
export function SlowNote({ waiting }: { waiting: boolean }) {
  if (!useSlow(waiting)) return null;
  return (
    <T v="small" dim={3} accessibilityLiveRegion="polite">
      Still connecting to {API_HOST}. After a quiet spell the first answer can take up to a minute.
    </T>
  );
}

/** Shows a skeleton while the first load is under way, or the reason it failed with a retry. */
export function Pending({ state }: { state: Pick<ApiState<unknown>, 'error' | 'refresh'> }) {
  if (!state.error) return <View style={{ gap: 20 }}><Skeleton /><SlowNote waiting /></View>;
  return (
    <View style={{ paddingVertical: 40, gap: 14, alignItems: 'flex-start' }}>
      <T v="body" dim={2}>{state.error}</T>
      <Button title="Try again" kind="plain" onPress={state.refresh} />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: GUTTER },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 6 },
  stats: { flexDirection: 'row', gap: 14, paddingVertical: 16 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingVertical: 9 },
  lineValue: { flexShrink: 1, maxWidth: '62%', textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, minHeight: 56 },
  chip: { borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  chipText: { fontSize: 14, lineHeight: 18, fontWeight: '500' },
  segmented: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  button: { alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 12, paddingHorizontal: 20 },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, minHeight: 52 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12, ...NO_OUTLINE },
});
