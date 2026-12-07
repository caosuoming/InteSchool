import { useMemo, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

/** Directory names are plain text, with explicit inline LaTeX delimiters. */
export function DirectoryMathName({ children }: { children: string }) {
  const parts = useMemo(() => children.split(/(\$(?:\\.|[^$\\])+\$)/g), [children]);
  if (parts.length === 1) return <>{children}</>;
  return <>{parts.map((part, index) => {
    if (index % 2 === 0) return part;
    try {
      const html = katex.renderToString(part.slice(1, -1), { throwOnError: true, trust: false, output: "html", maxExpand: 1000, maxSize: 10 });
      return <span key={index} title={part} dangerouslySetInnerHTML={{ __html: html }} />;
    } catch {
      return part;
    }
  })}</>;
}

const templates = [
  { label: "上标", latex: "x^{2}" },
  { label: "下标", latex: "a_{n}" },
  { label: "分式", latex: "\\frac{a}{b}" },
  { label: "根式", latex: "\\sqrt{x}" },
  { label: "多次根式", latex: "\\sqrt[n]{x}" },
];

export function DirectoryMathNameInput({ value, onChange, placeholder }: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const insert = (latex: string) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? start;
    const formula = `$${latex}$`;
    onChange(value.slice(0, start) + formula + value.slice(end));
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + 1, start + formula.length - 1);
    });
  };
  return <div className="space-y-2">
    <Input ref={inputRef} label="节点名称" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} autoFocus />
    <div className="flex flex-wrap gap-1" aria-label="插入公式">
      {templates.map(({ label, latex }) => <Button key={label} type="button" size="sm" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={() => insert(latex)}>{label}</Button>)}
    </div>
    <p className="text-xs text-ink-500">可编辑插入的公式模板，或使用 $...$ 输入 LaTeX。</p>
    {value.includes("$") && <div className="rounded border border-ink-100 p-2 text-sm break-words" aria-label="名称预览"><DirectoryMathName>{value}</DirectoryMathName></div>}
  </div>;
}

export function DirectoryMathNameDialog({ title, initialValue = "", onClose, onSave }: {
  title: string;
  initialValue?: string;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  return <Modal open onClose={onClose} title={title} size="sm" footer={<>
    <Button variant="ghost" onClick={onClose}>取消</Button>
    <Button variant="gold" disabled={!value.trim()} onClick={() => onSave(value.trim())}>保存</Button>
  </>}><DirectoryMathNameInput value={value} onChange={setValue} /></Modal>;
}
