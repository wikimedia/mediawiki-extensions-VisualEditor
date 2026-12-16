<?php

namespace MediaWiki\Extension\VisualEditor\EditCheck;

use MediaWiki\Api\ApiBase;
use MediaWiki\Api\ApiMain;
use MediaWiki\Api\ApiUsageException;
use MediaWiki\Extension\AbuseFilter\BlockedDomains\BlockedDomainValidator;
use MediaWiki\Extension\AbuseFilter\BlockedDomains\IBlockedDomainStorage;
use MediaWiki\Extension\SpamBlacklist\BaseBlacklist;
use MediaWiki\Extension\VisualEditor\VisualEditorHookRunner;
use MediaWiki\HookContainer\HookContainer;
use MediaWiki\Logger\LoggerFactory;
use MediaWiki\Registration\ExtensionRegistry;
use MediaWiki\Title\TitleFactory;
use MediaWiki\Utils\UrlUtils;
use Wikimedia\Message\MessageSpecifier;
use Wikimedia\ParamValidator\ParamValidator;

class ApiEditCheckReferenceUrl extends ApiBase {

	/** Results that a handler can give, the most severe first */
	private const RESULTS = [ 'blocked', 'discouraged' ];

	private readonly VisualEditorHookRunner $hookRunner;

	public function __construct(
		ApiMain $main,
		string $name,
		HookContainer $hookContainer,
		private readonly TitleFactory $titleFactory,
		private readonly UrlUtils $urlUtils,
		private readonly ?IBlockedDomainStorage $blockedDomainStorage,
		private readonly ?BlockedDomainValidator $blockedDomainValidator,
	) {
		parent::__construct( $main, $name );
		$this->hookRunner = new VisualEditorHookRunner( $hookContainer );
	}

	/**
	 * @inheritDoc
	 * @throws ApiUsageException
	 */
	public function execute() {
		$params = $this->extractRequestParams();

		// Results are keyed by the URL as given, which is what clients look up
		$requestedUrl = $params['url'];
		$url = $this->toFullUrl( $requestedUrl );

		if ( $this->isInBlockedExternalDomains( $url ) || $this->isInSpamBlackList( $url ) ) {
			$this->getResult()->addValue( null, $this->getModuleName(), [ $requestedUrl => 'blocked' ] );
			return;
		}

		$page = $params['page'] !== null ? $this->titleFactory->newFromText( $params['page'] ) : null;
		$verdicts = [];
		$this->hookRunner->onVisualEditorEditCheckReferenceUrl(
			$url, $page, $params['source'], $this, $verdicts
		);
		$verdict = $this->getMostSevere( $verdicts );

		$this->getResult()->addValue( null, $this->getModuleName(), [
			$requestedUrl => $verdict['result'] ?? 'allowed'
		] );
		if ( $verdict ) {
			$this->getResult()->addValue( null, $this->getModuleName() . '-reasons', [
				$requestedUrl => $this->formatReason( $verdict )
			] );
		}
	}

	/**
	 * Checks, and hook handlers, only understand full URLs, but people type bare domains
	 *
	 * @param string $url URL as given
	 * @return string The URL with a scheme, without surrounding whitespace. Bare domains and
	 *  protocol-relative URLs get https.
	 */
	private function toFullUrl( string $url ): string {
		// BlockedExternalDomains trims, but cannot remove a space after the scheme
		$url = trim( $url );
		if ( str_starts_with( $url, '//' ) ) {
			return 'https:' . $url;
		}
		// Look for the scheme only at the start. A bare archive URL has "://" in its path.
		return preg_match( '/^(?:' . $this->urlUtils->validAbsoluteProtocols() . ')/i', $url ) ?
			$url : 'https://' . $url;
	}

	/**
	 * @param array $verdicts Verdicts of the VisualEditorEditCheckReferenceUrl handlers
	 * @return array|null The most severe valid verdict. Of two with the same result, the
	 *  first one. Null when no handler gave a valid verdict.
	 */
	private function getMostSevere( array $verdicts ): ?array {
		$mostSevere = null;
		foreach ( $verdicts as $verdict ) {
			if ( !$this->isValid( $verdict ) ) {
				LoggerFactory::getInstance( 'VisualEditor' )->warning(
					'VisualEditorEditCheckReferenceUrl handler gave an invalid verdict: ' .
						'{type} {handler} {result} {keys}',
					[
						'type' => get_debug_type( $verdict ),
						'handler' => is_array( $verdict ) ? json_encode( $verdict['handler'] ?? null ) : '',
						'result' => is_array( $verdict ) ? json_encode( $verdict['result'] ?? null ) : '',
						'keys' => is_array( $verdict ) ? implode( ',', array_keys( $verdict ) ) : '',
					]
				);
				continue;
			}
			$severity = array_search( $verdict['result'], self::RESULTS, true );
			if ( !$mostSevere || $severity < array_search( $mostSevere['result'], self::RESULTS, true ) ) {
				$mostSevere = $verdict;
			}
		}
		return $mostSevere;
	}

	private function isValid( mixed $verdict ): bool {
		return is_array( $verdict ) &&
			in_array( $verdict['result'] ?? null, self::RESULTS, true ) &&
			( $verdict['message'] ?? null ) instanceof MessageSpecifier &&
			is_string( $verdict['handler'] ?? null ) && $verdict['handler'] !== '' &&
			( !isset( $verdict['link'] ) || $verdict['link'] instanceof MessageSpecifier );
	}

	/**
	 * @param array $verdict A valid verdict
	 * @return array The message HTML, the handler, and the label of the link as plain text
	 */
	private function formatReason( array $verdict ): array {
		$reason = [
			'message' => $this->msg( $verdict['message'] )->parse(),
			'handler' => $verdict['handler'],
		];
		if ( isset( $verdict['link'] ) ) {
			$reason['link'] = [ 'label' => $this->msg( $verdict['link'] )->text() ];
		}
		return $reason;
	}

	private function isInBlockedExternalDomains( string $url ): bool {
		if ( !$this->blockedDomainValidator ) {
			return false;
		}

		$domain = $this->blockedDomainValidator->validateDomain( $url );
		$blockedDomains = $this->blockedDomainStorage->loadComputed();
		return !empty( $blockedDomains[ $domain ] );
	}

	private function isInSpamBlackList( string $url ): bool {
		if ( !ExtensionRegistry::getInstance()->isLoaded( 'SpamBlacklist' ) ) {
			return false;
		}
		$matches = BaseBlacklist::getSpamBlacklist()->filter(
			[ $url ],
			null,
			$this->getUser(),
			true
		);

		return $matches !== false;
	}

	/**
	 * Check if this API can give a verdict: a block list is available, or an extension
	 * handles the VisualEditorEditCheckReferenceUrl hook
	 *
	 * @param HookContainer $hookContainer
	 * @return bool
	 */
	public static function isAvailable( HookContainer $hookContainer ): bool {
		return ExtensionRegistry::getInstance()->isLoaded( 'SpamBlacklist' ) ||
			// BlockedExternalDomains is within AbuseFilter:
			ExtensionRegistry::getInstance()->isLoaded( 'Abuse Filter' ) ||
			$hookContainer->isRegistered( 'VisualEditorEditCheckReferenceUrl' );
	}

	/**
	 * @inheritDoc
	 */
	public function getAllowedParams() {
		return [
			'url' => [
				ParamValidator::PARAM_REQUIRED => true,
				ParamValidator::PARAM_TYPE => 'string',
			],
			'page' => [
				ParamValidator::PARAM_TYPE => 'string',
			],
			'source' => [
				ParamValidator::PARAM_TYPE => 'string',
			],
		];
	}

	/**
	 * @inheritDoc
	 */
	public function needsToken() {
		return false;
	}

	/**
	 * @inheritDoc
	 */
	public function isInternal() {
		return true;
	}

	/**
	 * @inheritDoc
	 */
	public function isWriteMode() {
		return false;
	}
}
