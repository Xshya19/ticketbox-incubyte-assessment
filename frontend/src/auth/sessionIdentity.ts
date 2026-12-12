// The API client reads credentials from shared browser storage. Keep its
// effective identity aligned with the AuthProvider rendered in this tab.
export const sessionIdentity: { current: string | null | undefined } = {
  current: undefined,
}
