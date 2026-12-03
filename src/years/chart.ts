/** Pure geometry for the "Your years on GitHub" bar chart: no React, no DOM, easy to test. */
import type { YearHistoryEntry } from '../stats/types.ts'

export interface ChartInput {
  /** Oldest first. */
  entries: readonly YearHistoryEntry[]
  width: number
  height: number
  selectedYear: number | null
  /** A year that is still being lived (its bar is drawn hatched). */
  inProgressYear: number | null
}

export interface ChartBar {
  year: number
  total: number
  index: number
  /** Bar box. */
  x: number
  y: number
  width: number
  height: number
  center: number
  /** The whole column the bar sits in (hover target). */
  slotX: number
  slotWidth: number
  isSelected: boolean
  isInProgress: boolean
  isPeak: boolean
  /** Print the value above the bar. */
  showValue: boolean
  /** Text under the bar, or null when this column stays unlabelled to avoid crowding. */
  label: string | null
}

export interface ChartTick {
  value: number
  y: number
  label: string
}

export interface ChartLayout {
  width: number
  height: number
  plot: { left: number; right: number; top: number; bottom: number }
  baseline: number
  axisMax: number
  ticks: ChartTick[]
  bars: ChartBar[]
  slotWidth: number
}

export const MIN_CHART_WIDTH = 240
const MIN_CHART_HEIGHT = 160
/** Room above the plot for the value labels. */
const TOP_PAD = 30
/** Room below the baseline for the year labels. */
const BOTTOM_PAD = 32
const RIGHT_PAD = 6
const MIN_LABEL_GAP = 26
const VALUE_LABEL_GAP = 40

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round = (n: number) => Math.round(n * 100) / 100

/** 0, 1.2k, 12k, 1.2M: short enough for axis ticks and bar labels. */
export function shortNumber(n: number): string {
  const value = Math.max(0, Math.round(n))
  if (value < 1_000) return String(value)
  if (value < 1_000_000) {
    const k = value / 1_000
    return `${k < 100 ? Number(k.toFixed(1)) : Math.round(k)}k`
  }
  return `${Number((value / 1_000_000).toFixed(1))}M`
}

/** Gridline values from 0 up to the first "round" number at or above `max`. Always whole numbers. */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0, 1]
  const top = Math.ceil(max)
  if (top <= target) return Array.from({ length: top + 1 }, (_, i) => i)
  const raw = max / target
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const factor = [1, 2, 2.5, 5, 10].find((f) => normalized <= f && Number.isInteger(f * magnitude)) ?? 10
  const step = factor * magnitude
  const ticks: number[] = []
  for (let i = 0; ; i++) {
    const value = Math.round(i * step)
    ticks.push(value)
    if (value >= max) return ticks
  }
}

/** Full years when the columns are wide, `’19` when they are tight, and every Nth when they are very tight. */
export function yearLabelPlan(slotWidth: number): { style: 'full' | 'short'; step: number } {
  if (slotWidth >= 38) return { style: 'full', step: 1 }
  if (slotWidth >= MIN_LABEL_GAP) return { style: 'short', step: 1 }
  return { style: 'short', step: Math.ceil(MIN_LABEL_GAP / Math.max(slotWidth, 1)) }
}

export function yearLabel(year: number, style: 'full' | 'short'): string {
  return style === 'full' ? String(year) : `’${String(year % 100).padStart(2, '0')}`
}

/** A bar with rounded top corners and a flat base, as an SVG path. `height` 0 gives an empty path. */
export function barPath(x: number, y: number, width: number, height: number, radius = 6): string {
  if (height <= 0 || width <= 0) return ''
  const r = round(Math.min(radius, width / 2, height))
  const [left, top, w, h] = [round(x), round(y), round(width), round(height)]
  return `M${left} ${round(top + h)}V${round(top + r)}a${r} ${r} 0 0 1 ${r} ${-r}H${round(left + w - r)}a${r} ${r} 0 0 1 ${r} ${r}V${round(top + h)}Z`
}

export function peakOf(entries: readonly YearHistoryEntry[]): YearHistoryEntry | null {
  let peak: YearHistoryEntry | null = null
  for (const entry of entries) if (peak === null || entry.total >= peak.total) peak = entry
  return peak
}

export function chartLayout({ entries, width: rawWidth, height: rawHeight, selectedYear, inProgressYear }: ChartInput): ChartLayout {
  const width = Math.max(MIN_CHART_WIDTH, Math.round(rawWidth))
  const height = Math.max(MIN_CHART_HEIGHT, Math.round(rawHeight))
  const maxTotal = entries.reduce((max, entry) => Math.max(max, entry.total), 0)
  const tickValues = niceTicks(maxTotal)
  const axisMax = tickValues[tickValues.length - 1] ?? 1

  const widest = Math.max(...tickValues.map((value) => shortNumber(value).length))
  const left = Math.ceil(widest * 7 + 14)
  const plot = { left, right: width - RIGHT_PAD, top: TOP_PAD, bottom: height - BOTTOM_PAD }
  const plotHeight = plot.bottom - plot.top
  const count = Math.max(1, entries.length)
  const slotWidth = (plot.right - plot.left) / count
  const barWidth = clamp(slotWidth * 0.64, 3, 64)

  const peak = peakOf(entries)
  const peakIndex = peak ? entries.findIndex((entry) => entry.year === peak.year) : -1
  const selectedIndex = entries.findIndex((entry) => entry.year === selectedYear)
  // The runner-up label gives way when it would sit on top of the selected one.
  const peakLabelFits = selectedIndex === -1 || Math.abs(peakIndex - selectedIndex) * slotWidth >= VALUE_LABEL_GAP

  const { style, step } = yearLabelPlan(slotWidth)
  const labelled = new Set<number>()
  for (let i = entries.length - 1; i >= 0; i -= step) labelled.add(i)
  if (selectedIndex !== -1 && !labelled.has(selectedIndex)) {
    const minGap = Math.ceil(MIN_LABEL_GAP / Math.max(slotWidth, 1))
    if ([...labelled].every((i) => Math.abs(i - selectedIndex) >= minGap)) labelled.add(selectedIndex)
  }

  const bars = entries.map<ChartBar>((entry, index) => {
    const barHeight = entry.total <= 0 ? 0 : Math.max(3, (entry.total / axisMax) * plotHeight)
    const slotX = plot.left + index * slotWidth
    const isSelected = index === selectedIndex
    const isPeak = index === peakIndex
    return {
      year: entry.year,
      total: entry.total,
      index,
      x: round(slotX + (slotWidth - barWidth) / 2),
      y: round(plot.bottom - barHeight),
      width: round(barWidth),
      height: round(barHeight),
      center: round(slotX + slotWidth / 2),
      slotX: round(slotX),
      slotWidth: round(slotWidth),
      isSelected,
      isInProgress: entry.year === inProgressYear,
      isPeak,
      showValue: isSelected || (isPeak && peakLabelFits),
      label: labelled.has(index) ? yearLabel(entry.year, style) : null,
    }
  })

  const ticks = tickValues.map<ChartTick>((value) => ({
    value,
    y: round(plot.bottom - (value / axisMax) * plotHeight),
    label: shortNumber(value),
  }))

  return { width, height, plot, baseline: plot.bottom, axisMax, ticks, bars, slotWidth: round(slotWidth) }
}
