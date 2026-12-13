import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const clientPath = join(here, "..", "lib", "client.js");

let loadCounter = 0;

async function loadClientModule() {
  let definition;
  globalThis.window = {
    __ModuleLoader__: {
      load(value) {
        definition = value;
      },
    },
  };
  const url = pathToFileURL(clientPath).href + "?test=" + String(++loadCounter);
  await import(url);
  assert.ok(definition, "client.js must register a module with __ModuleLoader__");
  assert.equal(definition.id, "dsh-notify");
  return definition.factory(() => {
    throw new Error("unexpected require call");
  });
}

test("normalizeSettings keeps only known boolean flags", async () => {
  const mod = await loadClientModule();
  const { normalizeSettings } = mod.__test;

  assert.deepEqual(normalizeSettings(null), {
    enabled: true,
    sound: true,
    desktop: true,
    backgroundOnly: false,
    desktopWhenFocused: false,
  });
  assert.deepEqual(normalizeSettings({ sound: false, desktop: false, extra: true, enabled: "no" }), {
    enabled: true,
    sound: false,
    desktop: false,
    backgroundOnly: false,
    desktopWhenFocused: false,
  });
  assert.deepEqual(normalizeSettings([]), {
    enabled: true,
    sound: true,
    desktop: true,
    backgroundOnly: false,
    desktopWhenFocused: false,
  });
});

test("oneLine flattens whitespace and truncates with an ellipsis", async () => {
  const { oneLine } = (await loadClientModule()).__test;
  assert.equal(oneLine("  hello\n\tworld  ", 40), "hello world");
  assert.equal(oneLine("abcdef", 4), "abc…");
  assert.equal(oneLine(undefined, 10), "");
});

test("action labels cover approval, questions, plan review, and fallback", async () => {
  const { actionLabel } = (await loadClientModule()).__test;
  assert.equal(actionLabel({ kind: "approval" }), "Approval required");
  assert.equal(actionLabel({ kind: "question" }), "Your input is needed");
  assert.equal(actionLabel({ kind: "plan-review" }), "Plan review needed");
  assert.equal(actionLabel({ kind: "other" }), "Action needed");
  assert.equal(actionLabel(undefined), "Action needed");
});

test("action bodies identify the waiting work", async () => {
  const { formatActionBody } = (await loadClientModule()).__test;

  assert.match(formatActionBody({ kind: "approval", toolName: "bash" }), /Approval required.*bash/);
  assert.match(
    formatActionBody({ kind: "approval", toolName: "bash", reason: "  Run the test suite  " }),
    /Approval required — Run the test suite/,
  );
  assert.match(
    formatActionBody({ kind: "question", questions: [{ question: "Which branch should I use?" }] }),
    /Your input is needed — Which branch should I use\?/,
  );
  assert.match(
    formatActionBody({ kind: "plan-review", questions: [{ header: "Ship it" }] }),
    /Plan review needed — Ship it/,
  );
  assert.equal(formatActionBody(undefined), "The agent is waiting for you.");
  assert.match(formatActionBody({ kind: "unknown" }), /Action needed/);
});

test("formatEvent uses the session display title and the right body", async () => {
  const { formatEvent } = (await loadClientModule()).__test;
  const done = formatEvent("done", "s1", { displayTitle: "Fix the parser" }, undefined);
  assert.equal(done.title, "DSH · Fix the parser");
  assert.equal(done.body, "Response complete.");

  const action = formatEvent("action", "s1", { title: "Fallback title" }, {
    kind: "question",
    key: "q1",
    questions: [{ question: "Continue?" }],
  });
  assert.equal(action.title, "DSH · Fallback title");
  assert.equal(action.pendingKind, "question");
  assert.match(action.body, /Continue\?/);

  const fallback = formatEvent("done", "session-42", undefined, undefined);
  assert.equal(fallback.title, "DSH · session-42");
});

test("statusSignature normalizes running and pending identity", async () => {
  const { statusSignature } = (await loadClientModule()).__test;
  assert.deepEqual(statusSignature({ running: true, pendingInteraction: undefined }), {
    running: true,
    pendingKey: null,
  });
  assert.deepEqual(statusSignature({ running: undefined, pendingInteraction: { kind: "approval", key: "a1" } }), {
    running: false,
    pendingKey: "approval:a1",
  });
  assert.deepEqual(statusSignature({ running: false, pendingInteraction: { kind: "question", key: 7 } }), {
    running: false,
    pendingKey: "question:7",
  });
});

test("diffStatus reports one action when a request appears or changes", async () => {
  const { diffStatus } = (await loadClientModule()).__test;

  assert.deepEqual(diffStatus({ running: true, pendingKey: null }, { running: true }), []);
  assert.deepEqual(diffStatus({ running: true, pendingKey: null }, { running: false }), ["done"]);
  assert.deepEqual(diffStatus({ running: false, pendingKey: null }, { running: false }), []);
  assert.deepEqual(
    diffStatus({ running: true, pendingKey: null }, { running: true, pendingInteraction: { kind: "approval", key: "a1" } }),
    ["action"],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: "approval:a1" },
      { running: true, pendingInteraction: { kind: "approval", key: "a2" } },
    ),
    ["action"],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: "approval:a1" },
      { running: true, pendingInteraction: { kind: "approval", key: "a1" } },
    ),
    [],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: null },
      { running: false, pendingInteraction: { kind: "question", key: "q1" } },
    ),
    ["action"],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: "approval:a1" },
      { running: false, pendingInteraction: { kind: "approval", key: "a1" } },
    ),
    [],
  );
});

test("subagent summaries are suppressed from notifications", async () => {
  const { isSubagentSummary } = (await loadClientModule()).__test;
  assert.equal(isSubagentSummary({ origin: "subagent" }), true);
  assert.equal(isSubagentSummary({ parentId: "parent" }), true);
  assert.equal(isSubagentSummary({ origin: "main" }), false);
  assert.equal(isSubagentSummary(undefined), false);
});

test("the bundle exposes a Cordis apply and inject list", async () => {
  const mod = await loadClientModule();
  assert.equal(typeof mod.apply, "function");
  assert.deepEqual(mod.inject, ["uiSession", "sessions", "uiWorkspace"]);
});
