import { h } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

/* Realistic geography revision site shown at startup (and on the panic key)
   instead of Lunar. Looks like a normal study site to anyone glancing at the
   screen. Typing 0 in the search bar dismisses it and loads the real app. */

const topics = [
  {
    title: "Continents & Oceans",
    icon: "🌍",
    tags: "world continents oceans latitude longitude hemispheres",
    blurb:
      "Locate the seven continents and five oceans, and learn the key lines of latitude and longitude.",
    meta: "14 guides · 6 quizzes",
  },
  {
    title: "Capital Cities",
    icon: "🏛️",
    tags: "capitals countries europe asia africa americas oceania",
    blurb:
      "Test yourself on capital cities across Europe, Asia, Africa, the Americas and Oceania.",
    meta: "42 country guides · 8 quizzes",
  },
  {
    title: "Rivers & Lakes",
    icon: "🏞️",
    tags: "rivers lakes drainage basin nile amazon thames great lakes",
    blurb:
      "Longest rivers, major lakes and drainage basins, from the Nile and Amazon to the Great Lakes.",
    meta: "11 guides · 5 quizzes",
  },
  {
    title: "Climate Zones",
    icon: "🌦️",
    tags: "climate weather tropical arid temperate polar mediterranean graphs",
    blurb:
      "Tropical, arid, temperate, polar and Mediterranean climates, with climate graphs and examples.",
    meta: "9 guides · 4 quizzes",
  },
  {
    title: "Tectonic Hazards",
    icon: "🌋",
    tags: "tectonics plate boundaries volcanoes earthquakes haiti tohoku case studies",
    blurb:
      "Plate boundaries, volcanoes and earthquakes, with case studies of the Haiti and Tohoku events.",
    meta: "12 guides · 6 quizzes",
  },
  {
    title: "Map Skills",
    icon: "🧭",
    tags: "maps grid references scale contours symbols compass directions skills",
    blurb:
      "Grid references, scale, contours, map symbols and compass directions for map exams.",
    meta: "8 guides · 7 quizzes",
  },
  {
    title: "Coasts & Landforms",
    icon: "🌊",
    tags: "coasts waves erosion deposition spits caves arches stacks uk",
    blurb:
      "Waves, erosion, deposition, spits, caves, arches and stacks with UK case studies.",
    meta: "10 guides · 4 quizzes",
  },
  {
    title: "Population & Migration",
    icon: "👥",
    tags: "population pyramids demographic transition migration push pull urbanisation",
    blurb:
      "Population pyramids, the demographic transition model and push-pull migration factors.",
    meta: "9 guides · 3 quizzes",
  },
  {
    title: "Ecosystems",
    icon: "🌴",
    tags: "ecosystems rainforests deserts tundra soil vegetation adaptations biomes",
    blurb:
      "Rainforests, deserts and tundra: climate, soil, vegetation and animal adaptations.",
    meta: "10 guides · 5 quizzes",
  },
  {
    title: "Economic Geography",
    icon: "📈",
    tags: "economy development indicators globalisation tourism uk economy industry",
    blurb:
      "Development indicators, globalisation, tourism and the changing UK economy.",
    meta: "8 guides · 3 quizzes",
  },
  {
    title: "Urban Issues",
    icon: "🏙️",
    tags: "urban cities megacities sustainable traffic management challenges",
    blurb:
      "Urbanisation, megacities, sustainable cities and traffic management strategies.",
    meta: "9 guides · 4 quizzes",
  },
  {
    title: "Fieldwork & Skills",
    icon: "📋",
    tags: "fieldwork sampling data presentation gis evaluation skills",
    blurb:
      "Sampling methods, data presentation, GIS and evaluating geographical fieldwork.",
    meta: "7 guides · 2 quizzes",
  },
];

const chips = [
  "Continents",
  "Capitals",
  "Rivers",
  "Climate",
  "Tectonics",
  "Map skills",
];

export default function Hospital({ onDone }) {
  let [closing, setClosing] = useState(false),
    [query, setQuery] = useState(""),
    [submitted, setSubmitted] = useState(""),
    doneRef = useRef(onDone),
    finishRef = useRef(null),
    inputRef = useRef();
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useLayoutEffect(() => {
    let previousTitle = document.title,
      icon = document.querySelector('link[rel="icon"]'),
      previousIcon = icon?.getAttribute("href") || "";
    document.title = "Geography Notes | Study Guides, Quizzes & Map Skills";
    if (icon) icon.setAttribute("href", "./geo.svg");
    if (inputRef.current) inputRef.current.focus();
    return () => {
      clearTimeout(finishRef.current);
      document.title = previousTitle;
      if (icon) icon.setAttribute("href", previousIcon);
    };
  }, []);

  function unlock() {
    if (finishRef.current !== null) return;
    setClosing(true);
    finishRef.current = setTimeout(() => {
      finishRef.current = null;
      doneRef.current?.();
    }, 180);
  }

  function onInput(event) {
    let value = event.currentTarget.value;
    setQuery(value);
    if (value.trim() === "0") unlock();
  }

  function onSubmit(event) {
    event.preventDefault();
    if (query.trim() === "0") return unlock();
    setSubmitted(query.trim());
  }

  function chip(text) {
    setQuery(text);
    setSubmitted(text);
  }

  function showAll() {
    setQuery("");
    setSubmitted("");
  }

  let term = submitted.toLowerCase(),
    results = term
      ? topics.filter((topic) =>
          [topic.title, topic.tags, topic.blurb]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
      : topics;

  return (
    <div
      class={"hospital geo" + (closing ? " closing" : "")}
      role="dialog"
      aria-modal="true"
      aria-label="Geography Notes"
    >
      <header class="geo-top">
        <div class="geo-brand">
          <span class="geo-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9.5" />
              <path d="M2.5 12h19M12 2.5c2.8 2.7 4.2 6 4.2 9.5s-1.4 6.8-4.2 9.5c-2.8-2.7-4.2-6-4.2-9.5S9.2 5.2 12 2.5z" />
            </svg>
          </span>
          <div>
            <b>Geography Notes</b>
            <small>Revision guides, quizzes &amp; map skills</small>
          </div>
        </div>
        <div class="geo-nav" role="navigation" aria-label="Sections">
          <button type="button" class="on" onClick={showAll}>
            Topics
          </button>
          <button type="button" onClick={() => chip("quiz")}>
            Quizzes
          </button>
          <button type="button" onClick={() => chip("map")}>
            Maps
          </button>
          <button type="button" onClick={() => chip("case")}>
            Case studies
          </button>
          <button type="button" onClick={() => chip("climate")}>
            Exam tips
          </button>
        </div>
        <button type="button" class="geo-signin" onClick={() => chip("")}>
          Sign in
        </button>
      </header>

      <main class="geo-main">
        <section class="geo-hero">
          <span class="geo-kicker">Free geography revision · KS3, GCSE &amp; A-Level</span>
          <h1>Geography notes, quizzes and map skills in one place.</h1>
          <p>
            Clear study guides, printable revision notes and quick quizzes
            covering physical and human geography. Built by teachers, free for
            students.
          </p>
          <form class="geo-search" role="search" onSubmit={onSubmit}>
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.6-3.6" />
            </svg>
            <input
              ref={inputRef}
              type="text"
              aria-label="Search geography topics"
              placeholder="Search topics, capitals, rivers, case studies..."
              value={query}
              onInput={onInput}
              autocomplete="off"
              spellcheck={false}
            />
            <button type="submit">Search</button>
          </form>
          <div class="geo-chips">
            <span>Popular:</span>
            {chips.map((text) => (
              <button type="button" onClick={() => chip(text)}>
                {text}
              </button>
            ))}
          </div>
        </section>

        <section class="geo-stats" aria-label="Site statistics">
          <div>
            <b>140+</b>
            <small>Study guides</small>
          </div>
          <div>
            <b>56</b>
            <small>Topic quizzes</small>
          </div>
          <div>
            <b>9</b>
            <small>Case study packs</small>
          </div>
          <div>
            <b>Updated</b>
            <small>New notes weekly</small>
          </div>
        </section>

        <section class="geo-section">
          <div class="geo-sec-head">
            <h2>
              {term ? "Search results for \u201C" + submitted + "\u201D" : "Popular study topics"}
            </h2>
            <span>
              {results.length} of {topics.length} topics
            </span>
          </div>
          {results.length ? (
            <div class="geo-grid">
              {results.map((topic) => (
                <article class="geo-card">
                  <div class="geo-cover" aria-hidden="true">
                    <span>{topic.icon}</span>
                  </div>
                  <div class="geo-card-body">
                    <h3>{topic.title}</h3>
                    <p>{topic.blurb}</p>
                    <div class="geo-card-foot">
                      <small>{topic.meta}</small>
                      <span class="geo-open">Open notes →</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div class="geo-empty">
              <b>No notes matched “{submitted}”.</b>
              <p>
                Try a broader term such as “rivers”, “capitals” or “climate”, or
                browse every topic.
              </p>
              <button type="button" onClick={showAll}>
                Show all topics
              </button>
            </div>
          )}
        </section>

        <section class="geo-extra">
          <div class="geo-panel geo-quiz">
            <small>Weekly quiz</small>
            <h3>Can you name all seven continents?</h3>
            <p>
              Ten quick questions on continents, oceans and lines of latitude.
              Instant answers with explanations.
            </p>
            <div class="geo-quiz-actions">
              <button type="button" onClick={() => chip("Continents")}>
                Start quiz
              </button>
              <span>10 questions · 5 min</span>
            </div>
          </div>
          <div class="geo-panel">
            <small>Revision tip</small>
            <h3>Use the “look, cover, write, check” method</h3>
            <p>
              Read a section of your notes, cover it, write down everything you
              remember, then check what you missed. Best for case-study facts
              and definitions.
            </p>
          </div>
        </section>
      </main>

      <footer class="geo-foot">
        <span>© 2026 Geography Notes · Free revision resources for students and teachers</span>
        <span>Privacy · Terms · Accessibility · Contact</span>
      </footer>
    </div>
  );
}
