/*
 * (c) 2026: 975L <contact@975l.com>
 * (c) 2026: Laurent Marquet <laurent.marquet@laposte.net>
 *
 * This source file is subject to the MIT license that is bundled
 * with this source code in the file LICENSE.
 */

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import packageJson from "../package.json" with { type: "json" };
import { stubs } from "../testing/index.ts";

// React Native's stub comes with AppCore, whose installStubs() the apps call
const fromAppCore = ["react-native"];

// Every module the package leans on has its stub, or an app's tests would load the native one
test("ships a stub for each peer dependency", () => {
  const files = readdirSync(new URL("../testing/stubs", import.meta.url)).map((file) => file.replace(".ts", ""));

  assert.deepEqual([...files, ...fromAppCore].sort(), Object.keys(packageJson.peerDependencies).sort());
  assert.deepEqual(Object.keys(stubs).sort(), files.sort());
  Object.values(stubs).forEach((url) => assert.ok(existsSync(fileURLToPath(url)), url));
});

// A module imported without being declared would be missing in an app that does not have it by chance
test("declares every module it imports", () => {
  const folder = new URL("../src/", import.meta.url);
  const sources = readdirSync(folder).map((file) => readFileSync(new URL(file, folder), "utf8"));
  const imported = sources.flatMap((source) => [...source.matchAll(/(?:from |import\()"([^."][^"]*)"/g)].map((match) => match[1]));

  assert.deepEqual(
    [...new Set(imported)].filter((name) => !(name in packageJson.peerDependencies)),
    [],
  );
});

// What an app imports is what the build writes: the paths of the package lead to a source
test("exports paths that exist", () => {
  const root = new URL("../", import.meta.url);
  for (const target of Object.values(packageJson.exports).filter((path) => path.startsWith("./dist/"))) {
    const source = target.replace("./dist/", "").replace(/\*?\.js$/, target.includes("*") ? "" : ".ts");
    assert.ok(existsSync(new URL(source, root)), target);
  }
});
