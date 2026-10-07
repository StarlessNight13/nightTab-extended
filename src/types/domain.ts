export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export type ThemeColorMode = 'theme' | 'custom';

export interface BookmarkImageFilters {
  grayscale: number;
  sepia: number;
  saturation: number;
  brightness: number;
  contrast: number;
  hueRotation: number;
  blur: number;
}

export interface BookmarkItem {
  url: string;
  display: {
    alignment: string;
    direction: 'horizontal' | 'vertical';
    order: string;
    rotate: number;
    translate: { x: number; y: number };
    gutter: number;
    name: { show: boolean; text: string; size: number };
    visual: {
      show: boolean;
      type: 'letter' | 'icon' | 'image';
      size: number;
      letter: { text: string };
      icon: { name: string; prefix: string; label: string };
      image: { url: string; filters?: BookmarkImageFilters };
      shadow: { size: number };
    };
  };
  accent: { by: ThemeColorMode; hsl: HslColor; rgb: RgbColor };
  color: { by: ThemeColorMode; hsl: HslColor; rgb: RgbColor; opacity: number };
  background: {
    show: boolean;
    type: 'image' | 'video';
    opacity: number;
    image: { url: string };
    video: { url: string };
  };
  border: number;
  shape: { wide: boolean; tall: boolean };
  timestamp: number | null;
}

export interface BookmarkGroup {
  name: { text: string; show: boolean };
  collapse: boolean;
  toolbar: {
    size?: number;
    openAll: { show: boolean };
    collapse: { show: boolean };
  };
  items: BookmarkItem[];
}

export interface ColorRangeSettings {
  range: { primary: { h: number; s: number } };
  contrast: { start: number; end: number };
  shades: number;
}

export interface ThemeAccentSettings {
  hsl: HslColor;
  rgb: RgbColor;
  random: { active: boolean; style: string };
  cycle: { active: boolean; speed: number; step: number };
}

export interface ThemeFontSettings {
  display: { name: string; weight: number; style: string };
  ui: { name: string; weight: number; style: string };
}

export interface ThemeVignetteSettings {
  opacity: number;
  start: number;
  end: number;
}

export interface ThemeImageSettings {
  source: string;
  url: string;
  upload: { name: string; data: string };
  blur: number;
  grayscale: number;
  scale: number;
  accent: number;
  opacity: number;
  vignette: ThemeVignetteSettings;
}

export interface ThemeVideoSettings {
  url: string;
  blur: number;
  grayscale: number;
  scale: number;
  accent: number;
  opacity: number;
  vignette: ThemeVignetteSettings;
}

export interface ThemeSettingsBase {
  color: ColorRangeSettings;
  accent: ThemeAccentSettings;
  font: ThemeFontSettings;
  background: {
    type: 'theme' | 'accent' | 'color' | 'gradient' | 'image' | 'video';
    color: { hsl: HslColor; rgb: RgbColor };
    gradient: {
      angle: number;
      start: { hsl: HslColor; rgb: RgbColor };
      end: { hsl: HslColor; rgb: RgbColor };
    };
    image: ThemeImageSettings;
    video: ThemeVideoSettings;
  };
  opacity: { general: number };
  layout: {
    color: { by: ThemeColorMode; hsl: HslColor; rgb: RgbColor; blur: number; opacity: number };
    divider: { size: number };
  };
  header: {
    color: { by: ThemeColorMode; hsl: HslColor; rgb: RgbColor; opacity: number };
    search: { opacity: number };
  };
  bookmark: {
    color: { by: ThemeColorMode; hsl: HslColor; rgb: RgbColor; opacity: number };
    item: { border: number; opacity: number };
  };
  group: { toolbar: { opacity: number } };
  toolbar: { opacity: number };
  style: 'dark' | 'light' | 'system';
  radius: number;
  shadow: number;
  shade: { opacity: number; blur: number };
}

export interface ThemePreset extends Omit<ThemeSettingsBase, 'color' | 'accent'> {
  name: string;
  color: Omit<ColorRangeSettings, 'shades'> & { shades?: number };
  accent: Omit<ThemeAccentSettings, 'random' | 'cycle'> & {
    random?: ThemeAccentSettings['random'];
    cycle?: ThemeAccentSettings['cycle'];
  };
}

export interface ThemeSettings extends ThemeSettingsBase {
  custom: { all: ThemePreset[]; edit: boolean };
}

export interface LayoutSettings {
  area: {
    header: { width: number; justify: string };
    bookmark: { width: number; justify: string };
  };
  alignment: string;
  order: 'header-bookmark' | 'bookmark-header';
  direction: 'horizontal' | 'vertical';
  size: number;
  width: number;
  padding: number;
  gutter: number;
  breakpoint: string;
  scrollbar: 'auto' | 'thin' | 'none';
  title: string;
  favicon: string;
  overscroll: { active: boolean; unblur: boolean };
}

export interface HeaderSettings {
  item: { justify: string };
  greeting: { show: boolean; type: string; custom: string; name: string; size: number; newLine: boolean };
  transitional: { show: boolean; type: string; size: number; newLine: boolean };
  clock: {
    hour: { show: boolean; display: string };
    minute: { show: boolean; display: string };
    second: { show: boolean; display: string };
    separator: { show: boolean; text: string };
    meridiem: { show: boolean };
    hour24: { show: boolean };
    size: number;
    newLine: boolean;
  };
  date: {
    day: { show: boolean; display: string; weekStart: string; length: string };
    date: { show: boolean; display: string; ordinal: boolean };
    month: { show: boolean; display: string; length: string; ordinal: boolean };
    year: { show: boolean; display: string };
    separator: { show: boolean; text: string };
    format: string;
    size: number;
    newLine: boolean;
  };
  search: {
    show: boolean;
    width: { by: 'auto' | 'custom'; size: number };
    engine: { selected: string; custom: { name: string; url: string; queryName: string } };
    text: { justify: string };
    size: number;
    newLine: boolean;
    newTab: boolean;
  };
  order: string[];
  edit: boolean;
}

export interface ApplicationState {
  language: string;
  layout: LayoutSettings;
  header: HeaderSettings;
  bookmark: {
    size: number;
    url: { show: boolean };
    line: { show: boolean };
    shadow: { show: boolean };
    hoverScale: { show: boolean };
    orientation: 'top' | 'bottom';
    style: 'block' | 'list';
    newTab: boolean;
    edit: boolean;
    add: boolean;
    show: boolean;
  };
  group: {
    area: { justify: string };
    order: 'header-body' | 'body-header';
    name: { size: number };
    toolbar: { size: number };
    edit: boolean;
    add: boolean;
  };
  toolbar: {
    location: 'corner' | 'header';
    position: string;
    size: number;
    accent: { show: boolean };
    add: { show: boolean };
    edit: { show: boolean };
    newLine: boolean;
  };
  theme: ThemeSettings;
  search: boolean;
  modal: boolean;
  menu: boolean;
}

export interface PersistedSnapshot {
  nightTab: true;
  version: number;
  state: ApplicationState;
  bookmark: BookmarkGroup[];
}
