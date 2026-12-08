# Spec Delta

## ADDED Requirements

### Requirement: Discard an edit session

While a page is in Edit mode, the header SHALL show a Discard control. Discard
SHALL cancel pending autosave, restore the document exactly as it was when the
edit session began, and return to preview. For a page created during that edit
session, Discard SHALL delete the page and return to the page shown before
creation. A failed restore SHALL keep the editor open and report the failure.

#### Scenario: Discarding edits to an existing page

- **WHEN** an existing page is edited and Discard is activated
- **THEN** the file and editor return to the document present when editing began
  and preview is shown

#### Scenario: Discarding a newly created page

- **WHEN** a page created during the current edit session is discarded
- **THEN** the page is deleted and the previously shown page returns

#### Scenario: Cancelling pending autosave

- **WHEN** Discard is activated while an autosave is pending
- **THEN** the pending document is not written and the baseline is restored

#### Scenario: Keeping the editor on failure

- **WHEN** the baseline cannot be written back
- **THEN** the editor stays open with the current text and a failure banner
  appears

#### Scenario: External change during editing

- **WHEN** the page changed on disk while it was edited and Discard is activated
- **THEN** Discard does not silently overwrite the external change and the
  conflict review remains available
