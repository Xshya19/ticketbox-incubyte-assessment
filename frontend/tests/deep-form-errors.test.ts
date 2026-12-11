import { describe, expect, it } from 'vitest'
import { parseApiError } from '../src/utils/formErrors'
import { getApiErrorMessage } from '../src/api/events'

function envelope(
  message: string | undefined,
  details?: Record<string, unknown>,
) {
  return {
    response: {
      data: { error: { code: 'VALIDATION_ERROR', message, details } },
    },
  }
}

describe('parseApiError (deep)', () => {
  it('joins an array of field messages with a space', () => {
    const parsed = parseApiError(
      envelope('Validation failed.', {
        password: ['Too short.', 'Needs a digit.'],
      }),
    )
    expect(parsed).toEqual({
      message: 'Validation failed.',
      fields: { password: 'Too short. Needs a digit.' },
    })
  })

  it('keeps a plain-string field value as-is', () => {
    const parsed = parseApiError(
      envelope('Validation failed.', { code: 'Already taken.' }),
    )
    expect(parsed.fields).toEqual({ code: 'Already taken.' })
  })

  it('maps every field in the details map, not just the first', () => {
    const parsed = parseApiError(
      envelope('Validation failed.', {
        email: ['Enter a valid email address.'],
        full_name: ['This field is required.'],
        date_time: ['Enter a valid date.'],
      }),
    )
    expect(Object.keys(parsed.fields).sort()).toEqual([
      'date_time',
      'email',
      'full_name',
    ])
  })

  it('drops non-string, non-array detail values instead of crashing', () => {
    const parsed = parseApiError(
      envelope('Validation failed.', {
        seats: 5,
        nested: { deep: 'x' },
        email: ['Bad email.'],
      }),
    )
    expect(parsed.fields).toEqual({ email: 'Bad email.' })
  })

  it('handles a missing details map with an empty fields object', () => {
    const parsed = parseApiError(envelope('Something broke.'))
    expect(parsed).toEqual({ message: 'Something broke.', fields: {} })
  })

  it('handles a missing envelope message with the fallback', () => {
    const parsed = parseApiError(envelope(undefined, { email: ['Bad.'] }))
    expect(parsed.message).toBe('Something went wrong. Please try again.')
    expect(parsed.fields).toEqual({ email: 'Bad.' })
  })

  it('handles a response with no error envelope at all', () => {
    const parsed = parseApiError({ response: { data: { ok: false } } })
    expect(parsed).toEqual({
      message: 'Something went wrong. Please try again.',
      fields: {},
    })
  })

  it('a plain Error returns its own message with no fields', () => {
    const parsed = parseApiError(new Error('Network Error'))
    expect(parsed).toEqual({ message: 'Network Error', fields: {} })
  })

  it('a non-object error returns the generic fallback', () => {
    expect(parseApiError('boom')).toEqual({
      message: 'Something went wrong. Please try again.',
      fields: {},
    })
    expect(parseApiError(null)).toEqual({
      message: 'Something went wrong. Please try again.',
      fields: {},
    })
    expect(parseApiError(undefined)).toEqual({
      message: 'Something went wrong. Please try again.',
      fields: {},
    })
  })
})

describe('getApiErrorMessage (deep)', () => {
  it('reads the message out of the envelope', () => {
    expect(
      getApiErrorMessage(envelope('Only 1 seat left for this event.')),
    ).toBe('Only 1 seat left for this event.')
  })

  it('prefers the envelope message over the Error message', () => {
    const err = new Error('Request failed with status code 400') as Error & {
      response: { data: { error: { message: string } } }
    }
    err.response = { data: { error: { message: 'Seats unavailable.' } } }
    expect(getApiErrorMessage(err)).toBe('Seats unavailable.')
  })

  it('falls back to the Error message when there is no envelope', () => {
    expect(getApiErrorMessage(new Error('Network Error'))).toBe(
      'Network Error',
    )
  })

  it('falls back to the generic message for anything else', () => {
    expect(getApiErrorMessage('boom')).toBe(
      'Something went wrong. Please try again.',
    )
    expect(getApiErrorMessage(null)).toBe(
      'Something went wrong. Please try again.',
    )
  })
})
