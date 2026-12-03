import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../styles/tokens.css';
import { OctilinearPrototypeApp } from './OctilinearPrototypeApp.tsx';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element in prototype-routing.html');
}

createRoot(rootEl).render(
  <StrictMode>
    <OctilinearPrototypeApp />
  </StrictMode>,
);
