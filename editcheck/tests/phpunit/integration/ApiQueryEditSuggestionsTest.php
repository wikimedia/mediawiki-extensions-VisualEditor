<?php

namespace MediaWiki\Extension\VisualEditor\EditCheck\Tests\Integration;

use MediaWiki\Extension\VisualEditor\EditCheck\EditSuggestionCounts\EditSuggestionsCountsLookup;
use MediaWiki\Tests\Api\ApiTestCase;
use MediaWiki\Title\Title;

/**
 * @covers \MediaWiki\Extension\VisualEditor\EditCheck\ApiQueryEditSuggestions
 * @group Database
 */
class ApiQueryEditSuggestionsTest extends ApiTestCase {

	/** @var array<string,array<string,int>|null> Counts by page title */
	private array $counts;

	protected function setUp(): void {
		parent::setUp();
		$this->counts = [
			'EditSuggestionsA' => [ 'externalLink' => 2, 'addReference' => 1 ],
			'EditSuggestionsB' => null,
			'EditSuggestionsC' => [],
		];
		$lookup = $this->createMock( EditSuggestionsCountsLookup::class );
		$lookup->method( 'getCountsByType' )->willReturnCallback(
			fn ( Title $title ) => $this->counts[$title->getText()]
		);
		$this->setService( EditSuggestionsCountsLookup::SERVICE_NAME, $lookup );
	}

	public function addDBDataOnce() {
		foreach ( [ 'EditSuggestionsA', 'EditSuggestionsB', 'EditSuggestionsC' ] as $title ) {
			$this->editPage( $title, 'Text' );
		}
	}

	private function getResults( array $params = [] ): array {
		[ $result ] = $this->doApiRequest( $params + [
			'action' => 'query',
			'prop' => 'editsuggestions',
			'titles' => 'EditSuggestionsA|EditSuggestionsB|EditSuggestionsC|EditSuggestionsMissing',
			'formatversion' => 2,
		] );
		$results = [];
		foreach ( $result['query']['pages'] as $page ) {
			$results[$page['title']] = $page['editsuggestions'] ?? null;
		}
		ksort( $results );
		return [ $results, $result['continue'] ?? null ];
	}

	public function testExecute(): void {
		[ $results, $continue ] = $this->getResults();
		$this->assertSame( [
			'EditSuggestionsA' => [ 'total' => 3, 'counts' => [ 'addReference' => 1, 'externalLink' => 2 ] ],
			'EditSuggestionsB' => null,
			'EditSuggestionsC' => [ 'total' => 0, 'counts' => [] ],
			'EditSuggestionsMissing' => null,
		], $results );
		$this->assertNull( $continue );
	}

	public function testContinue(): void {
		[ $results, $continue ] = $this->getResults( [ 'eslimit' => 2 ] );
		$this->assertNotNull( $results['EditSuggestionsA'] );
		$this->assertNull( $results['EditSuggestionsC'] );
		$this->assertArrayHasKey( 'escontinue', $continue );

		[ $results, $continue ] = $this->getResults( [ 'eslimit' => 2 ] + $continue );
		$this->assertNull( $results['EditSuggestionsA'] );
		$this->assertSame( 0, $results['EditSuggestionsC']['total'] );
		$this->assertNull( $continue );
	}
}
