import { createClient } from "@supabase/supabase-js";
export function fail(status, message) {
  throw Object.assign(new Error(message), { statusCode: status });
}
export function check(value) {
  if (value.error)
    fail(503, "Сангийн үйлдэл амжилтгүй. Тохиргоогоо шалгана уу.");
  return value.data;
}
export function endpoint(handler) {
  return {
    async fetch(req) {
      try {
        if (
          req.method !== "POST" &&
          !(
            req.method === "GET" &&
            new URL(req.url).searchParams.has("callback")
          )
        )
          fail(405, "POST required");
        const res = await handler(req);
        if (res instanceof Response) return res;
        return Response.json(res, {
          headers: { "Cache-Control": "private, no-store" },
        });
      } catch (e) {
        return Response.json(
          { error: e.statusCode ? e.message : "Серверийн холболт амжилтгүй." },
          {
            status: e.statusCode || 502,
            headers: { "Cache-Control": "no-store" },
          },
        );
      }
    },
  };
}
export async function body(req) {
  if (!req.headers.get("content-type")?.includes("application/json"))
    fail(415, "JSON required");
  const s = await req.text();
  if (s.length > 18000) fail(413, "Хүсэлт хэт том.");
  try {
    let obj = JSON.parse(s);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
  } catch {}
  fail(400, "Буруу хүсэлт.");
}
export async function session(req, { guest = false, callback = false } = {}) {
  const env = process.env,
    url = env.SUPABASE_URL || env.VITE_SUPABASE_URL,
    key = env.SUPABASE_SERVICE_ROLE_KEY;
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token && !guest && !callback) fail(401, "Нэвтэрнэ үү.");
  if (!url || !key) fail(503, "Supabase серверийн тохиргоо дутуу байна.");
  const db = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  if (callback || !token) return { db };
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) fail(401, "Дахин нэвтэрнэ үү.");
  const user = data.user.id;
  const client = createClient(
    url,
    env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY,
    {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false },
    },
  );
  return { user, db, client };
}
export const uuid = (x) =>
  typeof x === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
