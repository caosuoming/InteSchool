import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  ArrowLeft,
  DraftingCompass,
  Eraser,
  FlaskConical,
  Library,
  Maximize2,
  Minimize2,
  Redo2,
  Shapes,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { useSettingsStore } from "@/stores/settings";
import { useAuthStore } from "@/stores/auth";
import { toast } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { MathLab2DPanel } from "@/components/math-lab/MathLab2DPanel";
import { MathLab3DPanel } from "@/components/math-lab/MathLab3DPanel";
import { MathLabSaveDialog, type MathLabSavePayload } from "@/components/math-lab/MathLabSaveDialog";
import {
  EMPTY_MATH_LAB_PANEL_HISTORY,
  type MathLabPanelHandle,
  type MathLabPanelHistoryState,
} from "@/components/math-lab/MathLabPanelHandle";
import { useMathLabFullscreen } from "@/hooks/useMathLabFullscreen";
import { useSchoolResourceOptions } from "@/hooks/useSchoolResourceOptions";
import { teacherResourceScopeId } from "@/lib/personal-resource-scope";
import { materialService } from "@/services/material";
import {
  MATH_LAB_MATERIAL_TAG,
  MATH_LAB_MATERIAL_TYPE,
  createMathLabSnapshot,
  mathLabExperimentSummary,
  parseMathLabExperiment,
  serializeMathLabExperiment,
  type MathLabExperimentSnapshot,
} from "@/lib/math-lab-material";
import type { GeoDocument } from "@/lib/geometry2d";
import type { SolidDocument } from "@/lib/geometry3d";

type MathLabTab = "2d" | "3d";

export default function MathLabPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const appearanceMode = useSettingsStore((state) => state.appearanceMode);
  const { teacher } = useAuthStore();
  const resourceScopeId = teacher ? teacherResourceScopeId(teacher) : undefined;
  const {
    gradeOptions, schoolYearOptions, defaultGrade, defaultSchoolYear, defaultSemester,
  } = useSchoolResourceOptions(resourceScopeId);
  const fullscreen = useMathLabFullscreen();

  const materialId = searchParams.get("material");
  const [tab, setTab] = useState<MathLabTab>("2d");
  const [document2d, setDocument2d] = useState<GeoDocument>({ objects: [] });
  const [document3d, setDocument3d] = useState<SolidDocument>({ objects: [] });
  const [loadingMaterial, setLoadingMaterial] = useState(Boolean(materialId));
  const [savedMaterialId, setSavedMaterialId] = useState<string | null>(materialId);
  const [savedTitle, setSavedTitle] = useState("");
  const [savedDescription, setSavedDescription] = useState("");
  const [savedChapterIds, setSavedChapterIds] = useState<string[]>([]);
  const [savedKnowledgePointIds, setSavedKnowledgePointIds] = useState<string[]>([]);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  /** 载入素材后递增，用于重置画布面板的撤销历史。 */
  const [panelGeneration, setPanelGeneration] = useState(0);
  /** 当前面板的撤销 / 重做 / 清空可用状态，由面板上报给顶部操作栏。 */
  const [historyState, setHistoryState] = useState<MathLabPanelHistoryState>(
    EMPTY_MATH_LAB_PANEL_HISTORY,
  );
  const panelActionRef = useRef<MathLabPanelHandle>(null);

  // 载入已保存的数学实验素材，继续编辑。
  useEffect(() => {
    if (!materialId) return;
    let active = true;
    setLoadingMaterial(true);
    materialService.getMaterial(materialId).then((material) => {
      if (!active) return;
      if (!material || material.type !== MATH_LAB_MATERIAL_TYPE) {
        throw new Error("数学实验素材不存在或已删除");
      }
      const snapshot = parseMathLabExperiment(material.content);
      if (!snapshot) throw new Error("数学实验素材内容无法解析");
      setDocument2d(snapshot.geometry2d);
      setDocument3d(snapshot.geometry3d);
      setTab(snapshot.tab);
      setSavedTitle(material.title);
      setSavedDescription(material.description || "");
      setSavedChapterIds([...(material.chapterIds || [])]);
      setSavedKnowledgePointIds([...(material.knowledgePointIds || [])]);
      setSavedMaterialId(material.id);
      setPanelGeneration((current) => current + 1);
    }).catch((cause) => {
      if (!active) return;
      toast.error("加载数学实验失败", cause instanceof Error ? cause.message : undefined);
    }).finally(() => {
      if (active) setLoadingMaterial(false);
    });
    return () => { active = false; };
  }, [materialId]);

  const snapshot = useMemo<MathLabExperimentSnapshot>(() => createMathLabSnapshot({
    tab,
    geometry2d: document2d,
    geometry3d: document3d,
  }), [document2d, document3d, tab]);

  const summary = useMemo(() => mathLabExperimentSummary(serializeMathLabExperiment(snapshot)), [snapshot]);

  const tabs: { key: MathLabTab; label: string; description: string; icon: typeof Shapes }[] = [
    { key: "2d", label: "2D", description: "平面几何：点、线、圆、多边形与函数作图", icon: DraftingCompass },
    { key: "3d", label: "3D", description: "立体几何：顶点、棱、面与空间度量", icon: Shapes },
  ];

  const fullscreenBinding = useMemo(() => ({
    active: fullscreen.isFullscreen,
    label: fullscreen.label,
    onToggle: fullscreen.toggle,
  }), [fullscreen.isFullscreen, fullscreen.label, fullscreen.toggle]);

  // 面板在挂载 / 历史变化时上报可用状态；切换标签页或重新载入素材时面板会以新 key 重挂载。
  const handleHistoryStateChange = useCallback((state: MathLabPanelHistoryState) => {
    setHistoryState(state);
  }, []);

  const handleUndo = useCallback(() => panelActionRef.current?.undo(), []);
  const handleRedo = useCallback(() => panelActionRef.current?.redo(), []);
  const handleClear = useCallback(() => panelActionRef.current?.clear(), []);

  const handleOpenSaveDialog = useCallback(() => setSaveDialogOpen(true), []);

  const handleSave = useCallback(async (payload: MathLabSavePayload) => {
    if (!teacher || !resourceScopeId) {
      toast.error("无法保存", "未获取到当前教师信息，请重新登录");
      return;
    }
    if (document2d.objects.length === 0 && document3d.objects.length === 0) {
      toast.warning("当前实验为空", "请先在画布上添加对象再保存");
      return;
    }
    setSaving(true);
    try {
      const content = serializeMathLabExperiment(snapshot);
      const fields = {
        title: payload.title,
        description: payload.description,
        grade: payload.grade || defaultGrade,
        schoolYear: payload.schoolYear || defaultSchoolYear,
        semester: payload.semester,
        content,
        chapterIds: payload.chapterIds,
        knowledgePointIds: payload.knowledgePointIds,
      };
      const saved = savedMaterialId
        ? await materialService.updateMaterial(savedMaterialId, fields)
        : await materialService.createMaterial(teacher.id, resourceScopeId, {
            ...fields,
            type: MATH_LAB_MATERIAL_TYPE,
            tags: [MATH_LAB_MATERIAL_TAG],
          });
      setSavedMaterialId(saved.id);
      setSavedTitle(saved.title);
      setSavedDescription(saved.description || "");
      setSavedChapterIds([...payload.chapterIds]);
      setSavedKnowledgePointIds([...payload.knowledgePointIds]);
      setSaveDialogOpen(false);
      toast.success("已保存到素材库", "可在“我的资源 → 素材库”中打开继续编辑");
    } catch (cause) {
      toast.error("保存失败", cause instanceof Error ? cause.message : undefined);
    } finally {
      setSaving(false);
    }
  }, [
    defaultGrade, defaultSchoolYear, document2d.objects.length, document3d.objects.length,
    resourceScopeId, savedMaterialId, snapshot, teacher,
  ]);

  const handleDocument2dChange = useCallback((next: GeoDocument) => setDocument2d(next), []);
  const handleDocument3dChange = useCallback((next: SolidDocument) => setDocument3d(next), []);

  // 普通 / 全屏模式均与“数学实验”标题齐平，避免在标签行重复占用空间。
  const pageActions = (
    <div
      className="flex flex-nowrap items-center gap-0.5 overflow-x-auto"
      data-testid="math-lab-page-actions"
      role="group"
      aria-label="数学实验全局操作"
    >
      <Button
        variant="gold"
        size="sm"
        onClick={handleOpenSaveDialog}
        disabled={saving || loadingMaterial}
        title="保存到素材库"
        data-testid="math-lab-page-save"
      >
        {savedMaterialId ? "更新素材" : "保存到素材库"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={fullscreen.toggle}
        aria-pressed={fullscreen.isFullscreen}
        aria-label={fullscreen.label}
        title={fullscreen.label}
        data-testid="math-lab-fullscreen"
      >
        {fullscreen.isFullscreen
          ? <Minimize2 className="h-3.5 w-3.5" />
          : <Maximize2 className="h-3.5 w-3.5" />}
        {fullscreen.label}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={handleUndo}
        disabled={loadingMaterial || !historyState.canUndo}
        title="撤销"
      >
        <Undo2 className="h-3.5 w-3.5" />撤销
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={handleRedo}
        disabled={loadingMaterial || !historyState.canRedo}
        title="重做"
      >
        <Redo2 className="h-3.5 w-3.5" />重做
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={handleClear}
        disabled={loadingMaterial || !historyState.canClear}
        title="清空画布"
      >
        <Eraser className="h-3.5 w-3.5" />清空
      </Button>
    </div>
  );

  const dimensionTabs = (
    <div
      role="tablist"
      aria-label="数学实验维度"
      data-testid="math-lab-tab-row"
      className="mr-1 flex shrink-0 items-center gap-0.5 rounded-lg border border-ink-100 bg-mist/60 p-0.5"
    >
      {tabs.map((item) => {
        const Icon = item.icon;
        const active = tab === item.key;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={item.label}
            title={item.description}
            onClick={() => setTab(item.key)}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors",
              active ? "bg-ink-900 text-gold-300 shadow-sm" : "text-ink-600 hover:bg-paper hover:text-ink-900",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {item.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className={cn(
        fullscreen.isFullscreen
          ? "fixed inset-0 z-[60] flex flex-col gap-2 overflow-auto bg-mist p-3"
          : "space-y-4",
      )}
      data-testid="math-lab-page"
      data-fullscreen={fullscreen.isFullscreen ? "true" : "false"}
    >
      {fullscreen.isFullscreen ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="math-lab-header">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 text-gold-400">
              <FlaskConical className="h-4 w-4" />
            </div>
            <h1 className="font-serif text-base font-bold text-ink-900">数学实验</h1>
            <span className="rounded bg-gold-50 px-2 py-0.5 text-[11px] font-medium text-gold-700">
              全屏演示中
            </span>
            <span className="hidden items-center gap-2 text-xs text-ink-500 md:flex">
              {loadingMaterial && (<><Spinner size={14} />载入素材中…</>)}
              {!loadingMaterial && savedMaterialId && `正在编辑素材：${savedTitle || "未命名"}`}
              {!loadingMaterial && !savedMaterialId && summary}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {pageActions}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="math-lab-header">
          <Button variant="ghost" size="sm" className="px-2" onClick={() => navigate("/my-resources/materials")}>
            <ArrowLeft className="h-4 w-4" />返回素材库
          </Button>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 text-gold-400">
              <FlaskConical className="h-4 w-4" />
            </div>
            <h1 className="font-serif text-xl font-bold text-ink-900">数学实验</h1>
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            <span className="flex items-center gap-2 text-xs text-ink-500">
              {loadingMaterial && (<><Spinner size={14} />载入素材中…</>)}
              {!loadingMaterial && savedMaterialId && `正在编辑素材：${savedTitle || "未命名"}`}
              {!loadingMaterial && !savedMaterialId && summary}
            </span>
            {savedMaterialId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/my-resources/materials")}
                title="在素材库中查看"
              >
                <Library className="h-3.5 w-3.5" />
                素材库
              </Button>
            )}
            {pageActions}
          </div>
        </div>
      )}

      {loadingMaterial ? (
        <Card className="flex min-h-[320px] items-center justify-center gap-2 p-6 text-sm text-ink-500">
          <Spinner size={18} />正在载入数学实验素材…
        </Card>
      ) : tab === "2d" ? (
        <MathLab2DPanel
          key={`2d-${panelGeneration}`}
          appearance={appearanceMode}
          initialDocument={document2d}
          fullscreen={fullscreenBinding}
          onDocumentChange={handleDocument2dChange}
          onHistoryStateChange={handleHistoryStateChange}
          actionRef={panelActionRef}
          dimensionTabs={dimensionTabs}
        />
      ) : (
        <MathLab3DPanel
          key={`3d-${panelGeneration}`}
          appearance={appearanceMode}
          initialDocument={document3d}
          fullscreen={fullscreenBinding}
          onDocumentChange={handleDocument3dChange}
          onHistoryStateChange={handleHistoryStateChange}
          actionRef={panelActionRef}
          dimensionTabs={dimensionTabs}
        />
      )}

      <MathLabSaveDialog
        open={saveDialogOpen}
        saving={saving}
        initialTitle={savedTitle || "未命名数学实验"}
        initialDescription={savedDescription}
        gradeOptions={gradeOptions}
        schoolYearOptions={schoolYearOptions}
        defaultGrade={defaultGrade}
        defaultSchoolYear={defaultSchoolYear}
        defaultSemester={defaultSemester}
        updating={Boolean(savedMaterialId)}
        objectSummary={summary}
        directoryScopeId={teacher?.id || resourceScopeId}
        initialChapterIds={savedChapterIds}
        initialKnowledgePointIds={savedKnowledgePointIds}
        onClose={() => setSaveDialogOpen(false)}
        onSubmit={handleSave}
      />
    </div>
  );
}
