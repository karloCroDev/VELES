export type ThemeMode = "light" | "dark";
export const THEME_STORAGE_KEY = "veles-theme";

/**
 * Inline <head> script: applies the stored theme before first paint so dark mode never flashes
 * light. Lives outside the "use client" theme-switch module so the root Server Component layout
 * receives the actual string, not a client reference.
 */
export const THEME_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("${THEME_STORAGE_KEY}")==="dark"){document.documentElement.dataset.theme="dark";}}catch(e){}})();`;
