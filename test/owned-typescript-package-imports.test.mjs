import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import * as javascriptParser from "@red-cup-engineering/javascript-parser-service";
import ts from "typescript";
import { createPackageImportReader, houseSpecifiersOfText, importsOfFiles } from "../src/package-imports-installed.mjs";
import { readJavaScriptHouseSpecifiers } from "../src/package-imports-javascript.mjs";
import { houseImportsOfFiles } from "../src/workspace/package-interfaces.mjs";

const prefix = "@red-cup-engineering/";
const fallback = createPackageImportReader(ts);
const hasOwnedTypeScript = typeof javascriptParser.parseTypeScript === "function";
const hasOwnedTypedReferenceReading = javascriptParser.javascriptParserFeatures?.typedReferenceReading === true;
const typed = `import type { Input } from "${prefix}input";
  import { type State as Shape, value } from "${prefix}state";
  import Component = require("${prefix}legacy");
  export type * from "${prefix}api";
  export { type Token } from "${prefix}token";
  type Request = import("${prefix}request/sub").Request;
  interface Form {
    submit: () => Promise<import("${prefix}result").Result>;
    readonly [name: string]: import("${prefix}json", { with: { type: "json" } }).Data;
  }
  const valueRoute: "${prefix}route:read" = "${prefix}route:read";
  function dispatch<T extends Input>(value: T): typeof import("${prefix}output").result {
    const api = provider["resolve"]?.<T>(\`${prefix}plugin/sub\`);
    require(("${prefix}grouped"));
    (require)("${prefix}grouped-callee");
    require("${prefix}asserted" as const);
    // import("${prefix}comment")
    return import("${prefix}dynamic") as unknown;
  }`;
const tsx = `export const make = <T,>(data: T): JSX.Element =>
  <Grid<import("${prefix}row").Row<T>> label="${prefix}label:read">
    ${prefix}markup:ignore
    {import("${prefix}view")}
    {loader.resolve?.<T>("${prefix}lazy")}
  </Grid>;`;

test("owned TS and TSX reference extraction agree with the pinned compatibility reader", () => {
  const typedExpected = [
    "api", "dynamic", "input", "json", "legacy", "output", "plugin/sub",
    "request/sub", "result", "route", "state", "token",
  ].map(name => prefix + name);
  const jsxExpected = ["label", "lazy", "row", "view"].map(name => prefix + name);
  for (const [fileName, source, expected] of [
    ["src/module.ts", typed, typedExpected],
    ["src/module.mts", typed, typedExpected],
    ["src/module.cts", typed, typedExpected],
    ["src/view.tsx", tsx, jsxExpected],
  ]) {
    assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
    assert.deepEqual(readJavaScriptHouseSpecifiers(source, fileName), hasOwnedTypeScript ? expected : null);
    assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
  }
});

test("installed readers admit supported typed source without loading TypeScript", {
  skip: hasOwnedTypeScript ? false : "installed parser artifact predates the TypeScript grammar",
}, () => {
  const entry = new URL("../src/package-imports-installed.mjs", import.meta.url).href;
  const script = `
    import { registerHooks } from "node:module";
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === "typescript") throw new Error("unexpected compatibility parser load");
        return nextResolve(specifier, context);
      },
    });
    const { houseSpecifiersOfText } = await import(${JSON.stringify(entry)});
    for (const [fileName, source] of ${JSON.stringify([["source.ts", typed], ["source.tsx", tsx]])}) {
      console.log(houseSpecifiersOfText(source, { fileName }).length);
    }`;
  const result = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(result.trim(), "12\n4");
});

test("typed interface and manifest inventories retain ownership and parse diagnostics", () => {
  const files = [
    { path: "src/view.tsx", text: tsx },
    { path: "test/fixture.cts", text: `@decorate class Fallback { static route = "${prefix}fallback:read"; }` },
    { path: "src/types.d.ts", text: `type Omitted = import("${prefix}declaration");` },
    { path: "nested/broken.mts", text: "const broken :" },
  ];
  const options = { nestedRoots: ["nested"] };
  const { path: fileName, text } = files[1];
  if (hasOwnedTypedReferenceReading) assert.deepEqual(readJavaScriptHouseSpecifiers(text, fileName), [prefix + "fallback"]);
  else if (hasOwnedTypeScript) assert.throws(() => readJavaScriptHouseSpecifiers(text, fileName), SyntaxError);
  else assert.equal(readJavaScriptHouseSpecifiers(text, fileName), null);
  assert.deepEqual(houseSpecifiersOfText(text, { fileName }), [prefix + "fallback"]);
  for (const text of [
    "type T = import().Shape;",
    "const broken: = true;",
    'import Wrong { Name } from "source";',
    "@decorate class Fallback { static route = }",
  ]) {
    assert.throws(() => houseSpecifiersOfText(text, { fileName }),
      error => error instanceof SyntaxError && error.message.startsWith(fileName + ":"));
  }
  const imports = importsOfFiles(files, options);
  assert.deepEqual([...imports.runtime.keys()], ["label", "lazy", "row", "view"].map(name => prefix + name));
  assert.deepEqual([...imports.test], [[prefix + "fallback", [fileName]]]);
  const interfaces = houseImportsOfFiles("consumer", "workspace", files, options);
  assert.deepEqual(interfaces.map(row => row.specifier), ["label", "lazy", "row", "view", "fallback"].map(name => prefix + name));
});

test("installed manifest and interface commands read typed files and report lexical diagnostics without TypeScript", {
  skip: !hasOwnedTypedReferenceReading && "installed parser artifact predates owned typed reference reading",
}, t => {
  const repository = mkdtempSync(join(tmpdir(), "jsnode-typed-inventory-"));
  t.after(() => rmSync(repository, { force: true, recursive: true }));
  const fileName = "source.ts";
  const supplier = prefix + "supplier";
  mkdirSync(join(repository, "provider"));
  writeFileSync(join(repository, "package.json"), JSON.stringify({ name: prefix + "consumer", dependencies: { [supplier]: "1.0.0" } }));
  writeFileSync(join(repository, "provider", "package.json"), JSON.stringify({ name: supplier, exports: { "./read": "./read.js" } }));
  writeFileSync(join(repository, "provider", "read.js"), "export const read = 1;");
  writeFileSync(join(repository, fileName), `
    @configure(require("${supplier}/read"))
    class Use { [key: string]: import("${supplier}/read").Value; }
    await using resource = require("${supplier}/read");
    interface Dynamic extends require("${supplier}/read") {}
    const Local = @configure(require("${supplier}/read")) class {};
    declare using ambient: import("${supplier}/read").Value;
  `);
  execFileSync("git", ["init", "-q", repository]);
  execFileSync("git", ["-C", repository, "add", "."]);

  const prohibitTypeScript = `
    import { registerHooks } from "node:module";
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === "typescript") throw new Error("unexpected TypeScript load");
        return nextResolve(specifier, context);
      },
    });
  `;
  const run = name => spawnSync(process.execPath, [
    "--import", "data:text/javascript," + encodeURIComponent(prohibitTypeScript),
    fileURLToPath(new URL("../scripts/" + name, import.meta.url)), "--check", repository,
  ], { encoding: "utf8" });

  const commands = ["sync-package-manifest.mjs", "check-package-interfaces.mjs"];
  const [manifest, interfaces] = commands.map(run);
  for (const result of [manifest, interfaces]) assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.deepEqual(JSON.parse(manifest.stdout).packages, []);
  assert.equal(JSON.parse(interfaces.stdout).imports, 1);

  for (const [text, message] of [
    [String.raw`const value = "\141";`, "source.ts:1:16: Octal escape sequences are not allowed."],
    ['const value = "🛰', "source.ts:1:18: Unterminated string literal."],
    ["const value = 1__2;", "source.ts:1:17: Multiple consecutive numeric separators are not permitted."],
    [String.raw`const value = "\x0";`, "source.ts:1:19: Hexadecimal digit expected."],
    ["const value = /* 🛰\n", "source.ts:2:1: '*/' expected."],
  ]) {
    writeFileSync(join(repository, fileName), text);
    for (const name of commands) {
      const result = run(name);
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes("SyntaxError: " + message), result.stderr);
    }
  }

  const legacy = String.raw`const value = "\141";`;
  assert.throws(() => houseSpecifiersOfText(legacy, { fileName }), error => {
    assert.throws(() => fallback.houseSpecifiersOfText(legacy, { fileName }), { message: error.message });
    return true;
  });
});

test("compound interface and class heritage retain reference evidence", () => {
  const fileName = "src/complex-heritage.ts";
  const source = `
    interface Extended extends Plain.Base, require("${prefix}dynamic-base"),
      mixin<import("${prefix}argument").T>(require("${prefix}factory")).Value<import("${prefix}result").T>, {}
    interface ObjectBase extends { value: require("${prefix}value") } {}
    interface Empty extends {}
    class Implementation implements registry[require("${prefix}registry")], import("${prefix}module") {}
  `;
  const expected = ["argument", "dynamic-base", "factory", "module", "registry", "result", "value"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
});

test("malformed typed literals and comments have the compiler's first diagnostic", {
  skip: !hasOwnedTypedReferenceReading && "installed parser artifact predates owned typed reference reading",
}, () => {
  const fileName = "src/literals.ts";
  for (const source of [
    'type Broken = "🛰',
    'const broken = "text\r\n',
    'const broken = "text\\',
    'const broken = `🛰',
    'const broken = `text ${1} tail',
    'const broken = `text\\',
    'const broken = /🛰\n',
    'const broken = /text\\\n',
    'const broken = 0b2;',
    'const broken = 0o8;',
    'const broken = 0xg;',
    'const broken = 1e+;',
    'const broken = 1e_2;',
    'const broken = 0x_1;',
    'const broken = 1__2;',
    'const broken = 1.0n;',
    'const broken = 1e3n;',
    'const broken = 123name;',
    'const broken = -012;',
    'const broken = - 012;',
    String.raw`const broken = "\xg0";`,
    String.raw`const broken = "\x0g";`,
    String.raw`const broken = "\u12";`,
    String.raw`const broken = "\u{}";`,
    String.raw`const broken = "\u{1`,
    String.raw`const broken = "\u{1G}";`,
    String.raw`const broken = "\u{110000}";`,
    'const broken = /* 🛰\r\n',
    '/* unfinished',
  ]) {
    let diagnostic;
    assert.throws(() => fallback.houseSpecifiersOfText(source, { fileName }), error => {
      diagnostic = error.message;
      return error instanceof SyntaxError;
    });
    assert.throws(() => readJavaScriptHouseSpecifiers(source, fileName), error => {
      assert.match(error.code, /^ERR_TYPED_(?:LITERAL|COMMENT)$/u);
      assert.equal(`${fileName}:${error.line}:${error.column}: ${error.detail}`, diagnostic);
      return true;
    });
    assert.throws(() => houseSpecifiersOfText(source, { fileName }), { message: diagnostic });
  }
});

test("decorated class expressions and ambient resources retain their package references", () => {
  const fileName = "src/resources.cts";
  const source = `
    const Local = @define(require("${prefix}decorator")) class {
      declare value: import("${prefix}field").Value;
    };
    declare using first: import("${prefix}resource").Resource;
    declare await using second = require("${prefix}initializer");
  `;
  const expected = ["decorator", "field", "initializer", "resource"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
});

test("utility type references retain the installed compatibility reader's inventory", () => {
  const fileName = "src/utility.ts";
  const source = [
    'type Mapped = { readonly [Key in keyof import("@red-cup-engineering/model").T]-?: Key };',
    'type Table<T> = [head: import("@red-cup-engineering/header").Head, tail?: T];',
    'type Value<T> = T extends infer V extends import("@red-cup-engineering/value").T ? V : T;',
    'type Labels = `label-${import("@red-cup-engineering/label").Name}`;',
    'type Select = import(`@red-cup-engineering/selector`).Select;',
  ].join("\n");
  const expected = ["header", "label", "model", "selector", "value"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
});

test("class type dependencies and ambient declarations match the compatibility inventory", () => {
  const fileName = "src/reader.mts";
  const source = `declare function open(x: import("${prefix}input").Args): typeof import("${prefix}result").Open;
    export abstract class Reader extends Base<import("${prefix}base").Type> implements Model<import("${prefix}model").Type> {
      static { require("${prefix}setup"); }
      readonly options?: import("${prefix}options").Type;
      constructor(private readonly data: import("${prefix}data").Type) {}
      abstract promise<T>(): import("${prefix}promise").Type<T>;
      read<T>(): T { return loader.resolve("${prefix}runtime"); }
    }`;
  const expected = ["base", "data", "input", "model", "options", "promise", "result", "runtime", "setup"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
});

test("enum values and return predicates contribute their authored references", () => {
  const fileName = "src/guards.ts";
  const source = `export const enum Route { Read = "${prefix}route:read" }
    declare function assert(value: unknown): asserts value is import("${prefix}assertion").Value;
    type Filter = (value: unknown) => value is import("${prefix}filter").Value;
    export const good = (value: unknown): value is import("${prefix}guard").Value => Boolean(value);`;
  const expected = ["assertion", "filter", "guard", "route"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
});

test("TypeScript module scope records requests without treating the module name as a dependency", () => {
  const fileName = "src/module.cts";
  const source = `declare module "${prefix}ambient" {
      export type Element = import("${prefix}tree").Element;
    }
    namespace Outer.Inner {
      export import View = require("${prefix}view");
      export import Alias = View.Original;
    }
    declare global { interface State { field: import("${prefix}state").Field; } }
    export as namespace API;
    export = require("${prefix}implementation");`;
  const expected = ["implementation", "state", "tree", "view"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
});

test("signature references remain readable in direct declarations without adding package demand", () => {
  const fileName = "src/public.d.mts";
  const source = `export interface Router {
      get [Symbol.toStringTag](): import("${prefix}tag").Label;
      (request: import("${prefix}request").Request): import("${prefix}response").Response;
      new<T extends import("${prefix}config").Type>(options: T): Router;
    }
    type Factory = abstract new ({ path }: import("${prefix}factory").Input) => Router;`;
  const expected = ["config", "factory", "request", "response", "tag"].map(name => prefix + name);
  assert.deepEqual(fallback.houseSpecifiersOfText(source, { fileName }), expected);
  assert.deepEqual(houseSpecifiersOfText(source, { fileName }), expected);
  const inventory = importsOfFiles([{ path: fileName, text: source }]);
  assert.equal(inventory.runtime.size, 0);
  assert.equal(inventory.test.size, 0);
});
