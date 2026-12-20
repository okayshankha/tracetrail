import React from 'react'
import { render } from '@testing-library/react'
import { Provider } from 'react-redux'
import { expect, test, vi } from 'vitest'
import { store } from './app/store'
import App from './App'

vi.mock('axios', () => ({
  default: vi.fn(async (config: { url?: string }) => {
    if ((config.url ?? '').includes('registry.npmjs.org')) {
      return { status: 200, data: { version: '4.0.1' } }
    }
    return {
      status: 200,
      data: {
        message: 'Requests fetched successfully.',
        version: '4.0.1',
        totalItems: 0,
        startIndex: 1,
        itemsPerPage: 50,
        items: [],
      },
    }
  }),
}))

test('renders the TraceTrail dashboard', () => {
  const { getByText, getByAltText, getAllByText } = render(
    <Provider store={store}>
      <App />
    </Provider>,
  )

  expect(getByAltText('TraceTrail Logo')).toBeInTheDocument()
  expect(getByText('Requests')).toBeInTheDocument()
  expect(getAllByText('Nothing to show here').length).toBeGreaterThanOrEqual(1)
})
