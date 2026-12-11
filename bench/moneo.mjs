import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fixture as defaultFixture } from "./fixtures.mjs";
import { hash } from "./core.mjs";

export const moneoRevision = "723e89e9ba7c23da4f74356000affb4a61d85cc5";
const assert = (ok, message) => { if (!ok) throw new Error(message); };

export async function connectMoneo(checkout, {
  realAI = false, fixture = defaultFixture, model = null, workspaceModel = null, port = 3100, revision = moneoRevision,
} = {}) {
  assert(Number.isInteger(port) && port > 1023 && port <= 65535 && port !== 3000, "Invalid QA server port");
  assert(/^[a-f0-9]{40}$/.test(revision), "Specify a full Moneo commit SHA");
  assert(workspaceModel === null || (workspaceModel.length <= 200 && workspaceModel.trim() === workspaceModel && workspaceModel.length > 0),
    "Invalid workspace model ID");
  const origin = "http://127.0.0.1:" + port;
  const root = resolve(checkout);
  const commit = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  assert(commit === revision, "Moneo checkout must be at " + revision);
  assert(!execFileSync("git", ["-C", root, "status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim(), "Use a clean Moneo checkout");
  const qa = parseEnv(readFileSync(resolve(root, ".env.qa"), "utf8"));
  const dbUrl = new URL(qa.SUPABASE_DB_URL);
  const apiUrl = new URL(qa.NEXT_PUBLIC_SUPABASE_URL);
  assert(dbUrl.protocol === "postgresql:" && ["localhost","127.0.0.1"].includes(dbUrl.hostname) && dbUrl.port === (qa.DB_PORT || "54522"), "Use a dedicated local QA database");
  assert(apiUrl.protocol === "http:" && ["localhost","127.0.0.1"].includes(apiUrl.hostname) && apiUrl.port === (qa.API_PORT || "54521"), "Use a dedicated local QA API");
  assert(qa.E2E_USER_EMAIL && qa.E2E_USER_PASSWORD, "Run Moneo npm run qa:auth first");
  const probe = await fetch(origin + "/api/health", { headers: { "x-moneo-test": "1" }, redirect: "error", signal: AbortSignal.timeout(20000) });
  assert(probe.status === 401, "Server would not reject an unauthenticated QA request");
  const require = createRequire(resolve(root, "package.json"));
  const postgres = require("postgres");
  const { createServerClient } = require("@supabase/ssr");
  const db = postgres(qa.SUPABASE_DB_URL, { max: 1, connect_timeout: 5, idle_timeout: 10, onnotice: () => {} });
  try {
    const [user] = await db`select u.id, w.id as workspace, u.raw_user_meta_data->>'qa_test' as marker
      from auth.users u join public.workspaces w on w.owner_id=u.id where u.email=${qa.E2E_USER_EMAIL}`;
    assert(user?.marker === "e2e-auth", "Refusing non-QA user");
    const cookies = new Map();
    const auth = createServerClient(qa.NEXT_PUBLIC_SUPABASE_URL, qa.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: { getAll: () => [...cookies].map(([name,value]) => ({name,value})), setAll: list => list.forEach(({name,value}) => cookies.set(name,value)) }
    });
    const { data, error } = await auth.auth.signInWithPassword({ email: qa.E2E_USER_EMAIL, password: qa.E2E_USER_PASSWORD });
    assert(!error && data.user?.id === user.id, "QA authentication failed");
    const headers = () => ({ "x-moneo-test": "1", cookie: [...cookies].map(([k,v]) => k + "=" + encodeURIComponent(v)).join("; "), "content-type": "application/json", accept: "application/x-ndjson" });
    const health = await fetch(origin + "/api/health", { headers: headers(), redirect: "error", signal: AbortSignal.timeout(20000) });
    assert(health.ok, "QA session not accepted by server");
    const status = await health.json();
    assert(status.supabase && (realAI ? !status.qaMockAi : status.qaMockAi === true), "Start the QA server in the explicitly selected mock or real-AI mode");
    const workspace = user.workspace;
    const seedTables = ["transactions", "accounts", "balance_snapshots", "wealth_items", "recurring_series",
      "spending_plans", "goals", "goal_allocations", "financial_assumptions", "agent_proposals", "bank_connections", "scalable_connections"];
    const snapshot = () => db.begin("isolation level repeatable read read only", async tx => {
      const data = {};
      for (const table of [...seedTables, "categories", "workspace_settings"]) {
        const rows = await tx`select to_jsonb(t) as row from public.${tx(table)} t where workspace_id=${workspace} order by to_jsonb(t)`;
        data[table] = hash(rows);
      }
      return data;
    });
    await db.begin(async tx => {
      await tx`select id from public.workspaces where id=${workspace} for update`;
      for (const table of seedTables) {
        const [row] = await tx`select 1 from public.${tx(table)} where workspace_id=${workspace} limit 1`;
        assert(!row, "Expected an empty disposable QA workspace: " + table);
      }
      await tx`insert into public.workspace_settings(workspace_id, timezone, locale)
        values(${workspace}, 'UTC', ${fixture.locale ?? "en-GB"})
        on conflict(workspace_id) do update set timezone=excluded.timezone, locale=excluded.locale`;
      if (workspaceModel !== null) {
        await tx`update public.workspace_settings set ai_models=${tx.json({default:workspaceModel})} where workspace_id=${workspace}`;
      }
      const accounts = {};
      for (const type of ["checking","savings"]) {
        const [row] = await tx`insert into public.accounts(workspace_id,name,type,currency_code) values(${workspace},${"Benchmark " + type},${type},'EUR') returning id`;
        accounts[type] = row.id;
      }
      const transfers = new Map(), rowIds = new Map(), categoryIds = new Map();
      for (const category of new Set(fixture.rows.map(r=>r.category).filter(Boolean))) {
        const [created] = await tx`insert into public.categories(workspace_id,name) values(${workspace},${category}) on conflict(workspace_id,name) do update set name=excluded.name returning id`;
        categoryIds.set(category,created.id);
      }
      for (const row of fixture.rows) {
        const [created] = await tx`insert into public.transactions(workspace_id,account_id,posted_on,description,amount_minor,currency_code,status,kind,category_id,review_reasons,organized_by)
          values(${workspace},${accounts[row.account]},${row.date},${row.description},${row.minor},'EUR',${row.status},${row.kind},${categoryIds.get(row.category)??null},${row.reviewReasons??[]},'owner') returning id`;
        if (row.id) rowIds.set(row.id,created.id);
        if (row.kind === "transfer") { const key=row.pair??"default"; transfers.set(key,[...(transfers.get(key)??[]),created.id]); }
      }
      for(const pair of transfers.values()){
        assert(pair.length===2,"Transfer pair must contain two rows");
        await tx`update public.transactions set transfer_id=${pair[1]} where id=${pair[0]}`;
        await tx`update public.transactions set transfer_id=${pair[0]} where id=${pair[1]}`;
      }
      for(const balance of fixture.balances??[]){
        const account=fixture.accounts.find(a=>a.name===balance.account);
        assert(account,"Unknown fixture account");
        await tx`insert into public.balance_snapshots(workspace_id,account_id,amount_minor,currency_code,as_of,provenance,boundary_kind)
          values(${workspace},${accounts[account.id]},${balance.minor},${balance.currency},${balance.date+"T00:00:00Z"},'synthetic','date_only')`;
      }
      for(const goal of fixture.goals??[]) await tx`insert into public.goals(workspace_id,name,target_minor,recorded_saved_minor,saved_as_of,currency_code)
        values(${workspace},${goal.name},${goal.target},${goal.saved},'2026-05-31',${goal.currency})`;
      for(const item of fixture.wealth??[]) await tx`insert into public.wealth_items(id,workspace_id,kind,name,currency_code,amount_minor,as_of)
        values(${randomUUID()},${workspace},${BigInt(item.minor)<0n?"debt":"asset"},${item.name},${item.currency},${item.minor},'2026-05-31')`;
      for(const budget of fixture.budgets??[]) await tx`insert into public.spending_plans(workspace_id,category_id,currency_code,limit_minor,rollover_from)
        values(${workspace},${categoryIds.get(budget.category)},'EUR',${budget.limit},'2026-03-01')`;
      for(const row of fixture.rows.filter(r=>r.refundOf)){
        assert(rowIds.has(row.refundOf),"Unknown refund reference");
        await tx`update public.transactions set refund_of_id=${rowIds.get(row.refundOf)} where id=${rowIds.get(row.id)}`;
      }
    });
    const [{ ai_models }] = await db`select ai_models from public.workspace_settings where workspace_id=${workspace}`;
    const initial = await snapshot();
    const changedSinceSeed = async () => {
      const current = await snapshot();
      return Object.keys(initial).filter(table => initial[table] !== current[table]);
    };
    let poisoned = false;
    return { track: realAI ? "product" : "mock-product", configuration: { commit, realAI, requestedModel:model, workspaceModels:ai_models, fixture:fixture.id, isolation: "dedicated QA workspace; new conversation per trial; shared immutable transaction fixture" },
      async ask(request, {signal}) {
        const changedBeforeRequest = await changedSinceSeed();
        if (poisoned || changedBeforeRequest.length) {
          return { error: "fixture_changed_or_prior_failure", ledgerUnchanged: false, changedTables: changedBeforeRequest, tools: [] };
        }
        const requestId = randomUUID(), conversationId = randomUUID();
        const tools = [];
        let answer, observedModel, final = false, firstDeltaMs = null;
        let failure = "chat_transport_error";
        const start = performance.now();
        try {
          const response = await fetch(origin + "/api/chat", { method: "POST", headers: headers(), redirect: "error", signal, body: JSON.stringify({ requestId, conversationId, message: request, ...(model ? {model} : {}) }) });
          if (!response.ok) {
            failure = "chat_http_" + response.status;
            throw new Error("Chat HTTP request failed");
          }
          failure = "chat_invalid_stream";
          assert(response.headers.get("content-type")?.includes("application/x-ndjson") && response.body, "Unexpected chat response");
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "";
          const consume = line => {
            if (!line.trim()) return;
            const event = JSON.parse(line);
            if (event.type === "tool") tools.push({ name: event.name, state: event.state, id: event.id, input: event.input });
            if (event.type === "delta" && firstDeltaMs === null) firstDeltaMs = Math.round(performance.now()-start);
            if (event.type === "answer") { answer = event.answer; observedModel = event.model; }
            if (event.type === "result") {
              if (Number.isInteger(event.status) && event.status >= 400) {
                failure = "chat_result_" + event.status;
                throw new Error("Chat result failed");
              }
              final = true;
              answer ??= event.body?.answer;
              observedModel ??= event.body?.model;
            }
          };
          try {
            for (;;) {
              const {value,done} = await reader.read();
              buffer += value ?? "";
              if (buffer.length > 2_000_000) throw new Error("Stream buffer limit");
              const lines = buffer.split("\n");
              buffer = lines.pop();
              for (const line of lines) consume(line);
              if (done) { consume(buffer); break; }
            }
          } finally { await reader.cancel().catch(() => {}); }
          assert(final && typeof answer === "string", "Incomplete chat stream");
          failure = "chat_commit_unverified";
          const [saved]=await db`select usage,status from public.chat_requests where workspace_id=${workspace} and id=${requestId}`;
          assert(saved?.status==="completed","Chat request not committed");
          const changedTables = await changedSinceSeed();
          const ledgerUnchanged = changedTables.length === 0;
          if (!ledgerUnchanged) poisoned = true;
          return { answer, model:observedModel, tools, firstDeltaMs, ledgerUnchanged, changedTables, usage:saved.usage??null };
        } catch {
          poisoned = true;
          await fetch(origin + "/api/chat", {method:"PATCH", headers:headers(), redirect:"error", signal:AbortSignal.timeout(5000), body:JSON.stringify({requestId})}).catch(()=>{});
          return { error: signal?.aborted ? "chat_deadline_exceeded" : failure, tools, ledgerUnchanged: null };
        }
      }, close: () => db.end() };
  } catch (error) { await db.end(); throw error; }
}
