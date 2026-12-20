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
  if (/access_token=|error_description=/.test(h)) {
    if (/type=(recovery|invite|signup)/.test(h)) sessionStorage.setItem("study-set-password", "1");
    await supabase.auth.getSession();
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
