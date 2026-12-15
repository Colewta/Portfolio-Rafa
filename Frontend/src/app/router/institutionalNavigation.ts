import { BriefcaseBusiness, Link2, PanelsTopLeft, UserRound } from 'lucide-react'

export const institutionalNavigation = [
  { path: '/admin/profile', label: 'Perfil profissional', icon: UserRound, description: 'Apresentação, contatos públicos e disponibilidade.' },
  { path: '/admin/site', label: 'Conteúdo do site', icon: PanelsTopLeft, description: 'Textos da Home, seções, contato, rodapé e SEO.' },
  { path: '/admin/services', label: 'Serviços', icon: BriefcaseBusiness, description: 'Áreas de atuação, visibilidade e ordem.' },
  { path: '/admin/social-links', label: 'Redes sociais', icon: Link2, description: 'Links profissionais, visibilidade e ordem.' },
] as const
