/** Installed package entrypoint preserving the original direct reader API. */
import { createRequire } from "node:module";
import { classifyImportedPackages, createPackageImportReader } from "./package-imports.mjs";
import { readJavaScriptHouseSpecifiers } from "./package-imports-javascript.mjs";
export { HOUSE_SCOPE, CODE_FILE, packageNameOf, codeRole, createPackageImportReader } from "./package-imports.mjs";

const require = createRequire(import.meta.url);
let compatibilityReader;

/** Read JavaScript and JSX with the internal parser when it admits the source. */
export function houseSpecifiersOfText(text, { fileName = "module.js" } = {}) {
  if (typeof text === "string" && typeof fileName === "string" && /\.(?:[cm]?js|jsx)$/u.test(fileName)) {
    try {
      const ownReading = readJavaScriptHouseSpecifiers(text, fileName);
      if (ownReading !== null) return ownReading;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  compatibilityReader ??= createPackageImportReader(require("typescript"));
  return compatibilityReader.houseSpecifiersOfText(text, { fileName });
}

/** Classify imports using the same installed source readers. */
export function importsOfFiles(files, options) {
  return classifyImportedPackages(files, options, houseSpecifiersOfText);
}
