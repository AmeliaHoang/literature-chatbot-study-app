// Calls to the student and tutor edge functions.
import { anonKey, functionsUrl, supabase } from "./supabase";

export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

async function post<T>(fn: string, body: unknown, auth?: string): Promise<T> {
  const res = await fetch(`${functionsUrl}/${fn}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: anonKey,
      authorization: `Bearer ${auth ?? anonKey}`,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? "network_error", res.status);
  return json as T;
}

const TOKEN_KEY = "study-student-token";
export const studentToken = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (t: string) => sessionStorage.setItem(TOKEN_KEY, t),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export function deviceId(): string {
  let id = localStorage.getItem("study-device-id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("study-device-id", id);
  }
  return id;
}

export const studentApi = {
  login: (code: string, pin: string) =>
    post<{ token: string; kind: string; resumed: boolean }>("student", { action: "login", code, pin, device_id: deviceId() }),
  state: (language?: string) => post<any>("student", { action: "state", token: studentToken.get(), language }),
  ackNotice: () => post("student", { action: "ack_notice", token: studentToken.get() }),
  setBackupCode: (backup_code: string) => post("student", { action: "set_backup_code", token: studentToken.get(), backup_code }),
  qSave: (responses: { item_code: string; value: number | null }[], part_times?: Record<string, unknown>) =>
    post("student", { action: "q_save", token: studentToken.get(), responses, part_times }),
  qSubmit: (responses: { item_code: string; value: number | null }[]) =>
    post("student", { action: "q_submit", token: studentToken.get(), responses }),
  taskSync: (payload: { answers: unknown[]; events: unknown[]; ui_events: unknown[] }) =>
    post<{ ok: boolean; phase: string; seconds_left: number }>("student", { action: "task_sync", token: studentToken.get(), ...payload }),
  taskSubmit: (part: 1 | 2, byTimer: boolean, payload: { answers: unknown[]; events: unknown[]; ui_events: unknown[] }) =>
    post("student", { action: "task_submit", token: studentToken.get(), part, by_timer: byTimer, ...payload }),
  chat: (item_id: string | null, message: string) =>
    post<{ turn_id: string; turn_number: number; text: string; outcome: string }>("tutor", {
      action: "chat", token: studentToken.get(), item_id, message,
    }),
};

async function staffJwt(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const t = data.session?.access_token;
  if (!t) throw new ApiError("signed_out", 401);
  return t;
}

export const tutorAdminApi = {
  playground: async (body: Record<string, unknown>) => post<any>("tutor", { action: "playground", ...body }, await staffJwt()),
  evalOne: async (body: Record<string, unknown>) => post<any>("tutor", { action: "eval_one", ...body }, await staffJwt()),
};
