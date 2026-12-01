import { SliceInspector } from './ui/SliceInspector.tsx';
import { ViewportCanvas } from './ui/ViewportCanvas.tsx';

export function App() {
  return (
    <main style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <ViewportCanvas />
      <SliceInspector />
    </main>
  );
}
