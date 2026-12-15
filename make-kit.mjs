#!/usr/bin/env node
// Generates a deployable mirror kit (launcher HTML, SVG wrapper, service
// worker, iframe shell) plus the link list you get after uploading it to S3.
//
//   node make-kit.mjs --bucket lunar-kit --region us-east-1 --profile books
//   node make-kit.mjs --mirrors https://a.example/,https://b.example/ --out kit
//   node make-kit.mjs --bucket my-kit --repo owner/repo --ref main
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  CLOAK_PROFILES,
  S3_KEYS,
  buildMirrorKit,
  cdnMirrorVariants,
  kitLinks,
  normalizeMirrorList,
  normalizeMirrorConfig,
  s3UrlVariants,
} from "./mirrors.mjs";

function parseArgs(argv) {
  let out = {};
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    if (!arg.startsWith("--")) continue;
    let [key, inline] = arg.slice(2).split("=", 2),
      value = inline;
    if (value === undefined) {
      let next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        value = next;
        i++;
      } else value = "true";
    }
    out[key] = value;
  }
  return out;
}

function usage() {
  console.log(
    [
      "Usage: node make-kit.mjs [options]",
      "  --mirrors URLS       comma or newline separated app roots (default: mirror.config.json)",
      "  --profile ID         decoy profile: " +
        Object.keys(CLOAK_PROFILES).join(", "),
      "  --out DIR            output directory (default: kit)",
      "  --bucket NAME        S3 bucket name used to print the link list",
      "  --region REGION      S3 region (default: us-east-1)",
      "  --keys LIST          comma-separated object keys (default: " +
        S3_KEYS.join(",") +
        ")",
      "  --repo owner/name    GitHub repo for CDN link variants (optional)",
      "  --ref BRANCH         branch or tag for CDN variants (default: main)",
      "  --no-sw              skip sw.js; loader frames mirrors directly",
    ].join("\n"),
  );
}

async function readConfig() {
  try {
    return normalizeMirrorConfig(
      JSON.parse(await readFile("mirror.config.json", "utf8")),
    );
  } catch {
    return normalizeMirrorConfig({});
  }
}

async function main() {
  let args = parseArgs(process.argv.slice(2));
  if (args.help || args.h === "true") return usage();
  let config = await readConfig(),
    mirrors = normalizeMirrorList(
      args.mirrors
        ? String(args.mirrors).split(/[,\n]/)
        : config.mirrors.length
          ? config.mirrors
          : ["https://lenzebest-max.github.io/lunar/"],
    ),
    profile = args.profile || config.profile || "study",
    outDir = path.resolve(args.out || "kit"),
    withSw = args["no-sw"] !== "true",
    kit = buildMirrorKit({ mirrors, profile, sw: withSw });
  if (!kit.mirrors.length) {
    console.error("No valid mirror URLs. Pass --mirrors https://your-site.example/");
    return 1;
  }
  await mkdir(outDir, { recursive: true });
  for (let [name, content] of Object.entries(kit.files))
    await writeFile(path.join(outDir, name), content);
  console.log(
    `Wrote ${Object.keys(kit.files).length} files to ${outDir} (profile: ${kit.profile})`,
  );
  for (let [name, content] of Object.entries(kit.files))
    console.log(`  ${name.padEnd(12)} ${String(content.length).padStart(6)} bytes`);
  console.log(`Mirrors: ${kit.mirrors.join(", ")}`);

  let bucket = String(args.bucket || "").trim().toLowerCase(),
    region = String(args.region || config.buckets[0]?.region || "us-east-1").toLowerCase(),
    keys = String(args.keys || S3_KEYS.join(","))
      .split(",")
      .map((key) => key.trim())
      .filter(Boolean),
    links = bucket ? kitLinks({ bucket, region, keys }) : [];
  if (bucket && !links.length) {
    console.error(`Bucket name "${bucket}" is not a valid S3 bucket name.`);
    return 1;
  }
  if (links.length) {
    let lines = links.map((link) => link.url);
    await writeFile(path.join(outDir, "links.txt"), lines.join("\n") + "\n");
    console.log(`\n${links.length} S3 links written to ${path.join(outDir, "links.txt")}:`);
    for (let line of lines) console.log(line);
    console.log("\nAdd this to mirror.config.json to list them on /proxies/:");
    console.log(
      JSON.stringify({ bucket, region, keys }, null, 2)
        .split("\n")
        .map((line, index, all) => (index === 0 || index === all.length - 1 ? line : "  " + line))
        .join("\n"),
    );
  } else {
    console.log(
      "\nPass --bucket NAME to print the S3 endpoint link list for the uploaded kit.",
    );
  }
  let repo = args.repo || "";
  if (repo) {
    let ref = args.ref || "main",
      cdn = [];
    for (let key of keys)
      for (let variant of cdnMirrorVariants({ repo, ref, file: key }))
        cdn.push(`${variant.label.padEnd(20)} ${variant.url}`);
    if (cdn.length) {
      await writeFile(path.join(outDir, "cdn-links.txt"), cdn.join("\n") + "\n");
      console.log(`\n${cdn.length} CDN links written to ${path.join(outDir, "cdn-links.txt")}:`);
      console.log(cdn.join("\n"));
    }
  }
  console.log("\nUpload (S3 example):");
  for (let file of ["index.html", "math.html"]) {
    if (kit.files[file])
      console.log(
        `  aws s3 cp ${file} s3://${bucket || "BUCKET"}/${file} --content-type text/html --acl public-read`,
      );
  }
  for (let file of ["index.svg", "logo.svg"]) {
    if (kit.files[file])
      console.log(
        `  aws s3 cp ${file} s3://${bucket || "BUCKET"}/${file} --content-type image/svg+xml --acl public-read`,
      );
  }
  if (kit.files["sw.js"])
    console.log(
      `  aws s3 cp sw.js s3://${bucket || "BUCKET"}/sw.js --content-type application/javascript --acl public-read`,
    );
  return 0;
}

process.exitCode = await main();
