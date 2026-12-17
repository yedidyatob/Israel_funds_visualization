import assert from "node:assert/strict";
import { test } from "node:test";
import { allowGrokExtensionsForDeployment, createHeadInjector, injectGrokPwaHead } from "./grok-pwa-shared.mjs";

const base = '<html><head><title>Cheshbon</title></head><body>Book</body></html>';
const existing = base.replace('</head>', '<script src="https://grok.com/grok-app-builder/extensions.js" defer></script></head>');
const extension = /\/grok-app-builder\/extensions\.js/;

function ctx(host, runningOnVercel = false) {
  return { host, site: { title: "Cheshbon" }, projectId: "sample-project", allowGrokExtensions: allowGrokExtensionsForDeployment(host, runningOnVercel) };
}

test("Vercel streaming HTML omits the external Grok script and retains app/PWA/share metadata", () => {
  const writer = createHeadInjector(ctx("israel-funds-visualization.vercel.app"));
  const position = existing.indexOf("extensions.js");
  const output = Buffer.concat([...writer.push(existing.slice(0, position)), ...writer.push(existing.slice(position)), ...writer.flush()]).toString();
  assert.doesNotMatch(output, extension);
  assert.match(output, /name="grok-project-id" content="sample-project"/);
  assert.match(output, /property="grok:app_id" content="sample-project"/);
  assert.match(output, /rel="manifest"/);
  assert.match(output, /rel="apple-touch-icon"/);
  assert.match(output, /property="og:title" content="Cheshbon"/);
  assert.match(output, /<body>Book<\/body>/);
  assert.doesNotMatch(injectGrokPwaHead(base, ctx("PREVIEW-9.vercel.app:443")), extension);
  assert.doesNotMatch(injectGrokPwaHead(base, ctx("test-custom.example.invalid", true)), extension);
});

test("Grok-hosted deployments keep their existing extension behavior", () => {
  const previous = process.env.VITE_GROK_EXTENSIONS;
  try {
    const hosted = ctx("example.grok.me");
    process.env.VITE_GROK_EXTENSIONS = "1";
    assert.match(injectGrokPwaHead(base, hosted), extension);
    process.env.VITE_GROK_EXTENSIONS = "0";
    assert.doesNotMatch(injectGrokPwaHead(existing, hosted), extension);
  } finally {
    if (previous === undefined) delete process.env.VITE_GROK_EXTENSIONS;
    else process.env.VITE_GROK_EXTENSIONS = previous;
  }
});
