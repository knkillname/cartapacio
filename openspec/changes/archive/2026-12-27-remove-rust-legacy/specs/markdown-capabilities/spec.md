# Spec Delta

## MODIFIED Requirements

### Requirement: Capability authoring workflow is documented
Project documentation MUST explain how to add a capability by creating a UI-independent module, exposing its descriptor, registering it in the static list, declaring contributions, and adding unit tests for its core behavior without depending on Electron, Vue, or DOM APIs.

#### Scenario: Contributor finds the extension workflow
- **WHEN** a contributor reads the project documentation for adding Markdown capabilities
- **THEN** they find the registry location, descriptor and contribution contract, Notebook Settings row generation behavior, testing expectations, and the rule against Electron, Vue, or DOM dependencies in core capability modules
