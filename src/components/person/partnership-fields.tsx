'use client'

import { useState } from 'react'
import { Avatar } from '@/components/ui/avatar'
import { Input, Select } from '@/components/ui/form'
import {
  COUPLE_STATUSES,
  STATUS_LABEL,
  asksDivorceDate,
  partnerTitle,
  type PartnershipDefaults,
} from '@/lib/relationship'
import { SmallDateField, SmallField, small } from './person-fields'

/**
 * One block per partner in the edit form, like MyHeritage's: "EX-HUSBAND: MURTALA (ABBA)",
 * the relationship type (which also sets the line on the chart), marriage and divorce.
 */
export function PartnershipFields({
  partnerships,
  errors = {},
}: {
  partnerships: PartnershipDefaults[]
  errors?: Record<string, string>
}) {
  if (!partnerships.length) return null
  return (
    <div className="space-y-3">
      {partnerships.map(p => (
        <Partnership key={p.id} p={p} errors={errors} />
      ))}
    </div>
  )
}

function Partnership({ p, errors }: { p: PartnershipDefaults; errors: Record<string, string> }) {
  const [status, setStatus] = useState(p.status ?? 'married')
  const name = p.partner ? `${p.partner.given} ${p.partner.surname}`.trim() || 'Unknown' : 'Unknown'
  const f = (field: string) => `fam.${p.id}.${field}`
  return (
    <fieldset className="space-y-2.5 border-t border-line pt-3">
      <legend className="sr-only">Relationship with {name}</legend>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
          {partnerTitle(status, p.partner?.sex)}: {name}
        </p>
        {p.partner && (
          <Avatar
            given={p.partner.given}
            surname={p.partner.surname}
            sex={p.partner.sex}
            photo={p.partner.photo}
            size="xs"
          />
        )}
      </div>
      <div className="grid grid-cols-3 gap-x-3 gap-y-2.5">
        <SmallField label="Relationship" error={errors[f('status')]}>
          <Select name={f('status')} value={status} onChange={e => setStatus(e.target.value)} className={small}>
            {COUPLE_STATUSES.map(s => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </SmallField>
        <SmallDateField
          name={f('marriageDate')}
          label="Marriage date"
          defaultValue={p.marriageDate}
          error={errors[f('marriageDate')]}
        />
        <SmallField label="Marriage place" error={errors[f('marriagePlace')]}>
          <Input name={f('marriagePlace')} defaultValue={p.marriagePlace ?? ''} autoComplete="off" className={small} />
        </SmallField>
        {asksDivorceDate(status) && (
          <SmallDateField
            name={f('divorceDate')}
            label={
              status === 'annulled' ? 'Annulment date' : status === 'separated' ? 'Separation date' : 'Divorce date'
            }
            defaultValue={p.divorceDate}
            error={errors[f('divorceDate')]}
          />
        )}
      </div>
    </fieldset>
  )
}
