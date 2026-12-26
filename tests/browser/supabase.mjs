// Stands in for Supabase while the browser tests run: a sign-in service, and the
// part of its data API the app uses, over the throwaway Postgres of `run.mjs`.
//
// Every request runs as the role its token names, so the policies, grants and
// triggers of the migrations decide, as they do in production. Not here: emails,
// Google and GitHub sign-in, the bot check and live updates.
import crypto from "node:crypto";
import http from "node:http";

export const PASSWORD = "Browser-tests-1";

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const quote = (name) => `"${name.replaceAll('"', '""')}"`;
const refuse = (status, code, message, details = null) => { throw Object.assign(new Error(message), { status, code, detail: details }); };

/** Splits at commas that are not inside brackets or quotes. */
function split(text) {
  const parts = [""];
  let depth = 0;
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted && char === "(") depth += 1;
    if (!quoted && char === ")") depth -= 1;
    if (char === "," && !depth && !quoted) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

const OPERATORS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };

/** One `column=op.value` as SQL. An operator the app has not used so far is refused, never guessed at. */
function condition(column, expression, values) {
  const negated = expression.startsWith("not.");
  const [, operator, value] = /^([a-z]+)\.(.*)$/s.exec(negated ? expression.slice(4) : expression) ?? refuse(400, "PGRST100", `Unreadable filter: ${expression}`);
  let sql;
  if (operator === "is" && ["null", "true", "false"].includes(value)) sql = `${column} is ${value}`;
  else if (operator === "in") sql = `${column} = any($${values.push(split(value.slice(1, -1)).map((item) => item.replace(/^"(.*)"$/s, "$1")))})`;
  else if (OPERATORS[operator]) sql = `${column} ${OPERATORS[operator]} $${values.push(value)}`;
  else refuse(400, "PGRST100", `The stand-in has no filter "${operator}".`);
  return negated ? `not (${sql})` : sql;
}

export async function startSupabase({ pool, port }) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "tests", alg: "ES256", use: "sig" };
  const { rows: links } = await pool.query(`select conrelid::regclass::text as child, confrelid::regclass::text as parent,
      (select attname from pg_attribute where attrelid = conrelid and attnum = conkey[1])::text as child_column,
      (select attname from pg_attribute where attrelid = confrelid and attnum = confkey[1])::text as parent_column
    from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and cardinality(conkey) = 1`);
  const { rows: functions } = await pool.query(`select p.proname as name, p.proretset or t.typtype = 'c' as gives_rows, p.proargnames as names,
      array(select format_type(oid, null) from unnest(p.proargtypes) with ordinality a(oid, n) order by n) as types
    from pg_proc p join pg_type t on t.oid = p.prorettype where p.pronamespace = 'public'::regnamespace`);

  function sign(claims) {
    const now = Math.floor(Date.now() / 1000);
    const body = `${b64({ alg: "ES256", kid: "tests", typ: "JWT" })}.${b64({ iss: `http://127.0.0.1:${port}/auth/v1`, aud: "authenticated", iat: now, exp: now + 3600, ...claims })}`;
    return `${body}.${crypto.sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  }
  function read(token) {
    const [head, body, signature] = token.split(".");
    if (!signature || !crypto.verify("sha256", Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))) return null;
    const claims = JSON.parse(Buffer.from(body, "base64url"));
    return claims.exp * 1000 > Date.now() ? claims : null;
  }
  const userOf = ({ id, email }) => ({ id, email, aud: "authenticated", role: "authenticated", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" });
  /** The emails sent so far, newest first, each with the one-time token its link carries. */
  const mail = [];
  const send = (type, to, id) => { mail.unshift({ type, to, id, token_hash: `pkce_${crypto.randomBytes(24).toString("hex")}`, spent: false }); };
  /** The passwords people chose here; everyone else has `PASSWORD`. */
  const passwords = new Map();

  function session(user, method = "password") {
    const now = Math.floor(Date.now() / 1000);
    return { access_token: sign({ sub: user.id, email: user.email, role: "authenticated", aal: "aal1", session_id: crypto.randomUUID(), amr: [{ method, timestamp: now }], is_anonymous: false }), token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: b64([user.id, user.email]), user: userOf(user) };
  }

  async function auth(method, path, query, token, body) {
    // Not in Supabase: the inbox, for the tests to read a link from.
    if (path === "/inbox") return [200, mail.filter(({ to }) => to === query.get("to"))];
    if (path === "/.well-known/jwks.json") return [200, { keys: [jwk] }];
    if (path === "/logout") return [204];
    if (path === "/user") {
      const claims = read(token);
      if (claims?.sub && method === "PUT") passwords.set(claims.sub, body.password);
      return claims?.sub ? [200, userOf({ id: claims.sub, email: claims.email })] : [403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT" }];
    }
    if (path === "/token" && query.get("grant_type") === "password") {
      const { rows: [user] } = await pool.query("select id, email from auth.users where lower(email) = lower($1)", [body.email]);
      return user && body.password === (passwords.get(user.id) ?? PASSWORD) ? [200, session(user)] : [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    }
    // With email confirmation on, as in production: a user and no session.
    if (path === "/signup") {
      const id = crypto.randomUUID();
      send("email", body.email, id);
      return [200, { ...userOf({ id, email: body.email }), email_confirmed_at: null }];
    }
    if (path === "/recover") {
      const { rows: [user] } = await pool.query("select id from auth.users where lower(email) = lower($1)", [body.email]);
      if (user) send("recovery", body.email, user.id);
      return [200, {}];
    }
    if (path === "/verify") {
      const letter = mail.find((one) => one.token_hash === body.token_hash && one.type === body.type && !one.spent);
      if (!letter) return [403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" }];
      letter.spent = true;
      if (letter.type === "email") await pool.query("insert into auth.users (id, email) values ($1, $2)", [letter.id, letter.to]);
      return [200, session({ id: letter.id, email: letter.to }, "otp")];
    }
    if (path === "/token" && query.get("grant_type") === "refresh_token") {
      const [id, email] = JSON.parse(Buffer.from(body.refresh_token, "base64url"));
      return [200, session({ id, email })];
    }
    return [404, { msg: "Not part of the stand-in" }];
  }

  /**
   * The columns of a `select=`, with other tables inside it as JSON. `inner` holds
   * the joins that also decide which rows come back, `jobs!inner(...)`. Filters on
   * another table's columns (`jobs.archived_at`) apply inside that table.
   */
  function columns(table, alias, select, filters, values, inner) {
    return split(select).map((item) => {
      const embed = /^([a-z_]+)(!inner)?\((.*)\)$/s.exec(item);
      if (item === "*") return `${alias}.*`;
      if (item === "count") return "count(*)";
      const [column, called] = item.split(":").reverse();
      if (!embed) return `${alias}.${quote(column)}${called ? ` as ${quote(called)}` : ""}`;
      const [, name, isInner, nested] = embed;
      const up = links.filter((link) => link.child === table && link.parent === name);
      const down = links.filter((link) => link.parent === table && link.child === name);
      if (up.length + down.length !== 1) refuse(400, "PGRST201", `${table} and ${name} have ${up.length + down.length} links.`);
      const inside = `${alias}_${name}`;
      const join = up.length ? `${inside}.${quote(up[0].parent_column)} = ${alias}.${quote(up[0].child_column)}` : `${inside}.${quote(down[0].child_column)} = ${alias}.${quote(down[0].parent_column)}`;
      const own = filters.filter(([key]) => key.startsWith(`${name}.`)).map(([key, value]) => [key.slice(name.length + 1), value]);
      const where = () => [join, ...own.map(([key, value]) => condition(`${inside}.${quote(key)}`, value, values))].join(" and ");
      if (isInner) inner.push(`exists (select 1 from public.${quote(name)} ${inside} where ${where()})`);
      const rows = `select ${columns(name, inside, nested, own, values, [])} from public.${quote(name)} ${inside} where ${where()}`;
      return up.length ? `(select row_to_json(x) from (${rows}) x) as ${quote(name)}` : `(select coalesce(json_agg(x), '[]') from (${rows}) x) as ${quote(name)}`;
    }).join(", ");
  }

  async function data(client, method, path, query, headers, body) {
    const prefer = headers.prefer ?? "";
    const single = (headers.accept ?? "").includes("vnd.pgrst.object");
    const answer = (text, extra) => {
      if (!single) return [method === "POST" && !path.startsWith("rpc/") ? 201 : 200, text, extra];
      const rows = JSON.parse(text);
      if (!Array.isArray(rows)) return [200, text, extra];
      return rows.length === 1 ? [200, JSON.stringify(rows[0]), extra] : refuse(406, "PGRST116", "Cannot coerce the result to a single JSON object", `The result contains ${rows.length} rows`);
    };
    const run = async (sql, values) => (await client.query(sql, values)).rows[0].body;

    if (path.startsWith("rpc/")) {
      const name = path.slice(4);
      const given = Object.keys(body ?? {});
      const fn = functions.find((entry) => entry.name === name && given.every((key) => entry.names?.includes(key))) ?? refuse(404, "PGRST202", `No function ${name}(${given.join(", ")})`);
      const args = given.map((key) => `${quote(key)} => $${given.indexOf(key) + 1}::${fn.types[fn.names.indexOf(key)]}`);
      const values = given.map((key) => { const value = body[key]; return value !== null && typeof value === "object" && !Array.isArray(value) ? JSON.stringify(value) : value; });
      const call = `public.${quote(name)}(${args.join(", ")})`;
      return answer(await run(fn.gives_rows ? `select coalesce(json_agg(x), '[]')::text as body from ${call} x` : `select coalesce(to_json(${call}), 'null')::text as body`, values));
    }

    const table = path;
    const values = [];
    const inner = [];
    const filters = [...query].filter(([key]) => !["select", "order", "limit", "offset", "columns", "on_conflict"].includes(key));
    const where = () => {
      const all = [...filters.filter(([key]) => !key.includes(".")).map(([key, value]) => condition(`t.${quote(key)}`, value, values)), ...inner];
      return all.length ? ` where ${all.join(" and ")}` : "";
    };

    if (method === "GET" || method === "HEAD") {
      const list = columns(table, "t", query.get("select") ?? "*", filters, values, inner);
      const from = `from public.${quote(table)} t${where()}`;
      const order = split(query.get("order") ?? "").map((item) => { const [column, ...how] = item.split("."); return `t.${quote(column)} ${how.includes("desc") ? "desc" : "asc"}${how.includes("nullslast") ? " nulls last" : how.includes("nullsfirst") ? " nulls first" : ""}`; });
      const extra = prefer.includes("count=exact") ? { "content-range": `*/${await run(`select count(*)::text as body from (select ${list} ${from}) x`, values)}` } : undefined;
      if (method === "HEAD") return [200, "", extra];
      const rows = `select ${list} ${from}${order.length ? ` order by ${order.join(", ")}` : ""} limit ${Math.min(1000, Number(query.get("limit") ?? 1000))} offset ${Number(query.get("offset") ?? 0)}`;
      return answer(await run(`select coalesce(json_agg(x), '[]')::text as body from (${rows}) x`, values), extra);
    }

    const back = prefer.includes("return=representation");
    const returning = ` returning ${back ? columns(table, "t", query.get("select") ?? "*", [], values, []) : "1"}`;
    let write;
    if (method === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      const names = [...new Set(rows.flatMap(Object.keys))].map(quote);
      const target = split(query.get("on_conflict") ?? "").map(quote);
      const conflict = prefer.includes("resolution=merge-duplicates") ? ` on conflict (${target}) do update set ${names.map((name) => `${name} = excluded.${name}`)}` : "";
      write = `insert into public.${quote(table)} as t (${names}) select ${names} from json_populate_recordset(null::public.${quote(table)}, $${values.push(JSON.stringify(rows))})${conflict}`;
    } else if (method === "PATCH") {
      const names = Object.keys(body).map(quote);
      write = `update public.${quote(table)} t set ${names.map((name) => `${name} = v.${name}`)} from json_populate_record(null::public.${quote(table)}, $${values.push(JSON.stringify(body))}) v${where()}`;
    } else write = `delete from public.${quote(table)} t${where()}`;
    const text = await run(`with x as (${write}${returning}) select coalesce(json_agg(x), '[]')::text as body from x`, values);
    return back ? answer(text) : [method === "POST" ? 201 : 204, ""];
  }

  /** The status PostgREST gives each kind of database error. */
  const statusOf = ({ status, code = "" }) => status ?? (/^PT\d{3}$/.test(code) ? Number(code.slice(2)) : code === "42501" ? 403 : /^2350[35]$/.test(code) ? 409 : code === "42883" || code === "42P01" ? 404 : /^(?:P0001|[2-4]|SH)/.test(code) ? 400 : 500);

  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const url = new URL(request.url, "http://stand-in");
    const cors = { "access-control-allow-origin": request.headers.origin ?? "*", "access-control-allow-headers": request.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const send = (status, body = "", headers = {}) => { response.writeHead(status, { "content-type": "application/json; charset=utf-8", ...cors, ...headers }); response.end(status === 204 ? undefined : typeof body === "string" ? body : JSON.stringify(body)); };
    if (request.method === "OPTIONS") return send(204);
    const token = (request.headers.authorization ?? "").replace(/^Bearer /i, "");
    let client;
    try {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
      if (url.pathname.startsWith("/auth/v1")) return send(...await auth(request.method, url.pathname.slice(8), url.searchParams, token, body));
      if (!url.pathname.startsWith("/rest/v1/")) return send(404, { message: "Not part of the stand-in" });
      const claims = read(token);
      const role = claims ? "authenticated" : (request.headers.apikey ?? "").startsWith("sb_secret") ? "service_role" : "anon";
      client = await pool.connect();
      await client.query("begin");
      await client.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [claims?.sub ?? "", JSON.stringify(claims ?? { role })]);
      await client.query(`set local role ${role}`);
      const answer = await data(client, request.method, url.pathname.slice(9), url.searchParams, request.headers, body);
      await client.query("commit");
      send(...answer);
    } catch (error) {
      await client?.query("rollback").catch(() => {});
      if (statusOf(error) === 500) console.error(`stand-in: ${request.method} ${decodeURIComponent(request.url)}: ${error.message}`);
      send(statusOf(error), { code: error.code ?? "XX000", message: error.message, details: error.detail ?? null, hint: error.hint ?? null });
    } finally {
      client?.release();
    }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  return server;
}
