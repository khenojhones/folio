import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { FolioProvider } from './state/folio-store';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/print.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <FolioProvider>
        <App />
      </FolioProvider>
    </StrictMode>
  );
}
