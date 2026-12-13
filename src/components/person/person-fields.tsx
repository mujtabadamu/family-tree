'use client'

import { useState } from 'react'
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/form'
import { formatDate, normalizeDateInput } from '@/lib/gedcom/dates'

export interface PersonDefaults {
  givenName?: string
  surname?: string
  nickname?: string | null
  prefix?: string | null
  suffix?: string | null
  marriedName?: string | null
  sex?: 'M' | 'F' | 'U'
  isLiving?: boolean
  isPrivate?: boolean
  birthDate?: string | null
  birthPlace?: string | null
  deathDate?: string | null
  deathPlace?: string | null
  photoUrl?: string | null
  notes?: string | null
}

/** Shows how a typed date will be read, e.g. "abt 1950" → "c. 1950". */
export function DateField({
  name,
  label,
  defaultValue,
  error,
}: {
  name: string
  label: string
  defaultValue?: string | null
  error?: string
}) {
  const [value, setValue] = useState(defaultValue ? formatDate(defaultValue) : '')
  const normalized = normalizeDateInput(value)
  const shown = normalized ? formatDate(normalized) : ''
  return (
    <Field
      label={label}
      error={error}
      hint={
        value && shown && shown !== value ? (
          <>
            Saved as <b className="font-medium text-ink-soft">{shown}</b>
          </>
        ) : (
          'e.g. 12 Mar 1950, 1950, abt 1950, before 1900'
        )
      }
    >
      <Input name={name} value={value} onChange={e => setValue(e.target.value)} autoComplete="off" />
    </Field>
  )
}

export function PersonFields({
  defaults = {},
  errors = {},
  fixedSex,
  compact,
}: {
  defaults?: PersonDefaults
  errors?: Record<string, string>
  fixedSex?: 'M' | 'F'
  compact?: boolean
}) {
  const [living, setLiving] = useState(defaults.isLiving ?? true)
  const [more, setMore] = useState(!compact)

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First & middle names" error={errors.givenName}>
          <Input name="givenName" defaultValue={defaults.givenName} autoFocus autoComplete="off" />
        </Field>
        <Field label="Surname">
          <Input name="surname" defaultValue={defaults.surname} autoComplete="off" />
        </Field>
        {!fixedSex ? (
          <Field label="Sex">
            <Select name="sex" defaultValue={defaults.sex ?? 'U'}>
              <option value="M">Male</option>
              <option value="F">Female</option>
              <option value="U">Unknown</option>
            </Select>
          </Field>
        ) : (
          <input type="hidden" name="sex" value={fixedSex} />
        )}
        <Field label="Known as (nickname)">
          <Input name="nickname" defaultValue={defaults.nickname ?? ''} autoComplete="off" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <DateField name="birthDate" label="Birth date" defaultValue={defaults.birthDate} error={errors.birthDate} />
        <Field label="Birth place">
          <Input name="birthPlace" defaultValue={defaults.birthPlace ?? ''} />
        </Field>
      </div>

      <Checkbox
        name="isLiving"
        label="This person is living"
        checked={living}
        onChange={e => setLiving(e.target.checked)}
        hint="Living relatives’ details are hidden from visitors who aren’t signed in."
      />

      {!living && (
        <div className="grid gap-4 sm:grid-cols-2 animate-fade-in">
          <DateField name="deathDate" label="Death date" defaultValue={defaults.deathDate} />
          <Field label="Death place">
            <Input name="deathPlace" defaultValue={defaults.deathPlace ?? ''} />
          </Field>
        </div>
      )}

      {more ? (
        <div className="space-y-4 animate-fade-in">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Title / prefix" hint="e.g. Alhaji, Dr">
              <Input name="prefix" defaultValue={defaults.prefix ?? ''} />
            </Field>
            <Field label="Suffix" hint="e.g. Jr">
              <Input name="suffix" defaultValue={defaults.suffix ?? ''} />
            </Field>
            <Field label="Married surname">
              <Input name="marriedName" defaultValue={defaults.marriedName ?? ''} />
            </Field>
          </div>
          <Field label="Photo address" hint="Paste a link to an image" error={errors.photoUrl}>
            <Input name="photoUrl" type="url" defaultValue={defaults.photoUrl ?? ''} placeholder="https://…" />
          </Field>
          <Field label="Notes & biography">
            <Textarea name="notes" defaultValue={defaults.notes ?? ''} rows={4} />
          </Field>
          <Checkbox
            name="isPrivate"
            defaultChecked={defaults.isPrivate}
            label="Keep private"
            hint="Completely hidden from visitors who aren’t signed in."
          />
        </div>
      ) : (
        <button type="button" onClick={() => setMore(true)} className="text-sm font-medium text-brand hover:underline">
          + More details (title, photo, notes…)
        </button>
      )}
    </div>
  )
}

// ── Compact editor (MyHeritage-style: everything on one screen) ─────────────

export const small = 'h-8 rounded-md px-2.5 text-[13px] shadow-none'
const label = 'block text-xs font-medium text-ink-soft'

export function SmallField({
  label: text,
  error,
  children,
  className,
}: {
  label: string
  error?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={className}>
      <span className={label}>{text}</span>
      <span className="mt-1 block">{children}</span>
      {error && <span className="mt-0.5 block text-[11px] text-danger">{error}</span>}
    </label>
  )
}

/** A date input that only speaks up when it will save something different from what was typed. */
export function SmallDateField({
  name,
  label: text,
  defaultValue,
  error,
}: {
  name: string
  label: string
  defaultValue?: string | null
  error?: string
}) {
  const [value, setValue] = useState(defaultValue ? formatDate(defaultValue) : '')
  const normalized = normalizeDateInput(value)
  const shown = normalized ? formatDate(normalized) : ''
  return (
    <SmallField label={text} error={error}>
      <Input
        name={name}
        value={value}
        onChange={e => setValue(e.target.value)}
        autoComplete="off"
        placeholder="e.g. 12 Mar 1950, abt 1950"
        className={small}
      />
      {value && shown && shown !== value && (
        <span className="mt-0.5 block text-[11px] text-muted">
          Saved as <b className="font-medium text-ink-soft">{shown}</b>
        </span>
      )}
    </SmallField>
  )
}

function Radio({
  name,
  value,
  checked,
  onChange,
  children,
}: {
  name: string
  value: string
  checked: boolean
  onChange: () => void
  children: React.ReactNode
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-ink">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="size-3.5 accent-brand"
      />
      {children}
    </label>
  )
}

/**
 * The person's details laid out to fit one screen: sex as radios, names, birth, living /
 * deceased. Rarely used fields sit behind "Edit more" but stay in the form (just hidden),
 * so saving never wipes them.
 */
export function CompactPersonFields({
  defaults = {},
  errors = {},
  more,
}: {
  defaults?: PersonDefaults
  errors?: Record<string, string>
  more: boolean
}) {
  const [sex, setSex] = useState(defaults.sex ?? 'U')
  const [living, setLiving] = useState(defaults.isLiving ?? true)
  return (
    <div className="space-y-3">
      <div className="flex gap-5">
        {(['M', 'F', 'U'] as const).map(v => (
          <Radio key={v} name="sex" value={v} checked={sex === v} onChange={() => setSex(v)}>
            {v === 'M' ? 'Male' : v === 'F' ? 'Female' : 'Unknown'}
          </Radio>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        <SmallField label="First (and middle) name" error={errors.givenName}>
          <Input name="givenName" defaultValue={defaults.givenName} autoFocus autoComplete="off" className={small} />
        </SmallField>
        <SmallField label="Surname">
          <Input name="surname" defaultValue={defaults.surname} autoComplete="off" className={small} />
        </SmallField>
        <div className="grid grid-cols-2 gap-x-3">
          <SmallField label="Prefix">
            <Input name="prefix" defaultValue={defaults.prefix ?? ''} placeholder="Alhaji, Dr" className={small} />
          </SmallField>
          <SmallField label="Suffix">
            <Input name="suffix" defaultValue={defaults.suffix ?? ''} className={small} />
          </SmallField>
        </div>
        <SmallField label="Married name">
          <Input name="marriedName" defaultValue={defaults.marriedName ?? ''} className={small} />
        </SmallField>
      </div>

      <div className="grid grid-cols-2 gap-x-4 border-t border-line pt-3">
        <SmallDateField
          name="birthDate"
          label="Birth date"
          defaultValue={defaults.birthDate}
          error={errors.birthDate}
        />
        <SmallField label="Birth place">
          <Input name="birthPlace" defaultValue={defaults.birthPlace ?? ''} className={small} />
        </SmallField>
      </div>

      <div className="space-y-2.5 border-t border-line pt-3">
        <div className="flex gap-5">
          <Radio name="lifeStatus" value="living" checked={living} onChange={() => setLiving(true)}>
            Living
          </Radio>
          <Radio name="lifeStatus" value="deceased" checked={!living} onChange={() => setLiving(false)}>
            Deceased
          </Radio>
          {living && <input type="hidden" name="isLiving" value="on" />}
        </div>
        {!living && (
          <div className="grid grid-cols-2 gap-x-4 animate-fade-in">
            <SmallDateField name="deathDate" label="Death date" defaultValue={defaults.deathDate} />
            <SmallField label="Death place">
              <Input name="deathPlace" defaultValue={defaults.deathPlace ?? ''} className={small} />
            </SmallField>
          </div>
        )}
      </div>

      {/* "Edit more": hidden, not removed, so the values are always submitted. */}
      <div hidden={!more} className="space-y-2.5 border-t border-line pt-3">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          <SmallField label="Known as (nickname)">
            <Input name="nickname" defaultValue={defaults.nickname ?? ''} className={small} />
          </SmallField>
          <SmallField label="Photo address" error={errors.photoUrl}>
            <Input
              name="photoUrl"
              type="url"
              defaultValue={defaults.photoUrl ?? ''}
              placeholder="https://…"
              className={small}
            />
          </SmallField>
        </div>
        <SmallField label="Notes & biography">
          <Textarea
            name="notes"
            defaultValue={defaults.notes ?? ''}
            rows={3}
            className="min-h-0 rounded-md px-2.5 py-1.5 text-[13px] shadow-none"
          />
        </SmallField>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            name="isPrivate"
            defaultChecked={defaults.isPrivate}
            className="size-3.5 accent-brand"
          />
          Keep private <span className="text-xs text-muted">— hidden from visitors who aren’t signed in</span>
        </label>
      </div>
    </div>
  )
}
