import { describe, expect, it } from 'vitest'
import { RESUME_DATA } from './resume-data'
import {
  formatMonthYear,
  groupBadges,
  groupConsecutiveRoles,
  groupSpan,
  type WorkEntry
} from './resume-groups'

function role(
  company: string,
  title: string,
  start: string,
  end = 'present',
  badges: readonly string[] = ['Full-time']
): WorkEntry {
  return {
    company,
    link: `https://${company.toLowerCase()}.test`,
    badges,
    title,
    start,
    end,
    highlights: []
  }
}

describe('groupConsecutiveRoles', () => {
  it('keeps every role exactly once and in order', () => {
    const work = [
      role('Acme', 'Engineer', '2020-01', '2021-01'),
      role('Globex', 'Engineer', '2021-02', '2022-01'),
      role('Acme', 'Senior Engineer', '2022-02', '2023-01'),
      role('Acme', 'Staff Engineer', '2023-02')
    ]

    const flattened = groupConsecutiveRoles(work).flatMap((group) => group.roles)

    expect(flattened).toEqual(work)
  })

  it('conjoins a run of adjacent roles at the same company', () => {
    const groups = groupConsecutiveRoles([
      role('Acme', 'Engineer', '2020-01', '2021-01'),
      role('Acme', 'Senior Engineer', '2021-02', '2022-01'),
      role('Acme', 'Staff Engineer', '2022-02')
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0].roles.map((entry) => entry.title)).toEqual([
      'Engineer',
      'Senior Engineer',
      'Staff Engineer'
    ])
  })

  it('does not conjoin a company that is interrupted by another role', () => {
    const groups = groupConsecutiveRoles([
      role('Acme', 'Engineer', '2020-01', '2021-01'),
      role('Globex', 'Engineer', '2021-02', '2022-01'),
      role('Acme', 'Senior Engineer', '2022-02')
    ])

    expect(groups.map((group) => group.roles.map((entry) => entry.title))).toEqual([
      ['Engineer'],
      ['Engineer'],
      ['Senior Engineer']
    ])
  })

  it('keeps every role of the real resume exactly once, in order', () => {
    // Asserts nothing about which roles group together, so this stays green
    // when the resume itself is edited.
    expect(groupConsecutiveRoles(RESUME_DATA.work).flatMap((group) => group.roles)).toEqual(
      RESUME_DATA.work
    )
  })
})

describe('groupBadges', () => {
  it('unions badges across roles and dedupes them in first-seen order', () => {
    const groups = groupConsecutiveRoles([
      role('Acme', 'Engineer', '2020-01', '2021-01', ['Full-time']),
      role('Acme', 'Senior Engineer', '2021-02', 'present', ['Full-time', 'Promoted'])
    ])

    expect(groupBadges(groups[0])).toEqual(['Full-time', 'Promoted'])
  })

  it('returns a copy, so a caller cannot mutate the role data', () => {
    const groups = groupConsecutiveRoles([role('Acme', 'Engineer', '2020-01')])

    groupBadges(groups[0]).push('Injected')

    expect(groups[0].roles[0].badges).toEqual(['Full-time'])
  })
})

describe('groupSpan', () => {
  it.each([
    {
      name: 'a single role',
      work: [role('Acme', 'Engineer', '2020-01', '2021-06')],
      span: { start: '2020-01', end: '2021-06' }
    },
    {
      name: 'roles listed newest first',
      work: [
        role('Acme', 'Senior Engineer', '2021-07', '2023-02'),
        role('Acme', 'Engineer', '2020-01', '2021-06')
      ],
      span: { start: '2020-01', end: '2023-02' }
    },
    {
      name: 'a group containing a current role',
      work: [
        role('Acme', 'Engineer', '2020-01', '2021-06'),
        role('Acme', 'Senior Engineer', '2021-07')
      ],
      span: { start: '2020-01', end: 'present' }
    }
  ])('spans $name', ({ work, span }) => {
    expect(groupSpan(groupConsecutiveRoles(work)[0])).toEqual(span)
  })
})

describe('formatMonthYear', () => {
  it.each([
    ['present', 'Present'],
    ['2023', '2023'],
    ['2026-10', 'October 2026'],
    ['2025-04', 'April 2025']
  ])('formats %s as %s', (value, expected) => {
    expect(formatMonthYear(value)).toBe(expected)
  })
})
