/** Measure an isolated, unwrapped clone so current grid packing cannot feed back. */
export function measureNaturalChoiceOptionWidth(root: HTMLDivElement, element?: HTMLDivElement): number {
  if (!element) return 0;
  const probe = element.cloneNode(true) as HTMLDivElement;
  const sourceImages = Array.from(element.querySelectorAll("img"));
  Array.from(probe.querySelectorAll("img")).forEach((image, index) => {
    const source = sourceImages[index];
    if (!source) return;
    // A clone can still be waiting to decode; reuse the loaded source's
    // intrinsic dimensions so image loading cannot under-measure this row.
    if (source.naturalWidth > 0) image.width = source.naturalWidth;
    if (source.naturalHeight > 0) image.height = source.naturalHeight;
  });
  probe.removeAttribute("data-testid");
  probe.setAttribute("aria-hidden", "true");
  probe.classList.add("answer-sheet-choice-option-probe");
  Object.assign(probe.style, {
    position: "absolute",
    left: "0",
    top: "0",
    width: "max-content",
    minWidth: "max-content",
    maxWidth: "none",
    display: "inline-flex",
    whiteSpace: "nowrap",
    visibility: "hidden",
    pointerEvents: "none",
  });
  probe.querySelectorAll<HTMLElement>(".question-rich-content, .question-rich-content *").forEach((content) => {
    content.style.whiteSpace = "nowrap";
    content.style.overflowWrap = "normal";
    content.style.wordBreak = "normal";
  });
  probe.querySelectorAll<HTMLElement>(".answer-sheet-inline-image").forEach((image) => {
    image.style.maxWidth = "none";
  });
  root.append(probe);
  try {
    return probe.scrollWidth || probe.getBoundingClientRect().width || 0;
  } finally {
    probe.remove();
  }
}
