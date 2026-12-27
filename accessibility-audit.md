## Audit

```json
{
"skill": "alt-text-headings",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "HEAD-001",
"wcag": "2.4.6 AA",
"severity": "serious",
"location": "components/ChatInterface.tsx:80",
"summary": "The chat view has no page-level H1; its first heading is H2.",
"fix": "Add a page-level H1 such as "WesAI Chat" to the chat view, then retain the empty-state heading as H2.",
"evidence": "ChatInterface renders EmptyState; EmptyState begins with <h2>What can I do for you?</h2>",
"component": "ChatInterface"
},
{
"rule": "LANDMARK-001",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "components/Workspace.tsx:370",
"summary": "The workspace and login routes lack a main landmark.",
"fix": "Wrap each route's primary page content in <main id="main">; retain the legal page's existing main landmark.",
"evidence": "Workspace and LoginPage render top-level div containers without <main>",
"component": "Workspace and LoginPage"
},
{
"rule": "SKIP-001",
"wcag": "2.4.1 A",
"severity": "serious",
"location": "App.tsx:17",
"summary": "No route provides a skip-navigation link to the main content.",
"fix": "Render a first-focusable skip link on every route, pointing to the route's main element via href="#main".",
"evidence": "No href="#main" or equivalent skip link exists in the SPA",
"component": "App routes"
},
{
"rule": "TITLE-001",
"wcag": "2.4.2 A",
"severity": "serious",
"location": "components/Workspace.tsx:84",
"summary": "The SPA title does not update when the active workspace view changes.",
"fix": "Add an effect that maps activeView to titles such as "Chat - WesAI", "Memory - WesAI", and "Admin & Quotas - WesAI".",
"evidence": "Only LegalPage updates document.title; activeView changes have no title update",
"component": "Workspace"
},
{
"rule": "HEAD-002",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "components/ConfirmationModal.tsx:79",
"summary": "Modal titles use H3 or H4, skipping the expected H2 level.",
"fix": "Use H2 for each dialog title and H3 for subordinate headings.",
"evidence": "<h3> in ConfirmationModal and WelcomeTour; <h4> in GlobalSearchModal; <h3> in CodeSandboxRunner",
"component": "ConfirmationModal, WelcomeTour, CodeSandboxRunner, GlobalSearchModal"
},
{
"rule": "HEAD-003",
"wcag": "1.3.1 A",
"severity": "moderate",
"confidence": "medium",
"location": "components/MarkdownRenderers.tsx:109",
"summary": "Arbitrary Markdown headings are emitted directly, which can create multiple H1s or skipped heading levels.",
"fix": "Remap Markdown H1 to a page-relative H2 and preserve sequential levels, or sanitize authored heading levels before rendering.",
"evidence": "h1 through h4 are mapped directly to matching HTML heading elements",
"component": "Markdown renderers"
},
{
"rule": "SVG-001",
"wcag": "1.1.1 A",
"severity": "serious",
"location": "components/WesAILogo.tsx:53",
"summary": "The brand SVG has no accessible name, while its icon variant is not hidden as decorative.",
"fix": "For the full logo add role="img" and a title or aria-label; for the icon variant add aria-hidden="true" and focusable="false".",
"evidence": "<svg> at lines 53 and 77 lacks role, title, aria-label, and decorative hidden state",
"component": "WesAILogo"
},
{
"rule": "SVG-002",
"wcag": "1.1.1 A",
"severity": "minor",
"location": "LoginPage.tsx:135",
"summary": "The decorative Google SVG beside visible button text is not hidden from assistive technology.",
"fix": "Add aria-hidden="true" and focusable="false" to the Google SVG.",
"evidence": "<svg className="w-4 h-4 shrink-0"> has no aria-hidden attribute",
"component": "LoginPage"
},
{
"rule": "SVG-003",
"wcag": "1.1.1 A",
"severity": "minor",
"location": "components/WelcomeTour.tsx:188",
"summary": "The decorative tour spotlight SVG is not hidden from the accessibility tree.",
"fix": "Add aria-hidden="true" and focusable="false" to the spotlight SVG.",
"evidence": "<svg className="absolute inset-0..."> contains only visual mask and highlight rectangles",
"component": "WelcomeTour"
},
{
"rule": "ICON-001",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/ChatInterface.tsx:92",
"summary": "The icon-only reset-thread button has no accessible name.",
"fix": "Add aria-label="Reset thread context" to the button.",
"evidence": "<button><RotateCcw /></button> has no aria-label or visible text",
"component": "ChatInterface"
},
{
"rule": "ICON-002",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/LiveInterface.tsx:50",
"summary": "The microphone and end-session icon-only controls lack accessible names.",
"fix": "Add aria-label="Mute microphone" and aria-label="End session"; expose mute state with aria-pressed if it becomes functional.",
"evidence": "<button><Mic /></button> and <button><PhoneOff /></button> have no accessible name",
"component": "LiveInterface"
},
{
"rule": "ALT-001",
"wcag": "1.1.1 A",
"severity": "moderate",
"confidence": "medium",
"location": "components/MessageContent.tsx:52",
"summary": "Generated and attachment images use generic alt text that does not describe their content.",
"fix": "Pass a content-specific description from the prompt or file metadata; use alt="" only for decorative images.",
"evidence": ""Generated content", "preview", "attachment", and "Content Preview" are used as alt text",
"component": "Image previews and attachments"
},
{
"rule": "ALT-002",
"wcag": "1.1.1 A",
"severity": "moderate",
"location": "components/GroundingSources.tsx:48",
"summary": "A decorative favicon is announced as the generic text "favicon".",
"fix": "Set alt="" because the adjacent domain text already conveys the information.",
"evidence": "<img alt="favicon"> appears beside the source domain",
"component": "GroundingSources"
},
{
"rule": "LANG-001",
"wcag": "3.1.1 A",
"severity": "serious",
"location": "components/ArtifactPreview.tsx:54",
"summary": "Generated artifact-preview documents omit a page language.",
"fix": "Set <html lang="en"> in the fragment and SVG wrapper documents, or derive the language from the artifact content.",
"evidence": "The fallback wrapper uses <html> without a lang attribute",
"component": "ArtifactPreview"
},
{
"rule": "TITLE-002",
"wcag": "2.4.2 A",
"severity": "serious",
"location": "components/ArtifactPreview.tsx:54",
"summary": "Generated artifact-preview documents omit a document title.",
"fix": "Add a descriptive <title> to the fragment and SVG wrapper documents.",
"evidence": "The fallback wrapper has <head> but no <title>",
"component": "ArtifactPreview"
},
{
"rule": "LANG-002",
"wcag": "3.1.1 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:61",
"summary": "The HTML sandbox document omits a page language.",
"fix": "Set <html lang="en"> in the sandbox document, or derive the language from the executed code.",
"evidence": "doc.write creates <html> without a lang attribute",
"component": "CodeSandboxRunner"
},
{
"rule": "TITLE-003",
"wcag": "2.4.2 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:61",
"summary": "The HTML sandbox document omits a document title.",
"fix": "Add a descriptive <title> such as "HTML Sandbox Preview" to the generated document.",
"evidence": "The sandbox wrapper has <head> but no <title>",
"component": "CodeSandboxRunner"
},
{
"rule": "LANG-003",
"wcag": "3.1.1 A",
"severity": "serious",
"location": "utils/artifactExtractor.ts:282",
"summary": "The generated print-document wrapper omits a page language.",
"fix": "Set <html lang="en"> in the print wrapper, or derive the language from the document content.",
"evidence": "printHtmlAsPdf creates <html> without a lang attribute",
"component": "artifactExtractor"
}
],
"passed": [
"index.html declares lang="en".",
"LegalPage updates document.title for privacy and terms routes.",
"UserAvatar uses a profile-specific descriptive alt text."
],
"notes": [
"Static code review only; actual image content and runtime document-title behavior require runtime or visual verification."
]
}

{
"skill": "aria-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "ARIA-001",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:105",
"summary": "The global search input has no accessible name because its placeholder is not a label.",
"fix": "Add a visible label associated with the input, or add aria-label="Search conversations and memories".",
"evidence": "<input type="text" placeholder="Search across all conversations and saved memories..." />",
"component": "GlobalSearchModal"
},
{
"rule": "ARIA-002",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/LegalPage.tsx:215",
"summary": "The document search input relies on placeholder text and has no accessible name.",
"fix": "Associate a visible label with the input using htmlFor/id, or add aria-label="Search topics in this document".",
"evidence": "<input type="text" placeholder="Search topics in this document..." />",
"component": "LegalPage"
},
{
"rule": "ARIA-003",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:669",
"summary": "Multiple Memory view fields have placeholders but no programmatic labels.",
"fix": "Add associated visible labels or aria-label values for import text, new memory, saved-memory search, and custom instructions.",
"evidence": "Four text fields/textareas use placeholder without label or aria-label.",
"component": "MemoryView"
},
{
"rule": "ARIA-004",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:513",
"summary": "The custom-instructions textarea is not associated with its visible SettingsRow title.",
"fix": "Give the textarea an id and associate it with a label, or add aria-label="Custom instructions".",
"evidence": "<textarea placeholder="For example: Be concise..." />",
"component": "SettingsModal"
},
{
"rule": "ARIA-005",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1391",
"summary": "Several decision-rule and batch-paste fields have placeholders but no accessible names.",
"fix": "Add associated labels or unique aria-label values for rule instructions, true/false descriptions, choice pairs, score levels, and bulk-paste text.",
"evidence": "Multiple inputs/textareas omit label and aria-label.",
"component": "DecisionEvaluatorView"
},
{
"rule": "ARIA-006",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/EmptyState.tsx:131",
"summary": "Generic divs use aria-label, but generic elements do not support accessible naming.",
"fix": "Add role="group" to the capability-category and capability-list containers, retaining their aria-label values.",
"evidence": "<div aria-label="Capability categories"> and <div aria-label="... capabilities">",
"component": "EmptyState"
},
{
"rule": "ARIA-007",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/CodeBlock.tsx:208",
"summary": "The scrollable code container uses aria-label on a generic div, which is not nameable.",
"fix": "Add role="group" to the scrollable container or use a named semantic section.",
"evidence": "<div tabIndex={0} aria-label="Scrollable code content">",
"component": "CodeBlock"
},
{
"rule": "ARIA-008",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/CodeToolbar.tsx:70",
"summary": "The code-size span uses aria-label on a generic span, so the label may be ignored.",
"fix": "Remove aria-label and expose the complete text in the span, or add visually hidden text for lines and characters.",
"evidence": "<span aria-label={${lineCount} lines, ${characterCount} characters}>",
"component": "CodeToolbar"
},
{
"rule": "ARIA-009",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/SessionItem.tsx:157",
"summary": "The tag span uses aria-label on a generic span, so the Tags announcement may be ignored.",
"fix": "Use visually hidden text such as <span className="sr-only">Tags: </span> before the visible tag text.",
"evidence": "<span aria-label={Tags: ${tags.join(', ')}}>",
"component": "SessionItem"
},
{
"rule": "ARIA-010",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/EmptyState.tsx:139",
"summary": "The category buttons reference an empty-state capabilities element that is absent when no category is active.",
"fix": "Always render the controlled container and hide it when inactive, or remove aria-controls until the target exists.",
"evidence": "aria-controls="empty-state-capabilities" with conditional target rendering",
"component": "EmptyState"
},
{
"rule": "ARIA-011",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/AdminDashboardView.tsx:537",
"summary": "Inactive admin tabs reference panel IDs that are not present because only the active panel is rendered.",
"fix": "Render all tabpanels with hidden when inactive, or remove aria-controls for panels that do not exist.",
"evidence": "aria-controls={admin-panel-${tab.id}} with conditional active-tab panel rendering",
"component": "AdminDashboardView"
},
{
"rule": "ARIA-012",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:415",
"summary": "Memory subviews use tab roles but omit the required tab-panel associations, roving tabIndex, and arrow-key behavior.",
"fix": "Implement the complete tab pattern with ids, aria-controls, tabpanels, roving tabIndex, and Arrow/Home/End handling, or use buttons with aria-pressed.",
"evidence": "role="tab" with aria-selected but no id, aria-controls, tabIndex, or keyboard handler",
"component": "MemoryView"
},
{
"rule": "ARIA-013",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/TemplateLibraryView.tsx:143",
"summary": "Template category tabs omit required tab-panel associations and keyboard navigation.",
"fix": "Implement complete tab semantics and keyboard navigation, or expose category filtering with native buttons and aria-pressed.",
"evidence": "role="tab" with aria-selected but no id, aria-controls, tabIndex, or keyboard handler",
"component": "TemplateLibraryView"
},
{
"rule": "ARIA-014",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SessionItem.tsx:89",
"summary": "A role=button container contains nested interactive inputs and buttons, creating invalid nested interactive controls.",
"fix": "Separate the session-selection action from action controls, using a native button for selection and sibling native buttons for actions.",
"evidence": "<div role="button"> contains edit input and action buttons",
"component": "SessionItem"
},
{
"rule": "ARIA-015",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/AttachmentGrid.tsx:41",
"summary": "A PDF preview uses a div with role=button instead of native button semantics.",
"fix": "Replace the clickable div with a native button, preserving its visible text as the accessible name.",
"evidence": "<div role={isPdf ? 'button' : undefined} tabIndex={...} onKeyDown={...}>",
"component": "AttachmentGrid"
},
{
"rule": "ARIA-016",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentGrid.tsx:70",
"summary": "The image attachment preview is click-only and has no keyboard-operable accessible control.",
"fix": "Use a native button wrapping the image and give it an accessible label such as "Preview attachment".",
"evidence": "<div onClick={() => onPreview(...)}>",
"component": "AttachmentGrid"
},
{
"rule": "ARIA-017",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentPreviewList.tsx:44",
"summary": "The image preview overlay is click-only and cannot be activated by keyboard.",
"fix": "Replace the overlay div with a native button labeled for previewing the attachment.",
"evidence": "<div className="absolute inset-0 cursor-zoom-in" onClick={...}>",
"component": "AttachmentPreviewList"
},
{
"rule": "ARIA-018",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/UserAvatar.tsx:37",
"summary": "A clickable avatar uses a div with no role, tabIndex, or keyboard activation.",
"fix": "Render a native button when onClick is provided, or omit click behavior from the avatar component.",
"evidence": "<div onClick={onClick}>",
"component": "UserAvatar"
},
{
"rule": "ARIA-019",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:510",
"summary": "The interactive resize separator is mouse-only and lacks a focusable keyboard interface.",
"fix": "Add tabIndex={0}, aria-valuenow, and Arrow-key resizing behavior for the separator.",
"evidence": "role="separator" with onMouseDown but no tabIndex or keyboard handler",
"component": "ArtifactPanel"
},
{
"rule": "ARIA-020",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/Tooltip.tsx:151",
"summary": "Tooltips are rendered with role=tooltip but no id or trigger association.",
"fix": "Generate a tooltip id and clone the trigger with aria-describedby pointing to that id while open.",
"evidence": "role="tooltip" without id; trigger wrappers have no aria-describedby",
"component": "Tooltip"
},
{
"rule": "ARIA-021",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SidebarHeader.tsx:91",
"summary": "The sidebar popover has role=dialog but no accessible name.",
"fix": "Add aria-label="Sidebar options" or aria-labelledby pointing to a visible heading.",
"evidence": "<div role="dialog" ...>",
"component": "SidebarHeader"
},
{
"rule": "ARIA-022",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:89",
"summary": "Modal dialogs set aria-modal but do not consistently move focus into the dialog, trap Tab, or restore focus on close.",
"fix": "Add a reusable focus-trap that focuses the dialog on open, cycles focus within it, and restores the invoking element on close.",
"evidence": "role="dialog" and aria-modal occur without focus-trap or restore-focus logic",
"component": "Modal dialogs"
},
{
"rule": "ARIA-023",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/ConfirmationModal.tsx:40",
"summary": "A global Enter keydown handler confirms the modal even when focus is on the Cancel button.",
"fix": "Remove the global Enter handler and rely on native button activation for Confirm and Cancel.",
"evidence": "window keydown listener calls onConfirm() for every Enter key",
"component": "ConfirmationModal"
},
{
"rule": "ARIA-024",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:779",
"summary": "The saved-memory clear-search button contains only an icon and has no accessible name.",
"fix": "Add aria-label="Clear memory search" to the button.",
"evidence": "<button onClick={() => setSearchQuery('')}><X size={14} /></button>",
"component": "MemoryView"
}
],
"notes": [
"Static code review only; runtime focus behavior was not executed."
]
}

{
"skill": "link-checker",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "LINK-NEW-TAB-WARNING",
"wcag": "3.2.5 AAA",
"severity": "minor",
"location": "components/AdminDashboardView.tsx:1149",
"summary": "The Firebase Console link opens a new tab without warning.",
"fix": "Add a visible "opens in new tab" suffix or an aria-label containing that warning.",
"evidence": "<a href={overview.firebase.consoleUsageUrl} target="_blank">...",
"component": "AdminDashboardView"
},
{
"rule": "LINK-NEW-TAB-WARNING",
"wcag": "3.2.5 AAA",
"severity": "minor",
"location": "components/ArtifactPanel.tsx:930",
"summary": "Markdown links rendered by ArtifactPanel open in a new tab without warning.",
"fix": "Include an accessible new-tab warning in the link text or aria-label.",
"evidence": "a: ({ href, children }) => <a href={href} target="_blank">...",
"component": "ArtifactPanel"
},
{
"rule": "LINK-NEW-TAB-WARNING",
"wcag": "3.2.5 AAA",
"severity": "minor",
"location": "components/GenerationErrorCard.tsx:44",
"summary": "The Billing Setup link opens a new tab without warning.",
"fix": "Add a visible "opens in new tab" suffix or an aria-label containing that warning.",
"evidence": "<a href="https://ai.google.dev/gemini-api/docs/billing\" target="_blank">",
"component": "GenerationErrorCard"
},
{
"rule": "LINK-NEW-TAB-WARNING",
"wcag": "3.2.5 AAA",
"severity": "minor",
"location": "components/GroundingSources.tsx:34",
"summary": "Grounding source links open in a new tab without warning.",
"fix": "Add an accessible new-tab warning to each source link, preferably in visible text.",
"evidence": "<a href={source.uri} target="_blank">...",
"component": "GroundingSources"
},
{
"rule": "LINK-NEW-TAB-WARNING",
"wcag": "3.2.5 AAA",
"severity": "minor",
"location": "components/MarkdownRenderers.tsx:86",
"summary": "Markdown links rendered in chat open in a new tab without warning.",
"fix": "Include an accessible new-tab warning in the link text or aria-label.",
"evidence": "<a target="_blank" rel="noopener noreferrer" {...props} />",
"component": "MarkdownRenderers"
},
{
"rule": "LINK-NEW-TAB-WARNING",
"wcag": "3.2.5 AAA",
"severity": "minor",
"location": "components/SettingsModal.tsx:678",
"summary": "The Privacy Policy and Terms of Service links open in a new tab without warning.",
"fix": "Add visible "opens in new tab" suffixes or aria-labels containing that warning.",
"evidence": "<a href="/privacy" target="_blank">...<a href="/terms" target="_blank">",
"component": "SettingsModal"
},
{
"rule": "LINK-ELEMENT-USAGE",
"wcag": "n/a",
"severity": "minor",
"location": "components/LegalPage.tsx:96",
"summary": "The legal document switcher uses buttons to navigate to URL-backed pages.",
"fix": "Use anchors with href="/privacy" and href="/terms" for page navigation; preserve in-app handling and mark the current page with aria-current.",
"evidence": "Buttons call handleSwitchTab(), which calls window.history.pushState() for /privacy or /terms.",
"component": "LegalPage"
}
],
"passed": [
"No exact generic link text such as "click here", "read more", "learn more", or "here" was found.",
"No static raw URL link text was found.",
"No repeated identical link text with differing destinations was found.",
"No adjacent duplicate links were found.",
"No links without an href attribute were found.",
"No statically identifiable non-HTML resource links were found."
],
"notes": [
"Dynamic source.uri and markdown href values cannot be statically classified as HTML or non-HTML; resource type and size warnings require URL metadata or runtime inspection.",
"Dynamic source.title and markdown children cannot be statically checked for raw URL text."
]
}
{
"skill": "keyboard-navigator",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "KB-001",
"wcag": "2.4.1 A",
"severity": "serious",
"location": "App.tsx:20",
"summary": "The application has no skip link and no focusable main-content target.",
"fix": "Add a first-focusable skip link to a main landmark with tabindex="-1", and move focus to that target when activated.",
"evidence": "Workspace is rendered directly without a skip link or main landmark."
},
{
"rule": "KB-002",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/Workspace.tsx:84",
"summary": "SPA view changes update activeView without moving keyboard focus to the newly shown view.",
"fix": "On each activeView change, focus a stable main heading or container with tabindex="-1"; restore the prior trigger when returning.",
"evidence": "setActiveView(...) changes views but no focus call follows."
},
{
"rule": "KB-003",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/MessageContent.tsx:49",
"summary": "Generated image preview is activated by a click-only div.",
"fix": "Use a native button containing the image, or add role="button", tabindex="0", and Enter/Space activation.",
"evidence": "<div ... onClick={() => onPreviewImage(content)}>."
},
{
"rule": "KB-004",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentGrid.tsx:73",
"summary": "Image attachment preview is activated by a click-only div.",
"fix": "Use a native button for the preview or implement role="button", tabindex="0", and Enter/Space activation.",
"evidence": "<div ... onClick={() => !isVideo && onPreview(...)}>."
},
{
"rule": "KB-005",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentPreviewList.tsx:46",
"summary": "Image preview in the attachment strip is activated by a click-only div.",
"fix": "Replace the div with a native button or add keyboard activation and focusability.",
"evidence": "<div className="absolute inset-0 cursor-zoom-in" onClick={...}>."
},
{
"rule": "KB-006",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/ConfirmationModal.tsx:63",
"summary": "The confirmation dialog does not move initial focus, trap Tab, or restore focus when closed.",
"fix": "Capture the trigger, focus the safest initial control on open, trap Tab/Shift+Tab within the dialog, and restore trigger focus on close.",
"evidence": "role="dialog" and aria-modal="true" are present without focus management."
},
{
"rule": "KB-007",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/ConfirmationModal.tsx:47",
"summary": "A global Enter handler confirms the dialog regardless of which control has focus.",
"fix": "Remove the window-level Enter handler and rely on native button activation; keep only Escape handling.",
"evidence": "if (e.key === 'Enter') { e.preventDefault(); onConfirm(); }."
},
{
"rule": "KB-008",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:137",
"summary": "The settings dialog does not trap focus or restore focus to the triggering control.",
"fix": "On open, focus the dialog or first control; trap Tab/Shift+Tab; on close restore focus to the settings trigger.",
"evidence": "Escape handling exists, but no focus capture, initial focus, or focus trap is implemented."
},
{
"rule": "KB-009",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:38",
"summary": "Global search focuses its input but does not trap focus or restore it after closing.",
"fix": "Capture the trigger, trap Tab/Shift+Tab within the dialog, and restore trigger focus after close.",
"evidence": "setTimeout(() => inputRef.current?.focus(), 50) exists without a focus trap or restoration."
},
{
"rule": "KB-010",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:191",
"summary": "The code sandbox has no Escape close behavior or focus management.",
"fix": "Add Escape handling, focus the dialog or editor on open, trap Tab, and restore focus to the opening control.",
"evidence": "The dialog only has click-based backdrop and close-button handlers."
},
{
"rule": "KB-011",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/ImagePreview.tsx:40",
"summary": "Image preview is not exposed as a dialog and does not manage initial or restored focus.",
"fix": "Add dialog semantics, move focus to the close control on open, trap Tab, and restore focus on close.",
"evidence": "The overlay has no role="dialog", aria-modal, focus move, or focus trap."
},
{
"rule": "KB-012",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/ImagePreview.tsx:50",
"summary": "The image-preview close button removes the outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
},
{
"rule": "KB-013",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/SidebarCustomizeModal.tsx:67",
"summary": "The customize-sidebar dialog lacks Escape handling and focus management.",
"fix": "Add Escape close, focus the dialog or first control on open, trap Tab, and restore focus on close.",
"evidence": "The dialog has only click-based backdrop and close-button handlers."
},
{
"rule": "KB-014",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/WelcomeTour.tsx:238",
"summary": "The welcome-tour dialog does not move focus, trap Tab, or restore focus.",
"fix": "Capture the trigger, focus the dialog or first control, trap Tab/Shift+Tab, and restore focus after completion.",
"evidence": "role="dialog" and aria-modal="true" are present without focus management."
},
{
"rule": "KB-015",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/ModeSelector.tsx:38",
"summary": "The mode popup cannot be dismissed with Escape.",
"fix": "Add a keydown Escape handler that closes the popup and restores focus to the mode trigger.",
"evidence": "The popup only closes through click handlers."
},
{
"rule": "KB-016",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/SidebarHeader.tsx:88",
"summary": "Sidebar popovers cannot be dismissed with Escape and do not manage focus.",
"fix": "Handle Escape, move focus into the popover when opened, and restore focus to the anchor on close.",
"evidence": "SidebarPopover has role="dialog" but only click-based close behavior."
},
{
"rule": "KB-017",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/MemoryView.tsx:401",
"summary": "Memory tabs do not implement the expected roving tab or arrow-key keyboard pattern.",
"fix": "Use one tabIndex=0 tab, tabIndex=-1 for others, and implement Left/Right, Home, and End navigation with focus movement.",
"evidence": "role="tab" buttons have no arrow-key handler or roving tabindex."
},
{
"rule": "KB-018",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/TemplateLibraryView.tsx:130",
"summary": "Template-category tabs do not implement roving focus or arrow-key navigation.",
"fix": "Use roving tabindex and implement Left/Right, Home, and End navigation.",
"evidence": "role="tab" buttons have no arrow-key handler or roving tabindex."
},
{
"rule": "KB-019",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/ArtifactPanel.tsx:695",
"summary": "Closing the artifact panel can leave focus on a removed control.",
"fix": "Capture the element that opened the panel and restore focus to it when the panel closes.",
"evidence": "closeArtifact() removes the panel without focus restoration."
},
{
"rule": "KB-020",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/EditMessageForm.tsx:30",
"summary": "Canceling or saving an inline message edit removes the focused editor without restoring focus.",
"fix": "On editor exit, restore focus to the message edit trigger or the resulting message action.",
"evidence": "onCancel() and onSave() switch out of the editor without focus restoration."
},
{
"rule": "KB-021",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/SessionItem.tsx:129",
"summary": "Canceling session-title editing removes the focused input without restoring focus.",
"fix": "After onCancelEdit(), restore focus to the session item or its edit trigger.",
"evidence": "Escape calls onCancelEdit() while the input is the active element."
},
{
"rule": "KB-022",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:111",
"summary": "The global-search input removes its outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
},
{
"rule": "KB-023",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:261",
"summary": "The sandbox editor removes its outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
},
{
"rule": "KB-024",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:1002",
"summary": "The artifact editor removes its outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
}
],
"passed": [
"No positive tabindex values were found.",
"The admin-dashboard tablist implements roving tabindex and Arrow, Home, and End navigation.",
"PDF attachment tiles support Enter and Space activation.",
"The admin event scroll region is keyboard focusable with tabindex=0.",
"The code-block scroll region is keyboard focusable with tabindex=0."
]
}
{
"skill": "modal-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "MODAL-001",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ConfirmationModal.tsx:63",
"summary": "The confirmation dialog does not trap focus, make the background inert, or restore focus to its trigger.",
"fix": "Use a native dialog opened with showModal(), or implement a focus loop, inert background, trigger reference, initial focus, and focus return.",
"evidence": "role="dialog" aria-modal="true" with no dialog ref, focus refs, inert handling, or focus-return code.",
"component": "ConfirmationModal"
},
{
"rule": "MODAL-002",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ConfirmationModal.tsx:47",
"summary": "A global Enter keydown handler confirms the action regardless of where keyboard focus is.",
"fix": "Remove the window-level Enter handler; activate confirmation only from the focused confirm button and preserve normal keyboard behavior.",
"evidence": "window.addEventListener('keydown', handleKeyDown); if (e.key === 'Enter') onConfirm();",
"component": "ConfirmationModal"
},
{
"rule": "MODAL-003",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "C:\Users\johnw\wesai\components\ConfirmationModal.tsx:63",
"summary": "Destructive confirmations use dialog semantics instead of alertdialog semantics and do not associate the message as a description.",
"fix": "Use role="alertdialog" for destructive confirmations and connect the message with aria-describedby.",
"evidence": "role="dialog" aria-labelledby="confirmation-modal-title"; the message paragraph has no aria-describedby link.",
"component": "ConfirmationModal"
},
{
"rule": "MODAL-004",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\GlobalSearchModal.tsx:90",
"summary": "The global search dialog focuses its input but does not trap focus or restore focus to the search trigger.",
"fix": "Use native showModal() or add a focus loop, inert background, trigger reference, and focus return after close.",
"evidence": "inputRef.current?.focus() exists, but there is no focus trap or trigger-ref focus restoration.",
"component": "GlobalSearchModal"
},
{
"rule": "MODAL-005",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\SettingsModal.tsx:195",
"summary": "The settings dialog does not establish initial focus, trap focus, make the background inert, or restore focus.",
"fix": "Use native showModal() or implement initial focus, focus looping, background inertness, and trigger focus restoration.",
"evidence": "role="dialog" aria-modal="true" with no focus refs or focus-management handlers.",
"component": "SettingsModal"
},
{
"rule": "MODAL-006",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\SidebarCustomizeModal.tsx:67",
"summary": "The sidebar customization dialog lacks Escape dismissal, initial focus, focus trapping, and focus return.",
"fix": "Use native showModal() or add Escape handling, initial focus, a focus loop, inert background, and trigger focus restoration.",
"evidence": "role="dialog" aria-modal="true" with no keydown handler or focus-management refs.",
"component": "SidebarCustomizeModal"
},
{
"rule": "MODAL-007",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\CodeSandboxRunner.tsx:191",
"summary": "The code sandbox dialog does not support Escape, initial focus, focus trapping, or focus return.",
"fix": "Use native showModal() or implement Escape close, initial focus, focus looping, background inertness, and trigger focus restoration.",
"evidence": "role="dialog" aria-modal="true"; only backdrop click and close-button click invoke onClose.",
"component": "CodeSandboxRunner"
},
{
"rule": "MODAL-008",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\WelcomeTour.tsx:238",
"summary": "The guided-tour dialog does not move focus into the dialog, trap focus, or restore focus after closing.",
"fix": "Move focus to the tour heading or first control, trap focus while open, make the background inert, and restore the trigger on close.",
"evidence": "role="dialog" aria-modal="true" with no focus refs or focus-management handlers.",
"component": "WelcomeTour"
},
{
"rule": "MODAL-009",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ImagePreview.tsx:40",
"summary": "The image preview is a modal overlay but has no dialog semantics, focus trapping, initial focus, or focus return.",
"fix": "Use a native dialog with showModal(), or add dialog semantics, an accessible name, focus loop, inert background, and trigger focus restoration.",
"evidence": "The outer fixed overlay is a div with onClick={onClose}; it has neither role nor aria-modal.",
"component": "ImagePreview"
},
{
"rule": "MODAL-010",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ArtifactsLibrary.tsx:442",
"summary": "The synthesis overlay is not exposed as a dialog and lacks Escape, focus management, and focus return.",
"fix": "Use native showModal() or add dialog semantics, accessible name, Escape handling, initial focus, focus loop, and trigger focus restoration.",
"evidence": "isSynthesisOpen renders a fixed div with no role, aria-modal, keydown handler, or focus refs.",
"component": "ArtifactsLibrary"
},
{
"rule": "MODAL-011",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\SidebarHeader.tsx:87",
"summary": "The sidebar popover has dialog semantics but no accessible name, Escape dismissal, or focus return.",
"fix": "Give the popover an accessible name, handle Escape, move focus appropriately when opened, and restore focus to the trigger on close.",
"evidence": "role="dialog" without aria-label or aria-labelledby; no keydown or focus-return handling.",
"component": "SidebarPopover"
},
{
"rule": "MODAL-012",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ModeSelector.tsx:38",
"summary": "The mode selector popover lacks an accessible popup role, Escape dismissal, initial focus, and focus return.",
"fix": "Use a menu or dialog pattern with an accessible name, Escape handling, initial focus, and trigger focus restoration.",
"evidence": "A fixed backdrop and fixed surface are divs with no role, aria-haspopup, accessible name, or keydown handling.",
"component": "ModeSelector"
},
{
"rule": "MODAL-013",
"wcag": "1.4.13 AA",
"severity": "moderate",
"location": "C:\Users\johnw\wesai\components\Tooltip.tsx:148",
"summary": "Tooltip content cannot be dismissed with Escape, hovered, or programmatically associated with its trigger.",
"fix": "Handle Escape, keep the tooltip hoverable, make it persist while hovered or focused, and associate it with aria-describedby.",
"evidence": "pointer-events-none, no Escape handler, and no aria-describedby/id association.",
"component": "Tooltip"
},
{
"rule": "MODAL-014",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ArtifactPanel.tsx:493",
"summary": "The mobile artifact drawer is exposed only as an aside and lacks dialog semantics, focus trapping, initial focus, and focus return.",
"fix": "Use native showModal() for the mobile drawer, or add dialog semantics, an accessible name, focus loop, inert background, and trigger focus restoration.",
"evidence": "aside aria-label="Artifact Preview Panel" className="fixed inset-0 ..." with no role or focus management.",
"component": "ArtifactPanel"
},
{
"rule": "MODAL-015",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\Sidebar.tsx:125",
"summary": "The mobile sidebar drawer lacks dialog semantics, Escape dismissal, focus trapping, initial focus, and focus return.",
"fix": "Expose the mobile drawer as a dialog or navigation drawer with a name, Escape handling, initial focus, focus loop, inert background, and trigger focus restoration.",
"evidence": "The sidebar container has no role or aria-modal; Workspace adds a fixed backdrop but no focus management.",
"component": "Sidebar"
}
],
"notes": [
"This was a static code review; runtime focus behavior was not executed."
]
}
{
"skill": "forms-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "FORM-LABEL-001",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:669",
"summary": "Multiple Memory controls rely on placeholders and have no accessible name.",
"fix": "Add explicit labels or aria-label/aria-labelledby to the import textarea, new-memory input, search input, edit textarea and custom-instructions textarea.",
"evidence": "Unlabeled controls at lines 669, 742, 771, 817 and 892; each relies on placeholder text.",
"component": "MemoryView"
},
{
"rule": "FORM-LABEL-002",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:513",
"summary": "The custom-instructions textarea has no programmatically associated label.",
"fix": "Associate the visible Custom instructions text with the textarea using a label/for pair or aria-labelledby; also associate the character-count text with aria-describedby.",
"evidence": "Textarea has placeholder and maxLength but neither label nor aria-label; character count has no id.",
"component": "SettingsModal"
},
{
"rule": "FORM-LABEL-003",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/EditMessageForm.tsx:22",
"summary": "The edit-message textarea has no accessible name.",
"fix": "Add a visible label or aria-label such as Edit message.",
"evidence": "Textarea has value/onChange but no label, aria-label or aria-labelledby.",
"component": "EditMessageForm"
},
{
"rule": "FORM-LABEL-004",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:258",
"summary": "The live source editor textarea has no accessible name.",
"fix": "Associate the Live Source Editor heading with the textarea or add aria-label="Live source editor".",
"evidence": "The visible heading is separate from the textarea, which has no labeling attribute.",
"component": "CodeSandboxRunner"
},
{
"rule": "FORM-LABEL-005",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:105",
"summary": "The global-search input has no accessible name.",
"fix": "Add aria-label="Search all conversations and saved memories" and use a search landmark/container with role="search".",
"evidence": "The dialog has aria-label="Global Search", but the input has only placeholder text.",
"component": "GlobalSearchModal"
},
{
"rule": "FORM-LABEL-006",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/LegalPage.tsx:215",
"summary": "The document-topic search input has no accessible name.",
"fix": "Add aria-label="Search topics in this document" and place the control in a role="search" container.",
"evidence": "Input has placeholder text only and no labeling attribute.",
"component": "LegalPage"
},
{
"rule": "FORM-LABEL-007",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SessionItem.tsx:112",
"summary": "The session-title edit input has no accessible name.",
"fix": "Add aria-label="Edit session title" or associate a visible label.",
"evidence": "The input has value/onChange but no label or aria-label.",
"component": "SessionItem"
},
{
"rule": "FORM-LABEL-008",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1235",
"summary": "The bulk-paste textarea has no accessible name.",
"fix": "Add a visible label or aria-label such as Paste multiple items.",
"evidence": "Textarea has placeholder text only.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-LABEL-009",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1392",
"summary": "Several rule-editor controls rely on placeholders and have no accessible names.",
"fix": "Add unique labels or aria-label values to rule instructions, true/false descriptions, choice labels/descriptions and score levels.",
"evidence": "Unlabeled inputs at lines 1392, 1404, 1413, 1429, 1442 and 1500.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-LABEL-010",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:712",
"summary": "API request textarea labels are not associated with their controls.",
"fix": "Use label for/id pairs for Headers JSON and Request Body, or add aria-labelledby to each textarea.",
"evidence": "Separate label elements at lines 712 and 714 have no for attribute.",
"component": "Artifact templates"
},
{
"rule": "FORM-LABEL-011",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:813",
"summary": "Financial projection labels are not associated with their inputs.",
"fix": "Add matching for/id attributes to every financial label and input.",
"evidence": "Seven label elements at lines 813-819 are separate from inputs and have no for attribute.",
"component": "Artifact templates"
},
{
"rule": "FORM-LABEL-012",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:989",
"summary": "The generated task-status select has no accessible name.",
"fix": "Add an aria-label such as Task status or use a visible label with for/id.",
"evidence": "Dynamic status select is rendered with class status-sel but no label or aria-label.",
"component": "Artifact templates"
},
{
"rule": "FORM-REQUIRED-001",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/AdminDashboardView.tsx:1518",
"summary": "The logically required admin-email field is not marked required.",
"fix": "Add required and an explicit visible required indicator; keep aria-invalid and aria-describedby synchronized.",
"evidence": "Validation rejects an empty value, but the input has neither required nor aria-required.",
"component": "AdminDashboardView"
},
{
"rule": "FORM-REQUIRED-002",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "data/artifactTemplates.ts:945",
"summary": "The required task-title field is placeholder-only and has no visible required indication.",
"fix": "Add a visible label, a persistent required marker, and an accessible name; retain required for native validation.",
"evidence": "Input has required and placeholder text but no label or visible required marker.",
"component": "Artifact templates"
},
{
"rule": "FORM-FOCUS-001",
"wcag": "2.4.3 A",
"severity": "moderate",
"confidence": "medium",
"location": "components/AdminDashboardView.tsx:288",
"summary": "Invalid admin-email submission does not move focus to the first error.",
"fix": "When validation fails, focus the admin-email input after rendering the error, for example with requestAnimationFrame.",
"evidence": "The invalid branches setAllowlistError and return without focusing the input.",
"component": "AdminDashboardView"
},
{
"rule": "FORM-ERROR-001",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:446",
"summary": "The avatar-upload error is neither announced nor associated with the upload control.",
"fix": "Give the error an id and role="alert", and link it with aria-describedby on the upload button/file input.",
"evidence": "avatarError renders as a plain paragraph with no id, role or aria-live.",
"component": "SettingsModal"
},
{
"rule": "FORM-ERROR-002",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "components/InputArea.tsx:104",
"summary": "The attachment-upload error is neither announced nor associated with the upload control.",
"fix": "Use a role="alert" error region and link it with aria-describedby on the upload button.",
"evidence": "errorMsg renders as a plain div with no live region or described-by relationship.",
"component": "InputArea"
},
{
"rule": "FORM-ERROR-003",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1579",
"summary": "The file-processing error is neither announced nor associated with the file input.",
"fix": "Give the error role="alert", add an id, and reference it with aria-describedby on the file input/upload button.",
"evidence": "errorMsg is rendered as plain text without role, aria-live or aria-describedby.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-ERROR-004",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:412",
"summary": "The JSON Explorer validation error is not announced or associated with the textarea.",
"fix": "Make errorBox a role="alert" live region and set aria-describedby="errorBox" on rawInput when an error exists.",
"evidence": "errorBox is hidden/displayed dynamically but has no role or aria-live.",
"component": "Artifact templates"
},
{
"rule": "FORM-FILE-001",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/SettingsModal.tsx:391",
"summary": "The avatar upload lacks persistent format/size guidance and upload-status announcement.",
"fix": "Add persistent accepted-format and 5 MB guidance with aria-describedby, and announce upload completion/progress in a live region.",
"evidence": "The file input has accept but no description; upload button text changes without a live region.",
"component": "SettingsModal"
},
{
"rule": "FORM-FILE-002",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/InputArea.tsx:88",
"summary": "The attachment upload lacks persistent size guidance and live upload status.",
"fix": "Add an aria-describedby help text containing supported formats and size limit, and announce processing/completion through a live region.",
"evidence": "The hidden file input has accept={acceptTypes}, but no associated help text or status region.",
"component": "InputArea"
},
{
"rule": "FORM-FILE-003",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/DecisionEvaluatorView.tsx:1139",
"summary": "The evaluation file upload lacks persistent format/size guidance and live processing status.",
"fix": "Add persistent accepted-format and 15 MB guidance via aria-describedby and announce processing/completion in a live region.",
"evidence": "The placeholder mentions formats, but the file input has no description and processing has no status region.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-FILE-004",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/MemoryView.tsx:709",
"summary": "The chat-import upload does not expose the selected filename.",
"fix": "After selection, show the selected filename in persistent text and announce success or failure through a live region.",
"evidence": "The file input value is cleared immediately and the UI only shows the static Add .json file button.",
"component": "MemoryView"
},
{
"rule": "FORM-FILE-005",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:114",
"summary": "The styled file-upload labels are not keyboard-operable.",
"fix": "Replace the label-wrapped hidden input with a real keyboard-focusable button that triggers the native file input.",
"evidence": "The label elements at lines 114, 397 and 567 wrap hidden file inputs; labels are not tab stops.",
"component": "Artifact templates"
},
{
"rule": "FORM-GROUP-001",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "components/DecisionEvaluatorView.tsx:1260",
"summary": "Dynamic batch-item and rule cards are not semantically grouped.",
"fix": "Use fieldset/legend for each batch-item and rule card, with a legend containing the item/rule number.",
"evidence": "Repeated cards contain multiple controls but use only div containers.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-GROUP-002",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "data/artifactTemplates.ts:813",
"summary": "Related artifact-template form controls lack semantic grouping.",
"fix": "Use fieldset/legend for the financial projection fields and the task-add form.",
"evidence": "Financial inputs at lines 813-819 and task-add controls at lines 944-951 use div/form containers without fieldset/legend.",
"component": "Artifact templates"
}
],
"passed": [
"AdminDashboard email input has an explicit label and autocomplete="email".",
"AdminDashboard email error uses aria-invalid, aria-describedby and role="alert".",
"InputArea message textarea has aria-label="Message input".",
"ArtifactPanel code editor textarea has aria-label="HTML artifact source editor".",
"TemplateLibraryView, ArtifactsLibrary, SidebarHeader and DecisionEvaluator filter inputs have accessible names.",
"Custom switches expose aria-checked and accessible names.",
"No password fields or personal-data fields requiring additional autocomplete attributes were found.",
"No multi-step or wizard forms were found.",
"No native checkbox/radio groups requiring fieldset were found."
],
"notes": [
"Static code review only; focus movement, live-region announcement and browser validation behavior require runtime verification.",
"The audit examined React components and raw HTML embedded in data/artifactTemplates.ts."
]
}
{
"skill": "contrast-master",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "TEXT-001",
"wcag": "1.4.3 AA",
"severity": "serious",
"location": "components/WorkspaceViewShell.tsx:41",
"summary": "Light-theme secondary text is below the 4.5:1 normal-text threshold.",
"fix": "Use zinc-600 or darker for secondary text on the #f3f4f7 application background.",
"evidence": "text-zinc-500 on #f3f4f7 = 4.39:1; required 4.5:1.",
"component": "Workspace header subtitle"
},
{
"rule": "TEXT-002",
"wcag": "1.4.3 AA",
"severity": "serious",
"location": "components/ThinkingIndicator.tsx:14",
"summary": "Secondary text fails normal-text contrast in both themes.",
"fix": "Use zinc-600 on light surfaces and zinc-400 on the dark application background.",
"evidence": "text-zinc-400 on #f3f4f7 = 2.33:1; dark:text-zinc-500 on #020202 = 4.29:1.",
"component": "Thinking indicator"
},
{
"rule": "TEXT-003",
"wcag": "1.4.3 AA",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1164",
"summary": "Placeholder text is too low contrast in both themes.",
"fix": "Use zinc-600 placeholders on light surfaces and zinc-400 placeholders on dark surfaces.",
"evidence": "placeholder-zinc-400 on #f3f4f7 = 2.33:1; dark:placeholder-zinc-500 on #18181c = 3.66:1.",
"component": "Decision input"
},
{
"rule": "UI-001",
"wcag": "1.4.11 AA",
"severity": "serious",
"location": "components/ArtifactsLibrary.tsx:248",
"summary": "Input boundaries do not provide the required 3:1 contrast against adjacent surfaces.",
"fix": "Use a border color with at least 3:1 contrast, such as zinc-500 in light mode and zinc-400 in dark mode.",
"evidence": "border-zinc-200 against #f4f4f5 = 1.15:1; dark white/10 against #111114 = approximately 1.33:1.",
"component": "Artifact search input"
},
{
"rule": "FOCUS-001",
"wcag": "1.4.11 AA",
"severity": "serious",
"location": "components/HoverActions.tsx:10",
"summary": "The shared focus ring has insufficient contrast on light backgrounds.",
"fix": "Use an emerald-700 or darker focus ring in light mode and retain the brighter accent ring in dark mode.",
"evidence": "#34d399 focus ring against #f3f4f7 = 1.75:1; required 3:1.",
"component": "Shared focus ring"
},
{
"rule": "COLOR-001",
"wcag": "1.4.1 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:324",
"summary": "Accent palette selection is conveyed only by border and ring color.",
"fix": "Add aria-pressed and a visible checkmark or other non-color selected-state indicator.",
"evidence": "isSelected changes only border, background, and ring styling; no checkmark or aria-pressed is present.",
"component": "Accent palette selector"
},
{
"rule": "THEME-001",
"wcag": "n/a",
"severity": "minor",
"location": "hooks/useTheme.ts:6",
"summary": "The theme defaults to dark without honoring the operating-system color-scheme preference.",
"fix": "Initialize from prefers-color-scheme and listen for changes, while preserving an explicit saved user choice.",
"evidence": "useLocalStorage is initialized with 'dark'; no matchMedia('(prefers-color-scheme: dark)') check exists.",
"component": "Theme preference"
},
{
"rule": "MOTION-001",
"wcag": "2.3.3 AAA",
"severity": "moderate",
"location": "index.html:236",
"summary": "Infinite animation and smooth scrolling have no reduced-motion override.",
"fix": "Add a prefers-reduced-motion: reduce media query that disables smooth scrolling and reduces animations to a single near-instant iteration.",
"evidence": "The blinking cursor uses animation: blink 1s step-end infinite, and no prefers-reduced-motion rule exists.",
"component": "Global motion"
},
{
"rule": "ZOOM-001",
"wcag": "1.4.4 AA",
"severity": "serious",
"location": "index.html:5",
"summary": "The viewport metadata prevents browser zoom and pinch zoom.",
"fix": "Remove maximum-scale=1.0 and user-scalable=no from the viewport metadata.",
"evidence": "maximum-scale=1.0, user-scalable=no",
"component": "Viewport metadata"
}
],
"passed": [
"Responsive modal sizing uses viewport-relative min() and calc() expressions.",
"Data tables use overflow-x-auto for wide content."
],
"notes": [
"Static review only; runtime verification of 320 CSS px reflow, 400% zoom, and final rendered color composites was not performed."
]
}

{
"skill": "live-region-controller",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "LIVE-TOAST-REGION",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/Toast.tsx:63",
"summary": "The toast container is conditionally absent and re-created with each toast, so messages are not reliably announced; item-level role=alert creates another live region.",
"fix": "Keep one sr-only toast live region mounted at the app root, update its text on add, and render visual toast items without role=alert; use a separate persistent critical-error region only for genuine alerts.",
"evidence": "if (toasts.length === 0) return null; and role="alert" on ToastItem"
},
{
"rule": "LIVE-TOAST-POLITENESS",
"wcag": "n/a",
"severity": "moderate",
"location": "components/Toast.tsx:70",
"summary": "Every toast is forced assertive, so routine success and informational notices interrupt screen-reader speech.",
"fix": "Use aria-live="polite" for routine toasts and reserve assertive announcements for genuine critical failures.",
"evidence": "aria-live="assertive" on the toast container"
},
{
"rule": "LIVE-TOAST-TIMING",
"wcag": "2.2.1 A",
"severity": "moderate",
"confidence": "medium",
"location": "contexts/ToastContext.tsx:28",
"summary": "Toast messages disappear after three seconds without pause or user control, so screen-reader users may lose them before the announcement is read.",
"fix": "Keep status toasts until dismissed or provide pause, hover and focus controls with a configurable duration; do not remove while the toast or live-region text is focused.",
"evidence": "duration = 3000 and setTimeout(..., duration)"
},
{
"rule": "LIVE-CHAT-UPDATES",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/ChatStream.tsx:51",
"summary": "Chat loading and completed assistant responses have no persistent live status, so screen-reader users are not informed when generation starts or finishes.",
"fix": "Keep a sr-only role=status region mounted in ChatStream; announce a short analyzing state on loading and response completion afterward, while keeping streaming chunks out of the live region.",
"evidence": "Conditional ThinkingIndicator and message mapping without a status region"
},
{
"rule": "LIVE-CHAT-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/ChatStream.tsx:68",
"summary": "Chat error text appears dynamically without an alert or live region, so screen-reader users are not told that generation failed.",
"fix": "Keep a persistent sr-only role=alert region in ChatStream and update it with error; do not conditionally mount the alert with the error text.",
"evidence": "{error && (<div ...>{error}</div>)}"
},
{
"rule": "LIVE-COPY-STATUS",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/CodeToolbar.tsx:201",
"summary": "The copied status is a conditionally mounted live region, so the Copied announcement may be missed.",
"fix": "Keep a single sr-only aria-live=polite region mounted and update its text to Copied or Copy; do not conditionally mount a new live region.",
"evidence": "Conditional <span aria-live="polite"> for isCopied"
},
{
"rule": "LIVE-LOADING-STATUS",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/LoadingScreen.tsx:46",
"summary": "The full-screen loading status and changing percentage are visual-only, so screen-reader users are not informed that initialization is in progress.",
"fix": "Add a persistent sr-only role=status with the status text and expose the bar as role=progressbar with aria-valuemin, aria-valuemax and aria-valuenow; do not announce every 20 ms.",
"evidence": "Status text and progress bar have no live or progress semantics"
},
{
"rule": "LIVE-VOICE-STATUS",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/LiveInterface.tsx:18",
"summary": "Voice connection state and error text change visually without live announcements, leaving screen-reader users unaware of connecting, connected or failed states.",
"fix": "Keep a persistent sr-only role=status in LiveInterface for status and a persistent sr-only role=alert for errorMsg; update both from state.",
"evidence": "Status span and error div lack live semantics"
},
{
"rule": "LIVE-SEARCH-COUNT",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/GlobalSearchModal.tsx:110",
"summary": "Global search result counts and result lists change as the query changes without any live announcement.",
"fix": "Keep a sr-only role=status mounted in the dialog and update it with conversation and memory counts after query changes, with a short debounce.",
"evidence": "results useMemo and rendered counts have no live region"
},
{
"rule": "LIVE-CHAT-FILTER-COUNT",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/SessionList.tsx:145",
"summary": "Chat search and tag filtering change the visible list and result count without announcing the updated match count.",
"fix": "Keep a sr-only role=status mounted in SessionList and announce totalMatches after debounced search or tag changes.",
"evidence": "totalMatches is computed and rendered without a live region"
},
{
"rule": "LIVE-TEMPLATE-FILTER",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/TemplateLibraryView.tsx:109",
"summary": "Template search and category filtering update the result list without announcing the number of matching templates.",
"fix": "Keep a sr-only role=status mounted in the list view and announce filteredTemplates.length after search or category changes.",
"evidence": "filteredTemplates changes without a live region"
},
{
"rule": "LIVE-MEMORY-SEARCH",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/MemoryView.tsx:773",
"summary": "Saved-memory search updates the visible list without announcing the match count or empty result.",
"fix": "Keep a sr-only role=status mounted in MemoryView and announce filteredMemories.length or 'No memories match your search'.",
"evidence": "filteredMemories is rendered without a live region"
},
{
"rule": "LIVE-DOC-SEARCH",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/LegalPage.tsx:217",
"summary": "Document topic search updates sections without announcing result count or no-match state.",
"fix": "Keep a sr-only role=status mounted and announce filteredSections.length or no-match text after a short debounce.",
"evidence": "filteredSections changes without a live region"
},
{
"rule": "LIVE-ARTIFACT-FILTER",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/ArtifactsLibrary.tsx:246",
"summary": "Artifact search and category filtering update the grid without announcing the count or no-match state.",
"fix": "Keep a sr-only role=status mounted and announce filteredItems.length after search or filter changes.",
"evidence": "filteredItems and filter controls have no live region"
},
{
"rule": "LIVE-EVALUATION-FILTER",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/DecisionEvaluatorView.tsx:1676",
"summary": "Batch evaluation filtering and sorting update ranked rows, but the count and loading or completion state are not announced.",
"fix": "Keep a persistent sr-only role=status and announce the ranked-item count after filter or sort, evaluating when isEvaluating begins, and completion or error when results arrive.",
"evidence": "batchFilterQuery and isEvaluating are visual-only"
},
{
"rule": "LIVE-RUN-OUTPUT",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/CodeSandboxRunner.tsx:288",
"summary": "Code execution status and output logs change without any live announcement, so users do not know when execution completes or fails.",
"fix": "Keep a sr-only role=status mounted and announce the latest completion or error text, while leaving the full output log out of the live region.",
"evidence": "outputLogs is updated and rendered without live semantics"
},
{
"rule": "LIVE-INSTRUCTION-SAVED",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/SettingsModal.tsx:530",
"summary": "Custom-instruction saving changes the visible Saved indicator without announcing completion.",
"fix": "Keep a sr-only role=status mounted in SettingsModal and update it to Saved or Cleared after the operation.",
"evidence": "The Saved indicator is visual-only"
},
{
"rule": "LIVE-AVATAR-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/SettingsModal.tsx:446",
"summary": "Avatar validation errors appear dynamically without an alert or live region.",
"fix": "Keep a persistent sr-only role=alert in SettingsModal and update it with avatarError.",
"evidence": "{avatarError && (<p ...>{avatarError}</p>)}"
},
{
"rule": "LIVE-GENERATION-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/GenerationErrorCard.tsx:15",
"summary": "A generation error card appears without an alert or live region, so a screen-reader user may miss the failure.",
"fix": "Keep a persistent sr-only role=alert in the chat stream and update it with the error message, or give the error card a persistent alert region.",
"evidence": "Error card content has no live semantics"
},
{
"rule": "LIVE-CRITICAL-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/ErrorBoundary.tsx:28",
"summary": "The critical application error fallback appears without a live alert, so the failure is not announced.",
"fix": "Give the fallback a role=alert or keep a persistent alert region in the error boundary and update it with the critical error text.",
"evidence": "System Malfunction fallback has no live semantics"
},
{
"rule": "LIVE-MEMORY-SUGGESTION",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/MemorySuggestionBar.tsx:19",
"summary": "Personal Intelligence suggestions appear after a response without announcement.",
"fix": "Keep a sr-only role=status mounted in ChatInterface and announce the number of memory suggestions when suggestions change.",
"evidence": "The component returns null until suggestions exist and has no live region"
},
{
"rule": "LIVE-TOUR-STEP",
"wcag": "4.1.3 AA",
"severity": "moderate",
"confidence": "medium",
"location": "components/WelcomeTour.tsx:258",
"summary": "Welcome tour step titles and content change without an announcement, so screen-reader users may not know a new step appeared.",
"fix": "Keep a persistent sr-only role=status in WelcomeTour and announce the new step title and position, or move focus to the step title when each step changes.",
"evidence": "step.title and step.content change without live semantics"
},
{
"rule": "LIVE-MEMORY-SYNC",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/MemoryView.tsx:589",
"summary": "The memory list's initial sync status is visual-only, so screen-reader users are not told that memories are loading.",
"fix": "Keep a sr-only role=status mounted in MemoryView and announce syncing when isLoading, then memories loaded on completion.",
"evidence": "Syncing your memories text has no live semantics"
}
],
"passed": [
"AdminDashboardView has an unconditionally mounted role=status region for local AI state."
],
"notes": [
"Static code review only; actual announcement timing and screen-reader behavior require runtime verification."
]
}

{
"skill": "tables-data-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "TABLE-001",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/TableWrapper.tsx:61",
"summary": "The reusable Markdown table wrapper has no accessible table name.",
"fix": "Add a descriptive <caption> as the first child of the table, or give the table an aria-label/aria-labelledby when a caption is unsuitable.",
"evidence": "<table ref={tableRef} ... {...props}>",
"component": "Markdown table wrapper"
},
{
"rule": "TABLE-002",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/MarkdownRenderers.tsx:75",
"summary": "Markdown table header cells omit explicit column-header scope.",
"fix": "Set scope="col" on column headers and scope="row" on row headers, preserving any existing header props.",
"evidence": "<th className="..." {...props} />",
"component": "Markdown table headers"
},
{
"rule": "TABLE-005",
"wcag": "1.4.10 AA",
"severity": "serious",
"location": "components/TableWrapper.tsx:60",
"summary": "The horizontally scrollable Markdown table wrapper is not keyboard-focusable or named as a region.",
"fix": "Add role="region", a descriptive aria-label, and tabIndex={0} to the overflow-x-auto wrapper.",
"evidence": "<div className="overflow-x-auto custom-scrollbar">",
"component": "Markdown table wrapper"
},
{
"rule": "TABLE-001",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/CsvPreview.tsx:116",
"summary": "The CSV preview table has no caption or accessible name.",
"fix": "Add a descriptive <caption> such as "CSV data preview", or associate an aria-label/aria-labelledby with the table.",
"evidence": "<table className="min-w-full text-left text-sm whitespace-nowrap">",
"component": "CSV preview"
},
{
"rule": "TABLE-002",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/CsvPreview.tsx:120",
"summary": "CSV preview column headers omit explicit scope.",
"fix": "Add scope="col" to every generated header <th>.",
"evidence": "<th key={i} ...>{header}</th>",
"component": "CSV preview"
},
{
"rule": "TABLE-005",
"wcag": "1.4.10 AA",
"severity": "serious",
"location": "components/CsvPreview.tsx:115",
"summary": "The CSV preview's horizontal-scroll container is not keyboard-focusable or named.",
"fix": "Add role="region", aria-label="CSV data preview", and tabIndex={0} to the overflow-x-auto container.",
"evidence": "<div className="overflow-x-auto custom-scrollbar max-h-[400px]">",
"component": "CSV preview"
},
{
"rule": "TABLE-004",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/CsvPreview.tsx:128",
"summary": "An empty CSV preview renders only an empty table body without a helpful message.",
"fix": "Render a descriptive empty-state row spanning all columns, and announce filter/search-driven empty states through a polite live region.",
"evidence": "{body.map((row, i) => (...))}",
"component": "CSV preview"
},
{
"rule": "TABLE-001",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:853",
"summary": "ArtifactPanel CSV and Markdown preview tables lack accessible names.",
"fix": "Add a descriptive <caption> to both preview tables, or associate each table with an aria-label/aria-labelledby.",
"evidence": "CSV table at 853; Markdown table at 941",
"component": "ArtifactPanel previews"
},
{
"rule": "TABLE-002",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:857",
"summary": "ArtifactPanel CSV and Markdown preview headers omit explicit scope.",
"fix": "Add scope="col" to generated CSV headers and to Markdown column headers; use scope="row" for any row headers.",
"evidence": "CSV <th> at 857; Markdown <th> at 952",
"component": "ArtifactPanel previews"
},
{
"rule": "TABLE-005",
"wcag": "1.4.10 AA",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:851",
"summary": "ArtifactPanel's CSV and Markdown horizontal-scroll containers are not keyboard-focusable or named.",
"fix": "Add role="region", a descriptive aria-label, and tabIndex={0} to both overflow containers.",
"evidence": "CSV wrapper at 851; Markdown wrapper at 940",
"component": "ArtifactPanel previews"
},
{
"rule": "TABLE-004",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/ArtifactPanel.tsx:868",
"summary": "An empty CSV artifact preview renders no empty-state message.",
"fix": "Render a descriptive full-width empty-state row and announce dynamically produced empty states with a polite live region.",
"evidence": "{csvBody.map((row, i) => (...))}",
"component": "ArtifactPanel CSV preview"
},
{
"rule": "TABLE-001",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:401",
"summary": "The CSV table generated for PDF export has no accessible name.",
"fix": "Add a descriptive <caption> to the generated table, or add an aria-label/aria-labelledby.",
"evidence": "<table><thead>
h
e
a
d
H
t
m
l
<
/
t
h
e
a
d
>
<
t
b
o
d
y
>
headHtml</thead><tbody>{bodyHtml}</tbody></table>",
"component": "ArtifactPanel PDF export"
},
{
"rule": "TABLE-002",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:401",
"summary": "The CSV table generated for PDF export has header cells without scope.",
"fix": "Generate header cells as <th scope="col">.",
"evidence": "<th>${escapeHtml(h)}</th>",
"component": "ArtifactPanel PDF export"
},
{
"rule": "TABLE-001",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/AdminDashboardView.tsx:1045",
"summary": "Three Admin dashboard data tables lack accessible names.",
"fix": "Add a descriptive <caption> to each table, or add an appropriate aria-label/aria-labelledby.",
"evidence": "Tables at 1045, 1103, and 1233",
"component": "Admin dashboard tables"
},
{
"rule": "TABLE-002",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/AdminDashboardView.tsx:1048",
"summary": "Admin dashboard column headers omit explicit scope.",
"fix": "Add scope="col" to every header in the quota probe, usage ledger, and routing tables.",
"evidence": "Headers at 1048, 1106, and 1236",
"component": "Admin dashboard tables"
},
{
"rule": "TABLE-005",
"wcag": "1.4.10 AA",
"severity": "serious",
"location": "components/AdminDashboardView.tsx:1044",
"summary": "Three Admin dashboard horizontal-scroll containers are not keyboard-focusable or named.",
"fix": "Add role="region", a descriptive aria-label, and tabIndex={0} to each overflow-x-auto table wrapper.",
"evidence": "Wrappers at 1044, 1102, and 1232",
"component": "Admin dashboard tables"
},
{
"rule": "TABLE-001",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:139",
"summary": "The account-breakdown and normalized CSV template tables lack accessible names.",
"fix": "Add a descriptive <caption> to both template tables, or associate each with an aria-label/aria-labelledby.",
"evidence": "Tables at 139 and 589",
"component": "Artifact templates"
},
{
"rule": "TABLE-002",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:142",
"summary": "Artifact template table headers omit explicit scope.",
"fix": "Add scope="col" to static and dynamically generated header cells.",
"evidence": "Static <th> at 142; dynamic <th> generation at 616",
"component": "Artifact templates"
},
{
"rule": "TABLE-003",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:308",
"summary": "The account table's sortable headers are mouse-only and expose no aria-sort state.",
"fix": "Put a native button inside each <th>, add aria-sort="ascending", "descending", or "none" to the active header, and update it when sorting changes.",
"evidence": "th.addEventListener("click", ...); no aria-sort",
"component": "Account breakdown table"
},
{
"rule": "TABLE-005",
"wcag": "1.4.10 AA",
"severity": "serious",
"location": "data/artifactTemplates.ts:138",
"summary": "The account and normalized template table scroll containers are not keyboard-focusable or named.",
"fix": "Add role="region", a descriptive aria-label, and tabindex="0" to both .table-wrap containers.",
"evidence": "Table wrappers at 138 and 589",
"component": "Artifact templates"
},
{
"rule": "TABLE-004",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "data/artifactTemplates.ts:616",
"summary": "The normalized CSV template renders an empty table body with no descriptive empty state.",
"fix": "When body is empty, render a full-width row with a helpful message and announce it through a polite live region.",
"evidence": "document.getElementById("tbody").innerHTML = body.map(...).join("")",
"component": "Normalized CSV template"
},
{
"rule": "TABLE-006",
"wcag": "1.3.1 A",
"severity": "serious",
"location": "components/AdminDashboardView.tsx:670",
"summary": "Four KPI and metric grids use generic div markup without list or definition-list semantics.",
"fix": "Use <dl>/<dt>/<dd> for each label-value card grid, or use a semantic table when rows and columns are multidimensional.",
"evidence": "KPI grids at 670 and 1271; metrics grid at 808; mode mix at 1379",
"component": "Admin dashboard visual grids"
}
],
"passed": [
"No table pagination controls or virtualized table behavior were found.",
"No role="grid" or interactive table grid pattern was found.",
"No layout table markup was found.",
"The account-breakdown template's no-match row provides a helpful message.",
"Admin quota and usage empty states provide descriptive text.",
"No other sortable table controls were found."
],
"notes": [
"Static code review only; browser and screen-reader verification was not performed."
]
}
{
"skill": "modal-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "MODAL-001",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ConfirmationModal.tsx:63",
"summary": "The confirmation dialog does not trap focus, make the background inert, or restore focus to its trigger.",
"fix": "Use a native dialog opened with showModal(), or implement a focus loop, inert background, trigger reference, initial focus, and focus return.",
"evidence": "role="dialog" aria-modal="true" with no dialog ref, focus refs, inert handling, or focus-return code.",
"component": "ConfirmationModal"
},
{
"rule": "MODAL-002",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ConfirmationModal.tsx:47",
"summary": "A global Enter keydown handler confirms the action regardless of where keyboard focus is.",
"fix": "Remove the window-level Enter handler; activate confirmation only from the focused confirm button and preserve normal keyboard behavior.",
"evidence": "window.addEventListener('keydown', handleKeyDown); if (e.key === 'Enter') onConfirm();",
"component": "ConfirmationModal"
},
{
"rule": "MODAL-003",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "C:\Users\johnw\wesai\components\ConfirmationModal.tsx:63",
"summary": "Destructive confirmations use dialog semantics instead of alertdialog semantics and do not associate the message as a description.",
"fix": "Use role="alertdialog" for destructive confirmations and connect the message with aria-describedby.",
"evidence": "role="dialog" aria-labelledby="confirmation-modal-title"; the message paragraph has no aria-describedby link.",
"component": "ConfirmationModal"
},
{
"rule": "MODAL-004",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\GlobalSearchModal.tsx:90",
"summary": "The global search dialog focuses its input but does not trap focus or restore focus to the search trigger.",
"fix": "Use native showModal() or add a focus loop, inert background, trigger reference, and focus return after close.",
"evidence": "inputRef.current?.focus() exists, but there is no focus trap or trigger-ref focus restoration.",
"component": "GlobalSearchModal"
},
{
"rule": "MODAL-005",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\SettingsModal.tsx:195",
"summary": "The settings dialog does not establish initial focus, trap focus, make the background inert, or restore focus.",
"fix": "Use native showModal() or implement initial focus, focus looping, background inertness, and trigger focus restoration.",
"evidence": "role="dialog" aria-modal="true" with no focus refs or focus-management handlers.",
"component": "SettingsModal"
},
{
"rule": "MODAL-006",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\SidebarCustomizeModal.tsx:67",
"summary": "The sidebar customization dialog lacks Escape dismissal, initial focus, focus trapping, and focus return.",
"fix": "Use native showModal() or add Escape handling, initial focus, a focus loop, inert background, and trigger focus restoration.",
"evidence": "role="dialog" aria-modal="true" with no keydown handler or focus-management refs.",
"component": "SidebarCustomizeModal"
},
{
"rule": "MODAL-007",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\CodeSandboxRunner.tsx:191",
"summary": "The code sandbox dialog does not support Escape, initial focus, focus trapping, or focus return.",
"fix": "Use native showModal() or implement Escape close, initial focus, focus looping, background inertness, and trigger focus restoration.",
"evidence": "role="dialog" aria-modal="true"; only backdrop click and close-button click invoke onClose.",
"component": "CodeSandboxRunner"
},
{
"rule": "MODAL-008",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\WelcomeTour.tsx:238",
"summary": "The guided-tour dialog does not move focus into the dialog, trap focus, or restore focus after closing.",
"fix": "Move focus to the tour heading or first control, trap focus while open, make the background inert, and restore the trigger on close.",
"evidence": "role="dialog" aria-modal="true" with no focus refs or focus-management handlers.",
"component": "WelcomeTour"
},
{
"rule": "MODAL-009",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ImagePreview.tsx:40",
"summary": "The image preview is a modal overlay but has no dialog semantics, focus trapping, initial focus, or focus return.",
"fix": "Use a native dialog with showModal(), or add dialog semantics, an accessible name, focus loop, inert background, and trigger focus restoration.",
"evidence": "The outer fixed overlay is a div with onClick={onClose}; it has neither role nor aria-modal.",
"component": "ImagePreview"
},
{
"rule": "MODAL-010",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ArtifactsLibrary.tsx:442",
"summary": "The synthesis overlay is not exposed as a dialog and lacks Escape, focus management, and focus return.",
"fix": "Use native showModal() or add dialog semantics, accessible name, Escape handling, initial focus, focus loop, and trigger focus restoration.",
"evidence": "isSynthesisOpen renders a fixed div with no role, aria-modal, keydown handler, or focus refs.",
"component": "ArtifactsLibrary"
},
{
"rule": "MODAL-011",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\SidebarHeader.tsx:87",
"summary": "The sidebar popover has dialog semantics but no accessible name, Escape dismissal, or focus return.",
"fix": "Give the popover an accessible name, handle Escape, move focus appropriately when opened, and restore focus to the trigger on close.",
"evidence": "role="dialog" without aria-label or aria-labelledby; no keydown or focus-return handling.",
"component": "SidebarPopover"
},
{
"rule": "MODAL-012",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ModeSelector.tsx:38",
"summary": "The mode selector popover lacks an accessible popup role, Escape dismissal, initial focus, and focus return.",
"fix": "Use a menu or dialog pattern with an accessible name, Escape handling, initial focus, and trigger focus restoration.",
"evidence": "A fixed backdrop and fixed surface are divs with no role, aria-haspopup, accessible name, or keydown handling.",
"component": "ModeSelector"
},
{
"rule": "MODAL-013",
"wcag": "1.4.13 AA",
"severity": "moderate",
"location": "C:\Users\johnw\wesai\components\Tooltip.tsx:148",
"summary": "Tooltip content cannot be dismissed with Escape, hovered, or programmatically associated with its trigger.",
"fix": "Handle Escape, keep the tooltip hoverable, make it persist while hovered or focused, and associate it with aria-describedby.",
"evidence": "pointer-events-none, no Escape handler, and no aria-describedby/id association.",
"component": "Tooltip"
},
{
"rule": "MODAL-014",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\ArtifactPanel.tsx:493",
"summary": "The mobile artifact drawer is exposed only as an aside and lacks dialog semantics, focus trapping, initial focus, and focus return.",
"fix": "Use native showModal() for the mobile drawer, or add dialog semantics, an accessible name, focus loop, inert background, and trigger focus restoration.",
"evidence": "aside aria-label="Artifact Preview Panel" className="fixed inset-0 ..." with no role or focus management.",
"component": "ArtifactPanel"
},
{
"rule": "MODAL-015",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "C:\Users\johnw\wesai\components\Sidebar.tsx:125",
"summary": "The mobile sidebar drawer lacks dialog semantics, Escape dismissal, focus trapping, initial focus, and focus return.",
"fix": "Expose the mobile drawer as a dialog or navigation drawer with a name, Escape handling, initial focus, focus loop, inert background, and trigger focus restoration.",
"evidence": "The sidebar container has no role or aria-modal; Workspace adds a fixed backdrop but no focus management.",
"component": "Sidebar"
}
],
"notes": [
"This was a static code review; runtime focus behavior was not executed."
]
}

{
"skill": "keyboard-navigator",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "KB-001",
"wcag": "2.4.1 A",
"severity": "serious",
"location": "App.tsx:20",
"summary": "The application has no skip link and no focusable main-content target.",
"fix": "Add a first-focusable skip link to a main landmark with tabindex="-1", and move focus to that target when activated.",
"evidence": "Workspace is rendered directly without a skip link or main landmark."
},
{
"rule": "KB-002",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/Workspace.tsx:84",
"summary": "SPA view changes update activeView without moving keyboard focus to the newly shown view.",
"fix": "On each activeView change, focus a stable main heading or container with tabindex="-1"; restore the prior trigger when returning.",
"evidence": "setActiveView(...) changes views but no focus call follows."
},
{
"rule": "KB-003",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/MessageContent.tsx:49",
"summary": "Generated image preview is activated by a click-only div.",
"fix": "Use a native button containing the image, or add role="button", tabindex="0", and Enter/Space activation.",
"evidence": "<div ... onClick={() => onPreviewImage(content)}>."
},
{
"rule": "KB-004",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentGrid.tsx:73",
"summary": "Image attachment preview is activated by a click-only div.",
"fix": "Use a native button for the preview or implement role="button", tabindex="0", and Enter/Space activation.",
"evidence": "<div ... onClick={() => !isVideo && onPreview(...)}>."
},
{
"rule": "KB-005",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentPreviewList.tsx:46",
"summary": "Image preview in the attachment strip is activated by a click-only div.",
"fix": "Replace the div with a native button or add keyboard activation and focusability.",
"evidence": "<div className="absolute inset-0 cursor-zoom-in" onClick={...}>."
},
{
"rule": "KB-006",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/ConfirmationModal.tsx:63",
"summary": "The confirmation dialog does not move initial focus, trap Tab, or restore focus when closed.",
"fix": "Capture the trigger, focus the safest initial control on open, trap Tab/Shift+Tab within the dialog, and restore trigger focus on close.",
"evidence": "role="dialog" and aria-modal="true" are present without focus management."
},
{
"rule": "KB-007",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/ConfirmationModal.tsx:47",
"summary": "A global Enter handler confirms the dialog regardless of which control has focus.",
"fix": "Remove the window-level Enter handler and rely on native button activation; keep only Escape handling.",
"evidence": "if (e.key === 'Enter') { e.preventDefault(); onConfirm(); }."
},
{
"rule": "KB-008",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:137",
"summary": "The settings dialog does not trap focus or restore focus to the triggering control.",
"fix": "On open, focus the dialog or first control; trap Tab/Shift+Tab; on close restore focus to the settings trigger.",
"evidence": "Escape handling exists, but no focus capture, initial focus, or focus trap is implemented."
},
{
"rule": "KB-009",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:38",
"summary": "Global search focuses its input but does not trap focus or restore it after closing.",
"fix": "Capture the trigger, trap Tab/Shift+Tab within the dialog, and restore trigger focus after close.",
"evidence": "setTimeout(() => inputRef.current?.focus(), 50) exists without a focus trap or restoration."
},
{
"rule": "KB-010",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:191",
"summary": "The code sandbox has no Escape close behavior or focus management.",
"fix": "Add Escape handling, focus the dialog or editor on open, trap Tab, and restore focus to the opening control.",
"evidence": "The dialog only has click-based backdrop and close-button handlers."
},
{
"rule": "KB-011",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/ImagePreview.tsx:40",
"summary": "Image preview is not exposed as a dialog and does not manage initial or restored focus.",
"fix": "Add dialog semantics, move focus to the close control on open, trap Tab, and restore focus on close.",
"evidence": "The overlay has no role="dialog", aria-modal, focus move, or focus trap."
},
{
"rule": "KB-012",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/ImagePreview.tsx:50",
"summary": "The image-preview close button removes the outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
},
{
"rule": "KB-013",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/SidebarCustomizeModal.tsx:67",
"summary": "The customize-sidebar dialog lacks Escape handling and focus management.",
"fix": "Add Escape close, focus the dialog or first control on open, trap Tab, and restore focus on close.",
"evidence": "The dialog has only click-based backdrop and close-button handlers."
},
{
"rule": "KB-014",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/WelcomeTour.tsx:238",
"summary": "The welcome-tour dialog does not move focus, trap Tab, or restore focus.",
"fix": "Capture the trigger, focus the dialog or first control, trap Tab/Shift+Tab, and restore focus after completion.",
"evidence": "role="dialog" and aria-modal="true" are present without focus management."
},
{
"rule": "KB-015",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/ModeSelector.tsx:38",
"summary": "The mode popup cannot be dismissed with Escape.",
"fix": "Add a keydown Escape handler that closes the popup and restores focus to the mode trigger.",
"evidence": "The popup only closes through click handlers."
},
{
"rule": "KB-016",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/SidebarHeader.tsx:88",
"summary": "Sidebar popovers cannot be dismissed with Escape and do not manage focus.",
"fix": "Handle Escape, move focus into the popover when opened, and restore focus to the anchor on close.",
"evidence": "SidebarPopover has role="dialog" but only click-based close behavior."
},
{
"rule": "KB-017",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/MemoryView.tsx:401",
"summary": "Memory tabs do not implement the expected roving tab or arrow-key keyboard pattern.",
"fix": "Use one tabIndex=0 tab, tabIndex=-1 for others, and implement Left/Right, Home, and End navigation with focus movement.",
"evidence": "role="tab" buttons have no arrow-key handler or roving tabindex."
},
{
"rule": "KB-018",
"wcag": "2.1.1 A",
"severity": "moderate",
"location": "components/TemplateLibraryView.tsx:130",
"summary": "Template-category tabs do not implement roving focus or arrow-key navigation.",
"fix": "Use roving tabindex and implement Left/Right, Home, and End navigation.",
"evidence": "role="tab" buttons have no arrow-key handler or roving tabindex."
},
{
"rule": "KB-019",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/ArtifactPanel.tsx:695",
"summary": "Closing the artifact panel can leave focus on a removed control.",
"fix": "Capture the element that opened the panel and restore focus to it when the panel closes.",
"evidence": "closeArtifact() removes the panel without focus restoration."
},
{
"rule": "KB-020",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/EditMessageForm.tsx:30",
"summary": "Canceling or saving an inline message edit removes the focused editor without restoring focus.",
"fix": "On editor exit, restore focus to the message edit trigger or the resulting message action.",
"evidence": "onCancel() and onSave() switch out of the editor without focus restoration."
},
{
"rule": "KB-021",
"wcag": "2.4.3 A",
"severity": "moderate",
"location": "components/SessionItem.tsx:129",
"summary": "Canceling session-title editing removes the focused input without restoring focus.",
"fix": "After onCancelEdit(), restore focus to the session item or its edit trigger.",
"evidence": "Escape calls onCancelEdit() while the input is the active element."
},
{
"rule": "KB-022",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:111",
"summary": "The global-search input removes its outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
},
{
"rule": "KB-023",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:261",
"summary": "The sandbox editor removes its outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
},
{
"rule": "KB-024",
"wcag": "2.4.7 AA",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:1002",
"summary": "The artifact editor removes its outline without a replacement focus indicator.",
"fix": "Remove focus:outline-none or add a visible focus-visible ring or outline.",
"evidence": "className contains focus:outline-none with no focus-visible alternative."
}
],
"passed": [
"No positive tabindex values were found.",
"The admin-dashboard tablist implements roving tabindex and Arrow, Home, and End navigation.",
"PDF attachment tiles support Enter and Space activation.",
"The admin event scroll region is keyboard focusable with tabindex=0.",
"The code-block scroll region is keyboard focusable with tabindex=0."
]
}
{
"skill": "contrast-master",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "TEXT-001",
"wcag": "1.4.3 AA",
"severity": "serious",
"location": "components/WorkspaceViewShell.tsx:41",
"summary": "Light-theme secondary text is below the 4.5:1 normal-text threshold.",
"fix": "Use zinc-600 or darker for secondary text on the #f3f4f7 application background.",
"evidence": "text-zinc-500 on #f3f4f7 = 4.39:1; required 4.5:1.",
"component": "Workspace header subtitle"
},
{
"rule": "TEXT-002",
"wcag": "1.4.3 AA",
"severity": "serious",
"location": "components/ThinkingIndicator.tsx:14",
"summary": "Secondary text fails normal-text contrast in both themes.",
"fix": "Use zinc-600 on light surfaces and zinc-400 on the dark application background.",
"evidence": "text-zinc-400 on #f3f4f7 = 2.33:1; dark:text-zinc-500 on #020202 = 4.29:1.",
"component": "Thinking indicator"
},
{
"rule": "TEXT-003",
"wcag": "1.4.3 AA",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1164",
"summary": "Placeholder text is too low contrast in both themes.",
"fix": "Use zinc-600 placeholders on light surfaces and zinc-400 placeholders on dark surfaces.",
"evidence": "placeholder-zinc-400 on #f3f4f7 = 2.33:1; dark:placeholder-zinc-500 on #18181c = 3.66:1.",
"component": "Decision input"
},
{
"rule": "UI-001",
"wcag": "1.4.11 AA",
"severity": "serious",
"location": "components/ArtifactsLibrary.tsx:248",
"summary": "Input boundaries do not provide the required 3:1 contrast against adjacent surfaces.",
"fix": "Use a border color with at least 3:1 contrast, such as zinc-500 in light mode and zinc-400 in dark mode.",
"evidence": "border-zinc-200 against #f4f4f5 = 1.15:1; dark white/10 against #111114 = approximately 1.33:1.",
"component": "Artifact search input"
},
{
"rule": "FOCUS-001",
"wcag": "1.4.11 AA",
"severity": "serious",
"location": "components/HoverActions.tsx:10",
"summary": "The shared focus ring has insufficient contrast on light backgrounds.",
"fix": "Use an emerald-700 or darker focus ring in light mode and retain the brighter accent ring in dark mode.",
"evidence": "#34d399 focus ring against #f3f4f7 = 1.75:1; required 3:1.",
"component": "Shared focus ring"
},
{
"rule": "COLOR-001",
"wcag": "1.4.1 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:324",
"summary": "Accent palette selection is conveyed only by border and ring color.",
"fix": "Add aria-pressed and a visible checkmark or other non-color selected-state indicator.",
"evidence": "isSelected changes only border, background, and ring styling; no checkmark or aria-pressed is present.",
"component": "Accent palette selector"
},
{
"rule": "THEME-001",
"wcag": "n/a",
"severity": "minor",
"location": "hooks/useTheme.ts:6",
"summary": "The theme defaults to dark without honoring the operating-system color-scheme preference.",
"fix": "Initialize from prefers-color-scheme and listen for changes, while preserving an explicit saved user choice.",
"evidence": "useLocalStorage is initialized with 'dark'; no matchMedia('(prefers-color-scheme: dark)') check exists.",
"component": "Theme preference"
},
{
"rule": "MOTION-001",
"wcag": "2.3.3 AAA",
"severity": "moderate",
"location": "index.html:236",
"summary": "Infinite animation and smooth scrolling have no reduced-motion override.",
"fix": "Add a prefers-reduced-motion: reduce media query that disables smooth scrolling and reduces animations to a single near-instant iteration.",
"evidence": "The blinking cursor uses animation: blink 1s step-end infinite, and no prefers-reduced-motion rule exists.",
"component": "Global motion"
},
{
"rule": "ZOOM-001",
"wcag": "1.4.4 AA",
"severity": "serious",
"location": "index.html:5",
"summary": "The viewport metadata prevents browser zoom and pinch zoom.",
"fix": "Remove maximum-scale=1.0 and user-scalable=no from the viewport metadata.",
"evidence": "maximum-scale=1.0, user-scalable=no",
"component": "Viewport metadata"
}
],
"passed": [
"Responsive modal sizing uses viewport-relative min() and calc() expressions.",
"Data tables use overflow-x-auto for wide content."
],
"notes": [
"Static review only; runtime verification of 320 CSS px reflow, 400% zoom, and final rendered color composites was not performed."
]
}
{
"skill": "live-region-controller",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "LIVE-TOAST-REGION",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/Toast.tsx:63",
"summary": "The toast container is conditionally absent and re-created with each toast, so messages are not reliably announced; item-level role=alert creates another live region.",
"fix": "Keep one sr-only toast live region mounted at the app root, update its text on add, and render visual toast items without role=alert; use a separate persistent critical-error region only for genuine alerts.",
"evidence": "if (toasts.length === 0) return null; and role="alert" on ToastItem"
},
{
"rule": "LIVE-TOAST-POLITENESS",
"wcag": "n/a",
"severity": "moderate",
"location": "components/Toast.tsx:70",
"summary": "Every toast is forced assertive, so routine success and informational notices interrupt screen-reader speech.",
"fix": "Use aria-live="polite" for routine toasts and reserve assertive announcements for genuine critical failures.",
"evidence": "aria-live="assertive" on the toast container"
},
{
"rule": "LIVE-TOAST-TIMING",
"wcag": "2.2.1 A",
"severity": "moderate",
"confidence": "medium",
"location": "contexts/ToastContext.tsx:28",
"summary": "Toast messages disappear after three seconds without pause or user control, so screen-reader users may lose them before the announcement is read.",
"fix": "Keep status toasts until dismissed or provide pause, hover and focus controls with a configurable duration; do not remove while the toast or live-region text is focused.",
"evidence": "duration = 3000 and setTimeout(..., duration)"
},
{
"rule": "LIVE-CHAT-UPDATES",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/ChatStream.tsx:51",
"summary": "Chat loading and completed assistant responses have no persistent live status, so screen-reader users are not informed when generation starts or finishes.",
"fix": "Keep a sr-only role=status region mounted in ChatStream; announce a short analyzing state on loading and response completion afterward, while keeping streaming chunks out of the live region.",
"evidence": "Conditional ThinkingIndicator and message mapping without a status region"
},
{
"rule": "LIVE-CHAT-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/ChatStream.tsx:68",
"summary": "Chat error text appears dynamically without an alert or live region, so screen-reader users are not told that generation failed.",
"fix": "Keep a persistent sr-only role=alert region in ChatStream and update it with error; do not conditionally mount the alert with the error text.",
"evidence": "{error && (<div ...>{error}</div>)}"
},
{
"rule": "LIVE-COPY-STATUS",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/CodeToolbar.tsx:201",
"summary": "The copied status is a conditionally mounted live region, so the Copied announcement may be missed.",
"fix": "Keep a single sr-only aria-live=polite region mounted and update its text to Copied or Copy; do not conditionally mount a new live region.",
"evidence": "Conditional <span aria-live="polite"> for isCopied"
},
{
"rule": "LIVE-LOADING-STATUS",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/LoadingScreen.tsx:46",
"summary": "The full-screen loading status and changing percentage are visual-only, so screen-reader users are not informed that initialization is in progress.",
"fix": "Add a persistent sr-only role=status with the status text and expose the bar as role=progressbar with aria-valuemin, aria-valuemax and aria-valuenow; do not announce every 20 ms.",
"evidence": "Status text and progress bar have no live or progress semantics"
},
{
"rule": "LIVE-VOICE-STATUS",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/LiveInterface.tsx:18",
"summary": "Voice connection state and error text change visually without live announcements, leaving screen-reader users unaware of connecting, connected or failed states.",
"fix": "Keep a persistent sr-only role=status in LiveInterface for status and a persistent sr-only role=alert for errorMsg; update both from state.",
"evidence": "Status span and error div lack live semantics"
},
{
"rule": "LIVE-SEARCH-COUNT",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/GlobalSearchModal.tsx:110",
"summary": "Global search result counts and result lists change as the query changes without any live announcement.",
"fix": "Keep a sr-only role=status mounted in the dialog and update it with conversation and memory counts after query changes, with a short debounce.",
"evidence": "results useMemo and rendered counts have no live region"
},
{
"rule": "LIVE-CHAT-FILTER-COUNT",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/SessionList.tsx:145",
"summary": "Chat search and tag filtering change the visible list and result count without announcing the updated match count.",
"fix": "Keep a sr-only role=status mounted in SessionList and announce totalMatches after debounced search or tag changes.",
"evidence": "totalMatches is computed and rendered without a live region"
},
{
"rule": "LIVE-TEMPLATE-FILTER",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/TemplateLibraryView.tsx:109",
"summary": "Template search and category filtering update the result list without announcing the number of matching templates.",
"fix": "Keep a sr-only role=status mounted in the list view and announce filteredTemplates.length after search or category changes.",
"evidence": "filteredTemplates changes without a live region"
},
{
"rule": "LIVE-MEMORY-SEARCH",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/MemoryView.tsx:773",
"summary": "Saved-memory search updates the visible list without announcing the match count or empty result.",
"fix": "Keep a sr-only role=status mounted in MemoryView and announce filteredMemories.length or 'No memories match your search'.",
"evidence": "filteredMemories is rendered without a live region"
},
{
"rule": "LIVE-DOC-SEARCH",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/LegalPage.tsx:217",
"summary": "Document topic search updates sections without announcing result count or no-match state.",
"fix": "Keep a sr-only role=status mounted and announce filteredSections.length or no-match text after a short debounce.",
"evidence": "filteredSections changes without a live region"
},
{
"rule": "LIVE-ARTIFACT-FILTER",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/ArtifactsLibrary.tsx:246",
"summary": "Artifact search and category filtering update the grid without announcing the count or no-match state.",
"fix": "Keep a sr-only role=status mounted and announce filteredItems.length after search or filter changes.",
"evidence": "filteredItems and filter controls have no live region"
},
{
"rule": "LIVE-EVALUATION-FILTER",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/DecisionEvaluatorView.tsx:1676",
"summary": "Batch evaluation filtering and sorting update ranked rows, but the count and loading or completion state are not announced.",
"fix": "Keep a persistent sr-only role=status and announce the ranked-item count after filter or sort, evaluating when isEvaluating begins, and completion or error when results arrive.",
"evidence": "batchFilterQuery and isEvaluating are visual-only"
},
{
"rule": "LIVE-RUN-OUTPUT",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/CodeSandboxRunner.tsx:288",
"summary": "Code execution status and output logs change without any live announcement, so users do not know when execution completes or fails.",
"fix": "Keep a sr-only role=status mounted and announce the latest completion or error text, while leaving the full output log out of the live region.",
"evidence": "outputLogs is updated and rendered without live semantics"
},
{
"rule": "LIVE-INSTRUCTION-SAVED",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/SettingsModal.tsx:530",
"summary": "Custom-instruction saving changes the visible Saved indicator without announcing completion.",
"fix": "Keep a sr-only role=status mounted in SettingsModal and update it to Saved or Cleared after the operation.",
"evidence": "The Saved indicator is visual-only"
},
{
"rule": "LIVE-AVATAR-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/SettingsModal.tsx:446",
"summary": "Avatar validation errors appear dynamically without an alert or live region.",
"fix": "Keep a persistent sr-only role=alert in SettingsModal and update it with avatarError.",
"evidence": "{avatarError && (<p ...>{avatarError}</p>)}"
},
{
"rule": "LIVE-GENERATION-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/GenerationErrorCard.tsx:15",
"summary": "A generation error card appears without an alert or live region, so a screen-reader user may miss the failure.",
"fix": "Keep a persistent sr-only role=alert in the chat stream and update it with the error message, or give the error card a persistent alert region.",
"evidence": "Error card content has no live semantics"
},
{
"rule": "LIVE-CRITICAL-ERROR",
"wcag": "4.1.3 AA",
"severity": "serious",
"location": "components/ErrorBoundary.tsx:28",
"summary": "The critical application error fallback appears without a live alert, so the failure is not announced.",
"fix": "Give the fallback a role=alert or keep a persistent alert region in the error boundary and update it with the critical error text.",
"evidence": "System Malfunction fallback has no live semantics"
},
{
"rule": "LIVE-MEMORY-SUGGESTION",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/MemorySuggestionBar.tsx:19",
"summary": "Personal Intelligence suggestions appear after a response without announcement.",
"fix": "Keep a sr-only role=status mounted in ChatInterface and announce the number of memory suggestions when suggestions change.",
"evidence": "The component returns null until suggestions exist and has no live region"
},
{
"rule": "LIVE-TOUR-STEP",
"wcag": "4.1.3 AA",
"severity": "moderate",
"confidence": "medium",
"location": "components/WelcomeTour.tsx:258",
"summary": "Welcome tour step titles and content change without an announcement, so screen-reader users may not know a new step appeared.",
"fix": "Keep a persistent sr-only role=status in WelcomeTour and announce the new step title and position, or move focus to the step title when each step changes.",
"evidence": "step.title and step.content change without live semantics"
},
{
"rule": "LIVE-MEMORY-SYNC",
"wcag": "4.1.3 AA",
"severity": "moderate",
"location": "components/MemoryView.tsx:589",
"summary": "The memory list's initial sync status is visual-only, so screen-reader users are not told that memories are loading.",
"fix": "Keep a sr-only role=status mounted in MemoryView and announce syncing when isLoading, then memories loaded on completion.",
"evidence": "Syncing your memories text has no live semantics"
}
],
"passed": [
"AdminDashboardView has an unconditionally mounted role=status region for local AI state."
],
"notes": [
"Static code review only; actual announcement timing and screen-reader behavior require runtime verification."
]
}

{
"skill": "alt-text-headings",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "HEAD-001",
"wcag": "2.4.6 AA",
"severity": "serious",
"location": "components/ChatInterface.tsx:80",
"summary": "The chat view has no page-level H1; its first heading is H2.",
"fix": "Add a page-level H1 such as "WesAI Chat" to the chat view, then retain the empty-state heading as H2.",
"evidence": "ChatInterface renders EmptyState; EmptyState begins with <h2>What can I do for you?</h2>",
"component": "ChatInterface"
},
{
"rule": "LANDMARK-001",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "components/Workspace.tsx:370",
"summary": "The workspace and login routes lack a main landmark.",
"fix": "Wrap each route's primary page content in <main id="main">; retain the legal page's existing main landmark.",
"evidence": "Workspace and LoginPage render top-level div containers without <main>",
"component": "Workspace and LoginPage"
},
{
"rule": "SKIP-001",
"wcag": "2.4.1 A",
"severity": "serious",
"location": "App.tsx:17",
"summary": "No route provides a skip-navigation link to the main content.",
"fix": "Render a first-focusable skip link on every route, pointing to the route's main element via href="#main".",
"evidence": "No href="#main" or equivalent skip link exists in the SPA",
"component": "App routes"
},
{
"rule": "TITLE-001",
"wcag": "2.4.2 A",
"severity": "serious",
"location": "components/Workspace.tsx:84",
"summary": "The SPA title does not update when the active workspace view changes.",
"fix": "Add an effect that maps activeView to titles such as "Chat - WesAI", "Memory - WesAI", and "Admin & Quotas - WesAI".",
"evidence": "Only LegalPage updates document.title; activeView changes have no title update",
"component": "Workspace"
},
{
"rule": "HEAD-002",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "components/ConfirmationModal.tsx:79",
"summary": "Modal titles use H3 or H4, skipping the expected H2 level.",
"fix": "Use H2 for each dialog title and H3 for subordinate headings.",
"evidence": "<h3> in ConfirmationModal and WelcomeTour; <h4> in GlobalSearchModal; <h3> in CodeSandboxRunner",
"component": "ConfirmationModal, WelcomeTour, CodeSandboxRunner, GlobalSearchModal"
},
{
"rule": "HEAD-003",
"wcag": "1.3.1 A",
"severity": "moderate",
"confidence": "medium",
"location": "components/MarkdownRenderers.tsx:109",
"summary": "Arbitrary Markdown headings are emitted directly, which can create multiple H1s or skipped heading levels.",
"fix": "Remap Markdown H1 to a page-relative H2 and preserve sequential levels, or sanitize authored heading levels before rendering.",
"evidence": "h1 through h4 are mapped directly to matching HTML heading elements",
"component": "Markdown renderers"
},
{
"rule": "SVG-001",
"wcag": "1.1.1 A",
"severity": "serious",
"location": "components/WesAILogo.tsx:53",
"summary": "The brand SVG has no accessible name, while its icon variant is not hidden as decorative.",
"fix": "For the full logo add role="img" and a title or aria-label; for the icon variant add aria-hidden="true" and focusable="false".",
"evidence": "<svg> at lines 53 and 77 lacks role, title, aria-label, and decorative hidden state",
"component": "WesAILogo"
},
{
"rule": "SVG-002",
"wcag": "1.1.1 A",
"severity": "minor",
"location": "LoginPage.tsx:135",
"summary": "The decorative Google SVG beside visible button text is not hidden from assistive technology.",
"fix": "Add aria-hidden="true" and focusable="false" to the Google SVG.",
"evidence": "<svg className="w-4 h-4 shrink-0"> has no aria-hidden attribute",
"component": "LoginPage"
},
{
"rule": "SVG-003",
"wcag": "1.1.1 A",
"severity": "minor",
"location": "components/WelcomeTour.tsx:188",
"summary": "The decorative tour spotlight SVG is not hidden from the accessibility tree.",
"fix": "Add aria-hidden="true" and focusable="false" to the spotlight SVG.",
"evidence": "<svg className="absolute inset-0..."> contains only visual mask and highlight rectangles",
"component": "WelcomeTour"
},
{
"rule": "ICON-001",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/ChatInterface.tsx:92",
"summary": "The icon-only reset-thread button has no accessible name.",
"fix": "Add aria-label="Reset thread context" to the button.",
"evidence": "<button><RotateCcw /></button> has no aria-label or visible text",
"component": "ChatInterface"
},
{
"rule": "ICON-002",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/LiveInterface.tsx:50",
"summary": "The microphone and end-session icon-only controls lack accessible names.",
"fix": "Add aria-label="Mute microphone" and aria-label="End session"; expose mute state with aria-pressed if it becomes functional.",
"evidence": "<button><Mic /></button> and <button><PhoneOff /></button> have no accessible name",
"component": "LiveInterface"
},
{
"rule": "ALT-001",
"wcag": "1.1.1 A",
"severity": "moderate",
"confidence": "medium",
"location": "components/MessageContent.tsx:52",
"summary": "Generated and attachment images use generic alt text that does not describe their content.",
"fix": "Pass a content-specific description from the prompt or file metadata; use alt="" only for decorative images.",
"evidence": ""Generated content", "preview", "attachment", and "Content Preview" are used as alt text",
"component": "Image previews and attachments"
},
{
"rule": "ALT-002",
"wcag": "1.1.1 A",
"severity": "moderate",
"location": "components/GroundingSources.tsx:48",
"summary": "A decorative favicon is announced as the generic text "favicon".",
"fix": "Set alt="" because the adjacent domain text already conveys the information.",
"evidence": "<img alt="favicon"> appears beside the source domain",
"component": "GroundingSources"
},
{
"rule": "LANG-001",
"wcag": "3.1.1 A",
"severity": "serious",
"location": "components/ArtifactPreview.tsx:54",
"summary": "Generated artifact-preview documents omit a page language.",
"fix": "Set <html lang="en"> in the fragment and SVG wrapper documents, or derive the language from the artifact content.",
"evidence": "The fallback wrapper uses <html> without a lang attribute",
"component": "ArtifactPreview"
},
{
"rule": "TITLE-002",
"wcag": "2.4.2 A",
"severity": "serious",
"location": "components/ArtifactPreview.tsx:54",
"summary": "Generated artifact-preview documents omit a document title.",
"fix": "Add a descriptive <title> to the fragment and SVG wrapper documents.",
"evidence": "The fallback wrapper has <head> but no <title>",
"component": "ArtifactPreview"
},
{
"rule": "LANG-002",
"wcag": "3.1.1 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:61",
"summary": "The HTML sandbox document omits a page language.",
"fix": "Set <html lang="en"> in the sandbox document, or derive the language from the executed code.",
"evidence": "doc.write creates <html> without a lang attribute",
"component": "CodeSandboxRunner"
},
{
"rule": "TITLE-003",
"wcag": "2.4.2 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:61",
"summary": "The HTML sandbox document omits a document title.",
"fix": "Add a descriptive <title> such as "HTML Sandbox Preview" to the generated document.",
"evidence": "The sandbox wrapper has <head> but no <title>",
"component": "CodeSandboxRunner"
},
{
"rule": "LANG-003",
"wcag": "3.1.1 A",
"severity": "serious",
"location": "utils/artifactExtractor.ts:282",
"summary": "The generated print-document wrapper omits a page language.",
"fix": "Set <html lang="en"> in the print wrapper, or derive the language from the document content.",
"evidence": "printHtmlAsPdf creates <html> without a lang attribute",
"component": "artifactExtractor"
}
],
"passed": [
"index.html declares lang="en".",
"LegalPage updates document.title for privacy and terms routes.",
"UserAvatar uses a profile-specific descriptive alt text."
],
"notes": [
"Static code review only; actual image content and runtime document-title behavior require runtime or visual verification."
]
}
{
"skill": "forms-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "FORM-LABEL-001",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:669",
"summary": "Multiple Memory controls rely on placeholders and have no accessible name.",
"fix": "Add explicit labels or aria-label/aria-labelledby to the import textarea, new-memory input, search input, edit textarea and custom-instructions textarea.",
"evidence": "Unlabeled controls at lines 669, 742, 771, 817 and 892; each relies on placeholder text.",
"component": "MemoryView"
},
{
"rule": "FORM-LABEL-002",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:513",
"summary": "The custom-instructions textarea has no programmatically associated label.",
"fix": "Associate the visible Custom instructions text with the textarea using a label/for pair or aria-labelledby; also associate the character-count text with aria-describedby.",
"evidence": "Textarea has placeholder and maxLength but neither label nor aria-label; character count has no id.",
"component": "SettingsModal"
},
{
"rule": "FORM-LABEL-003",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/EditMessageForm.tsx:22",
"summary": "The edit-message textarea has no accessible name.",
"fix": "Add a visible label or aria-label such as Edit message.",
"evidence": "Textarea has value/onChange but no label, aria-label or aria-labelledby.",
"component": "EditMessageForm"
},
{
"rule": "FORM-LABEL-004",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/CodeSandboxRunner.tsx:258",
"summary": "The live source editor textarea has no accessible name.",
"fix": "Associate the Live Source Editor heading with the textarea or add aria-label="Live source editor".",
"evidence": "The visible heading is separate from the textarea, which has no labeling attribute.",
"component": "CodeSandboxRunner"
},
{
"rule": "FORM-LABEL-005",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:105",
"summary": "The global-search input has no accessible name.",
"fix": "Add aria-label="Search all conversations and saved memories" and use a search landmark/container with role="search".",
"evidence": "The dialog has aria-label="Global Search", but the input has only placeholder text.",
"component": "GlobalSearchModal"
},
{
"rule": "FORM-LABEL-006",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/LegalPage.tsx:215",
"summary": "The document-topic search input has no accessible name.",
"fix": "Add aria-label="Search topics in this document" and place the control in a role="search" container.",
"evidence": "Input has placeholder text only and no labeling attribute.",
"component": "LegalPage"
},
{
"rule": "FORM-LABEL-007",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SessionItem.tsx:112",
"summary": "The session-title edit input has no accessible name.",
"fix": "Add aria-label="Edit session title" or associate a visible label.",
"evidence": "The input has value/onChange but no label or aria-label.",
"component": "SessionItem"
},
{
"rule": "FORM-LABEL-008",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1235",
"summary": "The bulk-paste textarea has no accessible name.",
"fix": "Add a visible label or aria-label such as Paste multiple items.",
"evidence": "Textarea has placeholder text only.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-LABEL-009",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1392",
"summary": "Several rule-editor controls rely on placeholders and have no accessible names.",
"fix": "Add unique labels or aria-label values to rule instructions, true/false descriptions, choice labels/descriptions and score levels.",
"evidence": "Unlabeled inputs at lines 1392, 1404, 1413, 1429, 1442 and 1500.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-LABEL-010",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:712",
"summary": "API request textarea labels are not associated with their controls.",
"fix": "Use label for/id pairs for Headers JSON and Request Body, or add aria-labelledby to each textarea.",
"evidence": "Separate label elements at lines 712 and 714 have no for attribute.",
"component": "Artifact templates"
},
{
"rule": "FORM-LABEL-011",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:813",
"summary": "Financial projection labels are not associated with their inputs.",
"fix": "Add matching for/id attributes to every financial label and input.",
"evidence": "Seven label elements at lines 813-819 are separate from inputs and have no for attribute.",
"component": "Artifact templates"
},
{
"rule": "FORM-LABEL-012",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:989",
"summary": "The generated task-status select has no accessible name.",
"fix": "Add an aria-label such as Task status or use a visible label with for/id.",
"evidence": "Dynamic status select is rendered with class status-sel but no label or aria-label.",
"component": "Artifact templates"
},
{
"rule": "FORM-REQUIRED-001",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/AdminDashboardView.tsx:1518",
"summary": "The logically required admin-email field is not marked required.",
"fix": "Add required and an explicit visible required indicator; keep aria-invalid and aria-describedby synchronized.",
"evidence": "Validation rejects an empty value, but the input has neither required nor aria-required.",
"component": "AdminDashboardView"
},
{
"rule": "FORM-REQUIRED-002",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "data/artifactTemplates.ts:945",
"summary": "The required task-title field is placeholder-only and has no visible required indication.",
"fix": "Add a visible label, a persistent required marker, and an accessible name; retain required for native validation.",
"evidence": "Input has required and placeholder text but no label or visible required marker.",
"component": "Artifact templates"
},
{
"rule": "FORM-FOCUS-001",
"wcag": "2.4.3 A",
"severity": "moderate",
"confidence": "medium",
"location": "components/AdminDashboardView.tsx:288",
"summary": "Invalid admin-email submission does not move focus to the first error.",
"fix": "When validation fails, focus the admin-email input after rendering the error, for example with requestAnimationFrame.",
"evidence": "The invalid branches setAllowlistError and return without focusing the input.",
"component": "AdminDashboardView"
},
{
"rule": "FORM-ERROR-001",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:446",
"summary": "The avatar-upload error is neither announced nor associated with the upload control.",
"fix": "Give the error an id and role="alert", and link it with aria-describedby on the upload button/file input.",
"evidence": "avatarError renders as a plain paragraph with no id, role or aria-live.",
"component": "SettingsModal"
},
{
"rule": "FORM-ERROR-002",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "components/InputArea.tsx:104",
"summary": "The attachment-upload error is neither announced nor associated with the upload control.",
"fix": "Use a role="alert" error region and link it with aria-describedby on the upload button.",
"evidence": "errorMsg renders as a plain div with no live region or described-by relationship.",
"component": "InputArea"
},
{
"rule": "FORM-ERROR-003",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1579",
"summary": "The file-processing error is neither announced nor associated with the file input.",
"fix": "Give the error role="alert", add an id, and reference it with aria-describedby on the file input/upload button.",
"evidence": "errorMsg is rendered as plain text without role, aria-live or aria-describedby.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-ERROR-004",
"wcag": "3.3.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:412",
"summary": "The JSON Explorer validation error is not announced or associated with the textarea.",
"fix": "Make errorBox a role="alert" live region and set aria-describedby="errorBox" on rawInput when an error exists.",
"evidence": "errorBox is hidden/displayed dynamically but has no role or aria-live.",
"component": "Artifact templates"
},
{
"rule": "FORM-FILE-001",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/SettingsModal.tsx:391",
"summary": "The avatar upload lacks persistent format/size guidance and upload-status announcement.",
"fix": "Add persistent accepted-format and 5 MB guidance with aria-describedby, and announce upload completion/progress in a live region.",
"evidence": "The file input has accept but no description; upload button text changes without a live region.",
"component": "SettingsModal"
},
{
"rule": "FORM-FILE-002",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/InputArea.tsx:88",
"summary": "The attachment upload lacks persistent size guidance and live upload status.",
"fix": "Add an aria-describedby help text containing supported formats and size limit, and announce processing/completion through a live region.",
"evidence": "The hidden file input has accept={acceptTypes}, but no associated help text or status region.",
"component": "InputArea"
},
{
"rule": "FORM-FILE-003",
"wcag": "3.3.2 AA",
"severity": "moderate",
"location": "components/DecisionEvaluatorView.tsx:1139",
"summary": "The evaluation file upload lacks persistent format/size guidance and live processing status.",
"fix": "Add persistent accepted-format and 15 MB guidance via aria-describedby and announce processing/completion in a live region.",
"evidence": "The placeholder mentions formats, but the file input has no description and processing has no status region.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-FILE-004",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/MemoryView.tsx:709",
"summary": "The chat-import upload does not expose the selected filename.",
"fix": "After selection, show the selected filename in persistent text and announce success or failure through a live region.",
"evidence": "The file input value is cleared immediately and the UI only shows the static Add .json file button.",
"component": "MemoryView"
},
{
"rule": "FORM-FILE-005",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "data/artifactTemplates.ts:114",
"summary": "The styled file-upload labels are not keyboard-operable.",
"fix": "Replace the label-wrapped hidden input with a real keyboard-focusable button that triggers the native file input.",
"evidence": "The label elements at lines 114, 397 and 567 wrap hidden file inputs; labels are not tab stops.",
"component": "Artifact templates"
},
{
"rule": "FORM-GROUP-001",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "components/DecisionEvaluatorView.tsx:1260",
"summary": "Dynamic batch-item and rule cards are not semantically grouped.",
"fix": "Use fieldset/legend for each batch-item and rule card, with a legend containing the item/rule number.",
"evidence": "Repeated cards contain multiple controls but use only div containers.",
"component": "DecisionEvaluatorView"
},
{
"rule": "FORM-GROUP-002",
"wcag": "1.3.1 A",
"severity": "moderate",
"location": "data/artifactTemplates.ts:813",
"summary": "Related artifact-template form controls lack semantic grouping.",
"fix": "Use fieldset/legend for the financial projection fields and the task-add form.",
"evidence": "Financial inputs at lines 813-819 and task-add controls at lines 944-951 use div/form containers without fieldset/legend.",
"component": "Artifact templates"
}
],
"passed": [
"AdminDashboard email input has an explicit label and autocomplete="email".",
"AdminDashboard email error uses aria-invalid, aria-describedby and role="alert".",
"InputArea message textarea has aria-label="Message input".",
"ArtifactPanel code editor textarea has aria-label="HTML artifact source editor".",
"TemplateLibraryView, ArtifactsLibrary, SidebarHeader and DecisionEvaluator filter inputs have accessible names.",
"Custom switches expose aria-checked and accessible names.",
"No password fields or personal-data fields requiring additional autocomplete attributes were found.",
"No multi-step or wizard forms were found.",
"No native checkbox/radio groups requiring fieldset were found."
],
"notes": [
"Static code review only; focus movement, live-region announcement and browser validation behavior require runtime verification.",
"The audit examined React components and raw HTML embedded in data/artifactTemplates.ts."
]
}
{
"skill": "aria-specialist",
"scope": [
"C:\Users\johnw\wesai"
],
"findings": [
{
"rule": "ARIA-001",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:105",
"summary": "The global search input has no accessible name because its placeholder is not a label.",
"fix": "Add a visible label associated with the input, or add aria-label="Search conversations and memories".",
"evidence": "<input type="text" placeholder="Search across all conversations and saved memories..." />",
"component": "GlobalSearchModal"
},
{
"rule": "ARIA-002",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/LegalPage.tsx:215",
"summary": "The document search input relies on placeholder text and has no accessible name.",
"fix": "Associate a visible label with the input using htmlFor/id, or add aria-label="Search topics in this document".",
"evidence": "<input type="text" placeholder="Search topics in this document..." />",
"component": "LegalPage"
},
{
"rule": "ARIA-003",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:669",
"summary": "Multiple Memory view fields have placeholders but no programmatic labels.",
"fix": "Add associated visible labels or aria-label values for import text, new memory, saved-memory search, and custom instructions.",
"evidence": "Four text fields/textareas use placeholder without label or aria-label.",
"component": "MemoryView"
},
{
"rule": "ARIA-004",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SettingsModal.tsx:513",
"summary": "The custom-instructions textarea is not associated with its visible SettingsRow title.",
"fix": "Give the textarea an id and associate it with a label, or add aria-label="Custom instructions".",
"evidence": "<textarea placeholder="For example: Be concise..." />",
"component": "SettingsModal"
},
{
"rule": "ARIA-005",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/DecisionEvaluatorView.tsx:1391",
"summary": "Several decision-rule and batch-paste fields have placeholders but no accessible names.",
"fix": "Add associated labels or unique aria-label values for rule instructions, true/false descriptions, choice pairs, score levels, and bulk-paste text.",
"evidence": "Multiple inputs/textareas omit label and aria-label.",
"component": "DecisionEvaluatorView"
},
{
"rule": "ARIA-006",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/EmptyState.tsx:131",
"summary": "Generic divs use aria-label, but generic elements do not support accessible naming.",
"fix": "Add role="group" to the capability-category and capability-list containers, retaining their aria-label values.",
"evidence": "<div aria-label="Capability categories"> and <div aria-label="... capabilities">",
"component": "EmptyState"
},
{
"rule": "ARIA-007",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/CodeBlock.tsx:208",
"summary": "The scrollable code container uses aria-label on a generic div, which is not nameable.",
"fix": "Add role="group" to the scrollable container or use a named semantic section.",
"evidence": "<div tabIndex={0} aria-label="Scrollable code content">",
"component": "CodeBlock"
},
{
"rule": "ARIA-008",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/CodeToolbar.tsx:70",
"summary": "The code-size span uses aria-label on a generic span, so the label may be ignored.",
"fix": "Remove aria-label and expose the complete text in the span, or add visually hidden text for lines and characters.",
"evidence": "<span aria-label={${lineCount} lines, ${characterCount} characters}>",
"component": "CodeToolbar"
},
{
"rule": "ARIA-009",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/SessionItem.tsx:157",
"summary": "The tag span uses aria-label on a generic span, so the Tags announcement may be ignored.",
"fix": "Use visually hidden text such as <span className="sr-only">Tags: </span> before the visible tag text.",
"evidence": "<span aria-label={Tags: ${tags.join(', ')}}>",
"component": "SessionItem"
},
{
"rule": "ARIA-010",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/EmptyState.tsx:139",
"summary": "The category buttons reference an empty-state capabilities element that is absent when no category is active.",
"fix": "Always render the controlled container and hide it when inactive, or remove aria-controls until the target exists.",
"evidence": "aria-controls="empty-state-capabilities" with conditional target rendering",
"component": "EmptyState"
},
{
"rule": "ARIA-011",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/AdminDashboardView.tsx:537",
"summary": "Inactive admin tabs reference panel IDs that are not present because only the active panel is rendered.",
"fix": "Render all tabpanels with hidden when inactive, or remove aria-controls for panels that do not exist.",
"evidence": "aria-controls={admin-panel-${tab.id}} with conditional active-tab panel rendering",
"component": "AdminDashboardView"
},
{
"rule": "ARIA-012",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:415",
"summary": "Memory subviews use tab roles but omit the required tab-panel associations, roving tabIndex, and arrow-key behavior.",
"fix": "Implement the complete tab pattern with ids, aria-controls, tabpanels, roving tabIndex, and Arrow/Home/End handling, or use buttons with aria-pressed.",
"evidence": "role="tab" with aria-selected but no id, aria-controls, tabIndex, or keyboard handler",
"component": "MemoryView"
},
{
"rule": "ARIA-013",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/TemplateLibraryView.tsx:143",
"summary": "Template category tabs omit required tab-panel associations and keyboard navigation.",
"fix": "Implement complete tab semantics and keyboard navigation, or expose category filtering with native buttons and aria-pressed.",
"evidence": "role="tab" with aria-selected but no id, aria-controls, tabIndex, or keyboard handler",
"component": "TemplateLibraryView"
},
{
"rule": "ARIA-014",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SessionItem.tsx:89",
"summary": "A role=button container contains nested interactive inputs and buttons, creating invalid nested interactive controls.",
"fix": "Separate the session-selection action from action controls, using a native button for selection and sibling native buttons for actions.",
"evidence": "<div role="button"> contains edit input and action buttons",
"component": "SessionItem"
},
{
"rule": "ARIA-015",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/AttachmentGrid.tsx:41",
"summary": "A PDF preview uses a div with role=button instead of native button semantics.",
"fix": "Replace the clickable div with a native button, preserving its visible text as the accessible name.",
"evidence": "<div role={isPdf ? 'button' : undefined} tabIndex={...} onKeyDown={...}>",
"component": "AttachmentGrid"
},
{
"rule": "ARIA-016",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentGrid.tsx:70",
"summary": "The image attachment preview is click-only and has no keyboard-operable accessible control.",
"fix": "Use a native button wrapping the image and give it an accessible label such as "Preview attachment".",
"evidence": "<div onClick={() => onPreview(...)}>",
"component": "AttachmentGrid"
},
{
"rule": "ARIA-017",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/AttachmentPreviewList.tsx:44",
"summary": "The image preview overlay is click-only and cannot be activated by keyboard.",
"fix": "Replace the overlay div with a native button labeled for previewing the attachment.",
"evidence": "<div className="absolute inset-0 cursor-zoom-in" onClick={...}>",
"component": "AttachmentPreviewList"
},
{
"rule": "ARIA-018",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/UserAvatar.tsx:37",
"summary": "A clickable avatar uses a div with no role, tabIndex, or keyboard activation.",
"fix": "Render a native button when onClick is provided, or omit click behavior from the avatar component.",
"evidence": "<div onClick={onClick}>",
"component": "UserAvatar"
},
{
"rule": "ARIA-019",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/ArtifactPanel.tsx:510",
"summary": "The interactive resize separator is mouse-only and lacks a focusable keyboard interface.",
"fix": "Add tabIndex={0}, aria-valuenow, and Arrow-key resizing behavior for the separator.",
"evidence": "role="separator" with onMouseDown but no tabIndex or keyboard handler",
"component": "ArtifactPanel"
},
{
"rule": "ARIA-020",
"wcag": "4.1.2 A",
"severity": "moderate",
"location": "components/Tooltip.tsx:151",
"summary": "Tooltips are rendered with role=tooltip but no id or trigger association.",
"fix": "Generate a tooltip id and clone the trigger with aria-describedby pointing to that id while open.",
"evidence": "role="tooltip" without id; trigger wrappers have no aria-describedby",
"component": "Tooltip"
},
{
"rule": "ARIA-021",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/SidebarHeader.tsx:91",
"summary": "The sidebar popover has role=dialog but no accessible name.",
"fix": "Add aria-label="Sidebar options" or aria-labelledby pointing to a visible heading.",
"evidence": "<div role="dialog" ...>",
"component": "SidebarHeader"
},
{
"rule": "ARIA-022",
"wcag": "2.4.3 A",
"severity": "serious",
"location": "components/GlobalSearchModal.tsx:89",
"summary": "Modal dialogs set aria-modal but do not consistently move focus into the dialog, trap Tab, or restore focus on close.",
"fix": "Add a reusable focus-trap that focuses the dialog on open, cycles focus within it, and restores the invoking element on close.",
"evidence": "role="dialog" and aria-modal occur without focus-trap or restore-focus logic",
"component": "Modal dialogs"
},
{
"rule": "ARIA-023",
"wcag": "2.1.1 A",
"severity": "serious",
"location": "components/ConfirmationModal.tsx:40",
"summary": "A global Enter keydown handler confirms the modal even when focus is on the Cancel button.",
"fix": "Remove the global Enter handler and rely on native button activation for Confirm and Cancel.",
"evidence": "window keydown listener calls onConfirm() for every Enter key",
"component": "ConfirmationModal"
},
{
"rule": "ARIA-024",
"wcag": "4.1.2 A",
"severity": "serious",
"location": "components/MemoryView.tsx:779",
"summary": "The saved-memory clear-search button contains only an icon and has no accessible name.",
"fix": "Add aria-label="Clear memory search" to the button.",
"evidence": "<button onClick={() => setSearchQuery('')}><X size={14} /></button>",
"component": "MemoryView"
}
],
"notes": [
"Static code review only; runtime focus behavior was not executed."
]
}
```






