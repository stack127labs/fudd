import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

/** After any change, refresh everything on screen from the server. */
export function useRefreshAll() {
  const qc = useQueryClient()
  return useCallback(() => qc.invalidateQueries(), [qc])
}
