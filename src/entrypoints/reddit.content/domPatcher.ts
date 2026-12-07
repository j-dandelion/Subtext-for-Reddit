import type { ThemeSettings } from '../../theme/types';

const STYLE_ELEMENT_ID = 'subtext-injected-styles';

/**
 * Injects the base non-destructive stylesheet once per document.
 * Global mode switching flips `document.documentElement.dataset.subtextMode` in O(1) CSS.
 */
export function ensureBaseStylesheet(): void {
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    /* Non-destructive hide when in distilled mode (unless individually peeked) */
    html[data-subtext-mode="distilled"] [data-subtext-hidden="true"]:not([data-subtext-peek="original"]) {
      display: none !important;
    }

    /* When global mode is original, hide distilled overlays */
    html[data-subtext-mode="original"] .subtext-node {
      display: none !important;
    }

    /* When an individual item is toggled to original, hide its sibling distilled block */
    .subtext-node[data-subtext-item-state="original"] {
      display: none !important;
    }

    .subtext-node {
      position: relative;
      z-index: 3;
      pointer-events: auto;
      margin: 6px 0 8px;
      color: var(--st-text, inherit);
      font-family: var(--st-font-distilled, inherit);
      font-style: var(--st-font-style, normal);
      font-size: 14px;
      line-height: 1.5;
      transition: opacity 0.15s ease;
    }

    .subtext-node[data-subtext-slot="title"] {
      margin: 6px 0;
      font-size: 1.125rem;
      font-weight: 650;
      line-height: 1.35;
      letter-spacing: -0.01em;
    }

    html[data-subtext-treatment="bar"] .subtext-node {
      background: var(--st-accent-bg, rgba(255, 69, 0, 0.08));
      border-left: 2.5px solid var(--st-accent, #ff4500);
      border-radius: 0 var(--st-radius-box, 10px) var(--st-radius-box, 10px) 0;
      padding: 8px 12px;
    }

    html[data-subtext-treatment="card"] .subtext-node {
      background: var(--st-surface-subtle, #1d2429);
      border: 1px solid var(--st-accent-border, rgba(255, 69, 0, 0.4));
      border-radius: var(--st-radius-box, 10px);
      padding: 8px 12px;
    }

    html[data-subtext-treatment="tint"] .subtext-node {
      background: var(--st-accent-bg-strong, rgba(255, 69, 0, 0.16));
      border: 1px solid var(--st-accent-border, rgba(255, 69, 0, 0.4));
      border-left: 3px solid var(--st-accent, #ff4500);
      border-radius: var(--st-radius-box, 10px);
      padding: 8px 12px;
    }

    html[data-subtext-treatment="stealth"] .subtext-node {
      background: transparent;
      padding: 2px 0;
    }

    .subtext-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-style: normal;
      font-size: 11px;
      line-height: 1;
    }

    .subtext-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--st-accent, #ff4500);
    }

    .subtext-dot {
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      background: var(--st-accent, #ff4500);
      display: inline-block;
    }

    .subtext-btn {
      position: relative;
      z-index: 3;
      pointer-events: auto;
      appearance: none;
      -webkit-appearance: none;
      display: inline-flex !important;
      align-items: center;
      justify-content: center;
      height: 22px;
      min-height: 22px;
      box-sizing: border-box;
      margin: 0 !important;
      background: var(--st-surface-subtle, #1d2429);
      color: var(--st-text-muted, #8ba2ad);
      border: 1px solid var(--st-border, #2e383e);
      border-radius: var(--st-radius-control, 9999px);
      padding: 0 9px !important;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 11px;
      font-weight: 600;
      line-height: normal !important;
      vertical-align: middle;
      cursor: pointer;
    }

    .subtext-btn-icon {
      width: 22px;
      padding: 0 !important;
      font-size: 12px;
    }

    .subtext-btn:hover {
      color: var(--st-text, #f2f4f5);
      border-color: var(--st-accent-border, rgba(255, 69, 0, 0.45));
    }

    .subtext-peek-return {
      position: relative;
      z-index: 3;
      pointer-events: auto;
      display: none;
      margin: 4px 0;
    }

    html[data-subtext-mode="distilled"] [data-subtext-peek="original"] + .subtext-node + .subtext-peek-return {
      display: inline-flex;
    }

    .subtext-pending-bar {
      height: 12px;
      width: 72%;
      border-radius: 6px;
      background: linear-gradient(90deg, rgba(128,128,128,0.14) 25%, rgba(128,128,128,0.3) 50%, rgba(128,128,128,0.14) 75%);
      background-size: 200% 100%;
      animation: subtextShimmer 1.2s infinite linear;
    }

    @keyframes subtextShimmer {
      0% { background-position: -200% 0; }
      100% { background-position: 200% 0; }
    }
  `;
  document.head.appendChild(style);
}

/**
 * Mirrors any named Web Component `slot` attribute (e.g. `slot="title"`, `slot="text-body"`,
 * `slot="comment"`) from the original Reddit element onto our sibling node so `<shreddit-post>`
 * and `<shreddit-comment>` project it into the exact same slot rather than the default body slot.
 */
function mirrorSlotAttribute(sourceEl: HTMLElement, destEl: HTMLElement): void {
  const slotName = sourceEl.getAttribute('slot');
  if (slotName) {
    destEl.setAttribute('slot', slotName);
    destEl.dataset.subtextSlot = slotName;
  }
}

/**
 * Finds or creates the single `.subtext-node` sibling immediately after `targetEl`,
 * removing any stray duplicate `.subtext-node` siblings if present.
 */
function getOrCreateSubtextNode(targetEl: HTMLElement, id: string): HTMLElement {
  let node = targetEl.nextElementSibling as HTMLElement | null;
  if (!node || !node.classList.contains('subtext-node')) {
    node = document.createElement('div');
    node.className = 'subtext-node';
    targetEl.insertAdjacentElement('afterend', node);
  }
  node.dataset.subtextId = id;
  mirrorSlotAttribute(targetEl, node);

  // Defensive cleanup: remove any accidental extra `.subtext-node` siblings right after `node`
  let cursor = node.nextElementSibling as HTMLElement | null;
  while (cursor && cursor.classList.contains('subtext-node')) {
    const toRemove = cursor;
    cursor = cursor.nextElementSibling as HTMLElement | null;
    toRemove.remove();
  }
  return node;
}

/**
 * Marks a target Reddit node as pending distillation without duplicating `.subtext-node`.
 */
export function markPending(targetEl: HTMLElement, id: string): void {
  const node = getOrCreateSubtextNode(targetEl, id);
  node.dataset.subtextPending = 'true';
  node.textContent = '';
  const shimmer = document.createElement('div');
  shimmer.className = 'subtext-pending-bar';
  node.appendChild(shimmer);
}

/**
 * Non-destructively replaces a Reddit text element with a single-line distilled block.
 * Strictly uses `textContent` (never `innerHTML`) to prevent XSS from adversarial Reddit comments.
 */
export function patchDistilledItem(
  targetEl: HTMLElement,
  id: string,
  distilledText: string,
  theme: ThemeSettings,
  onRedistill: () => void,
): void {
  ensureBaseStylesheet();
  targetEl.dataset.subtextHidden = 'true';
  targetEl.dataset.subtextPatched = 'true';
  delete targetEl.dataset.subtextPeek;

  const node = getOrCreateSubtextNode(targetEl, id);
  delete node.dataset.subtextPending;
  delete node.dataset.subtextItemState;
  node.textContent = '';

  const textEl = document.createElement('div');
  textEl.textContent = theme.wrapParentheses ? `(${distilledText})` : distilledText;
  node.appendChild(textEl);

  const meta = document.createElement('div');
  meta.className = 'subtext-meta';

  const badge = document.createElement('span');
  badge.className = 'subtext-badge';
  if (theme.badgeMode === 'full') {
    const dot = document.createElement('span');
    dot.className = 'subtext-dot';
    const label = document.createElement('span');
    label.textContent = theme.badgeText || 'subtext';
    badge.append(dot, label);
  }

  const actions = document.createElement('span');
  actions.style.display = 'inline-flex';
  actions.style.gap = '4px';

  const peekBtn = document.createElement('button');
  peekBtn.type = 'button';
  peekBtn.className = theme.badgeMode === 'icon' ? 'subtext-btn subtext-btn-icon' : 'subtext-btn';
  peekBtn.textContent = theme.badgeMode === 'icon' ? '↺' : 'Original';
  peekBtn.title = 'Peek original text';
  peekBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    targetEl.dataset.subtextPeek = 'original';
    node.dataset.subtextItemState = 'original';
  });

  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'subtext-btn subtext-btn-icon';
  retryBtn.textContent = '↻';
  retryBtn.title = 'Re-distill (bypass cache)';
  retryBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onRedistill();
  });

  actions.append(peekBtn, retryBtn);
  meta.append(badge, actions);
  node.appendChild(meta);

  // Ensure a subtle "Show distilled" return button exists right after the distilled node
  let returnWrap = node.nextElementSibling as HTMLElement | null;
  if (!returnWrap || !returnWrap.classList.contains('subtext-peek-return')) {
    returnWrap = document.createElement('div');
    returnWrap.className = 'subtext-peek-return';
    mirrorSlotAttribute(targetEl, returnWrap);
    const returnBtn = document.createElement('button');
    returnBtn.type = 'button';
    returnBtn.className = 'subtext-btn';
    returnBtn.textContent = 'Show distilled';
    returnBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      delete targetEl.dataset.subtextPeek;
      delete node.dataset.subtextItemState;
    });
    returnWrap.appendChild(returnBtn);
    node.insertAdjacentElement('afterend', returnWrap);
  }
}

export function revertPending(targetEl: HTMLElement, _id: string): void {
  const node = targetEl.nextElementSibling as HTMLElement | null;
  if (node && node.classList.contains('subtext-node') && node.dataset.subtextPending === 'true') {
    node.remove();
    delete targetEl.dataset.subtextHidden;
    delete targetEl.dataset.subtextPatched;
  }
}
