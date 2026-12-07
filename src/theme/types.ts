export type ThemePresetId =
  | 'native-stealth'
  | 'stealth-minimal'
  | 'editorial-redline'
  | 'terminal-hud'
  | 'luminous-prism'
  | 'script-subtext'
  | 'custom';

export type BuiltinPresetId = Exclude<ThemePresetId, 'custom'>;

export type PolarityMode = 'auto' | 'dark' | 'light';

export type DistillTreatment = 'bar' | 'card' | 'stealth' | 'tint';

export type DistillFontFamily = 'sans' | 'serif' | 'mono';

export type InlineBadgeMode = 'full' | 'compact' | 'icon';

export type CornerStyle = 'pill' | 'rounded' | 'sharp';

export type PillPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface ThemeSettings {
  preset: ThemePresetId;
  polarity: PolarityMode;
  pillPosition: PillPosition;
  accentColor: string;
  treatment: DistillTreatment;
  fontFamily: DistillFontFamily;
  italicDistilled: boolean;
  wrapParentheses: boolean;
  badgeMode: InlineBadgeMode;
  badgeText: string;
  cornerStyle: CornerStyle;
  customCss: string;
}

export interface ThemePresetDefinition
  extends Omit<ThemeSettings, 'preset' | 'polarity' | 'pillPosition' | 'customCss'> {
  id: BuiltinPresetId;
  label: string;
  description: string;
}
