import { RESUME_DATA } from '../data/resume-data'
import { groupBadges, groupConsecutiveRoles } from '../data/resume-groups'
import { socialBarData } from '../data/social-bar'

/**
 * View-model passed to the Blood renderer as JSON. Markup lives in
 * `blood-ui/markup/src/markup*.blood`; the resume/social modules remain the single
 * source of truth for content.
 */

const MONTH_YEAR_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC'
})

/** `YYYY-MM` (or `YYYY`, or `present`) → human-readable label. */
export function formatMonthYear(value: string): string {
  if (value === 'present') return 'Present'
  if (/^\d{4}$/.test(value)) return value
  return MONTH_YEAR_FORMAT.format(new Date(value))
}

export type SiteData = {
  name: string
  location: string
  location_link: string
  summary: string
  education: {
    school: string
    degree: string
    start_label: string
    end_label: string
  }[]
  work_groups: {
    company: string
    link: string
    badges: string[]
    roles: {
      title: string
      start_label: string
      end_label: string
      highlights: string[]
    }[]
  }[]
  skills: { label: string; details: string }[]
  projects: {
    title: string
    href: string
    tech_stack: string[]
    description: string
  }[]
  social: { name: string; link: string; icon: string }[]
}

export function buildSiteData(): SiteData {
  return {
    name: RESUME_DATA.name,
    location: RESUME_DATA.location,
    location_link: RESUME_DATA.locationLink,
    summary: RESUME_DATA.summary,
    education: RESUME_DATA.education.map((education) => ({
      school: education.school,
      degree: education.degree,
      start_label: formatMonthYear(education.start),
      end_label: formatMonthYear(education.end)
    })),
    work_groups: groupConsecutiveRoles(RESUME_DATA.work).map((group) => ({
      company: group.company,
      link: group.link,
      badges: groupBadges(group),
      roles: group.roles.map((role) => ({
        title: role.title,
        start_label: formatMonthYear(role.start),
        end_label: formatMonthYear(role.end),
        highlights: [...role.highlights]
      }))
    })),
    skills: RESUME_DATA.skills.map((skill) => ({
      label: skill.label,
      details: skill.details
    })),
    projects: RESUME_DATA.projects.map((project) => ({
      title: project.title,
      href: project.link.href,
      tech_stack: [...project.techStack],
      description: project.description
    })),
    social: socialBarData.map((social) => ({
      name: social.name,
      link: social.link,
      icon: social.icon
    }))
  }
}

let cachedSiteDataJson: string | null = null

export function getSiteDataJson(): string {
  if (cachedSiteDataJson === null) {
    cachedSiteDataJson = JSON.stringify(buildSiteData())
  }
  return cachedSiteDataJson
}
