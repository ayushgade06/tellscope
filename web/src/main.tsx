import './styles.css';
import { Tooltip } from 'radix-ui';
import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { loadBacktest, loadCore, loadManifest } from './data/load';
import { buildData, DataProvider, type Data } from './data/store';
import { Dossier } from './screens/Dossier';
import { Matchup } from './screens/Matchup';
import { Method } from './screens/Method';
import { NotFound } from './screens/NotFound';
import { Prep } from './screens/Prep';
import { SelfScout } from './screens/SelfScout';
import { Series } from './screens/Series';
import { EvidenceProvider } from './ui/Evidence';
import { Button, Skeleton } from './ui/kit';
import { Logo, Shell } from './ui/Shell';

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Matchup /> },
      { path: '/dossier/:us/:them', element: <Dossier /> },
      { path: '/series/:us/:them', element: <Series /> },
      { path: '/prep/:us/:them', element: <Prep /> },
      { path: '/self/:team', element: <SelfScout /> },
      { path: '/method', element: <Method /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

function Boot({ children }: { children: (d: Data) => ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setError(null);
    Promise.all([loadManifest(), loadCore(), loadBacktest().catch(() => null)])
      .then(([m, c, b]) => setData(buildData(c, m, b)))
      .catch(setError);
  }, [attempt]);
  if (error)
    return (
      <div className="slate-dust grid min-h-dvh place-items-center p-6">
        <div role="alert" className="flex max-w-lg flex-col gap-4 rounded-md border border-bad/40 bg-surface p-6">
          <Logo className="text-2xl" />
          <h1 className="text-3xl font-semibold">The data build is missing or out of date</h1>
          <p className="text-muted">{error.message} Rebuild the artifacts with <code className="font-mono text-ink">uv run tells all</code> (see README, “Run it locally”), then retry.</p>
          <div><Button variant="primary" onClick={() => setAttempt((a) => a + 1)}>Retry</Button></div>
        </div>
      </div>
    );
  if (!data)
    return (
      <div className="slate-dust flex min-h-dvh flex-col items-center justify-center gap-5" aria-busy="true">
        <Logo className="text-4xl" />
        <p className="text-muted" aria-live="polite">Loading pro games…</p>
        <div className="flex w-72 flex-col gap-2"><Skeleton className="h-2" /><Skeleton className="h-2 w-2/3" /></div>
      </div>
    );
  return <>{children(data)}</>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boot>
      {(data) => (
        <DataProvider data={data}>
          <Tooltip.Provider>
            <EvidenceProvider>
              <RouterProvider router={router} />
            </EvidenceProvider>
          </Tooltip.Provider>
        </DataProvider>
      )}
    </Boot>
  </StrictMode>,
);
