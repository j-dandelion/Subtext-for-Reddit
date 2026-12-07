import { useEffect, useState } from 'react';
import type { ReasoningLevel, TokenUsageBucket } from '../../llm/types';
import {
  DEFAULT_SETTINGS,
  EMPTY_USAGE,
  loadSessionUsage,
  loadSettings,
  resetSessionUsage,
  saveSettings,
} from '../../storage/settings';
import type { ExtensionSettings } from '../../storage/settings';
import { applyPresetToTheme, THEME_PRESETS } from '../../theme/presets';
import { applyThemeTokensToElement } from '../../theme/tokens';
import type { BuiltinPresetId } from '../../theme/types';

const QUICK_PRESETS: BuiltinPresetId[] = [
  'native-stealth',
  'editorial-redline',
  'terminal-hud',
  'luminous-prism',
];

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [usage, setUsage] = useState<TokenUsageBucket>(EMPTY_USAGE);
  const [pageMode, setPageMode] = useState<'distilled' | 'original' | 'unavailable'>('unavailable');

  useEffect(() => {
    void (async () => {
      const [loaded, session] = await Promise.all([loadSettings(), loadSessionUsage()]);
      setSettings(loaded);
      setUsage(session);
      applyThemeTokensToElement(document.documentElement, loaded.theme);

      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (tab?.id && tab.url && /^https:\/\/(www|sh)\.reddit\.com\//.test(tab.url)) {
        try {
          const res = (await browser.tabs.sendMessage(tab.id, {
            type: 'SUBTEXT_GET_MODE',
          })) as { mode?: 'distilled' | 'original' };
          setPageMode(res?.mode ?? 'distilled');
        } catch {
          setPageMode('unavailable');
        }
      }
    })();
  }, []);

  const updateAndSave = async (next: ExtensionSettings) => {
    setSettings(next);
    applyThemeTokensToElement(document.documentElement, next.theme);
    await saveSettings(next);
  };

  const handlePresetDot = async (presetId: BuiltinPresetId) => {
    await updateAndSave({
      ...settings,
      theme: applyPresetToTheme(settings.theme, presetId),
    });
  };

  const handleReasoning = async (level: ReasoningLevel) => {
    await updateAndSave({ ...settings, reasoningLevel: level });
  };

  const handleTogglePage = async () => {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    try {
      const res = (await browser.tabs.sendMessage(tab.id, {
        type: 'SUBTEXT_TOGGLE_GLOBAL',
      })) as { mode?: 'distilled' | 'original' };
      if (res?.mode) setPageMode(res.mode);
    } catch {
      setPageMode('unavailable');
    }
  };

  const handleResetUsage = async () => {
    await resetSessionUsage();
    setUsage(EMPTY_USAGE);
  };

  const activeProviderCfg = settings.providers[settings.activeProvider];
  const activeModel = activeProviderCfg.customModelId || activeProviderCfg.model;
  const cacheRate =
    usage.itemsDistilled + usage.cacheHits > 0
      ? Math.round((usage.cacheHits / (usage.itemsDistilled + usage.cacheHits)) * 100)
      : 0;

  return (
    <div className="popup-root">
      <header className="popup-header">
        <div className="brand">
          <span className="brand-mark">S</span>
          <div>
            <div className="brand-name">Subtext</div>
            <div className="brand-sub">{activeModel}</div>
          </div>
        </div>
        <div className="theme-dots" title="Quick theme presets">
          {QUICK_PRESETS.map((id) => (
            <button
              key={id}
              type="button"
              className={`theme-dot ${settings.theme.preset === id ? 'active' : ''}`}
              style={{ background: THEME_PRESETS[id].accentColor }}
              title={THEME_PRESETS[id].label}
              onClick={() => void handlePresetDot(id)}
            />
          ))}
        </div>
      </header>

      <section className="card row-between">
        <div>
          <div className="label-title">Current Reddit Tab</div>
          <div className="label-muted">
            {pageMode === 'unavailable' ? 'Open reddit.com to toggle' : 'Instant O(1) CSS switch'}
          </div>
        </div>
        <button
          type="button"
          className="btn-accent"
          disabled={pageMode === 'unavailable'}
          onClick={() => void handleTogglePage()}
        >
          {pageMode === 'original' ? 'Original' : 'Distilled'}
        </button>
      </section>

      <section className="card">
        <div className="row-between">
          <span className="label-muted">Reasoning Effort</span>
          <span className="label-title" style={{ textTransform: 'uppercase' }}>
            {settings.reasoningLevel}
          </span>
        </div>
        <div className="seg-grid">
          {(['off', 'low', 'medium', 'high'] as ReasoningLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`seg-btn ${settings.reasoningLevel === lvl ? 'active' : ''}`}
              onClick={() => void handleReasoning(lvl)}
            >
              {lvl === 'medium' ? 'Med' : lvl.charAt(0).toUpperCase() + lvl.slice(1)}
            </button>
          ))}
        </div>
      </section>

      <section className="stats-grid">
        <div className="stat-cell">
          <div className="stat-val">{formatCompact(usage.inputTokens)}</div>
          <div className="label-muted">Input</div>
        </div>
        <div className="stat-cell">
          <div className="stat-val">{formatCompact(usage.outputTokens)}</div>
          <div className="label-muted">Output</div>
        </div>
        <div className="stat-cell">
          <div className="stat-val accent">{cacheRate}%</div>
          <div className="label-muted">Cache</div>
        </div>
      </section>

      <footer className="popup-footer">
        <button type="button" className="link-btn muted" onClick={() => void handleResetUsage()}>
          Reset stats
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            void browser.runtime
              .openOptionsPage()
              .catch(() =>
                browser.tabs.create({ url: browser.runtime.getURL('/options.html') }),
              )
              .finally(() => window.close());
          }}
        >
          Options &amp; Themes →
        </button>
      </footer>
    </div>
  );
}
