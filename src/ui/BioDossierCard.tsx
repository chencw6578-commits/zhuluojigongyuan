import React from 'react';
import { X, Compass, ShieldAlert, Ruler } from 'lucide-react';
import { DinosaurDossier } from '../types/game';

interface BioDossierCardProps {
  dossier: DinosaurDossier | null;
  onUnlock: () => void;
}

export const BioDossierCard: React.FC<BioDossierCardProps> = ({ dossier, onUnlock }) => {
  if (!dossier) return null;

  return (
    <div className="fixed left-5 bottom-28 z-30 w-80 max-w-[90vw] bg-[#0a0e12]/90 border border-emerald-400/35 rounded-lg p-4 text-slate-100 shadow-2xl">
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/10">
        <div>
          <div className="text-xs text-emerald-300 font-medium">生物全息生态档案 · 纪录片视角</div>
          <h2 className="font-display text-xl font-bold tracking-wide text-white mt-0.5">
            {dossier.chineseName}
          </h2>
          <div className="text-xs italic text-slate-400">{dossier.scientificName}</div>
        </div>
        <button
          type="button"
          onClick={onUnlock}
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="退出纪录片锁定"
          title="退出锁定 (Esc)"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 py-3 text-xs border-b border-white/10">
        <div>
          <div className="text-slate-400">当前行为</div>
          <div className="text-slate-100 font-medium mt-0.5">{dossier.behavior}</div>
        </div>
        <div>
          <div className="text-slate-400">所处生态区</div>
          <div className="text-emerald-300 font-medium mt-0.5">{dossier.biome}</div>
        </div>
        <div className="flex items-center gap-1.5 text-slate-200">
          <Ruler className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-mono-hud">{dossier.lengthMeters}</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-200">
          <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-mono-hud">距机身 {dossier.distanceMeters} m</span>
        </div>
      </div>

      <div className="pt-2.5 space-y-2 text-xs leading-relaxed">
        <div className="flex items-center gap-1.5 text-amber-300">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{dossier.threatLevel} · {dossier.diet}</span>
        </div>
        <p className="text-slate-300">{dossier.description}</p>
      </div>

      <div className="mt-3 pt-2.5 border-t border-white/10 flex justify-end">
        <button
          type="button"
          onClick={onUnlock}
          className="px-3 py-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          返回驾驶视角
        </button>
      </div>
    </div>
  );
};
