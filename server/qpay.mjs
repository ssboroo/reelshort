import { fail } from "./core.mjs";
let cached;
export function receipt(response, amount) {
  const rows = Array.isArray(response?.rows) ? response.rows : [];
  const row = rows.find(
    (r) =>
      r.payment_status === "PAID" &&
      r.payment_currency === "MNT" &&
      Number(r.payment_amount) === amount &&
      String(r.payment_id ?? "").trim(),
  );
  return amount > 0 && row && Number(response.paid_amount) === amount
    ? String(row.payment_id)
    : null;
}
export function provider(env = process.env, send = fetch) {
  const {
    QPAY_CLIENT_ID: id,
    QPAY_CLIENT_SECRET: secret,
    QPAY_INVOICE_CODE: code,
    APP_ORIGIN: origin,
  } = env;
  if (!id || !secret || !code || !/^https:\/\/[a-z\d.-]+$/i.test(origin || ""))
    fail(503, "QPay гэрээний болон серверийн тохиргоо шаардлагатай.");
  const sandbox = env.QPAY_ENV !== "production";
  const base = sandbox
    ? "https://merchant-sandbox.qpay.mn/v2/"
    : "https://merchant.qpay.mn/v2/";
  async function post(route, authorization, data) {
    return send(base + route, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  }
  async function call(route, data, retry = true) {
    if (
      !cached ||
      cached.id !== id ||
      cached.base !== base ||
      cached.expiry < Date.now() + 30000
    ) {
      const auth = await post(
        "auth/token",
        "Basic " + Buffer.from(id + ":" + secret).toString("base64"),
      );
      if (!auth.ok) fail(502, "QPay нэвтрэлт амжилтгүй.");
      const token = await auth.json();
      if (!token.access_token) fail(502, "QPay token missing");
      cached = {
        id,
        base,
        token: token.access_token,
        expiry: Number(token.expires_in || 0) * 1000,
      };
    }
    const result = await post(route, "Bearer " + cached.token, data);
    if ([401, 403].includes(result.status) && retry) {
      cached = null;
      return call(route, data, false);
    }
    if (!result.ok) fail(502, "QPay хүсэлт амжилтгүй.");
    return result.json();
  }
  return {
    sandbox,
    create: (o) =>
      call("invoice", {
        invoice_code: code,
        sender_invoice_no: o.id.replaceAll("-", ""),
        invoice_receiver_code: o.user_id.replaceAll("-", ""),
        invoice_description: "Rainy Reel " + o.product,
        amount: o.amount,
        callback_url: origin + "/api/pay?callback=" + o.id,
        allow_partial: false,
        allow_exceed: false,
      }),
    verify: async (o) =>
      receipt(
        await call("payment/check", {
          object_type: "INVOICE",
          object_id: o.invoice,
          offset: { page_number: 1, page_limit: 100 },
        }),
        o.amount,
      ),
  };
}
