// Two languages throughout. Text is written inline as L("tiếng Việt", "English")
// so both versions sit side by side in the code.
import { createContext, useContext, useState, type ReactNode } from "react";

export type Lang = "vi" | "en";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "vi", setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem("study-lang") as Lang) || "vi");
  const setLang = (l: Lang) => {
    localStorage.setItem("study-lang", l);
    document.documentElement.lang = l;
    setLangState(l);
  };
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

/** Returns a picker: L("Xin chào", "Hello"). */
export function useL() {
  const { lang } = useLang();
  return (vi: string, en: string) => (lang === "vi" ? vi : en);
}

export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <div className="lang-toggle" role="group" aria-label="Language / Ngôn ngữ">
      <button className={lang === "vi" ? "on" : ""} onClick={() => setLang("vi")}>Tiếng Việt</button>
      <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
    </div>
  );
}

export function errorText(code: string, lang: Lang): string {
  const m: Record<string, [string, string]> = {
    wrong_code_or_pin: ["Mã hoặc mã PIN chưa đúng. Em kiểm tra lại phiếu mã và mã PIN trên bảng nhé.", "The code or PIN is not right. Check your code slip and the PIN on the board."],
    too_many_tries: ["Em đã thử quá nhiều lần. Đợi vài phút rồi thử lại, hoặc hỏi thầy cô.", "Too many tries. Wait a few minutes, or ask your teacher."],
    signed_out: ["Phiên đăng nhập đã kết thúc. Em đăng nhập lại bằng mã và PIN nhé.", "You have been signed out. Please sign in again with your code and PIN."],
    session_closed: ["Phiên làm bài đã đóng.", "This session is closed."],
    chat_closed: ["Trợ lý chỉ có ở Phần 1.", "The tutor is only available in Part 1."],
    network_error: ["Mất kết nối. Bài làm vẫn được lưu trên máy và sẽ gửi khi có mạng.", "Connection lost. Your work is kept on this computer and will be sent when the connection returns."],
    backup_code_length: ["Mã dự phòng cần từ 3 đến 12 ký tự.", "The backup code needs 3 to 12 characters."],
  };
  const pair = m[code];
  if (pair) return lang === "vi" ? pair[0] : pair[1];
  return lang === "vi" ? `Có lỗi xảy ra (${code}).` : `Something went wrong (${code}).`;
}
