function localPort(value: string | undefined, fallback: number): number {
  const port = Number(value ?? fallback)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`Invalid port for the local TicketBox browser tests: ${value}`)
  }
  return port
}

export const WEB_PORT = localPort(process.env.TICKETBOX_E2E_WEB_PORT, 5173)
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`
export const API_URL = `http://localhost:${localPort(process.env.TICKETBOX_E2E_API_PORT, 8000)}/api`
