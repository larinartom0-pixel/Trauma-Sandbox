import React, { useEffect, useState } from 'react';
import {
  Backpack,
  HeartPulse,
  PackageOpen,
  Trash2,
  X,
  ArrowRightLeft,
  Hand,
} from 'lucide-react';
import { BACKPACK_TIERS } from '../game/data';
import { canPlaceAt } from '../game/inventory';
import {
  GridContainer,
  GridInventoryItem,
  InventoryState,
  LootBundle,
  WeaponId,
} from '../game/types';
import { MedItemIcon } from './MedItemIcon';

interface LootModalProps {
  mode: 'inventory' | 'loot';
  inventory: InventoryState;
  activeWeapon: WeaponId;
  bundle?: LootBundle | null;
  onMoveBackpackItem: (uid: string, x: number, y: number) => boolean;
  onDropBackpackItem: (uid: string) => void;
  onUseBackpackItem: (uid: string) => void;
  onEquipBackpackItem: (uid: string, source: 'backpack' | 'loot') => boolean;
  onTransferLootItem: (uid: string, targetX?: number, targetY?: number) => boolean;
  onTakeAll: () => void;
  onOpenMedical: () => void;
  onClose: () => void;
}

export const LootModal: React.FC<LootModalProps> = ({
  mode,
  inventory,
  activeWeapon,
  bundle,
  onMoveBackpackItem,
  onDropBackpackItem,
  onUseBackpackItem,
  onEquipBackpackItem,
  onTransferLootItem,
  onTakeAll,
  onOpenMedical,
  onClose,
}) => {
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<'backpack' | 'loot' | null>(null);
  const [draggedUid, setDraggedUid] = useState<string | null>(null);
  const [draggedSource, setDraggedSource] = useState<'backpack' | 'loot' | null>(null);
  const [mobileTab, setMobileTab] = useState<'loot' | 'backpack'>(
    mode === 'loot' ? 'loot' : 'backpack',
  );
  const [viewportW, setViewportW] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024,
  );

  useEffect(() => {
    setMobileTab(mode === 'loot' ? 'loot' : 'backpack');
  }, [mode]);

  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isNarrow = viewportW < 768;

  const getCellPx = (cols: number) => {
    if (isNarrow) {
      return Math.max(30, Math.min(46, Math.floor((viewportW - 54) / Math.max(1, cols))));
    }
    if (mode === 'loot' && bundle) {
      return Math.max(36, Math.min(46, Math.floor((Math.min(896, viewportW) * 0.44 - 36) / Math.max(1, cols))));
    }
    return 48;
  };

  const selectedItem: GridInventoryItem | null =
    selectedSource === 'backpack'
      ? inventory.backpack.items.find((i) => i.uid === selectedUid) ?? null
      : selectedSource === 'loot' && bundle
        ? bundle.grid.items.find((i) => i.uid === selectedUid) ?? null
        : null;

  const weightPct = Math.min(
    100,
    Math.round((inventory.totalWeightKg / Math.max(1, inventory.maxWeightKg)) * 100),
  );
  const overweight = inventory.totalWeightKg > inventory.maxWeightKg;

  const handleBackpackCellClick = (x: number, y: number) => {
    if (!selectedUid) return;
    if (selectedSource === 'backpack') {
      if (onMoveBackpackItem(selectedUid, x, y)) {
        setSelectedUid(null);
        setSelectedSource(null);
      }
    } else if (selectedSource === 'loot') {
      if (onTransferLootItem(selectedUid, x, y)) {
        setSelectedUid(null);
        setSelectedSource(null);
      }
    }
  };

  const renderGrid = (
    grid: GridContainer,
    source: 'backpack' | 'loot',
    titleUk: string,
    titleEn: string,
  ) => {
    const cellPx = getCellPx(grid.cols);
    const compactTile = cellPx < 40;

    const cells: { x: number; y: number }[] = [];
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        cells.push({ x, y });
      }
    }

    const activeMovingItem =
      draggedUid && draggedSource === 'backpack'
        ? inventory.backpack.items.find((i) => i.uid === draggedUid)
        : draggedUid && draggedSource === 'loot' && bundle
          ? bundle.grid.items.find((i) => i.uid === draggedUid)
          : selectedItem;

    return (
      <div className="bg-[#0b0f16] border border-white/15 rounded p-2.5 sm:p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white uppercase tracking-wide truncate">
              {titleUk}
            </div>
            <div className="text-[11px] text-slate-400 truncate">{titleEn}</div>
          </div>
          {source === 'backpack' && (
            <div className="text-right font-mono-num shrink-0">
              <div
                className={`text-xs font-bold ${
                  overweight ? 'text-red-400' : 'text-sky-300'
                }`}
              >
                {inventory.totalWeightKg.toFixed(1)} / {inventory.maxWeightKg} kg
              </div>
              <div className="w-20 sm:w-24 h-1.5 bg-white/10 rounded overflow-hidden mt-0.5 ml-auto">
                <div
                  className={`h-full ${
                    overweight
                      ? 'bg-red-500'
                      : weightPct > 78
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                  }`}
                  style={{ width: `${weightPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Grid Container */}
        <div
          className="relative mx-auto select-none border border-[#2d3644] bg-[#070a0e]"
          style={{
            width: grid.cols * cellPx,
            height: grid.rows * cellPx,
          }}
        >
          {/* Background Grid Cells */}
          {cells.map(({ x, y }) => {
            const canPreview =
              source === 'backpack' &&
              activeMovingItem &&
              canPlaceAt(
                grid,
                x,
                y,
                activeMovingItem.w,
                activeMovingItem.h,
                selectedSource === 'backpack' || draggedSource === 'backpack'
                  ? activeMovingItem.uid
                  : undefined,
              );
            return (
              <div
                key={`${x}_${y}`}
                onClick={() => source === 'backpack' && handleBackpackCellClick(x, y)}
                onDragOver={(e) => {
                  if (source === 'backpack') e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (source !== 'backpack' || !draggedUid) return;
                  if (draggedSource === 'backpack') {
                    onMoveBackpackItem(draggedUid, x, y);
                  } else if (draggedSource === 'loot') {
                    onTransferLootItem(draggedUid, x, y);
                  }
                  setDraggedUid(null);
                  setDraggedSource(null);
                  setSelectedUid(null);
                  setSelectedSource(null);
                }}
                style={{
                  left: x * cellPx,
                  top: y * cellPx,
                  width: cellPx,
                  height: cellPx,
                }}
                className={`absolute border border-[#1d2430] ${
                  canPreview ? 'bg-emerald-500/10 hover:bg-emerald-500/25 cursor-pointer' : ''
                }`}
              />
            );
          })}

          {/* Placed Items */}
          {grid.items.map((item) => {
            const isSelected = selectedUid === item.uid && selectedSource === source;
            const isEquipped =
              source === 'backpack' &&
              item.category === 'weapon' &&
              item.weaponId === activeWeapon;

            return (
              <div
                key={item.uid}
                draggable
                onDragStart={() => {
                  setDraggedUid(item.uid);
                  setDraggedSource(source);
                  setSelectedUid(item.uid);
                  setSelectedSource(source);
                }}
                onDragEnd={() => {
                  setDraggedUid(null);
                  setDraggedSource(null);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (source === 'loot') {
                    if (isSelected) {
                      onTransferLootItem(item.uid);
                      setSelectedUid(null);
                      setSelectedSource(null);
                    } else {
                      setSelectedUid(item.uid);
                      setSelectedSource('loot');
                    }
                  } else {
                    if (isSelected) {
                      setSelectedUid(null);
                      setSelectedSource(null);
                    } else {
                      setSelectedUid(item.uid);
                      setSelectedSource('backpack');
                    }
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (item.category === 'backpack') {
                    onEquipBackpackItem(item.uid, source);
                    setSelectedUid(null);
                    setSelectedSource(null);
                  } else if (source === 'loot') {
                    onTransferLootItem(item.uid);
                  } else {
                    onUseBackpackItem(item.uid);
                  }
                }}
                style={{
                  left: item.x * cellPx + 2,
                  top: item.y * cellPx + 2,
                  width: item.w * cellPx - 4,
                  height: item.h * cellPx - 4,
                  borderColor: isSelected
                    ? '#ffffff'
                    : isEquipped
                      ? '#ef4444'
                      : item.accentColor,
                }}
                className={`absolute rounded-sm border bg-[#141b25]/96 p-0.5 sm:p-1 flex flex-col justify-between cursor-pointer overflow-hidden shadow ${
                  isSelected ? 'ring-2 ring-white z-10' : ''
                }`}
                title={`${item.nameUk} (${item.weightKg.toFixed(2)} kg)`}
              >
                {item.medId && (
                  <MedItemIcon
                    medId={item.medId}
                    className={`absolute inset-0 m-auto opacity-85 pointer-events-none ${
                      compactTile ? 'w-5 h-5' : 'w-7 h-7'
                    }`}
                  />
                )}
                {item.category === 'backpack' && (
                  <Backpack
                    className={`absolute inset-0 m-auto opacity-85 pointer-events-none ${
                      compactTile ? 'w-6 h-6' : 'w-8 h-8'
                    }`}
                    style={{ color: item.accentColor }}
                  />
                )}
                <div className="relative z-10 flex items-start justify-between gap-1 leading-none">
                  <span
                    className={`${
                      compactTile ? 'text-[8px]' : 'text-[9px]'
                    } font-bold text-white truncate drop-shadow`}
                    style={{ color: item.accentColor }}
                  >
                    {item.nameUk}
                  </span>
                </div>

                <div
                  className={`relative z-10 flex items-end justify-between font-mono-num leading-none ${
                    compactTile ? 'text-[8px]' : 'text-[9px]'
                  }`}
                >
                  {!compactTile && (
                    <span className="text-slate-300 bg-[#0b0f16]/80 px-0.5 rounded">
                      {item.weightKg.toFixed(1)}kg
                    </span>
                  )}
                  <span className="font-bold text-slate-100 bg-[#0b0f16]/80 px-0.5 rounded ml-auto">
                    {item.medId === 'bandage'
                      ? `${Math.round(item.conditionPct)}%`
                      : item.backpackTier
                        ? `${BACKPACK_TIERS[item.backpackTier].cols}×${BACKPACK_TIERS[item.backpackTier].rows}`
                        : item.quantity > 1
                          ? `x${item.quantity}`
                          : isEquipped
                            ? 'EQP'
                            : ''}
                  </span>
                </div>
              </div>
            );
          })}

          {grid.items.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 pointer-events-none">
              Порожньо / Empty
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-1.5 sm:p-4 bg-[#070a0f]/86 pointer-events-auto overflow-hidden">
      <div className="w-full max-w-4xl max-h-[96dvh] rounded-lg bg-[#0f151e] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-white/10 bg-[#0a0e14] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {mode === 'loot' ? (
              <PackageOpen className="w-5 h-5 text-amber-400 shrink-0" />
            ) : (
              <Backpack className="w-5 h-5 text-sky-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="font-display text-xs sm:text-sm font-bold text-white truncate">
                {mode === 'loot' && bundle
                  ? bundle.labelUk
                  : 'Рюкзак і Спорядження'}
              </h3>
              <p className="hidden sm:block text-[11px] text-slate-400">
                Торкніться предмета, щоб перемістити, взяти чи застосувати
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenMedical}
              className="min-h-[44px] px-3 rounded bg-emerald-950/85 hover:bg-emerald-900 border border-emerald-500/45 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <HeartPulse className="w-4 h-4" />
              <span className="hidden sm:inline">Здоров’я (Tab)</span>
              <span className="sm:hidden">Мед</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] px-3 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              aria-label="Закрити"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Закрити</span>
            </button>
          </div>
        </div>

        {/* Mobile Segmented Tabs when looting */}
        {isNarrow && mode === 'loot' && bundle && (
          <div className="grid grid-cols-2 gap-1.5 p-2 bg-[#0b0f16] border-b border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setMobileTab('loot')}
              className={`min-h-[44px] px-2 rounded text-xs font-bold border transition-colors cursor-pointer truncate ${
                mobileTab === 'loot'
                  ? 'bg-amber-600/25 border-amber-400 text-amber-200'
                  : 'bg-[#121822] border-white/10 text-slate-300'
              }`}
            >
              Лут ({bundle.grid.items.length})
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('backpack')}
              className={`min-h-[44px] px-2 rounded text-xs font-bold border transition-colors cursor-pointer truncate ${
                mobileTab === 'backpack'
                  ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                  : 'bg-[#121822] border-white/10 text-slate-300'
              }`}
            >
              Рюкзак ({inventory.totalWeightKg.toFixed(1)}/{inventory.maxWeightKg}kg)
            </button>
          </div>
        )}

        {/* Grids Area */}
        <div
          className={`flex-1 overflow-y-auto overscroll-contain p-2.5 sm:p-4 grid gap-3 ${
            !isNarrow && mode === 'loot' && bundle ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {mode === 'loot' &&
            bundle &&
            (!isNarrow || mobileTab === 'loot') &&
            renderGrid(bundle.grid, 'loot', bundle.labelUk, bundle.labelEn)}

          {(!isNarrow || mode !== 'loot' || mobileTab === 'backpack') &&
            renderGrid(
              inventory.backpack,
              'backpack',
              `${BACKPACK_TIERS[inventory.backpackTier].nameUk} (${inventory.backpack.cols}×${inventory.backpack.rows})`,
              overweight
                ? 'ПЕРЕВАНТАЖЕННЯ! Рух сповільнено'
                : isNarrow
                  ? 'Торкніться предмета, потім вільної клітинки або кнопки внизу'
                  : 'Натисніть предмет -> клікніть вільну клітинку для переміщення',
            )}
        </div>

        {/* Sticky Selected Item Inspector & Footer Actions */}
        <div className="px-3 sm:px-4 py-2.5 border-t border-white/10 bg-[#0a0e14] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          {selectedItem ? (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white truncate">{selectedItem.nameUk}</span>
                <span className="font-mono-num text-slate-400 shrink-0">
                  {selectedItem.w}×{selectedItem.h} · {selectedItem.weightKg.toFixed(2)}kg
                  {selectedItem.medId === 'bandage'
                    ? ` · ${Math.round(selectedItem.conditionPct)}%`
                    : selectedItem.backpackTier
                      ? ` · ${BACKPACK_TIERS[selectedItem.backpackTier].cols}×${BACKPACK_TIERS[selectedItem.backpackTier].rows}`
                      : selectedItem.quantity > 1
                        ? ` · x${selectedItem.quantity}`
                        : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {selectedItem.category === 'backpack' && selectedSource && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onEquipBackpackItem(selectedItem.uid, selectedSource)) {
                        setSelectedUid(null);
                        setSelectedSource(null);
                      }
                    }}
                    className="min-h-[44px] px-3 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Backpack className="w-4 h-4" />
                    <span>Екіпірувати</span>
                  </button>
                )}

                {selectedSource === 'loot' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onTransferLootItem(selectedItem.uid);
                      setSelectedUid(null);
                      setSelectedSource(null);
                    }}
                    className="min-h-[44px] px-3.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    <span>В рюкзак</span>
                  </button>
                ) : (
                  <>
                    {(selectedItem.category === 'weapon' ||
                      selectedItem.category === 'med') && (
                      <button
                        type="button"
                        onClick={() => onUseBackpackItem(selectedItem.uid)}
                        className="min-h-[44px] px-3.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Hand className="w-4 h-4" />
                        <span>
                          {selectedItem.category === 'weapon'
                            ? 'Взяти в руки'
                            : 'Лікувати'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onDropBackpackItem(selectedItem.uid);
                        setSelectedUid(null);
                        setSelectedSource(null);
                      }}
                      className="min-h-[44px] px-3 rounded bg-red-900/80 hover:bg-red-800 border border-red-500/40 text-red-100 font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Викинути</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="text-[11px] sm:text-xs text-slate-400">
              {mode === 'loot'
                ? 'Торкніться предмета двічі (або виберіть і натисніть «В рюкзак»)'
                : 'Торкніться предмета, щоб переставити, взяти в руки або викинути'}
            </div>
          )}

          {mode === 'loot' && bundle && bundle.grid.items.length > 0 && (
            <button
              type="button"
              onClick={onTakeAll}
              className="min-h-[44px] px-4 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              Забрати все ({bundle.grid.items.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
