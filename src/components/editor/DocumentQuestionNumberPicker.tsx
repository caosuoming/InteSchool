import { Button } from "@/components/ui/Button";

export interface NumberedDocumentQuestion {
  id: string;
  number: number;
  label?: string;
}

export function DocumentQuestionNumberPicker({ questions, selectedIds, onChange, disabled }: {
  questions: NumberedDocumentQuestion[];
  selectedIds: Set<string>;
  onChange: (ids: Set<string>) => void;
  disabled?: boolean;
}) {
  const ids = new Set(questions.map((question) => question.id));
  const count = [...ids].filter((id) => selectedIds.has(id)).length;
  return (
    <fieldset className="mb-4" disabled={disabled}>
      <legend className="text-sm font-medium text-ink-700">题目编号（已选 {count}/{ids.size}）</legend>
      <div className="mb-2 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => onChange(ids)}>全选</Button>
        <Button size="sm" variant="ghost" onClick={() => onChange(new Set())}>清空</Button>
      </div>
      <div role="group" aria-label="题目编号" className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
        {questions.map((question, index) => (
          <label key={`${question.id}-${index}`} className="flex items-center gap-2 rounded-md border border-ink-200 p-2 text-sm text-ink-700 cursor-pointer">
            <input type="checkbox" checked={selectedIds.has(question.id)}
              onChange={(event) => {
                const next = new Set(selectedIds);
                if (event.target.checked) next.add(question.id);
                else next.delete(question.id);
                onChange(next);
              }} />
            {question.label || `第 ${question.number} 题`}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
