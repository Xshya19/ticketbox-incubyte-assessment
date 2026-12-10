import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vitest here does not run with globals, so RTL's automatic cleanup
// is not registered — unmount after every test so renders do not leak
// into the next test's queries.
afterEach(() => {
  cleanup()
})
