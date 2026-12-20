import { describe, expect, it } from 'vitest'
import {
  Actions as RequestLogsActions,
  FindRecordById,
  Reducer,
} from './request-logs.store'

const records = [
  {
    _id: '1',
    endpoint: '/ping',
    method: 'GET',
    statusCode: 200,
    timeTakenInMilliseconds: 5,
    createdAt: '2024-01-01T00:00:00.000Z',
    input: {},
    output: {},
  },
  {
    _id: '2',
    endpoint: '/users',
    method: 'POST',
    statusCode: 201,
    timeTakenInMilliseconds: 10,
    createdAt: '2024-01-01T00:00:01.000Z',
    input: {},
    output: {},
  },
]

const initialState = Reducer(undefined, { type: '@@INIT' })

describe('request-logs store', () => {
  it('finds records by id', () => {
    expect(FindRecordById(records, '2')?.endpoint).toBe('/users')
    expect(FindRecordById(records, 'missing')).toBeUndefined()
  })

  it('selects a record by id', () => {
    const withRecords = Reducer(
      initialState,
      RequestLogsActions.AddRecords({
        startIndex: 1,
        itemsPerPage: 50,
        totalItems: 2,
        records,
        version: '4.0.1',
      }),
    )

    const selected = Reducer(
      withRecords,
      RequestLogsActions.SetSelectedRecord('1'),
    )

    expect(selected.selectedRecord?._id).toBe('1')
    expect(
      Reducer(withRecords, RequestLogsActions.SetSelectedRecord('missing'))
        .selectedRecord,
    ).toBeNull()
  })

  it('resets to the first page when filters change', () => {
    const state = Reducer(
      {
        ...initialState,
        startIndex: 51,
        itemsPerPage: 50,
        totalItems: 100,
      },
      RequestLogsActions.SetMethodFilterDropdown('POST'),
    )

    expect(state.startIndex).toBe(1)
    expect(state.dropdowns.methodFilter.value).toBe('POST')
  })
})
