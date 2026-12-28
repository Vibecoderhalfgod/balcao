import { mountReception } from './reception.tsx';

mountReception(document.getElementById('app')!, {
  fetch: (path, init) => fetch(path, { ...init, signal: AbortSignal.timeout(20_000) }),
});
