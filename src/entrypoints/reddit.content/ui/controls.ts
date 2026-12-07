import type { PillPosition } from '../../../theme/types';

export interface FloatingPillController {
  setIdle(distilledCount: number, mode: 'distilled' | 'original'): void;
  setProgress(completed: number, total: number): void;
  setError(message: string): void;
  setPosition(position: PillPosition): void;
  destroy(): void;
}

const PILL_HOST_ID = 'subtext-floating-pill-host';

function computeHeaderOffset(): number {
  const header = document.querySelector<HTMLElement>(
    'reddit-header-large, shreddit-app header, header[role="banner"], header',
  );
  if (header) {
    const rect = header.getBoundingClientRect();
    if (rect.bottom >= 40 && rect.bottom <= 120) {
      return Math.round(rect.bottom + 10);
    }
  }
  return 66;
}

function applyHostPosition(host: HTMLElement, position: PillPosition): void {
  host.style.top = '';
  host.style.right = '';
  host.style.bottom = '';
  host.style.left = '';

  const topOffset = `${computeHeaderOffset()}px`;
  if (position === 'top-right') {
    host.style.top = topOffset;
    host.style.right = '20px';
  } else if (position === 'top-left') {
    host.style.top = topOffset;
    host.style.left = '20px';
  } else if (position === 'bottom-left') {
    host.style.bottom = '18px';
    host.style.left = '20px';
  } else {
    host.style.bottom = '18px';
    host.style.right = '20px';
  }
}

export function createFloatingPill(handlers: {
  initialPosition: PillPosition;
  onToggleGlobal: () => void;
  onCancel: () => void;
  onDistillVisible?: () => void;
}): FloatingPillController {
  document.getElementById(PILL_HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = PILL_HOST_ID;
  host.style.position = 'fixed';
  host.style.zIndex = '2147483640';
  applyHostPosition(host, handlers.initialPosition);

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 7px 12px;
      background: var(--st-surface, #161b1f);
      color: var(--st-text, #f2f4f5);
      border: 1px solid var(--st-border, #2e383e);
      border-radius: var(--st-radius-control, 9999px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 12px;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: var(--st-accent, #ff4500);
      flex-shrink: 0;
    }
    .btn {
      background: var(--st-accent, #ff4500);
      color: #fff;
      border: none;
      border-radius: var(--st-radius-control, 9999px);
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-ghost {
      background: var(--st-surface-subtle, #1d2429);
      color: var(--st-text, #f2f4f5);
      border: 1px solid var(--st-border, #2e383e);
    }
    .err {
      color: #f87171;
      max-width: 260px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `;

  const container = document.createElement('div');
  container.className = 'pill';
  shadow.append(style, container);
  document.body.appendChild(host);

  const renderIdle = (count: number, mode: 'distilled' | 'original') => {
    container.textContent = '';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const label = document.createElement('span');

    if (count > 0) {
      label.textContent = mode === 'distilled' ? `Subtext · ${count} distilled` : 'Showing Original';
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn';
      toggleBtn.textContent = mode === 'distilled' ? 'Show Original' : 'Show Distilled';
      toggleBtn.addEventListener('click', handlers.onToggleGlobal);
      container.append(dot, label, toggleBtn);
    } else if (handlers.onDistillVisible) {
      label.textContent = 'Subtext';
      const runBtn = document.createElement('button');
      runBtn.type = 'button';
      runBtn.className = 'btn';
      runBtn.textContent = 'Distill visible';
      runBtn.addEventListener('click', handlers.onDistillVisible);
      container.append(dot, label, runBtn);
    } else {
      label.textContent = 'Subtext ready';
      container.append(dot, label);
    }
  };

  renderIdle(0, 'distilled');

  return {
    setIdle: renderIdle,
    setProgress(completed: number, total: number) {
      container.textContent = '';
      const dot = document.createElement('span');
      dot.className = 'dot';
      const label = document.createElement('span');
      label.textContent = `Distilling ${completed} / ${total}…`;
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', handlers.onCancel);
      container.append(dot, label, cancelBtn);
    },
    setError(message: string) {
      container.textContent = '';
      const err = document.createElement('span');
      err.className = 'err';
      err.title = message;
      err.textContent = message;
      container.append(err);
    },
    setPosition(position: PillPosition) {
      applyHostPosition(host, position);
    },
    destroy() {
      host.remove();
    },
  };
}

/**
 * Creates a compact trigger pill styled with CSS custom properties (`--st-*`)
 * so it looks consistent whether mounted in Light DOM or inside `<shreddit-post>`'s Shadow DOM.
 */
export function createTriggerPill(label: string, onClick: (ev: MouseEvent) => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'subtext-btn subtext-trigger';
  btn.textContent = label;
  btn.style.cssText = [
    'display: inline-flex',
    'align-items: center',
    'gap: 5px',
    'height: 28px',
    'padding: 0 10px',
    'margin-left: 6px',
    'background: var(--st-surface-subtle, rgba(255, 255, 255, 0.06))',
    'color: var(--st-text-muted, #8ba2ad)',
    'border: 1px solid var(--st-border, rgba(255, 255, 255, 0.14))',
    'border-radius: var(--st-radius-control, 9999px)',
    'font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    'font-size: 12px',
    'font-weight: 600',
    'line-height: 1',
    'white-space: nowrap',
    'flex-shrink: 0',
    'cursor: pointer',
  ].join('; ');

  btn.addEventListener('mouseenter', () => {
    btn.style.color = 'var(--st-text, #f2f4f5)';
    btn.style.borderColor = 'var(--st-accent-border, rgba(255, 69, 0, 0.5))';
  });
  btn.addEventListener('mouseleave', () => {
    btn.style.color = 'var(--st-text-muted, #8ba2ad)';
    btn.style.borderColor = 'var(--st-border, rgba(255, 255, 255, 0.14))';
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    onClick(e);
  });
  return btn;
}
