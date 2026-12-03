import * as javascriptParser from "@red-cup-engineering/javascript-parser-service";
import { HOUSE_SCOPE, isHousePackageResolver, routeSpecifierOf } from "./package-imports.mjs";

const TYPESCRIPT_FILE = /\.[cm]?tsx?$/u;

/** Whether the installed parser supplies qualified TypeScript lexical diagnostics. */
export function hasOwnedTypedReferenceReading(fileName) {
  return TYPESCRIPT_FILE.test(fileName) && javascriptParser.javascriptParserFeatures?.typedReferenceReading === true;
}

const MODULE_SOURCE_NODES = new Set([
  "ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration", "ImportExpression",
  "TSImportEqualsDeclaration", "TSImportType",
]);

function literalOf(node) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}

function directLiteralOf(node) {
  return node?.parenthesized ? null : literalOf(node);
}

function calledName(expression) {
  if (expression.parenthesized) return null;
  if (expression.type === "Identifier") return expression.name;
  if (expression.type === "ChainExpression") return calledName(expression.expression);
  if (expression.type !== "MemberExpression") return null;
  if (expression.computed) return directLiteralOf(expression.property);
  return expression.property.type === "Identifier" ? expression.property.name : null;
}

function parseOwnedSource(text, fileName) {
  if (TYPESCRIPT_FILE.test(fileName)) {
    return javascriptParser.parseTypeScript?.(text, { jsx: fileName.endsWith(".tsx") });
  }
  if (fileName.endsWith(".jsx")) return javascriptParser.parseJsx?.(text);
  if (!javascriptParser.javascriptParserFeatures?.markParenthesized) return null;
  return javascriptParser.parseJavaScript(text, {
    markParenthesized: true,
    sourceType: fileName.endsWith(".cjs") ? "script" : "module",
  });
}

/** Read the package's syntactic reference policy from an owned syntax tree. */
export function readJavaScriptHouseSpecifiers(text, fileName) {
  const program = parseOwnedSource(text, fileName);
  if (!program) return null;
  // Earlier parser artifacts and legacy literal spellings retain their existing diagnostics.
  if (program.tokens.some(token => token.legacy)) return null;
  const found = new Set();
  const add = value => { if (typeof value === "string" && HOUSE_SCOPE.test(value)) found.add(value); };
  javascriptParser.walkJavaScript(program, node => {
    if (MODULE_SOURCE_NODES.has(node.type)) add(directLiteralOf(node.source));
    if (node.type === "CallExpression" && isHousePackageResolver(calledName(node.callee))) {
      add(directLiteralOf(node.arguments[0]));
    }
    add(routeSpecifierOf(literalOf(node)));
  });
  return [...found].sort();
}
