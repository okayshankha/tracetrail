import _ from 'lodash'
import axios from 'axios'

export default async function Api(_params: {
  method?: string
  endpoint: string
  payload?: any
  headers?: any
  params?: any
}) {
  const ALLOWED_HEADERS = [
    'accept',
    'accept-language',
    'authorization',
    'cache-control',
    'content-type',
    'if-match',
    'if-modified-since',
    'if-none-match',
    'if-unmodified-since',
    'x-requested-with',
    'x-csrf-token',
  ]

  const {
    method = 'GET',
    endpoint,
    payload,
    headers = null,
    params = null,
  } = _params

  const effectiveHeaders: { [key: string]: string } = {}
  if (headers) {
    for (const key in headers) {
      if (ALLOWED_HEADERS.includes(key.toLowerCase())) {
        effectiveHeaders[key] = headers[key]
      }
    }
  }

  try {
    const response = await axios(
      _.omitBy(
        {
          referrerPolicy: '',
          headers: effectiveHeaders,
          method: method.toLocaleUpperCase(),
          url: endpoint,
          data: payload,
          params,
        },
        _.isNil,
      ),
    )

    return {
      statusCode: response.status,
      ...(response?.data ?? {}),
    }
  } catch (error: any) {
    const response = error?.response
    if (response) {
      return {
        statusCode: response.status,
        ...(response.data ?? {}),
      }
    }
    return {
      statusCode: 0,
      message: error?.message ?? 'Network error',
    }
  }
}
