import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Route, Routes } from "react-router-dom";
import { LangProvider } from "./lib/i18n";
import { supabase } from "./lib/supabase";
import { StudentApp } from "./student/StudentApp";
import "./styles.css";

// The research console loads only when someone opens it, so students download less.
const StaffApp = lazy(() => import("./staff/StaffApp").then((m) => ({ default: m.StaffApp })));

async function start() {
  // Invite and password e-mails come back with tokens in the URL hash. Let the
  // Supabase client read them, then move to the staff area.
  const h = location.hash;
  if (/access_token=|error_description=|error_code=/.test(h)) {
    const params = new URLSearchParams(h.replace(/^#\/?/, ""));
    const { data } = await supabase.auth.getSession();
    if (data.session && /^(recovery|invite|signup)$/.test(params.get("type") ?? "")) {
      sessionStorage.setItem("study-set-password", "1");
    } else if (!data.session) {
      // The link was already used, expired, or the site could not reach Supabase.
      sessionStorage.removeItem("study-set-password");
      sessionStorage.setItem("study-link-error", params.get("error_code") ?? params.get("error") ?? "no_session");
    }
    history.replaceState(null, "", `${location.pathname}${location.search}#/staff`);
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <LangProvider>
        <HashRouter>
          <Routes>
            <Route path="/staff/*" element={<Suspense fallback={<div className="center">…</div>}><StaffApp /></Suspense>} />
            <Route path="*" element={<StudentApp />} />
          </Routes>
        </HashRouter>
      </LangProvider>
    </StrictMode>,
  );
}
start();
