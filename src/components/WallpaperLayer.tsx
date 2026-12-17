"use client";

import { normalizeWallpaperChoice, WALLPAPER_FOCUS } from "@/lib/wallpapers";

export function WallpaperLayer({ choice = 1 }: { choice?: number }) {
  const safeChoice = normalizeWallpaperChoice(choice);
  const pos = WALLPAPER_FOCUS[safeChoice]?.wallpaperPos || "50% 45%";

  return (
    <div className="wallpaper-layer" aria-hidden="true">
      <img
        src={`/wallpapers/jauhar-bg-${safeChoice}.webp`}
        alt=""
        className="wallpaper-img"
        style={{ objectPosition: pos }}
        fetchPriority="high"
        loading="eager"
      />
      <div className="wallpaper-overlay" />
    </div>
  );
}
