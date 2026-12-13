import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || 'Family Tree'

export function initials(given?: string | null, surname?: string | null): string {
  const a = (given || '').trim()[0] || ''
  const b = (surname || '').trim()[0] || ''
  return (a + b).toUpperCase() || '?'
}

export function plural(n: number, one: string, many = one + 's') {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`
}
