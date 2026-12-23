import { h } from "preact";
import { useEffect, useRef } from "preact/hooks";

// Instant educational cover shown when the browser loses focus / the tab is
// hidden (teacher walking over, monitoring tab, screen share switch) or when
// the panic hotkey is pressed (Esc twice quickly / F9). Styled as a plain
// Geography Notes lesson page with a real NASA Earth Science lesson playing,
// so the screen looks like focused schoolwork.
const LESSON_SRC =
  "/api/media/hls?u=" +
  encodeURIComponent(
    "https://archive.org/download/NASA_Science_Earth_Clips34_35_36_HD/NASA_Science_Earth_Clips34_35_36_HD_512kb.mp4",
  );

const LESSON_NOTES = [
  ["Earth's Spheres", "Geosphere, hydrosphere, atmosphere and biosphere interact to move energy and matter."],
  ["Plate Tectonics", "Convection in the mantle drives plates apart at ridges and together at subduction zones."],
  ["Earthquakes & Volcanoes", "Most earthquakes and volcanic activity occur along plate boundaries."],
  ["The Water Cycle", "Evaporation, condensation, precipitation and collection move water between spheres."],
];

export default function FocusShield({ onClose }) {
  const videoRef = useRef();
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      try {
        video.muted = true;
        video.play().catch(() => {});
      } catch {}
    }
  }, []);
  return (
    <div class="focus-shield" role="dialog" aria-label="Geography Notes lesson video">
      <header class="focus-shield-head">
        <div class="focus-shield-brand">
          <img src="./geo.svg" alt="" width="30" height="30" />
          <div>
            <strong>Geography Notes</strong>
            <small>Study Guides, Quizzes &amp; Map Skills</small>
          </div>
        </div>
        <nav class="focus-shield-nav">
          <span>Topics</span>
          <span>Lesson videos</span>
          <span>Revision notes</span>
          <span>Quizzes</span>
        </nav>
      </header>
      <main class="focus-shield-main">
        <div class="focus-shield-video-col">
          <p class="focus-shield-crumb">Geography Notes › Earth Science › Lesson 4</p>
          <h1>Earth Systems, Plate Tectonics &amp; Natural Hazards</h1>
          <p class="focus-shield-sub">
            Lesson video · Earth Science · 14 minutes · Revision notes below
          </p>
          <div class="focus-shield-video">
            <video
              ref={videoRef}
              src={LESSON_SRC}
              poster="./geo.svg"
              autoPlay
              muted
              loop
              playsInline
              controls
              preload="auto"
            />
          </div>
          <div class="focus-shield-meta">
            <span>Video lesson</span>
            <span>Key terms</span>
            <span>Practice questions</span>
          </div>
          <p class="focus-shield-note">
            Watch the lesson video, then review the key points and try the practice questions below.
            This lesson covers how Earth's internal and external processes shape the surface of the planet.
          </p>
        </div>
        <aside class="focus-shield-side">
          <h2>Lesson notes</h2>
          {LESSON_NOTES.map(([title, text]) => (
            <article key={title}>
              <b>{title}</b>
              <p>{text}</p>
            </article>
          ))}
          <section class="focus-shield-quiz">
            <b>Quick check</b>
            <p>1. What drives the movement of tectonic plates?</p>
            <p>2. Name three types of plate boundary.</p>
            <p>3. How does the water cycle move water between spheres?</p>
          </section>
        </aside>
      </main>
      <footer class="focus-shield-foot">
        <span>Geography Notes · Free revision resources for students and teachers</span>
        <button type="button" onClick={onClose} title="Resume lesson">
          ...
        </button>
      </footer>
    </div>
  );
}
