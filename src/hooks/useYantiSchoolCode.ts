import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth";
import { schoolService } from "@/services/school";
import { validYantiSchoolCode } from "@/lib/yanti-number";

export function useYantiSchoolCode() {
  const schoolId = useAuthStore((state) => state.teacher?.affiliations?.find((item) => item.id === state.teacher?.currentAffiliationId)?.schoolId ?? state.teacher?.schoolId);
  const [school, setSchool] = useState<{ id: string; code: string }>();
  useEffect(() => {
    if (!schoolId) return;
    let cancelled = false;
    schoolService.getSchool(schoolId).then((value) => {
      if (!cancelled && validYantiSchoolCode(value?.yantiSchoolCode)) {
        setSchool({ id: schoolId, code: value.yantiSchoolCode });
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [schoolId]);
  return school?.id === schoolId ? school?.code : undefined;
}
