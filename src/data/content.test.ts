import { describe, expect, it } from 'vitest'
import site from '../../content/site.json' with { type: 'json' }
import { CONTACT } from './contact'
import { RESUME_DATA } from './resume-data'
import { socialBarData } from './social-bar'

describe('content/site.json', () => {
  it('is the single source for resume, contact and social data', () => {
    expect(RESUME_DATA).toBe(site.resume)
    expect(CONTACT).toBe(site.contact)
    expect(socialBarData).toHaveLength(site.social.length)
  })

  it('keeps social links aligned with contact handles', () => {
    const byName = new Map(socialBarData.map((social) => [social.name, social]))
    expect(byName.get('Email')?.link).toBe(`mailto:${CONTACT.email}`)
    expect(byName.get('LinkedIn')?.link).toBe(`https://www.linkedin.com/in/${CONTACT.linkedin}`)
    expect(byName.get('Instagram')?.link).toBe(`https://www.instagram.com/${CONTACT.instagram}`)
    expect(byName.get('Bluesky')?.link).toBe(`https://bsky.app/profile/${CONTACT.bluesky}/`)
  })

  it('uses known social icon identifiers', () => {
    const icons = new Set(['mail', 'linkedin', 'instagram', 'bluesky'])
    for (const social of socialBarData) expect(icons.has(social.icon)).toBe(true)
  })
})
