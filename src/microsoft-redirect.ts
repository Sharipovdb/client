import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge'

// Microsoft returns to this page inside the sign-in popup; it hands the answer back to
// the CrewMove window, which then closes the popup.
void broadcastResponseToMainFrame()
