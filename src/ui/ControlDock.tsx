import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  MapPin,
  Radar,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  AircraftType,
  CameraMode,
  FlightMode,
  HUDTelemetry,
  LandmarkWaypoint,
  QualityTier,
  TimeOfDay,
} from '../types/game';

interface ControlDockProps {
  telemetry: HUDTelemetry;
  qualityTier: QualityTier;
  timeOfDay: TimeOfDay;
  audioEnabled: boolean;
  zenMode: boolean;
  landmarks: LandmarkWaypoint[];
  onSwitchAircraft: (type: AircraftType) => void;
  onChangeFlightMode: (mode: FlightMode) => void;
  onChangeCameraMode: (mode: CameraMode) => void;
  onChangeQuality: (tier: QualityTier) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onTriggerScan: () => void;
  onToggleLockDino: () => void;
  onFlyToLandmark: (id: string) => void;
  onToggleAudio: () => void;
  onToggleZenMode: () => void;
  onOpenHelp: () => void;
}

type DockTab = 'flight' | 'landmarks' | 'environment';

export const ControlDock: React.FC<ControlDockProps> = ({
  telemetry,
  qualityTier,
  timeOfDay,
  audioEnabled,
  zenMode,
  landmarks,
  onSwitchAircraft,
  onChangeFlightMode,
  onChangeCameraMode,
  onChangeQuality,
  onChangeTimeOfDay,
  onTriggerScan,
  onToggleLockDino,
  onFlyToLandmark,
  onToggleAudio,
  onToggleZenMode,
  onOpenHelp,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('flight');

  const aircraftOptions: Array<{ id: AircraftType; label: string }> = [
    { id: 'tiltrotor', label: '倾转旋翼机' },
    { id: 'seaplane', label: '水陆侦察机' },
    { id: 'glider', label: '碳纤维滑翔机' },
  ];

  const cameraLabels: Record<CameraMode, string> = {
    chase: '追踪视角',
    cockpit: '机鼻全景',
    cinema: '电影环绕',
  };

  const nextCamera = () => {
    const order: CameraMode[] = ['chase', 'cockpit', 'cinema'];
    const next = order[(order.indexOf(telemetry.cameraMode) + 1) % order.length];
    onChangeCameraMode(next);
  };

  if (zenMode) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30">
        <button
          type="button"
          onClick={onToggleZenMode}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[#0a0e12]/85 border border-white/15 text-xs text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5 text-amber-400" />
          <span>退出摄影模式 (P)</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center"
      style={{ maxWidth: 'min(940px, 95vw)' }}
    >
      {/* Top Edge Collapse / Zen Handle */}
      <div className="flex items-center gap-1.5 mb-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#0a0e12]/90 border border-white/15 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? '展开控制台 (H)' : '收起控制台 (H)'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleZenMode}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-t-md bg-[#0a0e12]/90 border border-white/15 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          title="隐藏全部 HUD 界面 (P)"
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span>摄影模式</span>
        </button>
      </div>

      {/* Main Collapsible Dock */}
      {!collapsed && (
        <div className="w-full bg-[#0a0e12]/90 border border-white/15 rounded-xl px-4 py-3 shadow-2xl">
          {/* Top Row: Primary Tabs + Always-Reachable Scanner & Audio */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded-lg">
              {(
                [
                  { id: 'flight', label: '飞行器与操控' },
                  { id: 'landmarks', label: '六大地貌空降' },
                  { id: 'environment', label: '天时与画质分级' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTriggerScan}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  telemetry.scanActive
                    ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Radar className="w-3.5 h-3.5 text-emerald-400" />
                <span>生态扫描 (B)</span>
              </button>

              <button
                type="button"
                onClick={onToggleLockDino}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  telemetry.lockedDinosaur
                    ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Camera className="w-3.5 h-3.5 text-amber-400" />
                <span>{telemetry.lockedDinosaur ? '解锁目标 (L)' : '纪录片锁定 (L)'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                className="p-1.5 rounded-md bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="切换声音"
                title={audioEnabled ? '关闭引擎与环境音' : '开启引擎与环境音'}
              >
                {audioEnabled ? <Volume2 className="w-4 h-4 text-amber-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              </button>

              <button
                type="button"
                onClick={onOpenHelp}
                className="p-1.5 rounded-md bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="操作指南"
                title="飞行操作指南"
              >
                <HelpCircle className="w-4 h-4 text-slate-300" />
              </button>
            </div>
          </div>

          {/* Tab Body */}
          {activeTab === 'flight' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400 mr-1">座驾</span>
                {aircraftOptions.map((a, idx) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onSwitchAircraft(a.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      telemetry.aircraftType === a.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {idx + 1}. {a.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onChangeFlightMode(telemetry.flightMode === 'arcade' ? 'sim' : 'arcade')}
                  className="px-3 py-1.5 rounded-md text-xs bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  气动：{telemetry.flightMode === 'arcade' ? '街机辅助' : '拟真物理'} (M)
                </button>

                <button
                  type="button"
                  onClick={nextCamera}
                  className="px-3 py-1.5 rounded-md text-xs bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  视角：{cameraLabels[telemetry.cameraMode]} (C)
                </button>
              </div>
            </div>
          )}

          {activeTab === 'landmarks' && (
            <div className="flex flex-wrap items-center gap-2">
              {landmarks.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => onFlyToLandmark(lm.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs bg-white/5 hover:bg-amber-500/20 border border-white/10 hover:border-amber-400/50 text-slate-200 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{lm.name}</span>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'environment' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400 mr-1">时段</span>
                {(
                  [
                    { id: 'dawn', label: '黎明微光' },
                    { id: 'noon', label: '热带正午' },
                    { id: 'golden', label: '黄金时刻' },
                    { id: 'dusk', label: '火山暮色' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTimeOfDay(t.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer whitespace-nowrap ${
                      timeOfDay === t.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400 mr-1">画质</span>
                {(
                  [
                    { id: 'low', label: '低' },
                    { id: 'medium', label: '中' },
                    { id: 'high', label: '高' },
                    { id: 'cinematic', label: '电影级' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onChangeQuality(q.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer whitespace-nowrap ${
                      qualityTier === q.id
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
                <span className="font-mono-hud text-xs text-slate-400 ml-2">{telemetry.fps} FPS</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
