export const WALLPAPER_IDS = [1, 2, 3, 4, 5] as const;

export const WALLPAPER_FOCUS: Record<number, { wallpaperPos: string; thumbPos: string }> = {
  1: { wallpaperPos: "57% 46%", thumbPos: "57% 52%" },
  2: { wallpaperPos: "51% 45%", thumbPos: "51% 50%" },
  3: { wallpaperPos: "56% 46%", thumbPos: "56% 50%" },
  4: { wallpaperPos: "49% 32%", thumbPos: "49% 34%" },
  5: { wallpaperPos: "48% 48%", thumbPos: "48% 52%" },
};

export function normalizeWallpaperChoice(choice: number | undefined | null): number {
  const n = Number(choice);
  if (n >= 1 && n <= 5) return n;
  return 1;
}
