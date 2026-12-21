import { lazy, Suspense, useEffect } from 'react';
import { LobbyView } from './components/LobbyView';
import { RuleGuideModal } from './components/RuleGuideModal';
import { useGameStore } from './stores/gameStore';

const GameView = lazy(() =>
  import('./components/GameView').then((m) => ({ default: m.GameView })),
);

export function App() {
  const { connect, view, toast, showGuideModal, setShowGuideModal } = useGameStore();

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden">
      {/* Global Floating Toast */}
      {toast && (
        <div
          className={`fixed left-1/2 top-4 z-[60] w-max max-w-[calc(100vw-24px)] -translate-x-1/2 break-words rounded-2xl border px-4 py-2 text-center text-xs font-bold shadow-2xl backdrop-blur sm:px-5 sm:py-2.5 sm:text-sm ${
            toast.tone === 'alarm'
              ? 'border-red-400 bg-red-600/95 text-white'
              : toast.tone === 'error'
                ? 'border-rose-400 bg-rose-950/95 text-rose-100'
                : 'border-amber-400/60 bg-stone-950/95 text-amber-100'
          }`}
        >
          {toast.text}
        </div>
      )}

      {!view || view.phase === 'LOBBY' ? (
        <LobbyView />
      ) : (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center text-sm font-bold text-amber-200">
              🏔️ 正在升起七重通天创界山……
            </div>
          }
        >
          <GameView view={view} />
        </Suspense>
      )}

      {/* Always-accessible Rulebook Guide Modal */}
      <RuleGuideModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
    </div>
  );
}
export default App;
