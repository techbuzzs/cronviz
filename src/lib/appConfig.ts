export const themes = {
  "paper-light": "Paper Light",
  "terminal-dark": "Terminal Dark",
  "tactile-pop": "Tactile Pop",
  "editorial-warm": "Editorial Warm",
  "midnight-indigo": "Midnight Indigo",
} as const;

export type Theme = keyof typeof themes;

export const APP_CONFIG = {
  APP_ID: "34",
  APP_SLUG: "cronviz",
  APP_NAME: "Cron Parser & Timezone Schedule",
  APP_SHORT_NAME: "CronViz",
  APP_TAGLINE: "Validate cron expressions and preview ten runs in UTC, India, and US Eastern time.",
  CATEGORY: "dev",
  DEFAULT_THEME: "terminal-dark" as Theme,
};
