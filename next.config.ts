import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Dev only: lets the page refresh itself when opened as 127.0.0.1 as well as localhost.
  allowedDevOrigins: ["127.0.0.1"],
  // OCR (plain code, no AI) runs on the server. These load files at run time, so they stay outside the bundle,
  // and the files they load are listed so Vercel ships them: the English model, the OCR engine and its worker.
  serverExternalPackages: ["tesseract.js", "tesseract.js-core", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/api/**": [ // papers are only read by API routes
      "./node_modules/@tesseract.js-data/eng/4.0.0_best_int/**",
      "./node_modules/tesseract.js-core/**",
      "./node_modules/tesseract.js/src/**",
      // The OCR worker runs in its own thread and loads these itself, so Vercel's tracing does not see them.
      // Without them OCR crashed online with "Cannot find module 'bmp-js'" (28 Dec 2026).
      "./node_modules/bmp-js/**",
      "./node_modules/idb-keyval/**",
      "./node_modules/is-url/**",
      "./node_modules/node-fetch/**",
      "./node_modules/data-uri-to-buffer/**",
      "./node_modules/fetch-blob/**",
      "./node_modules/node-domexception/**",
      "./node_modules/web-streams-polyfill/**",
      "./node_modules/formdata-polyfill/**",
      "./node_modules/regenerator-runtime/**",
      "./node_modules/wasm-feature-detect/**",
      "./node_modules/zlibjs/**",
    ],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
