import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { canPlay } from "../api/play.mjs";
import pay from "../api/pay.mjs";
import { speech } from "../api/voice.mjs";
import { provider, receipt } from "../server/qpay.mjs";
test("protected playback fails closed", () => {
  assert(!canPlay({ visible: true, coins: 3, vip: "2001-01-01" }));
  assert(!canPlay({ visible: false, coins: 0, owned: true }));
  assert(canPlay({ visible: true, coins: 2, owned: true }));
  assert(canPlay({ visible: true, coins: 0 }));
  assert(canPlay({ visible: true, coins: 1, vip: "2100-01-01" }));
  assert.match(speech("<tag>&", true), /&lt;tag&gt;&amp;/);
});
test("QPay validates full MNT receipt, keeps invoice identity and refreshes expired token once", async () => {
  assert.equal(
    (
      await pay.fetch(
        new Request("https://example.org/api/pay", { method: "POST" }),
      )
    ).status,
    401,
  );
  const r = {
    payment_id: "34",
    payment_currency: "MNT",
    payment_status: "PAID",
    payment_amount: "3900.00",
  };
  for (const patch of [
    { payment_id: "" },
    { payment_currency: "USD" },
    { payment_amount: 3901 },
    { payment_status: "CANCELLED" },
  ])
    assert.equal(
      receipt({ paid_amount: 3900, rows: [{ ...r, ...patch }] }, 3900),
      null,
    );
  const calls = [];
  const api = provider(
    {
      QPAY_CLIENT_ID: "demo",
      QPAY_CLIENT_SECRET: "test",
      QPAY_INVOICE_CODE: "test",
      APP_ORIGIN: "https://example.org",
    },
    async (url, options) => {
      calls.push(url);
      if (url.endsWith("/token"))
        return Response.json({ access_token: "token", expires_in: 4102444800 });
      if (calls.length === 2) return new Response("", { status: 401 });
      assert.equal(JSON.parse(options.body).object_id, "the-invoice");
      return Response.json({ paid_amount: 3900, rows: [r] });
    },
  );
  assert.equal(
    await api.verify({ invoice: "the-invoice", amount: 3900 }),
    "34",
  );
  assert.equal(calls.length, 4);
});
test("Postgres migrations, tenant isolation, moderation and atomic settlement", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = (sql) => db.exec(sql),
    one = async (q) => (await db.query(q)).rows[0];
  const u = "00000000-0000-4000-8000-000000000001",
    a = "00000000-0000-4000-8000-000000000002",
    path = u + "/" + a + ".mp4";
  await exec(`create role authenticated;create role anon;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values('${u}'),('${a}');
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
 create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);grant usage on schema auth to authenticated,anon;`);
  for (const file of [
    "schema.sql",
    ...readdirSync("supabase/migrations")
      .sort()
      .map((x) => "migrations/" + x),
  ])
    await exec(readFileSync("supabase/" + file, "utf8"));
  await exec(`insert into public.admins values('${a}');insert into storage.objects values('rainy-private','${path}');
 set role authenticated; set test.uid='${u}';insert into submissions(title,genre,description,poster_url,episode_title,number,media_path,coins) values('Film','Drama','','https://example.org/poster','One',1,'${path}',2);`);
  const sid = (await one("select id from submissions")).id;
  await assert.rejects(exec(`select review_submission('${sid}',true)`));
  await assert.rejects(
    exec(`insert into wallets(user_id,balance) values('${u}',99)`),
  );
  await assert.rejects(exec("select rainy_stats()"));
  await exec(`set test.uid='${a}';select review_submission('${sid}',true);`);
  const ep = await one("select * from episodes");
  assert.equal(ep.video_url, null);
  await assert.rejects(
    exec(
      `update episodes set media_path=null,video_url='https://example.org/file'`,
    ),
  );
  await exec(
    `reset role;insert into orders(user_id,product,amount,coins,invoice) values ('${u}','pack',5000,55,'q1')`,
  );
  const id = (await one("select id from orders")).id;
  const settle = `select settle_order('${id}','q1','ref',5000)`;
  await exec(`set role authenticated;set test.uid='${u}'`);
  await assert.rejects(exec(settle));
  await exec("reset role");
  await assert.rejects(exec(settle.replace("5000)", "42)")));
  await exec(`${settle};${settle};set role authenticated;`);
  assert.equal((await one("select * from wallets")).balance, 55);
  const unlock = `select unlock_content('${ep.id}')`;
  await exec(`${unlock};${unlock};select unlock_content('${ep.id}',true);`);
  assert.equal((await one("select * from wallets")).balance, 4);
  await exec(`set test.uid='${a}'`);
  assert.equal(await one("select * from wallets"), undefined);
  await exec(
    `reset role;insert into wallets(user_id) values('${a}');set role authenticated;`,
  );
  await assert.rejects(exec(unlock));
  assert.equal(await one("select * from unlocks"), undefined);
  assert.equal((await one("select rainy_stats() as stats")).stats.income, 5000);
  await exec(
    `reset role;insert into orders(user_id,product,amount,days,invoice) values ('${u}','week',3900,7,'q2'),('${u}','week',3900,7,'q3');`,
  );
  await exec(
    "select settle_order(id,invoice,'other'||invoice,amount) from orders where product='week'",
  );
  const vip = await one(
    `select balance,vip_until between now()+interval '13 days' and now()+interval '15 days' as valid from wallets where user_id='${u}'`,
  );
  assert.equal(vip.valid, true);
  assert.equal(vip.balance, 4);
});
