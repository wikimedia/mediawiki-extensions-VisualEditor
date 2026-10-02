<?php

namespace MediaWiki\Extension\VisualEditor\Tests;

use MediaWiki\Context\RequestContext;
use MediaWiki\Extension\VisualEditor\VisualEditorHookRunner;
use MediaWiki\HookContainer\HookContainer;
use MediaWiki\Language\RawMessage;
use MediaWiki\Page\PageIdentityValue;
use MediaWiki\User\UserIdentityValue;
use MediaWikiUnitTestCase;

/**
 * @covers \MediaWiki\Extension\VisualEditor\VisualEditorHookRunner
 */
class VisualEditorHookRunnerTest extends MediaWikiUnitTestCase {

	public function testPreSaveHook() {
		$container = $this->createNoOpMock( HookContainer::class, [ 'run' ] );
		$container->expects( $this->once() )
			->method( 'run' )
			->with(
				'VisualEditorApiVisualEditorEditPreSave',
				$this->isType( 'array' ),
				[ 'abortable' => true ]
			)
			->willReturn( true );
		$runner = new VisualEditorHookRunner( $container );

		$apiResponse = [];
		$params = [];
		$result = $runner->onVisualEditorApiVisualEditorEditPreSave(
			PageIdentityValue::localIdentity( 0, 0, 'test' ),
			UserIdentityValue::newAnonymous( '' ),
			'',
			$params,
			[],
			$apiResponse
		);
		$this->assertTrue( $result );
	}

	public function testPostSaveHook() {
		$container = $this->createNoOpMock( HookContainer::class, [ 'run' ] );
		$container->expects( $this->once() )
			->method( 'run' )
			->with(
				'VisualEditorApiVisualEditorEditPostSave',
				$this->isType( 'array' ),
				[ 'abortable' => false ]
			);
		$runner = new VisualEditorHookRunner( $container );

		$apiResponse = [];
		$runner->onVisualEditorApiVisualEditorEditPostSave(
			PageIdentityValue::localIdentity( 0, 0, 'test' ),
			UserIdentityValue::newAnonymous( '' ),
			'',
			[],
			[],
			[],
			$apiResponse
		);
	}

	public function testRegisterChangeTagsHook() {
		$container = $this->createNoOpMock( HookContainer::class, [ 'run' ] );
		$container->expects( $this->once() )
			->method( 'run' )
			->with(
				'VisualEditorRegisterChangeTags',
				$this->isType( 'array' ),
				[ 'abortable' => false ]
			)
			->willReturnCallback( static function ( $name, $args ) {
				$args[0][] = 'some-tag';
				return true;
			} );
		$runner = new VisualEditorHookRunner( $container );

		$tags = [];
		$runner->onVisualEditorRegisterChangeTags( $tags );
		$this->assertSame( [ 'some-tag' ], $tags );
	}

	public function testEditCheckReferenceUrlHook() {
		$verdict = [ 'result' => 'blocked', 'message' => new RawMessage( 'reason' ) ];
		$container = $this->createNoOpMock( HookContainer::class, [ 'run' ] );
		$container->expects( $this->once() )
			->method( 'run' )
			->with(
				'VisualEditorEditCheckReferenceUrl',
				$this->isType( 'array' ),
				[ 'abortable' => false ]
			)
			->willReturnCallback( static function ( $name, $args ) use ( $verdict ) {
				$args[4][] = $verdict;
				return true;
			} );
		$runner = new VisualEditorHookRunner( $container );

		$verdicts = [];
		$runner->onVisualEditorEditCheckReferenceUrl(
			'https://example.org',
			null,
			null,
			$this->createNoOpMock( RequestContext::class ),
			$verdicts
		);
		$this->assertSame( [ $verdict ], $verdicts );
	}

}
