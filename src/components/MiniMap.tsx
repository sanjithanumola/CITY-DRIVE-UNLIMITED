import { useEffect, useRef } from 'react';
import type { CityDriveEngine } from '../game/engine';

interface MiniMapProps {
  engineRef: React.MutableRefObject<CityDriveEngine | null>;
  rotate: boolean;
  district: string;
  onOpenFullMap: () => void;
}

export function MiniMap({ engineRef, rotate, district, onOpenFullMap }: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let timer = 0;
    const draw = () => {
      if (canvasRef.current && engineRef.current) {
        engineRef.current.renderMiniMap(canvasRef.current, rotate);
      }
      timer = window.setTimeout(draw, 80);
    };
    draw();
    return () => window.clearTimeout(timer);
  }, [engineRef, rotate]);

  return (
    <button
      type="button"
      onClick={onOpenFullMap}
      title="Open full city map"
      className="group relative flex flex-col items-start hud-panel rounded-xl overflow-hidden text-left transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
    >
      <div className="relative w-[132px] h-[132px] sm:w-[158px] sm:h-[158px]">
        <canvas ref={canvasRef} width={180} height={180} className="w-full h-full block" />
        <div className="absolute top-1.5 left-2 text-[10px] font-mono-num text-slate-200/80 tracking-wider">
          N
        </div>
        <div className="absolute bottom-1.5 right-2 text-[10px] font-medium text-amber-300/90 opacity-0 group-hover:opacity-100 transition-opacity">
          Map
        </div>
      </div>
      <div className="w-full px-2.5 py-1.5 bg-[#090c12] border-t border-white/10 text-[11px] font-medium text-slate-200 truncate">
        {district}
      </div>
    </button>
  );
}
