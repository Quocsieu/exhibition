import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';

const DynamicExhibitionPage = lazy(() =>
  import('./pages/DynamicExhibitionPage').then((m) => ({ default: m.DynamicExhibitionPage }))
);
const AdminV28Page = lazy(() =>
  import('./pages/AdminV28Page').then((m) => ({ default: m.AdminV28Page }))
);
const BoothLiveRoomPage = lazy(() =>
  import('./pages/BoothLiveRoomPage').then((m) => ({ default: m.BoothLiveRoomPage }))
);
const BoothOrdersPortalPage = lazy(() =>
  import('./pages/BoothOrdersPortalPage').then((m) => ({ default: m.BoothOrdersPortalPage }))
);

const RouteLoadingFallback: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      width: '100vw',
      height: '100dvh',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(160deg, #003d82 0%, #0f172a 100%)',
      color: '#f8fafc',
      fontFamily: 'system-ui, sans-serif',
    }}
  >
    <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.01em' }}>
      Đang tải Triển Lãm 3D...
    </div>
    <div style={{ fontSize: 13, color: '#bae6fd' }}>
      Đang chuẩn bị không gian triển lãm 3D
    </div>
  </div>
);

interface ParsedRoute {
  view: 'admin_v28' | 'dynamic' | 'live_room' | 'booth_orders';
  liveBoothId?: string | null;
}

function parseCurrentLocation(): ParsedRoute {
  const hash = (window.location.hash || '').trim();
  const pathname = (window.location.pathname || '/').trim();

  // 0.0 Booth Orders Portal (/booth-orders, #/booth-orders)
  if (/^#\/?booth-orders\/?$/i.test(hash) || /^\/booth-orders\/?$/i.test(pathname)) {
    return { view: 'booth_orders' };
  }

  // 0. Per-Booth Livestream Room (/live/:boothId, #/live/:boothId)
  const liveHashMatch = hash.match(/^#\/?live\/([^/?#]+)\/?$/i);
  if (liveHashMatch) {
    return { view: 'live_room', liveBoothId: decodeURIComponent(liveHashMatch[1]) };
  }
  const livePathMatch = pathname.match(/^\/live\/([^/?#]+)\/?$/i);
  if (livePathMatch) {
    return { view: 'live_room', liveBoothId: decodeURIComponent(livePathMatch[1]) };
  }

  // 1. Primary V28 Admin Portal (also captures legacy /v27/admin & /admin/booths URLs cleanly)
  if (
    /^#\/?(?:v27\/)?admin(?:\/.*)?$/i.test(hash) ||
    hash === '#admin' ||
    hash === '#dashboard' ||
    /^\/(?:v27\/)?admin(?:\/.*)?$/i.test(pathname)
  ) {
    return { view: 'admin_v28' };
  }

  // 2. Primary V28 Dynamic Exhibition World (default `/` and legacy `/v27`)
  return { view: 'dynamic' };
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<ParsedRoute>(() => parseCurrentLocation());

  useEffect(() => {
    const syncRoute = () => {
      setRoute(parseCurrentLocation());
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const openAdminV28 = useCallback(() => {
    window.history.pushState({}, '', '/admin');
    window.location.hash = '';
    setRoute({ view: 'admin_v28' });
  }, []);

  const openDynamicWorld = useCallback(() => {
    window.history.pushState({}, '', '/');
    window.location.hash = '';
    setRoute({ view: 'dynamic' });
  }, []);

  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      {route.view === 'booth_orders' ? (
        <BoothOrdersPortalPage />
      ) : route.view === 'live_room' && route.liveBoothId ? (
        <BoothLiveRoomPage boothId={route.liveBoothId} onBackToExpo={openDynamicWorld} />
      ) : route.view === 'admin_v28' ? (
        <AdminV28Page onOpenDynamicWorld={openDynamicWorld} />
      ) : (
        <DynamicExhibitionPage onOpenAdmin={openAdminV28} />
      )}
    </Suspense>
  );
};

export default App;
