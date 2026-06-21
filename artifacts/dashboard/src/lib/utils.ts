import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { formatDistanceToNow } from "date-fns"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "N/A"
  if (ms < 1000) return `${ms} ms`
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) {
    const dec = (ms / 1000).toFixed(1)
    return `${dec} s`
  }
  const mins = Math.floor(seconds / 60)
  const remainingSecs = seconds % 60
  return `${mins} min ${remainingSecs} s`
}

export function formatRelativeTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "Never"
  try {
    return formatDistanceToNow(new Date(dateStr), { addSuffix: true })
  } catch (err) {
    return "Invalid date"
  }
}
