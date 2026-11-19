/** System UI font stack for text drawn into canvas textures (mirrors CSS `--font`). */
export const CANVAS_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Inter", "Segoe UI", Roboto, sans-serif';

/** Rounded variant for large numeric readouts; falls back to CANVAS_FONT off Apple platforms. */
export const CANVAS_FONT_ROUNDED = `ui-rounded, "SF Pro Rounded", ${CANVAS_FONT}`;
