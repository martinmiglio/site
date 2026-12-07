import { CONTACT } from '../../data/contact'
import { RESUME_DATA } from '../../data/resume-data'
import {
  groupBadges,
  groupConsecutiveRoles,
  groupSpan,
  type WorkEntry,
  type WorkGroup
} from '../../data/resume-groups'

/**
 * Plain-Markdown renderers for the agent/LLM-facing copies of the site.
 *
 * Everything here is pure: same data in, same string out. The Vite plugin in
 * `vite-plugin.ts` is the only thing that touches the filesystem, so the
 * outputs can be tested without a build and the Worker runtime never renders
 * any of this.
 */

const SITE_URL = 'https://martinmiglio.dev'
export const RESUME_PDF_PATH = '/resume.pdf'

const TAGLINE = 'Full-stack developer building intuitive web applications'

const MONTH_YEAR_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC'
})

/** `YYYY-MM` (or `YYYY`, or `present`) → human-readable label. */
function formatMonthYear(value: string): string {
  if (value === 'present') return 'Present'
  if (/^\d{4}$/.test(value)) return value
  return MONTH_YEAR_FORMAT.format(new Date(value))
}

function dateRange(start: string, end: string): string {
  return `${formatMonthYear(start)} – ${formatMonthYear(end)}`
}

function link(label: string, href: string): string {
  return `[${label}](${href})`
}

/** Quote a frontmatter value only when YAML would otherwise misread it. */
function yamlValue(value: string): string {
  return /[:#"'{}[\],&*!|>%@`]/.test(value) || value.trim() !== value
    ? JSON.stringify(value)
    : value
}

function frontmatter(title: string, description: string): string {
  return [
    '---',
    `title: ${yamlValue(title)}`,
    `description: ${yamlValue(description)}`,
    '---'
  ].join('\n')
}

/** Trim blocks, drop empties, and join with one blank line between them. */
function document(blocks: (string | false | null | undefined)[]): string {
  const body = blocks
    .filter((block): block is string => Boolean(block))
    .map((block) => block.trim())
    .join('\n\n')

  return `${body}\n`
}

function heading(level: number, text: string): string {
  return `${'#'.repeat(level)} ${text}`
}

function bulletList(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join('\n')
}

function contactItems(): string[] {
  return [
    `Email: ${link(CONTACT.email, `mailto:${CONTACT.email}`)}`,
    `GitHub: ${link(CONTACT.github, `https://github.com/${CONTACT.github}`)}`,
    `LinkedIn: ${link(CONTACT.linkedin, `https://www.linkedin.com/in/${CONTACT.linkedin}`)}`,
    `Instagram: ${link(CONTACT.instagram, `https://www.instagram.com/${CONTACT.instagram}`)}`,
    `Bluesky: ${link(CONTACT.bluesky, `https://bsky.app/profile/${CONTACT.bluesky}/`)}`,
    `Website: ${link('martinmiglio.dev', RESUME_DATA.personalWebsiteUrl)}`
  ]
}

function contactSection(): string {
  return [heading(2, 'Contact'), bulletList(contactItems())].join('\n\n')
}

function locationLine(): string {
  return `${link(RESUME_DATA.location, RESUME_DATA.locationLink)} · ${link(
    'martinmiglio.dev',
    RESUME_DATA.personalWebsiteUrl
  )}`
}

function aboutBlock(): string {
  return [RESUME_DATA.about, RESUME_DATA.summary, `Based in ${locationLine()}.`].join('\n\n')
}

/** One role's title, dates, and highlights. */
function roleLine(role: WorkEntry, nested: boolean): string {
  const meta = nested ? [role.title] : [role.title, ...role.badges]
  const title = `**${meta.join(' · ')}** · ${dateRange(role.start, role.end)}`

  if (role.highlights.length === 0) return nested ? `- ${title}` : title

  if (nested) {
    const highlights = role.highlights.map((highlight) => `  - ${highlight}`)
    return [`- ${title}`, ...highlights].join('\n')
  }

  return `${title}\n\n${role.highlights.map((highlight) => `- ${highlight}`).join('\n')}`
}

function workEntry(group: WorkGroup): string {
  const company = heading(3, link(group.company, group.link))

  if (group.roles.length === 1) {
    return [company, roleLine(group.roles[0], false)].join('\n\n')
  }

  const badges = groupBadges(group)
  const roles = group.roles.map((role) => roleLine(role, true)).join('\n')

  return [
    company,
    badges.length > 0 && `*${badges.join(' · ')}* · ${dateRange(...spanArgs(group))}`,
    roles
  ]
    .filter((block): block is string => Boolean(block))
    .join('\n\n')
}

/**
 * `groupSpan` returns an object; `dateRange` takes two strings. Spread through
 * a tuple so the argument order stays explicit at the call site.
 */
function spanArgs(group: WorkGroup): [string, string] {
  const span = groupSpan(group)
  return [span.start, span.end]
}

function workSection(): string {
  const groups = groupConsecutiveRoles(RESUME_DATA.work).map(workEntry)
  return [heading(2, 'Work Experience'), ...groups].join('\n\n')
}

function educationSection(): string {
  const entries = RESUME_DATA.education.map((education) =>
    [
      heading(3, education.school),
      `**${education.degree}** · ${dateRange(education.start, education.end)}`
    ].join('\n\n')
  )

  return [heading(2, 'Education'), ...entries].join('\n\n')
}

function skillsSection(): string {
  const items = RESUME_DATA.skills.map((skill) => `**${skill.label}**: ${skill.details}`)

  return [heading(2, 'Skills'), bulletList(items)].join('\n\n')
}

function projectsSection(): string {
  const entries = RESUME_DATA.projects.map((project) =>
    [
      heading(3, link(project.title, project.link.href)),
      `*${project.techStack.join(' · ')}*`,
      project.description
    ].join('\n\n')
  )

  return [heading(2, 'Projects'), ...entries].join('\n\n')
}

function resumeLink(): string {
  return `Downloadable CV: ${link('resume.pdf', RESUME_PDF_PATH)}`
}

/** `public/index.md` — entry point with the site's tagline and navigation. */
export function renderHome(): string {
  return document([
    frontmatter(
      'Martin Miglio — Full-Stack Developer',
      'Martin Miglio is a full-stack developer building intuitive web applications. Background, experience, and contact details.'
    ),
    heading(1, RESUME_DATA.name),
    TAGLINE,
    bulletList([
      `${link('About', '/about.md')} — background and summary`,
      `${link('Experience', '/cv.md')} — full work history, education, skills, and projects`,
      `Resume (PDF): ${link('resume.pdf', RESUME_PDF_PATH)}`,
      `Complete content: ${link('llms-full.txt', '/llms-full.txt')} — about and CV in a single file`,
      `Index for agents: ${link('llms.txt', '/llms.txt')}`
    ]),
    contactSection()
  ])
}

/** `public/about.md` — bio, summary, location, and links. */
export function renderAbout(): string {
  return document([
    frontmatter('About Martin Miglio', RESUME_DATA.about),
    heading(1, RESUME_DATA.name),
    aboutBlock(),
    [
      heading(2, 'Elsewhere'),
      bulletList([
        `${link('Experience', '/cv.md')} — full work history, education, skills, and projects`,
        `Resume (PDF): ${link('resume.pdf', RESUME_PDF_PATH)}`,
        `Complete content: ${link('llms-full.txt', '/llms-full.txt')}`
      ])
    ].join('\n\n'),
    contactSection()
  ])
}

/** `public/cv.md` — the full CV, roles grouped exactly like the `/cv` page. */
export function renderCv(): string {
  return document([
    frontmatter(
      'Experience — Martin Miglio',
      "Martin Miglio's work experience, education, projects, and skills — the full CV of a full-stack developer."
    ),
    heading(1, RESUME_DATA.name),
    [RESUME_DATA.summary, locationLine(), resumeLink()].join('\n\n'),
    workSection(),
    educationSection(),
    skillsSection(),
    projectsSection(),
    contactSection()
  ])
}

/** `public/llms.txt` — the llms.txt index of the machine-readable copies. */
export function renderLlmsTxt(): string {
  const core = [
    `${link('Home', `${SITE_URL}/index.md`)}: Short introduction, site navigation, and contact details.`,
    `${link('About', `${SITE_URL}/about.md`)}: Background, summary, location, and contact details.`,
    `${link('CV', `${SITE_URL}/cv.md`)}: Full work history, education, skills, and projects.`,
    `${link('Complete content', `${SITE_URL}/llms-full.txt`)}: About and the complete CV in a single file.`,
    `${link('Resume PDF', `${SITE_URL}${RESUME_PDF_PATH}`)}: Downloadable PDF version of the CV.`
  ]

  return document([
    heading(1, RESUME_DATA.name),
    `> ${TAGLINE}.`,
    RESUME_DATA.summary,
    [heading(2, 'Core'), bulletList(core)].join('\n\n'),
    [heading(2, 'Contact'), bulletList(contactItems())].join('\n\n')
  ])
}

/** `public/llms-full.txt` — about plus the full CV, in one file. */
export function renderLlmsFullTxt(): string {
  return document([
    heading(1, `${RESUME_DATA.name} — Complete Content`),
    `> ${TAGLINE}.`,
    aboutBlock(),
    resumeLink(),
    workSection(),
    educationSection(),
    skillsSection(),
    projectsSection(),
    contactSection()
  ])
}

/** The five build-time artifacts, as `public/`-relative file names. */
export const MARKDOWN_OUTPUTS = {
  'index.md': renderHome,
  'about.md': renderAbout,
  'cv.md': renderCv,
  'llms.txt': renderLlmsTxt,
  'llms-full.txt': renderLlmsFullTxt
} as const
