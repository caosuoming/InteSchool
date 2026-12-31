import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Student } from "@/types";
import type { StudentRosterGroup } from "../student-roster";
import { StudentRosterSidebar } from "../StudentRosterSidebar";

const student = (id: string, name: string, classId: string): Student => ({
  id, name, studentNo: id, classId, schoolId: "school-1", grade: "高一", status: "active",
});

const groups: StudentRosterGroup[] = [
  {
    id: "school-class", name: "高一(1)班", students: [student("school-student", "学校学生", "school-class")],
    classType: "school", cohortLabel: "2029届", gradeLabel: "高一", classTypeName: "实验班",
  },
  {
    id: "personal-class", name: "我的个人班", students: [student("personal-student", "个人学生", "personal-class")],
    classType: "personal",
  },
];

describe("StudentRosterSidebar grade-query grouping", () => {
  it("keeps personal classes outside collapsible school grade sections", async () => {
    const user = userEvent.setup();
    const onToggleGrade = vi.fn();
    function GradeQuerySidebar() {
      const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(new Set());
      return <StudentRosterSidebar
      groups={groups}
      groupSchoolClassesByGrade
      collapsedGradeIds={new Set()}
      onToggleGrade={onToggleGrade}
      loading={false}
      keyword=""
      selectedStudentId={null}
      expandedGroupIds={expandedGroupIds}
      followedStudentIds={new Set()}
      ignoredStudentIds={new Set()}
      followPendingStudentIds={new Set()}
      ignorePendingStudentIds={new Set()}
      lastInteractionMap={{}}
      onKeywordChange={vi.fn()}
      onToggleGroup={(groupId) => setExpandedGroupIds((current) => {
        const next = new Set(current);
        if (next.has(groupId)) next.delete(groupId); else next.add(groupId);
        return next;
      })}
      onSelectStudent={vi.fn()}
      />;
    }
    render(<GradeQuerySidebar />);

    expect(screen.getByRole("button", { name: "年级：高一" })).toHaveAttribute("aria-expanded", "true");
    const personalClass = screen.getByRole("button", { name: "我的个人班" });
    expect(personalClass).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "年级：undefined" })).not.toBeInTheDocument();
    expect(screen.getByText("个人班级")).toBeInTheDocument();

    await user.click(personalClass);
    expect(personalClass).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: "年级：高一" }));
    expect(onToggleGrade).toHaveBeenCalledWith("grade:2029届:高一");
    expect(personalClass).toBeInTheDocument();
  });
});
