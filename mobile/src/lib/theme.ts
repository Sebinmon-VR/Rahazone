import { useColorScheme } from 'react-native';

/**
 * A restrained palette: ink on a plain background, the brand's deep navy for the one block a
 * screen is about and for the buttons, and hairlines to hold things together. Colour is kept
 * for meaning only: green for paid or profit, red for due or loss, amber for soon.
 */
export interface Colors {
  bg: string;
  /** Quiet surface for inputs, chips and replies */
  fill: string;
  line: string;
  /** Separator between rows: clearly visible, and drawn fading out at both ends */
  rule: string;
  ink: string; ink2: string; ink3: string;
  /** Text and icons on top of `ink` (primary buttons, selected chips) */
  onInk: string;
  link: string;
  pos: string; neg: string; warn: string;
  /** Chart bars; contrast against `bg` checked for both modes */
  bar: string; barBand: string;
  /** Surface of a card: the page colour in light mode, a step up from it in dark */
  card: string;
  /** Buttons, and the text or icon on top of them */
  brand: string; onBrand: string;
  /** The dark block that carries a screen's main figure, and its outline in dark mode */
  slab: string; slabLine: string;
}

const light: Colors = {
  bg: '#ffffff', fill: '#f3f4f6', line: '#e7e9ed', rule: '#c9ced6',
  ink: '#0c0e12', ink2: '#525a67', ink3: '#6d7582', onInk: '#ffffff',
  link: '#1d5fc4', pos: '#0b7a50', neg: '#c4262a', warn: '#a15c07',
  bar: '#2a78d6', barBand: '#f3f4f6',
  card: '#ffffff', brand: '#0e1726', onBrand: '#ffffff',
  slab: '#0e1726', slabLine: '#0e1726',
};

const dark: Colors = {
  bg: '#0b0d11', fill: '#181b22', line: '#262a34', rule: '#3a404d',
  ink: '#f3f5f8', ink2: '#aab1bd', ink3: '#878f9c', onInk: '#0b0d11',
  link: '#7fb2f0', pos: '#41c992', neg: '#f27878', warn: '#e9b25a',
  bar: '#5a9be6', barBand: '#181b22',
  card: '#12151b', brand: '#f3f5f8', onBrand: '#0b0d11',
  slab: '#141b2b', slabLine: '#26314a',
};

/** The brand's navy, as on the app's icon: behind the mark and under photographs. */
export const NAVY = '#0e1726';
/** The two blues of the mark's bars. */
export const SKY = '#2a78d6';
export const SKY_LIGHT = '#5a9be6';

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const useIsDark = () => useColorScheme() === 'dark';

/** Horizontal page margin shared by every screen. */
export const GUTTER = 20;
