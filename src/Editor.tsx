import { useEffect, useRef, useState } from "react";
import { Download, Scissors } from "lucide-react";
import { message, vtt } from "./lib";
import { useApp } from "./useRain";
export function Editor({
  subtitles,
  sourceMovie,
}: {
  subtitles: string;
  sourceMovie?: Blob;
}) {
  const { t, notify } = useApp();
  const v = useRef<HTMLVideoElement>(null),
    a = useRef<HTMLAudioElement>(null),
    stop = useRef<() => void>(() => {});
  const [src, video] = useState(""),
    [voice, sound] = useState(""),
    [out, output] = useState(""),
    [cc, sub] = useState(""),
    [start, begin] = useState(0),
    [end, finish] = useState(0),
    [busy, run] = useState(false),
    [ext, format] = useState("");
  useEffect(() => {
    if (sourceMovie) video(URL.createObjectURL(sourceMovie));
  }, [sourceMovie]);
  useEffect(
    () => () => {
      stop.current();
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  useEffect(
    () => () => {
      if (voice) URL.revokeObjectURL(voice);
    },
    [voice],
  );
  useEffect(
    () => () => {
      if (out) URL.revokeObjectURL(out);
    },
    [out],
  );
  useEffect(
    () => () => {
      if (cc) URL.revokeObjectURL(cc);
    },
    [cc],
  );
  function captions(s: string) {
    try {
      sub(
        s ? URL.createObjectURL(new Blob([vtt(s)], { type: "text/vtt" })) : "",
      );
    } catch (e) {
      notify(message(e));
    }
  }
  async function render() {
    const el = v.current!,
      audio = a.current!;
    if (
      !src ||
      !Number.isFinite(el.duration) ||
      start < 0 ||
      end <= start ||
      end > el.duration + 0.01
    ) {
      notify(t("Хугацаагаа шалгана уу.", "Check trim times."));
      return;
    }
    if (!window.MediaRecorder) {
      notify("MediaRecorder unsupported");
      return;
    }
    const mime = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ].find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      notify(t("Хөтөч бичлэг дэмжихгүй байна.", "No supported encoder."));
      return;
    }
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d")!;
    canvas.width = 540;
    canvas.height = 960;
    let frame = 0,
      rec: MediaRecorder | undefined,
      stream: MediaStream | undefined,
      abort = false;
    function done() {
      cancelAnimationFrame(frame);
      el.pause();
      audio.pause();
      if (rec && rec.state !== "inactive") rec.stop();
      stream?.getTracks().forEach((t) => t.stop());
      stop.current = () => {};
      run(false);
    }
    stop.current = () => {
      abort = true;
      done();
    };
    run(true);
    output("");
    try {
      el.currentTime = start;
      audio.currentTime = 0;
      el.playbackRate = 1;
      if (el.seeking)
        await new Promise<void>((resolve) =>
          el.addEventListener("seeked", () => resolve(), { once: true }),
        );
      if (abort) return;
      const scale = Math.max(
          canvas.width / el.videoWidth,
          canvas.height / el.videoHeight,
        ),
        w = el.videoWidth * scale,
        h = el.videoHeight * scale;
      function paint() {
        if (abort) return;
        ctx.drawImage(el, (540 - w) / 2, (960 - h) / 2, w, h);
        const cues = el.textTracks[0]?.activeCues;
        if (cues?.length) {
          const text = (cues[0] as VTTCue).text;
          ctx.fillStyle = "#05060ac9";
          ctx.fillRect(10, 747, 520, 58);
          ctx.fillStyle = "white";
          ctx.textAlign = "center";
          ctx.font = "bold 26px sans-serif";
          ctx.fillText(text.replaceAll("\n", " "), 270, 784, 494);
        }
        if (el.ended || el.currentTime >= end || el.paused) {
          done();
          return;
        }
        frame = requestAnimationFrame(paint);
      }
      stream = canvas.captureStream(25);
      const track = voice ? audio : el;
      if ("captureStream" in track) {
        const media = (
          track as HTMLMediaElement & { captureStream: () => MediaStream }
        ).captureStream();
        for (const item of media.getAudioTracks()) stream.addTrack(item);
      } else
        throw Error(
          t(
            "Дуутай экспортод Chrome эсвэл Edge ашиглана уу.",
            "Use Chrome or Edge for audio export.",
          ),
        );
      const parts: Blob[] = [];
      rec = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 2400000,
      });
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      rec.onstop = () => {
        if (!abort && parts.length) {
          format(mime.startsWith("video/mp4") ? "mp4" : "webm");
          output(
            URL.createObjectURL(new Blob(parts, { type: mime.split(";")[0] })),
          );
        }
      };
      rec.onerror = () => {
        stop.current();
        notify("MediaRecorder error");
      };
      await Promise.all([el.play(), ...(voice ? [audio.play()] : [])]);
      if (abort) {
        done();
        return;
      }
      rec.start(500);
      paint();
    } catch (e) {
      abort = true;
      done();
      notify(message(e));
    }
  }
  return (
    <div className="panel">
      <h3>
        <Scissors /> {t("Босоо видео экспортлох", "Vertical video export")}
      </h3>
      <p>
        {t(
          "Төвөөр нь 9∶16 тайрна. Аудио нэмбэл эх дууг солино. Эвлүүлэг төхөөрөмж дээр бодит хугацаанд хийгдэнэ.",
          "Center crop to 9∶16. Extra audio replaces the original. Keep this window open while exporting.",
        )}
      </p>
      <fieldset disabled={busy}>
        <label>
          {t("Видео файл", "Video file")}
          <input
            type="file"
            accept="video/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                video(URL.createObjectURL(f));
                output("");
                begin(0);
              }
            }}
          />
        </label>
        <div className="pair">
          <label>
            {t("Эхлэх секунд", "Start (s)")}
            <input
              type="number"
              min={0}
              value={start}
              onChange={(e) => begin(+e.target.value)}
            />
          </label>
          <label>
            {t("Дуусах секунд", "End (s)")}
            <input
              type="number"
              min={0}
              value={end}
              onChange={(e) => finish(+e.target.value)}
            />
          </label>
        </div>
        <label>
          {t("Дуу оруулга", "Voice-over")}
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              sound(f ? URL.createObjectURL(f) : "");
            }}
          />
        </label>
        <audio ref={a} src={voice || undefined} controls={!!voice} />
        <label>
          {t("Хадмал", "Captions")}
          <input
            type="file"
            accept=".vtt,.srt"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void f.text().then(captions);
            }}
          />
        </label>
        <div className="row">
          <button
            disabled={!subtitles}
            onClick={() => captions(subtitles)}
            className="secondary small"
          >
            {t("Зохиолын хадмал ашиглах", "Use script captions")}
          </button>
          {cc && (
            <button onClick={() => captions("")}>
              {t("Хадмал арилгах", "Remove subtitles")}
            </button>
          )}
        </div>
      </fieldset>
      <video
        hidden={!src}
        ref={v}
        src={src || undefined}
        controls={!busy}
        playsInline
        onLoadedMetadata={(e) =>
          finish(Math.floor(e.currentTarget.duration * 100) / 100)
        }
      >
        {cc && (
          <track key={cc} default src={cc} kind="subtitles" srcLang="mn" />
        )}
      </video>
      <div className="row">
        {busy ? (
          <button className="secondary" onClick={() => stop.current()}>
            {t("Цуцлах", "Cancel")}
          </button>
        ) : (
          <button
            className="primary"
            disabled={!src}
            onClick={() => void render()}
          >
            {t("Видео үүсгэх", "Export video")}
          </button>
        )}
        {out && (
          <a className="secondary" download={"rainy." + ext} href={out}>
            <Download />
            rainy.{ext}
          </a>
        )}
      </div>
    </div>
  );
}
