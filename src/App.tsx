import React, { useMemo } from 'react';
import { DashboardPage } from './components/DashboardPage';
import { DigitalCardPage } from './components/DigitalCardPage';
import { LiveMonitorPage } from './components/LiveMonitorPage';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ToastProvider } from './components/ToastProvider';

type PageRoute =
  | { mode: 'card'; id: string }
  | { mode: 'monitor' }
  | { mode: 'dashboard' };

function resolveRouteFromUrl(): PageRoute {
  const params = new URLSearchParams(window.location.search);
  const idParam = params.get('id')?.trim();
  if (idParam) {
    return { mode: 'card', id: idParam };
  }
  const modeParam = params.get('mode')?.trim().toLowerCase();
  if (modeParam === 'monitor') {
    return { mode: 'monitor' };
  }
  return { mode: 'dashboard' };
}

export default function App() {
  const route = useMemo(() => resolveRouteFromUrl(), []);

  return (
    <ToastProvider>
      {route.mode === 'card' && <DigitalCardPage participantId={route.id} />}
      {route.mode === 'monitor' && <LiveMonitorPage />}
      {route.mode === 'dashboard' && <DashboardPage />}
      <OfflineIndicator />
    </ToastProvider>
  );
}
