import { h } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

const patients = [
  ["Alvarez, R.", "MRN 448201", "4W-12", "Stable", "98.4°F", "72", "118/76", "98%"],
  ["Chen, M.", "MRN 391774", "4W-14", "Watch", "100.9°F", "88", "104/68", "94%"],
  ["Okafor, D.", "MRN 502318", "4W-16", "Stable", "98.1°F", "64", "126/80", "99%"],
  ["Patel, S.", "MRN 477902", "4W-18", "Discharge", "98.7°F", "70", "112/72", "98%"],
  ["Whitfield, J.", "MRN 515640", "4W-20", "Stable", "99.0°F", "76", "130/84", "97%"],
  ["Kowalski, A.", "MRN 362115", "4W-22", "Watch", "101.2°F", "92", "108/66", "93%"],
];

const tasks = [
  ["08:00", "Morning med pass · 4 West", "Complete"],
  ["08:45", "Dressing change · Alvarez, R.", "Due"],
  ["09:15", "Discharge paperwork · Patel, S.", "Due"],
  ["10:00", "Care conference · Room 4W-16", "Scheduled"],
];

function Clock() {
  let [now, setNow] = useState(new Date());
  useEffect(() => {
    let timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span>
      {now.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      })}
    </span>
  );
}

export default function Hospital({
  ms = 800,
  onDone,
  panic = false,
  auto = true,
}) {
  let [closing, setClosing] = useState(false),
    doneRef = useRef(onDone),
    closeRef = useRef(() => setClosing(true));
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  useLayoutEffect(() => {
    let previousTitle = document.title,
      icon = document.querySelector('link[rel="icon"]'),
      previousIcon = icon?.getAttribute("href") || "",
      timer = null,
      finish = null;
    document.title = "EpicCare Link | Mercy General Hospital";
    if (icon) icon.setAttribute("href", "./hospital.svg");
    let close = () => {
      setClosing(true);
      if (!finish)
        finish = setTimeout(() => {
          finish = null;
          doneRef.current?.();
        }, 240);
    };
    closeRef.current = close;
    if (auto) timer = setTimeout(close, Math.max(0, ms));
    let keys = (event) => {
      if (["Escape", "Enter", " "].includes(event.key)) close();
    };
    addEventListener("keydown", keys);
    return () => {
      clearTimeout(timer);
      clearTimeout(finish);
      removeEventListener("keydown", keys);
      document.title = previousTitle;
      if (icon) icon.setAttribute("href", previousIcon);
    };
  }, [ms, auto]);
  return (
    <div
      class={
        "hospital" +
        (auto ? " auto" : "") +
        (closing ? " closing" : "")
      }
      role="dialog"
      aria-modal="true"
      aria-label="Clinical portal"
      onClick={() => closeRef.current()}
    >
      <header class="hosp-top">
        <div class="hosp-brand">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <rect x="4" y="4" width="40" height="40" rx="9" fill="#b4232c" />
            <path d="M20 12h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill="#fff" />
          </svg>
          <div>
            <b>Mercy General Hospital</b>
            <small>EpicCare Link · Clinical Portal</small>
          </div>
        </div>
        <div class="hosp-user">
          <span class="hosp-live">● Secure session</span>
          <span>L. MORGAN, RN</span>
          <span>MED/SURG · 4 WEST</span>
          <Clock />
        </div>
      </header>
      <div class="hosp-body">
        <aside class="hosp-side">
          {[
            ["Patient List", true],
            ["Chart"],
            ["Orders"],
            ["Results"],
            ["In Basket", false, "3"],
            ["Reports"],
            ["Schedule"],
            ["References"],
          ].map(([label, selected, badge]) => (
            <div class={"hosp-nav" + (selected ? " selected" : "")}>
              <span>{label}</span>
              {badge && <i>{badge}</i>}
            </div>
          ))}
          <div class="hosp-side-foot">
            <b>4 WEST</b>
            <small>12 patients · 1 high acuity</small>
          </div>
        </aside>
        <main class="hosp-main">
          <div class="hosp-crumb">
            Patient List <span>/</span> My Patients
          </div>
          <div class="hosp-heading">
            <h1>
              My Patients <i>12</i>
            </h1>
            <div class="hosp-actions">
              <button type="button">Refresh</button>
              <button type="button">Filters</button>
              <button type="button" class="hosp-primary">
                Rounding list
              </button>
            </div>
          </div>
          <div class="hosp-stats">
            {[
              ["Census", "12"],
              ["Admissions", "3"],
              ["Discharges", "2"],
              ["High acuity", "1"],
              ["Pending orders", "5"],
            ].map(([label, value]) => (
              <div>
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <div class="hosp-table-wrap">
            <table class="hosp-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>MRN</th>
                  <th>Room</th>
                  <th>Status</th>
                  <th>Temp</th>
                  <th>HR</th>
                  <th>BP</th>
                  <th>SpO₂</th>
                </tr>
              </thead>
              <tbody>
                {patients.map((row) => (
                  <tr>
                    {row.map((cell, index) => (
                      <td class={index === 3 ? "hosp-chip " + cell.toLowerCase() : ""}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div class="hosp-cards">
            <section>
              <h2>Handoff summary</h2>
              <p>
                Night shift reports two pending blood draws and one fall
                precaution. Verify armband and allergy band before the 08:00
                med pass.
              </p>
              <small>Updated 06:52 · L. Morgan, RN</small>
            </section>
            <section>
              <h2>Today's tasks</h2>
              {tasks.map(([time, label, state]) => (
                <div class="hosp-task">
                  <b>{time}</b>
                  <span>{label}</span>
                  <i class={state.toLowerCase()}>{state}</i>
                </div>
              ))}
            </section>
          </div>
          <div class="hosp-note">
            <b>{panic ? "Emergency session" : "Loading clinical workspace"}</b>
            <span class="hosp-progress">
              <i style={{ animationDuration: Math.max(ms, 200) + "ms" }} />
            </span>
            <small>Encrypted connection · Auto-lock in 15 minutes</small>
          </div>
        </main>
      </div>
      <footer class="hosp-foot">
        <span>Mercy General Health System · HIPAA</span>
        <span>Authorized access only. Activity is monitored.</span>
        <span>v8.4.2 · build 20261214</span>
      </footer>
    </div>
  );
}
