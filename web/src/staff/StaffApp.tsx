import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { configured, supabase } from "../lib/supabase";
import { LangToggle, useL } from "../lib/i18n";
import { Busy, ErrorNote } from "../components/ui";
import { Dashboard, Participants, CodeSlips, StudySetup } from "./pages/setup";
import { Instruments, QuestionnaireImport, QuestionnaireExplorer } from "./pages/instruments";
import { Content } from "./pages/content";
import { TutorSettings } from "./pages/tutor";
import { Sessions, Proctor } from "./pages/sessions";
import { Results, ChatLogViewer } from "./pages/results";
import { PaperEntry, Rating, Coding, GradeShortAnswers } from "./pages/scoring";
import { Exports, Indicators, Interviews, Matching, Reports } from "./pages/analysis";
import { Admin, Guides } from "./pages/admin";

export interface Me {
  user_id: string;
  email: string;
  role: "pi" | "team" | "coder" | "rater" | "data_entry" | "teacher";
  access_ok: boolean;
  mfa_required: boolean;
  aal: string;
  class_scope: string[];
  teacher_code: string | null;
}

const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;

export function StaffApp() {
  const L = useL();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [aal, setAal] = useState<{ current: string | null; next: string | null }>({ current: null, next: null });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setMe(undefined); return; }
    (async () => {
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setAal({ current: level.data?.currentLevel ?? null, next: level.data?.nextLevel ?? null });
      const { data } = await supabase.rpc("whoami");
      setMe((data as Me) ?? null);
    })();
  }, [session]);

  if (!configured) return <NotConfigured />;
  if (!ready) return <div className="center muted">…</div>;
  if (!session) return <SignIn />;
  if (me === undefined) return <div className="center muted">…</div>;
  if (me === null) {
    return (
      <Shell>
        <div className="card narrow">
          <h1>{L("Tài khoản chưa có vai trò", "No role yet")}</h1>
          <p>{L("Tài khoản của bạn đã đăng nhập nhưng chưa được nghiên cứu viên chính cấp quyền.", "You are signed in, but the principal investigator has not given your account a role yet.")}</p>
          <p className="mono small">{session.user.email}</p>
          <button onClick={() => supabase.auth.signOut()}>{L("Đăng xuất", "Sign out")}</button>
        </div>
      </Shell>
    );
  }
  if (me.mfa_required && aal.current !== "aal2") return <Shell><Mfa enrolled={aal.next === "aal2"} /></Shell>;

  return (
    <MeContext.Provider value={me}>
      <Shell nav={<Nav role={me.role} />}>
        <Routes>
          <Route index element={<Navigate to={home(me.role)} replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="setup" element={<StudySetup />} />
          <Route path="participants" element={<Participants />} />
          <Route path="slips/:classCode" element={<CodeSlips />} />
          <Route path="instruments" element={<Instruments />} />
          <Route path="import" element={<QuestionnaireImport />} />
          <Route path="explorer" element={<QuestionnaireExplorer />} />
          <Route path="content" element={<Content />} />
          <Route path="tutor" element={<TutorSettings />} />
          <Route path="sessions" element={<Sessions />} />
          <Route path="proctor" element={<Proctor />} />
          <Route path="results" element={<Results />} />
          <Route path="chat/:attemptId" element={<ChatLogViewer />} />
          <Route path="paper" element={<PaperEntry />} />
          <Route path="grading" element={<GradeShortAnswers />} />
          <Route path="rating" element={<Rating />} />
          <Route path="coding" element={<Coding />} />
          <Route path="indicators" element={<Indicators />} />
          <Route path="matching" element={<Matching />} />
          <Route path="interviews" element={<Interviews />} />
          <Route path="exports" element={<Exports />} />
          <Route path="reports" element={<Reports />} />
          <Route path="guides" element={<Guides />} />
          <Route path="admin" element={<Admin />} />
          <Route path="*" element={<Navigate to={home(me.role)} replace />} />
        </Routes>
      </Shell>
    </MeContext.Provider>
  );
}

function home(role: Me["role"]) {
  return ({ pi: "dashboard", team: "dashboard", coder: "coding", rater: "rating", data_entry: "paper", teacher: "proctor" } as const)[role];
}

function Shell({ children, nav, signedIn = true }: { children: ReactNode; nav?: ReactNode; signedIn?: boolean }) {
  const L = useL();
  return (
    <div className="staff">
      <header className="staff-bar">
        <span className="brand">{L("Bảng điều khiển nghiên cứu", "Research console")}</span>
        <span className="row">
          <LangToggle />
          <button className="small" onClick={() => supabase.auth.signOut()}>{L("Đăng xuất", "Sign out")}</button>
        </span>
      </header>
      <div className="staff-body">
        {nav}
        <main>{signedIn && <SetPassword />}{children}</main>
      </div>
    </div>
  );
}

function Nav({ role }: { role: Me["role"] }) {
  const L = useL();
  const research = role === "pi" || role === "team";
  const pi = role === "pi";
  const links: [string, string, boolean][] = [
    ["dashboard", L("Tổng quan", "Study dashboard"), research],
    ["setup", L("Đợt, vòng, trường, lớp", "Waves, rounds, schools, classes"), research],
    ["participants", L("Tài khoản học sinh", "Student accounts"), research || role === "coder" || role === "rater"],
    ["instruments", L("Công cụ và bộ mã", "Instruments and codebook"), research],
    ["import", L("Nhập phiếu khảo sát (CSV)", "Questionnaire import"), research],
    ["explorer", L("Khám phá phiếu khảo sát", "Questionnaire explorer"), research],
    ["content", L("Quản lý đề", "Content"), research],
    ["tutor", L("Quản lý prompt", "Tutor settings"), research],
    ["sessions", L("Mở/đóng phiên", "Sessions"), research],
    ["proctor", L("Giám sát lớp", "Proctor screen"), role === "teacher" || pi],
    ["results", L("Xem kết quả", "Results"), research],
    ["paper", L("Nhập bài kiểm tra giấy", "Paper test entry"), research || role === "data_entry"],
    ["grading", L("Chấm câu trả lời ngắn", "Grade short answers"), research || role === "teacher"],
    ["rating", L("Chấm câu tự luận", "Short-answer rating"), research || role === "rater"],
    ["coding", L("Mã hoá lượt hỏi", "Coding workbench"), research || role === "coder"],
    ["indicators", L("Chỉ số", "Indicators"), research],
    ["matching", L("Ghép mã giữa các vòng", "Round matching"), research],
    ["interviews", L("Lập kế hoạch phỏng vấn", "Interview planner"), pi],
    ["exports", L("Xuất dữ liệu", "Exports"), research],
    ["reports", L("Báo cáo lớp", "Class reports"), research || role === "teacher"],
    ["guides", L("Hướng dẫn", "Guidance hub"), true],
    ["admin", L("Quản trị", "Admin"), pi],
  ];
  return (
    <nav className="side">
      {links.filter(([, , show]) => show).map(([to, label]) => (
        <NavLink key={to} to={`/staff/${to}`}>{label}</NavLink>
      ))}
    </nav>
  );
}

function SignIn() {
  const L = useL();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErrRaw] = useState<string | null>(null);
  const [linkError] = useState(() => {
    const v = sessionStorage.getItem("study-link-error");
    sessionStorage.removeItem("study-link-error");
    return v;
  });
  const setErr = (m: string | null) => setErrRaw(m && /invalid api key/i.test(m)
    ? L("Trang web chưa kết nối được với Supabase (khoá không hợp lệ). Nghiên cứu viên chính cần kiểm tra biến VITE_SUPABASE_ANON_KEY trên GitHub.",
        "This site cannot reach Supabase (the key was refused). The principal investigator needs to check the VITE_SUPABASE_ANON_KEY variable on GitHub.")
    : m);
  return (
    <Shell signedIn={false}>
      <form className="card narrow" onSubmit={(e) => e.preventDefault()}>
        <h1>{L("Đăng nhập nhóm nghiên cứu", "Staff sign-in")}</h1>
        {linkError && (
          <p className="warn">{L(
            "Liên kết trong email đã được dùng hoặc đã hết hạn. Nhập email của bạn rồi bấm “Quên / đặt mật khẩu” để nhận liên kết mới.",
            "The link in that email was already used or has expired. Type your email and press “Forgot or set password” to get a new one.")}</p>
        )}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
        <label>{L("Mật khẩu", "Password")}<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        <ErrorNote error={err} />
        {msg && <p className="ok">{msg}</p>}
        <div className="row">
          <Busy className="primary" onClick={async () => {
            setErr(null);
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) setErr(error.message);
          }}>{L("Đăng nhập", "Sign in")}</Busy>
          <Busy onClick={async () => {
            setErr(null);
            const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.href.split("#")[0] });
            if (error) setErr(error.message);
            else setMsg(L("Đã gửi email đặt mật khẩu.", "A password email has been sent."));
          }}>{L("Quên / đặt mật khẩu", "Forgot or set password")}</Busy>
        </div>
        <p className="muted small">{L("Học sinh vào bài ở trang chính, không phải ở đây.", "Students sign in on the main page, not here.")} <a href="#/">→</a></p>
      </form>
    </Shell>
  );
}

/** When someone arrives from an invite or reset email, let them set a password. */
function SetPassword() {
  const L = useL();
  const [show, setShow] = useState(() => sessionStorage.getItem("study-set-password") === "1");
  const [pw, setPw] = useState("");
  if (!show) return null;
  return (
    <div className="card narrow">
      <h2>{L("Đặt mật khẩu", "Set your password")}</h2>
      <p className="muted small">{L("Ít nhất 10 ký tự.", "At least 10 characters.")}</p>
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={10} autoComplete="new-password" />
      <Busy className="primary" disabled={pw.length < 10} onClick={async () => {
        const { error } = await supabase.auth.updateUser({ password: pw });
        if (error) {
          if (/session/i.test(error.message)) {
            sessionStorage.removeItem("study-set-password");
            throw new Error(L("Phiên đăng nhập từ email không còn. Hãy yêu cầu liên kết mới bằng nút “Quên / đặt mật khẩu”.",
              "The sign-in from the email link is gone. Ask for a new link with “Forgot or set password”."));
          }
          throw error;
        }
        sessionStorage.removeItem("study-set-password");
        setShow(false);
      }}>{L("Lưu", "Save")}</Busy>
    </div>
  );
}

function Mfa({ enrolled }: { enrolled: boolean }) {
  const L = useL();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      const verified = data?.totp?.find((f) => f.status === "verified");
      if (verified) { setFactorId(verified.id); return; }
      if (!enrolled) {
        const { data: unverified } = await supabase.auth.mfa.listFactors();
        for (const f of unverified?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
        const { data: e, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `study-${Date.now()}` });
        if (error) { setErr(error.message); return; }
        setFactorId(e.id);
        setQr(e.totp.qr_code);
        setSecret(e.totp.secret);
      }
    })();
  }, [enrolled]);

  const verify = async () => {
    setErr(null);
    const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId: factorId! });
    if (e1) { setErr(e1.message); return; }
    const { error } = await supabase.auth.mfa.verify({ factorId: factorId!, challengeId: ch.id, code });
    if (error) { setErr(error.message); return; }
    location.reload();
  };

  return (
    <div className="card narrow">
      <h1>{L("Bước xác thực thứ hai", "Second sign-in step")}</h1>
      {qr ? (
        <>
          <p>{L("Quét mã này bằng ứng dụng xác thực (Google Authenticator, Microsoft Authenticator…), rồi nhập mã 6 số.",
            "Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator …), then type the 6-digit code.")}</p>
          <img src={qr} alt="QR" width={180} height={180} />
          <p className="mono small">{secret}</p>
        </>
      ) : (
        <p>{L("Nhập mã 6 số từ ứng dụng xác thực.", "Type the 6-digit code from your authenticator app.")}</p>
      )}
      <input value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      <ErrorNote error={err} />
      <Busy className="primary" disabled={!factorId || code.length !== 6} onClick={verify}>{L("Xác nhận", "Verify")}</Busy>
    </div>
  );
}

function NotConfigured() {
  return (
    <div className="card narrow">
      <h1>Setup needed · Cần cài đặt</h1>
      <p>This build has no Supabase address. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see docs/SETUP.md) and build again.</p>
      <p>Bản build này chưa có địa chỉ Supabase. Xem docs/SETUP.md.</p>
    </div>
  );
}
