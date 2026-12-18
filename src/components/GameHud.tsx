import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  HeartPulse,
  Hand,
  PackageOpen,
  Pause,
  RotateCcw,
  Sliders,
  Eye,
  EyeOff,
  Check,
  Camera,
  Flashlight,
  Sun,
  Moon,
  Activity,
  Backpack,
  Maximize2,
  Minimize2,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import {
  corruptText,
  DEFAULT_HUD_LAYOUT,
  detectTouchMode,
  GESTURE_DEFS,
  getFullscreenElement,
  toggleFullscreenCompat,
  WEAPON_DEFS,
} from '../game/data';
import { getEffectiveLimbBleed } from '../game/physiology';
import {
  GameSnapshot,
  GestureId,
  HudLayoutConfig,
  HudWidgetId,
  LimbId,
  WeaponId,
} from '../game/types';

interface GameHudProps {
  snapshot: GameSnapshot;
  hudConfig: HudLayoutConfig;
  editMode: boolean;
  onExitEditMode: () => void;
  onUpdateConfig: (next: HudLayoutConfig) => void;
  onPause: () => void;
  onOpenMedical: () => void;
  onOpenInventory: () => void;
  onOpenLoot: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  onTriggerGesture: (g: GestureId) => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchLookDelta: (dx: number, dy: number) => void;
  onTouchFire: (held: boolean) => void;
  onToggleAds: () => void;
  onReload: () => void;
  onJump: () => void;
  onCrouch: () => void;
  onCrusherThrow: () => void;
  onCycleCamera: () => void;
  onToggleFlashlight: () => void;
  onAdvanceTime: () => void;
  onPerformCpr: () => void;
}

const WIDGET_LABELS: Record<HudWidgetId, string> = {
  vitals: 'Здоров’я / Vitals',
  weapon: 'Зброя / Weapon',
  joystick: 'Джойстик / Stick',
  btn_fire: 'Вогонь / Fire',
  btn_ads: 'Приціл / ADS',
  btn_reload: 'Перезарядка',
  btn_jump: 'Стрибок / Jump',
  btn_crouch: 'Присісти / Crouch',
  btn_interact: 'Лут / Interact',
  btn_med: 'Медицина / Med',
  btn_inventory: 'Інвентар / Bag',
  btn_gesture: 'Жести / Gestures',
  btn_crusher_push: 'Кидок / Fling',
};

function buildSawtoothCirclePath(
  cx: number,
  cy: number,
  radius: number,
  teethCount: number,
  amp: number,
  progressFrac: number,
  phaseShift = 0,
): string {
  const clamped = Math.max(0, Math.min(1, progressFrac));
  if (clamped <= 0.005) return '';
  const steps = Math.max(2, Math.round(teethCount * 2 * clamped));
  const totalAngle = Math.PI * 2 * clamped;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / (teethCount * 2);
    const angle = -Math.PI / 2 + Math.min(totalAngle, t * Math.PI * 2);
    const toothPhase = (i + Math.round(phaseShift)) % 2;
    const r = radius + (toothPhase === 0 ? amp : -amp);
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  if (clamped >= 0.995) d += ' Z';
  return d;
}

export const GameHud: React.FC<GameHudProps> = ({
  snapshot,
  hudConfig,
  editMode,
  onExitEditMode,
  onUpdateConfig,
  onPause,
  onOpenMedical,
  onOpenInventory,
  onOpenLoot,
  onSelectWeapon,
  onTriggerGesture,
  onTouchMove,
  onTouchLookDelta,
  onTouchFire,
  onToggleAds,
  onReload,
  onJump,
  onCrouch,
  onCrusherThrow,
  onCycleCamera,
  onToggleFlashlight,
  onAdvanceTime,
  onPerformCpr,
}) => {
  const [gestureOpen, setGestureOpen] = useState(false);
  const [selectedWidget, setSelectedWidget] = useState<HudWidgetId>('vitals');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    Boolean(getFullscreenElement()),
  );
  const [fsBlockedMsg, setFsBlockedMsg] = useState(false);
  const [fxPhase, setFxPhase] = useState(0);
  const [glitchSeed, setGlitchSeed] = useState(1);

  useEffect(() => {
    const onFs = () => {
      const active = Boolean(getFullscreenElement());
      setIsFullscreen(active);
      if (active) setFsBlockedMsg(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, []);

  const toggleFullscreen = async () => {
    const res = await toggleFullscreenCompat();
    setIsFullscreen(res.active);
    if (res.blocked) {
      setFsBlockedMsg(true);
    }
  };

  // Auto-detect touch capability when controlMode === 'auto'
  const isTouch = detectTouchMode(hudConfig.controlMode);

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 720 },
  );
  const [weaponPickerOpen, setWeaponPickerOpen] = useState(false);

  useEffect(() => {
    const onResize = () =>
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isPortraitPhone = isTouch && viewport.w < 640;

  // Keyboard 'G' toggles gesture wheel on PC
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        snapshot.phase !== 'playing' ||
        editMode ||
        snapshot.physiology.consciousness === 'unconscious' ||
        snapshot.physiology.consciousness === 'cardiacArrest'
      ) {
        return;
      }
      if (e.code === 'KeyG') {
        setGestureOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snapshot.phase, snapshot.physiology.consciousness, editMode]);

  // Virtual Joystick state
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joySprint, setJoySprint] = useState(false);

  // Full-screen background Touch Aim Pad state
  const aimPointerId = useRef<number | null>(null);
  const lastAimPt = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Simultaneous Fire + Aim tracking on the Fire button
  const fireLookRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [fireHeldUi, setFireHeldUi] = useState(false);

  // HUD Editor drag state
  const dragWidgetRef = useRef<{
    id: HudWidgetId;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const startWidgetDrag = (id: HudWidgetId, e: React.PointerEvent) => {
    if (!editMode) return;
    e.stopPropagation();
    setSelectedWidget(id);
    const w = hudConfig.widgets[id];
    dragWidgetRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX: w.xPct,
      origY: w.yPct,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moveWidgetDrag = (e: React.PointerEvent) => {
    if (!editMode || !dragWidgetRef.current) return;
    const d = dragWidgetRef.current;
    const dxPct = ((e.clientX - d.startX) / window.innerWidth) * 100;
    const dyPct = ((e.clientY - d.startY) / window.innerHeight) * 100;
    const nextX = Math.max(2, Math.min(98, d.origX + dxPct));
    const nextY = Math.max(3, Math.min(97, d.origY + dyPct));
    onUpdateConfig({
      ...hudConfig,
      widgets: {
        ...hudConfig.widgets,
        [d.id]: { ...hudConfig.widgets[d.id], xPct: nextX, yPct: nextY },
      },
    });
  };

  const endWidgetDrag = () => {
    dragWidgetRef.current = null;
  };

  const widgetStyle = (id: HudWidgetId): React.CSSProperties => {
    const w = hudConfig.widgets[id];
    // On narrow portrait phones in live touch gameplay, lift bottom combat controls slightly above the compact bottom dock
    let yPct = w.yPct;
    if (
      isPortraitPhone &&
      !editMode &&
      (id === 'joystick' ||
        id === 'btn_fire' ||
        id === 'btn_ads' ||
        id === 'btn_crouch')
    ) {
      yPct = Math.min(yPct, id === 'btn_crouch' ? 76 : 69);
    }
    return {
      left: `${w.xPct}%`,
      top: `${yPct}%`,
      opacity: editMode ? Math.max(0.45, w.opacity) : w.opacity,
      transform: `translate(-50%, -50%) scale(${w.scale})`,
      display: !w.visible && !editMode ? 'none' : undefined,
    };
  };

  const { physiology: phys, inventory, activeWeapon } = snapshot;
  const activeDef = WEAPON_DEFS[activeWeapon];

  const cycleWeapon = (dir: -1 | 1) => {
    const list = inventory.ownedWeapons;
    if (list.length <= 1) return;
    const idx = list.indexOf(activeWeapon);
    const nextIdx = (idx + dir + list.length) % list.length;
    onSelectWeapon(list[nextIdx]);
  };

  const totalBleed = (Object.keys(phys.limbs) as LimbId[]).reduce(
    (sum, k) => sum + getEffectiveLimbBleed(phys, phys.limbs[k]),
    0,
  );

  // Casualties: Unknown style inward crimson tunnel-vision vignette + Pre-Blackout Clouding + Post-Wake & Brain Hallucination FX
  const isKnockedOut =
    phys.consciousness === 'unconscious' ||
    phys.consciousness === 'cardiacArrest' ||
    phys.consciousness === 'dead';
  const bloodLossRatio = Math.max(0, 1 - phys.bloodVolumeMl / 5000);
  const lowConscRatio = Math.max(0, (82 - phys.consciousnessPct) / 56);
  const cloudFrac = !isKnockedOut
    ? Math.max(0, Math.min(1, (78 - phys.consciousnessPct) / 48))
    : 0;
  const postWakeFrac = Math.max(0, Math.min(1, phys.postWakeDebuffTimer / 8.5));
  const visionImpairFrac = Math.max(postWakeFrac, cloudFrac * 0.96);
  const hallucFrac = Math.max(0, Math.min(1, phys.hallucinationLevel / 100));
  const odAlpha =
    phys.overdose === 'lethal'
      ? 0.65
      : phys.overdose === 'severe'
        ? 0.42
        : phys.overdose === 'mild'
          ? 0.2
          : 0;
  const vignetteStrength = Math.min(
    0.98,
    bloodLossRatio * 1.15 + lowConscRatio * 0.85 + odAlpha + visionImpairFrac * 0.78,
  );
  const tunnelRadiusPct = Math.max(
    10,
    Math.round(52 - vignetteStrength * 34 - visionImpairFrac * 18),
  );
  const eyelidHeightPct =
    cloudFrac > 0.24
      ? Math.min(42, (cloudFrac - 0.24) * 44)
      : 0;
  const dimVeilOpacity =
    cloudFrac > 0.22
      ? Math.min(0.66, (cloudFrac - 0.22) * 0.68)
      : 0;

  // Tick sawtooth wake-up timer ONLY while unconscious / in cardiac arrest
  useEffect(() => {
    if (
      phys.consciousness !== 'unconscious' &&
      phys.consciousness !== 'cardiacArrest'
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setFxPhase((p) => (p + 0.22) % (Math.PI * 20));
    }, 140);
    return () => window.clearInterval(id);
  }, [phys.consciousness]);

  // Lightweight text-corruption tick ONLY when actively hallucinating while awake
  useEffect(() => {
    if (isKnockedOut || phys.hallucinationLevel <= 18) return;
    const id = window.setInterval(() => {
      setGlitchSeed((s) => (s + 1) % 997);
    }, 280);
    return () => window.clearInterval(id);
  }, [isKnockedOut, phys.hallucinationLevel]);

  const txt = (str: string, boost = 0) =>
    hallucFrac > 0.16
      ? corruptText(str, Math.min(1, hallucFrac + boost), glitchSeed)
      : str;

  const wakeProgress =
    phys.unconsciousMaxSec > 0
      ? Math.max(0.03, Math.min(1, phys.unconsciousTimerSec / phys.unconsciousMaxSec))
      : 0;
  const wakeRemainingSec = Math.max(
    1,
    Math.ceil(phys.unconsciousMaxSec - phys.unconsciousTimerSec),
  );
  const sawTrackPath = buildSawtoothCirclePath(90, 90, 70, 34, 5.5, 1, 0);
  const sawActivePath = buildSawtoothCirclePath(
    90,
    90,
    70,
    34,
    5.5,
    wakeProgress,
    fxPhase * 2,
  );
  const isWakeDanger =
    phys.unconsciousDanger || phys.consciousness === 'cardiacArrest';

  const worstOrgan = (
    [
      ['brain', 'Мозок'],
      ['heart', 'Серце'],
      ['lungs', 'Легені'],
      ['liver', 'Печінка'],
      ['kidneys', 'Нирки'],
    ] as const
  ).reduce(
    (best, [key, label]) => {
      const val = phys.organs[key];
      return val < best.val ? { key, label, val } : best;
    },
    { key: 'brain' as string, label: 'Мозок', val: 100 },
  );

  const anyFracture = (Object.keys(phys.limbs) as LimbId[]).some(
    (k) => phys.limbs[k].fractured && !phys.limbs[k].splinted,
  );
  const anyShrapnel = (Object.keys(phys.limbs) as LimbId[]).some(
    (k) => phys.limbs[k].shrapnel > 0,
  );

  const editBoxClass = editMode
    ? 'ring-2 ring-sky-400 cursor-move pointer-events-auto'
    : '';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden">
      {/* Overhead World-Space Bot & Phantom Speech Bubbles */}
      {!editMode &&
        snapshot.phase === 'playing' &&
        !isKnockedOut &&
        snapshot.speechBubbles.length > 0 && (
          <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
            {snapshot.speechBubbles.map((b) => {
              const scale = Math.max(0.68, Math.min(1.04, 1.12 - b.dist * 0.015));
              const bubbleCls =
                b.tone === 'danger'
                  ? 'bg-red-950/92 border-red-400/75 text-red-100'
                  : b.tone === 'warn'
                    ? 'bg-amber-950/92 border-amber-400/75 text-amber-100'
                    : b.tone === 'friendly'
                      ? 'bg-emerald-950/92 border-emerald-400/75 text-emerald-100'
                      : 'bg-[#0b0e14]/92 border-white/25 text-slate-100';
              const tailCls =
                b.tone === 'danger'
                  ? 'bg-red-950/92 border-red-400/75'
                  : b.tone === 'warn'
                    ? 'bg-amber-950/92 border-amber-400/75'
                    : b.tone === 'friendly'
                      ? 'bg-emerald-950/92 border-emerald-400/75'
                      : 'bg-[#0b0e14]/92 border-white/25';
              return (
                <div
                  key={b.id}
                  className="absolute flex flex-col items-center pointer-events-none"
                  style={{
                    left: `${b.xPct.toFixed(2)}%`,
                    top: `${b.yPct.toFixed(2)}%`,
                    transform: `translate(-50%, -100%) scale(${scale.toFixed(2)})`,
                    transformOrigin: 'bottom center',
                  }}
                >
                  <div
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold shadow-lg whitespace-nowrap max-w-[230px] truncate ${bubbleCls}`}
                  >
                    {txt(b.text)}
                  </div>
                  <div className={`w-2 h-2 rotate-45 -mt-1 border-r border-b ${tailCls}`} />
                </div>
              );
            })}
          </div>
        )}

      {/* Lightweight GPU Pre-Blackout Clouding & Post-Wake Tunnel Haze (no backdrop-filter blur) */}
      {visionImpairFrac > 0.05 && !isKnockedOut && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle, rgba(220,226,238,${(visionImpairFrac * 0.14).toFixed(2)}) ${tunnelRadiusPct}%, rgba(6, 7, 12, ${(0.45 + visionImpairFrac * 0.45).toFixed(2)}) ${Math.min(95, tunnelRadiusPct + 24)}%)`,
          }}
        />
      )}

      {/* Pre-Blackout Dimming Veil + Drooping Eyelids */}
      {dimVeilOpacity > 0.04 && !isKnockedOut && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-200"
          style={{ backgroundColor: `rgba(3, 4, 8, ${dimVeilOpacity.toFixed(2)})` }}
        >
          {eyelidHeightPct > 1 && (
            <>
              <div
                className="absolute inset-x-0 top-0 pointer-events-none transition-all duration-300"
                style={{
                  height: `${eyelidHeightPct.toFixed(1)}%`,
                  background:
                    'linear-gradient(to bottom, rgba(2, 3, 6, 0.98) 45%, rgba(2, 3, 6, 0) 100%)',
                }}
              />
              <div
                className="absolute inset-x-0 bottom-0 pointer-events-none transition-all duration-300"
                style={{
                  height: `${eyelidHeightPct.toFixed(1)}%`,
                  background:
                    'linear-gradient(to top, rgba(2, 3, 6, 0.98) 45%, rgba(2, 3, 6, 0) 100%)',
                }}
              />
            </>
          )}
        </div>
      )}

      {/* Pre-Blackout Warning Banner when consciousness is actively fading */}
      {!editMode &&
        snapshot.phase === 'playing' &&
        !isKnockedOut &&
        cloudFrac >= 0.34 && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-25 pointer-events-none px-3">
            <div
              className={`px-3.5 py-1.5 rounded border text-xs font-bold tracking-wide shadow-lg whitespace-nowrap animate-pulse ${
                cloudFrac >= 0.68
                  ? 'bg-red-950/92 border-red-500/80 text-red-200'
                  : 'bg-amber-950/90 border-amber-400/70 text-amber-200'
              }`}
            >
              {cloudFrac >= 0.68
                ? txt(`⚠ ТЕМНІЄ В ОЧАХ (${Math.round(phys.consciousnessPct)}%) — ВТРАТА СВІДОМОСТІ!`)
                : txt(`😵 ПАМОРОЧИТЬСЯ ГОЛОВА (${Math.round(phys.consciousnessPct)}%) — СВІДОМІСТЬ ЗГАСАЄ`)}
            </div>
          </div>
        )}

      {/* Lightweight Edge Distortion Tint during Brain Damage (3D Phantoms handle illusions in-world) */}
      {hallucFrac > 0.18 && !isKnockedOut && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            boxShadow: `inset 0 0 ${Math.round(50 + hallucFrac * 85)}px rgba(${Math.round(135 + hallucFrac * 75)}, 14, ${Math.round(75 + hallucFrac * 110)}, ${(0.18 + hallucFrac * 0.36).toFixed(2)})`,
          }}
        />
      )}

      {/* Inward Tunnel-Vision Vignette (Blood loss / Consciousness / Post-Wake / Overdose) */}
      {vignetteStrength > 0.04 && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle, transparent ${tunnelRadiusPct}%, rgba(${
              phys.overdose !== 'none'
                ? '72, 18, 95'
                : visionImpairFrac > 0.28
                  ? '10, 8, 16'
                  : '58, 8, 12'
            }, ${Math.min(0.97, vignetteStrength * 0.92)}) ${Math.min(96, tunnelRadiusPct + 24)}%, rgba(6, 2, 4, 0.99) 100%)`,
          }}
        />
      )}

      {/* Touch Aim Pad (full-viewport swipe-to-look behind HUD buttons; buttons stopPropagation so multi-touch stays clean) */}
      {isTouch && !editMode && snapshot.phase === 'playing' && (
        <div
          className="absolute inset-0 pointer-events-auto touch-none"
          onPointerDown={(e) => {
            if (
              aimPointerId.current !== null ||
              joyPointerId.current === e.pointerId ||
              fireLookRef.current?.id === e.pointerId
            ) {
              return;
            }
            aimPointerId.current = e.pointerId;
            lastAimPt.current = { x: e.clientX, y: e.clientY };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (aimPointerId.current !== e.pointerId) return;
            const dx = e.clientX - lastAimPt.current.x;
            const dy = e.clientY - lastAimPt.current.y;
            lastAimPt.current = { x: e.clientX, y: e.clientY };
            onTouchLookDelta(dx, dy);
          }}
          onPointerUp={(e) => {
            if (aimPointerId.current === e.pointerId) {
              aimPointerId.current = null;
            }
          }}
          onPointerCancel={(e) => {
            if (aimPointerId.current === e.pointerId) {
              aimPointerId.current = null;
            }
          }}
        />
      )}

      {/* Unconscious / Cardiac Arrest Blackout Overlay — Wait-Only (No actions, no vitals inspection) */}
      {!editMode &&
        snapshot.phase === 'playing' &&
        (phys.consciousness === 'unconscious' ||
          phys.consciousness === 'cardiacArrest') && (
          <div
            className={`absolute inset-0 z-30 flex items-center justify-center p-4 pointer-events-auto ${
              isWakeDanger ? 'bg-[#120306]/98' : 'bg-[#030508]/98'
            }`}
          >
            <div
              className={`max-w-md w-full rounded-lg bg-[#0a0d14] border p-5 text-center shadow-2xl ${
                isWakeDanger ? 'border-red-500/70' : 'border-amber-400/45'
              }`}
            >
              <div
                className={`text-xs font-mono-num uppercase tracking-widest mb-1 ${
                  isWakeDanger ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                {phys.consciousness === 'cardiacArrest'
                  ? 'ЗУПИНКА СЕРЦЯ / CARDIAC ARREST'
                  : 'ВТРАТА СВІДОМОСТІ / UNCONSCIOUS'}
              </div>

              <h3 className="font-display text-xl font-bold text-white mb-3">
                {phys.consciousness === 'cardiacArrest'
                  ? 'Серце зупинилось!'
                  : 'Ви знепритомніли'}
              </h3>

              {/* Circular Gauge with Sawtooth ("Пила") Edge Line */}
              <div className="relative w-44 h-44 mx-auto mb-3 flex items-center justify-center">
                <svg viewBox="0 0 180 180" className="w-full h-full overflow-visible">
                  <circle
                    cx="90"
                    cy="90"
                    r="70"
                    fill="rgba(8, 12, 20, 0.9)"
                    stroke={isWakeDanger ? 'rgba(239,68,68,0.22)' : 'rgba(245,158,11,0.18)'}
                    strokeWidth="2"
                  />
                  {/* Background sawtooth ring track */}
                  <path
                    d={sawTrackPath}
                    fill="none"
                    stroke={isWakeDanger ? 'rgba(239,68,68,0.28)' : 'rgba(245,158,11,0.22)'}
                    strokeWidth="2"
                    strokeLinejoin="miter"
                  />
                  {/* Active animated sawtooth ("пила") wake-up progress ring */}
                  {sawActivePath && (
                    <path
                      d={sawActivePath}
                      fill="none"
                      stroke={
                        isWakeDanger
                          ? '#ef4444'
                          : wakeProgress > 0.72
                            ? '#34d399'
                            : '#f59e0b'
                      }
                      strokeWidth="3.2"
                      strokeLinejoin="miter"
                      style={{
                        filter: isWakeDanger
                          ? 'drop-shadow(0 0 8px rgba(239,68,68,0.85))'
                          : 'drop-shadow(0 0 6px rgba(245,158,11,0.65))',
                      }}
                    />
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4">
                  <span
                    className={`font-mono-num text-2xl font-extrabold leading-none ${
                      isWakeDanger ? 'text-red-400' : 'text-amber-300'
                    }`}
                  >
                    {phys.consciousness === 'cardiacArrest'
                      ? `${Math.max(0, Math.ceil(16 - phys.cardiacArrestTimer))}с`
                      : `~${wakeRemainingSec}с`}
                  </span>
                  <span className="text-[10px] text-slate-300 mt-1 leading-tight">
                    {phys.consciousness === 'cardiacArrest'
                      ? 'критичний стан'
                      : 'орієнтовно до пробудження'}
                  </span>
                </div>
              </div>

              {isWakeDanger && (
                <div className="mb-3 px-3 py-1.5 rounded bg-red-950/90 border border-red-500/60 text-[11px] text-red-200 font-semibold">
                  ⚠ Червона лінія: критичний стан — є шанс не прокинутись вчасно!
                </div>
              )}

              <p className="text-xs text-slate-400 leading-relaxed">
                У несвідомому стані лікування, інвентар та огляд стану недоступні — залишається лише чекати.
              </p>
            </div>
          </div>
        )}

      {/* Non-blocking PC Pointer-Lock Hint when unlocked */}
      {!isTouch &&
        !editMode &&
        snapshot.phase === 'playing' &&
        !isKnockedOut &&
        !snapshot.pointerLocked && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-25 pointer-events-none px-3">
            <div className="px-3 py-1 rounded bg-[#0b0e14]/82 border border-white/15 text-[11px] text-slate-200 whitespace-nowrap shadow">
              Натисніть на екран для захвату миші · Або затисніть ПКМ/ЛКМ для огляду
            </div>
          </div>
        )}

      {/* Center Tactical Crosshair (no disposition color spoilers) */}
      {!editMode && snapshot.phase === 'playing' && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
          <div
            className={`w-2 h-2 rounded-full border ${
              activeWeapon === 'reality_crusher'
                ? 'border-sky-400 bg-sky-400/40 w-3 h-3'
                : 'border-white/90 bg-white/40'
            }`}
          />
          {snapshot.isReloading && (
            <span className="mt-3 text-[11px] font-mono-num text-amber-300 bg-[#0b0e14]/85 px-2 py-0.5 rounded">
              Перезарядка / Reloading…
            </span>
          )}
        </div>
      )}

      {/* Top-Right Compact Utility Controls (only Fullscreen & Pause when unconscious) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className={`absolute top-2 right-2 sm:top-3 sm:right-3 z-35 flex items-center pointer-events-auto ${
          isTouch ? 'gap-1' : 'gap-1.5'
        }`}
      >
        {(editMode ||
          (phys.consciousness !== 'unconscious' &&
            phys.consciousness !== 'cardiacArrest')) && (
          <>
            <button
              type="button"
              onClick={onAdvanceTime}
              title="Перемотати час (+4 год) [T]"
              className={`${
                isPortraitPhone ? 'min-h-[42px] px-2' : 'min-h-[44px] px-2.5'
              } rounded bg-[#0b0e14]/88 hover:bg-[#171d28] border border-white/15 text-slate-200 text-[11px] font-mono-num flex items-center gap-1 cursor-pointer`}
            >
              {snapshot.timeOfDay >= 6 && snapshot.timeOfDay < 19 ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-sky-300" />
              )}
              <span className={isPortraitPhone ? 'text-[10px]' : ''}>
                {String(Math.floor(snapshot.timeOfDay)).padStart(2, '0')}
                {isPortraitPhone ? 'ч' : ':00'}
              </span>
            </button>

            <button
              type="button"
              onClick={onCycleCamera}
              title="Змінити камеру (1P / 3P / Free) [V]"
              className={`${
                isPortraitPhone ? 'min-h-[42px] px-2' : 'min-h-[44px] px-2.5'
              } rounded border text-[11px] font-mono-num flex items-center gap-1 cursor-pointer ${
                snapshot.cameraMode === 'free'
                  ? 'bg-sky-900/85 border-sky-400/50 text-sky-200'
                  : snapshot.cameraMode === 'third'
                    ? 'bg-emerald-950/85 border-emerald-400/40 text-emerald-200'
                    : 'bg-[#0b0e14]/88 hover:bg-[#171d28] border-white/15 text-slate-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span className={isPortraitPhone ? 'text-[10px]' : ''}>
                {snapshot.cameraMode === 'first'
                  ? '1P'
                  : snapshot.cameraMode === 'third'
                    ? '3P'
                    : 'FREE'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleFlashlight}
              title="Ліхтарик / Flashlight [F]"
              className={`${
                isPortraitPhone
                  ? 'min-h-[42px] min-w-[40px] px-2'
                  : 'min-h-[44px] min-w-[44px] px-2.5'
              } rounded border text-[11px] font-mono-num flex items-center justify-center gap-1 cursor-pointer ${
                snapshot.flashlightOn
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                  : 'bg-[#0b0e14]/88 hover:bg-[#171d28] border-white/15 text-slate-300'
              }`}
              aria-label="Flashlight"
            >
              <Flashlight className="w-4 h-4" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={toggleFullscreen}
          title="Повний екран / Fullscreen"
          className={`${
            isPortraitPhone
              ? 'min-h-[42px] min-w-[40px] px-2'
              : 'min-h-[44px] min-w-[44px] px-2.5'
          } rounded bg-[#0b0e14]/88 hover:bg-[#171d28] border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer`}
          aria-label="Fullscreen"
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4 text-sky-300" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onPause}
          className={`${
            isPortraitPhone
              ? 'min-h-[42px] min-w-[40px] px-2'
              : 'min-h-[44px] min-w-[44px] px-3'
          } rounded bg-[#0b0e14]/88 hover:bg-[#171d28] border border-white/15 text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer`}
          aria-label="Pause"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {fsBlockedMsg && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-14 right-2 sm:top-16 sm:right-3 z-40 max-w-xs rounded-lg bg-[#101622]/96 border border-amber-400/50 p-3 shadow-2xl text-xs text-slate-200 pointer-events-auto flex flex-col gap-2"
        >
          <div className="flex items-start justify-between gap-2">
            <span>
              Вбудований фрейм блокує повний екран. Натисніть <strong className="text-white">F11</strong> або відкрийте гру в окремій вкладці:
            </span>
            <button
              type="button"
              onClick={() => setFsBlockedMsg(false)}
              className="text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Відкрити в новій вкладці</span>
          </a>
        </div>
      )}

      {/* Combat & Medical Event Feed */}
      {!editMode && snapshot.feed.length > 0 && (
        <div
          className={`absolute right-2 sm:right-3 space-y-1 pointer-events-none text-right ${
            isTouch
              ? 'top-14 max-w-[54vw] sm:max-w-xs'
              : 'top-16 max-w-xs'
          }`}
        >
          {snapshot.feed.slice(0, isTouch ? 2 : 3).map((msg) => (
            <div
              key={msg.id}
              className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded text-[10px] sm:text-[11px] font-medium bg-[#0b0e14]/88 border truncate ${
                msg.tone === 'danger'
                  ? 'border-red-500/40 text-red-200'
                  : msg.tone === 'warn'
                    ? 'border-amber-500/40 text-amber-200'
                    : msg.tone === 'friendly'
                      ? 'border-emerald-500/40 text-emerald-200'
                      : 'border-white/10 text-slate-200'
              }`}
            >
              {txt(msg.text)}
            </div>
          ))}
        </div>
      )}

      {/* Widget 1: Player Vitals & 6-Limb Trauma Mini-Diagram */}
      {isTouch && !editMode ? (
        hudConfig.widgets.vitals.visible && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onOpenMedical()}
            style={{
              left: `${hudConfig.widgets.vitals.xPct}%`,
              top: `${hudConfig.widgets.vitals.yPct}%`,
              opacity: hudConfig.widgets.vitals.opacity,
              transform: `scale(${hudConfig.widgets.vitals.scale})`,
              transformOrigin: 'top left',
            }}
            className="absolute rounded-md bg-[#0b0e14]/88 border border-white/15 px-2 py-1.5 text-xs pointer-events-auto cursor-pointer max-w-[168px] sm:max-w-[215px]"
          >
            <div className="flex items-center gap-2">
              <svg
                width="22"
                height="34"
                viewBox="0 0 28 42"
                className="shrink-0"
              >
                {(
                  [
                    ['head', 10, 1, 8, 8],
                    ['torso', 8, 10, 12, 14],
                    ['leftArm', 21, 10, 5, 13],
                    ['rightArm', 2, 10, 5, 13],
                    ['leftLeg', 15, 25, 5, 15],
                    ['rightLeg', 8, 25, 5, 15],
                  ] as [LimbId, number, number, number, number][]
                ).map(([lid, x, y, w, h]) => {
                  const l = phys.limbs[lid];
                  const bleed = getEffectiveLimbBleed(phys, l);
                  const fill =
                    bleed > 4
                      ? '#ef4444'
                      : bleed > 0.4 || l.fractured || l.shrapnel > 0
                        ? '#f59e0b'
                        : '#10b981';
                  return (
                    <rect key={lid} x={x} y={y} width={w} height={h} rx="1.5" fill={fill} />
                  );
                })}
              </svg>

              <div className="min-w-[104px] sm:min-w-[138px] space-y-1">
                <div className="flex items-center justify-between gap-1 text-[11px] font-mono-num font-bold leading-none">
                  <span className="text-red-400">
                    {hallucFrac > 0.55 && glitchSeed % 5 === 0
                      ? txt('??? L', 0.22)
                      : `${(phys.bloodVolumeMl / 1000).toFixed(1)}L`}
                  </span>
                  <span
                    className={
                      phys.consciousnessPct < 45 || phys.organHealth < 45
                        ? 'text-red-400'
                        : 'text-sky-300'
                    }
                  >
                    {Math.round(phys.consciousnessPct)}%
                  </span>
                </div>

                {/* Blood Progress Bar */}
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-red-500 transition-all"
                    style={{
                      width: `${Math.max(0, Math.min(100, (phys.bloodVolumeMl / phys.maxBloodMl) * 100))}%`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-1 text-[10px] font-mono-num text-emerald-400 leading-none">
                  <span>♥ {Math.round(phys.heartRateBpm)}</span>
                  <span>{Math.round(phys.oxygenPct)}% O₂</span>
                </div>
              </div>
            </div>

            {/* Compact Trauma Indicator Strip under Mobile Vitals (no overlap with joystick!) */}
            {(totalBleed + phys.internalBleedRate > 0.3 ||
              phys.pain > 20 ||
              phys.shockLevel > 22 ||
              anyFracture ||
              anyShrapnel ||
              phys.infectionPhase === 2 ||
              phys.overdose !== 'none') && (
              <div className="mt-1 pt-1 border-t border-white/10 flex flex-wrap items-center gap-1 text-[10px] font-bold leading-none">
                {totalBleed + phys.internalBleedRate > 0.3 && (
                  <span className="text-red-400 font-mono-num">
                    🩸-{(totalBleed + phys.internalBleedRate).toFixed(1)}
                  </span>
                )}
                {anyFracture && <span className="text-orange-300">🦴</span>}
                {anyShrapnel && <span className="text-amber-300">✕Улам</span>}
                {phys.pain > 20 && <span className="text-amber-300">⚡</span>}
                {phys.shockLevel > 22 && <span className="text-red-300">!Шок</span>}
                {phys.infectionPhase === 2 && (
                  <span className="text-lime-300">☣{Math.round(phys.sepsis)}%</span>
                )}
                {phys.overdose !== 'none' && (
                  <span className="text-purple-300">ОД</span>
                )}
              </div>
            )}
          </div>
        )
      ) : (
        <div
          style={{
            ...widgetStyle('vitals'),
            transform: `translate(0, 0) scale(${hudConfig.widgets.vitals.scale})`,
            transformOrigin: 'top left',
          }}
          onPointerDown={(e) => startWidgetDrag('vitals', e)}
          onPointerMove={moveWidgetDrag}
          onPointerUp={endWidgetDrag}
          className={`absolute rounded-md bg-[#0b0e14]/88 border border-white/12 p-2.5 text-xs pointer-events-auto ${editBoxClass}`}
        >
          <div className="flex items-center gap-3">
            {/* Mini 6-Limb Status Silhouette */}
            <svg
              width="28"
              height="42"
              viewBox="0 0 28 42"
              onClick={() => !editMode && onOpenMedical()}
              className="cursor-pointer shrink-0"
            >
              {(
                [
                  ['head', 10, 1, 8, 8],
                  ['torso', 8, 10, 12, 14],
                  ['leftArm', 21, 10, 5, 13],
                  ['rightArm', 2, 10, 5, 13],
                  ['leftLeg', 15, 25, 5, 15],
                  ['rightLeg', 8, 25, 5, 15],
                ] as [LimbId, number, number, number, number][]
              ).map(([lid, x, y, w, h]) => {
                const l = phys.limbs[lid];
                const bleed = getEffectiveLimbBleed(phys, l);
                const fill =
                  bleed > 4
                    ? '#ef4444'
                    : bleed > 0.4 || l.fractured || l.shrapnel > 0
                      ? '#f59e0b'
                      : '#10b981';
                return <rect key={lid} x={x} y={y} width={w} height={h} rx="1.5" fill={fill} />;
              })}
            </svg>

            <div className="space-y-0.5 min-w-[148px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{txt('Кров')}</span>
                <span className="font-mono-num font-bold text-red-400">
                  {hallucFrac > 0.55 && glitchSeed % 5 === 0
                    ? txt('??? mL', 0.22)
                    : txt(`${Math.round(phys.bloodVolumeMl)} mL`)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{txt('Пульс / SpO2')}</span>
                <span className="font-mono-num font-bold text-emerald-400">
                  {hallucFrac > 0.58 && glitchSeed % 4 === 1
                    ? txt(`${Math.round(phys.heartRateBpm + 42)} · ??%`, 0.2)
                    : txt(`${Math.round(phys.heartRateBpm)} · ${Math.round(phys.oxygenPct)}%`)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{txt('Свід. / Орг.')}</span>
                <span
                  className={`font-mono-num font-bold ${
                    phys.consciousnessPct < 45 || phys.organHealth < 45
                      ? 'text-red-400'
                      : 'text-sky-300'
                  }`}
                >
                  {txt(`${Math.round(phys.consciousnessPct)}% · ${Math.round(phys.organHealth)}%`)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{txt('Імунітет')}</span>
                <span
                  className={`font-mono-num font-bold ${
                    phys.immunityPct < 35
                      ? 'text-red-400'
                      : phys.immunityPct < 65
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                  }`}
                >
                  {txt(
                    `${Math.round(phys.immunityPct)}%${phys.antibioticLevel > 2 ? ' · АБХ' : ''}`,
                  )}
                </span>
              </div>
              {(totalBleed > 0.3 || phys.internalBleedRate > 0.2) && (
                <div className="text-[11px] font-mono-num text-red-400 font-semibold">
                  {txt(`Кровотеча: -${(totalBleed + phys.internalBleedRate).toFixed(1)} mL/s`)}
                </div>
              )}
              {phys.infectionPhase === 2 && (
                <div className="text-[11px] font-semibold text-lime-300">
                  {txt(`☣ ІНФЕКЦІЯ Ф.2 (${Math.round(phys.sepsis)}% сепсис)`)}
                </div>
              )}
              {worstOrgan.val < 78 && (
                <div
                  className={`text-[11px] font-semibold ${
                    worstOrgan.val < 42 ? 'text-red-400' : 'text-amber-300'
                  }`}
                >
                  {txt(`⚠ ${worstOrgan.label}: ${Math.round(worstOrgan.val)}%`)}
                </div>
              )}
              {phys.postWakeDebuffTimer > 0 && (
                <div className="text-[11px] font-semibold text-sky-300">
                  {txt(`😵 Дезорієнтація (${Math.ceil(phys.postWakeDebuffTimer)}с)`)}
                </div>
              )}
              {phys.overdose !== 'none' && (
                <div className="text-[11px] font-semibold text-purple-300">
                  {txt(`ПЕРЕДОЗ (${phys.overdose.toUpperCase()})`)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Widget 2 + Quick Actions: Desktop Individual Widgets OR Mobile Unified Bottom-Center Tactical Dock */}
      {isTouch && !editMode ? (
        <>
          {/* Expandable Mobile Weapon Drawer above Dock */}
          {weaponPickerOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-sm rounded-lg bg-[#0b0e14]/96 border border-white/20 p-2 shadow-2xl pointer-events-auto"
            >
              <div className="grid grid-cols-2 gap-1.5">
                {inventory.ownedWeapons.map((wid) => {
                  const def = WEAPON_DEFS[wid];
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={() => {
                        onSelectWeapon(wid);
                        setWeaponPickerOpen(false);
                      }}
                      className={`min-h-[44px] px-2.5 py-1.5 rounded text-left border cursor-pointer flex items-center justify-between gap-1 ${
                        wid === activeWeapon
                          ? 'bg-red-600/90 border-red-400 text-white'
                          : 'bg-[#151c27] border-white/10 text-slate-200'
                      }`}
                    >
                      <span className="text-xs font-bold truncate">{def.nameUk}</span>
                      {def.kind === 'firearm' && (
                        <span className="text-[10px] font-mono-num opacity-85 shrink-0">
                          {inventory.magAmmo[wid]}/{inventory.reserveAmmo[def.caliber]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bottom-Center Clean Mobile Tactical Dock */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`absolute bottom-2 left-1/2 -translate-x-1/2 z-25 pointer-events-auto flex ${
              isPortraitPhone
                ? 'flex-col items-center gap-1.5 w-[94vw] max-w-[360px]'
                : 'flex-row items-center gap-2'
            }`}
          >
            {/* Compact Weapon Switcher Pill-Free Strip */}
            {hudConfig.widgets.weapon.visible && (
              <div className="flex items-center rounded-md bg-[#0b0e14]/90 border border-white/15 overflow-hidden shadow-lg">
                <button
                  type="button"
                  onClick={() => cycleWeapon(-1)}
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center text-slate-300 hover:bg-white/10 active:bg-white/15 cursor-pointer"
                  aria-label="Попередня зброя"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setWeaponPickerOpen((v) => !v)}
                  className="min-h-[44px] px-2.5 flex items-center gap-2 text-left cursor-pointer hover:bg-white/5"
                >
                  <div className="leading-tight">
                    <div className="text-[11px] font-display font-bold text-white max-w-[110px] truncate">
                      {txt(activeDef.nameUk)}
                    </div>
                    <div className="text-[11px] font-mono-num font-bold text-amber-300">
                      {activeDef.kind === 'firearm'
                        ? txt(`${inventory.magAmmo[activeWeapon]} / ${inventory.reserveAmmo[activeDef.caliber]}`)
                        : activeDef.id === 'frag_grenade'
                          ? txt(`x${inventory.reserveAmmo.frag}`)
                          : txt(activeDef.nameEn)}
                    </div>
                  </div>
                  <ChevronUp
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                      weaponPickerOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => cycleWeapon(1)}
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center text-slate-300 hover:bg-white/10 active:bg-white/15 cursor-pointer"
                  aria-label="Наступна зброя"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Quick Med / Bag / Gesture Buttons */}
            <div className="flex items-center gap-1.5">
              {hudConfig.widgets.btn_med.visible && (
                <button
                  type="button"
                  onClick={onOpenMedical}
                  className={`min-h-[44px] px-3 rounded-md border text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg ${
                    totalBleed + phys.internalBleedRate > 0.3 ||
                    anyFracture ||
                    anyShrapnel ||
                    phys.consciousnessPct < 65
                      ? 'bg-red-950/92 border-red-400 text-red-200 animate-pulse'
                      : 'bg-[#0b0e14]/90 border-emerald-500/45 text-emerald-300'
                  }`}
                >
                  <HeartPulse className="w-4 h-4 shrink-0" />
                  <span>Мед</span>
                </button>
              )}

              {hudConfig.widgets.btn_inventory.visible && (
                <button
                  type="button"
                  onClick={onOpenInventory}
                  className="min-h-[44px] px-3 rounded-md bg-[#0b0e14]/90 border border-sky-500/45 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <Backpack className="w-4 h-4 shrink-0" />
                  <span>Сумка</span>
                </button>
              )}

              {hudConfig.widgets.btn_gesture.visible && (
                <button
                  type="button"
                  onClick={() => setGestureOpen((v) => !v)}
                  className="min-h-[44px] px-3 rounded-md bg-[#0b0e14]/90 border border-amber-500/45 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <Hand className="w-4 h-4 shrink-0" />
                  <span>Жест</span>
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Widget 2: Desktop Weapon & Scavenged Arsenal Switcher */}
          <div
            style={{
              ...widgetStyle('weapon'),
              transform: `translate(-100%, -100%) scale(${hudConfig.widgets.weapon.scale})`,
              transformOrigin: 'bottom right',
            }}
            onPointerDown={(e) => startWidgetDrag('weapon', e)}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            className={`absolute rounded-md bg-[#0b0e14]/88 border border-white/12 p-2.5 text-right pointer-events-auto ${editBoxClass}`}
          >
            <div className="text-xs font-display font-bold text-white">
              {txt(activeDef.nameUk)}
            </div>
            <div className="text-[11px] text-slate-400 mb-1.5">
              {activeDef.kind === 'firearm' ? (
                <span className="font-mono-num text-sm font-bold text-amber-300">
                  {hallucFrac > 0.56 && glitchSeed % 6 === 2
                    ? txt('?? / ??', 0.2)
                    : txt(`${inventory.magAmmo[activeWeapon]} / ${inventory.reserveAmmo[activeDef.caliber]}`)}
                </span>
              ) : activeDef.id === 'frag_grenade' ? (
                <span className="font-mono-num text-sm font-bold text-amber-300">
                  {txt(`x${inventory.reserveAmmo.frag}`)}
                </span>
              ) : (
                <span>{txt(activeDef.nameEn)}</span>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-1 max-w-[260px]">
              {inventory.ownedWeapons.map((wid) => (
                <button
                  key={wid}
                  type="button"
                  onClick={() => !editMode && onSelectWeapon(wid)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                    wid === activeWeapon
                      ? 'bg-red-600 border-red-400 text-white'
                      : 'bg-[#161c26] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {WEAPON_DEFS[wid].nameUk.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Widget: Med Bay Quick Button */}
          <button
            type="button"
            style={widgetStyle('btn_med')}
            onPointerDown={(e) => {
              if (editMode) startWidgetDrag('btn_med', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && onOpenMedical()}
            className={`absolute min-h-[44px] px-3 py-2 rounded-md bg-[#0b0e14]/90 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 pointer-events-auto cursor-pointer ${editBoxClass}`}
          >
            <HeartPulse className="w-4 h-4" />
            <span>Медицина (Tab)</span>
          </button>

          {/* Widget: Backpack Inventory Button */}
          <button
            type="button"
            style={widgetStyle('btn_inventory')}
            onPointerDown={(e) => {
              if (editMode) startWidgetDrag('btn_inventory', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && onOpenInventory()}
            className={`absolute min-h-[44px] px-3 py-2 rounded-md bg-[#0b0e14]/90 border border-sky-500/40 text-sky-300 text-xs font-semibold flex items-center gap-1.5 pointer-events-auto cursor-pointer ${editBoxClass}`}
          >
            <Backpack className="w-4 h-4" />
            <span>
              Інвентар (I) · {inventory.totalWeightKg.toFixed(1)}kg
            </span>
          </button>

          {/* Widget: Gesture Communication Button */}
          <button
            type="button"
            style={widgetStyle('btn_gesture')}
            onPointerDown={(e) => {
              if (editMode) startWidgetDrag('btn_gesture', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && setGestureOpen((v) => !v)}
            className={`absolute min-h-[44px] px-3 py-2 rounded-md bg-[#0b0e14]/90 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 pointer-events-auto cursor-pointer ${editBoxClass}`}
          >
            <Hand className="w-4 h-4" />
            <span>Жести (G)</span>
          </button>
        </>
      )}

      {/* PC Bottom Moodle Status Strip (desktop only; mobile shows moodles inside compact top vitals so it never collides with joystick) */}
      {!isTouch && !editMode && snapshot.phase === 'playing' && (
        <div className="absolute bottom-3 left-3 flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenMedical}
            title="Відкрити панель здоров’я (Tab)"
            className="w-9 h-9 rounded bg-[#141920]/95 border-2 border-emerald-500/70 flex items-center justify-center text-emerald-400 hover:bg-[#1b2430] cursor-pointer"
          >
            <HeartPulse className="w-4 h-4" />
          </button>

          {totalBleed + phys.internalBleedRate > 0.3 && (
            <div
              title={`Кровотеча -${(totalBleed + phys.internalBleedRate).toFixed(1)} mL/s`}
              className="w-8 h-8 rounded-full bg-red-900/95 border-2 border-white/85 flex items-center justify-center text-[11px] font-bold text-red-100"
            >
              🩸
            </div>
          )}
          {phys.pain > 20 && (
            <div
              title={`Біль ${Math.round(phys.pain)}%`}
              className="w-8 h-8 rounded-full bg-amber-800/95 border-2 border-white/85 flex items-center justify-center text-[11px] font-bold text-amber-100"
            >
              ⚡
            </div>
          )}
          {phys.shockLevel > 22 && (
            <div
              title={`Шок ${Math.round(phys.shockLevel)}%`}
              className="w-8 h-8 rounded-full bg-red-950/95 border-2 border-white/85 flex items-center justify-center text-[11px] font-bold text-red-200"
            >
              !
            </div>
          )}
          {anyFracture && (
            <div
              title="Перелом кінцівки"
              className="w-8 h-8 rounded-full bg-orange-800/95 border-2 border-white/85 flex items-center justify-center text-[11px] font-bold text-orange-100"
            >
              🦴
            </div>
          )}
          {anyShrapnel && (
            <div
              title="Стороннє тіло / Уламок"
              className="w-8 h-8 rounded-full bg-stone-800/95 border-2 border-white/85 flex items-center justify-center text-[11px] font-bold text-amber-200"
            >
              ✕
            </div>
          )}
          {phys.oxygenPct < 88 && (
            <div
              title={`Гіпоксія ${Math.round(phys.oxygenPct)}%`}
              className="w-8 h-8 rounded-full bg-cyan-900/95 border-2 border-white/85 flex items-center justify-center text-[10px] font-bold text-cyan-100"
            >
              O₂
            </div>
          )}
          {phys.infectionPhase === 2 && (
            <div
              title={`Інфекція Фаза 2 · Сепсис ${Math.round(phys.sepsis)}%`}
              className="w-8 h-8 rounded-full bg-lime-900/95 border-2 border-lime-400 flex items-center justify-center text-[10px] font-bold text-lime-100"
            >
              ☣2
            </div>
          )}
          {phys.overdose !== 'none' && (
            <div
              title={`Передозування: ${phys.overdose}`}
              className="w-8 h-8 rounded-full bg-purple-900/95 border-2 border-white/85 flex items-center justify-center text-[10px] font-bold text-purple-100"
            >
              ☣
            </div>
          )}
        </div>
      )}

      {/* Gesture Communication Radial / Grid Popover */}
      {gestureOpen && !editMode && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-35 w-80 max-w-[92vw] rounded-lg bg-[#0d1118]/96 border border-white/20 p-3 shadow-2xl pointer-events-auto"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="font-display text-xs font-bold text-white uppercase">
              Комунікація з ботами / Gestures
            </span>
            <button
              type="button"
              onClick={() => setGestureOpen(false)}
              className="min-w-[36px] min-h-[36px] text-xs text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {GESTURE_DEFS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  onTriggerGesture(g.id);
                  setGestureOpen(false);
                }}
                className="min-h-[48px] p-2 rounded bg-[#161d29] hover:bg-[#202a3b] border border-white/10 text-left cursor-pointer"
              >
                <div className="text-xs font-bold text-white">{g.nameUk}</div>
                <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                  {g.hintUk}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contextual Nearby Loot / Bot Prompt */}
      {(snapshot.nearbyPrompt || editMode) && (
        <button
          type="button"
          style={widgetStyle('btn_interact')}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (editMode) startWidgetDrag('btn_interact', e);
          }}
          onPointerMove={moveWidgetDrag}
          onPointerUp={endWidgetDrag}
          onClick={() => {
            if (editMode) return;
            if (snapshot.nearbyPrompt?.type === 'loot') onOpenLoot();
            else setGestureOpen(true);
          }}
          className={`absolute min-h-[44px] px-4 py-2 rounded-md bg-[#0b0e14]/92 border border-amber-400/50 text-white text-xs font-semibold flex items-center gap-2 pointer-events-auto cursor-pointer shadow-lg ${editBoxClass}`}
        >
          <PackageOpen className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="whitespace-nowrap">
            {editMode
              ? 'Кнопка дії / Interact'
              : snapshot.nearbyPrompt?.type === 'loot'
                ? txt(
                    isTouch
                      ? `Обшукати: ${snapshot.nearbyPrompt.labelUk}`
                      : `[E] Обшукати: ${snapshot.nearbyPrompt.labelUk}`,
                  )
                : txt(`${snapshot.nearbyPrompt?.labelUk ?? ''} — Жести`)}
          </span>
        </button>
      )}

      {/* Touch Controls (Rendered in Touch Mode or HUD Edit Mode) */}
      {(isTouch || editMode) && (
        <>
          {/* Virtual Movement Joystick (with outer forward Sprint Zone) */}
          <div
            style={widgetStyle('joystick')}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editMode) {
                startWidgetDrag('joystick', e);
                return;
              }
              joyPointerId.current = e.pointerId;
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              joyOrigin.current = {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (editMode) {
                moveWidgetDrag(e);
                return;
              }
              if (joyPointerId.current !== e.pointerId) return;
              const maxR = 44;
              let dx = e.clientX - joyOrigin.current.x;
              let dy = e.clientY - joyOrigin.current.y;
              const dist = Math.hypot(dx, dy);
              if (dist > maxR) {
                dx = (dx / dist) * maxR;
                dy = (dy / dist) * maxR;
              }
              const nx = dx / maxR;
              const ny = dy / maxR;
              setJoyKnob({ x: dx, y: dy });
              setJoySprint(ny < -0.82 && Math.hypot(nx, ny) > 0.88);
              onTouchMove(nx, ny);
            }}
            onPointerUp={(e) => {
              if (editMode) {
                endWidgetDrag();
                return;
              }
              if (joyPointerId.current === e.pointerId) {
                joyPointerId.current = null;
                setJoyKnob({ x: 0, y: 0 });
                setJoySprint(false);
                onTouchMove(0, 0);
              }
            }}
            onPointerCancel={(e) => {
              if (joyPointerId.current === e.pointerId) {
                joyPointerId.current = null;
                setJoyKnob({ x: 0, y: 0 });
                setJoySprint(false);
                onTouchMove(0, 0);
              }
            }}
            className={`absolute w-28 h-28 rounded-full bg-[#0b0e14]/70 border-2 flex items-center justify-center pointer-events-auto touch-none transition-colors ${
              joySprint ? 'border-amber-400/80 shadow-[0_0_14px_rgba(251,191,36,0.35)]' : 'border-white/20'
            } ${editBoxClass}`}
          >
            <span
              className={`absolute top-1 text-[9px] font-bold tracking-wider pointer-events-none ${
                joySprint ? 'text-amber-300' : 'text-slate-500'
              }`}
            >
              БІГ
            </span>
            <div
              className="w-11 h-11 rounded-full bg-white/82 border border-slate-900 pointer-events-none shadow"
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            />
          </div>

          {/* Touch Fire Button — SIMULTANEOUS FIRE + SAME-FINGER CAMERA AIM */}
          <button
            type="button"
            style={widgetStyle('btn_fire')}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editMode) {
                startWidgetDrag('btn_fire', e);
                return;
              }
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              fireLookRef.current = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
              };
              setFireHeldUi(true);
              onTouchFire(true);
            }}
            onPointerMove={(e) => {
              if (editMode) {
                moveWidgetDrag(e);
                return;
              }
              if (fireLookRef.current && fireLookRef.current.id === e.pointerId) {
                const dx = e.clientX - fireLookRef.current.x;
                const dy = e.clientY - fireLookRef.current.y;
                fireLookRef.current.x = e.clientX;
                fireLookRef.current.y = e.clientY;
                if (dx !== 0 || dy !== 0) {
                  onTouchLookDelta(dx, dy);
                }
              }
            }}
            onPointerUp={(e) => {
              if (editMode) {
                endWidgetDrag();
                return;
              }
              if (fireLookRef.current?.id === e.pointerId) {
                fireLookRef.current = null;
                setFireHeldUi(false);
                onTouchFire(false);
              }
            }}
            onPointerCancel={(e) => {
              if (fireLookRef.current?.id === e.pointerId) {
                fireLookRef.current = null;
                setFireHeldUi(false);
                onTouchFire(false);
              }
            }}
            className={`absolute w-[70px] h-[70px] rounded-full border-2 text-white flex items-center justify-center pointer-events-auto touch-none transition-transform ${
              fireHeldUi
                ? 'bg-red-500 border-white scale-95 shadow-[0_0_18px_rgba(239,68,68,0.65)]'
                : 'bg-red-600/88 border-red-300/75'
            } ${editBoxClass}`}
            aria-label="Fire"
          >
            <Crosshair className="w-7 h-7 pointer-events-none" />
          </button>

          {/* Touch ADS Button */}
          <button
            type="button"
            style={widgetStyle('btn_ads')}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editMode) startWidgetDrag('btn_ads', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && onToggleAds()}
            className={`absolute min-w-[50px] min-h-[50px] rounded-full border text-[11px] font-bold pointer-events-auto touch-none cursor-pointer ${
              snapshot.isAiming
                ? 'bg-sky-600/90 border-sky-300 text-white shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                : 'bg-[#0b0e14]/85 border-white/25 text-white'
            } ${editBoxClass}`}
          >
            ADS
          </button>

          {/* Touch Reload Button */}
          <button
            type="button"
            style={widgetStyle('btn_reload')}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editMode) startWidgetDrag('btn_reload', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && onReload()}
            className={`absolute min-w-[48px] min-h-[48px] rounded-full bg-[#0b0e14]/85 border border-white/25 text-white flex items-center justify-center pointer-events-auto touch-none cursor-pointer ${editBoxClass}`}
            aria-label="Reload"
          >
            <RotateCcw className={`w-4 h-4 ${snapshot.isReloading ? 'animate-spin text-amber-300' : ''}`} />
          </button>

          {/* Touch Jump */}
          <button
            type="button"
            style={widgetStyle('btn_jump')}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editMode) startWidgetDrag('btn_jump', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && onJump()}
            className={`absolute min-w-[48px] min-h-[48px] rounded-full bg-[#0b0e14]/85 border border-white/25 text-[11px] font-bold text-white pointer-events-auto touch-none cursor-pointer ${editBoxClass}`}
          >
            СТР
          </button>

          {/* Touch Crouch */}
          <button
            type="button"
            style={widgetStyle('btn_crouch')}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editMode) startWidgetDrag('btn_crouch', e);
            }}
            onPointerMove={moveWidgetDrag}
            onPointerUp={endWidgetDrag}
            onClick={() => !editMode && onCrouch()}
            className={`absolute min-w-[48px] min-h-[48px] rounded-full border text-[10px] font-bold pointer-events-auto touch-none cursor-pointer ${
              snapshot.isCrouching
                ? 'bg-amber-600/90 border-amber-300 text-white'
                : 'bg-[#0b0e14]/85 border-white/25 text-white'
            } ${editBoxClass}`}
          >
            {snapshot.isCrouching ? 'ВСТ' : 'СІСТ'}
          </button>

          {/* Reality Crusher Fling Button */}
          {(snapshot.crusherHolding || editMode) && (
            <button
              type="button"
              style={widgetStyle('btn_crusher_push')}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (editMode) startWidgetDrag('btn_crusher_push', e);
              }}
              onPointerMove={moveWidgetDrag}
              onPointerUp={endWidgetDrag}
              onClick={() => !editMode && onCrusherThrow()}
              className={`absolute min-h-[44px] px-3 rounded-md bg-sky-600/90 border border-sky-300 text-xs font-bold text-white pointer-events-auto touch-none cursor-pointer ${editBoxClass}`}
            >
              Кинути
            </button>
          )}
        </>
      )}

      {/* HUD Layout Customizer Floating Inspector Bar */}
      {editMode && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[94vw] max-w-xl rounded-lg bg-[#0d1118]/96 border border-sky-400/50 p-3 shadow-2xl pointer-events-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
              <Sliders className="w-4 h-4" />
              <span>
                Редактор HUD: перетягуйте елементи · Обрано:{' '}
                <span className="text-white">{WIDGET_LABELS[selectedWidget]}</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateConfig(structuredClone(DEFAULT_HUD_LAYOUT))}
                className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] text-white cursor-pointer"
              >
                Скинути
              </button>
              <button
                type="button"
                onClick={onExitEditMode}
                className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Готово</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 items-center text-[11px] text-slate-300">
            <label className="flex flex-col gap-1">
              <span>Розмір: {Math.round(hudConfig.widgets[selectedWidget].scale * 100)}%</span>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.05}
                value={hudConfig.widgets[selectedWidget].scale}
                onChange={(e) =>
                  onUpdateConfig({
                    ...hudConfig,
                    widgets: {
                      ...hudConfig.widgets,
                      [selectedWidget]: {
                        ...hudConfig.widgets[selectedWidget],
                        scale: parseFloat(e.target.value),
                      },
                    },
                  })
                }
                className="accent-sky-400"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Прозорість: {Math.round(hudConfig.widgets[selectedWidget].opacity * 100)}%</span>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={hudConfig.widgets[selectedWidget].opacity}
                onChange={(e) =>
                  onUpdateConfig({
                    ...hudConfig,
                    widgets: {
                      ...hudConfig.widgets,
                      [selectedWidget]: {
                        ...hudConfig.widgets[selectedWidget],
                        opacity: parseFloat(e.target.value),
                      },
                    },
                  })
                }
                className="accent-sky-400"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  ...hudConfig,
                  widgets: {
                    ...hudConfig.widgets,
                    [selectedWidget]: {
                      ...hudConfig.widgets[selectedWidget],
                      visible: !hudConfig.widgets[selectedWidget].visible,
                    },
                  },
                })
              }
              className="min-h-[38px] px-2 rounded bg-[#161e2b] border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {hudConfig.widgets[selectedWidget].visible ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Видимий</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                  <span>Схований</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
