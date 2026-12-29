---
mime: application/x-cartapacio-note
title: Translation Glossary
created: 2026-12-18T23:50:00+00:00
updated: 2026-12-29T14:00:00+00:00
tags:
  - documentation
  - development
  - i18n
---

# Translation Glossary

Use this glossary to keep Cartapacio terminology consistent across Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`). The English source strings in `po/cartapacio.pot` are canonical; translations should preserve their meaning, tone, and complete-message structure rather than translating individual words in isolation.

## Core product terms

| English source term | Spanish (`es`) | French (`fr`) | German (`de`) | Brazilian Portuguese (`pt_BR`) | Italian (`it`) |
| --- | --- | --- | --- | --- | --- |
| Notebook | Cuaderno | Carnet | Notizbuch | Caderno | Taccuino |
| Personal desktop wiki | Wiki personal de escritorio | Wiki personnel de bureau | Persönliches Desktop-Wiki | Wiki pessoal de desktop | Wiki personale desktop |
| Page | Página | Page | Seite | Página | Pagina |
| Read view | vista de lectura | vue Lecture | Leseansicht | visualização de leitura | vista di lettura |
| Edit view | vista de edición | vue Modification | Bearbeitungsansicht | visualização de edição | vista di modifica |
| Resource | Recurso | Ressource | Ressource | Recurso | Risorsa |
| Capability | Capacidad | Capacité | Funktion | Capacidade | Funzionalità |
| Plugin | Complemento | Extension | Plug-in | Complemento | Estensione |
| Task | Tarea | Tâche | Aufgabe | Tarefa | Attività |
| Journal | Diario | Journal | Journal | Diário | Diario |
| Properties | Propiedades | Propriétés | Eigenschaften | Propriedades | Proprietà |
| Table of Contents | Índice | Table des matières | Inhaltsverzeichnis | Índice | Indice |
| Tables | Tablas | Tableaux | Tabellen | Tabelas | Tabelle |
| Page Information | Información de la página | Informations sur la page | Seiteninformationen | Informações da página | Informazioni pagina |
| Title | Título | Titre | Titel | Título | Titolo |
| Path | Ruta | Chemin | Pfad | Caminho | Percorso |
| Tags | Etiquetas | Étiquettes | Schlagwörter | Etiquetas | Etichette |
| Created | Creado | Créé | Erstellt | Criado | Creato |
| Updated | Actualizado | Mis à jour | Aktualisiert | Atualizado | Aggiornato |
| Headings | Encabezados | Titres | Überschriften | Cabeçalhos | Intestazioni |
| Words | Palabras | Mots | Wörter | Palavras | Parole |
| Notebook Settings | Configuración del cuaderno | Paramètres du carnet | Notizbuch-Einstellungen | Configurações do caderno | Impostazioni taccuino |
| Color Theme | Tema de color | Thème de couleur | Farbschema | Tema de cores | Tema di colore |
| Automatic | Automático | Automatique | Automatisch | Automático | Automatico |

### Interface and workspace terms

| English source term | Spanish (`es`) | French (`fr`) | German (`de`) | Brazilian Portuguese (`pt_BR`) | Italian (`it`) |
| --- | --- | --- | --- | --- | --- |
| Resource Explorer | Explorador de recursos | Explorateur de ressources | Ressourcen-Explorer | Explorador de recursos | Esploratore risorse |
| Journal Folder | Carpeta del diario | Dossier du journal | Journalordner | Pasta do diário | Cartella del diario |
| Page Template | Plantilla de página | Modèle de page | Seitenvorlage | Modelo de página | Modello di pagina |
| Ignored Folder | Carpeta ignorada | Dossier ignoré | Ignorierter Ordner | Pasta ignorada | Cartella ignorata |
| Ignored Folders | Carpetas ignoradas | Dossiers ignorés | Ignorierte Ordner | Pastas ignoradas | Cartelle ignorate |
| Draft | Borrador | Brouillon | Entwurf | Rascunho | Bozza |
| Initial page | Página inicial | Page initiale | Anfangsseite | Página inicial | Pagina iniziale |
| Pending Tasks | Tareas pendientes | Tâches en attente | Ausstehende Aufgaben | Tarefas pendentes | Attività in sospeso |
| Page Facts | Datos de la página | Données de la page | Seitenfakten | Dados da página | Dati della pagina |
| Backlinks | Enlaces entrantes | Liens entrants | Eingehende Links | Links recebidos | Collegamenti in entrata |
| Related Pages | Páginas relacionadas | Pages associées | Verwandte Seiten | Páginas relacionadas | Pagine correlate |
| Breadcrumbs | Migas de pan | Fil d’Ariane | Brotkrümelnavigation | Trilha de navegação | Percorso di navigazione |
| Productivity | Productividad | Productivité | Produktivität | Produtividade | Produttività |
| Quick Capture | Captura rápida | Capture rapide | Schnellerfassung | Captura rápida | Cattura rapida |
| Inbox | Bandeja de entrada | Boîte de réception | Posteingang | Caixa de entrada | Posta in arrivo |
| Next Action | Próxima acción | Prochaine action | Nächste Aktion | Próxima ação | Prossima azione |
| Waiting For | En espera | En attente | Warten auf | Aguardando | In attesa |
| Scheduled | Programadas | Planifiées | Geplant | Programadas | Pianificate |
| Someday | Algún día | Plus tard | Irgendwann | Algum dia | Un giorno |
| Project | Proyecto | Projet | Projekt | Projeto | Progetto |
| Review | Revisión | Revue | Überprüfung | Revisão | Revisione |

## Definitions and usage guidance

- **Personal desktop wiki:** The public positioning term for Cartapacio as a local-first, folder-based knowledge space with linked Markdown pages, backlinks, related pages, and search. Keep the English phrase `personal desktop wiki` and its glossary translations in public metadata while the workspace itself remains a Notebook.
- **Notebook:** An ordinary folder on disk opened as a Cartapacio workspace. Use the noun consistently for both the folder and the application concept; keep `Notebook Root` as the workspace root and `Notebook Settings` as the per-notebook configuration surface.
- **Page:** A Markdown file managed as a Cartapacio note. Use the same noun for pages in the sidebar, links, dialogs, and properties; do not switch to "document" or "note" in interface text unless the source string does.
- **Read view / Edit view:** The rendered reading surface and the raw Markdown editing surface. Keep capitalization consistent with the glossary and translate `Read view` and `Edit view` as complete interface labels.
- **Resource:** A managed non-page file or image inside a page bundle. Translate the singular and plural consistently with the Resource Explorer and page resource actions.
- **Capability:** An optional Markdown feature controlled by the TypeScript capability registry (for example Table of Contents, LaTeX Math, Mermaid Diagrams, and Page Information). **Plugin:** A shell-level integration controlled by the plugin registry (for example Journal and Tasks Explorer). Do not swap these two concepts in translations.
- **Task:** A Markdown task-list item shown in the Tasks Explorer. **Journal:** Daily pages kept in the journal folder and shown in the journal calendar.
- **Properties:** The page-properties dialog containing tags, timestamps, and capability-enabled page details. **Page Information:** The capability that supplies backlinks, related pages, and page facts within Properties.
- **Title / Tags / Created / Updated:** Stable metadata labels. Keep date labels concise and do not add trailing punctuation to labels or headings.
- **Color Theme / Automatic:** Appearance preference labels. Theme family names (`Monokai`, `Dracula`, `GitHub`, `IDLE`, `Solarized`, `Gruvbox`, `One`, `Zim`) stay untranslated; translate descriptive words such as `Light` and `Dark` using the locale conventions shown in the catalog.
- **Resource Explorer / Journal Folder / Page Template / Ignored Folder:** Workspace concepts that appear in dialogs, menus, and preferences. Use the glossary renderings consistently in labels, descriptions, accessible names, and tooltips.
- **Productivity / Inbox / Next Action / Waiting For / Scheduled / Someday / Review:** Generic productivity-workflow terms for the first-party Productivity plugin. Keep the glossary renderings in labels, accessible names, errors, and dialog text; note names suggested by locale are stored configuration values and do not change when the interface language changes. **Project** is a normal outcome-oriented note, not a separate project-management database.

## Do-not-translate guidance

Keep the following source content unchanged unless a source string explicitly includes a translatable word around it:

- Product and format names: `Cartapacio`, `Electron`, `Vue`, `TypeScript`, `GNOME`, `Markdown`, `LaTeX`, `KaTeX`, `Mermaid`, `GitHub`, `IDLE`, `Monokai`, `Dracula`, `Solarized`, `Gruvbox`, `One`, and `Zim`.
- Literal syntax and technical tokens: `md`, `.md`, `cartapacio.toml`, `mermaid`, `F9`, file names, shell commands, environment variables, URLs, and code spans.
- Placeholder tokens such as `%1$s`, `%2$d`, and positional formatting markers. Never translate, remove, reorder by changing their index, or alter their conversion type.
- Mnemonic markers: a single `_` before a letter in a UI label is an access-key marker, not literal text. Use `__` only when a literal underscore is intended.
- Brand strings in desktop metadata: the desktop `Name` remains `Cartapacio`; translate `Comment` and `Keywords` values as complete strings.

## Translation conventions

- **Complete messages:** Translate whole messages, tooltips, accessible labels, toasts, and dialogs. Do not translate sentence fragments separately or build sentences by concatenating translated pieces.
- **Typography:** Follow each locale's punctuation and spacing conventions, including ellipses (`…`), typographic apostrophes where appropriate, quotation marks, and French spacing before `:` `;` `!` and `?`. Do not add periods to headings, labels, or single-sentence interface descriptions unless the English source has one.
- **Placeholders and reordering:** Translators may reorder positional placeholders when the grammar requires it, but every placeholder present in the English message must remain present with the same index and conversion type. `msgfmt --check-format` validates format strings during `scripts/i18n/i18n.sh check`.
- **Plurals:** Translate every plural form declared by the catalog's `Plural-Forms` header. Spanish, German, and Italian use `nplurals=2; plural=(n != 1);`; French and Brazilian Portuguese use `nplurals=2; plural=(n > 1);`. Use gettext plural messages rather than concatenating counts and nouns.
- **Mnemonics:** Place the `_` marker before a suitable letter in the translated label. Keep access keys unique within each menu, dialog, or window surface and avoid collisions across visible controls. Accessible names are derived from the plain translated label and must contain no mnemonic markers.
- **Capitalization:** Follow the English source's capitalization level and GNOME writing conventions. Prefer sentence case for descriptions and messages; keep title capitalization only where the source label is a title/heading.
- **Consistency:** Use the glossary renderings for core concepts even when a synonym sounds natural in isolation. If a new core term is introduced, update this glossary and the locale catalogs together.

See also: [Internationalization](internationalization.md), [Locale Verification](locale-verification.md), and [Verification](verification.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
