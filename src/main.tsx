import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  return <main>Graph World</main>;
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
