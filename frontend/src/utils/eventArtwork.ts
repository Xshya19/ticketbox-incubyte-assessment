/** Category photographs are decorative and make no claim about the venue. */
export function eventArtwork(category: string): string {
  switch (category) {
    case 'concert': return `${import.meta.env.BASE_URL}concert.webp`
    case 'sports': return `${import.meta.env.BASE_URL}stadium.webp`
    case 'conference': return `${import.meta.env.BASE_URL}conference.webp`
    case 'theatre': return `${import.meta.env.BASE_URL}theater.webp`
    default: return `${import.meta.env.BASE_URL}culture.webp`
  }
}
