<?php

namespace MediaWiki\Extension\VisualEditor\Tests;

use MediaWiki\Extension\SpamBlacklist\BaseBlacklist;
use MediaWiki\Extension\VisualEditor\EditCheck\ApiEditCheckReferenceUrl;
use MediaWiki\Language\RawMessage;
use MediaWiki\Page\PageReference;
use MediaWiki\Tests\Api\ApiTestCase;

/**
 * @group medium
 * @group Database
 *
 * @covers \MediaWiki\Extension\VisualEditor\EditCheck\ApiEditCheckReferenceUrl
 */
class ApiEditCheckReferenceUrlTest extends ApiTestCase {

	private const URL = 'https://example.org/page';
	private const HANDLER = 'someextension';

	protected function setUp(): void {
		parent::setUp();
		// Only the handlers of each test
		$this->clearHook( 'VisualEditorEditCheckReferenceUrl' );
	}

	protected function tearDown(): void {
		$this->getServiceContainer()->getMessageCache()->disable();
		parent::tearDown();
	}

	private function check( array $params = [] ): array {
		return $this->doApiRequest( $params + [
			'action' => 'editcheckreferenceurl',
			'url' => self::URL,
			'formatversion' => 2,
		] )[0];
	}

	/**
	 * Add a handler that gives these verdicts
	 */
	private function addVerdicts( array ...$verdicts ): void {
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl',
			static function ( $url, $page, $source, $context, &$allVerdicts ) use ( $verdicts ) {
				array_push( $allVerdicts, ...$verdicts );
			},
			false
		);
	}

	public function testAllowedWithoutHandlers() {
		$response = $this->check();

		$this->assertSame( [ self::URL => 'allowed' ], $response['editcheckreferenceurl'] );
		$this->assertArrayNotHasKey( 'editcheckreferenceurl-reasons', $response );
	}

	public function testHookReceivesPageAndSource() {
		$received = null;
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl',
			static function ( $url, $page, $source ) use ( &$received ) {
				$received = [ $url, $page, $source ];
			}
		);

		$this->check( [ 'page' => 'Some_new_article', 'source' => 'citation' ] );

		[ $url, $page, $source ] = $received;
		$this->assertSame( self::URL, $url );
		$this->assertInstanceOf( PageReference::class, $page );
		$this->assertSame( 'Some_new_article', $page->getDBkey() );
		$this->assertSame( 'citation', $source, 'any source is passed on' );
	}

	public function testHookReceivesNullForMissingOrInvalidPage() {
		$pages = [];
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl',
			static function ( $url, $page, $source ) use ( &$pages ) {
				$pages[] = [ $page, $source ];
			}
		);

		$this->check();
		$this->check( [ 'page' => '[[Invalid' ] );

		$this->assertSame( [ [ null, null ], [ null, null ] ], $pages );
	}

	public static function provideUrls(): array {
		return [
			'bare domain' => [ 'example.org/page', 'https://example.org/page' ],
			'bare domain with "//" in the path' => [ 'example.org/a//b', 'https://example.org/a//b' ],
			'full URL' => [ 'http://example.org/page', 'http://example.org/page' ],
			'protocol-relative URL' => [ '//example.org/page', 'https://example.org/page' ],
			'bare domain with a URL in the path' => [
				'web.archive.org/web/2020/https://example.org/',
				'https://web.archive.org/web/2020/https://example.org/',
			],
			'full URL with an uppercase scheme' => [ 'HTTPS://example.org/page', 'HTTPS://example.org/page' ],
			'bare domain with surrounding whitespace' => [ ' example.org/page ', 'https://example.org/page' ],
			'URL with a scheme that has no "//"' => [ 'mailto:info@example.org', 'mailto:info@example.org' ],
		];
	}

	/**
	 * @dataProvider provideUrls
	 */
	public function testHandlersGetAFullUrl( string $given, string $expected ) {
		$received = null;
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl',
			static function ( $url, $page, $source, $context, &$verdicts ) use ( &$received ) {
				$received = $url;
				$verdicts[] = [
					'result' => 'blocked', 'message' => new RawMessage( 'Not here' ), 'handler' => self::HANDLER,
				];
			}
		);

		$response = $this->check( [ 'url' => $given ] );

		$this->assertSame( $expected, $received );
		$this->assertSame( [ $given => 'blocked' ], $response['editcheckreferenceurl'],
			'the result is keyed by the URL as given' );
		$this->assertArrayHasKey( $given, $response['editcheckreferenceurl-reasons'] );
	}

	public function testHandlerBlocksWithReason() {
		$this->addVerdicts( [
			'result' => 'blocked', 'message' => new RawMessage( "'''Not here'''" ), 'handler' => self::HANDLER,
		] );

		$response = $this->check();

		$this->assertSame( [ self::URL => 'blocked' ], $response['editcheckreferenceurl'] );
		$this->assertSame(
			[ 'message' => '<b>Not here</b>', 'handler' => self::HANDLER ],
			$response['editcheckreferenceurl-reasons'][ self::URL ]
		);
	}

	public function testDiscouragedWithReason() {
		$this->addVerdicts( [
			'result' => 'discouraged', 'message' => new RawMessage( 'Careful' ), 'handler' => self::HANDLER,
		] );

		$response = $this->check();

		$this->assertSame( [ self::URL => 'discouraged' ], $response['editcheckreferenceurl'] );
		$this->assertSame(
			[ 'message' => 'Careful', 'handler' => self::HANDLER ],
			$response['editcheckreferenceurl-reasons'][ self::URL ]
		);
	}

	public function testLinkIsReturnedApartFromTheMessage() {
		$this->addVerdicts( [
			'result' => 'blocked',
			'message' => new RawMessage( "Not accepted for '''$1''' articles", [ 'Musician' ] ),
			'handler' => self::HANDLER,
			'link' => new RawMessage( 'Check <accepted> sources' ),
		] );

		$response = $this->check();

		$this->assertSame(
			[
				'message' => 'Not accepted for <b>Musician</b> articles',
				'handler' => self::HANDLER,
				'link' => [ 'label' => 'Check <accepted> sources' ],
			],
			$response['editcheckreferenceurl-reasons'][ self::URL ],
			'the label is plain text, for the client to show as text'
		);
	}

	public static function provideMostSevere(): array {
		$discouraged = [ 'result' => 'discouraged', 'message' => new RawMessage( 'Careful' ), 'handler' => 'a' ];
		$blocked = [ 'result' => 'blocked', 'message' => new RawMessage( 'Not here' ), 'handler' => 'b' ];
		$alsoBlocked = [ 'result' => 'blocked', 'message' => new RawMessage( 'Not here either' ), 'handler' => 'c' ];
		return [
			'blocked after discouraged' => [ [ [ $discouraged ], [ $blocked ] ], 'blocked', 'Not here', 'b' ],
			'discouraged after blocked' => [ [ [ $blocked ], [ $discouraged ] ], 'blocked', 'Not here', 'b' ],
			'a later handler gives nothing' => [ [ [ $blocked ], [] ], 'blocked', 'Not here', 'b' ],
			'two blocked: the first one counts' => [
				[ [ $blocked ], [ $alsoBlocked ] ], 'blocked', 'Not here', 'b'
			],
		];
	}

	/**
	 * Each handler adds its verdicts, and no handler can lower the verdict of another
	 *
	 * @dataProvider provideMostSevere
	 */
	public function testMostSevereVerdictCounts(
		array $handlers, string $result, string $reason, string $handler
	) {
		foreach ( $handlers as $verdicts ) {
			$this->addVerdicts( ...$verdicts );
		}

		$response = $this->check();

		$this->assertSame( [ self::URL => $result ], $response['editcheckreferenceurl'] );
		$this->assertSame( $reason, $response['editcheckreferenceurl-reasons'][ self::URL ]['message'] );
		$this->assertSame( $handler, $response['editcheckreferenceurl-reasons'][ self::URL ]['handler'],
			'the handler of the verdict that counts' );
	}

	public static function provideInvalidVerdicts(): array {
		$valid = [ 'result' => 'blocked', 'message' => new RawMessage( 'Not here' ), 'handler' => self::HANDLER ];
		return [
			'not an array' => [ 'blocked' ],
			'unknown result' => [ [ 'result' => 'nope' ] + $valid ],
			'allowed is not a verdict' => [ [ 'result' => 'allowed' ] + $valid ],
			'no message' => [ [ 'result' => 'blocked', 'handler' => self::HANDLER ] ],
			'message is not a message' => [ [ 'message' => 'Not here' ] + $valid ],
			'no handler' => [ [ 'result' => 'blocked', 'message' => new RawMessage( 'Not here' ) ] ],
			'handler is not a string' => [ [ 'handler' => 1 ] + $valid ],
			'empty handler' => [ [ 'handler' => '' ] + $valid ],
			'link is not a message' => [ [ 'link' => 'here' ] + $valid ],
		];
	}

	/**
	 * @dataProvider provideInvalidVerdicts
	 */
	public function testInvalidVerdictIsIgnored( $verdict ) {
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl',
			static function ( $url, $page, $source, $context, &$verdicts ) use ( $verdict ) {
				$verdicts[] = $verdict;
			}
		);

		$response = $this->check();

		$this->assertSame( [ self::URL => 'allowed' ], $response['editcheckreferenceurl'] );
		$this->assertArrayNotHasKey( 'editcheckreferenceurl-reasons', $response );
	}

	public function testHookDoesNotRunForBlockedUrl() {
		$this->markTestSkippedIfExtensionNotLoaded( 'SpamBlacklist' );
		$this->overrideConfigValue( 'BlacklistSettings', [ 'files' => [] ] );
		$this->getServiceContainer()->getMessageCache()->enable();
		$this->insertPage( 'MediaWiki:Spam-blacklist', '\bexample\.org\b' );
		// A new instance reads the list from the page above
		BaseBlacklist::clearInstanceCache();

		$ran = false;
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl',
			static function () use ( &$ran ) {
				$ran = true;
			}
		);

		$response = $this->check();

		$this->assertSame( [ self::URL => 'blocked' ], $response['editcheckreferenceurl'] );
		$this->assertFalse( $ran );
	}

	public function testIsAvailableWithHandler() {
		$this->setTemporaryHook( 'VisualEditorEditCheckReferenceUrl', static function () {
		} );

		$this->assertTrue(
			ApiEditCheckReferenceUrl::isAvailable( $this->getServiceContainer()->getHookContainer() ),
			'a handler can give a verdict without a block list'
		);
	}

}
