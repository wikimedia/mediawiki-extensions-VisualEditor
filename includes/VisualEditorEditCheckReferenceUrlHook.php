<?php
/**
 * @file
 * @ingroup Extensions
 * @copyright 2011-2021 VisualEditor Team and others; see AUTHORS.txt
 * @license MIT
 */

namespace MediaWiki\Extension\VisualEditor;

use MediaWiki\Context\IContextSource;
use MediaWiki\Page\PageReference;

interface VisualEditorEditCheckReferenceUrlHook {

	/**
	 * This hook is executed by the editcheckreferenceurl API when a URL has passed the
	 * built-in checks (BlockedExternalDomains and SpamBlacklist), so that extensions can
	 * apply their own rules on top. It never runs for a URL that is already blocked.
	 *
	 * A handler that does not allow the URL adds a verdict to $verdicts:
	 *
	 * - 'result': 'blocked' or 'discouraged'
	 * - 'message': MessageSpecifier, why the URL is not allowed, shown to the editor
	 * - 'handler': string, a name for the handler that gives the verdict, e.g. the name of
	 *   the extension. Clients use it to know whose verdict they show.
	 * - 'link': MessageSpecifier, optional. The label of a link, e.g. "Check accepted
	 *   sources". The API returns it apart from the message, so the label must make sense
	 *   on its own. Clients show it after the message, and decide what it opens.
	 *
	 * Handlers only add verdicts. They must not change or remove the verdicts of other
	 * handlers. The API uses the most severe verdict: 'blocked', then 'discouraged'. Of
	 * two verdicts with the same result, the first one is used.
	 *
	 * Clients show what they support. The link inspector only refuses a 'blocked' URL,
	 * and does not show the reason.
	 *
	 * @param string $url URL being checked, always with a scheme. Bare domains and
	 *  protocol-relative URLs get https.
	 * @param PageReference|null $page Page being edited, if the client said which
	 * @param string|null $source Feature asking, as the client gave it, e.g. 'citation' or
	 *  'link'. Null when the client does not say. A handler whose rules apply only to some
	 *  features must check it.
	 * @param IContextSource $context Request context, for the user and session
	 * @param array[] &$verdicts Verdicts of the handlers
	 */
	public function onVisualEditorEditCheckReferenceUrl(
		string $url,
		?PageReference $page,
		?string $source,
		IContextSource $context,
		array &$verdicts
	): void;

}
