import { Flag, Fuel, Navigation, Warehouse, X } from 'lucide-react';
import { BRIDGE_Z, GARAGE_POS, GAS_STATIONS, getCityLayout, ROAD_COORDS, TUNNEL_HALF_LEN, TUNNEL_Z } from '../game/cityLayout';
import { MISSIONS } from '../game/data';

interface WorldMapModalProps {
  playerX: number;
  playerZ: number;
  waypoint: { x: number; z: number; label: string } | null;
  onClose: () => void;
  onSetWaypoint: (wp: { x: number; z: number; label: string } | null) => void;
  onTeleport: (x: number, z: number, heading?: number) => void;
  onStartMission: (missionId: string) => void;
}

const MAP_MIN = -430;
const MAP_SPAN = 860;

function toPct(v: number): number {
  return ((v - MAP_MIN) / MAP_SPAN) * 100;
}

export function WorldMapModal({
  playerX,
  playerZ,
  waypoint,
  onClose,
  onSetWaypoint,
  onTeleport,
  onStartMission,
}: WorldMapModalProps) {
  const layout = getCityLayout();

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="hud-panel-solid rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-white">City Map</h2>
            <p className="text-xs text-slate-400">Select a destination to set a route or fast travel directly.</p>
          </div>
          <div className="flex items-center gap-3">
            {waypoint && (
              <button
                type="button"
                onClick={() => onSetWaypoint(null)}
                className="px-3 py-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 border border-cyan-400/30 rounded-lg transition-colors whitespace-nowrap"
              >
                Clear Waypoint
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close map"
              className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_290px] flex-1 min-h-0 overflow-hidden">
          {/* Interactive SVG Map */}
          <div className="relative bg-[#0a1019] overflow-hidden min-h-[340px] flex items-center justify-center p-4">
            <div className="relative w-full max-w-[540px] aspect-square bg-[#0e1622] rounded-xl border border-white/10 overflow-hidden">
              <svg viewBox={`${MAP_MIN} ${MAP_MIN} ${MAP_SPAN} ${MAP_SPAN}`} className="w-full h-full">
                {/* Bay water */}
                <rect x={-105} y={320} width={210} height={220} fill="#144559" />
                <rect x={-430} y={405} width={860} height={140} fill="#144559" />

                {/* Park green blocks */}
                {layout.blocks
                  .filter((b) => b.kind === 'park')
                  .map((b) => (
                    <rect
                      key={`${b.bx}-${b.bz}`}
                      x={b.minX}
                      y={b.minZ}
                      width={b.maxX - b.minX}
                      height={b.maxZ - b.minZ}
                      fill="#1f3e2a"
                      rx={6}
                    />
                  ))}

                {/* Buildings */}
                {layout.buildings.map((b, i) => (
                  <rect
                    key={i}
                    x={b.x - b.w / 2}
                    y={b.z - b.d / 2}
                    width={b.w}
                    height={b.d}
                    fill="#1f2937"
                    stroke="#2e3b4e"
                    strokeWidth={1}
                  />
                ))}

                {/* Roads */}
                {ROAD_COORDS.map((r) => (
                  <g key={r}>
                    <rect x={r - 11} y={-371} width={22} height={742} fill="#334155" />
                    <rect x={-371} y={r - 11} width={742} height={22} fill="#334155" />
                  </g>
                ))}

                {/* Bridge highlight */}
                <rect x={-155} y={BRIDGE_Z - 11} width={310} height={22} fill="#64748b" />
                <text x={0} y={BRIDGE_Z + 4} textAnchor="middle" fill="#e2e8f0" fontSize={16} fontWeight={600}>
                  Bay Bridge
                </text>

                {/* Tunnel highlight */}
                <rect x={-TUNNEL_HALF_LEN} y={TUNNEL_Z - 12} width={TUNNEL_HALF_LEN * 2} height={24} fill="#475569" />
                <text x={0} y={TUNNEL_Z + 5} textAnchor="middle" fill="#fde68a" fontSize={15} fontWeight={600}>
                  North Tunnel
                </text>

                {/* Waypoint line */}
                {waypoint && (
                  <line
                    x1={playerX}
                    y1={playerZ}
                    x2={waypoint.x}
                    y2={waypoint.z}
                    stroke="#22d3ee"
                    strokeWidth={5}
                    strokeDasharray="14 10"
                  />
                )}
              </svg>

              {/* Garage Marker */}
              <button
                type="button"
                onClick={() => onSetWaypoint({ x: GARAGE_POS.x, z: GARAGE_POS.z, label: 'Velocity Garage' })}
                title="Velocity Garage"
                style={{ left: `${toPct(GARAGE_POS.x)}%`, top: `${toPct(GARAGE_POS.z)}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-md bg-amber-500 text-slate-950 flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
              >
                <Warehouse className="w-4 h-4" />
              </button>

              {/* Gas Station Markers */}
              {GAS_STATIONS.map((gs) => (
                <button
                  key={gs.id}
                  type="button"
                  onClick={() => onSetWaypoint({ x: gs.x, z: gs.z, label: gs.name })}
                  title={gs.name}
                  style={{ left: `${toPct(gs.x)}%`, top: `${toPct(gs.z)}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                >
                  <Fuel className="w-3.5 h-3.5" />
                </button>
              ))}

              {/* Mission Pins */}
              {MISSIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSetWaypoint({ x: m.startX, z: m.startZ, label: m.title })}
                  title={m.title}
                  style={{ left: `${toPct(m.startX)}%`, top: `${toPct(m.startZ)}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                >
                  <Flag className="w-3 h-3" />
                </button>
              ))}

              {/* Active Waypoint */}
              {waypoint && (
                <div
                  style={{ left: `${toPct(waypoint.x)}%`, top: `${toPct(waypoint.z)}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full border-2 border-cyan-400 pointer-events-none"
                />
              )}

              {/* Player Marker */}
              <div
                style={{ left: `${toPct(playerX)}%`, top: `${toPct(playerZ)}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 border-slate-950 shadow-md pointer-events-none"
              />
            </div>
          </div>

          {/* Right Directory List */}
          <div className="border-t lg:border-t-0 lg:border-l border-white/10 p-4 overflow-y-auto drive-scroll space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-slate-400 mb-2">Key Locations</h3>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] transition-colors">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-amber-300 truncate">Velocity Garage</div>
                    <div className="text-[11px] text-slate-400">Buy, tune & customize</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onTeleport(GARAGE_POS.x, GARAGE_POS.z + 10, 0);
                      onClose();
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 rounded-md whitespace-nowrap"
                  >
                    Travel
                  </button>
                </div>

                {GAS_STATIONS.map((gs) => (
                  <div
                    key={gs.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-emerald-300 truncate">{gs.name}</div>
                      <div className="text-[11px] text-slate-400">Refuel station</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onTeleport(gs.x, gs.z + 10, 0);
                        onClose();
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 rounded-md whitespace-nowrap"
                    >
                      Travel
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-400 mb-2">Events & Races</h3>
              <div className="space-y-1.5">
                {MISSIONS.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{m.title}</div>
                      <div className="text-[11px] text-slate-400 font-mono-num">${m.reward.toLocaleString()}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSetWaypoint({ x: m.startX, z: m.startZ, label: m.title })}
                        title="Set waypoint"
                        className="p-1.5 text-slate-300 hover:text-cyan-300 rounded-md hover:bg-white/10"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onStartMission(m.id);
                          onClose();
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium bg-rose-500/25 text-rose-200 hover:bg-rose-500/40 rounded-md whitespace-nowrap"
                      >
                        Start
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
