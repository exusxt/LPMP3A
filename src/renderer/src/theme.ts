/**
 * Theme registry. The visual language is ported from StreamHarvest's SC64
 * design system, with the CSS variables renamed to --lp-*. Gallery themes keep
 * translucent glass panels; solid themes use opaque cards.
 */

import type { ThemeId } from '../../shared/types'

export type { ThemeId }
export type ThemeVars = Record<string, string>

export const THEME_IDS: ThemeId[] = [
  'gallery',
  'galleryblack',
  'gallerygreen',
  'galleryblue',
  'galleryred',
  'galleryorange',
  'gallerypurple',
  'midnight',
  'ocean',
  'forest',
  'sunset',
  'royal',
  'candy',
  'paper'
]

export const THEME_NAMES: Record<ThemeId, string> = {
  gallery: 'Gallery Glass',
  galleryblack: 'Gallery Black Glass',
  gallerygreen: 'Gallery Green Glass',
  galleryblue: 'Gallery Blue Glass',
  galleryred: 'Gallery Red Glass',
  galleryorange: 'Gallery Orange Glass',
  gallerypurple: 'Gallery Purple Glass',
  midnight: 'Midnight',
  ocean: 'Ocean',
  forest: 'Forest',
  sunset: 'Sunset',
  royal: 'Royal',
  candy: 'Candy',
  paper: 'Paper'
}

type Solid = {
  bg: string
  panel: string
  panel2: string
  deep: string
  border: string
  borderlight: string
  accent: string
  accent2: string
  good: string
  warn: string
  bad: string
  muted: string
  text: string
  glow: string
}

function solid(v: Solid): ThemeVars {
  return {
    '--lp-bg': v.bg,
    '--lp-panel': v.panel,
    '--lp-panel2': v.panel2,
    '--lp-deep': v.deep,
    '--lp-border': v.border,
    '--lp-borderlight': v.borderlight,
    '--lp-accent': v.accent,
    '--lp-accent2': v.accent2,
    '--lp-good': v.good,
    '--lp-warn': v.warn,
    '--lp-bad': v.bad,
    '--lp-muted': v.muted,
    '--lp-text': v.text,
    '--lp-input-bg': v.panel2,
    '--lp-input-text': v.text,
    '--lp-input-placeholder': v.muted,
    '--lp-input-scheme': v.bg === '#f1f5f9' ? 'light' : 'dark',
    '--lp-glow': v.glow
  }
}

function glass(
  panel: string,
  panel2: string,
  deep: string,
  border: string,
  borderlight: string,
  accent: string,
  accent2: string,
  text: string,
  muted: string,
  glow: string,
  overlay: string
): ThemeVars {
  return {
    ...solid({
      bg: '#0b1020',
      panel,
      panel2,
      deep,
      border,
      borderlight,
      accent,
      accent2,
      good: '#34d399',
      warn: '#fbbf24',
      bad: '#f87171',
      muted,
      text,
      glow
    }),
    '--lp-input-bg': deep,
    '--lp-input-text': text,
    '--lp-input-placeholder': muted,
    '--lp-input-scheme': 'dark',
    '--lp-gallery-overlay': overlay
  }
}

export const THEMES: Record<ThemeId, { name: string; vars: ThemeVars }> = {
  gallery: {
    name: 'Gallery Glass',
    vars: glass(
      'rgba(17, 26, 48, 0.68)',
      'rgba(14, 21, 38, 0.60)',
      '#070b16',
      '#223052',
      '#2e3f6b',
      '#38bdf8',
      '#a78bfa',
      '#e2e8f0',
      '#8b98b8',
      '0 0 24px rgba(56, 189, 248, 0.25)',
      'rgba(7, 11, 22, 0.55)'
    )
  },
  galleryblack: {
    name: 'Gallery Black Glass',
    vars: glass(
      'rgba(8, 10, 17, 0.74)',
      'rgba(5, 7, 12, 0.66)',
      '#05070d',
      '#1b2338',
      '#2b3a55',
      '#cbd5e1',
      '#94a3b8',
      '#e2e8f0',
      '#8b98b8',
      '0 0 24px rgba(203, 213, 225, 0.22)',
      'rgba(0, 0, 0, 0.62)'
    )
  },
  gallerygreen: {
    name: 'Gallery Green Glass',
    vars: glass(
      'rgba(12, 30, 22, 0.68)',
      'rgba(9, 24, 17, 0.60)',
      '#04120c',
      '#1e3b2f',
      '#2c5847',
      '#34d399',
      '#a3e635',
      '#e7f5ee',
      '#87a89a',
      '0 0 24px rgba(52, 211, 153, 0.25)',
      'rgba(5, 18, 11, 0.50)'
    )
  },
  galleryblue: {
    name: 'Gallery Blue Glass',
    vars: glass(
      'rgba(13, 24, 46, 0.68)',
      'rgba(10, 19, 37, 0.60)',
      '#04070d',
      '#1e3452',
      '#2b4c7a',
      '#60a5fa',
      '#22d3ee',
      '#e0f2fe',
      '#8aa4c8',
      '0 0 24px rgba(96, 165, 250, 0.25)',
      'rgba(5, 10, 24, 0.50)'
    )
  },
  galleryred: {
    name: 'Gallery Red Glass',
    vars: glass(
      'rgba(38, 16, 20, 0.68)',
      'rgba(30, 12, 15, 0.60)',
      '#170506',
      '#47222a',
      '#66313b',
      '#fb7185',
      '#fbbf24',
      '#fde8ea',
      '#d39aa3',
      '0 0 24px rgba(251, 113, 133, 0.25)',
      'rgba(24, 5, 8, 0.50)'
    )
  },
  galleryorange: {
    name: 'Gallery Orange Glass',
    vars: glass(
      'rgba(40, 24, 12, 0.68)',
      'rgba(32, 18, 9, 0.60)',
      '#180b03',
      '#4a3017',
      '#6b4520',
      '#fb923c',
      '#fbbf24',
      '#fdf0e3',
      '#d3ad92',
      '0 0 24px rgba(251, 146, 60, 0.25)',
      'rgba(26, 11, 3, 0.50)'
    )
  },
  gallerypurple: {
    name: 'Gallery Purple Glass',
    vars: glass(
      'rgba(30, 18, 48, 0.68)',
      'rgba(24, 14, 38, 0.60)',
      '#0f0718',
      '#3a2a55',
      '#553d78',
      '#a78bfa',
      '#f472b6',
      '#f3ecfc',
      '#b5a6d8',
      '0 0 24px rgba(167, 139, 250, 0.25)',
      'rgba(14, 5, 24, 0.50)'
    )
  },
  midnight: {
    name: 'Midnight',
    vars: solid({
      bg: '#0b1020',
      panel: '#111a30',
      panel2: '#0e1526',
      deep: '#070b16',
      border: '#223052',
      borderlight: '#2e3f6b',
      accent: '#38bdf8',
      accent2: '#a78bfa',
      good: '#34d399',
      warn: '#fbbf24',
      bad: '#f87171',
      muted: '#8b98b8',
      text: '#e2e8f0',
      glow: '0 0 24px rgba(56, 189, 248, 0.25)'
    })
  },
  ocean: {
    name: 'Ocean',
    vars: solid({
      bg: '#04141f',
      panel: '#082b3d',
      panel2: '#06212f',
      deep: '#020d14',
      border: '#0e3d56',
      borderlight: '#17567a',
      accent: '#22d3ee',
      accent2: '#60a5fa',
      good: '#34d399',
      warn: '#facc15',
      bad: '#fb7185',
      muted: '#7aa2bb',
      text: '#e0f2fe',
      glow: '0 0 24px rgba(34, 211, 238, 0.25)'
    })
  },
  forest: {
    name: 'Forest',
    vars: solid({
      bg: '#0c1512',
      panel: '#14241d',
      panel2: '#0f1d17',
      deep: '#070d0a',
      border: '#1e3b2f',
      borderlight: '#2c5847',
      accent: '#34d399',
      accent2: '#a3e635',
      good: '#4ade80',
      warn: '#fbbf24',
      bad: '#f87171',
      muted: '#87a89a',
      text: '#e7f5ee',
      glow: '0 0 24px rgba(52, 211, 153, 0.25)'
    })
  },
  sunset: {
    name: 'Sunset',
    vars: solid({
      bg: '#1d0f1e',
      panel: '#2d1530',
      panel2: '#251226',
      deep: '#150a16',
      border: '#47224a',
      borderlight: '#653466',
      accent: '#fb7185',
      accent2: '#fbbf24',
      good: '#4ade80',
      warn: '#fbbf24',
      bad: '#fb7185',
      muted: '#b58ab5',
      text: '#fce7f3',
      glow: '0 0 24px rgba(251, 113, 133, 0.25)'
    })
  },
  royal: {
    name: 'Royal',
    vars: solid({
      bg: '#0d0b21',
      panel: '#171436',
      panel2: '#13102c',
      deep: '#08071a',
      border: '#2a2652',
      borderlight: '#3d3780',
      accent: '#818cf8',
      accent2: '#c084fc',
      good: '#34d399',
      warn: '#fbbf24',
      bad: '#f87171',
      muted: '#9aa3d8',
      text: '#e6e7f5',
      glow: '0 0 24px rgba(129, 140, 248, 0.25)'
    })
  },
  candy: {
    name: 'Candy',
    vars: solid({
      bg: '#1a0b2e',
      panel: '#261040',
      panel2: '#1f0c36',
      deep: '#120623',
      border: '#3d1d63',
      borderlight: '#5b2f8f',
      accent: '#f472b6',
      accent2: '#22d3ee',
      good: '#4ade80',
      warn: '#fbbf24',
      bad: '#fb7185',
      muted: '#c39bd8',
      text: '#fae8ff',
      glow: '0 0 24px rgba(244, 114, 182, 0.28)'
    })
  },
  paper: {
    name: 'Paper',
    vars: solid({
      bg: '#f1f5f9',
      panel: '#ffffff',
      panel2: '#e2e8f0',
      deep: '#cbd5e1',
      border: '#cbd5e1',
      borderlight: '#94a3b8',
      accent: '#2563eb',
      accent2: '#7c3aed',
      good: '#16a34a',
      warn: '#d97706',
      bad: '#dc2626',
      muted: '#64748b',
      text: '#1e293b',
      glow: '0 0 24px rgba(37, 99, 235, 0.18)'
    })
  }
}

export function isGalleryTheme(id: ThemeId): boolean {
  return id.startsWith('gallery')
}

export function applyTheme(id: ThemeId): void {
  const theme = THEMES[id] ?? THEMES.gallery
  for (const [key, value] of Object.entries(theme.vars)) {
    document.documentElement.style.setProperty(key, value)
  }
  document.documentElement.dataset.theme = id
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export { formatBytes, formatDuration } from '../../shared/limits'
