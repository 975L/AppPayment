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

import packageJson from "../package.json" with { type: "json" };

// Guards README.md and skills/*/SKILL.md, prose an agent trusts: a module, an export or a file renamed would otherwise leave them confidently wrong
const root = new URL("../", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), "utf8");
const skills = readdirSync(new URL("skills/", root));
const documents = ["README.md", ...skills.map((name) => `skills/${name}/SKILL.md`)];

// The functions quoted that belong to another package, or to an example
const FOREIGN: string[] = ["installStubs"];

// The source behind a path of this package, null when there is none
function sourceOf(path: string): string | null {
  const file = path.replace(`${packageJson.name}/`, "");
  const base = "testing" === file ? "testing/index" : file.startsWith("testing/") ? file : `src/${file}`;

  return [`${base}.ts`, `${base}.tsx`].find((candidate) => existsSync(new URL(candidate, root))) ?? null;
}

// Every source of the package, as one text
const sources = ["src/", "testing/", "testing/stubs/"]
  .flatMap((folder) =>
    readdirSync(new URL(folder, root))
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => read(folder + file)),
  )
  .join("\n");

// The anchor Github gives a heading
const anchorOf = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s/g, "-");

test("names each skill as its folder, and says when to use it", () => {
  assert.notEqual(skills.length, 0);
  for (const name of skills) {
    assert.match(read(`skills/${name}/SKILL.md`), new RegExp(`^---\\nname: ${name}\\ndescription: "Use this skill when `));
    assert.ok(read("README.md").includes(`(skills/${name}/SKILL.md)`), name);
  }
  assert.ok(packageJson.files.includes("skills"));
});

test("quotes modules that exist, and what they export", () => {
  for (const document of documents) {
    const text = read(document);
    for (const [path] of text.matchAll(new RegExp(`${packageJson.name}/(?!skills/)[\\w/-]*[\\w-]`, "g"))) {
      assert.ok(null !== sourceOf(path), `${document}: ${path}`);
    }
    for (const [, names, path] of text.matchAll(new RegExp(`import \\{([^}]+)\\} from "(${packageJson.name}/[^"]+)"`, "g"))) {
      const source = read(sourceOf(path) ?? "");
      for (const name of names.split(",").map((one) => one.trim().split(" as ")[0])) {
        assert.match(source, new RegExp(`export (async )?(const|function|type) ${name}\\b`), `${document}: ${name}`);
      }
    }
  }
});

test("quotes functions and files that exist", () => {
  for (const document of documents) {
    const text = read(document);
    for (const [, name] of text.matchAll(/`(?:\w+\.)*(\w+)(?:<[^>]*>)?\([^`]*\)`/g)) {
      assert.ok(FOREIGN.includes(name) || new RegExp(`\\b${name}\\b`).test(sources), `${document}: ${name}()`);
    }
    for (const [, path] of text.matchAll(/`((?:src|testing)\/[\w./-]+)`/g)) {
      assert.ok(existsSync(new URL(path, root)) || null !== sourceOf(path), `${document}: ${path}`);
    }
  }
});

test("presents every module in the README, whose contents lead somewhere", () => {
  const text = read("README.md");
  for (const file of readdirSync(new URL("src/", root))) {
    assert.ok(text.includes(`| \`${packageJson.name}/${file.replace(/\.tsx?$/, "")}\` |`), file);
  }
  const anchors = [...text.matchAll(/^#{2,3} (.+)$/gm)].map((match) => anchorOf(match[1]));
  for (const [, anchor] of text.matchAll(/\]\(#([^)]+)\)/g)) {
    assert.ok(anchors.includes(anchor), anchor);
  }
});
