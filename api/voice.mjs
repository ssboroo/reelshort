import { session, body, endpoint, check, fail } from "../server/core.mjs";
export const speech = (text, male) =>
  `<speak version="1.0" xml:lang="mn-MN"><voice xml:lang="mn-MN" name="mn-MN-${male ? "Bataa" : "Yesui"}Neural">${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</voice></speak>`;
export default endpoint(async (req) => {
  const { client } = await session(req);
  const { text, male } = await body(req);
  if (typeof text !== "string" || !text.trim() || text.length > 800)
    fail(400, "1–800 тэмдэгт оруулна уу.");
  const { AZURE_SPEECH_KEY: key, AZURE_SPEECH_REGION: region } = process.env;
  if (!key || !/^[a-z0-9]+$/.test(region || ""))
    fail(503, "Azure Speech тохируулаагүй байна.");
  if (!check(await client.rpc("is_admin")))
    fail(403, "Зөвхөн админ AI дуу үүсгэнэ.");
  if (!check(await client.rpc("claim_subtitle_request")))
    fail(429, "Түр хүлээнэ үү.");
  const res = await fetch(
    "https://" + region + ".tts.speech.microsoft.com/cognitiveservices/v1",
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "RainyReelMovie",
      },
      body: speech(text, male),
      signal: AbortSignal.timeout(22000),
    },
  );
  if (!res.ok) fail(502, "Дуу үүсгэж чадсангүй.");
  return new Response(res.body, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
});
