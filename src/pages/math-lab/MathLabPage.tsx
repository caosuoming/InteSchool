import { useState } from "react";
import { useNavigate } from "react-router";
import { ArrowLeft, DraftingCompass, FlaskConical, Shapes } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useSettingsStore } from "@/stores/settings";
import { cn } from "@/lib/utils";
import { MathLab2DPanel } from "@/components/math-lab/MathLab2DPanel";
import { MathLab3DPanel } from "@/components/math-lab/MathLab3DPanel";

type MathLabTab = "2d" | "3d";

export default function MathLabPage() {
  const navigate = useNavigate();
  const appearanceMode = useSettingsStore((state) => state.appearanceMode);
  const [tab, setTab] = useState<MathLabTab>("2d");

  const tabs: { key: MathLabTab; label: string; description: string; icon: typeof Shapes }[] = [
    { key: "2d", label: "平面几何", description: "点、线、圆、多边形与函数作图", icon: DraftingCompass },
    { key: "3d", label: "立体几何", description: "顶点、棱、面与空间度量", icon: Shapes },
  ];

  return (
    <div className="space-y-4" data-testid="math-lab-page">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" onClick={() => navigate("/my-resources/materials")}>
          <ArrowLeft className="h-4 w-4" />返回素材库
        </Button>
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-900 text-gold-400">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-serif text-xl font-bold text-ink-900">数学实验</h1>
            <p className="text-xs text-ink-500">在线 2D 与 3D 几何作图工具，支持动态拖动与度量</p>
          </div>
        </div>
      </div>

      <Card className="p-2">
        <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => setTab(item.key)}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                  active
                    ? "border-gold-300 bg-gold-50 text-ink-900"
                    : "border-transparent text-ink-600 hover:border-ink-100 hover:bg-mist",
                )}
              >
                <Icon className={cn("h-4 w-4", active ? "text-gold-700" : "text-ink-400")} />
                <span>
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="block text-[11px] text-ink-400">{item.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {tab === "2d" ? (
        <MathLab2DPanel appearance={appearanceMode} />
      ) : (
        <MathLab3DPanel appearance={appearanceMode} />
      )}
    </div>
  );
}
