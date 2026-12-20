import { mdiRotateRight } from '@mdi/js'
import Icon from '@mdi/react'
import { useAppSelector } from '../../app/hooks'
import { Selector as RequestLogsSelector } from '../../store/request-logs.store'
import Api from '../../helpers/api'
import { useState } from 'react'

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS']

export default function Replay() {
  const requestLogs = useAppSelector(RequestLogsSelector)

  const [ApiCallInProgress, SetApiCallInProgress] = useState<boolean>(false)

  const onReplay = async () => {
    const selectedRecord = requestLogs.selectedRecord
    if (!selectedRecord || ApiCallInProgress) {
      return
    }

    const method = selectedRecord.method ?? 'GET'

    if (
      !SAFE_METHODS.includes(method) &&
      !window.confirm(
        `Replay ${method} request to ${selectedRecord.endpoint}? This may have side effects.`,
      )
    ) {
      return
    }

    SetApiCallInProgress(true)
    try {
      let serverBaseURL = requestLogs.baseURL.trim()
      if (serverBaseURL !== '') {
        try {
          serverBaseURL = new URL(requestLogs.baseURL).origin
        } catch {
          serverBaseURL = serverBaseURL.replace(/\/$/, '')
        }
      }

      const input = selectedRecord.input ?? {}

      await Api({
        method,
        endpoint:
          serverBaseURL + '/' + selectedRecord.endpoint.replace(/^\//, ''),
        headers: input.headers,
        payload: input.body,
      })
    } catch (error) {
      console.log(error)
    } finally {
      setTimeout(() => SetApiCallInProgress(false), 500)
    }
  }

  return (
    <div
      className={'btn btn-info p-2'}
      style={{ fontSize: '13px', marginTop: '0.5px' }}
      onClick={onReplay}
    >
      <Icon
        path={mdiRotateRight}
        size={0.6}
        spin={ApiCallInProgress}
        style={{ float: 'left', marginTop: '-1px', marginRight: '1px' }}
      />
      Replay
    </div>
  )
}
