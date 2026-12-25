import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  calculateResults,
  fetchCoordinateRows,
  fetchDevProfile,
  fetchFamilyMeta,
  fetchFeedbackQueue,
  fetchFoundingMembers,
  fetchQuestions,
  fetchQuizStats,
  fetchRoadmap,
  foundingMembersCsv,
  createMailCampaign,
  fetchMailCampaign,
  fetchMailCampaigns,
  joinFoundingMembers,
  retryMailCampaign,
  sendMailCampaignBatch,
  recordQuizCompletion,
  reportQuestionIssue,
  setFeedbackStatus,
  submitQuizFeedback,
  unlockRoadmap,
  updateRoadmapTask,
  type IssueReport,
  type QuizCompletion,
  type QuizFeedback,
  type FeedbackRow,
  type FoundingMemberRow,
} from "./api.ts";
import { ApiError, CodeRefusedError, isCodeRefused } from "./http.ts";

const originalFetch = globalThis.fetch;
const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

interface Call {
  url: string;
  init: RequestInit;
}

let calls: Call[] = [];

function setApiUrl(value: string | undefined): void {
  if (value === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = value;
}

function stub(handler: (call: Call) => Response | Promise<Response>): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function isMalformed(error: unknown): boolean {
  return error instanceof ApiError && error.code === "malformed";
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  setApiUrl(originalApiUrl);
  calls = [];
});

const question = {
  id: "q1",
  category: "authority",
  question: "Where does authority lie?",
  answers: [{ id: "a1", text: "In Scripture", desc: "Sola scriptura" }],
};

const answer = { questionId: "q1", answerId: "a1", certainty: 2, tolerance: 2, isSilence: false };

function calculation() {
  return {
    status: "success",
    dataVersion: "v1",
    matches: [{ id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 }],
    familyMatches: [{ family: "Evangelical", matchPercentage: 70 }],
    userDimCoords: { authority: 0.4 },
    userTolerance: 55,
    userCertainty: 44,
    userLabels: [
      { label: "Sola scriptura", category: "authority", certainty: 3, tolerance: 2, questionId: "q1" },
    ],
  };
}

function feedbackRow(): FeedbackRow {
  return {
    id: 12,
    rating: 4,
    accurate: true,
    comment: "Helpful",
    mode: "quick",
    topMatchId: "d1",
    topMatchName: "Baptists",
    answeredCount: 20,
    appVersion: "x",
    dataVersion: "v1",
    status: "reviewed",
    createdAt: "2026-12-14T00:00:00.000Z",
  };
}

test("fetchQuestions sends the mode and refuses a body that is not a question list", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json([question]));

  const questions = await fetchQuestions("quick");
  assert.equal(questions.length, 1);
  assert.equal(calls[0].url, "https://api.example.test/api/questions?mode=quick");
  assert.equal(calls[0].init.method, undefined);

  stub(() => json([{ id: "q1" }]));
  await assert.rejects(fetchQuestions("quick"), isMalformed);
});

test("calculateResults posts the answers and returns only a validated success payload", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json(calculation()));

  const result = await calculateResults({ q1: answer });
  assert.equal(calls[0].url, "https://api.example.test/api/calculate");
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { q1: answer });
  assert.equal(result.matches[0].id, "d1");

  stub(() => json({ status: "error", error: "No answers were supplied." }));
  await assert.rejects(
    calculateResults({}),
    (error: unknown) =>
      error instanceof ApiError && error.message === "No answers were supplied." && error.status === 200
  );

  stub(() => json({ ...calculation(), userDimCoords: "not a map" }));
  await assert.rejects(calculateResults({ q1: answer }), isMalformed);

  stub(() => json({ ...calculation(), matches: [{ id: "d1", name: "Baptists" }] }));
  await assert.rejects(calculateResults({ q1: answer }), isMalformed);
});

test("coordinate rows and family metadata are requested through the shared layer and validated", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json([{ denomination_id: "d1", mode: "quick", name: "Baptists", tolerance_score: 55 }]));

  const quick = await fetchCoordinateRows("quick");
  assert.equal(calls[0].url, "https://api.example.test/api/coordinates?mode=quick");
  assert.equal(quick[0].denomination_id, "d1");

  stub(() => json([{ denomination_id: "d1", mode: "standard" }, { denomination_id: "d2", mode: "quick" }]));
  const all = await fetchCoordinateRows();
  assert.equal(calls[1].url, "https://api.example.test/api/coordinates");
  assert.equal(all.length, 2);

  stub(() => json([{ name: "no id" }]));
  await assert.rejects(fetchCoordinateRows("quick"), isMalformed);

  stub(() => json([{ family_name: "Evangelical", century: "18th Century" }]));
  const families = await fetchFamilyMeta();
  assert.equal(calls[3].url, "https://api.example.test/api/families");
  assert.equal(families[0].family_name, "Evangelical");

  stub(() => json({ families: [] }));
  await assert.rejects(fetchFamilyMeta(), isMalformed);
});

test("the compass fetchers forward the caller's abort signal", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json([]));
  const controller = new AbortController();

  await fetchCoordinateRows(undefined, { signal: controller.signal });
  await fetchFamilyMeta({ signal: controller.signal });

  assert.equal(calls.length, 2);
  const signals = calls.map((call) => call.init.signal);
  assert.ok(signals[0] instanceof AbortSignal);
  assert.ok(signals[1] instanceof AbortSignal);
  assert.equal(controller.signal.aborted, false);

  controller.abort();
  assert.equal(signals[0]?.aborted, true);
  assert.equal(signals[1]?.aborted, true);
});

test("fetchDevProfile encodes the id, forwards the access code and surfaces the worker's message", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json({ q1: answer }));

  const profile = await fetchDevProfile("a b", "dev-secret");
  assert.equal(calls[0].url, "https://api.example.test/api/dev/profile?id=a%20b");
  assert.equal(new Headers(calls[0].init.headers).get("X-Dev-Tools-Code"), "dev-secret");
  assert.deepEqual(profile.q1, answer);

  await fetchDevProfile("a b");
  assert.equal(new Headers(calls[1].init.headers).get("X-Dev-Tools-Code"), null);

  stub(() => json({ error: "No data found for ID: nope" }, 404));
  await assert.rejects(
    fetchDevProfile("nope"),
    (error: unknown) => error instanceof ApiError && error.status === 404 && error.message === "No data found for ID: nope"
  );

  stub(() => json({ q1: { questionId: "q1" } }));
  await assert.rejects(fetchDevProfile("d1"), isMalformed);
});

test("fetchRoadmap unwraps data and fetchQuizStats refuses an empty payload", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json({ data: { phases: [] } }));
  const roadmap = await fetchRoadmap();
  assert.deepEqual(roadmap, { phases: [] } as never);

  stub(() => json({}));
  await assert.rejects(fetchRoadmap(), isMalformed);

  stub(() => json({ data: { totalQuizzes: 3 } }));
  const stats = await fetchQuizStats();
  assert.equal(stats.totalQuizzes, 3);

  stub(() => json({}));
  await assert.rejects(fetchQuizStats(), isMalformed);
});

test("unlockRoadmap resolves on success and throws CodeRefusedError on a rejected code", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json({ status: "success", data: { unlocked: true } }));

  await unlockRoadmap("right-code");
  assert.equal(calls[0].url, "https://api.example.test/api/roadmap/unlock");
  assert.equal(calls[0].init.method, "POST");
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get("X-Admin-Code"), "right-code");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { code: "right-code" });

  stub(() => json({ error: "nope" }, 401));
  await assert.rejects(unlockRoadmap("wrong"), (error: unknown) => {
    assert.ok(error instanceof CodeRefusedError);
    assert.ok(isCodeRefused(error));
    return true;
  });

  stub(() => json({ error: "down" }, 503));
  await assert.rejects(
    unlockRoadmap("right"),
    (error: unknown) => error instanceof ApiError && error.code === "http" && error.status === 503
  );
});

test("updateRoadmapTask replaces the worker's 404 with the actionable message and keeps refusal typed", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json({ status: "success", data: { updated: true } }));

  await updateRoadmapTask("task/1", "implemented_live", "code");
  assert.equal(calls[0].url, "https://api.example.test/api/roadmap/tasks/task%2F1");
  assert.equal(calls[0].init.method, "PATCH");
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "code");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { status: "implemented_live" });

  stub(() => json({ error: 'No task with id "task/1".' }, 404));
  await assert.rejects(
    updateRoadmapTask("task/1", "implemented_live", "code"),
    (error: unknown) =>
      error instanceof ApiError && error.status === 404 && error.message === "That task no longer exists — reload the page."
  );

  stub(() => json({ error: "nope" }, 401));
  await assert.rejects(updateRoadmapTask("task/1", "implemented_live", "bad"), isCodeRefused);
});

test("the feedback queue builds its server filter, sends the code, and validates its envelope", async () => {
  setApiUrl("https://api.example.test");
  const queue = { counts: { new: 1, reviewed: 0, hidden: 0, commented: 1 }, feedback: [feedbackRow()] };
  stub(() => json({ data: queue }));

  const result = await fetchFeedbackQueue("code", { filter: "commented", limit: 20 });
  assert.equal(calls[0].url, "https://api.example.test/api/feedback?commented=1&limit=20");
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "code");
  assert.equal(result.feedback[0].id, 12);

  await fetchFeedbackQueue("code", { filter: "new" });
  assert.equal(calls[1].url, "https://api.example.test/api/feedback?status=new");

  await fetchFeedbackQueue("code", { filter: "all" });
  assert.equal(calls[2].url, "https://api.example.test/api/feedback");

  stub(() => json({ error: "nope" }, 401));
  await assert.rejects(fetchFeedbackQueue("bad"), isCodeRefused);

  stub(() => json({ data: {} }));
  await assert.rejects(fetchFeedbackQueue("code"), isMalformed);
});

test("setFeedbackStatus keeps the friendly 404 and returns the stored row", async () => {
  setApiUrl("https://api.example.test");
  stub(() => json({ data: feedbackRow() }));

  const row = await setFeedbackStatus(12, "reviewed", "code");
  assert.equal(calls[0].url, "https://api.example.test/api/feedback/12");
  assert.equal(calls[0].init.method, "PATCH");
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "code");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { status: "reviewed" });
  assert.equal(row.status, "reviewed");

  stub(() => json({ error: "missing" }, 404));
  await assert.rejects(
    setFeedbackStatus(99, "hidden", "code"),
    (error: unknown) =>
      error instanceof ApiError && error.status === 404 && error.message === "That row no longer exists — reload the page."
  );

  stub(() => json({ error: "nope" }, 401));
  await assert.rejects(setFeedbackStatus(12, "hidden", "bad"), isCodeRefused);

  stub(() => json({ data: null }));
  await assert.rejects(setFeedbackStatus(12, "hidden", "code"), isMalformed);
});

test("recordQuizCompletion never throws and only treats an explicit true as recorded", async () => {
  setApiUrl("https://api.example.test");
  const completion: QuizCompletion = {
    sessionId: "session-1",
    mode: "quick",
    answeredCount: 20,
    topFamily: "Evangelical",
    topMatchId: "d1",
    topMatchName: "Baptists",
    topMatchScore: 87.5,
    userTolerance: 55,
    userCertainty: 44,
  };

  stub(() => json({ data: { recorded: true } }));
  assert.equal(await recordQuizCompletion(completion), true);
  assert.equal(calls[0].url, "https://api.example.test/api/quiz/events");
  assert.equal(JSON.parse(String(calls[0].init.body)).sessionId, "session-1");

  stub(() => json({ data: { recorded: false } }));
  assert.equal(await recordQuizCompletion(completion), false);

  stub(() => json({ error: "down" }, 500));
  assert.equal(await recordQuizCompletion(completion), false);

  stub(() => json({ ok: true }));
  assert.equal(await recordQuizCompletion(completion), false);

  stub(() => {
    throw new TypeError("fetch failed");
  });
  assert.equal(await recordQuizCompletion(completion), false);
});

test("submitQuizFeedback maps explicit recorded booleans and never throws", async () => {
  setApiUrl("https://api.example.test");
  const feedback: QuizFeedback = { sessionId: "s1", rating: 5 };

  stub(() => json({ data: { recorded: true } }));
  assert.equal(await submitQuizFeedback(feedback), "recorded");

  stub(() => json({ data: { recorded: false } }));
  assert.equal(await submitQuizFeedback(feedback), "duplicate");

  // An older worker answered unknown paths with a 200 health payload.
  stub(() => json({ ok: true }));
  assert.equal(await submitQuizFeedback(feedback), "failed");

  stub(() => json({ error: "down" }, 500));
  assert.equal(await submitQuizFeedback(feedback), "failed");

  stub(() => {
    throw new TypeError("fetch failed");
  });
  assert.equal(await submitQuizFeedback(feedback), "failed");
  assert.equal(calls[0].url, "https://api.example.test/api/feedback");
});

test("reportQuestionIssue maps explicit recorded booleans and never throws", async () => {
  setApiUrl("https://api.example.test");
  const report: IssueReport = { flagId: "f1", questionId: "q1", issueType: "typo" };

  stub(() => json({ data: { recorded: true } }));
  assert.equal(await reportQuestionIssue(report), "recorded");

  stub(() => json({ data: { recorded: false } }));
  assert.equal(await reportQuestionIssue(report), "duplicate");

  stub(() => json({ data: { recorded: "yes" } }));
  assert.equal(await reportQuestionIssue(report), "failed");

  stub(() => json({ error: "down" }, 503));
  assert.equal(await reportQuestionIssue(report), "failed");

  stub(() => {
    throw new TypeError("fetch failed");
  });
  assert.equal(await reportQuestionIssue(report), "failed");
  assert.equal(calls[0].url, "https://api.example.test/api/issue-reports");
});

test("joinFoundingMembers posts the signup and accepts only an explicit ok", async () => {
  setApiUrl("https://api.example.test");
  calls = [];

  stub(() => json({ ok: true }));
  assert.equal(
    await joinFoundingMembers({ email: "ada@example.com", source: "home", locale: "en" }),
    true
  );
  assert.equal(calls[0].url, "https://api.example.test/api/founding-members");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(new Headers(calls[0].init.headers).get("Content-Type"), "application/json");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    email: "ada@example.com",
    source: "home",
    locale: "en",
  });

  // A stale deploy answers an unknown /api/* path with a 200 health payload.
  stub(() => json({ message: "TheoCompass API" }));
  assert.equal(await joinFoundingMembers({ email: "ada@example.com", source: "results" }), false);

  stub(() => json({ ok: "yes" }));
  assert.equal(await joinFoundingMembers({ email: "ada@example.com", source: "home" }), false);

  stub(() => json({ error: "down" }, 503));
  assert.equal(await joinFoundingMembers({ email: "ada@example.com", source: "home" }), false);

  stub(() => {
    throw new TypeError("fetch failed");
  });
  assert.equal(await joinFoundingMembers({ email: "ada@example.com", source: "home" }), false);
});

test("fetchFoundingMembers sends the code and validates every row", async () => {
  setApiUrl("https://api.example.test");
  calls = [];
  const rows: FoundingMemberRow[] = [
    { id: 1, email: "ada@example.com", source: "home", locale: "en", createdAt: "2026-12-16 10:00:00" },
    { id: 2, email: "li@example.cn", source: "results", locale: "zh-Hans", createdAt: "2026-12-16 11:30:00" },
  ];

  stub(() => json({ ok: true, total: 2, members: rows }));
  const list = await fetchFoundingMembers("mod-code");
  assert.equal(calls[0].url, "https://api.example.test/api/founding-members");
  assert.equal(calls[0].init.method, undefined);
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "mod-code");
  assert.deepEqual(list, { total: 2, members: rows });

  // A locale may be missing (null) — the row is still renderable.
  stub(() => json({ ok: true, total: 1, members: [{ ...rows[0], locale: null }] }));
  assert.equal((await fetchFoundingMembers("mod-code")).members[0].locale, null);

  stub(() => json({ error: "nope" }, 401));
  await assert.rejects(fetchFoundingMembers("bad"), isCodeRefused);

  // A stale deploy answers unknown /api/* paths with a 200 health payload.
  stub(() => json({ status: "TheoCompass API Active", version: "2.0" }));
  await assert.rejects(fetchFoundingMembers("mod-code"), isMalformed);

  stub(() =>
    json({ ok: true, members: [{ id: 1, email: "ada@example.com", source: "home", locale: "en" }] })
  );
  await assert.rejects(fetchFoundingMembers("mod-code"), isMalformed);
});

test("foundingMembersCsv writes the worker's columns with RFC 4180 quoting", () => {
  const csv = foundingMembersCsv([
    { id: 1, email: "ada@example.com", source: "home", locale: "en", createdAt: "2026-12-16 10:00:00" },
    { id: 2, email: 'odd,"quoted"@example.com', source: "results", locale: null, createdAt: "2026-12-16 11:30:00" },
  ]);
  assert.equal(
    csv,
    "email,source,locale,created_at\r\n" +
      "ada@example.com,home,en,2026-12-16 10:00:00\r\n" +
      '"odd,""quoted""@example.com",results,,2026-12-16 11:30:00\r\n'
  );
  assert.equal(foundingMembersCsv([]), "email,source,locale,created_at\r\n");
});

const mailCampaign = {
  id: 7,
  subject: "Sources are here",
  body: "Hello friends",
  createdAt: "2026-12-25 20:00:00",
  completedAt: null,
  total: 57,
  sent: 20,
  failed: 1,
  pending: 34,
  sending: 0,
  unsubscribed: 0,
  remaining: 34,
  status: "active",
};

test("mail campaign calls send the admin code and validate the responses", async () => {
  setApiUrl("https://api.example.test");
  calls = [];

  stub(() =>
    json({
      ok: true,
      configured: true,
      from: "TheoCompass <updates@theocompass.com>",
      replyTo: "theocompass.project@gmail.com",
      batchSize: 20,
      campaigns: [mailCampaign],
    })
  );
  const list = await fetchMailCampaigns("mod-code");
  assert.equal(calls[0].url, "https://api.example.test/api/mail/campaigns");
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "mod-code");
  assert.equal(list.configured, true);
  assert.equal(list.campaigns[0].remaining, 34);

  stub(() => json({ ok: true, configured: true, from: "x", replyTo: "y", batchSize: 20 }));
  await assert.rejects(fetchMailCampaigns("mod-code"), isMalformed);
  stub(() => json({ error: "nope" }, 401));
  await assert.rejects(fetchMailCampaigns("bad"), isCodeRefused);

  stub(() => json({ ok: true, campaign: mailCampaign }, 201));
  const created = await createMailCampaign("mod-code", { subject: "Sources are here", body: "Hello friends" });
  assert.equal(calls.at(-1)?.url, "https://api.example.test/api/mail/campaigns");
  assert.equal(calls.at(-1)?.init.method, "POST");
  assert.deepEqual(JSON.parse(String(calls.at(-1)?.init.body)), { subject: "Sources are here", body: "Hello friends" });
  assert.equal(new Headers(calls.at(-1)?.init.headers).get("X-Admin-Code"), "mod-code");
  assert.equal(created.id, 7);

  stub(() => json({ ok: false, campaign: mailCampaign }));
  await assert.rejects(createMailCampaign("mod-code", { subject: "a", body: "b" }), isMalformed);

  stub(() =>
    json({
      ok: true,
      done: false,
      batch: { attempted: 20, sent: 19, failed: 1 },
      campaign: { ...mailCampaign, sent: 39 },
    })
  );
  const batch = await sendMailCampaignBatch("mod-code", 7, 20);
  assert.equal(calls.at(-1)?.url, "https://api.example.test/api/mail/campaigns/7/send");
  assert.deepEqual(JSON.parse(String(calls.at(-1)?.init.body)), { limit: 20 });
  assert.equal(batch.done, false);
  assert.equal(batch.batch.failed, 1);
  assert.equal(batch.campaign.sent, 39);

  stub(() => json({ ok: true, done: false, batch: { attempted: 20 }, campaign: mailCampaign }));
  await assert.rejects(sendMailCampaignBatch("mod-code", 7), isMalformed);

  stub(() => json({ ok: true, retried: 1, campaign: { ...mailCampaign, failed: 0, pending: 35, remaining: 35 } }));
  const retried = await retryMailCampaign("mod-code", 7);
  assert.equal(calls.at(-1)?.url, "https://api.example.test/api/mail/campaigns/7/retry");
  assert.equal(calls.at(-1)?.init.method, "POST");
  assert.equal(retried.failed, 0);

  stub(() =>
    json({
      ok: true,
      campaign: mailCampaign,
      failures: [{ email: "ada@example.com", error: "mailbox unavailable", attempts: 1, updatedAt: "2026-12-25 20:01:00" }],
    })
  );
  const detail = await fetchMailCampaign("mod-code", 7);
  assert.equal(calls.at(-1)?.url, "https://api.example.test/api/mail/campaigns/7");
  assert.equal(detail.failures[0].error, "mailbox unavailable");
  stub(() => json({ ok: true, campaign: mailCampaign, failures: [{ email: "ada@example.com" }] }));
  await assert.rejects(fetchMailCampaign("mod-code", 7), isMalformed);
});
