/** Há um mouse para passar por cima? No toque não há, e as dicas de texto (toque longo) continuam valendo. */
export const CAN_HOVER = typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: hover) and (pointer: fine)").matches);
