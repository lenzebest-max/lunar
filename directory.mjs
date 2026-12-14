import fs from "node:fs";
const get = async (url) => {
  let r = await fetch(url, { signal: AbortSignal.timeout(18000) });
  if (!r.ok) throw Error(String(r.status));
  return r.text();
};
const approved = new Set(
  [
    ...(await get("https://poki.com/en/sitemaps/games.xml")).matchAll(
      /<loc>https:\/\/poki.com\/en\/g\/([a-z0-9-]+)<\/loc>/g,
    ),
  ].map((m) => m[1]),
);
let directory = new Map(),
  known = new Set(),
  errors = [];
let special = [
  [
    "basket-random",
    "Basket Random",
    "Sports",
    "RHM Interactive",
    "Jump with W or ↑. Play solo or with a friend.",
  ],
  ["soccer-random", "Soccer Random", "Sports", "RHM Interactive"],
  ["volley-random", "Volley Random", "Sports", "RHM Interactive"],
  ["boxing-random", "Boxing Random", "Sports", "RHM Interactive"],
];
for (let [id, name, genre, author, desc] of special) {
  let url = "https://www.twoplayergames.org/game/" + id;
  let s = await get(url);
  if (!s.toLowerCase().includes("<title>" + name.toLowerCase()))
    throw Error(id);
  directory.set(id, {
    id: "web-" + id,
    url,
    name,
    author,
    genre,
    desc,
    tags: ["Two-player", "Sports"],
  });
  known.add(name.toLowerCase());
}
const groups =
  "basketball soccer racing platform two-player multiplayer sports arcade driving simulation retro scary strategy puzzle parkour running adventure action skill escape fighting io stickman obby brain tycoon clicker idle animals dress-up beauty food cozy music cooking educational mobile number board survival tower-defense space ball bike merge classic cards 3d popular new".split(
    " ",
  );
for (let group of groups) {
  await new Promise((r) => setTimeout(r, 850));
  try {
    let s = await get("https://poki.com/en/" + group);
    let page = s.replaceAll('\\"', '"').replaceAll("\\u002F", "/");
    let n = 0;
    for (let [, author, name, id] of page.matchAll(
      /"developer":"([^"]{1,120})","mobile":(?:true|false),"title":"([^"]{1,120})","type":"game",[^{}]{1,500}?"slug":"([a-z0-9-]+)"/g,
    )) {
      if (!approved.has(id) || !s.includes('href="/en/g/' + id + '"')) continue;
      name = name.replace(/\\u([a-f0-9]{4})/gi, (_, v) =>
        String.fromCharCode(parseInt(v, 16)),
      );
      let tag =
        { platform: "Platformer", scary: "Horror", io: ".io", "3d": "3D" }[
          group
        ] || group[0].toUpperCase() + group.slice(1);
      let prev = directory.get(id);
      if (prev) {
        if (!prev.tags.includes(tag)) prev.tags.push(tag);
        continue;
      }
      if (known.has(name.toLowerCase())) continue;
      known.add(name.toLowerCase());
      directory.set(id, {
        id: "web-" + id,
        name,
        url: "https://poki.com/en/g/" + id,
        author,
        genre: tag,
        tags: [tag],
      });
      n++;
    }
    console.log(group, n, directory.size);
  } catch (e) {
    errors.push([group, e.message]);
    if (e.message === "429") break;
  }
}
console.log(errors);
let order =
  "basket-random drive-mad subway-surfers retro-bowl monkey-mart moto-x3m stickman-hook temple-run-2 level-devil soccer-random crossy-road doodle-jump basketball-stars tunnel-rush smash-karts".split(
    " ",
  );
if (!directory.has("drive-mad") || directory.size < 1000)
  throw Error("Incomplete directory");
Object.assign(directory.get("drive-mad"), {
  author: "Martin Magni · Fancade",
  genre: "Driving",
  desc: "Balance the truck over obstacles using ← and → or the on-screen pedals.",
});
let top = order.map((id) => directory.get(id)).filter(Boolean);
let rest = [...directory.values()]
  .filter((x) => !top.includes(x))
  .sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync("public/directory.json", JSON.stringify([...top, ...rest]));
