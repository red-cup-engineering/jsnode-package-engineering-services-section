/** Installed package entrypoint preserving the original direct reader API. */
import { createRequire } from "node:module";
import { classifyImportedPackages, createPackageImportReader } from "./package-imports.mjs";
import { readJsxHouseSpecifiers } from "./package-imports-jsx.mjs";
export { HOUSE_SCOPE, CODE_FILE, packageNameOf, codeRole, createPackageImportReader } from "./package-imports.mjs";

const require = createRequire(import.meta.url);
let compatibilityReader;

/** Read JSX with the internal parser when it admits the source. */
export function houseSpecifiersOfText(text, options) {
  const fileName = options?.fileName;
  if (typeof text === "string" && typeof fileName === "string" && fileName.endsWith(".jsx")) {
    try {
      const ownReading = readJsxHouseSpecifiers(text);
      if (ownReading !== null) return ownReading;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  compatibilityReader ??= createPackageImportReader(require("typescript"));
  return compatibilityReader.houseSpecifiersOfText(text, options);
}

/** Classify imports using the same installed source readers. */
export function importsOfFiles(files, options) {
  return classifyImportedPackages(files, options, houseSpecifiersOfText);
}
