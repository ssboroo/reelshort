import { useEffect, useState } from "react";
import { Crown, Coins, Wallet } from "lucide-react";
import { db, api, check, message } from "./lib";
import { useApp } from "./useRain";
import products from "./products.json";
type Invoice = {
  id: string;
  amount: number;
  qr: string;
  sandbox: boolean;
  links: { name: string; link: string; description: string }[];
};
type Order = {
  id: string;
  product: string;
  amount: number;
  paid_at: string | null;
  created_at: string;
  invoice: string;
};
export default function Shop() {
  const { user, wallet, t, setAuth, account, notify } = useApp();
  const [bill, set] = useState<Invoice>(),
    [busy, run] = useState(false),
    [orders, items] = useState<Order[]>([]);
  async function refresh() {
    if (user && db)
      try {
        items(
          check(
            await db
              .from("orders")
              .select("id,product,amount,paid_at,created_at,invoice")
              .not("invoice", "is", null)
              .order("created_at", { ascending: false })
              .limit(15),
          ),
        );
      } catch (e) {
        notify(message(e));
      }
  }
  useEffect(() => {
    void refresh();
  }, [user]);
  async function action(product?: string, order?: string) {
    if (!user) {
      setAuth(true);
      return;
    }
    run(true);
    try {
      const data = await api("pay", { product, order });
      if (order) {
        if (data.paid) {
          set(undefined);
          await account();
          notify(t("Төлбөр баталгаажлаа", "Payment confirmed"));
        } else notify(t("Төлбөр хүлээгдэж байна", "Awaiting payment"));
      } else set(data);
      await refresh();
    } catch (e) {
      notify(message(e));
    } finally {
      run(false);
    }
  }
  return (
    <main className="wrap section narrow">
      <h2>
        <Wallet /> {t("Миний хэтэвч", "Wallet")}
      </h2>
      <div className="wallet between">
        <strong>
          {wallet.balance} {t("зоос", "coins")}
        </strong>
        <span>
          {Date.parse(wallet.vip_until) > Date.now()
            ? "VIP · " + new Date(wallet.vip_until).toLocaleDateString()
            : t("Энгийн эрх", "Free")}
        </span>
      </div>
      {!db && (
        <p>
          {t(
            "Төхөөрөмжийн горимд төлбөр авахгүй. Сервертэй холбосны дараа QPay ашиглана.",
            "Purchases are disabled in local mode. Connect the server to use QPay.",
          )}
        </p>
      )}
      {bill ? (
        <div className="panel checkout">
          <h2>
            QPay · {bill.amount.toLocaleString()} ₮{" "}
            {bill.sandbox ? " · SANDBOX" : ""}
          </h2>
          <img
            alt="QPay QR"
            width="224"
            src={"data:image/png;base64," + bill.qr}
          />
          <div className="row">
            {bill.links
              .filter(
                (l) =>
                  /^[a-z][a-z0-9+.-]*:\/\//i.test(l.link) &&
                  !/^(javascript|data|file|vbscript|blob):/i.test(l.link),
              )
              .map((l, i) => (
                <a
                  rel="noreferrer"
                  key={i}
                  className="secondary small"
                  href={l.link}
                >
                  {l.description || l.name}
                </a>
              ))}
          </div>
          <button
            disabled={busy}
            className="primary"
            onClick={() => void action(undefined, bill.id)}
          >
            {t("Төлбөр шалгах", "Check payment")}
          </button>
          <button onClick={() => set(undefined)}>{t("Буцах", "Back")}</button>
        </div>
      ) : (
        [true, false].map((v) => (
          <section key={String(v)}>
            <h3>
              {v ? <Crown /> : <Coins />}{" "}
              {v
                ? t("VIP · Бүх анги", "VIP · All episodes")
                : t("Зоос цэнэглэх", "Top up")}
            </h3>
            <div className="plans">
              {products
                .filter((p) => !!p.days === v)
                .map((p) => (
                  <button
                    key={p.id}
                    className="panel"
                    disabled={!db || busy}
                    onClick={() => void action(p.id)}
                  >
                    <span>{t(p.label, p.en)}</span>
                    <strong>{p.amount.toLocaleString()} ₮</strong>QPay
                  </button>
                ))}
            </div>
          </section>
        ))
      )}
      {orders.length > 0 && (
        <>
          <h3>{t("Гүйлгээний түүх", "Transactions")}</h3>
          {orders.map((o) => (
            <div key={o.id} className="between line">
              <small>
                {new Date(o.created_at).toLocaleString()} · {o.product}
              </small>
              <strong>{o.amount} ₮</strong>
              {o.paid_at ? (
                "✓"
              ) : (
                <button
                  disabled={busy}
                  onClick={() => void action(undefined, o.id)}
                >
                  {t("Шалгах", "Check")}
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </main>
  );
}
