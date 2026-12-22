import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const db =
  url && key && !url.includes("YOUR_PROJECT") ? createClient(url, key) : null;
export type Film = {
  id: string;
  title: string;
  description: string;
  poster_url: string;
  genre: string;
  featured: boolean;
  published: boolean;
  source_url?: string;
  episode_count?: number | null;
  first_paid_episode?: number | null;
  episodes: Episode[];
  sample?: boolean;
  created_at?: string;
};
export type Episode = {
  id: string;
  series_id: string;
  title: string;
  number: number;
  coins: number;
  published: boolean;
  video_url?: string;
  media_path?: string;
  captions?: string;
  file?: Blob;
};
function art(i: number, ext: "mp4" | "webp") {
  const name = "/showcase/" + i + "." + ext;
  return (
    (window as Window & { rainyAssets?: Record<string, string> }).rainyAssets?.[
      name
    ] ?? name
  );
}
const stories = [
  [
    "Борооны дараа",
    "Романтик",
    "Таван жилийн дараа нэгэн бороотой орой тэд дахин учрав. Энэ удаа хэн нь ч түрүүлж явахыг хүссэнгүй.",
    "Чи энд хүлээсэн юм уу?",
    "Таван жил. Гэхдээ өнөөдөр л чи ирлээ.",
    "Галт тэрэг арван минутаас хөдөлнө.",
    "Би энэ удаа үлдэнэ.",
  ],
  [
    "Улаан дохио",
    "Триллер",
    "Мөрдөгчийн утсанд маргааш болох хэргийн бичлэг ирнэ. Өөрийнхөө царайг харах хүртлээ тэр итгэсэнгүй.",
    "Бичлэгийн огноог хар.",
    "Гэхдээ маргааш болоогүй шүү дээ.",
    "Энэ хүн чинь…",
    "Би байна.",
  ],
  [
    "Талын салхи",
    "Адал явдал",
    "Өвөөгийн үлдээсэн газрын зураг түүнийг төрсөн нутгийнх нь мартагдсан домог руу хөтөлнө.",
    "Энэ зам хаана хүрдэг вэ?",
    "Зүрх чинь мэднэ, охин минь.",
    "Голын цаана гэрэл аслаа.",
    "Тэр намайг хүлээж байжээ.",
  ],
  [
    "Сүүлчийн буудал",
    "Драм",
    "Өглөөний галт тэргэнд орхисон дэвтрийн сүүлийн хуудсанд түүний нэр бичээстэй байв.",
    "Энэ таны дэвтэр мөн үү?",
    "Би үүнийг арван жилийн өмнө гээсэн.",
    "Та сүүлийн хуудсыг нь үзсэн үү?",
    "Тэнд миний маргааш бий.",
  ],
  [
    "Цасны чимээ",
    "Триллер",
    "Шуургатай шөнө ой дундаас асах хоёр гэрэл. Хот руу буцах цорын ганц зам хаагджээ.",
    "Хөдөлж болохгүй шүү.",
    "Тэр машин биднийг дагаад байна.",
    "Хөдөлгүүрийн чимээ алга.",
    "Гэтэл гэрэл нь улам ойртсоор…",
  ],
  [
    "Ганцхан дуу",
    "Хөгжим",
    "Сүүлчийн тоглолтын үеэр танхимаас хэн ч сонсож байгаагүй дууны эхний мөр эгшиглэнэ.",
    "Энэ дууг хэн ч мэдэхгүй.",
    "Би ганцхан хүнд дуулж өгсөн юм.",
    "Тэгвэл тэр энд байна.",
    "Дахиад нэг удаа дуул.",
  ],
];
export const samples: Film[] = stories.map(
  ([title, genre, description, ...lines], i) => {
    const id = "sample-" + i,
      poster_url = art(i, "webp");
    return {
      id,
      title,
      genre,
      description,
      poster_url,
      featured: i === 0,
      published: true,
      sample: true,
      episodes: [0, 1].map((j) => ({
        id: id + "-" + j,
        number: j + 1,
        series_id: id,
        published: true,
        title: j ? "Хариулт" : "Эхлэл",
        coins: 0,
        video_url: art(i, "mp4"),
        captions: `WEBVTT\n\n00:00:00.200 --> 00:00:03.500\n${title}  ·  ${j + 1}\n\n00:00:04.000 --> 00:00:08.500\n${lines[j * 2]}\n\n00:00:09.000 --> 00:00:14.800\n${lines[j * 2 + 1]}\n`,
      })),
    };
  },
);
export function check<T>(res: {
  data: T;
  error: { message: string } | null;
}): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  return res.data!;
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Алдаа гарлаа.";
}
export function stored<T>(k: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem("rrm:" + k) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(k: string, v: unknown) {
  localStorage.setItem("rrm:" + k, JSON.stringify(v));
}
export async function api(path: string, input: unknown) {
  const session = await db?.auth.getSession(),
    token = session?.data.session?.access_token;
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(40000),
  });
  if (res.ok && res.headers.get("content-type")?.includes("audio/"))
    return await res.blob();
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw new Error("API сервер идэвхгүй байна.");
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Холболт амжилтгүй.");
  return data;
}
export async function localFilms(change?: Film | string): Promise<Film[]> {
  const connection = await new Promise<IDBDatabase>((ok, no) => {
    const open = indexedDB.open("rainy-movie", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("films", { keyPath: "id" });
    open.onsuccess = () => ok(open.result);
    open.onerror = () => no(open.error);
  });
  return new Promise((ok, no) => {
    const tx = connection.transaction("films", "readwrite"),
      store = tx.objectStore("films");
    if (typeof change === "string") store.delete(change);
    else if (change) store.put(change);
    const q = store.getAll();
    tx.oncomplete = () => {
      connection.close();
      ok(q.result.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    };
    tx.onabort = () => {
      connection.close();
      no(tx.error);
    };
  });
}
export function vtt(text: string) {
  const content = text
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/\r/g, "")
    .replace(/(\d\d:\d\d:\d\d),(\d{3})/g, "$1.$2");
  if (!content) return "";
  if (content.length > 90000 || !content.includes("-->"))
    throw new Error("SRT эсвэл WebVTT хадмал сонгоно уу.");
  return content.startsWith("WEBVTT") ? content : "WEBVTT\n\n" + content + "\n";
}
