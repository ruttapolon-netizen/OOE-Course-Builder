import React, { useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type {
  SlideBackgroundGradientDirection,
  SlideBackgroundGradientId,
  SlideBackgroundMode,
  SlideBackgroundPatternId,
  SlideCardStyle,
  SlideDesignConfig,
  SlideHeaderStyle,
  SlideLogoPosition,
} from '../types/studio';
import {
  compressBackgroundImageFile,
  STAGE6_GRADIENT_PRESETS,
  STAGE6_PATTERN_PRESETS,
  STAGE6_SOLID_BG_PRESETS,
} from '../utils/stage6Backgrounds';

interface Stage6BasicAndBackgroundPanelProps {
  config: SlideDesignConfig;
  onPatchConfig: (patch: Partial<SlideDesignConfig>) => void;
  onOpenCc0BackgroundSearch?: () => void;
}

const BG_MODE_TABS: Array<{ id: SlideBackgroundMode; label: string }> = [
  { id: 'theme', label: 'ตามธีม' },
  { id: 'solid', label: 'สีพื้น' },
  { id: 'gradient', label: 'ไล่เฉดสี' },
  { id: 'pattern', label: 'ลวดลาย' },
  { id: 'image', label: 'ภาพพื้นหลัง' },
];

export function Stage6BasicAndBackgroundPanel({
  config,
  onPatchConfig,
  onOpenCc0BackgroundSearch,
}: Stage6BasicAndBackgroundPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const activeMode: SlideBackgroundMode =
    config.backgroundMode || (config.backgroundImageUrl ? 'image' : 'theme');
  const activeColorHex = config.backgroundColorHex || '#FBF5EA';
  const activeGradientId: SlideBackgroundGradientId =
    config.backgroundGradientId || 'ocean-breeze';
  const activeGradientDirection: SlideBackgroundGradientDirection =
    config.backgroundGradientDirection || '135deg';
  const activePatternId: SlideBackgroundPatternId = config.backgroundPatternId || 'none';
  const activeBgUrl = (config.backgroundImageUrl || '').trim();
  const activeOverlayPct = (() => {
    const raw = config.backgroundOverlayOpacity;
    if (typeof raw !== 'number') return 70;
    return Math.round(raw <= 1 ? raw * 100 : raw);
  })();
  const activeOverlayTone: 'light' | 'dark' =
    config.backgroundOverlayTone ||
    (config.theme.presetId === 'premium-dark' ? 'dark' : 'light');
  const activeImageFit: 'cover' | 'contain' = config.backgroundImageFit || 'cover';

  const activeHeaderStyle: SlideHeaderStyle = config.headerStyle || 'dark-band';
  const activeLogoPos: SlideLogoPosition = config.logoPosition || 'top-right';
  const activeCardStyle: SlideCardStyle =
    config.cardStyle || (activeMode === 'image' ? 'translucent' : 'solid');
  const showPageNumber = config.showPageNumber !== false;

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('กรุณาเลือกไฟล์รูปภาพ (PNG, JPG หรือ WebP)');
      return;
    }
    setUploadError(null);
    setIsUploading(true);
    try {
      const dataUrl = await compressBackgroundImageFile(file, 1600);
      onPatchConfig({
        backgroundMode: 'image',
        backgroundImageUrl: dataUrl,
        backgroundImageCredit: `ภาพพื้นหลังอัปโหลดโดยผู้สอน (${file.name})`,
        backgroundImageSourceType: 'upload',
        backgroundImageLicense: 'สิทธิ์ของผู้สอน / พื้นหลังสไลด์ภายในรายวิชา',
        backgroundImageFileName: file.name,
        backgroundOverlayOpacity: activeOverlayPct,
        backgroundOverlayTone: activeOverlayTone,
        cardStyle: config.cardStyle || 'translucent',
      });
    } catch {
      setUploadError('ไม่สามารถประมวลผลไฟล์ภาพนี้ได้ กรุณาลองไฟล์อื่น');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-4 pt-3 border-t border-slate-200">
      {/* SECTION 1: SLIDE BACKGROUND STUDIO */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Layers className="w-3.5 h-3.5 text-indigo-700" />
            <span>พื้นหลังสไลด์ (เลือกได้หลายแบบ + อัปโหลดภาพ)</span>
          </div>
          {activeMode !== 'theme' && (
            <button
              type="button"
              onClick={() =>
                onPatchConfig({
                  backgroundMode: 'theme',
                  backgroundPatternId: 'none',
                  backgroundImageUrl: undefined,
                  backgroundImageCredit: undefined,
                  backgroundImageFileName: undefined,
                })
              }
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-rose-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              รีเซ็ต
            </button>
          )}
        </div>

        {/* 5-Mode Segmented Control */}
        <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
          {BG_MODE_TABS.map((tab) => {
            const isActive = activeMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'pattern' && activePatternId === 'none') {
                    onPatchConfig({ backgroundMode: 'pattern', backgroundPatternId: 'dots' });
                  } else {
                    onPatchConfig({ backgroundMode: tab.id });
                  }
                }}
                className={`px-1.5 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer truncate ${
                  isActive
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* MODE: THEME */}
        {activeMode === 'theme' && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
            ใช้สีพื้นหลังมาตรฐานตามโทนสีที่เลือกด้านบน หรือสลับแท็บเพื่อเลือก <strong>สีพื้น</strong>,{' '}
            <strong>ไล่เฉดสี</strong>, <strong>ลวดลาย</strong> หรือ{' '}
            <strong>อัปโหลดภาพพื้นหลัง</strong> เองได้ทันที
          </div>
        )}

        {/* MODE: SOLID COLOR */}
        {activeMode === 'solid' && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-2.5">
            <div className="grid grid-cols-4 gap-1.5">
              {STAGE6_SOLID_BG_PRESETS.map((preset) => {
                const selected = activeColorHex.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onPatchConfig({
                        backgroundMode: 'solid',
                        backgroundColorHex: preset.hex,
                      })
                    }
                    className={`p-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-indigo-600 bg-white ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className="w-full h-5 rounded border border-black/10 mb-1 flex items-center justify-end pr-1"
                      style={{ backgroundColor: preset.hex }}
                    >
                      {selected && (
                        <Check
                          className={`w-3 h-3 ${preset.isDark ? 'text-white' : 'text-indigo-700'}`}
                        />
                      )}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-700 truncate">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <span className="text-[11px] font-semibold text-slate-700">กำหนดโค้ดสีพื้นเอง:</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={activeColorHex}
                  onChange={(e) =>
                    onPatchConfig({
                      backgroundMode: 'solid',
                      backgroundColorHex: e.target.value,
                    })
                  }
                  className="w-7 h-7 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={activeColorHex}
                  onChange={(e) =>
                    onPatchConfig({
                      backgroundMode: 'solid',
                      backgroundColorHex: e.target.value,
                    })
                  }
                  className="w-24 border border-slate-300 rounded px-2 py-1 text-[11px] font-mono uppercase bg-white"
                />
              </div>
            </div>
          </div>
        )}

        {/* MODE: GRADIENT */}
        {activeMode === 'gradient' && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              {STAGE6_GRADIENT_PRESETS.map((g) => {
                const selected = activeGradientId === g.id;
                const previewBg = `linear-gradient(${activeGradientDirection}, ${g.fromHex} 0%, ${g.viaHex} 52%, ${g.toHex} 100%)`;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      onPatchConfig({
                        backgroundMode: 'gradient',
                        backgroundGradientId: g.id,
                      })
                    }
                    className={`p-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-indigo-600 bg-white ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className="w-full h-6 rounded border border-black/10 mb-1 flex items-center justify-end pr-1.5"
                      style={{ backgroundImage: previewBg }}
                    >
                      {selected && (
                        <Check
                          className={`w-3.5 h-3.5 ${g.isDark ? 'text-white' : 'text-indigo-700'}`}
                        />
                      )}
                    </div>
                    <div className="text-[10px] font-bold text-slate-800 truncate">{g.label}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <span className="text-[11px] font-semibold text-slate-700">ทิศทางการไล่เฉด:</span>
              <div className="inline-flex rounded-md border border-slate-300 bg-white overflow-hidden text-[10px] font-bold">
                {(
                  [
                    ['135deg', 'เฉียง ↘'],
                    ['90deg', 'แนวนอน →'],
                    ['180deg', 'แนวตั้ง ↓'],
                  ] as const
                ).map(([dir, label]) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() =>
                      onPatchConfig({
                        backgroundMode: 'gradient',
                        backgroundGradientDirection: dir,
                      })
                    }
                    className={`px-2 py-1 cursor-pointer ${
                      activeGradientDirection === dir
                        ? 'bg-indigo-700 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MODE: PATTERN */}
        {activeMode === 'pattern' && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              {STAGE6_PATTERN_PRESETS.map((pat) => {
                const selected = activePatternId === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() =>
                      onPatchConfig({
                        backgroundMode: 'pattern',
                        backgroundPatternId: pat.id,
                      })
                    }
                    className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-slate-900">{pat.label}</span>
                      {selected && <Check className="w-3 h-3 text-indigo-700 shrink-0" />}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">{pat.description}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <span className="text-[11px] font-semibold text-slate-700">สีพื้นใต้ลวดลาย:</span>
              <div className="flex items-center gap-1">
                {STAGE6_SOLID_BG_PRESETS.slice(0, 6).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    onClick={() =>
                      onPatchConfig({
                        backgroundMode: 'pattern',
                        backgroundColorHex: preset.hex,
                      })
                    }
                    className={`w-5 h-5 rounded border cursor-pointer ${
                      activeColorHex.toLowerCase() === preset.hex.toLowerCase()
                        ? 'border-indigo-700 ring-2 ring-indigo-300'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                ))}
                <input
                  type="color"
                  value={activeColorHex}
                  onChange={(e) =>
                    onPatchConfig({
                      backgroundMode: 'pattern',
                      backgroundColorHex: e.target.value,
                    })
                  }
                  className="w-6 h-6 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                  title="เลือกสีพื้นเอง"
                />
              </div>
            </div>
          </div>
        )}

        {/* MODE: UPLOAD / IMAGE BACKGROUND */}
        {activeMode === 'image' && (
          <div className="rounded-lg bg-indigo-50/50 border border-indigo-200 p-3 space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                handleUploadFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />

            {/* Primary Upload Drop / Button */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-60 text-xs font-bold cursor-pointer shadow-xs"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{activeBgUrl ? 'เปลี่ยนภาพพื้นหลังที่อัปโหลด' : 'อัปโหลดภาพพื้นหลัง (PNG / JPG)'}</span>
              </button>

              {onOpenCc0BackgroundSearch && (
                <button
                  type="button"
                  onClick={onOpenCc0BackgroundSearch}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-50 text-xs font-semibold cursor-pointer"
                  title="ค้นหาภาพพื้นหลังฟรีจาก Pixabay / Pexels"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>ค้นหา CC0</span>
                </button>
              )}
            </div>

            {uploadError && (
              <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                {uploadError}
              </div>
            )}

            {/* Live Thumbnail Preview of Uploaded/Selected Background */}
            {activeBgUrl ? (
              <div className="flex items-center gap-2.5 bg-white border border-indigo-200 rounded-lg p-2">
                <div className="relative w-20 h-11 rounded overflow-hidden border border-slate-200 shrink-0 bg-slate-900">
                  <img
                    src={activeBgUrl}
                    alt="ตัวอย่างภาพพื้นหลัง"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full ${
                      activeImageFit === 'contain' ? 'object-contain' : 'object-cover'
                    }`}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundColor:
                        activeOverlayTone === 'dark'
                          ? `rgba(11, 17, 32, ${activeOverlayPct / 100})`
                          : `rgba(255, 255, 255, ${activeOverlayPct / 100})`,
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-slate-900 truncate">
                    {config.backgroundImageFileName ||
                      config.backgroundImageCredit ||
                      'ภาพพื้นหลังที่เลือก'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    พร้อมใช้งานกับทุกสไลด์ทั้ง Live Preview, PPTX และ PDF
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onPatchConfig({
                      backgroundMode: 'theme',
                      backgroundImageUrl: undefined,
                      backgroundImageCredit: undefined,
                      backgroundImageFileName: undefined,
                    })
                  }
                  className="px-2 py-1 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[10px] font-bold cursor-pointer shrink-0"
                >
                  ลบภาพ
                </button>
              </div>
            ) : (
              <div className="text-[11px] text-indigo-900/80 bg-white/80 border border-dashed border-indigo-300 rounded-lg px-3 py-2 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>อัปโหลดภาพพื้นหลัง 16:9 ขององค์กร/คณะ หรือวาง URL ด้านล่างได้เลย</span>
              </div>
            )}

            {/* Direct URL Input */}
            <div className="space-y-1">
              <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-700">
                <Link2 className="w-3 h-3 text-indigo-700" />
                <span>หรือวางลิงก์ URL ภาพพื้นหลังโดยตรง</span>
              </label>
              <input
                type="url"
                value={activeBgUrl && !activeBgUrl.startsWith('data:') ? activeBgUrl : ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  onPatchConfig({
                    backgroundMode: val ? 'image' : 'theme',
                    backgroundImageUrl: val || undefined,
                    backgroundImageCredit: val ? 'Custom Background URL' : undefined,
                  });
                }}
                placeholder="https://images.pexels.com/photos/..."
                className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-[11px] bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Scrim Opacity, Scrim Tone & Fit Mode */}
            <div className="bg-white border border-indigo-200/80 rounded-lg p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-800">ความทึบฉากกั้นให้อ่านชัด</span>
                <span className="font-bold text-indigo-800 tabular-nums">{activeOverlayPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={95}
                step={5}
                value={activeOverlayPct}
                onChange={(e) =>
                  onPatchConfig({
                    backgroundOverlayOpacity: Number(e.target.value),
                  })
                }
                className="w-full accent-indigo-700 cursor-pointer"
              />

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div className="space-y-1">
                  <span className="block text-[10px] font-semibold text-slate-600">โทนฉากกั้น</span>
                  <div className="grid grid-cols-2 rounded border border-slate-300 overflow-hidden text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => onPatchConfig({ backgroundOverlayTone: 'light' })}
                      className={`py-1 cursor-pointer ${
                        activeOverlayTone === 'light'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-50 text-slate-600'
                      }`}
                    >
                      ฉากสว่าง
                    </button>
                    <button
                      type="button"
                      onClick={() => onPatchConfig({ backgroundOverlayTone: 'dark' })}
                      className={`py-1 cursor-pointer ${
                        activeOverlayTone === 'dark'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-50 text-slate-600'
                      }`}
                    >
                      ฉากเข้ม
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[10px] font-semibold text-slate-600">การจัดวางภาพ</span>
                  <div className="grid grid-cols-2 rounded border border-slate-300 overflow-hidden text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => onPatchConfig({ backgroundImageFit: 'cover' })}
                      className={`py-1 cursor-pointer ${
                        activeImageFit === 'cover'
                          ? 'bg-indigo-700 text-white'
                          : 'bg-slate-50 text-slate-600'
                      }`}
                    >
                      เต็มกรอบ
                    </button>
                    <button
                      type="button"
                      onClick={() => onPatchConfig({ backgroundImageFit: 'contain' })}
                      className={`py-1 cursor-pointer ${
                        activeImageFit === 'contain'
                          ? 'bg-indigo-700 text-white'
                          : 'bg-slate-50 text-slate-600'
                      }`}
                    >
                      พอดีภาพ
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2: DIVERSE BASIC SLIDE DISPLAY SETTINGS */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-700" />
          <span>การตั้งค่าพื้นฐานรูปแบบสไลด์ (อัปเดตสดทุกหน้า)</span>
        </div>

        {/* Header Bar Style */}
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-700">สไตล์แถบหัวข้อด้านบน</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['dark-band', 'แถบเข้มคลาสสิก'],
                ['theme-band', 'แถบสีตามธีม'],
                ['minimal-clean', 'มินิมอลสะอาด'],
              ] as const
            ).map(([styleId, label]) => (
              <button
                key={styleId}
                type="button"
                onClick={() => onPatchConfig({ headerStyle: styleId })}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                  activeHeaderStyle === styleId
                    ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* SPU Logo Position */}
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-700">ตำแหน่งโลโก้ SPU</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['top-right', 'มุมขวาบน'],
                ['top-left', 'มุมซ้ายบน'],
                ['hidden', 'ซ่อนโลโก้'],
              ] as const
            ).map(([posId, label]) => (
              <button
                key={posId}
                type="button"
                onClick={() => onPatchConfig({ logoPosition: posId })}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                  activeLogoPos === posId
                    ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Card Surface Style + Page Number Toggle */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-slate-700">พื้นผิวการ์ดข้อความ</span>
            <div className="grid grid-cols-2 rounded-lg border border-slate-300 overflow-hidden text-[10px] font-bold">
              <button
                type="button"
                onClick={() => onPatchConfig({ cardStyle: 'solid' })}
                className={`py-1.5 cursor-pointer ${
                  activeCardStyle === 'solid'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                ทึบอ่านชัด
              </button>
              <button
                type="button"
                onClick={() => onPatchConfig({ cardStyle: 'translucent' })}
                className={`py-1.5 cursor-pointer ${
                  activeCardStyle === 'translucent'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                โปร่งแสง
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-slate-700">เลขหน้าสไลด์</span>
            <button
              type="button"
              onClick={() => onPatchConfig({ showPageNumber: !showPageNumber })}
              className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-between cursor-pointer transition-all ${
                showPageNumber
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <span>{showPageNumber ? 'แสดงเลขหน้า' : 'ซ่อนเลขหน้า'}</span>
              <span
                className={`w-3.5 h-3.5 rounded-full border ${
                  showPageNumber
                    ? 'bg-emerald-600 border-emerald-700'
                    : 'bg-slate-200 border-slate-300'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
