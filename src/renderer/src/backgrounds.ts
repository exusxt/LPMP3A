/**
 * Gallery Glass background images. Vite imports every file eagerly so the
 * bundled renderer can pick one at random without a runtime file system read.
 */
export const BACKGROUNDS = Object.values(
  import.meta.glob('./assets/backgrounds/*.{png,jpg,jpeg,webp}', { eager: true, import: 'default' })
) as string[]
