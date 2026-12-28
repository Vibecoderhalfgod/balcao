// The file that a website loads: <script src="https://…/widget.js" defer></script>
import css from './style.css';
import { mount, type Widget } from './widget.tsx';

declare global {
  interface Window {
    Balcao?: Widget;
  }
}
const script = document.currentScript as HTMLScriptElement | null;
const server = script?.dataset.server ?? (script ? new URL(script.src).origin : location.origin);
const start = () => {
  window.Balcao ??= mount({
    css,
    launcher: script?.dataset.launcher === 'off' ? null : script?.dataset.launcher,
    fetch: (path, init) => fetch(server + path, { ...init, signal: AbortSignal.timeout(45_000) }),
  });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
