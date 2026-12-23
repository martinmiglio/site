import { CONTACT } from './contact'

export type SocialIcon = 'mail' | 'linkedin' | 'instagram' | 'bluesky'

export const socialBarData: { name: string; link: string; icon: SocialIcon }[] = [
  { name: 'Email', link: `mailto:${CONTACT.email}`, icon: 'mail' },
  { name: 'LinkedIn', link: `https://www.linkedin.com/in/${CONTACT.linkedin}`, icon: 'linkedin' },
  {
    name: 'Instagram',
    link: `https://www.instagram.com/${CONTACT.instagram}`,
    icon: 'instagram'
  },
  { name: 'Bluesky', link: `https://bsky.app/profile/${CONTACT.bluesky}/`, icon: 'bluesky' }
]
