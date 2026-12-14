import fs from "node:fs";
const path = "public/directory.json",
  games = JSON.parse(fs.readFileSync(path));
const categories = {
  "Subway Surfers": "Running Arcade",
  "Retro Bowl": "Sports Retro",
  "Monkey Mart": "Simulation Tycoon",
  "Stickman Hook": "Platformer Stickman",
  "Level Devil": "Platformer Skill",
  "Blocky Blast Puzzle": "Puzzle",
  "Chess Pro": "Board Strategy",
  "Drift Boss": "Driving Racing",
  "Master Chess": "Board Strategy",
  "MineFun.io": "Multiplayer .io",
  "Real Bus Driving": "Driving Simulation",
  Tag: "Two-player Multiplayer",
};
for (let g of games) {
  if (categories[g.name] || g.tags.length > 20) {
    g.tags = (categories[g.name] || "Arcade").split(" ");
    g.genre = g.tags[0];
  }
  if (
    !g.name ||
    !g.author ||
    !/^https:\/\/(poki\.com\/en\/g|www\.twoplayergames\.org\/game)\/[a-z0-9-]+$/.test(
      g.url,
    )
  )
    throw Error(g.id);
}
if (new Set(games.map((x) => x.url)).size !== games.length)
  throw Error("duplicate URL");
fs.writeFileSync(path, JSON.stringify(games));
console.log(games.length + " external destinations");
