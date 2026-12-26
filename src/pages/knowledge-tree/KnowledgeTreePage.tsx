import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  GitBranch, Search, Plus, Folder, FolderOpen, FileText,
  BookOpen, ArrowRight, ShoppingBasket,
  Pencil, Trash2, ChevronUp, ChevronDown, FolderInput, GitMerge,
  Gift, Download, Layers3, ArrowLeft, Link2, FolderPlus,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { knowledgeService } from "@/services/knowledge";
import { questionService } from "@/services/question";
import { basketService } from "@/services/basket";
import { toast } from "@/stores/ui";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { DirectoryMathName, DirectoryMathNameInput, DirectoryMathNameDialog } from "@/components/tree/DirectoryMathName";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { TreeView } from "@/components/tree/TreeView";
import { PrerequisiteLinks } from "@/components/tree/PrerequisiteLinks";
import { QuestionCard } from "@/components/question/QuestionCard";
import type {
  TreeNode,
  Chapter,
  KnowledgePoint,
  NodePrerequisite,
  PrerequisiteNodeType,
  Question,
  Basket,
  DirectoryCatalog,
  DirectoryCatalogSummary,
  DirectoryDonation,
  DirectoryCatalogNode,
  DirectoryNodeAssociation,
} from "@/types";
import { cn } from "@/lib/utils";
import { isKnowledgeTreeEnabled, knowledgeTreeKinds, knowledgeTreeSubject } from "@/lib/knowledge-tree-visibility";

type TreeKind = "chapter" | "knowledge" | "method" | "error";

function directorySnapshotTree(type: TreeKind, nodes: DirectoryCatalogNode[]): TreeNode {
  const childrenOf = (parentId: string | null): TreeNode[] => nodes
    .filter((node) => node.parentId === parentId)
    .sort((left, right) => left.order - right.order)
    .map((node) => ({
      id: node.id,
      name: node.name,
      type,
      count: 0,
      order: node.order,
      parentId: node.parentId,
      level: node.level,
      description: node.description,
      children: childrenOf(node.id),
    }));
  return {
    id: "root",
    name: type === "chapter" ? "全部章节" : type === "knowledge" ? "全部知识点" : type === "method" ? "全部思想方法" : "全部错因",
    type,
    count: nodes.length,
    children: childrenOf(null),
  };
}

function findTreeNode(root: TreeNode, id: string): TreeNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findTreeNode(child, id);
    if (found) return found;
  }
  return null;
}

export default function KnowledgeTreePage() {
  const { teacher, updateProfile } = useAuthStore();
  const [visibilitySaving, setVisibilitySaving] = useState<TreeKind | null>(null);
  const [kind, setKind] = useState<TreeKind>("chapter");
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<TreeNode | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [baskets, setBaskets] = useState<Basket[]>([]);
  const [addToBasketFor, setAddToBasketFor] = useState<Question | null>(null);
  const [search, setSearch] = useState("");
  const [addNodeOpen, setAddNodeOpen] = useState(false);
  const [nameDialog, setNameDialog] = useState<{ title: string; initialValue: string; save: (name: string) => void } | null>(null);
  const [newNodeName, setNewNodeName] = useState("");
  const [parentNode, setParentNode] = useState<TreeNode | null>(null);
  const [moveToOpen, setMoveToOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [merging, setMerging] = useState(false);
  const [catalogs, setCatalogs] = useState<DirectoryCatalogSummary[]>([]);
  const [directoryDonations, setDirectoryDonations] = useState<DirectoryDonation[]>([]);
  const [donationBrowserOpen, setDonationBrowserOpen] = useState(false);
  const [previewDonation, setPreviewDonation] = useState<DirectoryDonation | null>(null);
  const [donatingDirectory, setDonatingDirectory] = useState(false);
  const [acceptingDirectory, setAcceptingDirectory] = useState(false);
  const [switchingCatalog, setSwitchingCatalog] = useState(false);
  const [directoryAssociations, setDirectoryAssociations] = useState<DirectoryNodeAssociation[]>([]);
  const [associationOpen, setAssociationOpen] = useState(false);
  const [associationTargetCatalogId, setAssociationTargetCatalogId] = useState("");
  const [associationTargetCatalog, setAssociationTargetCatalog] = useState<DirectoryCatalog | null>(null);
  const [associationTargetNodeId, setAssociationTargetNodeId] = useState("");
  const [associationSaving, setAssociationSaving] = useState(false);
  const [chapterOptions, setChapterOptions] = useState<Chapter[]>([]);
  const [knowledgeOptions, setKnowledgeOptions] = useState<KnowledgePoint[]>([]);
  const [prerequisiteOpen, setPrerequisiteOpen] = useState(false);
  const [prerequisiteType, setPrerequisiteType] = useState<PrerequisiteNodeType>("chapter");
  const [prerequisiteSearch, setPrerequisiteSearch] = useState("");
  const [prerequisiteSaving, setPrerequisiteSaving] = useState(false);

  const toggleKindEnabled = async (target: TreeKind) => {
    if (!teacher || visibilitySaving) return;
    setVisibilitySaving(target);
    const ok = await updateProfile({
      knowledgeTreeEnabled: { [target]: !isKnowledgeTreeEnabled(teacher, target) },
    });
    if (!ok) toast.error("知识树启用状态保存失败");
    setVisibilitySaving(null);
  };

  const handleKindChange = (nextKind: TreeKind) => {
    if (nextKind === kind) return;

    setKind(nextKind);
    setTree(null);
    setLoading(true);
    setSelectedNode(null);
    setQuestions([]);
    setQuestionsLoading(false);
    setSearch("");
    setAddNodeOpen(false);
    setNewNodeName("");
    setParentNode(null);
    setMoveToOpen(false);
    setMergeOpen(false);
    setMerging(false);
    setPreviewDonation(null);
    setAssociationOpen(false);
    setAssociationTargetCatalog(null);
    setAssociationTargetCatalogId("");
    setAssociationTargetNodeId("");
    setPrerequisiteOpen(false);
  };

  const loadTree = useCallback(async () => {
    if (!teacher) return;
    setLoading(true);
    const t =
      kind === "chapter"
        ? await knowledgeService.getChapterTree(teacher.id, true)
        : kind === "knowledge"
          ? await knowledgeService.getKnowledgeTree(teacher.id, true)
          : kind === "method"
            ? await knowledgeService.getMethodTree(teacher.id, true)
            : await knowledgeService.getErrorReasonTree(teacher.id, true);
    setTree(t);
    setSelectedNode((current) =>
      current ? findTreeNode(t, current.id) : null,
    );
    setLoading(false);
  }, [kind, teacher]);

  const loadPrerequisiteOptions = useCallback(async () => {
    if (!teacher) return;
    const [chapters, points] = await Promise.all([
      knowledgeService.listChapters(teacher.id),
      knowledgeService.listKnowledgePoints(teacher.id),
    ]);
    setChapterOptions(chapters ?? []);
    setKnowledgeOptions(points ?? []);
  }, [teacher]);

  useEffect(() => {
    const containsPrerequisites = (node: TreeNode): boolean =>
      Boolean(node.prerequisites?.length) || node.children.some(containsPrerequisites);
    if (kind !== "method" && kind !== "error" && tree && containsPrerequisites(tree)) {
      void loadPrerequisiteOptions().catch(() => toast.error("加载前置节点失败"));
    }
  }, [tree, kind, loadPrerequisiteOptions]);

  const navigatePrerequisite = async (reference: NodePrerequisite) => {
    let options = reference.type === "chapter" ? chapterOptions : knowledgeOptions;
    if (!options.some((item) => item.id === reference.id)) {
      const data = await (reference.type === "chapter"
        ? knowledgeService.listChapters(teacher!.id)
        : knowledgeService.listKnowledgePoints(teacher!.id));
      options = data ?? [];
      if (reference.type === "chapter") setChapterOptions(options as Chapter[]);
      else setKnowledgeOptions(options as KnowledgePoint[]);
    }
    const target = options.find((item) => item.id === reference.id);
    if (!target) {
      toast.error("前置节点已不在当前目录中");
      return;
    }
    if (kind !== reference.type) handleKindChange(reference.type);
    setSearch("");
    const resolvedNode = reference.type === kind && tree
      ? findTreeNode(tree, reference.id)
      : null;
    setSelectedNode(resolvedNode || {
      id: target.id, name: target.name, type: reference.type,
      children: [], count: 0, prerequisites: target.prerequisites,
    });
  };

  const openPrerequisitePicker = async () => {
    setPrerequisiteType("chapter");
    setPrerequisiteSearch("");
    try {
      await loadPrerequisiteOptions();
      setPrerequisiteOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载前置节点失败");
    }
  };

  const updatePrerequisites = async (prerequisites: NodePrerequisite[]) => {
    if (!teacher || !selectedNode || (kind === "method" || kind === "error")) return;
    setPrerequisiteSaving(true);
    try {
      await knowledgeService.setNodePrerequisites(teacher.id, kind, selectedNode.id, prerequisites);
      await Promise.all([loadTree(), loadPrerequisiteOptions()]);
      toast.success("前置节点已更新");
      setPrerequisiteOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新前置节点失败");
    } finally {
      setPrerequisiteSaving(false);
    }
  };

  const loadQuestions = useCallback(async () => {
    if (!teacher || !selectedNode) return;
    setQuestionsLoading(true);
    if (!teacher.schoolId) {
      setQuestions([]);
      setQuestionsLoading(false);
      return;
    }
    let filter;
    if (kind === "chapter") {
      filter = { schoolId: teacher.schoolId!, chapterIds: [selectedNode.id] };
    } else if (kind === "method" || kind === "error") {
      const ids = new Set<string>();
      const collect = (node: TreeNode) => {
        if (node.id !== "root") ids.add(node.id);
        node.children.forEach(collect);
      };
      collect(selectedNode);
      filter = kind === "method"
        ? { schoolId: teacher.schoolId!, thoughtMethodIds: [...ids] }
        : { schoolId: teacher.schoolId!, errorReasonIds: [...ids] };
    } else {
      // 扩展为所有同名知识点的ID（分身）
      const aliasIds = await knowledgeService.getAliasIds(selectedNode.id, teacher.schoolId!);
      filter = { schoolId: teacher.schoolId!, knowledgePointIds: aliasIds };
    }
    const qs = await questionService.listQuestions(filter);
    setQuestions(qs);
    setQuestionsLoading(false);
  }, [kind, selectedNode, teacher]);

  const loadDirectoryMeta = useCallback(async () => {
    if (!teacher) return;
    const [nextCatalogs, nextDonations, nextAssociations] = await Promise.all([
      knowledgeService.listDirectoryCatalogs(teacher.id, kind),
      knowledgeService.listDirectoryDonations(teacher.id, kind),
      knowledgeService.listDirectoryNodeAssociations(teacher.id, kind),
    ]);
    setCatalogs(nextCatalogs);
    setDirectoryDonations(nextDonations);
    setDirectoryAssociations(nextAssociations);
  }, [kind, teacher]);

  useEffect(() => {
    if (!teacher) return;
    loadTree();
    loadDirectoryMeta();
    if (teacher.schoolId) {
      basketService.listBaskets(teacher.id).then(setBaskets);
    } else {
      setBaskets([]);
    }
  }, [loadDirectoryMeta, loadTree, teacher]);

  useEffect(() => {
    if (selectedNode) {
      loadQuestions();
    }
  }, [loadQuestions, selectedNode]);

  const handleAddToBasket = async (basketId: string, q: Question) => {
    await basketService.addQuestion(basketId, q.id);
    toast.success("已加入试题篮");
    setAddToBasketFor(null);
  };

  const openAddChildNode = (parent: TreeNode) => {
    setParentNode(parent);
    setNewNodeName("");
    setAddNodeOpen(true);
  };

  const handleAddNode = async () => {
    if (!teacher || !parentNode || !newNodeName.trim()) return;
    const name = newNodeName.trim();
    
    if (kind === "chapter") {
      const allChapters = await knowledgeService.listChapters(teacher.id);
      const siblings = allChapters.filter((c) => c.parentId === (parentNode.id === "root" ? null : parentNode.id));
      if (siblings.some((s) => s.name === name)) {
        toast.error("同一父节点下已存在同名节点");
        return;
      }
      await knowledgeService.addChapter(teacher.id, parentNode.id === "root" ? null : parentNode.id, name);
    } else if (kind === "error") {
      const reasons = await knowledgeService.listErrorReasons(teacher.id);
      const targetParentId = parentNode.id === "root" ? null : parentNode.id;
      if (reasons.some((item) => item.parentId === targetParentId && item.name === name)) {
        toast.error("同一父节点下已存在同名节点");
        return;
      }
      await knowledgeService.addErrorReason(teacher.id, targetParentId, name);
      toast.success("节点已添加");
    } else if (kind === "method") {
      const allMethods = await knowledgeService.listThoughtMethods(teacher.id);
      const targetParentId = parentNode.id === "root" ? null : parentNode.id;
      if (allMethods.some((item) => item.parentId === targetParentId && item.name === name)) {
        toast.error("同一父节点下已存在同名节点");
        return;
      }
      await knowledgeService.addThoughtMethod(teacher.id, targetParentId, name);
      toast.success("节点已添加");
    } else {
      const allPoints = await knowledgeService.listKnowledgePoints(teacher.id);
      const targetParentId = parentNode.id === "root" ? null : parentNode.id;
      const siblings = allPoints.filter((p) => p.parentId === targetParentId);
      
      if (siblings.some((s) => s.name === name)) {
        toast.error("同一父节点下已存在同名节点");
        return;
      }
      
      const existingPoint = allPoints.find((p) => p.name === name);

      await knowledgeService.addKnowledgePoint(
        teacher.schoolId!,
        targetParentId,
        name,
        existingPoint?.questionCount,
      );
      toast.success(existingPoint ? "已克隆同名节点" : "节点已添加");
    }
    
    setAddNodeOpen(false);
    setNewNodeName("");
    setParentNode(null);
    await loadTree();
  };

  // 在树中查找指定节点的父节点
  const findParentTreeNode = (root: TreeNode, id: string): TreeNode | null => {
    for (const child of root.children) {
      if (child.id === id) return root;
      const found = findParentTreeNode(child, id);
      if (found) return found;
    }
    return null;
  };

  // 收集节点及其所有子孙 ID
  const collectDescendantIds = (node: TreeNode): Set<string> => {
    const ids = new Set<string>();
    const walk = (n: TreeNode) => {
      ids.add(n.id);
      n.children.forEach(walk);
    };
    walk(node);
    return ids;
  };

  const canDropTreeNode = (source: TreeNode, target: TreeNode): boolean => {
    if (!tree || source.id === "root") return false;
    const fullSource = findTreeNode(tree, source.id);
    if (!fullSource) return false;
    const currentParent = findParentTreeNode(tree, source.id);
    if (currentParent?.id === target.id) return false;
    return !collectDescendantIds(fullSource).has(target.id);
  };

  const handleNodeDrop = async (source: TreeNode, target: TreeNode) => {
    if (!tree || !canDropTreeNode(source, target)) return;
    const fullSource = findTreeNode(tree, source.id);
    if (!fullSource) return;

    try {
      await knowledgeService.moveNode(
        source.id,
        kind,
        target.id === "root" ? null : target.id,
      );
      toast.success(`已将「${source.name}」移动到「${target.name}」`);
      if (selectedNode?.id === source.id) setSelectedNode(fullSource);
      await loadTree();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移动失败");
    }
  };

  // 将树扁平化为带路径的列表（不含 root）
  const flattenTreeWithPaths = (root: TreeNode): Array<{ node: TreeNode; path: string[] }> => {
    const result: Array<{ node: TreeNode; path: string[] }> = [];
    const walk = (n: TreeNode, path: string[]) => {
      const currentPath = n.id === "root" ? [] : [...path, n.name];
      if (n.id !== "root") {
        result.push({ node: n, path: currentPath });
      }
      n.children.forEach((c) => walk(c, currentPath));
    };
    walk(root, []);
    return result;
  };

  const handleRename = () => {
    if (!selectedNode || !teacher) return;
    setNameDialog({ title: "节点改名", initialValue: selectedNode.name, save: (newName) => void renameSelectedNode(newName) });
  };

  const renameSelectedNode = async (newName: string) => {
    if (!selectedNode || !teacher) return;
    if (newName === null || !newName.trim() || newName.trim() === selectedNode.name) return;
    try {
      if (selectedNode.id === "root") {
        const active = catalogs.find((catalog) => catalog.isActive) || catalogs[0];
        if (!active) return;
        await knowledgeService.renameDirectoryCatalog(teacher.id, active.id, newName.trim());
        await loadDirectoryMeta();
      } else {
        await knowledgeService.renameNode(selectedNode.id, kind, newName.trim());
      }
      toast.success("已改名");
      await loadTree();
      setSelectedNode((prev) => (prev ? { ...prev, name: newName.trim() } : prev));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "改名失败");
    }
  };

  const handleDelete = async () => {
    if (!selectedNode) return;
    if (!window.confirm(`确定要删除「${selectedNode.name}」吗？将同时删除其所有子节点。`)) return;
    try {
      await knowledgeService.deleteNode(selectedNode.id, kind);
      toast.success("已删除");
      setSelectedNode(null);
      await loadTree();
    } catch {
      toast.error("删除失败");
    }
  };

  const handleMergeTo = async (target: TreeNode) => {
    if (!selectedNode) return;
    if (!window.confirm(
      `确定将「${selectedNode.name}」合并到「${target.name}」吗？目标节点将保留，子节点和资源关联会一并迁移。`,
    )) return;

    setMerging(true);
    try {
      await knowledgeService.mergeNodes(selectedNode.id, target.id, kind);
      toast.success("节点已合并");
      setMergeOpen(false);
      setSelectedNode(null);
      setQuestions([]);
      await loadTree();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "合并失败");
    } finally {
      setMerging(false);
    }
  };

  const handleMoveUp = async () => {
    if (!selectedNode || !tree) return;
    const parent = findParentTreeNode(tree, selectedNode.id);
    if (!parent) return;
    const siblings = parent.children;
    const idx = siblings.findIndex((c) => c.id === selectedNode.id);
    if (idx <= 0) return;
    const newOrder = [...siblings];
    [newOrder[idx - 1], newOrder[idx]] = [newOrder[idx], newOrder[idx - 1]];
    try {
      await knowledgeService.reorderSiblings(newOrder.map((c) => c.id), kind);
      toast.success("已上移");
      await loadTree();
    } catch {
      toast.error("移动失败");
    }
  };

  const handleMoveDown = async () => {
    if (!selectedNode || !tree) return;
    const parent = findParentTreeNode(tree, selectedNode.id);
    if (!parent) return;
    const siblings = parent.children;
    const idx = siblings.findIndex((c) => c.id === selectedNode.id);
    if (idx < 0 || idx >= siblings.length - 1) return;
    const newOrder = [...siblings];
    [newOrder[idx], newOrder[idx + 1]] = [newOrder[idx + 1], newOrder[idx]];
    try {
      await knowledgeService.reorderSiblings(newOrder.map((c) => c.id), kind);
      toast.success("已下移");
      await loadTree();
    } catch {
      toast.error("移动失败");
    }
  };

  const handleMoveTo = async (targetParentId: string | null) => {
    if (!selectedNode) return;
    try {
      await knowledgeService.moveNode(selectedNode.id, kind, targetParentId);
      toast.success("已移动");
      setMoveToOpen(false);
      await loadTree();
    } catch {
      toast.error("移动失败");
    }
  };

  const handleDonateDirectory = async () => {
    if (!teacher) return;
    setDonatingDirectory(true);
    try {
      const result = await knowledgeService.donateDirectory(teacher.id, kind);
      toast.success(result.replaced ? "已覆盖此前捐赠的目录" : "目录已捐赠到平台");
      await loadDirectoryMeta();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "目录捐赠失败");
    } finally {
      setDonatingDirectory(false);
    }
  };

  const handleActivateCatalog = async (catalogId: string) => {
    if (!teacher || catalogs.find((catalog) => catalog.id === catalogId)?.isActive) return;
    setSwitchingCatalog(true);
    try {
      await knowledgeService.activateDirectoryCatalog(teacher.id, catalogId);
      setSelectedNode(null);
      setQuestions([]);
      await Promise.all([loadTree(), loadDirectoryMeta()]);
      toast.success("已切换启用目录");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "切换目录失败");
    } finally {
      setSwitchingCatalog(false);
    }
  };

  const handleCreateCatalog = () => {
    if (!teacher) return;
    const defaultName = kind === "chapter" ? "新章节课目录" : kind === "knowledge" ? "新知识点目录" : kind === "method" ? "新思想方法目录" : "新错因字典";
    setNameDialog({ title: "新建目录", initialValue: defaultName, save: (name) => void createCatalog(name) });
  };

  const createCatalog = async (name: string) => {
    if (!teacher) return;
    if (name === null || !name.trim()) return;
    try {
      await knowledgeService.createDirectoryCatalog(teacher.id, kind, name.trim());
      setSelectedNode(null);
      setQuestions([]);
      await Promise.all([loadTree(), loadDirectoryMeta()]);
      toast.success("已新建并启用目录");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "新建目录失败");
    }
  };

  const handleRenameActiveCatalog = () => {
    if (!teacher) return;
    const active = catalogs.find((catalog) => catalog.isActive) || catalogs[0];
    if (!active) return;
    const currentName = active.rootName || active.name;
    setNameDialog({ title: "目录改名", initialValue: currentName, save: (name) => void renameActiveCatalog(name) });
  };

  const renameActiveCatalog = async (name: string) => {
    if (!teacher) return;
    const active = catalogs.find((catalog) => catalog.isActive) || catalogs[0];
    if (!active) return;
    const currentName = active.rootName || active.name;
    if (name === null || !name.trim() || name.trim() === currentName) return;
    try {
      await knowledgeService.renameDirectoryCatalog(teacher.id, active.id, name.trim());
      await Promise.all([loadTree(), loadDirectoryMeta()]);
      setSelectedNode((current) =>
        current?.id === "root" ? { ...current, name: name.trim() } : current,
      );
      toast.success("目录已改名");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "目录改名失败");
    }
  };

  const loadAssociationTargetCatalog = async (catalogId: string) => {
    if (!teacher || !catalogId) {
      setAssociationTargetCatalog(null);
      setAssociationTargetNodeId("");
      return;
    }
    setAssociationTargetCatalogId(catalogId);
    setAssociationTargetNodeId("");
    try {
      const catalog = await knowledgeService.getDirectoryCatalog(teacher.id, catalogId);
      setAssociationTargetCatalog(catalog);
    } catch (error) {
      setAssociationTargetCatalog(null);
      toast.error(error instanceof Error ? error.message : "加载目录失败");
    }
  };

  const handleOpenAssociation = async () => {
    if (!selectedNode || selectedNode.id === "root") return;
    const active = catalogs.find((catalog) => catalog.isActive) || catalogs[0];
    const target = catalogs.find((catalog) => catalog.id !== active?.id);
    if (!target) {
      toast.error("请先创建另一套目录");
      return;
    }
    setAssociationOpen(true);
    await loadAssociationTargetCatalog(target.id);
  };

  const handleCreateAssociation = async () => {
    if (
      !teacher ||
      !selectedNode ||
      selectedNode.id === "root" ||
      !associationTargetCatalogId ||
      !associationTargetNodeId
    ) return;
    const active = catalogs.find((catalog) => catalog.isActive) || catalogs[0];
    if (!active) return;
    setAssociationSaving(true);
    try {
      await knowledgeService.createDirectoryNodeAssociation(
        teacher.id,
        active.id,
        selectedNode.id,
        associationTargetCatalogId,
        associationTargetNodeId,
      );
      await loadDirectoryMeta();
      toast.success("目录节点关联已建立");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "建立关联失败");
    } finally {
      setAssociationSaving(false);
    }
  };

  const handleDeleteAssociation = async (associationId: string) => {
    if (!teacher) return;
    try {
      await knowledgeService.deleteDirectoryNodeAssociation(teacher.id, associationId);
      await loadDirectoryMeta();
      toast.success("关联已删除");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除关联失败");
    }
  };

  const handleAcceptDirectory = async (mode: "merge" | "new") => {
    if (!teacher || !previewDonation) return;
    setAcceptingDirectory(true);
    try {
      await knowledgeService.acceptDirectoryDonation(teacher.id, previewDonation.id, mode);
      setDonationBrowserOpen(false);
      setPreviewDonation(null);
      setSelectedNode(null);
      setQuestions([]);
      await Promise.all([loadTree(), loadDirectoryMeta()]);
      toast.success(mode === "merge" ? "目录已合并到当前体系" : "已新建并启用目录体系");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "接受目录失败");
    } finally {
      setAcceptingDirectory(false);
    }
  };

  // 搜索高亮过滤
  const filterTree = (node: TreeNode, kw: string): TreeNode | null => {
    if (!kw) return node;
    const matches = node.name.toLowerCase().includes(kw.toLowerCase());
    const filteredChildren = node.children
      .map((c) => filterTree(c, kw))
      .filter((c): c is TreeNode => c !== null);
    if (matches || filteredChildren.length > 0) {
      return { ...node, children: filteredChildren };
    }
    return null;
  };

  const displayedTree = tree && search ? filterTree(tree, search) : tree;
  const activeAddParent = selectedNode ?? tree;
  const selectedParent = selectedNode && tree
    ? findParentTreeNode(tree, selectedNode.id)
    : null;
  const mergeCandidates = selectedParent
    ? selectedParent.children.filter((node) => node.id !== selectedNode?.id)
    : [];
  const activeCatalog = catalogs.find((catalog) => catalog.isActive) || catalogs[0];
  const otherCatalogs = catalogs.filter((catalog) => catalog.id !== activeCatalog?.id);
  const selectedNodeAssociations = selectedNode && activeCatalog
    ? directoryAssociations.filter(
        (association) =>
          (
            association.sourceCatalogId === activeCatalog.id &&
            association.sourceNodeId === selectedNode.id
          ) ||
          (
            association.targetCatalogId === activeCatalog.id &&
            association.targetNodeId === selectedNode.id
          ),
      )
    : [];
  const associationTargetTree = associationTargetCatalog
    ? directorySnapshotTree(kind, associationTargetCatalog.nodes)
    : null;
  const associationTargetNodes = associationTargetTree
    ? flattenTreeWithPaths(associationTargetTree)
    : [];
  const previewTree = previewDonation
    ? directorySnapshotTree(previewDonation.type, previewDonation.nodes)
    : null;

  return (
    <div>
      <PageHeader
        title="知识树"
        titleAction={<Badge variant="ink">当前学科：{knowledgeTreeSubject(teacher) || "未选择"}</Badge>}
        description="以树形结构浏览章节、知识点、思想方法与错因字典，每个目录前可复选筛选题目"
        icon={<GitBranch className="w-5 h-5" />}
        action={
          <div className="flex items-center gap-1.5 p-1 rounded-md bg-ink-100">
            <button
              onClick={() => handleKindChange("chapter")}
              className={cn(
                "px-3 py-1 rounded text-xs font-medium transition-all",
                kind === "chapter" ? "bg-paper text-ink-900 shadow-sm" : "text-ink-600",
              )}
            >
              章节目录
            </button>
            <button
              onClick={() => handleKindChange("knowledge")}
              className={cn(
                "px-3 py-1 rounded text-xs font-medium transition-all",
                kind === "knowledge" ? "bg-paper text-ink-900 shadow-sm" : "text-ink-600",
              )}
            >
              知识点
            </button>
            <button
              onClick={() => handleKindChange("method")}
              className={cn(
                "px-3 py-1 rounded text-xs font-medium transition-all",
                kind === "method" ? "bg-paper text-ink-900 shadow-sm" : "text-ink-600",
              )}
            >
              思想方法
            </button>
            <button
              onClick={() => handleKindChange("error")}
              className={cn(
                "px-3 py-1 rounded text-xs font-medium transition-all",
                kind === "error" ? "bg-paper text-ink-900 shadow-sm" : "text-ink-600",
              )}
            >
              错因字典
            </button>
          </div>
        }
      />

      <Card className="mb-5">
        <div className="mb-4 border-b border-ink-100 pb-4">
          <div className="mb-2 text-sm font-medium text-ink-800">我的资源中启用的知识树</div>
          <div role="group" aria-label="知识树启用设置" className="flex flex-wrap gap-x-6 gap-y-2">
            {knowledgeTreeKinds.map(({ kind: option, label }) => (
              <label key={option} className="inline-flex items-center gap-2 text-sm text-ink-700 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label={`启用${label}`}
                  checked={isKnowledgeTreeEnabled(teacher, option)}
                  disabled={!teacher || visibilitySaving !== null}
                  onChange={() => void toggleKindEnabled(option)}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-500">关闭后仅隐藏“我的资源”中对应的目录筛选和批量操作，不会删除任何目录或资源关联。仍可在此维护目录。</p>
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1.5">
              <Layers3 className="w-4 h-4 text-gold-600" />
              <span className="text-sm font-medium text-ink-800">
                当前启用的{kind === "chapter" ? "章节课目录" : kind === "knowledge" ? "知识点目录" : kind === "method" ? "思想方法目录" : "错因字典"}
              </span>
              {activeCatalog && (
                <Badge variant="ink">{activeCatalog.nodeCount} 个节点</Badge>
              )}
            </div>
            <select
              aria-label={`当前启用的${kind === "chapter" ? "章节课目录" : kind === "knowledge" ? "知识点目录" : kind === "method" ? "思想方法目录" : "错因字典"}`}
              value={activeCatalog?.id || ""}
              disabled={catalogs.length <= 1 || switchingCatalog}
              onChange={(event) => handleActivateCatalog(event.target.value)}
              className="input-base max-w-xl"
            >
              {catalogs.map((catalog) => (
                <option key={catalog.id} value={catalog.id}>
                  {catalog.name}{catalog.isActive ? "（当前）" : ""}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-ink-500">
              可保留多套目录体系；切换前会保存当前目录，后台只启用选中的一套。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCreateCatalog}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              新建目录
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!activeCatalog}
              onClick={handleRenameActiveCatalog}
            >
              <Pencil className="w-3.5 h-3.5" />
              目录改名
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={donatingDirectory}
              onClick={handleDonateDirectory}
            >
              <Gift className="w-3.5 h-3.5" />
              捐赠当前目录
            </Button>
            <Button
              variant="gold"
              size="sm"
              onClick={() => {
                setPreviewDonation(null);
                setDonationBrowserOpen(true);
              }}
            >
              <Download className="w-3.5 h-3.5" />
              浏览同学科捐赠{directoryDonations.length > 0 ? `（${directoryDonations.length}）` : ""}
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid lg:grid-cols-5 gap-5">
        {/* 左：树形 */}
        <div className="lg:col-span-2">
          <Card className="sticky top-6">
            <div className="mb-3 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-400" />
              <input
                type="text"
                placeholder="搜索节点名称"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-base pl-10"
              />
            </div>

            {loading && !displayedTree ? (
              <div className="flex justify-center py-8">
                <Spinner size={20} />
              </div>
            ) : displayedTree ? (
              <TreeView
                data={displayedTree}
                selectedId={selectedNode?.id}
                onSelect={(node) => setSelectedNode(node)}
                onNodeDrop={handleNodeDrop}
                canDropNode={canDropTreeNode}
                defaultExpandAll={Boolean(search)}
                expandLevel={1}
                renderNodeConnections={kind === "method" ? undefined : (node) =>
                  node.prerequisites?.length ? (
                    <PrerequisiteLinks
                      references={node.prerequisites}
                      chapters={chapterOptions}
                      points={knowledgeOptions}
                      onNavigate={(reference) => void navigatePrerequisite(reference)}
                    />
                  ) : null
                }
                renderNodeActions={kind === "method" ? undefined : (node) => {
                  const refs = node.prerequisites || [];
                  if (!refs.length) return null;
                  return (
                    <button
                      type="button"
                      className="border-l-2 border-dashed border-ink-300 pl-1.5 text-[11px] text-ink-400 hover:text-gold-700"
                      aria-label={"查看" + node.name + "的前置节点"}
                      title="点击虚线连接到前置节点"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (refs.length === 1) void navigatePrerequisite(refs[0]);
                        else setSelectedNode(node);
                      }}
                    >
                      前置 {refs.length}
                    </button>
                  );
                }}
                className="max-h-[600px] overflow-auto"
              />
            ) : (
              <EmptyState
                icon={<Folder className="w-7 h-7" />}
                title="未找到匹配的节点"
              />
            )}

            <p className="mt-2 text-[11px] leading-5 text-ink-400">
              可直接拖动节点到另一个节点下；拖到“{tree?.name || (kind === "chapter" ? "全部章节" : kind === "knowledge" ? "全部知识点" : kind === "method" ? "全部思想方法" : "全部错因")}”可移到顶级。
            </p>

            <div className="mt-3 pt-3 border-t border-ink-100">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                disabled={!activeAddParent}
                onClick={() => activeAddParent && openAddChildNode(activeAddParent)}
              >
                <Plus className="w-3.5 h-3.5" />
                添加节点
                {activeAddParent ? <>到「<DirectoryMathName>{activeAddParent.name}</DirectoryMathName>」</> : ""}
              </Button>
            </div>
          </Card>
        </div>

        {/* 右：节点详情与题目 */}
        <div className="lg:col-span-3 space-y-4">
          {!selectedNode ? (
            <Card>
              <EmptyState
                icon={<BookOpen className="w-7 h-7" />}
                title="请选择一个节点"
                description="点击左侧树节点，查看该章节、知识点或思想方法下的所有题目"
              />
            </Card>
          ) : (
            <>
              <Card>
                <div className="flex items-start gap-3">
                  <div className={cn(
                    "w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0",
                    kind === "chapter" ? "bg-gold-50 text-gold-600" : "bg-teal-50 text-teal-600",
                  )}>
                    {kind === "chapter" ? <FolderOpen className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <h2 className="font-serif text-xl font-bold text-ink-900"><DirectoryMathName>{selectedNode.name}</DirectoryMathName></h2>
                      <Badge variant="ink">
                        {selectedNode.id === "root"
                          ? "目录"
                          : kind === "chapter" ? "章节" : kind === "knowledge" ? "知识点" : kind === "method" ? "思想方法" : "错因"}
                      </Badge>
                    </div>
                    {selectedNode.id === "root" && (
                      <div className="flex items-center gap-0.5 mb-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openAddChildNode(selectedNode)}
                          className="h-7 px-2.5"
                        >
                          <Plus className="w-3 h-3 mr-1" />
                          增加子节点
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleRename}
                          className="h-7 px-2.5"
                        >
                          <Pencil className="w-3 h-3 mr-1" />
                          改名
                        </Button>
                      </div>
                    )}
                    {selectedNode.id !== "root" && (
                      <div className="flex items-center gap-0.5 mb-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openAddChildNode(selectedNode)}
                          className="h-7 px-2.5"
                        >
                          <Plus className="w-3 h-3 mr-1" />
                          增加子节点
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleRename}
                          className="h-7 px-2.5"
                        >
                          <Pencil className="w-3 h-3 mr-1" />
                          改名
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleMoveUp}
                          className="h-7 px-2.5"
                        >
                          <ChevronUp className="w-3 h-3 mr-1" />
                          上移
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleMoveDown}
                          className="h-7 px-2.5"
                        >
                          <ChevronDown className="w-3 h-3 mr-1" />
                          下移
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setMoveToOpen(true)}
                          className="h-7 px-2.5"
                        >
                          <FolderInput className="w-3 h-3 mr-1" />
                          移动
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setMergeOpen(true)}
                          disabled={mergeCandidates.length === 0}
                          className="h-7 px-2.5"
                          title={mergeCandidates.length === 0 ? "当前节点没有可合并的同级节点" : undefined}
                        >
                          <GitMerge className="w-3 h-3 mr-1" />
                          合并
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleOpenAssociation}
                          disabled={otherCatalogs.length === 0}
                          className="h-7 px-2.5"
                          title={otherCatalogs.length === 0 ? "请先创建另一套目录" : undefined}
                        >
                          <Link2 className="w-3 h-3 mr-1" />
                          关联目录节点
                          {selectedNodeAssociations.length > 0
                            ? "（" + selectedNodeAssociations.length + "）"
                            : ""}
                        </Button>
                        {kind !== "method" && kind !== "error" && (
                          <Button variant="ghost" size="sm" onClick={openPrerequisitePicker}>
                            <Link2 className="w-3 h-3 mr-1" />
                            添加前置节点
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleDelete}
                          className="h-7 px-2.5 text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="w-3 h-3 mr-1" />
                          删除
                        </Button>
                      </div>
                    )}
                    <div className="text-sm text-ink-500">
                      包含 <span className="font-mono font-semibold text-ink-700">{questions.length}</span> 道题目 · 子节点 {selectedNode.children.length} 个
                    </div>
                    {selectedNode.description && (
                      <div className="text-xs text-ink-500 mt-1">{selectedNode.description}</div>
                    )}
                  </div>
                  <Link to={`/question-bank?${kind === "chapter" ? "chapter" : kind === "knowledge" ? "point" : kind === "method" ? "method" : "error"}=${selectedNode.id}`} target="_blank" rel="noreferrer">
                    <Button variant="ghost" size="sm">
                      在题库中查看
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                </div>

                {kind !== "method" && kind !== "error" && selectedNode.id !== "root" && (
                  <div className="mt-4 border-t border-dashed border-ink-200 pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-ink-600">前置章节课 / 前置知识点</span>
                      <button type="button" onClick={openPrerequisitePicker}
                        className="text-xs text-gold-700 hover:underline">
                        + 添加
                      </button>
                    </div>
                    <PrerequisiteLinks
                      references={selectedNode.prerequisites || []}
                      chapters={chapterOptions}
                      points={knowledgeOptions}
                      onNavigate={(ref) => void navigatePrerequisite(ref)}
                      onRemove={(ref) => void updatePrerequisites(
                        (selectedNode.prerequisites || [])
                          .filter((item) => item.id !== ref.id || item.type !== ref.type)
                      )}
                    />
                    {!selectedNode.prerequisites?.length && (
                      <p className="text-xs text-ink-400">暂无前置节点</p>
                    )}
                  </div>
                )}

                {/* 子节点列表 */}
                {selectedNode.children.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-ink-100">
                    <div className="text-xs font-medium text-ink-600 mb-2">子节点</div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedNode.children.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setSelectedNode(c)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-ink-200 hover:border-gold-300 hover:bg-gold-50/30 transition-colors text-xs"
                        >
                          {c.children.length > 0 ? (
                            <Folder className="w-3 h-3 text-gold-500" />
                          ) : (
                            <FileText className="w-3 h-3 text-teal-400" />
                          )}
                          <span className="text-ink-700"><DirectoryMathName>{c.name}</DirectoryMathName></span>
                          <span className="text-ink-400 font-mono">{c.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </Card>

              <Card>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-serif font-semibold text-ink-900">关联题目</h3>
                  <span className="text-xs text-ink-500">{questions.length} 道</span>
                </div>
                {questionsLoading ? (
                  <div className="flex justify-center py-8">
                    <Spinner size={20} />
                  </div>
                ) : questions.length === 0 ? (
                  <EmptyState
                    icon={<FileText className="w-7 h-7" />}
                    title="该节点下暂无题目"
                    description="可通过文档导入添加题目，AI 将自动识别章节与知识点"
                  />
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2">
                    {questions.map((q) => (
                      <QuestionCard
                        key={q.id}
                        question={q}
                        onAddToBasket={setAddToBasketFor}
                      />
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>

      <Modal
        open={prerequisiteOpen}
        onClose={() => !prerequisiteSaving && setPrerequisiteOpen(false)}
        title="添加前置节点"
        description={selectedNode ? "选择「" + selectedNode.name + "」的前置章节课或前置知识点" : undefined}
        size="sm"
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <button type="button" onClick={() => setPrerequisiteType("chapter")}
              className={cn("rounded border px-3 py-1.5 text-sm",
                prerequisiteType === "chapter" ? "border-gold-400 bg-gold-50" : "border-ink-200")}>
              前置章节课
            </button>
            <button type="button" onClick={() => setPrerequisiteType("knowledge")}
              className={cn("rounded border px-3 py-1.5 text-sm",
                prerequisiteType === "knowledge" ? "border-gold-400 bg-gold-50" : "border-ink-200")}>
              前置知识点
            </button>
          </div>
          <input className="input-base" aria-label="搜索前置节点"
            placeholder="搜索前置节点名称"
            value={prerequisiteSearch}
            onChange={(event) => setPrerequisiteSearch(event.target.value)} />
          <div className="max-h-72 space-y-1 overflow-auto">
            {(prerequisiteType === "chapter" ? chapterOptions : knowledgeOptions)
              .filter((item) => (kind !== prerequisiteType || item.id !== selectedNode?.id)
                && item.name.toLowerCase().includes(prerequisiteSearch.toLowerCase())
                && !(selectedNode?.prerequisites || []).some(
                  (ref) => ref.type === prerequisiteType && ref.id === item.id,
                ))
              .map((item) => (
                <button type="button" key={item.id} disabled={prerequisiteSaving}
                  className="w-full rounded border border-dashed border-ink-200 p-2 text-left text-sm hover:border-gold-400"
                  onClick={() => void updatePrerequisites([
                    ...(selectedNode?.prerequisites || []),
                    { type: prerequisiteType, id: item.id },
                  ])}
                >
                  <DirectoryMathName>{item.name}</DirectoryMathName>
                </button>
              ))}
          </div>
        </div>
      </Modal>

      {/* 加入试题篮 */}
      <Modal
        open={Boolean(addToBasketFor)}
        onClose={() => setAddToBasketFor(null)}
        size="sm"
        title="加入试题篮"
      >
        <div className="space-y-2">
          {baskets.length === 0 ? (
            <div className="text-center py-6 text-sm text-ink-500">您还没有试题篮</div>
          ) : (
            baskets.map((b) => (
              <button
                key={b.id}
                onClick={() => addToBasketFor && handleAddToBasket(b.id, addToBasketFor)}
                className="w-full text-left p-3 rounded-md border border-ink-100 hover:border-gold-300 hover:bg-gold-50/30 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <ShoppingBasket className="w-4 h-4 text-gold-600" />
                  <span className="text-sm font-medium text-ink-900">{b.name}</span>
                </div>
                <div className="text-xs text-ink-500 mt-0.5">{b.questionIds.length} 道题目</div>
              </button>
            ))
          )}
        </div>
      </Modal>

      {nameDialog && <DirectoryMathNameDialog title={nameDialog.title} initialValue={nameDialog.initialValue} onClose={() => setNameDialog(null)} onSave={(name) => { setNameDialog(null); nameDialog.save(name); }} />}

      {/* 添加节点 */}
      <Modal
        open={addNodeOpen}
        onClose={() => setAddNodeOpen(false)}
        size="sm"
        title={`添加${kind === "chapter" ? "章节" : kind === "knowledge" ? "知识点" : kind === "method" ? "思想方法" : "错因"}节点`}
        description={parentNode ? `父节点：${parentNode.name}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddNodeOpen(false)}>取消</Button>
            <Button variant="gold" onClick={handleAddNode}>
              <Plus className="w-3.5 h-3.5" />
              添加
            </Button>
          </>
        }
      >
        <DirectoryMathNameInput
          placeholder={kind === "chapter" ? "如：1.1 集合的概念" : "如：子集与真子集"}
          value={newNodeName}
          onChange={setNewNodeName}
        />
      </Modal>

      {/* 合并同级节点 */}
      <Modal
        open={mergeOpen}
        onClose={() => !merging && setMergeOpen(false)}
        size="sm"
        title="合并节点到..."
        description={selectedNode
          ? `将「${selectedNode.name}」合并到同一父节点下的另一个节点，目标节点名称将保留。`
          : undefined}
      >
        <div className="space-y-1 max-h-[400px] overflow-auto">
          {mergeCandidates.map((node) => (
            <button
              key={node.id}
              type="button"
              disabled={merging}
              onClick={() => handleMergeTo(node)}
              className="w-full text-left p-2.5 rounded-md border border-ink-100 hover:border-gold-300 hover:bg-gold-50/30 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center gap-2">
                <GitMerge className="w-3.5 h-3.5 text-gold-600" />
                <span className="text-ink-500">合并到</span>
                <span className="font-medium text-ink-900 truncate"><DirectoryMathName>{node.name}</DirectoryMathName></span>
                <span className="ml-auto text-xs text-ink-400">{node.count} 道题</span>
              </div>
            </button>
          ))}
        </div>
      </Modal>

      {/* 移动节点 */}
      <Modal
        open={moveToOpen}
        onClose={() => setMoveToOpen(false)}
        size="sm"
        title="移动节点到..."
        description={selectedNode ? `当前节点：${selectedNode.name}` : undefined}
      >
        <div className="space-y-1 max-h-[400px] overflow-auto">
          <button
            onClick={() => handleMoveTo(null)}
            className="w-full text-left p-2.5 rounded-md border border-ink-100 hover:border-gold-300 hover:bg-gold-50/30 transition-colors text-sm"
          >
            <div className="flex items-center gap-2">
              <FolderInput className="w-3.5 h-3.5 text-gold-600" />
              <span className="font-medium text-ink-900">移到顶级</span>
            </div>
          </button>
          {tree && selectedNode && (() => {
            const descendants = collectDescendantIds(selectedNode);
            const candidates = flattenTreeWithPaths(tree).filter(
              (c) => c.node.id !== selectedNode.id && !descendants.has(c.node.id),
            );
            return candidates.map(({ node, path }) => (
              <button
                key={node.id}
                onClick={() => handleMoveTo(node.id)}
                className="w-full text-left p-2.5 rounded-md border border-ink-100 hover:border-gold-300 hover:bg-gold-50/30 transition-colors text-sm"
              >
                <div className="flex items-center gap-2">
                  {node.children.length > 0 ? (
                    <Folder className="w-3.5 h-3.5 text-gold-500" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-teal-400" />
                  )}
                  <span className="text-ink-700 truncate"><DirectoryMathName>{path.join(" / ")}</DirectoryMathName></span>
                </div>
              </button>
            ));
          })()}
        </div>
      </Modal>

      <Modal
        open={associationOpen}
        onClose={() => {
          if (associationSaving) return;
          setAssociationOpen(false);
          setAssociationTargetCatalog(null);
          setAssociationTargetCatalogId("");
          setAssociationTargetNodeId("");
        }}
        size="sm"
        title="关联目录节点"
        description={selectedNode
          ? "为「" + selectedNode.name + "」选择另一套目录中的对应节点。切换目录时，题目和资源关联会按这里的映射迁移。"
          : undefined}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={associationSaving}
              onClick={() => setAssociationOpen(false)}
            >
              取消
            </Button>
            <Button
              variant="gold"
              loading={associationSaving}
              disabled={!associationTargetNodeId}
              onClick={handleCreateAssociation}
            >
              <Link2 className="w-3.5 h-3.5" />
              建立关联
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <label className="block">
            <span className="block text-xs font-medium text-ink-600 mb-1.5">目标目录</span>
            <select
              aria-label="目标目录"
              value={associationTargetCatalogId}
              onChange={(event) => loadAssociationTargetCatalog(event.target.value)}
              className="input-base"
            >
              {otherCatalogs.map((catalog) => (
                <option key={catalog.id} value={catalog.id}>
                  {catalog.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-ink-600 mb-1.5">目标节点</span>
            <select
              aria-label="目标节点"
              value={associationTargetNodeId}
              disabled={!associationTargetCatalog || associationTargetNodes.length === 0}
              onChange={(event) => setAssociationTargetNodeId(event.target.value)}
              className="input-base"
            >
              <option value="">请选择节点</option>
              {associationTargetNodes.map(({ node, path }) => (
                <option key={node.id} value={node.id}>
                  {path.join(" / ")}
                </option>
              ))}
            </select>
            {associationTargetCatalog && associationTargetNodes.length === 0 && (
              <p className="mt-1.5 text-xs text-ink-400">该目录还没有节点。</p>
            )}
          </label>

          {selectedNodeAssociations.length > 0 && (
            <div className="pt-3 border-t border-ink-100">
              <div className="text-xs font-medium text-ink-600 mb-2">已有关联</div>
              <div className="space-y-1.5">
                {selectedNodeAssociations.map((association) => {
                  const otherCatalogId =
                    association.sourceCatalogId === activeCatalog?.id
                      ? association.targetCatalogId
                      : association.sourceCatalogId;
                  const otherCatalog = catalogs.find(
                    (catalog) => catalog.id === otherCatalogId,
                  );
                  return (
                    <div
                      key={association.id}
                      className="flex items-center gap-2 rounded-md border border-ink-100 px-2.5 py-2"
                    >
                      <Link2 className="w-3.5 h-3.5 text-gold-600" />
                      <span className="min-w-0 flex-1 truncate text-xs text-ink-700">
                        {otherCatalog?.name || "其他目录"}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-red-500"
                        onClick={() => handleDeleteAssociation(association.id)}
                      >
                        删除关联
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={donationBrowserOpen}
        onClose={() => {
          if (acceptingDirectory) return;
          setDonationBrowserOpen(false);
          setPreviewDonation(null);
        }}
        size="lg"
        title={previewDonation
          ? `${previewDonation.donorNickname}捐赠的${kind === "chapter" ? "章节课目录" : kind === "knowledge" ? "知识点目录" : kind === "method" ? "思想方法目录" : "错因字典"}`
          : `同学科${kind === "chapter" ? "章节课目录" : kind === "knowledge" ? "知识点目录" : kind === "method" ? "思想方法目录" : "错因字典"}捐赠`}
        description={previewDonation
          ? `学科：${previewDonation.subject} · ${previewDonation.nodes.length} 个节点 · 预览不会修改当前目录`
          : "先预览目录内容，再选择合并到当前目录或新建独立目录体系。"}
        footer={previewDonation ? (
          <>
            <Button
              variant="ghost"
              disabled={acceptingDirectory}
              onClick={() => setPreviewDonation(null)}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              返回列表
            </Button>
            <Button
              variant="outline"
              loading={acceptingDirectory}
              onClick={() => handleAcceptDirectory("merge")}
            >
              合并到当前目录
            </Button>
            <Button
              variant="gold"
              loading={acceptingDirectory}
              onClick={() => handleAcceptDirectory("new")}
            >
              新建目录体系
            </Button>
          </>
        ) : undefined}
      >
        {previewDonation && previewTree ? (
          <div className="rounded-lg border border-ink-100 bg-mist/30 p-3">
            <TreeView
              data={previewTree}
              defaultExpandAll
              className="max-h-[520px] overflow-auto"
            />
          </div>
        ) : directoryDonations.length === 0 ? (
          <EmptyState
            icon={<Gift className="w-7 h-7" />}
            title="暂无同学科目录捐赠"
            description="其他同学科用户捐赠目录后会显示在这里"
          />
        ) : (
          <div className="space-y-2">
            {directoryDonations.map((donation) => (
              <button
                key={donation.id}
                type="button"
                onClick={() => setPreviewDonation(donation)}
                className="w-full text-left p-3 rounded-lg border border-ink-100 hover:border-gold-300 hover:bg-gold-50/30 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Gift className="w-4 h-4 text-gold-600" />
                  <span className="font-medium text-ink-900">{donation.donorNickname}</span>
                  <Badge variant="ink">{donation.subject}</Badge>
                  <span className="ml-auto text-xs text-ink-400">{donation.nodes.length} 个节点</span>
                </div>
                <div className="mt-1 text-xs text-ink-500">
                  更新于 {new Date(donation.updatedAt).toLocaleString("zh-CN")}
                </div>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
