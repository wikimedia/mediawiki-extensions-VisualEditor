<?php

namespace MediaWiki\Extension\VisualEditor\EditCheck;

use MediaWiki\Api\ApiBase;
use MediaWiki\Api\ApiQuery;
use MediaWiki\Api\ApiQueryBase;
use MediaWiki\Api\ApiResult;
use MediaWiki\Extension\VisualEditor\EditCheck\EditSuggestionCounts\EditSuggestionsCountsLookup;
use MediaWiki\Title\Title;
use Wikimedia\ParamValidator\ParamValidator;
use Wikimedia\ParamValidator\TypeDef\IntegerDef;

/**
 * Edit suggestion counts by type for the latest revision of each page.
 */
class ApiQueryEditSuggestions extends ApiQueryBase {

	public function __construct(
		ApiQuery $query,
		string $moduleName,
		private readonly EditSuggestionsCountsLookup $editSuggestionsCountsLookup,
	) {
		parent::__construct( $query, $moduleName, 'es' );
	}

	/**
	 * @inheritDoc
	 */
	public function execute() {
		$params = $this->extractRequestParams();
		$titles = $this->getPageSet()->getGoodPages();
		ksort( $titles );
		if ( $params['continue'] !== null ) {
			$this->dieContinueUsageIf( !ctype_digit( (string)$params['continue'] ) );
			$continue = (int)$params['continue'];
			$titles = array_filter( $titles, static fn ( $pageId ) => $pageId >= $continue, ARRAY_FILTER_USE_KEY );
		}

		$result = $this->getResult();
		$pageCount = 0;
		// Each page can need a LAC request, so limit the pages per request
		foreach ( $titles as $pageId => $pageIdentity ) {
			if ( $pageCount >= $params['limit'] ) {
				$this->setContinueEnumParameter( 'continue', $pageId );
				break;
			}
			$pageCount++;
			$counts = $this->editSuggestionsCountsLookup->getCountsByType(
				Title::newFromPageIdentity( $pageIdentity )
			);
			if ( $counts === null ) {
				continue;
			}
			ksort( $counts );
			$fit = $result->addValue( [ 'query', 'pages', $pageId ], $this->getModuleName(), [
				'total' => array_sum( $counts ),
				'counts' => $counts + [
					ApiResult::META_TYPE => 'kvp',
					ApiResult::META_KVP_KEY_NAME => 'type',
				],
			] );
			if ( !$fit ) {
				$this->setContinueEnumParameter( 'continue', $pageId );
				break;
			}
		}
	}

	/**
	 * @inheritDoc
	 */
	public function getCacheMode( $params ) {
		return 'public';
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
	public function getAllowedParams() {
		return [
			'limit' => [
				ParamValidator::PARAM_TYPE => 'limit',
				ParamValidator::PARAM_DEFAULT => 20,
				IntegerDef::PARAM_MIN => 1,
				IntegerDef::PARAM_MAX => 50,
				IntegerDef::PARAM_MAX2 => 50,
			],
			'continue' => [
				ApiBase::PARAM_HELP_MSG => 'api-help-param-continue',
			],
		];
	}

	/**
	 * @inheritDoc
	 */
	protected function getExamplesMessages() {
		return [
			'action=query&prop=editsuggestions&titles=Albert%20Einstein'
				=> 'apihelp-query+editsuggestions-example-titles',
			'action=query&prop=editsuggestions&generator=categorymembers&gcmtitle=Category:Example'
				=> 'apihelp-query+editsuggestions-example-generator',
		];
	}
}
