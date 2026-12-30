import { useEffect, useId, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  STYLE_LIMITS,
  STYLE_PRESET_COLORS,
  normalizeObjectLabel,
  styleCapabilities,
  type GeoStyle,
  type GeoStyleKind,
  type GeoStylePatch,
} from "@/lib/geometry-style";

interface MathLabPropertiesPanelProps {
  objectId: string;
  label: string;
  kind: GeoStyleKind;
  kindLabel: string;
  style?: GeoStyle;
  /** 已选对象的值描述，例如“5.00 长度”。 */
  summary?: string;
  /** 几何对象的可编辑模型读取结果，例如圆锥曲线方程。 */
  detail?: ReactNode;
  extraHint?: string;
  onStyleChange: (objectId: string, patch: GeoStylePatch) => void;
  onRename: (objectId: string, label: string) => void;
}

/**
 * “已选对象”属性面板：统一提供标签重命名、颜色、线宽/点大小、填充透明度与标签显示切换。
 * 按对象类型限制可用属性（点没有线宽、线没有填充透明度等）。
 */
export function MathLabPropertiesPanel({
  objectId,
  label,
  kind,
  kindLabel,
  style,
  summary,
  detail,
  extraHint,
  onStyleChange,
  onRename,
}: MathLabPropertiesPanelProps) {
  const capabilities = styleCapabilities(kind);
  const colorInputId = useId();
  const [labelDraft, setLabelDraft] = useState(label);
  const [labelError, setLabelError] = useState("");

  useEffect(() => {
    setLabelDraft(label);
    setLabelError("");
  }, [label, objectId]);

  const commitLabel = () => {
    const next = normalizeObjectLabel(labelDraft);
    if (!next) {
      setLabelError("标签不能为空");
      return;
    }
    if (next === label) {
      setLabelError("");
      return;
    }
    setLabelError("");
    onRename(objectId, next);
  };

  const currentColor = style?.color || "";
  const lineWidth = style?.lineWidth ?? STYLE_LIMITS.lineWidth.fallback;
  const pointSize = style?.pointSize ?? STYLE_LIMITS.pointSize.fallback;
  const fillOpacity = style?.fillOpacity ?? 0.16;
  const showLabel = style?.showLabel !== false;

  return (
    <div
      className="mt-2 space-y-2 rounded-md border border-ink-100 bg-mist/60 p-2 text-xs text-ink-600"
      data-testid="math-lab-properties"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium text-ink-800">已选对象：{label}</div>
        <span className="rounded bg-ink-100 px-1 text-[10px] text-ink-600">{kindLabel}</span>
      </div>
      {capabilities.rename && (
        <div>
          <label htmlFor={`${colorInputId}-label`} className="mb-1 block text-[11px] text-ink-500">
            对象名称
          </label>
          <input
            id={`${colorInputId}-label`}
            aria-label="对象名称"
            value={labelDraft}
            maxLength={32}
            onChange={(event) => {
              setLabelDraft(event.target.value);
              setLabelError("");
            }}
            onBlur={commitLabel}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitLabel();
              }
            }}
            className="input-base w-full py-1 text-xs"
          />
          {labelError && <p role="alert" className="mt-1 text-[11px] text-red-600">{labelError}</p>}
        </div>
      )}

      {capabilities.color && (
        <div className="flex items-center gap-2">
          <label htmlFor={colorInputId} className="text-[11px] text-ink-500">颜色</label>
          <input
            id={colorInputId}
            type="color"
            aria-label="对象颜色"
            value={currentColor || "#d4a24c"}
            onChange={(event) => onStyleChange(objectId, { color: event.target.value })}
            className="h-6 w-10 cursor-pointer rounded border border-ink-200 bg-paper"
          />
          <div className="flex flex-wrap items-center gap-1">
            {STYLE_PRESET_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`使用颜色 ${color}`}
                title={`使用颜色 ${color}`}
                aria-pressed={currentColor.toLowerCase() === color}
                onClick={() => onStyleChange(objectId, { color })}
                className={cn(
                  "h-4 w-4 rounded-full border transition-transform hover:scale-110",
                  currentColor.toLowerCase() === color
                    ? "border-ink-900 ring-1 ring-gold-400"
                    : "border-ink-200",
                )}
                style={{ backgroundColor: color }}
              />
            ))}
            {currentColor && (
              <button
                type="button"
                onClick={() => onStyleChange(objectId, { color: null })}
                className="rounded px-1 text-[11px] text-ink-500 hover:text-ink-800"
                title="恢复默认颜色"
              >
                默认
              </button>
            )}
          </div>
        </div>
      )}

      {capabilities.lineWidth && (
        <div className="flex items-center gap-2">
          <label htmlFor={`${colorInputId}-width`} className="w-14 text-[11px] text-ink-500">线宽</label>
          <input
            id={`${colorInputId}-width`}
            type="range"
            aria-label="线宽"
            min={STYLE_LIMITS.lineWidth.min}
            max={STYLE_LIMITS.lineWidth.max}
            step={STYLE_LIMITS.lineWidth.step}
            value={lineWidth}
            onChange={(event) => onStyleChange(objectId, { lineWidth: Number(event.target.value) })}
            className="flex-1"
          />
          <span className="w-8 text-right tabular-nums text-ink-500">{lineWidth}</span>
        </div>
      )}

      {capabilities.pointSize && (
        <div className="flex items-center gap-2">
          <label htmlFor={`${colorInputId}-size`} className="w-14 text-[11px] text-ink-500">点大小</label>
          <input
            id={`${colorInputId}-size`}
            type="range"
            aria-label="点大小"
            min={STYLE_LIMITS.pointSize.min}
            max={STYLE_LIMITS.pointSize.max}
            step={STYLE_LIMITS.pointSize.step}
            value={pointSize}
            onChange={(event) => onStyleChange(objectId, { pointSize: Number(event.target.value) })}
            className="flex-1"
          />
          <span className="w-8 text-right tabular-nums text-ink-500">{pointSize}</span>
        </div>
      )}

      {capabilities.fillOpacity && (
        <div className="flex items-center gap-2">
          <label htmlFor={`${colorInputId}-fill`} className="w-14 text-[11px] text-ink-500">填充透明</label>
          <input
            id={`${colorInputId}-fill`}
            type="range"
            aria-label="填充透明度"
            min={STYLE_LIMITS.fillOpacity.min}
            max={STYLE_LIMITS.fillOpacity.max}
            step={STYLE_LIMITS.fillOpacity.step}
            value={fillOpacity}
            onChange={(event) => onStyleChange(objectId, { fillOpacity: Number(event.target.value) })}
            className="flex-1"
          />
          <span className="w-8 text-right tabular-nums text-ink-500">{fillOpacity.toFixed(2)}</span>
        </div>
      )}

      {capabilities.showLabel && (
        <button
          type="button"
          aria-pressed={showLabel}
          aria-label={showLabel ? "隐藏标签" : "显示标签"}
          onClick={() => onStyleChange(objectId, { showLabel: !showLabel })}
          className="inline-flex items-center gap-1 rounded border border-ink-200 px-2 py-1 text-[11px] text-ink-600 hover:bg-paper hover:text-ink-900"
        >
          {showLabel ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {showLabel ? "标签显示中" : "标签已隐藏"}
        </button>
      )}

      {summary && <div className="break-words border-t border-ink-100 pt-1.5">{summary}</div>}
      {detail && <div className="overflow-x-auto border-t border-ink-100 pt-1.5">{detail}</div>}
      {extraHint && <div className="text-ink-500">{extraHint}</div>}
    </div>
  );
}
