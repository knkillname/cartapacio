/** Startup/open notice presentation helpers for the notebook store. */

import { t } from '../i18n';

type ShowToast = (message: string, options?: { kind?: 'info' | 'error' }) => string;

/** Present one or more open-result notice codes as brief localized toasts. */
export function showNotebookNotices(notices: readonly string[], showToast: ShowToast): void {
  for (const notice of notices) {
    if (notice === 'configured-page-unavailable')
      showToast('Configured initial page was unavailable', { kind: 'error' });
    else if (notice === 'template-unavailable')
      showToast('Page template was unavailable', { kind: 'error' });
    else if (notice === 'create-failed')
      showToast('Could not create the initial page', { kind: 'error' });
    else if (notice === 'configuration-warning')
      showToast('Some notebook settings were ignored', { kind: 'error' });
    else if (notice === 'default-config-failed')
      showToast(t('Could not create the default notebook configuration; opening with defaults'), {
        kind: 'error'
      });
    else if (notice === 'trash-migration-failed')
      showToast(t('Could not migrate some stored Trash entries'), { kind: 'error' });
    else if (notice === 'last-notebook-unavailable')
      showToast(t('Last notebook is unavailable; choose a notebook to continue'), {
        kind: 'error'
      });
  }
}
