import site from '../../content/site.json' with { type: 'json' }

export type SocialIcon = 'mail' | 'linkedin' | 'instagram' | 'bluesky'

export const socialBarData: { name: string; link: string; icon: SocialIcon }[] = site.social.map(
  (social) => ({
    name: social.name,
    link: social.link,
    icon: social.icon as SocialIcon
  })
)
