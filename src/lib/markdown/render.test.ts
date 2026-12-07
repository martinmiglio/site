import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { CONTACT } from '../../data/contact'
import { RESUME_DATA } from '../../data/resume-data'
import { groupConsecutiveRoles } from '../../data/resume-groups'
import {
  MARKDOWN_OUTPUTS,
  renderAbout,
  renderCv,
  renderHome,
  renderLlmsFullTxt,
  renderLlmsTxt
} from './render'

const OUTPUTS = {
  'index.md': renderHome,
  'about.md': renderAbout,
  'cv.md': renderCv,
  'llms.txt': renderLlmsTxt,
  'llms-full.txt': renderLlmsFullTxt
} as const

const RENDERED = Object.entries(OUTPUTS).map(([file, render]) => ({ file, text: render() }))

/**
 * Parse frontmatter out of a generated page the way a consumer would: the
 * `---` block at the top, then the Markdown body.
 */
function splitFrontmatter(text: string): { data: unknown; body: string } {
  expect(text.startsWith('---\n')).toBe(true)
  const end = text.indexOf('\n---\n', 4)
  expect(end).toBeGreaterThan(0)
  return { data: parseYaml(text.slice(4, end)), body: text.slice(end + 5) }
}

describe('generated Markdown artifacts', () => {
  it('covers exactly the five published files', () => {
    expect(Object.keys(MARKDOWN_OUTPUTS).sort()).toEqual(Object.keys(OUTPUTS).sort())
  })

  it.each(RENDERED)('$file renders cleanly', ({ text }) => {
    expect(text).not.toContain('undefined')
    expect(text).not.toContain('null')
    expect(text).not.toContain('[object Object]')
    expect(text).not.toContain('\r')
    expect(text).not.toContain('\t')

    // single trailing newline, no trailing whitespace, no stacked blank lines
    expect(text.endsWith('\n')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(false)
    expect(text.split('\n').every((line) => line === line.trimEnd())).toBe(true)
    expect(text).not.toMatch(/\n{3,}/)
  })
})

describe('renderHome', () => {
  const { data, body } = splitFrontmatter(renderHome())

  it('has frontmatter with a title and description', () => {
    expect(data).toMatchObject({ title: expect.stringContaining(RESUME_DATA.name) })
    expect(data).toMatchObject({ description: expect.any(String) })
    expect((data as { description: string }).description.length).toBeGreaterThan(0)
  })

  it('introduces Martin and links the machine-readable copies', () => {
    expect(body).toContain(`# ${RESUME_DATA.name}`)
    expect(body).toContain('Full-stack developer building intuitive web applications')
    for (const href of ['/about.md', '/cv.md', '/resume.pdf', '/llms.txt', '/llms-full.txt']) {
      expect(body).toContain(`(${href})`)
    }
  })

  it('lists contact links', () => {
    expect(body).toContain(CONTACT.email)
    expect(body).toContain(`https://github.com/${CONTACT.github}`)
    expect(body).toContain(`https://www.linkedin.com/in/${CONTACT.linkedin}`)
  })
})

describe('renderAbout', () => {
  const { data, body } = splitFrontmatter(renderAbout())

  it('has frontmatter with a title and description', () => {
    expect(data).toMatchObject({ title: expect.any(String), description: expect.any(String) })
  })

  it('includes the bio, summary, and location', () => {
    expect(body).toContain(RESUME_DATA.about)
    expect(body).toContain(RESUME_DATA.summary)
    expect(body).toContain(RESUME_DATA.location)
  })

  it('links onward to the CV and resume PDF', () => {
    expect(body).toContain('(/cv.md)')
    expect(body).toContain('(/resume.pdf)')
    expect(body).toContain('## Contact')
  })
})

describe('renderCv', () => {
  const { data, body } = splitFrontmatter(renderCv())

  it('has frontmatter with a title and description', () => {
    expect(data).toMatchObject({ title: expect.any(String), description: expect.any(String) })
  })

  it('renders every section', () => {
    for (const section of [
      '## Work Experience',
      '## Education',
      '## Skills',
      '## Projects',
      '## Contact'
    ]) {
      expect(body).toContain(section)
    }
  })

  it('groups consecutive roles under a single company heading', () => {
    const groups = groupConsecutiveRoles(RESUME_DATA.work)

    for (const group of groups) {
      const headings = body.match(new RegExp(`^### \\[${group.company}\\]`, 'gm')) ?? []
      expect(headings).toHaveLength(1)
    }

    expect(body).toContain('### [Vitable Health](https://vitablehealth.com/)')
    expect(body).toContain('Product Engineer II')
    expect(body).toContain('Product Engineer I')
  })

  it('renders every highlight exactly once', () => {
    const highlights = RESUME_DATA.work.flatMap((role) => role.highlights)
    expect(highlights.length).toBeGreaterThan(0)
    for (const highlight of highlights) {
      expect(body.split(highlight)).toHaveLength(2)
    }
  })

  it('renders education, skills, and projects from the shared data', () => {
    for (const education of RESUME_DATA.education) {
      expect(body).toContain(education.school)
      expect(body).toContain(education.degree)
    }
    for (const skill of RESUME_DATA.skills) {
      expect(body).toContain(`${skill.label}**: ${skill.details}`)
    }
    for (const project of RESUME_DATA.projects) {
      expect(body).toContain(`### [${project.title}](${project.link.href})`)
      expect(body).toContain(project.description)
    }
  })

  it('links the downloadable resume', () => {
    expect(body).toContain('(/resume.pdf)')
  })
})

describe('renderLlmsTxt', () => {
  const text = renderLlmsTxt()

  it('follows the llms.txt shape: title, summary, then a link list', () => {
    expect(text.startsWith(`# ${RESUME_DATA.name}\n`)).toBe(true)
    expect(text).toContain('> ')
    expect(text).toContain('## Core')
  })

  it('points at every machine-readable artifact', () => {
    for (const path of ['/index.md', '/about.md', '/cv.md', '/llms-full.txt', '/resume.pdf']) {
      expect(text).toContain(`https://martinmiglio.dev${path})`)
    }
  })
})

describe('renderLlmsFullTxt', () => {
  const text = renderLlmsFullTxt()

  it('combines about and the full CV in one file', () => {
    expect(text.startsWith(`# ${RESUME_DATA.name}`)).toBe(true)
    expect(text).toContain(RESUME_DATA.about)
    expect(text).toContain(RESUME_DATA.summary)
    expect(text).toContain('## Work Experience')
    expect(text).toContain('## Education')
    expect(text).toContain('## Skills')
    expect(text).toContain('## Projects')
    expect(text).toContain('## Contact')
  })

  it('stays plain Markdown without page frontmatter', () => {
    expect(text.startsWith('---\n')).toBe(false)
  })
})
