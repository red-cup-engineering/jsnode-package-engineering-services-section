import * as javascriptParser from "@red-cup-engineering/javascript-parser-service";
import { HOUSE_SCOPE, isHousePackageResolver, routeSpecifierOf } from "./package-imports.mjs";

const MODULE_DECLARATIONS = new Set(["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"]);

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

/** Read the package's syntactic reference policy from a JavaScript or JSX program. */
export function readJavaScriptHouseSpecifiers(text, fileName) {
  const jsx = fileName.endsWith(".jsx");
  if (jsx ? typeof javascriptParser.parseJsx !== "function" : !javascriptParser.javascriptParserFeatures?.markParenthesized) {
    return null;
  }
  const program = jsx ? javascriptParser.parseJsx(text) : javascriptParser.parseJavaScript(text, {
    markParenthesized: true,
    sourceType: fileName.endsWith(".cjs") ? "script" : "module",
  });
  // Earlier parser artifacts and legacy literal spellings retain their existing diagnostics.
  if (program.tokens.some(token => token.legacy)) return null;
  const found = new Set();
  const add = value => { if (typeof value === "string" && HOUSE_SCOPE.test(value)) found.add(value); };
  javascriptParser.walkJavaScript(program, node => {
    if (MODULE_DECLARATIONS.has(node.type) || node.type === "ImportExpression") add(directLiteralOf(node.source));
    if (node.type === "CallExpression" && isHousePackageResolver(calledName(node.callee))) {
      add(directLiteralOf(node.arguments[0]));
    }
    add(routeSpecifierOf(literalOf(node)));
  });
  return [...found].sort();
}
