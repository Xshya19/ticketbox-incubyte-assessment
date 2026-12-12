/** Canonical payload used by attendee passes and the admin verifier. */
export function formatTicketCode(bookingId: string): string {
  return `TBX1:${bookingId}`
}
