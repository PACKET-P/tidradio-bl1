#!/bin/sh
# Builds dist/bl1.js, a classic (non-module) script of src/bl1.mjs. A <script src> works from file:// pages, where
# `import` of a module is blocked by the browser. It defines the global TidradioBL1 (and module.exports under CommonJS).
set -e
cd "$(dirname "$0")"
{
  echo '// Generated from src/bl1.mjs by build.sh. Do not edit.'
  echo '(function (root) {'
  sed -e 's/^export class /class /' -e 's/^export const /const /' src/bl1.mjs
  echo 'const api = { BL1, BL1Error, TextTerminal, BAUD_CODES, UUIDS, uuid16 };'
  echo 'if (typeof module !== "undefined" && module.exports) module.exports = api;'
  echo 'root.TidradioBL1 = api;'
  echo '})(typeof globalThis !== "undefined" ? globalThis : this);'
} > dist/bl1.js
echo "wrote dist/bl1.js"
