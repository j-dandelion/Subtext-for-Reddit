import react from '@vitejs/plugin-react';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  vite: () => ({
    plugins: [react()],
  }),
  manifest: {
    name: 'Subtext for Reddit',
    short_name: 'Subtext',
    description:
      'Boil posts and comments down to their essence. On-demand, /r/SUBREDDITNAME-style meta satire for modern Reddit. Bring your own API key.',
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    permissions: ['storage'],
    host_permissions: [
      'https://www.reddit.com/*',
      'https://sh.reddit.com/*',
      'https://i.redd.it/*',
      'https://preview.redd.it/*',
      'https://api.openai.com/*',
      'https://api.anthropic.com/*',
      'https://generativelanguage.googleapis.com/*',
    ],
    optional_host_permissions: [
      'https://*/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    commands: {
      'toggle-distilled': {
        suggested_key: {
          default: 'Alt+Shift+D',
        },
        description: 'Toggle all distilled items on the current Reddit tab between Distilled and Original',
      },
    },
    browser_specific_settings: {
      gecko: {
        id: 'subtext-for-reddit@local.dev',
        strict_min_version: '121.0',
      },
    },
  },
});
