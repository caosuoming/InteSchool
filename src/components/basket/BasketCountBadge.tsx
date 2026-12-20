import { useId, useState } from "react";
import { ShoppingBasket } from "lucide-react";
import { cn } from "@/lib/utils";

interface BasketCountBadgeProps {
  /** 包含当前题目的资源篮名称列表 */
  baskets: string[];
  className?: string;
}

export function BasketCountBadge({ baskets, className }: BasketCountBadgeProps) {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();
  const count = baskets.length;
  const description = count > 0
    ? `包含该题的资源篮（${count}）：${baskets.join("、")}`
    : "暂无资源篮包含该题";

  return (
    <span className={cn("absolute -right-1.5 -top-2 z-20 inline-flex", className)}>
      <span
        tabIndex={0}
        title={description}
        aria-label={description}
        aria-describedby={visible ? tooltipId : undefined}
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => setVisible(true)}
        onBlur={() => setVisible(false)}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "inline-flex h-[18px] min-w-[18px] items-center justify-center gap-0.5 rounded-full border px-1 text-[10px] font-semibold shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-gold-300",
          count > 0
            ? "border-teal-300 bg-teal-500 text-white"
            : "border-ink-200 bg-paper text-ink-500",
        )}
      >
        <ShoppingBasket className="h-2.5 w-2.5" aria-hidden="true" />
        {count}
      </span>
      {visible && (
        <span
          role="tooltip"
          id={tooltipId}
          className="pointer-events-none absolute right-0 top-full z-40 mt-1 w-max max-w-xs whitespace-normal rounded-md border border-ink-200 bg-paper px-2.5 py-1.5 text-left text-[11px] font-normal leading-relaxed text-ink-700 shadow-lg"
        >
          {count > 0
            ? `包含该题的资源篮：${baskets.join("、")}`
            : "暂无资源篮包含该题"}
        </span>
      )}
    </span>
  );
}

export default BasketCountBadge;
