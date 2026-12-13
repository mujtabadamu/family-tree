/* eslint-disable @next/next/no-img-element -- photos come from arbitrary hosts (MyHeritage CDN etc.) */
'use client'

import { useState } from 'react'
import { cn, initials } from '@/lib/utils'

const sizes = {
  xs: 'size-7 text-[10px]',
  sm: 'size-9 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-16 text-lg',
  xl: 'size-28 text-3xl',
}

export function Avatar({
  given,
  surname,
  sex,
  photo,
  size = 'md',
  className,
}: {
  given?: string | null
  surname?: string | null
  sex?: 'M' | 'F' | 'U' | string
  photo?: string | null
  size?: keyof typeof sizes
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const tone =
    sex === 'M' ? 'bg-male-soft text-male' : sex === 'F' ? 'bg-female-soft text-female' : 'bg-ink/5 text-ink-soft'
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold',
        sizes[size],
        tone,
        className,
      )}
    >
      {photo && !failed && /^(https?:\/\/|\/)/i.test(photo) ? (
        <img
          src={photo}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        initials(given, surname)
      )}
    </span>
  )
}

/** Neutral portrait placeholder, tinted by sex, for chart cards. */
export function Silhouette({ sex, className }: { sex?: string; className?: string }) {
  const tone =
    sex === 'M' ? 'bg-male-soft text-male/45' : sex === 'F' ? 'bg-female-soft text-female/45' : 'bg-ink/5 text-ink/25'
  return (
    <span className={cn('flex items-end justify-center overflow-hidden', tone, className)} aria-hidden>
      <svg viewBox="0 0 48 48" className="size-[88%]" fill="currentColor">
        {sex === 'F' ? (
          <>
            <path
              d="M24 6c-7.2 0-11 5.6-11 12.4 0 4.6 1.2 9.4-1.6 13.2 3 1.3 6.3 1.6 9 1.3h7.2c2.7.3 6-.1 9-1.3-2.8-3.8-1.6-8.6-1.6-13.2C35 11.6 31.2 6 24 6Z"
              opacity=".55"
            />
            <circle cx="24" cy="19" r="8.2" />
            <path d="M8 48c.6-8.6 7.4-13.6 16-13.6S39.4 39.4 40 48Z" />
          </>
        ) : (
          <>
            <circle cx="24" cy="18" r="8.8" />
            <path d="M6.5 48c.7-9.4 8-15 17.5-15s16.8 5.6 17.5 15Z" />
          </>
        )}
      </svg>
    </span>
  )
}
