import type { DistillFontFamily, CornerStyle, ThemeSettings } from './types';

export interface ResolvedThemeTokens {
  '--st-surface': string;
  '--st-surface-subtle': string;
  '--st-border': string;
  '--st-text': string;
  '--st-text-muted': string;
  '--st-accent': string;
  '--st-accent-bg': string;
  '--st-accent-bg-strong': string;
  '--st-accent-border': string;
  '--st-font-distilled': string;
  '--st-font-style': 'italic' | 'normal';
  '--st-radius-box': string;
  '--st-radius-control': string;
}

const FONT_STACKS: Record<DistillFontFamily, string> = {
  sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

const CORNER_RADII: Record<CornerStyle, { box: string; control: string }> = {
  pill: { box: '10px', control: '9999px' },
  rounded: { box: '6px', control: '6px' },
  sharp: { box: '2px', control: '2px' },
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(255, 69, 0, ${alpha})`;
  }
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Detects modern Reddit's active light/dark polarity from document root classes
 * with a fallback to the browser's prefers-color-scheme media query.
 */
export function detectHostPolarity(doc: Document = document): 'dark' | 'light' {
  const root = doc.documentElement;
  if (root.classList.contains('theme-dark') || root.dataset.theme === 'dark') {
    return 'dark';
  }
  if (root.classList.contains('theme-light') || root.dataset.theme === 'light') {
    return 'light';
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function resolveEffectivePolarity(
  theme: ThemeSettings,
  hostPolarity: 'dark' | 'light',
): 'dark' | 'light' {
  return theme.polarity === 'auto' ? hostPolarity : theme.polarity;
}

export function computeThemeTokens(
  theme: ThemeSettings,
  hostPolarity: 'dark' | 'light',
): ResolvedThemeTokens {
  const effective = resolveEffectivePolarity(theme, hostPolarity);
  const isDark = effective === 'dark';
  const radii = CORNER_RADII[theme.cornerStyle];

  return {
    '--st-surface': isDark ? '#161B1F' : '#FFFFFF',
    '--st-surface-subtle': isDark ? '#1D2429' : '#F2F4F5',
    '--st-border': isDark ? '#2E383E' : '#D5DCE0',
    '--st-text': isDark ? '#F2F4F5' : '#15191C',
    '--st-text-muted': isDark ? '#8BA2AD' : '#5C6F78',
    '--st-accent': theme.accentColor,
    '--st-accent-bg': hexToRgba(theme.accentColor, isDark ? 0.12 : 0.08),
    '--st-accent-bg-strong': hexToRgba(theme.accentColor, isDark ? 0.22 : 0.14),
    '--st-accent-border': hexToRgba(theme.accentColor, isDark ? 0.45 : 0.4),
    '--st-font-distilled': FONT_STACKS[theme.fontFamily],
    '--st-font-style': theme.italicDistilled ? 'italic' : 'normal',
    '--st-radius-box': radii.box,
    '--st-radius-control': radii.control,
  };
}

export function applyThemeTokensToElement(
  el: HTMLElement,
  theme: ThemeSettings,
  hostPolarity: 'dark' | 'light' = detectHostPolarity(),
): void {
  const tokens = computeThemeTokens(theme, hostPolarity);
  for (const [key, value] of Object.entries(tokens)) {
    el.style.setProperty(key, value);
  }
  el.dataset.subtextPolarity = resolveEffectivePolarity(theme, hostPolarity);
  el.dataset.subtextTreatment = theme.treatment;
}
