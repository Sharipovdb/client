import { useState } from 'react'

import { linkMicrosoftAccount } from './link-microsoft-account'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getErrorMessage } from '@/lib/api-error'

type LinkState = 'idle' | 'linking' | 'linked'

interface MicrosoftLinkDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function MicrosoftLinkDialog({
  open,
  onOpenChange,
}: MicrosoftLinkDialogProps) {
  const [state, setState] = useState<LinkState>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  function changeOpen(nextOpen: boolean) {
    if (!nextOpen) {
      setState('idle')
      setErrorMessage('')
    }

    onOpenChange(nextOpen)
  }

  async function link() {
    setErrorMessage('')
    setState('linking')

    try {
      setState((await linkMicrosoftAccount()) ? 'linked' : 'idle')
    } catch (error) {
      setErrorMessage(
        getErrorMessage(error, 'Could not link the Microsoft account.'),
      )
      setState('idle')
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Link Microsoft account</DialogTitle>
          <DialogDescription>
            After linking you can sign in with your corporate Microsoft account
            instead of the password. Linking another account replaces the
            previous one.
          </DialogDescription>
        </DialogHeader>

        {state === 'linked' && (
          <p className="text-sm font-medium text-foreground">
            Your Microsoft account is linked. Next time choose “Sign in with
            Microsoft”.
          </p>
        )}

        {errorMessage && (
          <p className="text-xs font-medium text-destructive">{errorMessage}</p>
        )}

        <DialogFooter>
          {state === 'linked' ? (
            <Button type="button" onClick={() => changeOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => changeOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={state === 'linking'}
                onClick={link}
              >
                {state === 'linking'
                  ? 'Waiting for Microsoft…'
                  : 'Choose Microsoft account'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
