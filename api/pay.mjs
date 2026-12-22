import { session, body, endpoint, check, fail, uuid } from "../server/core.mjs";
import { provider } from "../server/qpay.mjs";
import products from "../src/products.json" with { type: "json" };
export default endpoint(async (req) => {
  const callback = new URL(req.url).searchParams.get("callback");
  const { db, user } = await session(req, { callback: !!callback });
  const input = callback ? { order: callback } : await body(req);
  const q = provider();
  if (input.order) {
    if (!uuid(input.order)) fail(400, "Буруу захиалга.");
    const o = check(
      await db.from("orders").select("*").eq("id", input.order).maybeSingle(),
    );
    if (!o || (!callback && o.user_id !== user) || !o.invoice)
      fail(404, "Захиалга олдсонгүй.");
    if (o.paid_at) return { paid: true };
    const payment = await q.verify(o);
    if (!payment) return { paid: false };
    check(
      await db.rpc("settle_order", {
        order_id: o.id,
        invoice_id: o.invoice,
        payment_id: payment,
        amount_paid: o.amount,
      }),
    );
    return { paid: true };
  }
  const p = products.find((v) => v.id === input.product);
  if (!p) fail(400, "Багц сонгоно уу.");
  const recent = check(
    await db
      .from("orders")
      .select("id")
      .eq("user_id", user)
      .gte("created_at", new Date(Date.now() - 60000).toISOString())
      .limit(4),
  );
  if (recent.length >= 4) fail(429, "Минут хүлээгээд дахин оролдоно уу.");
  const order = check(
    await db
      .from("orders")
      .insert({
        user_id: user,
        product: p.id,
        amount: p.amount,
        days: p.days || 0,
        coins: p.coins || 0,
      })
      .select()
      .single(),
  );
  const invoice = await q.create(order);
  if (!invoice.invoice_id || !invoice.qr_image)
    fail(502, "Нэхэмжлэх үүссэнгүй.");
  check(
    await db
      .from("orders")
      .update({ invoice: invoice.invoice_id })
      .eq("id", order.id)
      .select("id")
      .single(),
  );
  return {
    id: order.id,
    qr: invoice.qr_image,
    links: invoice.urls || [],
    amount: p.amount,
    sandbox: q.sandbox,
  };
});
