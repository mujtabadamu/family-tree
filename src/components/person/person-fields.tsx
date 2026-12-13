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
function DateField({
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
