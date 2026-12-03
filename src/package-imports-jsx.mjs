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

/** Read the package's established syntactic reference policy from a JSX program. */
export function readJsxHouseSpecifiers(text) {
  if (typeof javascriptParser.parseJsx !== "function") return null;
  const found = new Set();
  const add = value => { if (typeof value === "string" && HOUSE_SCOPE.test(value)) found.add(value); };
  javascriptParser.walkJavaScript(javascriptParser.parseJsx(text), node => {
    if (MODULE_DECLARATIONS.has(node.type) || node.type === "ImportExpression") add(directLiteralOf(node.source));
    if (node.type === "CallExpression" && isHousePackageResolver(calledName(node.callee))) {
      add(directLiteralOf(node.arguments[0]));
    }
    add(routeSpecifierOf(literalOf(node)));
  });
  return [...found].sort();
}
