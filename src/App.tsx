import { useGraphStore } from './state/useGraphStore.ts';
import { SliceInspector } from './ui/SliceInspector.tsx';
import { ViewportCanvas } from './ui/ViewportCanvas.tsx';

export function App() {
  const prototypeUiHidden = useGraphStore((s) => s.prototypeUiHidden);
  return (
    <main style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <ViewportCanvas />
      {!prototypeUiHidden && <SliceInspector />}
    </main>
  );
}
