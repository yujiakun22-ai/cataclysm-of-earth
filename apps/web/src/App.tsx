import { useEffect } from 'react';
import { LobbyView } from './components/LobbyView';
import { GameView } from './components/GameView';
import { RuleGuideModal } from './components/RuleGuideModal';
import { useGameStore } from './stores/gameStore';

export function App() {
  const { connect, view, toast, showGuideModal, setShowGuideModal } = useGameStore();

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div className="min-h-screen">
      {/* Global Floating Toast */}
      {toast && (
        <div
          className={`fixed left-1/2 top-4 z-[60] -translate-x-1/2 rounded-2xl border px-5 py-2.5 text-sm font-bold shadow-2xl backdrop-blur ${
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

      {!view || view.phase === 'LOBBY' ? <LobbyView /> : <GameView view={view} />}

      {/* Always-accessible Rulebook Guide Modal */}
      <RuleGuideModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
    </div>
  );
}
export default App;
