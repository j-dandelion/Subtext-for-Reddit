import { useEffect, useState } from 'react';
import type { ProviderId, ReasoningLevel } from '../../llm/types';
import {
  DEFAULT_SETTINGS,
  DEFAULT_SYSTEM_PROMPT,
  loadSettings,
  saveSettings,
} from '../../storage/settings';
import type { ExtensionSettings } from '../../storage/settings';
import {
  ACCENT_SWATCHES,
  applyPresetToTheme,
  DEFAULT_THEME_SETTINGS,
  THEME_PRESETS,
} from '../../theme/presets';
import { applyThemeTokensToElement } from '../../theme/tokens';
import type {
  BuiltinPresetId,
  CornerStyle,
  DistillFontFamily,
  DistillTreatment,
  InlineBadgeMode,
  PillPosition,
  PolarityMode,
  ThemeSettings,
} from '../../theme/types';

type OptionsTab = 'appearance' | 'providers' | 'prompt';

export function App() {
  const [tab, setTab] = useState<OptionsTab>('appearance');
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    void (async () => {
      const loaded = await loadSettings();
      setSettings(loaded);
      applyThemeTokensToElement(document.documentElement, loaded.theme);
    })();
  }, []);

  const persist = async (next: ExtensionSettings) => {
    setSettings(next);
    applyThemeTokensToElement(document.documentElement, next.theme);
    await saveSettings(next);
    setSavedNotice('Saved');
    window.setTimeout(() => setSavedNotice(''), 1200);
  };

  const patchTheme = (patch: Partial<ThemeSettings>, markCustom = true) => {
    const nextTheme: ThemeSettings = {
      ...settings.theme,
      ...patch,
      ...(markCustom ? { preset: 'custom' } : {}),
    };
    void persist({ ...settings, theme: nextTheme });
  };

  const t = settings.theme;
  const activeProv = settings.providers[settings.activeProvider];
  const sampleText =
    'Passive-aggressive rant about roommate that conveniently omits OP’s own mess';

  return (
    <div className="opt-shell">
      <header className="opt-header">
        <div className="opt-brand">
          <span className="opt-mark">S</span>
          <div>
            <div className="opt-title">Subtext for Reddit</div>
            <div className="opt-sub">Local BYOK settings &amp; live theme studio</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {savedNotice && <span className="save-badge">✓ {savedNotice}</span>}
          <nav className="opt-tabs">
            {(
              [
                ['appearance', 'Appearance & Theme'],
                ['providers', 'Providers & Models'],
                ['prompt', 'Prompt & Limits'],
              ] as [OptionsTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`opt-tab ${tab === key ? 'active' : ''}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {tab === 'appearance' && (
        <div className="grid-2">
          <section className="panel">
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="field-label">Built-in Presets</span>
                <button
                  type="button"
                  className="choice-btn"
                  onClick={() => void persist({ ...settings, theme: DEFAULT_THEME_SETTINGS })}
                >
                  Reset Default
                </button>
              </div>
              <div className="preset-grid">
                {(Object.keys(THEME_PRESETS) as BuiltinPresetId[]).map((id) => {
                  const p = THEME_PRESETS[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`preset-btn ${t.preset === id ? 'active' : ''}`}
                      onClick={() =>
                        void persist({ ...settings, theme: applyPresetToTheme(t, id) })
                      }
                    >
                      <div className="preset-head">
                        <span className="preset-dot" style={{ background: p.accentColor }} />
                        <span>{p.label}</span>
                      </div>
                      <div className="preset-desc">{p.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field">
              <span className="field-label">Theme Polarity</span>
              <span className="field-hint">
                Inherit Reddit’s active Dark/Light theme, or lock your own contrast polarity.
              </span>
              <div className="btn-row">
                {(
                  [
                    ['auto', 'Auto (Follow Reddit)'],
                    ['dark', 'Always Dark'],
                    ['light', 'Always Light'],
                  ] as [PolarityMode, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-btn ${t.polarity === val ? 'active' : ''}`}
                    onClick={() => patchTheme({ polarity: val }, false)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <span className="field-label">Overlay Pill Position</span>
              <span className="field-hint">
                Where the floating status &amp; Original/Distilled toggle sits on Reddit pages.
              </span>
              <div className="btn-row">
                {(
                  [
                    ['top-right', 'Top Right (Default)'],
                    ['top-left', 'Top Left'],
                    ['bottom-right', 'Bottom Right'],
                    ['bottom-left', 'Bottom Left'],
                  ] as [PillPosition, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-btn ${t.pillPosition === val ? 'active' : ''}`}
                    onClick={() => patchTheme({ pillPosition: val }, false)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <span className="field-label">Accent Color ({t.accentColor.toUpperCase()})</span>
              <div className="swatch-row">
                {ACCENT_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    className={`swatch ${t.accentColor.toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}`}
                    style={{ background: sw.hex }}
                    onClick={() => patchTheme({ accentColor: sw.hex })}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom accent color"
                  value={t.accentColor}
                  onChange={(e) => patchTheme({ accentColor: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <span className="field-label">Distilled Block Style</span>
              <div className="btn-row">
                {(
                  [
                    ['bar', 'Left Accent Bar'],
                    ['stealth', 'Ultra-Stealth Inline'],
                    ['card', 'Subtle Card'],
                    ['tint', 'Tinted Scan Strip'],
                  ] as [DistillTreatment, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-btn ${t.treatment === val ? 'active' : ''}`}
                    onClick={() => patchTheme({ treatment: val })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <span className="field-label">Typography &amp; Formatting</span>
              <div className="btn-row">
                {(
                  [
                    ['sans', 'Native Sans'],
                    ['serif', 'Editorial Serif'],
                    ['mono', 'Monospace'],
                  ] as [DistillFontFamily, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`choice-btn ${t.fontFamily === val ? 'active' : ''}`}
                    onClick={() => patchTheme({ fontFamily: val })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="btn-row" style={{ marginTop: 4 }}>
                <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={t.italicDistilled}
                    onChange={(e) => patchTheme({ italicDistilled: e.target.checked })}
                  />
                  Italicize distilled lines
                </label>
                <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={t.wrapParentheses}
                    onChange={(e) => patchTheme({ wrapParentheses: e.target.checked })}
                  />
                  Wrap in (parentheses)
                </label>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <span className="field-label">Inline Peek Control</span>
                <div className="btn-row">
                  {(
                    [
                      ['full', 'Full'],
                      ['compact', 'Compact'],
                      ['icon', 'Icon ↺'],
                    ] as [InlineBadgeMode, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`choice-btn ${t.badgeMode === val ? 'active' : ''}`}
                      onClick={() => patchTheme({ badgeMode: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="field-label">Corner Geometry</span>
                <div className="btn-row">
                  {(
                    [
                      ['pill', 'Pill'],
                      ['rounded', 'Rounded'],
                      ['sharp', 'Sharp'],
                    ] as [CornerStyle, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`choice-btn ${t.cornerStyle === val ? 'active' : ''}`}
                      onClick={() => patchTheme({ cornerStyle: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="panel">
            <span className="field-label">Live In-Page Preview</span>
            <div className="preview-card">
              <div className="field-hint">r/AmItheAsshole · u/throwaway_dishes99 · 6h ago</div>
              <div className={`preview-distilled treatment-${t.treatment}`}>
                {t.wrapParentheses ? `(${sampleText})` : sampleText}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--st-accent)', fontFamily: 'monospace' }}>
                  ● {t.badgeText}
                </span>
                <span className="choice-btn" style={{ padding: '3px 9px', fontSize: 11 }}>
                  {t.badgeMode === 'icon' ? '↺' : 'Original'}
                </span>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Custom CSS (Scoped to Shadow DOM)</span>
              <span className="field-hint">
                Optional overrides for advanced users. Applied safely inside Subtext’s Shadow DOM.
              </span>
              <textarea
                className="textarea"
                placeholder="/* e.g. :host { --st-accent: #ff4500; } */"
                value={t.customCss}
                onChange={(e) => patchTheme({ customCss: e.target.value })}
              />
            </div>
          </section>
        </div>
      )}

      {tab === 'providers' && (
        <section className="panel">
          <div className="field">
            <span className="field-label">Active Provider</span>
            <div className="btn-row">
              {(
                [
                  ['gemini', 'Google Gemini'],
                  ['openai', 'OpenAI'],
                  ['anthropic', 'Anthropic'],
                  ['custom', 'OpenAI-Compatible (OpenRouter / Groq / Ollama)'],
                ] as [ProviderId, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`choice-btn ${settings.activeProvider === id ? 'active' : ''}`}
                  onClick={() => void persist({ ...settings, activeProvider: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <span className="field-label">API Key (Local Storage Only)</span>
              <input
                type="password"
                className="input"
                placeholder="Paste provider API key…"
                value={activeProv.apiKey}
                onChange={(e) =>
                  void persist({
                    ...settings,
                    providers: {
                      ...settings.providers,
                      [settings.activeProvider]: { ...activeProv, apiKey: e.target.value },
                    },
                  })
                }
              />
            </div>
            <div className="field">
              <span className="field-label">Model ID</span>
              <input
                type="text"
                className="input"
                value={activeProv.model}
                onChange={(e) =>
                  void persist({
                    ...settings,
                    providers: {
                      ...settings.providers,
                      [settings.activeProvider]: { ...activeProv, model: e.target.value },
                    },
                  })
                }
              />
            </div>
          </div>

          {settings.activeProvider === 'custom' && (
            <div className="field">
              <span className="field-label">Custom Base URL</span>
              <input
                type="url"
                className="input"
                placeholder="https://openrouter.ai/api/v1"
                value={activeProv.baseUrl ?? ''}
                onChange={(e) =>
                  void persist({
                    ...settings,
                    providers: {
                      ...settings.providers,
                      custom: { ...activeProv, baseUrl: e.target.value },
                    },
                  })
                }
              />
            </div>
          )}

          <div className="field">
            <span className="field-label">Normalized Reasoning Effort</span>
            <div className="btn-row">
              {(['off', 'low', 'medium', 'high'] as ReasoningLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`choice-btn ${settings.reasoningLevel === lvl ? 'active' : ''}`}
                  onClick={() => void persist({ ...settings, reasoningLevel: lvl })}
                >
                  {lvl.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {tab === 'prompt' && (
        <section className="panel">
          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="field-label">System Prompt (/r/SUBREDDITNAME Meta-Satire)</span>
              <button
                type="button"
                className="choice-btn"
                onClick={() => void persist({ ...settings, systemPrompt: DEFAULT_SYSTEM_PROMPT })}
              >
                Reset to Default
              </button>
            </div>
            <textarea
              className="textarea"
              style={{ minHeight: 160 }}
              value={settings.systemPrompt}
              onChange={(e) => void persist({ ...settings, systemPrompt: e.target.value })}
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <span className="field-label">Max Comments per Click</span>
              <input
                type="number"
                className="input"
                min={5}
                max={200}
                value={settings.limits.maxThreadItems}
                onChange={(e) =>
                  void persist({
                    ...settings,
                    limits: { ...settings.limits, maxThreadItems: Number(e.target.value) || 50 },
                  })
                }
              />
            </div>
            <div className="field">
              <span className="field-label">Batch Size</span>
              <input
                type="number"
                className="input"
                min={5}
                max={50}
                value={settings.limits.batchSize}
                onChange={(e) =>
                  void persist({
                    ...settings,
                    limits: { ...settings.limits, batchSize: Number(e.target.value) || 25 },
                  })
                }
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
