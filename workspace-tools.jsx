import { h } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import config from "./mirror.config.json";

export function Mirror() {
  const video = useRef();
  const [state, setState] = useState("idle");
  const available = !!navigator.mediaDevices?.getDisplayMedia;
  const capture = useRef(null);
  function stop() {
    capture.current?.getTracks().forEach((track) => track.stop());
    capture.current = null;
    if (video.current) video.current.srcObject = null;
  }
  useLayoutEffect(() => stop, []);
  function finish() {
    stop();
    setState("idle");
  }
  async function start() {
    setState("waiting");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (!video.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      capture.current = stream;
      video.current.srcObject = stream;
      stream.getVideoTracks()[0].onended = finish;
      setState("live");
    } catch {
      setState("cancelled");
    }
  }
  return (
    <div>
      <p>
        Preview a tab, window or screen on this device. Choose another window to
        avoid a repeating image. Lunar doesn’t record or upload your screen.
      </p>
      {!available ? (
        <p>
          Screen sharing needs a supported browser on HTTPS or localhost. On a
          Chromebook, check whether screen capture is allowed.
        </p>
      ) : state === "live" ? (
        <div class="row wrap">
          <button class="primary" onClick={finish}>
            Stop sharing
          </button>
          <button
            onClick={() => video.current.requestFullscreen().catch(() => {})}
          >
            Fullscreen preview
          </button>
        </div>
      ) : (
        <button class="primary" disabled={state === "waiting"} onClick={start}>
          Choose screen
        </button>
      )}
      {state === "cancelled" && (
        <p role="status">
          Sharing didn’t start. Check browser permissions or try again.
        </p>
      )}
      <video
        hidden={state !== "live"}
        style="width:100%;background:black;border-radius:14px;margin-top:16px"
        muted
        autoPlay
        playsInline
        ref={video}
      />
    </div>
  );
}

export function Links() {
  const [notice, report] = useState("");
  const links = [
    ...new Set([
      new URL("./", location.href).href,
      config.site,
      ...config.mirrors,
    ]),
  ];
  return (
    <div>
      <p>
        Save a Study Notes address for later. These links leave out the current activity
        and search.
      </p>
      {links.map((url, i) => (
        <div class="link-line" key={url}>
          <div>
            <small>{i === 0 ? "Current site" : "Published address"}</small>
            <br />
            <a href={url}>{url}</a>
          </div>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                report("Copied " + url);
              } catch {
                report("Select the address to copy it manually.");
              }
            }}
          >
            Copy
          </button>
        </div>
      ))}
      <p role="status">{notice}</p>
    </div>
  );
}

export function Requests({ repo }) {
  const [title, setTitle] = useState(""),
    [details, setDetails] = useState("");
  const query = new URLSearchParams({
    title: "Feature request — " + title.trim(),
    body: details.trim(),
  });
  return (
    <div class="idea-form">
      <p>
        Describe what you'd like to do in Study Notes. Review your draft on GitHub
        before posting it publicly. Leave out personal information.
      </p>
      <label>
        Feature name
        <input
          maxLength={90}
          value={title}
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
      </label>
      <label>
        How would you use it?
        <textarea
          rows={5}
          maxLength={600}
          value={details}
          onInput={(e) => setDetails(e.currentTarget.value)}
        />
      </label>
      <div class="row wrap">
        {title.trim() && details.trim() && (
          <a
            href={repo + "/issues/new?" + query}
            target="_blank"
            rel="noopener noreferrer"
          >
            Review on GitHub ↗
          </a>
        )}
        <a href={repo + "/issues"} target="_blank" rel="noopener noreferrer">
          Browse public issues ↗
        </a>
      </div>
    </div>
  );
}
