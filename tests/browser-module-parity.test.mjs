import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const sourceRoot = new URL("../src/", import.meta.url);
const publicRoot = new URL("../public/src/", import.meta.url);
const required = [
  "v2/intelligence/competitor-gap-action.js",
  "v2/intelligence/organic-keyword-actions.js",
  "v2/intelligence/organic-page-actions.js",
  "v2/organic/organic-position-changes.js",
];

test("all published shared browser modules match their reviewed source", async () => {
  const mirrors = (await readdir(publicRoot, { recursive: true }))
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".js")).sort();
  for (const path of required) {
    assert.ok(mirrors.includes(path), `Missing browser asset: public/src/${path}`);
  }
  for (const path of mirrors) {
    const [source, published] = await Promise.all([
      readFile(new URL(path, sourceRoot)),
      readFile(new URL(path, publicRoot)),
    ]);
    assert.ok(source.equals(published), `Browser asset differs from src/${path}: public/src/${path}`);
  }
});
