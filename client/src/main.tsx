import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { watchFaults } from './report.ts';
import { Crash } from './ui/Crash.tsx';
import './fonts/fonts.css';
import './styles.css';

watchFaults();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
      <App />
    </Crash>
  </StrictMode>,
);
