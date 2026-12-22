import { body, check, endpoint, fail, session, uuid } from "../server/core.mjs";
export function canPlay({
  admin,
  visible,
  coins,
  vip,
  owned,
  now = Date.now(),
}) {
  return !!(
    admin ||
    (visible && (coins === 0 || owned || Date.parse(vip) > now))
  );
}
export default endpoint(async (req) => {
  const { id, review } = await body(req);
  if (!uuid(id)) fail(400, "ID буруу.");
  const { db, user, client } = await session(req, { guest: true });
  const admin = !!client && check(await client.rpc("is_admin"));
  let path;
  if (review) {
    if (!admin) fail(403, "Админ эрх шаардлагатай.");
    path = check(
      await db
        .from("submissions")
        .select("media_path")
        .eq("id", id)
        .maybeSingle(),
    )?.media_path;
  } else {
    const e = check(
      await db
        .from("episodes")
        .select("media_path,coins,series_id,published,series!inner(published)")
        .eq("id", id)
        .maybeSingle(),
    );
    if (!e) fail(404, "Анги олдсонгүй.");
    let vip, owned;
    if (user && e.coins > 0 && !admin) {
      const [w, u, s] = await Promise.all([
        db
          .from("wallets")
          .select("vip_until")
          .eq("user_id", user)
          .maybeSingle(),
        db
          .from("unlocks")
          .select("episode_id")
          .eq("episode_id", id)
          .eq("user_id", user)
          .maybeSingle(),
        db
          .from("series_passes")
          .select("series_id")
          .eq("series_id", e.series_id)
          .eq("user_id", user)
          .maybeSingle(),
      ]);
      vip = check(w)?.vip_until;
      owned = !!(check(u) || check(s));
    }
    if (
      !canPlay({
        admin,
        visible: e.published && e.series.published,
        coins: e.coins,
        vip,
        owned,
      })
    )
      fail(403, "Үзэх эрх шаардлагатай.");
    path = e.media_path;
  }
  if (!path) fail(404, "Видео олдсонгүй.");
  return {
    url: check(
      await db.storage.from("rainy-private").createSignedUrl(path, 900),
    ).signedUrl,
  };
});
