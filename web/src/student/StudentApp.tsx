import { useCallback, useEffect, useState } from "react";
import { ApiError, studentApi, studentToken } from "../lib/api";
import { errorText, LangToggle, useL, useLang } from "../lib/i18n";
import { Questionnaire } from "./Questionnaire";
import { TaskView } from "./TaskView";
import { UserGuide } from "../components/UserGuide";

export function StudentApp() {
  const [token, setToken] = useState(studentToken.get());
  const [state, setState] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const { lang } = useLang();
  const L = useL();
  const [help, setHelp] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const s = await studentApi.state();
      setState(s);
      setError(null);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "network_error";
      if (code === "signed_out" || code === "session_closed") {
        studentToken.clear();
        setToken(null);
        setState(null);
      }
      setError(code);
    }
  }, []);

  useEffect(() => {
    if (token) refresh();
  }, [token, refresh]);

  const signOut = () => {
    studentToken.clear();
    setToken(null);
    setState(null);
  };

  return (
    <div className="student">
      <header className="student-bar">
        <span className="brand">Đọc hiểu · Reading</span>
        <span className="row">
          <button className="small" aria-expanded={help} onClick={() => setHelp(!help)}>{help ? L("Đóng hướng dẫn", "Close help") : L("Hướng dẫn", "Help")}</button>
          <LangToggle />
        </span>
      </header>
      {help && <div className="card narrow"><UserGuide role="student" /></div>}
      {!token ? (
        <Login onDone={(t) => { studentToken.set(t); setToken(t); }} notice={error} />
      ) : !state ? (
        <div className="center muted">{error ? errorText(error, lang) : "…"}</div>
      ) : state.backup_code_needed && !sessionStorage.getItem("backup-skipped") ? (
        <BackupCode onDone={refresh} />
      ) : !state.notice_ack ? (
        <Notice kind={state.kind} onDone={async () => { await studentApi.ackNotice(); await refresh(); }} />
      ) : state.kind === "questionnaire" ? (
        state.submitted ? <Done /> : <Questionnaire state={state} onSubmitted={refresh} />
      ) : state.phase === "submitted" ? (
        <Done />
      ) : (
        <TaskView key={`${state.attempt_id}-${state.phase}`} state={state} onPhaseChange={refresh} onSignedOut={signOut} />
      )}
    </div>
  );
}

function Login({ onDone, notice }: { onDone: (token: string) => void; notice: string | null }) {
  const L = useL();
  const { lang } = useLang();
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(notice === "session_closed" ? notice : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await studentApi.login(code, pin);
      onDone(r.token);
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.code : "network_error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>{L("Vào bài", "Sign in")}</h1>
      <label>
        {L("Mã của em (trên phiếu mã)", "Your code (on your code slip)")}
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="S0001-K7Q"
          autoComplete="off" autoCapitalize="characters" spellCheck={false} required />
      </label>
      <label>
        {L("Mã PIN của phiên (trên bảng)", "Session PIN (on the board)")}
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric"
          placeholder="123456" autoComplete="off" required />
      </label>
      {err && <p className="error" role="alert">{errorText(err, lang)}</p>}
      <button className="primary" disabled={busy || !code || pin.length !== 6}>{busy ? "…" : L("Vào bài", "Start")}</button>
      <p className="muted small">{L("Không nhập tên của em ở bất kỳ đâu.", "Never type your name anywhere.")}</p>
    </form>
  );
}

function BackupCode({ onDone }: { onDone: () => void }) {
  const L = useL();
  const { lang } = useLang();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    try {
      await studentApi.setBackupCode(`${a}${b}`);
      onDone();
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.code : "network_error");
    }
  };
  return (
    <div className="card narrow">
      <h1>{L("Mã dự phòng", "Backup code")}</h1>
      <p>{L("Nếu em làm mất phiếu mã, mã dự phòng giúp nhóm nghiên cứu tìm lại bài của em. Chỉ em biết mã này, và hệ thống chỉ lưu dạng đã mã hoá.",
        "If you lose your code slip, this helps the research team find your work again. Only you know it, and the app stores it only in scrambled form.")}</p>
      <label>{L("Chữ cái đầu tên của mẹ em", "First letter of your mother's given name")}
        <input value={a} maxLength={2} onChange={(e) => setA(e.target.value.toUpperCase())} />
      </label>
      <label>{L("Chữ số cuối của số nhà em", "Last digit of your house number")}
        <input value={b} maxLength={2} inputMode="numeric" onChange={(e) => setB(e.target.value)} />
      </label>
      {err && <p className="error">{errorText(err, lang)}</p>}
      <div className="row">
        <button className="primary" disabled={!a || !b} onClick={save}>{L("Lưu", "Save")}</button>
        <button onClick={() => { sessionStorage.setItem("backup-skipped", "1"); onDone(); }}>{L("Bỏ qua", "Skip")}</button>
      </div>
    </div>
  );
}

function Notice({ kind, onDone }: { kind: string; onDone: () => Promise<void> }) {
  const L = useL();
  const [busy, setBusy] = useState(false);
  return (
    <div className="card narrow">
      <h1>{L("Trước khi bắt đầu", "Before you start")}</h1>
      {kind === "task" ? (
        <ul>
          <li>{L("Phần 1: em đọc văn bản và trả lời câu hỏi. Em có thể hỏi trợ lý AI ở khung bên cạnh.", "Part 1: read the text and answer the questions. You can ask the AI tutor in the panel beside it.")}</li>
          <li>{L("Trợ lý chỉ gợi ý, không cho đáp án.", "The tutor gives hints, not answers.")}</li>
          <li>{L("Các tin nhắn em gửi cho trợ lý được ghi lại cho nghiên cứu.", "Your messages to the tutor are recorded for the research.")}</li>
          <li>{L("Không gõ tên, số điện thoại hay địa chỉ vào khung chat.", "Do not type names, phone numbers or addresses in the chat.")}</li>
          <li>{L("Phần 2: em tự làm, không có trợ lý.", "Part 2: you work on your own, without the tutor.")}</li>
          <li>{L("Bài được lưu tự động. Nếu máy bị treo, em đăng nhập lại bằng cùng mã.", "Your work saves automatically. If the computer freezes, sign in again with the same code.")}</li>
        </ul>
      ) : (
        <ul>
          <li>{L("Không có câu trả lời đúng hay sai. Hãy trả lời theo suy nghĩ thật của em.", "There are no right or wrong answers. Answer honestly.")}</li>
          <li>{L("Thầy cô không xem câu trả lời của từng em.", "Teachers never see individual answers.")}</li>
          <li>{L("Mỗi màn hình là một phần. Câu trả lời được lưu tự động.", "One part per screen. Answers save automatically.")}</li>
        </ul>
      )}
      <button className="primary" disabled={busy} onClick={async () => { setBusy(true); await onDone(); }}>
        {L("Em đã hiểu, bắt đầu", "I understand, start")}
      </button>
    </div>
  );
}

function Done() {
  const L = useL();
  useEffect(() => {
    studentToken.clear();
  }, []);
  return (
    <div className="card narrow center">
      <h1>{L("Cảm ơn em!", "Thank you!")}</h1>
      <p>{L("Bài của em đã được nộp.", "Your work has been submitted.")}</p>
    </div>
  );
}
