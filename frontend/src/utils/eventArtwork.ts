/** Category photographs are decorative and make no claim about the venue. */
export function eventArtwork(category: string): string {
  switch (category) {
    case 'concert': return '/concert.webp'
    case 'sports': return '/stadium.webp'
    case 'conference': return '/conference.webp'
    case 'theatre': return '/theater.webp'
    default: return '/culture.webp'
  }
}
