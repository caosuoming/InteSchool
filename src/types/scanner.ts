export type CardRegionType = "name" | "studentNumber" | "barcode" | "qrCode" | "choice" | "fill" | "essay";

export interface CardRegion {
  id: string;
  type: CardRegionType;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 扫描入口分类：扫描页的“扫描”按钮一分为三。
 * - ungraded 未批扫描：还没批改直接扫描，通常课代表执行，网阅也是这个入口
 * - manual 手阅扫描：老师手动批阅后扫描
 * - correction 订正扫描：学生作业订正后扫描检查订正效果，通常课代表执行
 */
export const SCAN_KINDS = ["ungraded", "manual", "correction"] as const;

export type ScanKind = (typeof SCAN_KINDS)[number];

/** 历史扫描件没有该字段，一律按“未批扫描”处理（网阅与课代表扫描的默认入口）。 */
export const DEFAULT_SCAN_KIND: ScanKind = "ungraded";

export interface ScanKindMeta {
  kind: ScanKind;
  /** 扫描按钮名称 */
  button: string;
  /** 按钮下方的说明 */
  description: string;
  /** 图片归入的库 */
  library: "作业和答题卡" | "试卷和答题卡";
  /** 图片归入的分类名 */
  category: string;
}

export const SCAN_KIND_META: Record<ScanKind, ScanKindMeta> = {
  ungraded: {
    kind: "ungraded",
    button: "未批扫描",
    description: "还没批改直接扫描，通常课代表执行，网阅也是这个入口",
    library: "作业和答题卡",
    category: "答题原图",
  },
  manual: {
    kind: "manual",
    button: "手阅扫描",
    description: "老师手动批阅后扫描",
    library: "试卷和答题卡",
    category: "手阅原图",
  },
  correction: {
    kind: "correction",
    button: "订正扫描",
    description: "学生作业订正后扫描检查订正效果，通常课代表执行",
    library: "试卷和答题卡",
    category: "订正图象",
  },
};

export function isScanKind(value: unknown): value is ScanKind {
  return typeof value === "string" && (SCAN_KINDS as readonly string[]).includes(value);
}

export function scanKindOf(value: unknown): ScanKind {
  return isScanKind(value) ? value : DEFAULT_SCAN_KIND;
}

export interface ThirdPartyCard {
  id: string;
  schoolId: string;
  teacherId: string;
  fileId: string;
  fileName: string;
  imageUrl: string;
  paperId?: string;
  regions: CardRegion[];
  createdAt: string;
  updatedAt: string;
}

/** 扫描端“选择用户”窗口中可选的本校教师。 */
export interface ScannerSchoolTeacher {
  id: string;
  name: string;
  subject: string;
}
