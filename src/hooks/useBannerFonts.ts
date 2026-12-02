import { useEffect, useMemo, useState } from 'react';

import { ensureBannerFace, isBannerFaceLoaded, pruneBannerFonts, type CustomFace } from '../services/banners/bannerFonts';
import { resolveBannerDesign, type DesignFontFamily } from '../utils/bannerDesign';
import type { PromoBanner } from '../types/banner.types';

/**
 * Loads the uploaded faces the given banners use and reports which are ready. Slides render each element in
 * its fallback face until its face id is in `loaded`, then swap (one re-render per face, no layout jump
 * beyond the font metrics). `fresh` = the feed was just fetched from the server: only then are unused cached
 * files pruned.
 */
export function useBannerFonts(banners: PromoBanner[], fonts: DesignFontFamily[], fresh: boolean) {
  const faces = useMemo(() => {
    const byId = new Map<string, CustomFace>();
    for (const b of banners) {
      if (!b.design) continue;
      // Width does not affect which faces are used.
      for (const f of resolveBannerDesign(b.design, fonts, 328).customFonts) byId.set(f.variantId, f);
    }
    return [...byId.values()];
  }, [banners, fonts]);

  const key = faces.map((f) => f.variantId).sort().join(',');
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(
    () => new Set(faces.filter((f) => isBannerFaceLoaded(f.variantId)).map((f) => f.variantId)),
  );

  useEffect(() => {
    let alive = true;
    for (const f of faces) {
      ensureBannerFace(f).then((ok) => {
        if (!alive || !ok) return;
        setLoaded((prev) => (prev.has(f.variantId) ? prev : new Set(prev).add(f.variantId)));
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the face ids
  }, [key]);

  useEffect(() => {
    if (!fresh) return;
    const keep = fonts.flatMap((f) => f.variants.filter((v) => v.url).map((v) => v.id));
    pruneBannerFonts(keep);
  }, [fresh, fonts]);

  return loaded;
}
