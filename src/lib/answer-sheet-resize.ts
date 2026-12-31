export interface AnswerSheetResizeBounds {
  minHeight: number;
  maxHeight: number;
}

/** Bounds one answer box by the physical content area and every following question. */
export function answerSheetResizeBounds(
  box: HTMLElement,
  minHeight: number,
): AnswerSheetResizeBounds {
  const rect = box.getBoundingClientRect();
  const column = box.closest<HTMLElement>(".answer-sheet-preview-column");
  const paper = box.closest<HTMLElement>(".answer-sheet-paper");
  const flowItem = box.closest<HTMLElement>("[data-answer-sheet-flow-item]");
  if (!column || !paper || !flowItem || !(rect.height > 0)) {
    return { minHeight, maxHeight: Number.POSITIVE_INFINITY };
  }

  const columnRect = column.getBoundingClientRect();
  const paperRect = paper.getBoundingClientRect();
  const flowRect = flowItem.getBoundingClientRect();
  if (!(columnRect.height > 0) || !(paperRect.height > 0)) {
    return { minHeight, maxHeight: Number.POSITIVE_INFINITY };
  }

  // A flow item must fit in its current column after saving, not merely reach
  // the bottom of an already stretched flex column. Page-number space is an
  // actual flex child, so subtract it from the measured content edge.
  const pageNumber = Array.from(column.children).find((child) =>
    child instanceof HTMLElement && child.dataset.testid === "answer-sheet-column-page-number");
  const pageNumberHeight = pageNumber?.getBoundingClientRect().height || 0;
  const paperStyle = window.getComputedStyle(paper);
  const paperPaddingBottom = Number.parseFloat(paperStyle.paddingBottom) || 0;
  const contentBottom = Math.min(paperRect.bottom - paperPaddingBottom,
    columnRect.bottom - pageNumberHeight);
  let nextTop = Number.POSITIVE_INFINITY;
  let current: HTMLElement | null = flowItem;
  while (current && current !== column) {
    let sibling = current.nextElementSibling;
    while (sibling instanceof HTMLElement) {
      // An empty trailing column is layout space, not a question to avoid.
      if (sibling.matches("[data-answer-sheet-flow-item], [data-testid='answer-sheet-column-page-number']")) {
        const siblingRect = sibling.getBoundingClientRect();
        if (siblingRect.height > 0) nextTop = Math.min(nextTop, siblingRect.top);
      }
      sibling = sibling.nextElementSibling;
    }
    current = current.parentElement;
  }

  const maxBottom = Math.min(contentBottom, nextTop);
  // Include vertical margins that getBoundingClientRect omits only when measurable.
  const style = window.getComputedStyle(box);
  const marginBottom = Number.parseFloat(style.marginBottom) || 0;
  // Stem, flow padding and inter-item spacing are part of this flow item's
  // pagination height. Reserve them so the resized item never needs to move.
  // At page end preserve the current flow's trailing blank/margin. With a next
  // question its top already bounds the expansion; don't subtract other content.
  const trailingSpace = Number.isFinite(nextTop) ? 0 : Math.max(0, flowRect.bottom - rect.bottom);
  let headingHeight = 0;
  if (!Number.isFinite(nextTop)) {
    const previous = flowItem.previousElementSibling;
    if (previous instanceof HTMLElement
      && ["group-heading", "zone-heading"].includes(previous.dataset.answerSheetFlowItem || "")) {
      headingHeight = previous.getBoundingClientRect().height;
    }
  }
  const flowMarginBottom = Number.parseFloat(window.getComputedStyle(flowItem).marginBottom) || 0;
  return {
    minHeight,
    maxHeight: Math.max(minHeight, maxBottom - rect.top - marginBottom - trailingSpace
      - headingHeight - flowMarginBottom),
  };
}

export function clampAnswerSheetHeight(height: number, bounds: AnswerSheetResizeBounds): number {
  if (!Number.isFinite(height)) return bounds.minHeight;
  return Math.max(bounds.minHeight, Math.min(height, bounds.maxHeight));
}

export interface AnswerSheetContentPoint {
  x: number;
  y: number;
}

/** Keep a transformed image wholly inside its own stem/answer frame, never just the paper. */
export function clampAnswerSheetContentPoint(
  element: HTMLElement,
  x: number,
  y: number,
): AnswerSheetContentPoint {
  const frame = element.closest<HTMLElement>("[data-answer-sheet-content-frame]");
  if (!frame) return { x, y };
  const bounds = frame.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  if (!(bounds.width > 0) || !(bounds.height > 0) || !(rect.width > 0) || !(rect.height > 0)) {
    return { x, y };
  }
  const frameStyle = window.getComputedStyle(frame);
  const paddingLeft = Number.parseFloat(frameStyle.paddingLeft) || 0;
  const paddingTop = Number.parseFloat(frameStyle.paddingTop) || 0;
  const paddingRight = Number.parseFloat(frameStyle.paddingRight) || 0;
  const paddingBottom = Number.parseFloat(frameStyle.paddingBottom) || 0;
  const baseLeft = rect.left - Number(element.dataset.dragX ?? x);
  const baseTop = rect.top - Number(element.dataset.dragY ?? y);
  const minX = bounds.left + paddingLeft - baseLeft;
  const minY = bounds.top + paddingTop - baseTop;
  const maxX = Math.max(minX, bounds.right - paddingRight - rect.width - baseLeft);
  const maxY = Math.max(minY, bounds.bottom - paddingBottom - rect.height - baseTop);
  return {
    x: Math.max(minX, Math.min(x, maxX)),
    y: Math.max(minY, Math.min(y, maxY)),
  };
}
