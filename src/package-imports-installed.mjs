/** Installed package entrypoint preserving the original direct reader API. */
import { createRequire } from "node:module";
import { CODE_FILE, classifyImportedPackages, createPackageImportReader } from "./package-imports.mjs";
import { hasOwnedTypedReferenceReading, readJavaScriptHouseSpecifiers } from "./package-imports-javascript.mjs";
export { HOUSE_SCOPE, CODE_FILE, packageNameOf, codeRole, createPackageImportReader } from "./package-imports.mjs";

const require = createRequire(import.meta.url);
let compatibilityReader;

/** Read supported JavaScript, JSX and TypeScript with the internal parser. */
export function houseSpecifiersOfText(text, { fileName = "module.js" } = {}) {
  if (typeof text !== "string" || typeof fileName !== "string" || !CODE_FILE.test(fileName)) {
    throw new TypeError("source text and a supported JS/TS/JSX filename are required");
  }
  try {
    const ownReading = readJavaScriptHouseSpecifiers(text, fileName);
    if (ownReading !== null) return ownReading;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    if ((error.code === "ERR_TYPED_LITERAL" || error.code === "ERR_TYPED_COMMENT") && hasOwnedTypedReferenceReading(fileName)) {
      throw new SyntaxError(`${fileName}:${error.line}:${error.column}: ${error.detail}`);
    }
  }
  compatibilityReader ??= createPackageImportReader(require("typescript"));
  return compatibilityReader.houseSpecifiersOfText(text, { fileName });
}

/** Classify imports using the same installed source readers. */
export function importsOfFiles(files, options) {
  return classifyImportedPackages(files, options, houseSpecifiersOfText);
}
