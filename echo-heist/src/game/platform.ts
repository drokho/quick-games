/**
 * True in the F12 Games build (`vite build --mode pwa`), where there is no store and no ads.
 * There, everything RUN sells or gives for a video is simply free: the prequel, hints,
 * premium echo colors and the "redo" after getting caught.
 */
export const ON_F12 = import.meta.env.MODE === 'pwa';
