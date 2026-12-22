import React, { forwardRef, useEffect, useRef } from "react";

/* .m3u8 → hls.js, бусад → шууд <video>. LiveSubtitles-ийн videoRef-тэй нийцнэ. */
export const HlsVideo = forwardRef<
  HTMLVideoElement,
  React.VideoHTMLAttributes<HTMLVideoElement> & { src: string }
>(function HlsVideo({ src, ...rest }, ref) {
  const local = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = local.current;
    if (!v || !src) return;
    if (!/\.m3u8(\?|$)/.test(src)) {
      v.src = src;
      return;
    }
    let hls: { destroy(): void } | null = null,
      dead = false;
    import("hls.js")
      .then(({ default: Hls }) => {
        if (dead) return;
        if (Hls.isSupported()) {
          const h = new Hls({ maxBufferLength: 30 });
          h.on(Hls.Events.ERROR, (_evt, info) => {
            if (info.fatal && !dead) v.dispatchEvent(new Event("error"));
          });
          h.loadSource(src);
          h.attachMedia(v);
          hls = h;
        } else v.src = src;
      })
      .catch(() => {
        if (!dead) v.dispatchEvent(new Event("error"));
      });
    return () => {
      dead = true;
      hls?.destroy();
    };
  }, [src]);
  return (
    <video
      {...rest}
      ref={(node) => {
        local.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
    />
  );
});
