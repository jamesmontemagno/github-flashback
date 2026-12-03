/** GitHub Linguist colours for the languages we are likely to see. Fallback is Gray 4. */
export const languageColors: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  Java: '#b07219',
  'C#': '#178600',
  'C++': '#f34b7d',
  C: '#555555',
  Go: '#00ADD8',
  Rust: '#dea584',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Dart: '#00B4AB',
  Shell: '#89e051',
  PowerShell: '#012456',
  HTML: '#e34c26',
  CSS: '#563d7c',
  SCSS: '#c6538c',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  'Jupyter Notebook': '#DA5B0B',
  Lua: '#000080',
  Scala: '#c22d40',
  Elixir: '#6e4a7e',
  Haskell: '#5e5086',
  R: '#198CE7',
  'Objective-C': '#438eff',
  Dockerfile: '#384d54',
  Makefile: '#427819',
  HCL: '#844FBA',
  Bicep: '#519aba',
  Astro: '#ff5a03',
  MDX: '#fcb32c',
  Markdown: '#083fa1',
  YAML: '#cb171e',
  Zig: '#ec915c',
  Nix: '#7e7eff',
  Vim: '#199f4b',
  Batchfile: '#C1F12E',
  XSLT: '#EB8CEB',
  Razor: '#512be4',
  'Visual Basic .NET': '#945db7',
  'F#': '#b845fc',
}

export const FALLBACK_LANGUAGE_COLOR = '#909692'

export function languageColor(name: string | null | undefined): string {
  if (!name) return FALLBACK_LANGUAGE_COLOR
  return languageColors[name] ?? FALLBACK_LANGUAGE_COLOR
}
