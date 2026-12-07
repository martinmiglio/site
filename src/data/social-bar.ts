import { Mail } from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'
import {
  BlueskyIcon,
  GithubIcon,
  InstagramIcon,
  LinkedinIcon
} from '@/components/icons/brand-icons'
import { CONTACT } from '@/data/contact'

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

export const socialBarData: { name: string; link: string; icon: IconComponent }[] = [
  { name: 'Github', link: `https://github.com/${CONTACT.github}`, icon: GithubIcon },
  { name: 'Email', link: `mailto:${CONTACT.email}`, icon: Mail },
  { name: 'LinkedIn', link: `https://www.linkedin.com/in/${CONTACT.linkedin}`, icon: LinkedinIcon },
  {
    name: 'Instagram',
    link: `https://www.instagram.com/${CONTACT.instagram}`,
    icon: InstagramIcon
  },
  { name: 'Bluesky', link: `https://bsky.app/profile/${CONTACT.bluesky}/`, icon: BlueskyIcon }
]
