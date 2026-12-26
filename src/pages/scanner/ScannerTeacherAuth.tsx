import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuthStore } from "@/stores/auth";

interface Props {
  schoolId: string;
  schoolName: string;
  /** 当前是否已通过本校教师认证。 */
  authenticated: boolean;
  /** 已认证教师姓名，未认证时为空。 */
  teacherName?: string;
}

/**
 * “本校任一老师登录认证”：在绑定学校名称后面输入用户名和密码登录。
 * 复用平台现有的密码校验与会话机制，服务端强制校验账号必须属于所绑定的学校。
 */
export default function ScannerTeacherAuth({ schoolId, schoolName, authenticated, teacherName }: Props) {
  const scannerLogin = useAuthStore((state) => state.scannerLogin);
  const [open, setOpen] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const formId = useId();

  const submit = async () => {
    if (submitting) return;
    if (!identifier.trim() || !password) {
      setFailed(true);
      setMessage("请输入用户名和密码");
      return;
    }
    setSubmitting(true);
    setMessage("");
    try {
      const teacher = await scannerLogin(schoolId, identifier.trim(), password);
      // 认证成功后立即清空输入，避免密码留在表单或被回显。
      setPassword("");
      setIdentifier("");
      setOpen(false);
      setFailed(false);
      setMessage(`已通过本校教师认证：${teacher.name}。可启动扫描并扫描本校任一学科任意年级的试卷答题卡。`);
    } catch (cause) {
      // 只展示服务端返回的通用提示，不回显输入的账号或密码。
      setFailed(true);
      setPassword("");
      setMessage(cause instanceof Error ? cause.message : "认证失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  if (authenticated) {
    return <div className="space-y-1">
      <p className="text-sm text-teal-700">本校任一老师登录认证：已认证{teacherName ? `（${teacherName}）` : ""}</p>
      {message && <p role="status" className="text-xs text-ink-500">{message}</p>}
    </div>;
  }

  return <div className="space-y-2">
    <Button size="sm" variant="outline" onClick={() => { setOpen((value) => !value); setMessage(""); setFailed(false); }}
      aria-expanded={open} aria-controls={`${formId}-form`}>本校任一老师登录认证</Button>
    {!open && <p className="text-xs text-ink-500">认证后可启动扫描，并扫描「{schoolName}」任一学科任意年级的试卷答题卡。</p>}
    {open && <form id={`${formId}-form`} className="w-full max-w-sm space-y-2 rounded-lg border border-ink-100 p-3"
      onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <p className="text-xs text-ink-500">请输入「{schoolName}」任一老师的用户名（邮箱或手机号）和密码；仅本校教师可以认证通过。</p>
      <Input label="用户名" autoComplete="username" value={identifier} maxLength={254}
        onChange={(event) => setIdentifier(event.target.value)} />
      <Input label="密码" type="password" autoComplete="current-password" value={password} maxLength={128}
        onChange={(event) => setPassword(event.target.value)} />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" loading={submitting} disabled={!identifier.trim() || !password}>登录认证</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setOpen(false); setPassword(""); }}>取消</Button>
      </div>
      {message && <p role={failed ? "alert" : "status"} className={`text-xs ${failed ? "text-red-600" : "text-teal-700"}`}>{message}</p>}
    </form>}
  </div>;
}
