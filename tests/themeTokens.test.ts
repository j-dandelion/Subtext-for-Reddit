import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyPresetToTheme, DEFAULT_THEME_SETTINGS } from '../src/theme/presets.ts';
import { computeThemeTokens, resolveEffectivePolarity } from '../src/theme/tokens.ts';

describe('Native Stealth Theme Tokens', () => {
  it('follows host Reddit polarity when polarity is auto, and overrides when locked', () => {
    assert.equal(resolveEffectivePolarity(DEFAULT_THEME_SETTINGS, 'dark'), 'dark');
    assert.equal(resolveEffectivePolarity(DEFAULT_THEME_SETTINGS, 'light'), 'light');
    assert.equal(
      resolveEffectivePolarity({ ...DEFAULT_THEME_SETTINGS, polarity: 'dark' }, 'light'),
      'dark',
    );
    assert.equal(
      resolveEffectivePolarity({ ...DEFAULT_THEME_SETTINGS, polarity: 'light' }, 'dark'),
      'light',
    );
  });

  it('generates expected --st-* tokens for Editorial preset', () => {
    const editorial = applyPresetToTheme(DEFAULT_THEME_SETTINGS, 'editorial-redline');
    const tokens = computeThemeTokens(editorial, 'light');
    assert.equal(tokens['--st-accent'], '#C8322B');
    assert.equal(tokens['--st-font-style'], 'italic');
    assert.equal(tokens['--st-radius-control'], '2px');
    assert.equal(tokens['--st-surface'], '#FFFFFF');
  });
});
