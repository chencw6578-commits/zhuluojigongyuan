/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from './engine/GameEngine';
import {
  AircraftType,
  CameraMode,
  FlightMode,
  HUDTelemetry,
  LandmarkWaypoint,
  QualityTier,
  TimeOfDay,
} from './types/game';
import { BioDossierCard } from './ui/BioDossierCard';
import { ControlDock } from './ui/ControlDock';
import { FlightHUD } from './ui/FlightHUD';
import { HelpModal } from './ui/HelpModal';

const INITIAL_TELEMETRY: HUDTelemetry = {
  speedKmh: 245,
  altitudeMeters: 215,
  headingDeg: 180,
  pitchDeg: 0,
  rollDeg: 0,
  throttlePct: 65,
  nacelleDeg: 0,
  currentBiome: '太平洋深海海域',
  nearestLandmark: '南岸科考前哨停机坪',
  nearestLandmarkDist: 700,
  aircraftType: 'tiltrotor',
  flightMode: 'arcade',
  cameraMode: 'chase',
  scanActive: false,
  lockedDinosaur: null,
  fps: 60,
  isOnWater: false,
  stallWarning: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [telemetry, setTelemetry] = useState<HUDTelemetry>(INITIAL_TELEMETRY);
  const [landmarks, setLandmarks] = useState<LandmarkWaypoint[]>([]);
  const [qualityTier, setQualityTier] = useState<QualityTier>('high');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('golden');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new GameEngine(
      mountEl,
      {
        onTelemetry: (data) => setTelemetry(data),
        onContextLost: (lost) => setContextLost(lost),
      },
      'high',
    );
    engineRef.current = engine;
    setLandmarks(engine.landmarks);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSwitchAircraft = useCallback((type: AircraftType) => {
    engineRef.current?.setAircraft(type);
  }, []);

  const handleChangeFlightMode = useCallback((mode: FlightMode) => {
    engineRef.current?.setFlightMode(mode);
  }, []);

  const handleChangeCameraMode = useCallback((mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
  }, []);

  const handleChangeQuality = useCallback((tier: QualityTier) => {
    setQualityTier(tier);
    engineRef.current?.applyQualityPreset(tier);
  }, []);

  const handleChangeTimeOfDay = useCallback((tod: TimeOfDay) => {
    setTimeOfDay(tod);
    engineRef.current?.setTimeOfDay(tod);
  }, []);

  const handleTriggerScan = useCallback(() => {
    engineRef.current?.triggerBioScan();
  }, []);

  const handleToggleLockDino = useCallback(() => {
    engineRef.current?.toggleDocumentaryLock();
  }, []);

  const handleUnlockDino = useCallback(() => {
    engineRef.current?.unlockDinosaur();
  }, []);

  const handleFlyToLandmark = useCallback((id: string) => {
    engineRef.current?.flyToLandmark(id);
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (!engineRef.current) return;
    setAudioEnabled(engineRef.current.audio.toggle());
  }, []);

  const handleToggleZenMode = useCallback(() => {
    setZenMode((prev) => !prev);
  }, []);

  // Global Hotkeys for Aircraft, Scanner, Camera, Zen Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const engine = engineRef.current;
      if (!engine) return;

      switch (e.code) {
        case 'Digit1':
          engine.setAircraft('tiltrotor');
          break;
        case 'Digit2':
          engine.setAircraft('seaplane');
          break;
        case 'Digit3':
          engine.setAircraft('glider');
          break;
        case 'KeyB':
          engine.triggerBioScan();
          break;
        case 'KeyL':
          engine.toggleDocumentaryLock();
          break;
        case 'Escape':
          if (helpOpen) setHelpOpen(false);
          else engine.unlockDinosaur();
          break;
        case 'KeyM':
          engine.setFlightMode(telemetry.flightMode === 'arcade' ? 'sim' : 'arcade');
          break;
        case 'KeyC': {
          const order: CameraMode[] = ['chase', 'cockpit', 'cinema'];
          const next = order[(order.indexOf(telemetry.cameraMode) + 1) % order.length];
          engine.setCameraMode(next);
          break;
        }
        case 'KeyP':
        case 'KeyH':
          setZenMode((v) => !v);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen, telemetry.cameraMode, telemetry.flightMode]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#090d10]">
      {/* Dedicated WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Graceful WebGL Context Loss Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090d10]/95 text-slate-200">
          <div className="bg-[#11171d] border border-white/15 rounded-xl p-6 max-w-md text-center">
            <h2 className="font-display text-lg font-bold text-amber-400">图形上下文已暂停</h2>
            <p className="text-xs text-slate-300 mt-2">
              浏览器 WebGL 上下文正在恢复，请稍候或刷新页面重新进入努布拉岛空域。
            </p>
          </div>
        </div>
      )}

      {/* Semantic HUD Overlay */}
      <FlightHUD telemetry={telemetry} zenMode={zenMode} />

      {/* Documentary Lock-On Bio Dossier */}
      {!zenMode && (
        <BioDossierCard dossier={telemetry.lockedDinosaur} onUnlock={handleUnlockDino} />
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        telemetry={telemetry}
        qualityTier={qualityTier}
        timeOfDay={timeOfDay}
        audioEnabled={audioEnabled}
        zenMode={zenMode}
        landmarks={landmarks}
        onSwitchAircraft={handleSwitchAircraft}
        onChangeFlightMode={handleChangeFlightMode}
        onChangeCameraMode={handleChangeCameraMode}
        onChangeQuality={handleChangeQuality}
        onChangeTimeOfDay={handleChangeTimeOfDay}
        onTriggerScan={handleTriggerScan}
        onToggleLockDino={handleToggleLockDino}
        onFlyToLandmark={handleFlyToLandmark}
        onToggleAudio={handleToggleAudio}
        onToggleZenMode={handleToggleZenMode}
        onOpenHelp={() => setHelpOpen(true)}
      />

      {/* Controls Briefing Modal */}
      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
