import { h, Fragment } from "preact";
import { useState } from "preact/hooks";
import { lazy } from "preact/compat";
import { I } from "./main";
const Tool = lazy(() => import("./apps"));
function TextLab({ app }) {
  const [text, setText] = useState("");
  let result;
  if (app === "Word count")
    result =
      (text.trim().match(/\S+/g) || []).length +
      " words / " +
      Array.from(text).length +
      " characters";
  else if (text.trim()) {
    try {
      result = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      result = "Invalid JSON. Check quotes, brackets and commas.";
    }
  }
  return (
    <>
      <textarea
        aria-label={app}
        placeholder="Paste or type text"
        value={text}
        onInput={(e) => setText(e.target.value)}
      />
      <pre role="status">{result}</pre>
    </>
  );
}
const tools = [
  "Music",
  "Notes",
  "Calculator",
  "Calendar",
  "Stopwatch",
  "Timer",
  "Pomodoro",
  "Drawing",
  "Weather",
  "Converter",
  "Dictionary",
  "Translation",
  "QR code",
  "Text editor",
  "File viewer",
  "AI assistant",
  "Markdown",
  "Ambient",
  "Cinema",
  "Word count",
  "JSON formatter",
];
export default function Apps(props) {
  let { app, A } = props;
  const [term, find] = useState("");
  const matches = tools.filter((t) =>
    t.toLowerCase().includes(term.trim().toLowerCase()),
  );
  return app ? (
    <>
      <div class="row">
        <button onClick={() => A("")}>All apps</button>
        <b>{app}</b>
      </div>
      {["Word count", "JSON formatter"].includes(app) ? (
        <TextLab key={app} app={app} />
      ) : (
        <Tool key={app} {...props} />
      )}
    </>
  ) : (
    <>
      {" "}
      <input
        aria-label="Find app"
        placeholder="Find a tool"
        value={term}
        onInput={(e) => find(e.target.value)}
      />{" "}
      {!matches.length && (
        <p>
          No matching tools.{" "}
          <button onClick={() => find("")}>Show all apps</button>
        </p>
      )}
      <div class="grid utilities">
        {matches.map((t) => (
          <button onClick={() => A(t)}>
            <I
              n={
                t === "Timer"
                  ? "Clock"
                  : t === "Cinema"
                    ? "Netflix"
                    : t === "Weather"
                      ? "Cloud"
                      : t
              }
            />
            {t}
          </button>
        ))}
      </div>
    </>
  );
}
