import React from 'react';
import { HUDTelemetry } from '../types/game';

interface FlightHUDProps {
  telemetry: HUDTelemetry;
  zenMode: boolean;
}

export const FlightHUD: React.FC<FlightHUDProps> = ({ telemetry, zenMode }) => {
  if (zenMode) return null;

  return (
    <>
      {/* Top-Left Compact Title & Tabular Flight Strip */}
      <div className="pointer-events-none fixed top-5 left-5 z-20 flex flex-col gap-1.5">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-lg font-semibold tracking-wide text-slate-100">
            努布拉秘境：苍穹巡航
          </h1>
          <span className="text-xs text-slate-400">Isla Nublar · Apex Flight</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-[#0a0e12]/85 border border-white/10 rounded-md px-3.5 py-2 text-xs">
          <span className="font-mono-hud text-amber-400 font-semibold">
            {telemetry.speedKmh} <span className="text-slate-400 font-normal">km/h</span>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-hud text-slate-100">
            ALT {telemetry.altitudeMeters} <span className="text-slate-400">m</span>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-hud text-slate-100">
            HDG {String(telemetry.headingDeg).padStart(3, '0')}°
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-hud text-slate-300">
            THR {telemetry.throttlePct}%
          </span>
          {telemetry.aircraftType === 'tiltrotor' && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-hud text-cyan-300">
                旋翼倾角 {telemetry.nacelleDeg}°
              </span>
            </>
          )}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-emerald-300 font-medium">{telemetry.currentBiome}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-300">
            距 {telemetry.nearestLandmark} {(telemetry.nearestLandmarkDist / 1000).toFixed(2)} km
          </span>
        </div>

        {(telemetry.stallWarning || telemetry.isOnWater) && (
          <div className="flex items-center gap-2 bg-[#0a0e12]/90 border border-amber-500/40 rounded-md px-3 py-1 text-xs w-fit">
            {telemetry.isOnWater && (
              <span className="text-cyan-300 font-medium">水面滑行模式 · 可拉升起飞</span>
            )}
            {telemetry.stallWarning && (
              <span className="text-amber-400 font-semibold">空速过低 · 请推油门加速</span>
            )}
          </div>
        )}
      </div>

      {/* Subtle Center Artificial Horizon Reticle (Zero Viewport Obstruction) */}
      {!telemetry.lockedDinosaur && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <svg
            width="160"
            height="160"
            viewBox="0 0 160 160"
            className="opacity-35"
            style={{
              transform: `rotate(${-telemetry.rollDeg}deg) translateY(${Math.max(-24, Math.min(24, telemetry.pitchDeg * 0.6))}px)`,
            }}
          >
            <line x1="22" y1="80" x2="58" y2="80" stroke="#e2e8f0" strokeWidth="1.2" />
            <line x1="102" y1="80" x2="138" y2="80" stroke="#e2e8f0" strokeWidth="1.2" />
            <path d="M 68 80 L 74 86 L 80 80 L 86 86 L 92 80" fill="none" stroke="#f59e0b" strokeWidth="1.4" />
            <line x1="56" y1="58" x2="68" y2="58" stroke="#94a3b8" strokeWidth="1" />
            <line x1="92" y1="58" x2="104" y2="58" stroke="#94a3b8" strokeWidth="1" />
            <line x1="56" y1="102" x2="68" y2="102" stroke="#94a3b8" strokeWidth="1" />
            <line x1="92" y1="102" x2="104" y2="102" stroke="#94a3b8" strokeWidth="1" />
          </svg>
        </div>
      )}
    </>
  );
};
