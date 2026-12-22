import { useState } from "react";
import { X } from "lucide-react";
import { db } from "./lib";
export function Auth({ close }: { close: () => void }) {
  const [mode, setMode] = useState("email"),
    [value, setValue] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  async function run(google = false) {
    if (!db) {
      setMsg("Бүртгэлийг идэвхжүүлэхийн тулд Supabase тохиргоо шаардлагатай.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      let error;
      if (google) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 10000);
        let response: Response;
        try {
          response = await fetch(
            `${String(import.meta.env.VITE_SUPABASE_URL).replace(/\/$/, "")}/auth/v1/settings`,
            {
              headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
              cache: "no-store",
              signal: controller.signal,
            },
          );
        } catch {
          throw new Error(
            "Нэвтрэх тохиргоог шалгаж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.",
          );
        } finally {
          window.clearTimeout(timeout);
        }
        if (!response.ok)
          throw new Error(
            "Нэвтрэх үйлчилгээний тохиргоог уншиж чадсангүй. Дахин оролдоно уу.",
          );
        const settings = await response.json();
        if (settings?.external?.google !== true) {
          setMode("email");
          setSent(false);
          setValue("");
          setCode("");
          throw new Error(
            "Google нэвтрэлт хараахан идэвхжээгүй байна. Имэйлээр нэвтрэхийг сонгоно уу.",
          );
        }
        const result = await db.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: window.location.origin,
            skipBrowserRedirect: true,
          },
        });
        if (result.error) throw result.error;
        if (!result.data.url)
          throw new Error(
            "Google нэвтрэх холбоос үүссэнгүй. Дахин оролдоно уу.",
          );
        window.location.assign(result.data.url);
        return;
      } else if (mode === "phone") {
        const phone = value.startsWith("+")
          ? value.replace(/\s/g, "")
          : "+976" + value.replace(/\s/g, "");
        if (!/^\+[1-9]\d{7,14}$/.test(phone))
          throw new Error("Утасны дугаараа зөв оруулна уу.");
        if (sent)
          ({ error } = await db.auth.verifyOtp({
            phone,
            token: code,
            type: "sms",
          }));
        else ({ error } = await db.auth.signInWithOtp({ phone }));
      } else
        ({ error } = await db.auth.signInWithOtp({
          email: value,
          options: { emailRedirectTo: window.location.origin },
        }));
      if (error) throw error;
      setSent(true);
      setMsg(
        mode === "email"
          ? "Имэйл рүү нэвтрэх холбоос илгээлээ. Spam хавтсаа мөн шалгана уу."
          : "SMS кодоо оруулна уу.",
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Алдаа гарлаа.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Нэвтрэх"
    >
      <form
        className="auth"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <button
          type="button"
          className="close"
          aria-label="Хаах"
          onClick={close}
        >
          <X />
        </button>
        <img width="46" src="/icon.svg" alt="Rainy" />
        <h2>Таны түүх эндээс эхэлнэ.</h2>
        <p>Нэвтрэх эсвэл шинэ бүртгэл үүсгэх</p>
        <button
          disabled={busy}
          type="button"
          className="google"
          onClick={() => void run(true)}
        >
          G <span>Google-ээр үргэлжлүүлэх</span>
        </button>
        <div className="divider">эсвэл</div>
        <div className="tabs">
          {[
            ["email", "Имэйл"],
            ["phone", "Утасны дугаар"],
          ].map(([m, t]) => (
            <button
              type="button"
              key={m}
              className={m === mode ? "chosen" : ""}
              onClick={() => {
                setMode(m);
                setSent(false);
                setValue("");
                setMsg("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <label>
          {mode === "email" ? "Имэйл хаяг" : "Утасны дугаар (+976)"}
          <input
            required
            autoComplete={mode === "email" ? "email" : "tel"}
            type={mode === "email" ? "email" : "tel"}
            value={value}
            disabled={sent && mode === "phone"}
            placeholder={mode === "email" ? "name@gmail.com" : "99112233"}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {sent && mode === "phone" && (
          <label>
            Баталгаажуулах код
            <input
              required
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        )}
        <button disabled={busy} className="primary full">
          {busy
            ? "Түр хүлээнэ үү…"
            : sent && mode === "phone"
              ? "Баталгаажуулах"
              : "Үргэлжлүүлэх"}
        </button>
        {sent && mode === "phone" && (
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setCode("");
            }}
          >
            Дугаар солих / дахин код авах
          </button>
        )}
        <p role="status">{msg}</p>
        <small>
          Таны хадгалсан кино, үзсэн түүх бүртгэлтэй тань холбогдоно.
        </small>
      </form>
    </div>
  );
}
