import React, { useEffect } from 'react';

interface TopologyConfirmModalsProps {
  isOrderingOpen: boolean;
  onConfirmOrder: () => void;
  onCancelOrder: () => void;
  isResettingOpen: boolean;
  onConfirmReset: () => void;
  onCancelReset: () => void;
}

function playWarningSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [680, 520].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.12, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.15);
    });
  } catch {
    // Ignorar si el navegador bloquea el audio
  }
}

export const TopologyConfirmModals: React.FC<TopologyConfirmModalsProps> = ({
  isOrderingOpen,
  onConfirmOrder,
  onCancelOrder,
  isResettingOpen,
  onConfirmReset,
  onCancelReset,
}) => {
  useEffect(() => {
    if (isResettingOpen) {
      playWarningSound();
    }
  }, [isResettingOpen]);

  if (!isOrderingOpen && !isResettingOpen) return null;

  return (
    <>
      {isOrderingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-yellow-500/60 bg-yellow-950/75 p-6 text-yellow-100 shadow-2xl backdrop-blur-md">
            <h3 className="mb-2 text-lg font-bold text-yellow-400">⚠️ Advertencia de Ordenamiento</h3>
            <p className="mb-6 text-sm text-yellow-100/90">
              ¿Desea que ordene los nodos según criterio estándar de red?
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onCancelOrder}
                className="rounded-lg border border-yellow-500/30 bg-transparent px-4 py-2 text-xs font-semibold text-yellow-200 hover:bg-yellow-500/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onConfirmOrder}
                className="rounded-lg bg-yellow-500 px-4 py-2 text-xs font-bold text-black hover:bg-yellow-500"
              >
                Sí, ordenar
              </button>
            </div>
          </div>
        </div>
      )}

      {isResettingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border-2 border-red-500 bg-red-950/85 p-6 text-red-100 shadow-2xl backdrop-blur-md">
            <h3 className="mb-2 text-lg font-bold text-red-400">🚨 Alerta Crítica</h3>
            <p className="mb-6 text-sm font-medium text-red-100">
              Va a borrar todos los nodos existentes ¿está seguro de continuar con esta acción?
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onCancelReset}
                className="rounded-lg border border-red-400/40 bg-transparent px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onConfirmReset}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                Sí, borrar todo
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};