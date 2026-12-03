import assert from "node:assert/strict";
import test from "node:test";
import { houseSpecifiersOfText, importsOfFiles } from "../src/package-imports-installed.mjs";
import { houseImportsOfFiles } from "../src/workspace/package-interfaces.mjs";

const source = `import "@red-cup-engineering/a";
export { f } from "@red-cup-engineering/b";
const view = <section view="@red-cup-engineering/c:show">
  @red-cup-engineering/markup:ignore
  {/* import("@red-cup-engineering/comment") */}
  {import("@red-cup-engineering/d/sub")}
  {loaders["resolve"]?.("@red-cup-engineering/e")}
  {require(("@red-cup-engineering/grouped"))}
  {(require)("@red-cup-engineering/grouped-callee")}
  {\`${"literal"}\`}
  {"@red-cup-engineering/f:show"}
</section>;`;
const specifiers = ["a", "b", "c", "d/sub", "e", "f"].map(name => "@red-cup-engineering/" + name);

test("installed JSX reading keeps route and module requests distinct from comments and text", () => {
  assert.deepEqual(houseSpecifiersOfText(source, { fileName: "src/view.jsx" }), specifiers);
});

test("interface and manifest inventory reuse installed JSX extraction", () => {
  const files = [
    { path: "src/view.jsx", text: source },
    { path: "test/view.test.jsx", text: 'const x = <X>{require("@red-cup-engineering/test-support")}</X>;' },
    { path: "nested/child.jsx", text: "const broken = <" },
  ];
  const options = { nestedRoots: ["nested"] };
  const imports = importsOfFiles(files, options);
  assert.deepEqual([...imports.runtime.keys()], specifiers.map(name => name.replace(/\/sub$/u, "")));
  assert.deepEqual([...imports.test], [["@red-cup-engineering/test-support", ["test/view.test.jsx"]]]);
  const interfaces = houseImportsOfFiles("consumer", "workspace", files, options);
  assert.deepEqual(interfaces.map(row => row.specifier), [...specifiers, "@red-cup-engineering/test-support"]);
  assert.deepEqual(interfaces.map(row => row.role), [...specifiers.map(() => "runtime"), "test"]);
});

test("ordinary JS scans imports, loader calls and routes through the compatible source tree", () => {
  const source = `export * from "@red-cup-engineering/exported";
    const load = require("@red-cup-engineering/loaded");
    import(("@red-cup-engineering/grouped"));
    resolveSource(\`@red-cup-engineering/resolved/sub\`);
    const route = "@red-cup-engineering/routed:read";`;
  const expected = ["exported", "loaded", "resolved/sub", "routed"].map(name => "@red-cup-engineering/" + name);
  for (const fileName of ["source.js", "source.mjs", "source.cjs"]) {
    assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
  }
  assert.deepEqual(houseSpecifiersOfText(source), expected);
});
