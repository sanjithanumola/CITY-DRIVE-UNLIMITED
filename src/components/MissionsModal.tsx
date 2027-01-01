import { Clock, Flag, Play, Trophy, X } from 'lucide-react';
import { MISSIONS } from '../game/data';
import type { MissionType, SaveState } from '../game/types';

interface MissionsModalProps {
  saveState: SaveState;
  onStartMission: (missionId: string) => void;
  onClose: () => void;
}

const TYPE_LABEL: Record<MissionType, string> = {
  race: 'Street Race',
  time_trial: 'Time Trial',
  checkpoint: 'Checkpoint Run',
  delivery: 'Delivery',
};

export function MissionsModal({ saveState, onStartMission, onClose }: MissionsModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="hud-panel-solid rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">Events & Missions</h2>
            <p className="text-xs text-slate-400">Win races and beat target times to earn cash for new cars and upgrades.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close missions"
            className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto drive-scroll grid grid-cols-1 md:grid-cols-2 gap-4">
          {MISSIONS.map((m) => {
            const record = saveState.completedMissions[m.id];
            return (
              <div
                key={m.id}
                className="p-5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-4 hover:border-white/25 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      {TYPE_LABEL[m.type]} <span aria-hidden="true">·</span> {m.district}
                    </span>
                    <span className="font-mono-num text-amber-400 font-semibold">${m.reward.toLocaleString()}</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mt-1.5">{m.title}</h3>
                  <p className="text-xs text-slate-300/90 mt-1.5 leading-relaxed">{m.description}</p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                  <div className="flex items-center gap-4 text-[11px] text-slate-400 font-mono-num">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {m.parTimeSec}s
                    </span>
                    <span className="flex items-center gap-1">
                      <Flag className="w-3.5 h-3.5" />
                      {m.checkpoints.length} gates
                    </span>
                    {record && (
                      <span className="flex items-center gap-1 text-emerald-400">
                        <Trophy className="w-3.5 h-3.5" />
                        {record.bestTime.toFixed(1)}s
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onStartMission(m.id);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-400 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Launch</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
