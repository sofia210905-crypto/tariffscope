import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppProfiler, RenderStatsPanel } from './components/RenderStats';
import { AppStateProvider } from './context/AppState';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AppProfiler>
          <AppStateProvider>
            <App />
          </AppStateProvider>
        </AppProfiler>
      </BrowserRouter>
      {/* панель замера ре-рендеров (только npm run dev, включается ?debug=1) — вне AppProfiler */}
      <RenderStatsPanel />
    </ErrorBoundary>
  </StrictMode>,
);
